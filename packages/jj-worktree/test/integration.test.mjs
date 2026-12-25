import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..')
const BUNDLE_NAME = '@zerodegress/dsh-jj-worktree'

function jj(cwd, args) {
  const result = spawnSync('jj', ['--no-pager', '--color=never', ...args], { cwd, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error('jj ' + args.join(' ') + ' failed in ' + cwd + ': ' + (result.stderr ?? result.stdout ?? ''))
  }
  return result.stdout.trim()
}

function runCli(args, env, timeout = 120000) {
  try {
    return execFileSync('dsh', args, {
      cwd: REPO_ROOT, env, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    throw new Error('dsh ' + args.join(' ') + ' failed: ' + (error.stderr ?? error.message))
  }
}

function redact(text) {
  return text.replace(/token=[^\s]+/g, 'token=<redacted>')
}

async function bootProfile(env, overlay) {
  const child = spawn('dsh', [
    '--profile', 'jjtest', '--patch', overlay, '--no-open', '--port', '0',
  ], { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-80000) })
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-80000) })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), 3000).unref()
  }, 180000)
  try {
    const { code, signal } = await new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })))
    return { code, signal, stdout, stderr, timedOut }
  } finally {
    clearTimeout(timer)
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }
}

function setupRepos(tempRoot) {
  const work = path.join(tempRoot, 'work')
  mkdirSync(work, { recursive: true })
  const target = path.join(work, 'target')
  const remote = path.join(work, 'remote')
  mkdirSync(target)
  mkdirSync(remote)
  jj(remote, ['git', 'init', '--colocate'])
  jj(remote, ['config', 'set', '--repo', 'user.name', 'jj-worktree-test'])
  jj(remote, ['config', 'set', '--repo', 'user.email', 'jj-worktree-test@example.invalid'])
  writeFileSync(path.join(remote, 'remote.txt'), 'remote base\n')
  jj(remote, ['describe', '-m', 'remote base'])
  jj(remote, ['bookmark', 'create', 'main', '-r', '@'])
  jj(target, ['git', 'init', '--no-colocate'])
  jj(target, ['config', 'set', '--repo', 'user.name', 'jj-worktree-test'])
  jj(target, ['config', 'set', '--repo', 'user.email', 'jj-worktree-test@example.invalid'])
  writeFileSync(path.join(target, 'base.txt'), 'base\n')
  jj(target, ['describe', '-m', 'base'])
  jj(target, ['bookmark', 'create', 'main', '-r', '@'])
  jj(target, ['git', 'remote', 'add', 'origin', realpathSync(remote)])
  return { root: realpathSync(target), remote: realpathSync(remote) }
}

const dshVersion = spawnSync('dsh', ['--version'], { cwd: REPO_ROOT, encoding: 'utf8' })
const hasJj = spawnSync('jj', ['--version'], { encoding: 'utf8' }).status === 0

test('isolated DSH profile loads the jj worktree bundle and passes real jj scenarios', {
  skip: dshVersion.status !== 0 || !hasJj ? (dshVersion.status !== 0 ? 'dsh is not available in the test environment' : 'jj is not installed') : false,
  timeout: 300000,
}, async (t) => {
  assert.equal(dshVersion.status, 0)
  const scratch = path.join(REPO_ROOT, '.dsh')
  mkdirSync(scratch, { recursive: true })
  const tempRoot = mkdtempSync(path.join(scratch, 'jj-worktree-test-'))
  t.after(() => {
    const resolved = path.resolve(tempRoot)
    assert.ok(resolved.startsWith(scratch + path.sep), 'temporary root must stay under .dsh')
    rmSync(resolved, { recursive: true, force: true })
  })
  mkdirSync(path.join(tempRoot, 'home'), { recursive: true })
  const repos = setupRepos(tempRoot)
  const env = {
    ...process.env,
    DSH_HOME: path.join(tempRoot, 'home'),
    DSH_PERMISSION_MODE: 'workspace-write',
    JJ_WT_REPO: repos.root,
    JJ_WT_REMOTE: repos.remote,
    JJ_WT_TEMP: tempRoot,
    JJ_WT_RESULT: path.join(tempRoot, 'result.json'),
  }
  for (const key of ['DSH_INSTALL_DIR', 'DSH_NODE_EXECUTABLE', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_WEB_URL']) delete env[key]
  runCli(['--profile', 'jjtest', '--from-default-profile', 'web', '--dump-default-config'], env)
  runCli(['plugin', '--profile', 'jjtest', 'add', 'file:' + PACKAGE_DIR], env)
  const profileManifestPath = path.join(tempRoot, 'home', 'profiles', 'jjtest', 'package.json')
  const profileManifest = JSON.parse(readFileSync(profileManifestPath, 'utf8'))
  profileManifest.dsh = profileManifest.dsh ?? {}
  profileManifest.dsh.profile = profileManifest.dsh.profile ?? {}
  const bundles = Array.isArray(profileManifest.dsh.profile.bundles) ? profileManifest.dsh.profile.bundles : []
  if (!bundles.includes(BUNDLE_NAME)) {
    profileManifest.dsh.profile.bundles = [...bundles, BUNDLE_NAME]
    writeFileSync(profileManifestPath, JSON.stringify(profileManifest, null, 2) + '\n')
  }
  assert.ok(existsSync(path.join(tempRoot, 'home', 'profiles', 'jjtest', 'node_modules', '@zerodegress', 'dsh-jj-worktree', 'package.json')), 'installed bundle is present in the isolated profile')
  const overlay = path.join(PACKAGE_DIR, 'test', 'fixtures', 'overlay.yml')
  const result = await bootProfile(env, overlay)
  const resultPath = env.JJ_WT_RESULT
  const logs = 'stdout:\n' + redact(result.stdout).slice(-4000) + '\nstderr:\n' + redact(result.stderr).slice(-4000)
  assert.ok(existsSync(resultPath), 'booted profile wrote test results (exit ' + result.code + ', signal ' + result.signal + ', timedOut ' + result.timedOut + ')\n' + logs)
  const report = JSON.parse(readFileSync(resultPath, 'utf8'))
  if (!report.ok) {
    assert.fail('jj-worktree scenarios failed: ' + report.error + '\n' + (report.stack ?? '') + '\n' + logs)
  }
  assert.equal(result.code, 0, 'booted profile exited cleanly\n' + logs)
  assert.ok(report.checks.length >= 30, 'scenarios executed a meaningful number of checks: ' + report.checks.length)
  t.diagnostic('DSH ' + dshVersion.stdout.trim() + ': ' + report.checks.length + ' checks passed in isolated profile')
})
