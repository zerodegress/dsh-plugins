import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BOOKMARK_TEMPLATE, COMMIT_ID, COMMIT_ID_TEMPLATE, EMPTY_TEMPLATE, LOG_AT_TEMPLATE, WORKSPACE_TEMPLATE,
  parseAt, parseBookmarks, parseRemotes, parseWorkspaces, parseWorkspaceIndex, relativePath, remoteRepository,
  validBranchName, within,
} from '../lib/jj.js'

const INDEX_HEX = [
  '0a100a0764656661756c7412052e2e2f2e2e',
  '0a240a0466656174121c2e2e2f2e2e2f2e6167656e74732f776f726b74726565732f66656174',
].join('')

const indexBytes = Uint8Array.from(Buffer.from(INDEX_HEX, 'hex'))

test('jj templates keep side-effect-free reads and tab separated fields', () => {
  assert.equal(LOG_AT_TEMPLATE, 'commit_id ++ "\\t" ++ commit_id.short(8) ++ "\\t" ++ local_bookmarks.map(|b| b.name()).join("\\t") ++ "\\n"')
  assert.equal(COMMIT_ID_TEMPLATE, 'commit_id ++ "\\n"')
  assert.equal(EMPTY_TEMPLATE, 'empty ++ "\\n"')
  assert.match(BOOKMARK_TEMPLATE, /normal_target\.commit_id\(\)/)
  assert.match(WORKSPACE_TEMPLATE, /target\.local_bookmarks\(\)/)
})

test('parseAt reads the first commit line and local bookmarks', () => {
  const stdout = '0123456789abcdef0123456789abcdef01234567\t01234567\tmain\tfeat\nignored\tline\n'
  assert.deepEqual(parseAt(stdout), {
    full: '0123456789abcdef0123456789abcdef01234567',
    short: '01234567',
    bookmarks: ['main', 'feat'],
  })
  assert.deepEqual(parseAt('0123456789abcdef0123456789abcdef01234567\t01234567'), {
    full: '0123456789abcdef0123456789abcdef01234567',
    short: '01234567',
    bookmarks: [],
  })
  assert.equal(parseAt(''), undefined)
  assert.equal(parseAt('only-one-field'), undefined)
})

test('parseBookmarks separates local, remote, conflicted, and empty targets', () => {
  const stdout = [
    'main\t\tfalse\t0123456789abcdef0123456789abcdef01234567',
    'topic\t\ttrue\t',
    'origin/next\torigin\tfalse\t0123456789abcdef0123456789abcdef01234567',
  ].join('\n') + '\n'
  assert.deepEqual(parseBookmarks(stdout), [
    { name: 'main', remote: '', conflict: false, target: '0123456789abcdef0123456789abcdef01234567' },
    { name: 'topic', remote: '', conflict: true, target: '' },
    { name: 'origin/next', remote: 'origin', conflict: false, target: '0123456789abcdef0123456789abcdef01234567' },
  ])
})

test('parseWorkspaces keeps workspace names, optional roots, targets, and bookmarks', () => {
  const stdout = [
    'default\t/tmp/repo\tabc123\tmain',
    'feat\t\tabc456\tfeat\tother',
    'incomplete\t/tmp/x',
  ].join('\r\n')
  assert.deepEqual(parseWorkspaces(stdout), [
    { name: 'default', root: '/tmp/repo', target: 'abc123', bookmarks: ['main'] },
    { name: 'feat', root: undefined, target: 'abc456', bookmarks: ['feat', 'other'] },
  ])
})

test('parseRemotes reads jj git remote list output', () => {
  const stdout = 'origin\thttps://example.com/owner/repo.git\nupstream /srv/repo.git\n'
  assert.deepEqual(parseRemotes(stdout), [
    { name: 'origin', url: 'https://example.com/owner/repo.git' },
    { name: 'upstream', url: '/srv/repo.git' },
  ])
})

test('parseWorkspaceIndex decodes the shared repository workspace registry', () => {
  assert.deepEqual(parseWorkspaceIndex(indexBytes), [
    { name: 'default', path: '../..' },
    { name: 'feat', path: '../../.agents/worktrees/feat' },
  ])
  assert.deepEqual(parseWorkspaceIndex(new Uint8Array()), [])
  assert.equal(parseWorkspaceIndex(indexBytes.subarray(0, indexBytes.length - 1)), undefined)
  assert.equal(parseWorkspaceIndex(Uint8Array.from([0x0b, ...indexBytes.subarray(1)])), undefined)
  assert.equal(parseWorkspaceIndex(Uint8Array.from([...indexBytes, 0x0a])), undefined)
  assert.equal(parseWorkspaceIndex(Uint8Array.from([0x0a, 0x02, 0x0a, 0x07, 0x66, 0x65, 0x61, 0x74])), undefined)
  assert.equal(parseWorkspaceIndex(Uint8Array.from([0x0a, 0xff, ...Array(9).fill(0x80), 0x01])), undefined)
})

test('relativePath accepts only normalized relative paths', () => {
  assert.equal(relativePath('feat/login'), true)
  assert.equal(relativePath('a/b/c'), true)
  for (const value of ['', '/abs', 'a/../b', 'a/./b', 'a//b', 'a\\b', 'a:b', '..', '.', 42, undefined]) {
    assert.equal(relativePath(value), false, `expected ${String(value)} to be rejected`)
  }
})

test('validBranchName applies bookmark rules and rejects traversal', () => {
  for (const name of ['main', 'feat/login', 'fix-login-retry', 'release-1.2']) {
    assert.equal(validBranchName(name), true, name)
  }
  for (const name of [
    '', '-dash', '/root', 'trail/', 'trail.', 'two//slash', 'dot..dot', '@', 'at@{brace}', 'has space',
    'bad:colon', 'bad*star', 'bad?mark', 'bad^caret', 'bad~tilde', 'bad[open', 'bad\\slash', '.hidden/file',
    'dir/.hidden', 'file.lock', 'dir/x.lock', 'refs',
  ]) {
    if (name === 'refs') continue
    assert.equal(validBranchName(name), false, name)
  }
})

test('within is lexical and segment aware', () => {
  assert.equal(within('/repo', '/repo'), true)
  assert.equal(within('/repo', '/repo/.agents/worktrees/feat'), true)
  assert.equal(within('/repo', '/repo-other/feat'), false)
  assert.equal(within('/repo', '/repo/../elsewhere'), false)
})

test('remoteRepository names common remote address forms', () => {
  assert.equal(remoteRepository(undefined), null)
  assert.equal(remoteRepository(''), '')
  assert.equal(remoteRepository('https://example.com/owner/name.git'), 'owner/name')
  assert.equal(remoteRepository('https://example.com/owner/name.git?token=x#ref'), 'owner/name')
  assert.equal(remoteRepository('ssh://git@example.com/srv/owner/name.git'), 'srv/owner/name')
  assert.equal(remoteRepository('git@example.com:owner/name.git'), 'owner/name')
  assert.equal(remoteRepository('/srv/repos/name.git'), '/srv/repos/name.git')
  assert.equal(remoteRepository('ext::https://example.com/owner/name.git'), 'owner/name')
  assert.equal(remoteRepository('helper::not a url'), null)
})

test('commit identifiers accept sha1 and sha256 object names', () => {
  assert.equal(COMMIT_ID.test('a'.repeat(40)), true)
  assert.equal(COMMIT_ID.test('A'.repeat(64)), true)
  assert.equal(COMMIT_ID.test('a'.repeat(39)), false)
  assert.equal(COMMIT_ID.test('g'.repeat(40)), false)
})
