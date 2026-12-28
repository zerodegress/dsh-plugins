import { execFile } from 'node:child_process'
import { release } from 'node:os'
import { resolve } from 'node:path'
import { symbols } from '@deepseek-ai/cordis'

export interface DesktopFileOpenRequest {
  readonly path: string
  readonly action?: 'open' | 'reveal'
  readonly application?: string
}

export interface DesktopFileOpenValue {
  readonly opened: true
}

export interface HostFileSystem {
  processPathFromHostPath(hostPath: string): string | undefined
  resolve(path: string, opts?: { readonly cwd?: string; readonly signal?: AbortSignal }): Promise<unknown>
  processPath(target: unknown): string
}

export interface DesktopFilesService {
  readonly ctx?: { readonly fs?: HostFileSystem | undefined } | undefined
  open(request: DesktopFileOpenRequest, signal: AbortSignal): Promise<DesktopFileOpenValue>
}

export interface CommandRunner {
  (command: string, args: readonly string[], signal: AbortSignal, window: 'hidden' | 'visible'): Promise<unknown>
}

export interface HostFacts {
  readonly platform?: NodeJS.Platform | undefined
  readonly env?: NodeJS.ProcessEnv | undefined
  readonly osRelease?: string | undefined
}

export interface InterceptorInternals extends HostFacts {
  readonly run?: CommandRunner | undefined
}

interface ResolvedHostFacts {
  readonly platform: NodeJS.Platform
  readonly env: NodeJS.ProcessEnv
  readonly osRelease: string
}

const GIO_COMMAND = 'gio'

export function resolveHostFacts(internals: HostFacts = {}): ResolvedHostFacts {
  return {
    platform: internals.platform ?? process.platform,
    env: internals.env ?? process.env,
    osRelease: internals.osRelease ?? release(),
  }
}

export function isWslHost(facts: HostFacts = {}): boolean {
  const platform = facts.platform ?? process.platform
  if (platform !== 'linux') return false
  const env = facts.env ?? process.env
  return Boolean(env.WSL_DISTRO_NAME || env.WSL_INTEROP)
    || (facts.osRelease ?? release()).toLowerCase().includes('microsoft')
}

export function isDefaultOpenRequest(request: DesktopFileOpenRequest): boolean {
  return request.action !== 'reveal' && request.application === undefined
}

export function shouldInterceptOpen(request: DesktopFileOpenRequest, facts: HostFacts = {}): boolean {
  const resolved = resolveHostFacts(facts)
  return resolved.platform === 'linux' && !isWslHost(resolved) && isDefaultOpenRequest(request)
}

export const runNativeCommand: CommandRunner = (command, args, signal, window) => {
  return new Promise((settle, reject) => {
    execFile(
      command,
      [...args],
      { encoding: 'utf8', signal, windowsHide: window === 'hidden' },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(Object.assign(new Error(error.message, { cause: error }), {
            code: error.code,
            stdout,
            stderr,
          }))
          return
        }
        settle({ stdout, stderr })
      },
    )
  })
}

export async function resolveVerifiedHostPath(
  fs: HostFileSystem | undefined,
  path: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  if (fs === undefined || path.length === 0 || signal.aborted) return undefined
  const hostPath = resolve(path)
  const mapped = fs.processPathFromHostPath(hostPath)
  if (mapped === undefined) return undefined
  const target = await fs.resolve(mapped, { signal })
  if (signal.aborted) return undefined
  return fs.processPath(target) === hostPath ? hostPath : undefined
}

export function interceptDesktopFiles(
  service: DesktopFilesService,
  internals: InterceptorInternals = {},
): (() => void) | undefined {
  const facts = resolveHostFacts(internals)
  if (facts.platform !== 'linux' || isWslHost(facts)) return undefined
  const original = ((service as unknown as Record<symbol, DesktopFilesService | undefined>)[symbols.original] ?? service)
  const open = original.open
  if (typeof open !== 'function') return undefined
  const run = internals.run ?? runNativeCommand
  const fs = original.ctx?.fs

  const wrapper: DesktopFilesService['open'] = async function (this: DesktopFilesService, request, signal) {
    if (!isDefaultOpenRequest(request)) return open.call(this, request, signal)
    let path: string | undefined
    try {
      path = await resolveVerifiedHostPath(fs, request.path, signal)
    } catch {
      path = undefined
    }
    if (path === undefined) return open.call(this, request, signal)
    try {
      await run(GIO_COMMAND, ['open', path], signal, 'hidden')
    } catch {
      return open.call(this, request, signal)
    }
    return { opened: true }
  }

  const hadOwn = Object.prototype.hasOwnProperty.call(original, 'open')
  const descriptor = hadOwn ? Object.getOwnPropertyDescriptor(original, 'open') : undefined
  Object.defineProperty(original, 'open', {
    value: wrapper,
    configurable: true,
    writable: true,
    enumerable: descriptor?.enumerable ?? false,
  })

  let restored = false
  return () => {
    if (restored) return
    restored = true
    if (original.open !== wrapper) return
    if (descriptor !== undefined) Object.defineProperty(original, 'open', descriptor)
    else Reflect.deleteProperty(original, 'open')
  }
}
