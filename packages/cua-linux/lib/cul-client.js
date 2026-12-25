import { Buffer } from 'node:buffer'

export class CulError extends Error {
  constructor(message, code = 'CUL_ERROR') {
    super(message)
    this.name = 'CulError'
    this.code = code
  }
}

export function textContent(result) {
  return (result?.content ?? [])
    .filter(item => item?.type === 'text' && typeof item.text === 'string')
    .map(item => item.text)
    .join('\n')
}

export function resultJson(result) {
  const structured = result?.structuredContent
  if (structured && typeof structured === 'object' && !Array.isArray(structured)) return structured
  const text = textContent(result)
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { value: parsed }
  } catch {
    return { message: text }
  }
}

export function resultImage(result) {
  return (result?.content ?? []).find(item => item?.type === 'image' && typeof item.data === 'string')
}

export class CulClient {
  constructor(owner, binary, options = {}) {
    this.owner = owner
    this.binary = binary
    this.cwd = options.cwd ?? process.cwd()
    this.graceMs = options.graceMs ?? 3000
    this.nextId = 0
    this.pending = new Map()
    this.starting = undefined
    this.handle = undefined
    this.buffer = ''
    this.closed = false
    this.failure = undefined
    this.onExit = options.onExit
  }

  start() {
    if (this.starting) return this.starting
    this.starting = (async () => {
      if (this.closed) throw new CulError('computer-use-linux connection is closed', 'NATIVE_CLOSED')
      const handle = this.owner.subprocess.spawn({
        argv: [this.binary, 'mcp'],
        cwd: this.cwd,
        stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'inherit' },
        graceMs: this.graceMs,
      })
      this.handle = handle
      if (!handle.stdin || !handle.stdout) throw new CulError('computer-use-linux did not expose MCP stdio pipes')
      handle.stdout.setEncoding('utf8')
      handle.stdout.on('data', chunk => this.receive(chunk))
      handle.stdout.on('error', error => this.fail(new CulError(`computer-use-linux output failed: ${error.message}`)))
      handle.stdin.on('error', error => this.fail(new CulError(`computer-use-linux input failed: ${error.message}`)))
      handle.done.then(outcome => {
        const signal = outcome?.signal ? `, signal ${outcome.signal}` : ''
        this.fail(new CulError(`computer-use-linux exited (code ${outcome?.exitCode ?? 'unknown'}${signal})`))
      }, error => {
        this.fail(new CulError(`computer-use-linux failed to start: ${error?.message ?? String(error)}`))
      })
      await this.request('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'dsh-cua-linux', version: '0.1.0' },
      })
      this.notify('notifications/initialized')
    })()
    this.starting.catch(error => {
      if (!this.failure) this.fail(error instanceof CulError ? error : new CulError(error?.message ?? String(error)))
    })
    return this.starting
  }

  receive(chunk) {
    this.buffer += chunk
    let newline
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline).trim()
      this.buffer = this.buffer.slice(newline + 1)
      if (!line) continue
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      if (message.id === undefined || message.id === null) continue
      const pending = this.pending.get(message.id)
      if (!pending) continue
      this.pending.delete(message.id)
      if (message.error) pending.reject(new CulError(message.error.message ?? 'MCP request failed', 'CUL_RPC_ERROR'))
      else pending.resolve(message.result)
    }
  }

  write(message) {
    if (this.closed) throw new CulError('computer-use-linux connection is closed', 'NATIVE_CLOSED')
    if (this.failure) throw this.failure
    if (!this.handle?.stdin) throw new CulError('computer-use-linux is not running', 'NATIVE_EOF')
    this.handle.stdin.write(`${JSON.stringify(message)}\n`)
  }

  notify(method, params) {
    this.write({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })
  }

  request(method, params) {
    return new Promise((resolve, reject) => {
      let id
      try {
        id = String(++this.nextId)
        this.pending.set(id, { resolve, reject })
        this.write({ jsonrpc: '2.0', id, method, params })
      } catch (error) {
        if (id !== undefined) this.pending.delete(id)
        reject(error)
      }
    })
  }

  async callTool(name, args = {}) {
    await this.start()
    const result = await this.request('tools/call', { name, arguments: args })
    if (result?.isError) {
      throw new CulError(textContent(result) || `computer-use-linux tool "${name}" failed`)
    }
    return result
  }

  fail(error) {
    if (this.failure) return
    this.failure = error instanceof CulError ? error : new CulError(error?.message ?? String(error))
    for (const pending of this.pending.values()) pending.reject(this.failure)
    this.pending.clear()
    try {
      this.onExit?.(this.failure)
    } catch {
    }
  }

  close() {
    if (this.closed) return
    this.closed = true
    const error = new CulError('computer-use-linux connection is closed', 'NATIVE_CLOSED')
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    try {
      this.handle?.terminate()
    } catch {
    }
  }

  async dispose() {
    this.close()
    if (!this.handle) return
    try {
      await Promise.race([
        this.handle.waitForExit(),
        new Promise(resolve => setTimeout(resolve, 2000)),
      ])
    } catch {
    }
  }
}

export function base64Buffer(data) {
  return Buffer.from(data, 'base64')
}
