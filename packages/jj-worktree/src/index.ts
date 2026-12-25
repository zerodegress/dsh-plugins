import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { HarnessError } from '@deepseek-ai/dsh-error'
import WorktreeService, {
  WorktreeError,
  type Config,
  type CreateWorktreePhase,
  type CreatedWorktree,
  type EnteredWorktree,
  type EnterWorktreeRequest,
  type MissingSessionWorktree,
  type RestoredWorktree,
  type RestoreWorktreeRequest,
  type SessionWorktree,
  type WorktreeBaseBranch,
  type WorktreeBases,
  type WorktreeRemoteBranches,
} from '@deepseek-ai/dsh-experimental-worktree'
import type {} from '@deepseek-ai/dsh-fs'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { Session } from '@deepseek-ai/dsh-session'
import { appendPluginRecord } from '@deepseek-ai/dsh-session-store'
import type {} from '@deepseek-ai/dsh-working-directory'
import { installGrant } from './grant.js'
import {
  BOOKMARK_TEMPLATE, COMMIT_ID, COMMIT_ID_TEMPLATE, EMPTY_TEMPLATE, LOCAL_REFS, LOG_AT_TEMPLATE, REMOTE_REFS,
  WORKSPACE_TEMPLATE, findWorkspaceRoot, parseAt, parseBookmarks, parseRemotes, parseWorkspaces, relativePath,
  remoteRepository, sharedJjRepo, validBranchName, within,
  type Bookmark, type RemoteEntry, type WorkspaceEntry,
} from './jj.js'

declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    'plugin:worktree/created': CreatedWorktree
    'plugin:worktree/entered': EnteredWorktree
  }
}

const CREATED_RECORD = 'plugin:worktree/created'
const ENTERED_RECORD = 'plugin:worktree/entered'

interface SourceCheckout {
  readonly root: string
  readonly commonDir: string
  readonly branch: string | null
  readonly commit: string | null
}

interface WorktreeSpec {
  readonly branch: string
  readonly revision: string
  readonly fetch: boolean
}

interface QueryResult {
  readonly stdout: string
  readonly exitCode: number
}

type QueryRun = (directory: string, args: string[], allowedExitCodes?: number[]) => Promise<QueryResult>
type MutRun = (
  directory: string, args: string[], allowedExitCodes?: number[], env?: NodeJS.ProcessEnv,
) => Promise<QueryResult>

interface ResolvedConfig {
  readonly directory: string
  readonly maxBaseBranches: number
  readonly maxBaseListBytes: number
}

interface SessionWorktreeStateView {
  readonly created: SessionWorktree | null
  readonly restoring: boolean
}

interface WorktreeInternals {
  readonly ctx: Context
  readonly config: ResolvedConfig
  readonly sessionStates: { stateOf(session: Session): SessionWorktreeStateView }
  tracked<T>(signal: AbortSignal, body: (control: AbortSignal) => Promise<T>): Promise<T>
  queryRunner(policy: SandboxExecutionPolicy, signal: AbortSignal, maxOutputBytes?: number): QueryRun
  gitRunner(policy: SandboxExecutionPolicy, signal: AbortSignal): MutRun
  gitArgv(args: string[]): [string, ...string[]]
  prepareDirectory(
    policy: SandboxExecutionPolicy, repositoryRoot: string, poolPath: string, path: string, signal: AbortSignal,
  ): Promise<void>
}

type WorktreeBase = Pick<
  WorktreeService,
  | 'create' | 'enter' | 'exit' | 'restore' | 'cleanupOf' | 'sessionState' | 'inspectSource' | 'checkMissing'
  | 'request' | 'cancel' | 'stopCreation' | 'retry' | 'restoreMissing' | 'continueInProject' | 'holdTurn'
> & WorktreeInternals

type WorktreeBaseConstructor = new (ctx: Context, config: Config) => WorktreeBase
const RootWorktreeService = WorktreeService as unknown as WorktreeBaseConstructor

function splitRemoteRef(
  revision: string, remotes: readonly RemoteEntry[],
): { readonly remote: string; readonly branch: string } | undefined {
  const rest = revision.slice(REMOTE_REFS.length)
  let owner: RemoteEntry | undefined
  for (const remote of remotes) {
    if (rest.startsWith(remote.name + '/') && (owner === undefined || remote.name.length > owner.name.length)) owner = remote
  }
  if (owner === undefined) return undefined
  const branch = rest.slice(owner.name.length + 1)
  if (!relativePath(branch)) return undefined
  return { remote: owner.name, branch }
}

function retainedFailure(context: string, error: unknown, signal: AbortSignal): Error {
  const message = context + ' ' + (error instanceof Error ? error.message : String(error))
  if (error instanceof WorktreeError) return new WorktreeError(message, error.code, { cause: error })
  if (error instanceof HarnessError) {
    const wrapped = new HarnessError(message, error.code, { cause: error })
    wrapped.name = error.name
    return wrapped
  }
  const wrapped = new Error(message, { cause: error })
  if (signal.aborted && (error === signal.reason || (error instanceof Error && error.name === 'AbortError'))) {
    wrapped.name = 'AbortError'
  }
  return wrapped
}

export class JjWorktreeService extends RootWorktreeService {
  static inject = ['workingDirectory', 'fs', 'subprocess', 'sandbox', 'sandboxPolicy', 'sessionProjections']

  constructor(ctx: Context, config: Config) {
    super(ctx, config)
    installGrant(ctx)
  }

  gitArgv(args: string[]): [string, ...string[]] {
    return ['jj', '--no-pager', '--color=never', '--config', 'signing.behavior=keep', ...args]
  }

  async listBookmarks(run: QueryRun, cwd: string): Promise<Bookmark[]> {
    const out = await run(cwd, ['bookmark', 'list', '--all-remotes', '--ignore-working-copy', '-T', BOOKMARK_TEMPLATE], [0])
    return parseBookmarks(out.stdout)
  }

  async listWorkspaces(run: QueryRun, cwd: string): Promise<WorkspaceEntry[]> {
    const out = await run(cwd, ['workspace', 'list', '--ignore-working-copy', '-T', WORKSPACE_TEMPLATE], [0])
    return parseWorkspaces(out.stdout)
  }

  async listRemotes(run: QueryRun, cwd: string): Promise<RemoteEntry[]> {
    const out = await run(cwd, ['git', 'remote', 'list', '--ignore-working-copy'], [0])
    return parseRemotes(out.stdout)
  }

  async sourceOf(session: Session, signal: AbortSignal): Promise<SourceCheckout | undefined> {
    const cwd = this.ctx.workingDirectory.get(session)
    const root = await findWorkspaceRoot(this.ctx.fs, cwd, signal)
    if (root === undefined) return undefined
    const commonDir = await sharedJjRepo(this.ctx.fs, root, signal)
    if (commonDir === undefined) return undefined
    const policy = this.ctx.sandboxPolicy.resolve({ session })
    const run = this.queryRunner(policy, signal)
    const out = await run(cwd, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', LOG_AT_TEMPLATE], [0])
    const at = parseAt(out.stdout)
    if (at === undefined) return undefined
    return { root, commonDir, branch: at.bookmarks[0] ?? null, commit: at.short }
  }

  async checkoutOf(session: Session, signal: AbortSignal): Promise<SourceCheckout> {
    const source = await this.sourceOf(session, signal)
    if (source === undefined) {
      throw new WorktreeError("The Session's directory is not inside a Jujutsu workspace", 'WORKTREE_NOT_A_CHECKOUT')
    }
    return source
  }

  async assertNewBranch(session: Session, name: string, signal: AbortSignal): Promise<void> {
    if (!validBranchName(name)) {
      throw new WorktreeError('worktree name must be a valid Jujutsu bookmark name', 'WORKTREE_INVALID_ARGUMENT')
    }
    const source = await this.checkoutOf(session, signal)
    const policy = this.ctx.sandboxPolicy.resolve({ session })
    const run = this.queryRunner(policy, signal)
    const bookmarks = await this.listBookmarks(run, source.root)
    if (bookmarks.some(bookmark => bookmark.remote === '' && bookmark.name === name)) {
      throw new WorktreeError('worktree branch already exists: ' + name, 'WORKTREE_ALREADY_EXISTS')
    }
    const workspaces = await this.listWorkspaces(run, source.root)
    if (workspaces.some(workspace => workspace.name === name)) {
      throw new WorktreeError('worktree branch already exists: ' + name, 'WORKTREE_ALREADY_EXISTS')
    }
  }

  async baseBranches(session: Session, query: string, signal: AbortSignal): Promise<WorktreeBases> {
    return await this.tracked(signal, async (control) => {
      const policy = this.ctx.sandboxPolicy.resolve({ session })
      const source = await this.checkoutOf(session, control)
      const read = this.queryRunner(policy, control)
      const list = this.queryRunner(policy, control, this.config.maxBaseListBytes)
      const bookmarks = await this.listBookmarks(list, source.root)
      const remotes = await this.listRemotes(read, source.root)
      const needle = query.trim().toLowerCase()
      const matches = (name: string): boolean => name.toLowerCase().includes(needle)
      const currentName = source.branch !== null
        && bookmarks.some(bookmark => bookmark.remote === '' && !bookmark.conflict && bookmark.name === source.branch)
        ? source.branch : null
      const local: WorktreeBaseBranch[] = []
      for (const bookmark of bookmarks) {
        if (bookmark.remote !== '' || bookmark.conflict || bookmark.target === '' || bookmark.name === currentName) continue
        if (matches(bookmark.name) && local.length < this.config.maxBaseBranches) {
          local.push({ ref: LOCAL_REFS + bookmark.name, name: bookmark.name })
        }
      }
      local.sort((left, right) => left.name.localeCompare(right.name))
      const groups = new Map<string, { name: string; repository: string | null; branches: WorktreeBaseBranch[] }>()
      for (const remote of remotes) {
        groups.set(remote.name, {
          name: remote.name,
          repository: remoteRepository(remote.url.length > 0 ? remote.url : undefined),
          branches: [],
        })
      }
      for (const bookmark of bookmarks) {
        if (bookmark.remote === '' || bookmark.conflict || bookmark.target === '') continue
        const fullName = bookmark.remote + '/' + bookmark.name
        if (!matches(fullName)) continue
        const group = groups.get(bookmark.remote)
        if (group === undefined || group.branches.length >= this.config.maxBaseBranches) continue
        group.branches.push({ ref: REMOTE_REFS + fullName, name: fullName })
      }
      const groupsOut: WorktreeRemoteBranches[] = []
      for (const group of groups.values()) {
        if (group.branches.length === 0) continue
        group.branches.sort((left, right) => left.name.localeCompare(right.name))
        groupsOut.push(group)
      }
      return {
        current: currentName !== null && matches(currentName)
          ? { ref: LOCAL_REFS + currentName, name: currentName } : null,
        defaults: [],
        local: local.slice(0, this.config.maxBaseBranches),
        remotes: groupsOut,
      }
    })
  }

  async createCheckout(
    agent: Agent, spec: WorktreeSpec, signal: AbortSignal, onPhase: ((phase: CreateWorktreePhase) => void) | undefined,
  ): Promise<CreatedWorktree> {
    const { branch, revision, fetch } = spec
    onPhase?.(fetch ? 'fetch' : 'prepare')
    await this.ctx.workingDirectory.ensure(agent, signal)
    const policy = this.ctx.sandboxPolicy.resolve({ session: agent.session })
    if (!validBranchName(branch)) {
      throw new WorktreeError('worktree name must be a valid Jujutsu bookmark name', 'WORKTREE_INVALID_ARGUMENT')
    }
    if (revision.length === 0) throw new WorktreeError('worktree from must name a revision', 'WORKTREE_INVALID_ARGUMENT')
    const cwd = this.ctx.workingDirectory.get(agent.session)
    const root = await findWorkspaceRoot(this.ctx.fs, cwd, signal)
    if (root === undefined) {
      throw new WorktreeError("The Session's directory is not inside a Jujutsu workspace", 'WORKTREE_NOT_A_CHECKOUT')
    }
    const mut = this.gitRunner(policy, signal)
    const read = this.queryRunner(policy, signal)
    const list = this.queryRunner(policy, signal, this.config.maxBaseListBytes)
    const snapshot = await mut(root, ['log', '--no-graph', '-r', '@', '-T', LOG_AT_TEMPLATE], [0])
    const at = parseAt(snapshot.stdout)
    if (at === undefined) {
      throw new WorktreeError('cannot resolve the source Jujutsu working-copy commit', 'WORKTREE_COMMAND_FAILED')
    }
    let baseCommit: string
    if (revision === 'HEAD' || revision === '@') {
      baseCommit = at.full
    } else if (revision.startsWith(LOCAL_REFS)) {
      const name = revision.slice(LOCAL_REFS.length)
      const bookmarks = await this.listBookmarks(list, root)
      const target = bookmarks.find(bookmark => bookmark.remote === '' && !bookmark.conflict && bookmark.name === name && bookmark.target.length > 0)
      if (target === undefined) throw new WorktreeError('worktree base branch not found: ' + name, 'WORKTREE_INVALID_ARGUMENT')
      baseCommit = target.target
    } else if (revision.startsWith(REMOTE_REFS)) {
      const remotes = await this.listRemotes(read, root)
      const parsed = splitRemoteRef(revision, remotes)
      if (parsed === undefined) {
        throw new WorktreeError('worktree from is not a remote-tracking branch of a configured remote: ' + revision, 'WORKTREE_INVALID_ARGUMENT')
      }
      if (fetch) {
        await mut(root, ['git', 'fetch', '--remote', parsed.remote, '--branch', parsed.branch], [0])
        onPhase?.('prepare')
      }
      const bookmarks = await this.listBookmarks(list, root)
      const target = bookmarks.find(bookmark => bookmark.remote === parsed.remote && !bookmark.conflict && bookmark.name === parsed.branch && bookmark.target.length > 0)
      if (target === undefined) {
        throw new WorktreeError('worktree base branch not found: ' + parsed.remote + '/' + parsed.branch, 'WORKTREE_INVALID_ARGUMENT')
      }
      baseCommit = target.target
    } else {
      if (revision.startsWith('-')) throw new WorktreeError('worktree from must not start with a dash', 'WORKTREE_INVALID_ARGUMENT')
      const found = await read(root, ['log', '--no-graph', '--ignore-working-copy', '-r', revision, '-T', COMMIT_ID_TEMPLATE], [0])
      const resolved = found.stdout.split(/\r?\n/).filter(line => line.length > 0)
      const line = resolved[0]
      if (resolved.length !== 1 || line === undefined || !COMMIT_ID.test(line)) {
        throw new WorktreeError('worktree from does not resolve to one local commit: ' + revision, 'WORKTREE_INVALID_ARGUMENT')
      }
      baseCommit = line
    }
    const pool = await this.ctx.fs.resolve(this.config.directory, { cwd: root, signal })
    const poolPath = this.ctx.fs.processPath(pool)
    const destination = await this.ctx.fs.resolve(branch, { cwd: poolPath, signal })
    const path = this.ctx.fs.processPath(destination)
    if (!this.ctx.fs.contains(pool, destination) || pool.targetKey === destination.targetKey) {
      throw new WorktreeError('worktree name must be a relative path inside the worktree pool', 'WORKTREE_INVALID_ARGUMENT')
    }
    if (await this.ctx.fs.lstat(path, undefined, signal) !== undefined) {
      throw new WorktreeError('worktree path already exists: ' + path, 'WORKTREE_ALREADY_EXISTS')
    }
    const bookmarks = await this.listBookmarks(list, root)
    if (bookmarks.some(bookmark => bookmark.remote === '' && bookmark.name === branch)) {
      throw new WorktreeError('worktree branch already exists: ' + branch, 'WORKTREE_ALREADY_EXISTS')
    }
    const workspaces = await this.listWorkspaces(list, root)
    if (workspaces.some(workspace => workspace.name === branch)) {
      throw new WorktreeError('worktree branch already exists: ' + branch, 'WORKTREE_ALREADY_EXISTS')
    }
    try {
      await this.prepareDirectory(policy, root, poolPath, path, signal)
      onPhase?.('checkout')
      await mut(root, ['workspace', 'add', path, '--name', branch, '-r', baseCommit, '--no-colocate'], [0])
      await mut(path, ['bookmark', 'create', branch, '-r', '@'], [0])
      const canonicalPath = await this.ctx.workingDirectory.set(agent, path, signal)
      const created: CreatedWorktree = { path: canonicalPath, branch, baseCommit, repositoryRoot: root }
      appendPluginRecord(agent.session, CREATED_RECORD, created)
      return created
    } catch (error) {
      throw retainedFailure('Could not finish worktree ' + branch + ' at ' + path + '. Any created checkout and branch are retained.', error, signal)
    }
  }

  async enterCheckout(agent: Agent, request: EnterWorktreeRequest, signal: AbortSignal): Promise<EnteredWorktree> {
    const { name } = request
    if (!relativePath(name)) {
      throw new WorktreeError('worktree name must be a relative path inside the worktree pool', 'WORKTREE_INVALID_ARGUMENT')
    }
    await this.ctx.workingDirectory.ensure(agent, signal)
    const policy = this.ctx.sandboxPolicy.resolve({ session: agent.session })
    const source = await this.sourceOf(agent.session, signal)
    if (source === undefined) {
      throw new WorktreeError("The Session's directory is not inside a Jujutsu workspace", 'WORKTREE_NOT_A_CHECKOUT')
    }
    const repositoryRoot = source.root
    const pool = await this.ctx.fs.resolve(this.config.directory, { cwd: repositoryRoot, signal })
    const poolPath = this.ctx.fs.processPath(pool)
    const target = await this.ctx.fs.resolve(name, { cwd: poolPath, signal })
    const missing = new WorktreeError(
      'cannot enter worktree ' + JSON.stringify(name) + ': ' + poolPath + ' holds no registered workspace of that name',
      'WORKTREE_NOT_FOUND',
    )
    if (!this.ctx.fs.contains(pool, target) || pool.targetKey === target.targetKey) throw missing
    const query = this.queryRunner(policy, signal)
    const workspaces = await this.listWorkspaces(query, repositoryRoot)
    let found: WorkspaceEntry | undefined
    for (const workspace of workspaces) {
      if (workspace.root === undefined) continue
      let resolved
      try { resolved = await this.ctx.fs.resolve(workspace.root, { cwd: repositoryRoot, signal }) } catch { continue }
      if (resolved.targetKey === target.targetKey) { found = workspace; break }
    }
    if (found === undefined) throw missing
    const branch = found.bookmarks.includes(found.name) ? found.name : found.bookmarks[0]
    const path = await this.ctx.workingDirectory.set(agent, this.ctx.fs.processPath(target), signal)
    const entered: EnteredWorktree = { path, ...(branch === undefined ? {} : { branch }), repositoryRoot }
    appendPluginRecord(agent.session, ENTERED_RECORD, entered)
    return entered
  }

  async restoreCheckout(
    agent: Agent, request: RestoreWorktreeRequest, signal: AbortSignal,
    onPhase: ((phase: Exclude<CreateWorktreePhase, 'fetch'>) => void) | undefined,
  ): Promise<RestoredWorktree> {
    const { path: targetPath, branch, baseCommit, repositoryRoot } = request
    onPhase?.('prepare')
    if (!validBranchName(branch)) {
      throw new WorktreeError('worktree branch must be a valid Jujutsu bookmark name', 'WORKTREE_INVALID_ARGUMENT')
    }
    if (!COMMIT_ID.test(baseCommit)) {
      throw new WorktreeError('worktree baseCommit must be a full commit object name', 'WORKTREE_INVALID_ARGUMENT')
    }
    if (await this.ctx.fs.lstat(targetPath, undefined, signal) !== undefined) {
      throw new WorktreeError('worktree path already exists: ' + targetPath, 'WORKTREE_ALREADY_EXISTS')
    }
    const rootTarget = await this.ctx.fs.resolve(repositoryRoot, { signal })
    if (this.ctx.fs.processPath(rootTarget) !== repositoryRoot) {
      throw new WorktreeError('worktree restoration must use a canonical source root', 'WORKTREE_INVALID_ARGUMENT')
    }
    const sourceRoot = await findWorkspaceRoot(this.ctx.fs, repositoryRoot, signal)
    if (sourceRoot === undefined) {
      throw new WorktreeError('worktree restoration must use a Jujutsu workspace root', 'WORKTREE_INVALID_ARGUMENT')
    }
    const sourceResolved = await this.ctx.fs.resolve(sourceRoot, { signal })
    if (sourceResolved.targetKey !== rootTarget.targetKey) {
      throw new WorktreeError('worktree restoration must use the source workspace root', 'WORKTREE_INVALID_ARGUMENT')
    }
    const pool = await this.ctx.fs.resolve(this.config.directory, { cwd: repositoryRoot, signal })
    const poolPath = this.ctx.fs.processPath(pool)
    const target = await this.ctx.fs.resolve(targetPath, { cwd: repositoryRoot, signal })
    if (this.ctx.fs.processPath(target) !== targetPath || !this.ctx.fs.contains(rootTarget, pool)
      || !this.ctx.fs.contains(pool, target) || pool.targetKey === target.targetKey) {
      throw new WorktreeError(
        'worktree restoration must use a canonical directory inside the configured pool of the source checkout root',
        'WORKTREE_INVALID_ARGUMENT',
      )
    }
    const policy: SandboxExecutionPolicy = { ...this.ctx.sandboxPolicy.resolve({ session: agent.session }), workspaceRoot: repositoryRoot }
    const mut = this.gitRunner(policy, signal)
    const query = this.queryRunner(policy, signal)
    const baseOut = await query(repositoryRoot, ['log', '--no-graph', '--ignore-working-copy', '-r', baseCommit, '-T', COMMIT_ID_TEMPLATE], [0])
    const baseLines = baseOut.stdout.split(/\r?\n/).filter(line => line.length > 0)
    const baseLine = baseLines[0]
    if (baseLines.length !== 1 || baseLine === undefined || baseLine.toLowerCase() !== baseCommit.toLowerCase()) {
      throw new WorktreeError('worktree baseCommit does not name one commit', 'WORKTREE_INVALID_ARGUMENT')
    }
    const bookmarks = await this.listBookmarks(query, repositoryRoot)
    const existing = bookmarks.find(bookmark => bookmark.remote === '' && !bookmark.conflict && bookmark.name === branch && bookmark.target.length > 0)
    const branchRecreated = existing === undefined
    const baseRev = existing === undefined ? baseCommit : existing.target
    let workspaces = await this.listWorkspaces(query, repositoryRoot)
    const targetKey = target.targetKey
    let stale: WorkspaceEntry | undefined
    for (const workspace of workspaces) {
      if (workspace.root === undefined) continue
      let resolved
      try { resolved = await this.ctx.fs.resolve(workspace.root, { cwd: repositoryRoot, signal }) } catch { continue }
      if (resolved.targetKey === targetKey) { stale = workspace; break }
    }
    if (stale !== undefined) {
      if (await this.ctx.fs.lstat(targetPath, undefined, signal) !== undefined) {
        throw new WorktreeError('worktree path already exists: ' + targetPath, 'WORKTREE_ALREADY_EXISTS')
      }
      await mut(repositoryRoot, ['workspace', 'forget', stale.name, '--ignore-working-copy'], [0])
      workspaces = workspaces.filter(workspace => workspace !== stale)
    }
    if (workspaces.some(workspace => workspace.name === branch)) {
      throw new WorktreeError('worktree branch already exists: ' + branch, 'WORKTREE_ALREADY_EXISTS')
    }
    try {
      await this.prepareDirectory(policy, repositoryRoot, poolPath, targetPath, signal)
      onPhase?.('checkout')
      await mut(repositoryRoot, ['workspace', 'add', targetPath, '--name', branch, '-r', baseRev, '--no-colocate'], [0])
      if (branchRecreated) {
        await mut(targetPath, ['bookmark', 'create', branch, '-r', '@'], [0])
      } else {
        await mut(targetPath, ['bookmark', 'set', branch, '-r', '@'], [0])
      }
      return { path: targetPath, branchRecreated }
    } catch (error) {
      throw retainedFailure('Could not restore worktree ' + branch + ' at ' + targetPath + '. Any created checkout and branch are retained.', error, signal)
    }
  }

  async isUsableCheckout(session: Session, created: CreatedWorktree, signal: AbortSignal): Promise<boolean> {
    const info = await this.ctx.fs.lstat(created.path, undefined, signal)
    if (info?.type !== 'directory') return false
    const actualRoot = await findWorkspaceRoot(this.ctx.fs, created.path, signal)
    if (actualRoot === undefined) return false
    const actualRootTarget = await this.ctx.fs.resolve(actualRoot, { signal })
    const recordedTarget = await this.ctx.fs.resolve(created.path, { signal })
    if (actualRootTarget.targetKey !== recordedTarget.targetKey) return false
    const actualRepo = await sharedJjRepo(this.ctx.fs, actualRoot, signal)
    const sourceRoot = await findWorkspaceRoot(this.ctx.fs, created.repositoryRoot, signal)
    if (actualRepo === undefined || sourceRoot === undefined) return false
    const sourceRepo = await sharedJjRepo(this.ctx.fs, sourceRoot, signal)
    if (sourceRepo === undefined) return false
    const actualRepoResolved = await this.ctx.fs.resolve(actualRepo, { signal })
    const sourceRepoResolved = await this.ctx.fs.resolve(sourceRepo, { signal })
    if (actualRepoResolved.targetKey !== sourceRepoResolved.targetKey) return false
    const policy: SandboxExecutionPolicy = { ...this.ctx.sandboxPolicy.resolve({ session }), workspaceRoot: created.repositoryRoot }
    const query = this.queryRunner(policy, signal)
    const workspaces = await this.listWorkspaces(query, created.repositoryRoot)
    for (const workspace of workspaces) {
      if (workspace.root === undefined) continue
      let resolved
      try { resolved = await this.ctx.fs.resolve(workspace.root, { cwd: created.repositoryRoot, signal }) } catch { continue }
      if (resolved.targetKey === recordedTarget.targetKey) return true
    }
    return false
  }

  async readMissing(session: Session, directory: string, signal: AbortSignal): Promise<MissingSessionWorktree | null> {
    const state = this.sessionStates.stateOf(session)
    const created = state.created
    if (created === null || !within(created.path, directory)) return null
    if (!state.restoring && await this.isUsableCheckout(session, created, signal)) return null
    const policy: SandboxExecutionPolicy = { ...this.ctx.sandboxPolicy.resolve({ session }), workspaceRoot: created.repositoryRoot }
    try {
      const query = this.queryRunner(policy, signal)
      const bookmarks = await this.listBookmarks(query, created.repositoryRoot)
      return { branchExists: bookmarks.some(bookmark => bookmark.remote === '' && bookmark.name === created.branch) }
    } catch (error) {
      signal.throwIfAborted()
      if (!state.restoring) throw error
      return { branchExists: null }
    }
  }

  async removeCheckout(request: RestoreWorktreeRequest, signal: AbortSignal, admit: () => boolean): Promise<boolean> {
    return await this.tracked(signal, async (control) => {
      const { path: targetPath, branch, repositoryRoot } = request
      if (!validBranchName(branch)) return false
      const dirInfo = await this.ctx.fs.lstat(targetPath, undefined, control)
      if (dirInfo?.type !== 'directory') return false
      const rootTarget = await this.ctx.fs.resolve(repositoryRoot, { signal: control })
      if (this.ctx.fs.processPath(rootTarget) !== repositoryRoot) return false
      const sourceRoot = await findWorkspaceRoot(this.ctx.fs, repositoryRoot, control)
      if (sourceRoot === undefined) return false
      const sourceResolved = await this.ctx.fs.resolve(sourceRoot, { signal: control })
      if (sourceResolved.targetKey !== rootTarget.targetKey) return false
      const pool = await this.ctx.fs.resolve(this.config.directory, { cwd: repositoryRoot, signal: control })
      const target = await this.ctx.fs.resolve(targetPath, { cwd: repositoryRoot, signal: control })
      if (this.ctx.fs.processPath(target) !== targetPath || !this.ctx.fs.contains(rootTarget, pool)
        || !this.ctx.fs.contains(pool, target) || pool.targetKey === target.targetKey) return false
      const policy: SandboxExecutionPolicy = { mode: 'danger-full-access', workspaceRoot: repositoryRoot }
      const mut = this.gitRunner(policy, control)
      const query = this.queryRunner(policy, control)
      const workspaces = await this.listWorkspaces(query, repositoryRoot)
      let entry: WorkspaceEntry | undefined
      for (const workspace of workspaces) {
        if (workspace.root === undefined) continue
        let resolved
        try { resolved = await this.ctx.fs.resolve(workspace.root, { cwd: repositoryRoot, signal: control }) } catch { continue }
        if (resolved.targetKey === target.targetKey) { entry = workspace; break }
      }
      if (entry === undefined || entry.name !== branch) return false
      const emptyOut = await mut(targetPath, ['log', '--no-graph', '-r', '@', '-T', EMPTY_TEMPLATE], [0])
      if (emptyOut.stdout.trim() !== 'true') return false
      const bookmarks = await this.listBookmarks(query, repositoryRoot)
      const bookmark = bookmarks.find(candidate => candidate.remote === '' && !candidate.conflict && candidate.name === branch)
      if (bookmark === undefined || bookmark.target !== entry.target) return false
      if (!admit()) return false
      await mut(repositoryRoot, ['workspace', 'remove', entry.name], [0])
      return true
    })
  }
}

export default JjWorktreeService
