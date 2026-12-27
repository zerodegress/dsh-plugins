import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventHub } from '../lib/host/events.js'
import { SectaryError } from '../lib/host/errors.js'

function isSectaryError(code, status) {
  return error => {
    assert.ok(error instanceof SectaryError, `expected SectaryError, got ${error}`)
    assert.equal(error.code, code)
    assert.equal(error.httpStatus, status)
    return true
  }
}

test('EventHub validates its constructor options', () => {
  assert.throws(() => new EventHub(0), RangeError)
  assert.throws(() => new EventHub(-1), RangeError)
  assert.throws(() => new EventHub(1.5), RangeError)
  assert.throws(() => new EventHub(4, -1), RangeError)
  assert.throws(() => new EventHub(4, 1.5), RangeError)
  const hub = new EventHub(1, 0)
  assert.equal(hub.cursor, 0)
})

test('EventHub assigns increasing cursors and returns events without a cursor baseline', async () => {
  const hub = new EventHub()
  const first = hub.publish({ type: 'invalidate', sections: ['conversation'] })
  const second = hub.publish({ type: 'conversation.delta', text: 'hello', turn: 1, step: 1 })
  assert.equal(first.cursor, 1)
  assert.equal(second.cursor, 2)
  assert.equal(hub.cursor, 2)
  assert.deepEqual(await hub.poll({}), { cursor: 2, events: [], reset: false })
  assert.deepEqual(await hub.poll({ cursor: 0 }), {
    cursor: 2,
    events: [first, second],
    reset: false,
  })
  assert.deepEqual(await hub.poll({ cursor: 2, timeoutMs: 0 }), { cursor: 2, events: [], reset: false })
})

test('EventHub filters only invalidate events by requested sections', async () => {
  const hub = new EventHub()
  hub.publish({ type: 'invalidate', sections: ['conversation'] })
  const tasks = hub.publish({ type: 'invalidate', sections: ['tasks', 'soul'] })
  const delta = hub.publish({ type: 'conversation.delta', text: 'stream' })
  const filtered = await hub.poll({ cursor: 0, sections: ['tasks'] })
  assert.deepEqual(filtered, { cursor: 3, events: [tasks, delta], reset: false })
  assert.deepEqual((await hub.poll({ cursor: 0, sections: [] })).events.map(event => event.cursor), [1, 2, 3])
  assert.deepEqual((await hub.poll({ cursor: 0, sections: ['soul'] })).events.map(event => event.cursor), [2, 3])
})

test('EventHub reports reset when the cursor is ahead of or older than retained events', async () => {
  const hub = new EventHub(2)
  for (let index = 0; index < 4; index += 1) hub.publish({ type: 'invalidate', sections: ['status'] })
  assert.deepEqual(await hub.poll({ cursor: 5, timeoutMs: 0 }), { cursor: 4, events: [], reset: true })
  assert.deepEqual(await hub.poll({ cursor: 0, timeoutMs: 0 }), { cursor: 4, events: [], reset: true })
  const retained = await hub.poll({ cursor: 2, timeoutMs: 0 })
  assert.equal(retained.reset, false)
  assert.deepEqual(retained.events.map(event => event.cursor), [3, 4])
})

test('EventHub wakes a waiting poll when an event arrives', async () => {
  const hub = new EventHub()
  const started = Date.now()
  const waiting = hub.poll({ cursor: 0, timeoutMs: 2000 })
  setTimeout(() => hub.publish({ type: 'conversation.delta', text: 'late' }), 20)
  const result = await waiting
  assert.equal(result.cursor, 1)
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].text, 'late')
  assert.ok(Date.now() - started < 1000)
})

test('EventHub returns an empty result when the wait expires and clamps the maximum wait', async () => {
  const hub = new EventHub(16, 30)
  const immediate = await hub.poll({ cursor: 0, timeoutMs: -5 })
  assert.deepEqual(immediate, { cursor: 0, events: [], reset: false })
  const started = Date.now()
  const result = await hub.poll({ cursor: 0, timeoutMs: 5000 })
  const elapsed = Date.now() - started
  assert.deepEqual(result, { cursor: 0, events: [], reset: false })
  assert.ok(elapsed >= 15, `expected a real wait, elapsed ${elapsed}ms`)
  assert.ok(elapsed < 1000, `expected the maximum timeout to clamp, elapsed ${elapsed}ms`)
})

test('EventHub rejects an aborted poll and an aborted wait with the unavailable code', async () => {
  const hub = new EventHub()
  await assert.rejects(hub.poll({ cursor: 0, timeoutMs: 1000 }, AbortSignal.abort()), isSectaryError('sectary/unavailable', 499))
  const controller = new AbortController()
  const waiting = hub.poll({ cursor: 0, timeoutMs: 2000 }, controller.signal)
  setTimeout(() => controller.abort(), 15)
  await assert.rejects(waiting, isSectaryError('sectary/unavailable', 499))
})

test('EventHub shutdown wakes waiters and refuses further work', async () => {
  const hub = new EventHub()
  hub.publish({ type: 'invalidate', sections: ['status'] })
  const waiting = hub.poll({ cursor: 1, timeoutMs: 2000 })
  setTimeout(() => hub.shutdown(), 15)
  await assert.rejects(waiting, isSectaryError('sectary/unavailable', 503))
  await assert.rejects(hub.poll({ cursor: 1 }), isSectaryError('sectary/unavailable', 503))
  assert.throws(() => hub.publish({ type: 'invalidate', sections: ['status'] }), isSectaryError('sectary/unavailable', 503))
  hub.shutdown()
  assert.equal(hub.cursor, 1)
})
