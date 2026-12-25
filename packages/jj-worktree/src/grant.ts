import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-fs'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { Session } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-working-directory'
import { findWorkspaceRoot, isRegisteredWorkspace, sharedJjRepo, within } from './jj.js'

interface Grant {
  readonly root: string
  readonly directory: string
  readonly dispose: () => void
}

export function installGrant(ctx: Context): void {
  if (process.platform === 'win32') return
  const grants = new Map<Session, Grant>()
  const warned = new WeakMap<Session, string>()
  const disposed = new WeakSet<Agent>()
  const reads = new Set<Promise<void>>()
  const lifetime = new AbortController()

  const release = (session: Session): void => {
    grants.get(session)?.dispose()
    grants.delete(session)
  }

  ctx.effect(() => async () => {
    lifetime.abort(new Error('jj-worktree-grant disposed'))
    for (const session of [...grants.keys()]) release(session)
    await Promise.allSettled(reads)
  }, 'jj-worktree: release shared-repository grants')

  const writable = async (session: Session, target: string, signal: AbortSignal): Promise<boolean> => {
    let policy: SandboxExecutionPolicy
    try { policy = ctx.sandboxPolicy.resolve({ session }) } catch { return false }
    const roots: string[] = []
    try { roots.push(ctx.fs.processPath(await ctx.fs.resolve(policy.workspaceRoot, { signal }))) } catch {}
    for (const extra of policy.additionalWritableRoots ?? []) {
      try { roots.push(ctx.fs.processPath(await ctx.fs.resolve(extra, { signal }))) } catch {}
    }
    return roots.some(root => within(root, target))
  }

  const read = async (agent: Agent, root: string, caller: AbortSignal | undefined): Promise<void> => {
    const session = agent.session
    if (grants.get(session)?.root !== root) release(session)
    const signal = caller === undefined ? lifetime.signal : AbortSignal.any([lifetime.signal, caller])
    let sharedRepo: string | undefined
    try {
      const workspaceRoot = await findWorkspaceRoot(ctx.fs, root, signal)
      if (workspaceRoot !== undefined) {
        const candidate = await sharedJjRepo(ctx.fs, workspaceRoot, signal)
        if (candidate !== undefined && await isRegisteredWorkspace(ctx.fs, workspaceRoot, candidate, signal)) {
          sharedRepo = candidate
        }
      }
    } catch (error) {
      if (signal.aborted) return
      if (warned.get(session) !== root) {
        warned.set(session, root)
        ctx.logger.warn(`jj-worktree: could not read the Jujutsu layout of ${JSON.stringify(root)}; its shared repository is not writable: ${String(error)}`)
      }
    }
    if (signal.aborted || disposed.has(agent) || ctx.workingDirectory.get(session) !== root) return
    if (sharedRepo !== undefined && await writable(session, sharedRepo, signal)) sharedRepo = undefined
    if (signal.aborted) return
    if (grants.get(session)?.directory === sharedRepo) return
    release(session)
    if (sharedRepo === undefined) return
    try {
      const dispose = ctx.sandboxPolicy.registerWritableRoot(session, sharedRepo)
      grants.set(session, { root, directory: sharedRepo, dispose })
    } catch (error) {
      if (!signal.aborted) ctx.logger.debug(`jj-worktree: could not register ${JSON.stringify(sharedRepo)}: ${String(error)}`)
    }
  }

  const sync = (agent: Agent, root: string, caller: AbortSignal | undefined): Promise<void> => {
    const task = read(agent, root, caller)
    reads.add(task)
    return task.finally(() => { reads.delete(task) })
  }

  ctx.on('agent/created', async ({ agent, signal }) => {
    await sync(agent, ctx.workingDirectory.get(agent.session), signal)
    return undefined
  })
  ctx.on('working-directory/access', async ({ agent, signal }, next) => {
    const directory = await next()
    await sync(agent, directory, signal)
    return directory
  })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'workspace-root/change' && grants.get(session)?.root !== event.data.cwd) release(session)
  }, { prepend: true })
  ctx.on('agent/disposed', ({ agent }) => {
    disposed.add(agent)
    release(agent.session)
  })
}
