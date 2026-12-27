import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPT = path.join(REPO_DIR, 'scripts', 'sectary-test.mjs')

function tail(text, limit) {
  return text.length <= limit ? text : text.slice(-limit)
}

function redact(text) {
  return text
    .replace(/token=[^\s&"']+/g, 'token=<redacted>')
    .replace(/sect_[A-Za-z0-9_-]+/g, 'sect_<redacted>')
    .replace(/dsh-auth-[A-Za-z0-9_-]+=[^;\s]+/g, 'dsh-auth-<redacted>')
}

test('real isolated DSH loads sectary, serves its client bundle and enforces RPC/API authentication', t => {
  const result = spawnSync(process.execPath, [SCRIPT, 'verify'], {
    cwd: REPO_DIR,
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error) assert.fail(`sectary integration script could not complete: ${result.error.message}`)
  const stdout = result.stdout ?? ''
  const stderr = redact(result.stderr ?? '')
  if (result.status === 0 && stdout.startsWith('SKIP:')) {
    t.skip(stdout.trim())
    return
  }
  assert.equal(
    result.status,
    0,
    `integration verification failed (exit ${result.status})\nstdout:\n${redact(tail(stdout, 2500))}\nstderr:\n${tail(stderr, 3500)}`,
  )
  assert.match(stdout, /^OK plugin installed into isolated profile node_modules/mu)
  assert.match(stdout, /^OK composed config mounts the sectary host row and the discoverable sectary preset/mu)
  assert.match(stdout, /^OK page boot graph and \/plugins route serve the sectary client bundle/mu)
  assert.match(stdout, /^OK owner RPC reports a ready hidden core session/mu)
  assert.match(stdout, /^OK isolated web server stopped and its temporary DSH home was removed/mu)
  assert.match(stdout, /^OK integration verification passed \(\d+ checks\)$/mu)
})
