import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, relative } from 'node:path'

function readDesktopFile(file, id) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  let inEntry = false
  const values = {}
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('[') && line.endsWith(']')) {
      inEntry = line === '[Desktop Entry]'
      continue
    }
    if (!inEntry) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    if (!(key in values)) values[key] = line.slice(eq + 1).trim()
  }
  if (values.NoDisplay === 'true' || values.Hidden === 'true') return undefined
  if (values.Type && values.Type !== 'Application') return undefined
  const name = values.Name
  const exec = values.Exec
  if (!name || !exec) return undefined
  const argv = parseExec(exec)
  if (!argv || argv.length === 0) return undefined
  return {
    id,
    file,
    name,
    exec,
    argv,
    tryExec: values.TryExec || undefined,
    icon: values.Icon || undefined,
    terminal: values.Terminal === 'true',
  }
}

function tokenize(value) {
  const tokens = []
  let current = ''
  let quote
  let escape = false
  for (const ch of value) {
    if (escape) {
      current += ch
      escape = false
      continue
    }
    if (ch === '\\') {
      escape = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = undefined
      else current += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (current) tokens.push(current)
  return tokens
}

function expandFieldCodes(token) {
  let output = ''
  let sawCode = false
  for (let index = 0; index < token.length; index += 1) {
    if (token[index] === '%' && index + 1 < token.length) {
      const code = token[index + 1]
      index += 1
      if (code === '%') output += '%'
      else sawCode = true
      continue
    }
    output += token[index]
  }
  if (sawCode && output === '') return undefined
  return output
}

export function parseExec(exec) {
  const argv = []
  for (const token of tokenize(exec)) {
    const expanded = expandFieldCodes(token)
    if (expanded !== undefined) argv.push(expanded)
  }
  return argv
}

function walkDesktopFiles(directory, depth, results) {
  if (depth > 3) return
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) walkDesktopFiles(file, depth + 1, results)
    else if (entry.isFile() && entry.name.endsWith('.desktop')) results.push(file)
  }
}

export function spawnDetached(argv, env = process.env) {
  return new Promise((resolve, reject) => {
    let settled = false
    let child
    try {
      child = spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore', env })
    } catch (error) {
      reject(error)
      return
    }
    child.once('error', error => {
      if (settled) return
      settled = true
      reject(error)
    })
    child.once('spawn', () => {
      if (settled) return
      settled = true
      child.unref()
      resolve(child)
    })
  })
}

export class DesktopCatalog {
  constructor(env = process.env) {
    this.env = env
    this.entries = undefined
    this.loadedAt = 0
  }

  directories() {
    const home = this.env.HOME || homedir()
    const dataHome = this.env.XDG_DATA_HOME || join(home, '.local/share')
    const dataDirs = (this.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean)
    return [...new Set([dataHome, ...dataDirs].map(directory => join(directory, 'applications')))]
  }

  list() {
    const now = Date.now()
    if (this.entries && now - this.loadedAt < 15000) return this.entries
    const entries = []
    const seen = new Set()
    for (const directory of this.directories()) {
      const files = []
      walkDesktopFiles(directory, 0, files)
      for (const file of files) {
        let id = relative(directory, file)
        if (id.endsWith('.desktop')) id = id.slice(0, -'.desktop'.length)
        id = id.split('/').join('-')
        if (!id || seen.has(id)) continue
        const entry = readDesktopFile(file, id)
        if (!entry) continue
        seen.add(id)
        entries.push(entry)
      }
    }
    this.entries = entries
    this.loadedAt = now
    return entries
  }

  match({ appId, wmClass, exe, name }) {
    const entries = this.list()
    const candidates = [appId, wmClass].filter(Boolean).map(value => String(value).toLowerCase())
    if (candidates.length > 0) {
      const byId = entries.find(entry => candidates.includes(entry.id.toLowerCase()))
      if (byId) return byId
    }
    const executable = basenameOf(exe)
    if (executable) {
      const byExec = entries.find(entry => {
        const tokens = [entry.tryExec, tokenize(entry.exec)[0]].filter(Boolean).map(token => basenameOf(token))
        return tokens.includes(executable)
      })
      if (byExec) return byExec
    }
    if (name) {
      const lower = String(name).toLowerCase()
      const byName = entries.find(entry => entry.name.toLowerCase() === lower)
      if (byName) return byName
    }
    return undefined
  }

  find(selector) {
    if (!selector) return undefined
    const raw = selector.startsWith('desktop:') ? selector.slice('desktop:'.length) : selector
    const lower = raw.toLowerCase()
    const entries = this.list()
    return entries.find(entry => entry.id.toLowerCase() === lower)
      ?? entries.find(entry => entry.name.toLowerCase() === lower)
      ?? entries.find(entry => `desktop:${entry.id}`.toLowerCase() === selector.toLowerCase())
  }
}

function basenameOf(value) {
  if (!value) return undefined
  const name = basename(String(value))
  return name || undefined
}

export async function launchDesktopEntry(entry, env = process.env) {
  if (!entry?.argv?.length) throw new Error('desktop entry has no executable')
  return spawnDetached(entry.argv, env)
}

export function executableExists(file) {
  return typeof file === 'string' && file.startsWith('/') && existsSync(file)
}
