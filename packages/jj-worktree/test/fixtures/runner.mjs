import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const name = 'jj-worktree-test-runner'
export const inject = [
  'agents', 'worktrees', 'worktreeUi', 'tools', 'workingDirectory', 'fs', 'subprocess', 'sandbox', 'sandboxPolicy',
  'workspaceRegistry', 'sessionQuery', 'sessions',
]

const ROOT = process.env.JJ_WT_REPO
const REMOTE = process.env.JJ_WT_REMOTE
const TEMP = process.env.JJ_WT_TEMP
const RESULT = process.env.JJ_WT_RESULT

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function waitFor(body, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await body()
    if (last) return last
    await sleep(100)
  }
  throw new Error('timed out waiting for ' + label + ': ' + JSON.stringify(last))
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function progress(text) {
  try { writeFileSync(RESULT + '.progress', text) } catch {}
}

function finish(report) {
  writeFileSync(RESULT, JSON.stringify(report, null, 2))
  setTimeout(() => process.exit(report.ok ? 0 : 1), 100)
}

export function apply(ctx) {
  setTimeout(() => {
    run(ctx).then(finish, error => finish({ ok: false, checks: [], error: messageOf(error), stack: error?.stack }))
  }, 800)
}

async function run(ctx) {
  const report = { ok: false, checks: [] }
  progress('runner started')
  const check = (condition, label, detail) => {
    if (!condition) throw new Error('CHECK FAILED: ' + label + (detail === undefined ? '' : ': ' + detail))
    report.checks.push(label)
    progress(report.checks.join('\n'))
  }
  const checkCode = async (body, expected, label) => {
    let thrown
    try {
      await body()
    } catch (error) {
      thrown = error
    }
    check(thrown !== undefined, label, 'expected rejection')
    check(thrown?.code === expected, label, 'expected code ' + expected + ', got ' + String(thrown?.code) + ': ' + messageOf(thrown))
  }
  const jj = (cwd, args) => execFileSync('jj', ['--no-pager', '--color=never', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
  const signal = AbortSignal.timeout(180000)
  const worktree = ctx.worktrees

  const createAgent = async (cwd) => {
    let last
    for (let attempt = 0; attempt < 80; attempt++) {
      try {
        return await ctx.agents.create({ meta: { cwd } })
      } catch (error) {
        last = error
        await sleep(250)
      }
    }
    throw last
  }
  const withAgent = async (cwd, body) => {
    const handle = await createAgent(cwd)
    let failure
    try {
      return await body(handle)
    } catch (error) {
      failure = error
      throw error
    } finally {
      try {
        await handle.dispose()
      } catch (error) {
        if (failure === undefined) throw error
      }
    }
  }

  check(Boolean(worktree) && worktree.constructor.name === 'JjWorktreeService', 'worktrees service is JjWorktreeService', worktree?.constructor?.name)
  check(Object.getPrototypeOf(worktree.constructor).name === 'WorktreeService', 'JjWorktreeService extends the official WorktreeService')
  for (const method of [
    'create', 'enter', 'exit', 'request', 'holdTurn', 'restore', 'restoreMissing', 'checkMissing', 'sessionState',
    'inspectSource', 'baseBranches', 'cleanupOf', 'continueInProject',
  ]) {
    check(typeof worktree[method] === 'function', 'worktrees exposes ' + method)
  }
  check(Boolean(ctx.get('worktreeUi')), 'worktreeUi Remote service is mounted')
  for (const name of ['enter_worktree', 'exit_worktree']) {
    const tool = ctx.tools.get(name)
    check(Boolean(tool) && typeof tool.execute === 'function', 'tool ' + name + ' is mounted')
  }
  check(ctx.get('worktrees')?.constructor?.name === 'JjWorktreeService', 'worktrees is readable under its service name')

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const control = new AbortController()
    const stream = ctx.get('worktreeUi').follow(session, AbortSignal.any([control.signal, AbortSignal.timeout(15000)]))
    const iterator = stream[Symbol.asyncIterator]()
    let state
    try {
      for (let count = 0; count < 30; count++) {
        const step = await Promise.race([
          iterator.next(),
          sleep(2000).then(() => { throw new Error('worktreeUi.follow timed out') }),
        ])
        if (step.done) break
        state = step.value
        if (state.checkout.state === 'ready') break
      }
    } finally {
      control.abort()
      try { await iterator.return?.() } catch {}
    }
    check(Boolean(state) && state.directory === ROOT, 'worktreeUi.follow reports the session directory', JSON.stringify(state))
    check(state.checkout.state === 'ready' && state.checkout.checkout.branch === 'main', 'worktreeUi.follow inspects the jj workspace', JSON.stringify(state.checkout))
    check(state.worktree.blocker === null, 'worktreeUi.follow reports no blocker for the source workspace', JSON.stringify(state.worktree))
    const bases = await ctx.get('worktreeUi').worktreeBases(session, '', signal)
    check(bases.current?.ref === 'refs/heads/main', 'worktreeUi.worktreeBases lists the current bookmark', JSON.stringify(bases.current))
  })

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const cwd = () => ctx.workingDirectory.get(session)
    const source = jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])
    const created = await worktree.create(agent, { name: 'feat-create' }, signal)
    check(created.path === path.join(ROOT, '.agents', 'worktrees', 'feat-create'), 'create uses the worktree pool directory', created.path)
    check(created.branch === 'feat-create' && created.repositoryRoot === ROOT && created.baseCommit === source, 'create reports branch, root, and base commit', JSON.stringify(created))
    check(cwd() === created.path, 'create moves the session into the workspace')
    const at = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])
    const parent = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@-', '-T', 'commit_id'])
    check(at !== source && parent === source, 'new workspace @ is an empty child of the base commit', at + ' <- ' + parent)
    check(jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', 'feat-create', '-T', 'commit_id']) === at, 'the new bookmark points at the workspace @')
    const listed = jj(ROOT, ['workspace', 'list', '--ignore-working-copy'])
    check(listed.includes('feat-create') && listed.includes('.agents/worktrees/feat-create'), 'the workspace is registered', listed)
    const inspected = await worktree.inspectSource(session, signal)
    check(inspected?.branch === 'feat-create' && inspected?.blocker === null, 'inspectSource reports the created workspace and no blocker', JSON.stringify(inspected))
    const bases = await worktree.baseBranches(session, '', signal)
    check(bases.current?.name === 'feat-create', 'baseBranches reports the current bookmark', JSON.stringify(bases.current))
    check(bases.local.some(branch => branch.ref === 'refs/heads/main'), 'baseBranches lists local bookmarks', JSON.stringify(bases.local))
    const left = await worktree.exit(agent, signal)
    check(left.path === created.path && left.branch === 'feat-create' && left.baseCommit === source, 'exit returns the departed worktree', JSON.stringify(left))
    check(cwd() === ROOT, 'exit returns the session to the source workspace')
    const nested = await worktree.create(agent, { name: 'feat/nested' }, signal)
    check(nested.path === path.join(ROOT, '.agents', 'worktrees', 'feat', 'nested') && nested.branch === 'feat/nested', 'create supports a slash-separated bookmark', JSON.stringify(nested))
    check(cwd() === nested.path, 'a nested workspace becomes the session directory')
    await worktree.exit(agent, signal)
    check(cwd() === ROOT, 'exit leaves a nested workspace')
    const entered = await worktree.enter(agent, { name: 'feat-create' }, signal)
    check(entered.path === created.path && entered.branch === 'feat-create' && entered.repositoryRoot === ROOT, 'enter moves into an existing workspace', JSON.stringify(entered))
    check(cwd() === created.path, 'enter changes the session directory')
    await worktree.exit(agent, signal)
    check(cwd() === ROOT, 'enter is reversible with exit')

    const external = path.join(ROOT, '.agents', 'worktrees', 'external')
    mkdirSync(external, { recursive: true })
    jj(ROOT, ['workspace', 'add', '.agents/worktrees/external', '--name', 'external', '-r', 'main', '--no-colocate'])
    jj(external, ['bookmark', 'create', 'other-bookmark', '-r', '@'])
    const externalEntered = await worktree.enter(agent, { name: 'external' }, signal)
    check(externalEntered.path === external && externalEntered.branch === 'other-bookmark' && externalEntered.repositoryRoot === ROOT, 'enter accepts a registered workspace with a different bookmark', JSON.stringify(externalEntered))
    check(cwd() === external, 'enter on an external workspace changes the session directory')
    await worktree.exit(agent, signal)
    check(cwd() === ROOT, 'exit leaves the external workspace')

    await checkCode(() => worktree.create(agent, { name: 'main' }, signal), 'WORKTREE_ALREADY_EXISTS', 'create refuses an existing bookmark')
    await checkCode(() => worktree.create(agent, { name: 'feat-nope', from: 'refs/heads/nope' }, signal), 'WORKTREE_INVALID_ARGUMENT', 'create refuses an unknown base bookmark')
    await checkCode(() => worktree.request(session, null, 'bad name', signal), 'WORKTREE_INVALID_ARGUMENT', 'request refuses an invalid bookmark name')
    await checkCode(() => worktree.request(session, null, 'main', signal), 'WORKTREE_ALREADY_EXISTS', 'request refuses an existing bookmark')
    await checkCode(() => worktree.request(session, null, 'external', signal), 'WORKTREE_ALREADY_EXISTS', 'request refuses an existing workspace name')
    check(worktree.sessionState(session).request === null, 'rejected requests leave no request record')
  })

  const plain = mkdtempSync(path.join(os.tmpdir(), 'dsh-jj-worktree-plain-'))
  try {
    await withAgent(plain, async ({ agent }) => {
      const session = agent.session
      check(await worktree.inspectSource(session, signal) === undefined, 'inspectSource is undefined outside a jj workspace')
      await checkCode(() => worktree.create(agent, { name: 'feat-plain' }, signal), 'WORKTREE_NOT_A_CHECKOUT', 'create requires a jj workspace')
    })
  } finally {
    rmSync(plain, { recursive: true, force: true })
  }

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const source = jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])
    const remoteMain = jj(REMOTE, ['log', '--no-graph', '--ignore-working-copy', '-r', 'main', '-T', 'commit_id'])
    let created = await worktree.create(agent, { name: 'feat-local', from: 'refs/heads/main' }, signal)
    check(created.baseCommit === source && created.branch === 'feat-local', 'create resolves a local bookmark base', JSON.stringify(created))
    check(jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@-', '-T', 'commit_id']) === source, 'local bookmark base parents the workspace @')
    await worktree.exit(agent, signal)

    created = await worktree.create(agent, { name: 'feat-rev', from: source }, signal)
    check(created.baseCommit === source, 'create accepts a direct revision base', JSON.stringify(created))
    await worktree.exit(agent, signal)

    created = await worktree.create(agent, { name: 'feat-remote', from: 'refs/remotes/origin/main', fetch: true }, signal)
    check(created.baseCommit === remoteMain && created.branch === 'feat-remote', 'create fetches and resolves a remote bookmark base', JSON.stringify(created) + ' expected ' + remoteMain)
    check(jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@-', '-T', 'commit_id']) === remoteMain, 'remote bookmark base parents the workspace @')
    const bases = await worktree.baseBranches(session, 'origin', signal)
    const origin = bases.remotes.find(group => group.name === 'origin')
    check(origin?.branches.some(branch => branch.ref === 'refs/remotes/origin/main'), 'baseBranches lists fetched remote bookmarks', JSON.stringify(bases.remotes))
    check(bases.current === null, 'baseBranches search filters the current bookmark', JSON.stringify(bases.current))
    await worktree.exit(agent, signal)

    created = await worktree.create(agent, { name: 'feat-remote2', from: 'refs/remotes/origin/main' }, signal)
    check(created.baseCommit === remoteMain, 'create resolves an already fetched remote bookmark', JSON.stringify(created))
    await worktree.exit(agent, signal)

    await checkCode(() => worktree.create(agent, { name: 'feat-bad', from: 'refs/heads/main', fetch: true }, signal), 'WORKTREE_INVALID_ARGUMENT', 'fetch requires a remote-tracking base')
    await checkCode(() => worktree.create(agent, { name: 'feat-remote3', from: 'refs/remotes/unknown/main' }, signal), 'WORKTREE_INVALID_ARGUMENT', 'create refuses an unknown remote')
  })

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    await worktree.request(session, null, 'feat-restore', signal)
    await sleep(50)
    let state = worktree.sessionState(session)
    check(state.request?.name === 'feat-restore' && state.request?.from === null, 'request records the requested worktree', JSON.stringify(state.request))
    check(state.editable === true && state.created === null, 'a requested worktree is still editable before creation')
    const created = await worktree.create(agent, { name: 'feat-restore' }, signal)
    await sleep(50)
    state = worktree.sessionState(session)
    check(state.created?.path === created.path && state.created?.branch === 'feat-restore' && state.created?.from === null && state.created?.baseCommit === created.baseCommit, 'a requested creation is projected into session state', JSON.stringify(state.created))
    check(ctx.workingDirectory.get(session) === created.path, 'requested creation moves the session into the workspace')
    const oldAt = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])

    rmSync(created.path, { recursive: true, force: true })
    const missing = await worktree.checkMissing(session, signal)
    check(missing?.branchExists === true, 'checkMissing reports the bookmark when the directory is gone', JSON.stringify(missing))
    await sleep(50)
    check(worktree.sessionState(session).missing?.branchExists === true, 'sessionState exposes the missing worktree')
    await worktree.restoreMissing(agent, signal)
    await sleep(50)
    check(existsSync(created.path), 'restoreMissing recreates the workspace directory')
    const newAt = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])
    const newParent = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@-', '-T', 'commit_id'])
    check(newAt !== oldAt && newParent === oldAt, 'restore moves the existing bookmark onto a new working-copy commit', newAt + ' <- ' + newParent + ' old ' + oldAt)
    check(jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', 'feat-restore', '-T', 'commit_id']) === newAt, 'the restored bookmark points at the new workspace @')
    state = worktree.sessionState(session)
    check(state.missing === null && state.restoration === null && state.created?.path === created.path, 'restoration settles the missing state', JSON.stringify(state))
    check(ctx.workingDirectory.get(session) === created.path, 'restoration keeps the session in its workspace')

    rmSync(created.path, { recursive: true, force: true })
    jj(ROOT, ['bookmark', 'forget', 'feat-restore'])
    const missingLost = await worktree.checkMissing(session, signal)
    check(missingLost?.branchExists === false, 'checkMissing reports a lost bookmark', JSON.stringify(missingLost))
    await worktree.restoreMissing(agent, signal)
    await sleep(50)
    check(existsSync(created.path), 'restoreMissing recreates a lost bookmark workspace')
    const recreatedAt = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@', '-T', 'commit_id'])
    const recreatedParent = jj(created.path, ['log', '--no-graph', '--ignore-working-copy', '-r', '@-', '-T', 'commit_id'])
    check(recreatedParent === created.baseCommit, 'a lost bookmark is recreated at the recorded base commit', recreatedParent + ' vs ' + created.baseCommit)
    check(jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', 'feat-restore', '-T', 'commit_id']) === recreatedAt, 'the recreated bookmark points at the workspace @')
    state = worktree.sessionState(session)
    check(state.missing === null, 'restoring a lost bookmark clears the missing state')
    await worktree.exit(agent, signal)
    check(ctx.workingDirectory.get(session) === ROOT, 'exit works after restoration')
  })

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const created = await worktree.create(agent, { name: 'feat-archive' }, signal)
    await worktree.exit(agent, signal)
    const sessionId = session.id
    await ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    const initial = await waitFor(async () => await worktree.cleanupOf(sessionId, null), 10000, 'archive cleanup')
    const settled = initial.status === 'scheduled' ? await worktree.cleanupOf(sessionId, initial.revision) : initial
    check(settled?.status === 'removed', 'archive cleanup removes a clean workspace', JSON.stringify(settled))
    check(!existsSync(created.path), 'archive cleanup deletes the workspace directory')
    check(!jj(ROOT, ['workspace', 'list', '--ignore-working-copy']).includes('feat-archive'), 'archive cleanup forgets the workspace registration')
    check(jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', 'feat-archive', '-T', 'commit_id']).length === 40, 'archive cleanup retains the bookmark')
  })

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const created = await worktree.create(agent, { name: 'feat-dirty' }, signal)
    writeFileSync(path.join(created.path, 'edit.txt'), 'uncommitted change\n')
    await worktree.exit(agent, signal)
    const sessionId = session.id
    await ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    const initial = await waitFor(async () => await worktree.cleanupOf(sessionId, null), 10000, 'dirty archive cleanup')
    const settled = initial.status === 'scheduled' ? await worktree.cleanupOf(sessionId, initial.revision) : initial
    check(settled?.status === 'retained', 'archive cleanup retains a workspace with changes', JSON.stringify(settled))
    check(existsSync(created.path), 'a retained workspace directory stays on disk')
    check(jj(ROOT, ['workspace', 'list', '--ignore-working-copy']).includes('feat-dirty'), 'a retained workspace stays registered')
  })

  await withAgent(ROOT, async ({ agent }) => {
    const session = agent.session
    const policy = ctx.sandboxPolicy.resolve({ session })
    check(policy.mode === 'workspace-write', 'test sessions run in workspace-write mode', policy.mode)
    await ctx.workingDirectory.ensure(agent, signal)
    const created = await worktree.create(agent, { name: 'feat-commit' }, signal)
    check(ctx.workingDirectory.get(session) === created.path, 'workspace-write creation moves the session')
    const moved = ctx.sandboxPolicy.resolve({ session })
    const sharedRepo = path.join(ROOT, '.jj', 'repo')
    check((moved.additionalWritableRoots ?? []).includes(sharedRepo), 'the shared .jj/repo is granted writable after entering the workspace', JSON.stringify(moved.additionalWritableRoots))
    const inspected = await worktree.inspectSource(session, signal)
    check(inspected?.branch === 'feat-commit' && inspected?.blocker === null, 'workspace-write source inspection sees the granted repository', JSON.stringify(inspected))
    writeFileSync(path.join(created.path, 'work.txt'), 'inside workspace\n')
    const mut = worktree.gitRunner(moved, signal)
    const committed = await mut(created.path, ['commit', '-m', 'from jj workspace'], [0])
    check(committed.exitCode === 0, 'jj commit succeeds in workspace-write mode')
    check(jj(ROOT, ['log', '--no-graph', '--ignore-working-copy', '-r', 'feat-commit', '-T', 'description.first_line()']) === 'from jj workspace', 'commit from the added workspace is recorded')
    check(jj(ROOT, ['file', 'show', '-r', 'feat-commit', 'work.txt']) === 'inside workspace', 'commit contains the file from the added workspace')
    await worktree.exit(agent, signal)
    check(ctx.workingDirectory.get(session) === ROOT, 'exit returns from the committed workspace')
  })

  report.ok = true
  return report
}
