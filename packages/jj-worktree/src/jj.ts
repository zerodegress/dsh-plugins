import path from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'

export const LOCAL_REFS = 'refs/heads/'
export const REMOTE_REFS = 'refs/remotes/'

export const LOG_AT_TEMPLATE = 'commit_id ++ "\\t" ++ commit_id.short(8) ++ "\\t" ++ local_bookmarks.map(|b| b.name()).join("\\t") ++ "\\n"'
export const BOOKMARK_TEMPLATE = 'name ++ "\\t" ++ if(remote, remote, "") ++ "\\t" ++ conflict ++ "\\t" ++ try(normal_target.commit_id(), "") ++ "\\n"'
export const WORKSPACE_TEMPLATE = 'name ++ "\\t" ++ if(root, root, "") ++ "\\t" ++ target.commit_id() ++ "\\t" ++ target.local_bookmarks().map(|b| b.name()).join("\\t") ++ "\\n"'
export const COMMIT_ID_TEMPLATE = 'commit_id ++ "\\n"'
export const EMPTY_TEMPLATE = 'empty ++ "\\n"'

export const COMMIT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i

const FORBIDDEN = /[\u0000-\u001f\u007f~^:?*[\\]/
const REMOTE_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//
const REMOTE_HELPER = /^[A-Za-z0-9][A-Za-z0-9+.-]*::/
const REMOTE_PATH = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/]*\/(?<path>.+)$/
const REMOTE_HTTP_QUERY = /[?#].*$/
const REMOTE_SCP = /^(?![A-Za-z]:[\\/])(?:[^/:]*@)?(?:\[[^\]/]*\]|[^/:\[\]]+):(?<path>.*)$/

export interface AtInfo {
  readonly full: string
  readonly short: string
  readonly bookmarks: readonly string[]
}

export interface Bookmark {
  readonly name: string
  readonly remote: string
  readonly conflict: boolean
  readonly target: string
}

export interface WorkspaceEntry {
  readonly name: string
  readonly root: string | undefined
  readonly target: string
  readonly bookmarks: readonly string[]
}

export interface RemoteEntry {
  readonly name: string
  readonly url: string
}

export interface WorkspaceIndexEntry {
  readonly name: string
  readonly path: string
}

export function relativePath(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && !value.includes('\\') && !value.includes(':')
    && value.split('/').every(part => part.length > 0 && part !== '.' && part !== '..')
}

export function validBranchName(name: string): boolean {
  if (!relativePath(name)) return false
  if (FORBIDDEN.test(name) || /\s/.test(name)) return false
  if (name.startsWith('-') || name.startsWith('/') || name.endsWith('/') || name.endsWith('.')) return false
  if (name.includes('//') || name.includes('..') || name === '@' || name.includes('@{')) return false
  return !name.split('/').some(part => part.startsWith('.') || part.endsWith('.lock'))
}

export function within(root: string, target: string): boolean {
  const rest = path.relative(root, target)
  return rest === '' || (rest !== '..' && !rest.startsWith('..' + path.sep) && !path.isAbsolute(rest))
}

export async function findWorkspaceRoot(fs: FileSystem, start: string, signal: AbortSignal): Promise<string | undefined> {
  let current = fs.processPath(await fs.resolve(start, { signal }))
  while (true) {
    const info = await fs.lstat(path.join(current, '.jj'), undefined, signal)
    if (info?.type === 'directory') return current
    const parent = path.dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

export async function sharedJjRepo(fs: FileSystem, workspaceRoot: string, signal: AbortSignal): Promise<string | undefined> {
  const jjDir = path.join(workspaceRoot, '.jj')
  const repoPath = path.join(jjDir, 'repo')
  const info = await fs.lstat(repoPath, undefined, signal)
  if (info === undefined) return undefined
  if (info.type === 'directory') return fs.processPath(await fs.resolve(repoPath, { signal }))
  if (info.type !== 'file') return undefined
  const target = await fs.resolve(repoPath, { signal })
  const bytes = await fs.readBytes(target, signal, 8192)
  const raw = new TextDecoder().decode(bytes).trim()
  if (raw.length === 0 || raw.includes('\0')) return undefined
  const resolved = path.resolve(jjDir, raw)
  const repoInfo = await fs.lstat(resolved, undefined, signal)
  if (repoInfo?.type !== 'directory') return undefined
  return fs.processPath(await fs.resolve(resolved, { signal }))
}

export function parseAt(stdout: string): AtInfo | undefined {
  const line = stdout.split(/\r?\n/).find(entry => entry.length > 0)
  if (line === undefined) return undefined
  const fields = line.split('\t')
  const full = fields[0]
  const short = fields[1]
  if (full === undefined || short === undefined || full.length === 0 || short.length === 0) return undefined
  return { full, short, bookmarks: fields.slice(2).filter(name => name.length > 0) }
}

export function parseBookmarks(stdout: string): Bookmark[] {
  const entries: Bookmark[] = []
  for (const line of stdout.split(/\r?\n/)) {
    if (line.length === 0) continue
    const [name, remote, conflict, target] = line.split('\t')
    if (name === undefined || name.length === 0) continue
    entries.push({ name, remote: remote ?? '', conflict: conflict === 'true', target: target ?? '' })
  }
  return entries
}

export function parseWorkspaces(stdout: string): WorkspaceEntry[] {
  const entries: WorkspaceEntry[] = []
  for (const line of stdout.split(/\r?\n/)) {
    if (line.length === 0) continue
    const fields = line.split('\t')
    const name = fields[0]
    const root = fields[1]
    const target = fields[2]
    if (name === undefined || root === undefined || target === undefined) continue
    entries.push({ name, root: root === '' ? undefined : root, target, bookmarks: fields.slice(3).filter(bookmark => bookmark.length > 0) })
  }
  return entries
}

export function parseRemotes(stdout: string): RemoteEntry[] {
  const remotes: RemoteEntry[] = []
  for (const line of stdout.split(/\r?\n/)) {
    if (line.length === 0) continue
    const match = /^(\S+)\s*(.*)$/.exec(line)
    if (match === null) continue
    const name = match[1]
    if (name === undefined) continue
    remotes.push({ name, url: match[2] ?? '' })
  }
  return remotes
}

function pathName(value: string): string | null {
  const name = value.replace(/^\/+/, '').replace(/\.git\/?$/, '')
  return name === '' ? null : name
}

export function remoteRepository(url: string | undefined): string | null {
  if (url === undefined) return null
  let address = url
  while (REMOTE_HELPER.test(address)) address = address.replace(REMOTE_HELPER, '')
  if (REMOTE_SCHEME.test(address)) {
    const located = /^https?:/i.test(address) ? address.replace(REMOTE_HTTP_QUERY, '') : address
    const found = REMOTE_PATH.exec(located)?.groups?.path
    return found === undefined ? null : pathName(found)
  }
  if (address !== url) return null
  const found = REMOTE_SCP.exec(address)?.groups?.path
  return found === undefined ? url : pathName(found)
}

function readVarint(bytes: Uint8Array, start: number): { value: number; pos: number } | undefined {
  let value = 0
  let shift = 0
  let pos = start
  while (pos < bytes.length) {
    const byte = bytes[pos]
    if (byte === undefined) return undefined
    pos += 1
    value += (byte & 0x7f) * 2 ** shift
    if ((byte & 0x80) === 0) return { value, pos }
    shift += 7
    if (shift > 56) return undefined
  }
  return undefined
}

export function parseWorkspaceIndex(bytes: Uint8Array): WorkspaceIndexEntry[] | undefined {
  const entries: WorkspaceIndexEntry[] = []
  let pos = 0
  while (pos < bytes.length) {
    if (bytes[pos] !== 0x0a) return undefined
    pos += 1
    const entryLength = readVarint(bytes, pos)
    if (entryLength === undefined) return undefined
    const end = entryLength.pos + entryLength.value
    if (entryLength.value < 0 || end > bytes.length) return undefined
    pos = entryLength.pos
    if (bytes[pos] !== 0x0a) return undefined
    pos += 1
    const nameLength = readVarint(bytes, pos)
    if (nameLength === undefined) return undefined
    pos = nameLength.pos
    if (pos + nameLength.value > end) return undefined
    const name = new TextDecoder().decode(bytes.subarray(pos, pos + nameLength.value))
    pos += nameLength.value
    if (bytes[pos] !== 0x12) return undefined
    pos += 1
    const pathLength = readVarint(bytes, pos)
    if (pathLength === undefined) return undefined
    pos = pathLength.pos
    if (pos + pathLength.value > end) return undefined
    const workspacePath = new TextDecoder().decode(bytes.subarray(pos, pos + pathLength.value))
    pos += pathLength.value
    if (pos !== end) return undefined
    entries.push({ name, path: workspacePath })
  }
  return entries
}

export async function isRegisteredWorkspace(
  fs: FileSystem, workspaceRoot: string, sharedRepo: string, signal: AbortSignal,
): Promise<boolean> {
  const typeTarget = await fs.resolve(path.join(sharedRepo, 'workspace_store', 'type'), { signal })
  const typeInfo = await fs.lstat(fs.processPath(typeTarget), undefined, signal)
  if (typeInfo?.type !== 'file') return false
  const typeBytes = await fs.readBytes(typeTarget, signal, 128)
  if (new TextDecoder().decode(typeBytes).trim() !== 'simple_workspace_store') return false
  const indexTarget = await fs.resolve(path.join(sharedRepo, 'workspace_store', 'index'), { signal })
  const indexInfo = await fs.lstat(fs.processPath(indexTarget), undefined, signal)
  if (indexInfo?.type !== 'file') return false
  const indexBytes = await fs.readBytes(indexTarget, signal, 8 * 1024 * 1024)
  const entries = parseWorkspaceIndex(indexBytes)
  if (entries === undefined) return false
  const relative = path.relative(sharedRepo, workspaceRoot).split(path.sep).join('/')
  return entries.some(entry => entry.path === relative)
}
