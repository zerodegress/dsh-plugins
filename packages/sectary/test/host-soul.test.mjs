import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { SectaryError } from '../lib/host/errors.js'
import { DEFAULT_SOUL, SoulStore } from '../lib/host/soul.js'

async function makeStore(t, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-sectary-soul-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const soulPath = path.join(root, 'config', 'sectary', 'SOUL.md')
  const store = new SoulStore(
    soulPath,
    options.displayPath ?? 'config/sectary/SOUL.md',
    options.maxBytes,
    options.defaultContent,
  )
  return { root, store, soulPath }
}

function isSectaryError(code, status) {
  return error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, code)
    assert.equal(error.httpStatus, status)
    return true
  }
}

test('SoulStore initializes a missing SOUL.md from the default content', async t => {
  const { store, soulPath } = await makeStore(t)
  assert.equal(store.prompt(), DEFAULT_SOUL)
  const missing = await store.read()
  assert.equal(missing.state.exists, false)
  assert.equal(missing.state.bytes, 0)
  assert.match(missing.state.error ?? '', /unable to read SOUL\.md/u)
  assert.equal(missing.content, '')
  await store.ensureDefault()
  const result = await store.read()
  assert.equal(result.content, DEFAULT_SOUL)
  assert.deepEqual(result.state, {
    path: soulPath,
    displayPath: 'config/sectary/SOUL.md',
    exists: true,
    bytes: Buffer.byteLength(DEFAULT_SOUL, 'utf8'),
  })
  assert.equal(await readFile(soulPath, 'utf8'), DEFAULT_SOUL)
  await store.write('Custom soul')
  await store.ensureDefault()
  assert.equal(await readFile(soulPath, 'utf8'), 'Custom soul')
})

test('SoulStore writes, reads and resets SOUL.md and updates its prompt', async t => {
  const { store, soulPath, root } = await makeStore(t)
  const custom = '# 私人秘书\n\nAlways confirm before scheduling.\n'
  const written = await store.write(custom)
  assert.equal(written.content, custom)
  assert.equal(written.state.bytes, Buffer.byteLength(custom, 'utf8'))
  assert.equal(written.state.exists, true)
  assert.equal(await readFile(soulPath, 'utf8'), custom)
  assert.equal(store.prompt(), custom)
  assert.deepEqual((await store.read()).content, custom)
  assert.deepEqual((await readdir(path.dirname(soulPath))).filter(name => name.endsWith('.tmp')), [])

  const reset = await store.reset()
  assert.equal(reset.content, DEFAULT_SOUL)
  assert.equal(await readFile(soulPath, 'utf8'), DEFAULT_SOUL)
  assert.equal(store.prompt(), DEFAULT_SOUL)
  assert.ok(root.startsWith(os.tmpdir()))
})

test('SoulStore enforces the byte limit before modifying the file', async t => {
  const { store, soulPath } = await makeStore(t, { maxBytes: 4, defaultContent: 'base' })
  await store.read()
  const twoChars = await store.write('éé')
  assert.equal(twoChars.state.bytes, 4)
  await assert.rejects(store.write('ééé'), isSectaryError('soul_too_large', 413))
  assert.equal(await readFile(soulPath, 'utf8'), 'éé')
  const defaultStore = new SoulStore(path.join(os.tmpdir(), 'unused-sectary-path'), 'unused')
  assert.equal(defaultStore.maxBytes, 65_536)
  await assert.rejects(defaultStore.write('x'.repeat(65_537)), isSectaryError('soul_too_large', 413))
})

test('SoulStore falls back to the last good content for invalid UTF-8 and oversized files', async t => {
  const { store, soulPath } = await makeStore(t, { maxBytes: 64 })
  const good = 'A dependable secretary.'
  await store.write(good)
  await writeFile(soulPath, Buffer.from([0xff, 0xfe, 0x00]))
  const invalid = await store.read()
  assert.equal(invalid.content, good)
  assert.equal(invalid.state.exists, true)
  assert.equal(invalid.state.bytes, 3)
  assert.match(invalid.state.error ?? '', /UTF-8/u)
  assert.equal(store.prompt(), good)

  await writeFile(soulPath, 'x'.repeat(65))
  const oversized = await store.read()
  assert.equal(oversized.content, good)
  assert.equal(oversized.state.exists, true)
  assert.equal(oversized.state.bytes, 65)
  assert.match(oversized.state.error ?? '', /exceeds 64 bytes/u)

  const restored = await store.write('Recovered.')
  assert.equal(restored.state.error, undefined)
  assert.equal(restored.content, 'Recovered.')
})

test('SoulStore restores the last good backup in a new instance after external corruption', async t => {
  const { store, soulPath } = await makeStore(t)
  const good = 'Persisted across restart.'
  await store.write(good)
  await writeFile(soulPath, Buffer.from([0xc3, 0x28]))
  const restarted = new SoulStore(soulPath, 'config/sectary/SOUL.md')
  const result = await restarted.read()
  assert.equal(result.content, good)
  assert.equal(result.state.exists, true)
  assert.match(result.state.error ?? '', /UTF-8/u)
  assert.equal(restarted.prompt(), good)
})

test('SoulStore reports a deleted SOUL.md with fallback content until it is recreated', async t => {
  const { store, soulPath } = await makeStore(t)
  await store.write('Keep me.')
  await unlink(soulPath)
  const result = await store.read()
  assert.equal(result.state.exists, false)
  assert.equal(result.state.bytes, 0)
  assert.match(result.state.error ?? '', /unable to read SOUL\.md/u)
  assert.equal(result.content, 'Keep me.')
  await store.ensureDefault()
  const recreated = await store.read()
  assert.equal(recreated.state.exists, true)
  assert.equal(recreated.content, DEFAULT_SOUL)
  assert.equal(await readFile(soulPath, 'utf8'), DEFAULT_SOUL)
})

test('SoulStore reports an unreadable path without throwing', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-sectary-soul-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const blocker = path.join(root, 'blocker')
  await writeFile(blocker, 'not a directory')
  const store = new SoulStore(path.join(blocker, 'SOUL.md'), 'blocked/SOUL.md')
  const result = await store.read()
  assert.equal(result.state.exists, false)
  assert.equal(result.state.bytes, 0)
  assert.match(result.state.error ?? '', /unable to read SOUL\.md/u)
  assert.equal(result.content, '')
})

test('SoulStore prompt reflects direct edits and falls back to the last valid content', async t => {
  const { store, soulPath } = await makeStore(t, { maxBytes: 24, defaultContent: 'base' })
  await store.ensureDefault()
  await store.read()
  await writeFile(soulPath, 'Edited on disk')
  assert.equal(store.prompt(), 'Edited on disk')
  await writeFile(soulPath, 'x'.repeat(25))
  assert.equal(store.prompt(), 'Edited on disk')
  await writeFile(soulPath, Buffer.from([0xff, 0xfe]))
  assert.equal(store.prompt(), 'Edited on disk')
  await unlink(soulPath)
  assert.equal(store.prompt(), 'Edited on disk')
  await store.ensureDefault()
  await store.read()
  await unlink(soulPath)
  assert.equal(store.prompt(), 'base')
})
