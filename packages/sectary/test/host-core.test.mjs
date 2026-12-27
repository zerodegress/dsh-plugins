import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { DEFAULT_SOUL } from '../lib/host/soul.js'
import { SECTARY_API_BASE, SECTARY_ERROR_CODES, SECTARY_PRESET, SECTARY_RPC_CHANNEL, SECTARY_VERSION } from '../lib/shared.js'
import { createMemoryDomain, makeFakeAgent, makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

function isSectaryError(code, status) {
  return error => {
    assert.ok(error instanceof SectaryError, `expected SectaryError, got ${error}`)
    assert.equal(error.code, code)
    assert.equal(error.httpStatus, status)
    return true
  }
}

async function startService(t, ctx, config) {
  const service = new SectaryService(ctx, config)
  t.after(async () => { await service.stop() })
  await service.start()
  return service
}

test('SectaryService creates a hidden side-origin core session and mounts RPC and API routes', async t => {
  const home = await useFakeDshHome(t)
  const { ctx, calls, domain, agentsMap } = makeFakeContext({ coreSessionId: 'core-1' })
  const service = await startService(t, ctx)

  assert.deepEqual(calls.agentsCreate, [{
    meta: { cwd: path.join(home, 'data', 'sectary'), agentPreset: SECTARY_PRESET, origin: 'side' },
    agentOptions: { provider: 'mock', model: 'mock-model' },
    setup: true,
  }])
  assert.deepEqual(calls.agentsResume, [])
  assert.equal(domain.state.global().coreSessionId, 'core-1')
  assert.ok(agentsMap.get('core-1'))
  assert.equal(calls.webRoutes.length, 1)
  assert.equal(calls.webRoutes[0].kind, 'prefix')
  assert.equal(calls.webRoutes[0].path, SECTARY_API_BASE)
  assert.equal(calls.webRoutes[0].auth, 'anonymous')
  assert.equal(calls.rpcChannels.length, 1)
  assert.equal(calls.rpcChannels[0].channel, SECTARY_RPC_CHANNEL)
  assert.equal(typeof calls.rpcChannels[0].handler, 'function')

  const status = await service.status()
  assert.equal(status.version, SECTARY_VERSION)
  assert.equal(status.state, 'ready')
  assert.equal(status.preset, SECTARY_PRESET)
  assert.equal(status.sessionId, 'core-1')
  assert.equal(status.cwd, path.join(home, 'data', 'sectary'))
  assert.equal(status.apiBasePath, SECTARY_API_BASE)
  assert.equal(status.error, undefined)
  assert.equal(status.soul.path, path.join(home, 'config', 'sectary', 'SOUL.md'))
  assert.ok(status.soul.displayPath.endsWith('/config/sectary/SOUL.md'))
  assert.equal(status.soul.exists, true)
  assert.equal(status.soul.bytes, Buffer.byteLength(DEFAULT_SOUL, 'utf8'))
  assert.equal(await readFile(status.soul.path, 'utf8'), DEFAULT_SOUL)

  await service.stop()
  await service.stop()
  assert.deepEqual(calls.disposedAgents, ['core-1'])
  assert.equal(domain.stats.closes, 1)
})

test('SectaryService resumes the persisted core session and rebuilds conversation history from the log', async t => {
  await useFakeDshHome(t)
  const events = [
    { type: 'turn/start', seq: 1, time: 1_000, data: { turn: 1 } },
    { type: 'step/start', seq: 2, time: 1_001, data: { turn: 1, step: 1 } },
    { type: 'user/message', seq: 3, time: 1_002, data: { id: 'm-user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello' }] } },
    { type: 'assistant/message', seq: 4, time: 1_003, data: { turn: 1, step: 1, message: { id: 'm-assistant', content: [{ type: 'text', text: 'Hi there' }] } } },
    { type: 'tool/call', seq: 5, time: 1_004, data: { turn: 1, step: 1, callId: 'call-1', name: 'sectary_task_list', arguments: '{"x":1}' } },
    { type: 'tool/result', seq: 6, time: 1_005, data: { turn: 1, step: 1, message: { id: 'm-tool', toolCallId: 'call-1', content: [{ type: 'text', text: 'tools' }] } } },
    { type: 'assistant/message', seq: 7, time: 1_006, data: { turn: 1, step: 2, interrupted: true, message: { id: 'm-interrupted', content: [{ type: 'text', text: 'partial' }] } } },
    { type: 'turn/end', seq: 8, time: 1_007, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const agent = makeFakeAgent({ id: 'core-old', events })
  const domain = createMemoryDomain({ global: { coreSessionId: 'core-old' } })
  const { ctx, calls } = makeFakeContext({ domain, initialAgents: [agent] })
  const service = await startService(t, ctx)

  assert.deepEqual(calls.agentsCreate, [])
  assert.deepEqual(calls.agentsResume, [{ resumeSessionId: 'core-old', agentOptions: { provider: 'mock', model: 'mock-model' }, setup: true }])
  const status = await service.status()
  assert.equal(status.state, 'ready')
  assert.equal(status.sessionId, 'core-old')
  assert.equal(status.error, undefined)

  const history = await service.conversationHistory({})
  assert.equal(history.active, true)
  assert.equal(history.running, false)
  assert.equal(history.truncated, false)
  assert.equal(history.nextBefore, undefined)
  assert.deepEqual(history.messages, [
    { id: 'm-user', role: 'user', text: 'Hello', seq: 3, time: 1_002, turn: 1, step: 1, state: 'complete' },
    { id: 'm-assistant', role: 'assistant', text: 'Hi there', seq: 4, time: 1_003, turn: 1, step: 1, state: 'complete' },
    { id: 'tool-call:call-1', role: 'tool', text: '{"x":1}', seq: 5, time: 1_004, turn: 1, step: 1, state: 'complete', toolCallId: 'call-1', toolName: 'sectary_task_list', toolStatus: 'running' },
    { id: 'm-tool', role: 'tool', text: 'tools', seq: 6, time: 1_005, turn: 1, step: 1, state: 'complete', toolCallId: 'call-1', toolName: 'sectary_task_list', toolStatus: 'done' },
    { id: 'm-interrupted', role: 'assistant', text: 'partial', seq: 7, time: 1_006, turn: 1, step: 2, state: 'error' },
  ])
  const page = await service.conversationHistory({ limit: 2 })
  assert.equal(page.truncated, true)
  assert.equal(page.nextBefore, 6)
  assert.deepEqual(page.messages.map(message => message.seq), [6, 7])
  const older = await service.conversationHistory({ before: 6 })
  assert.equal(older.truncated, false)
  assert.deepEqual(older.messages.map(message => message.seq), [3, 4, 5])
})

test('SectaryService reports resume and create failures as unavailable but remains inspectable', async t => {
  await useFakeDshHome(t)
  {
    const domain = createMemoryDomain({ global: { coreSessionId: 'core-bad' } })
    const { ctx } = makeFakeContext({ domain, resumeError: new Error('resume failed') })
    const service = await startService(t, ctx)
    const status = await service.status()
    assert.equal(status.state, 'unavailable')
    assert.equal(status.sessionId, 'core-bad')
    assert.equal(status.error, 'unable to resume internal session')
    await assert.rejects(service.conversationSend({ text: 'Hello' }), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, 'unavailable')
      assert.equal(error.httpStatus, 503)
      assert.deepEqual(error.details, { resource: 'core' })
      return true
    })
    const history = await service.conversationHistory({})
    assert.equal(history.active, false)
    assert.equal(history.running, false)
    assert.deepEqual(history.messages, [])
  }
  {
    const { ctx, calls } = makeFakeContext({ createError: new Error('create failed') })
    const service = await startService(t, ctx)
    const status = await service.status()
    assert.equal(status.state, 'unavailable')
    assert.equal(status.sessionId, undefined)
    assert.equal(status.error, 'unable to create internal session')
    assert.equal(calls.webRoutes.length, 1)
    assert.equal((await service.conversationCancel()).cancelled, false)
  }
})

test('SectaryService reads, writes and resets SOUL.md and keeps the prompt in sync', async t => {
  const home = await useFakeDshHome(t)
  const { ctx } = makeFakeContext({ coreSessionId: 'core-soul' })
  const service = await startService(t, ctx)
  const initial = await service.soulRead()
  assert.equal(initial.content, DEFAULT_SOUL)
  assert.equal(initial.state.exists, true)
  assert.equal(service.soulPrompt(), DEFAULT_SOUL)

  const custom = '# Sectary\n\nBe brief.'
  const written = await service.soulWrite({ content: custom })
  assert.equal(written.content, custom)
  assert.equal(written.state.bytes, Buffer.byteLength(custom, 'utf8'))
  assert.equal(service.soulPrompt(), custom)
  assert.equal(await readFile(path.join(home, 'config', 'sectary', 'SOUL.md'), 'utf8'), custom)

  await assert.rejects(service.soulWrite({ content: 'x'.repeat(65_537) }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'soul_too_large')
    assert.equal(error.httpStatus, 413)
    return true
  })
  assert.equal(await readFile(path.join(home, 'config', 'sectary', 'SOUL.md'), 'utf8'), custom)

  const reset = await service.soulReset()
  assert.equal(reset.content, DEFAULT_SOUL)
  assert.equal(service.soulPrompt(), DEFAULT_SOUL)
})

test('SectaryService deduplicates conversation sends and routes followup and steer modes', async t => {
  await useFakeDshHome(t)
  const { ctx, calls, agentsMap } = makeFakeContext({ coreSessionId: 'core-send' })
  const service = await startService(t, ctx)
  const agent = agentsMap.get('core-send')
  assert.ok(agent)

  const first = await service.conversationSend({ text: 'First', requestId: 'req-1' })
  assert.deepEqual(first, { accepted: true, messageId: 'req-1' })
  assert.equal(agent.followups.length, 1)
  assert.equal(String(agent.followups[0].id), 'req-1')
  assert.equal(agent.followups[0].content[0].text, 'First')

  const duplicate = await service.conversationSend({ text: 'Ignored', requestId: 'req-1' })
  assert.deepEqual(duplicate, { accepted: true, messageId: 'req-1' })
  assert.equal(agent.followups.length, 1)

  const plain = await service.conversationSend({ text: 'Second' })
  assert.equal(plain.accepted, true)
  assert.equal(typeof plain.messageId, 'string')
  assert.equal(agent.followups.length, 2)

  const steer = await service.conversationSend({ text: 'Steer now', requestId: 'req-steer', mode: 'steer' })
  assert.deepEqual(steer, { accepted: true, messageId: 'req-steer' })
  assert.equal(agent.steers.length, 1)
  assert.equal(agent.followups.length, 2)
  assert.equal(agent.inbox.nextStep.at(-1).id, 'req-steer')

  agent.inbox.nextTurn.length = 0
  agent.inbox.nextStep.length = 0
  ctx.emit('session/event', { id: 'core-send' }, {
    type: 'user/message', seq: 1, time: Date.now(), data: agent.followups[0],
  })
  const dedupedFromHistory = await service.conversationSend({ text: 'Again ignored', requestId: 'req-1' })
  assert.deepEqual(dedupedFromHistory, { accepted: true, messageId: 'req-1' })
  assert.equal(agent.followups.length, 2)

  await assert.rejects(service.conversationSend({ text: '   ' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })
  const history = await service.conversationHistory({})
  assert.equal(history.messages.length, 1)
  assert.equal(history.messages[0].text, 'First')
  assert.deepEqual(calls.sessionPrompt, [])
})

test('SectaryService cancels the internal conversation only when work is active', async t => {
  await useFakeDshHome(t)
  const { ctx, agentsMap } = makeFakeContext({ coreSessionId: 'core-cancel' })
  const service = await startService(t, ctx)
  const agent = agentsMap.get('core-cancel')
  assert.equal((await service.conversationCancel()).cancelled, false)

  agent.status = 'running'
  assert.deepEqual(await service.conversationCancel(), { cancelled: true })
  assert.ok(agent.cancels.length >= 1)
  assert.deepEqual(agent.cancels.at(-1), { kind: 'user' })

  agent.status = 'idle'
  agent.inbox.nextTurn.push({ id: 'queued' })
  assert.deepEqual(await service.conversationCancel(), { cancelled: true })
  agent.inbox.nextTurn.length = 0
  assert.deepEqual(await service.conversationCancel(), { cancelled: false })

  await service.stop()
  assert.deepEqual(await service.conversationCancel(), { cancelled: false })
})

test('SectaryService publishes conversation deltas, status invalidation and agent disposal', async t => {
  await useFakeDshHome(t)
  const { ctx, agentsMap } = makeFakeContext({ coreSessionId: 'core-events' })
  const service = await startService(t, ctx)
  const agent = agentsMap.get('core-events')

  assert.deepEqual(await service.eventsPoll({}), { cursor: 0, events: [], reset: false })

  ctx.emit('session/event', { id: 'core-events' }, {
    type: 'turn/start', seq: 1, time: 10, data: { turn: 3 },
  })
  ctx.emit('session/event', { id: 'core-events' }, {
    type: 'step/start', seq: 2, time: 11, data: { turn: 3, step: 2 },
  })
  ctx.emit('session/event', { id: 'core-events' }, {
    type: 'user/message', seq: 3, time: 12, data: { id: 'u1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Ping' }] },
  })
  assert.deepEqual((await service.conversationHistory({})).messages, [
    { id: 'u1', role: 'user', text: 'Ping', time: 12, seq: 3, turn: 3, step: 2, state: 'complete' },
  ])

  ctx.emit('agent/assistant-stream', { agent, frame: { type: 'start', attemptId: 'attempt-1', turn: 3, step: 2, revision: 1 } })
  ctx.emit('agent/assistant-stream', { agent: { id: 'other' }, frame: { type: 'start', attemptId: 'x', turn: 9, step: 9, revision: 1 } })
  ctx.emit('agent/assistant-stream', { agent, frame: { type: 'chunk', attemptId: 'attempt-1', revision: 1, index: 0, time: 13, chunk: { type: 'text-delta', text: 'Hel' } } })
  ctx.emit('agent/assistant-stream', { agent, frame: { type: 'chunk', attemptId: 'attempt-1', revision: 1, index: 1, time: 14, chunk: { type: 'reasoning-delta', text: 'nope' } } })
  ctx.emit('agent/assistant-stream', { agent, frame: { type: 'chunk', attemptId: 'unknown', revision: 1, index: 0, time: 15, chunk: { type: 'text-delta', text: 'ignored' } } })
  ctx.emit('agent/assistant-stream', { agent, frame: { type: 'end', attemptId: 'attempt-1', revision: 1, index: 2, outcome: { kind: 'committed', eventType: 'assistant/message', seq: 4 } } })

  agent.status = 'running'
  ctx.emit('agent/status', { agent, status: 'running' })
  const polled = await service.eventsPoll({ cursor: 0 })
  assert.equal(polled.reset, false)
  assert.equal(polled.cursor, 5)
  assert.deepEqual(polled.events.map(event => event.type), [
    'invalidate',
    'conversation.delta',
    'conversation.delta',
    'invalidate',
    'invalidate',
  ])
  assert.deepEqual(polled.events[0].sections, ['conversation'])
  assert.deepEqual({ ...polled.events[1], cursor: undefined }, { cursor: undefined, type: 'conversation.delta', turn: 3, step: 2, text: '', reset: true })
  assert.deepEqual({ ...polled.events[2], cursor: undefined }, { cursor: undefined, type: 'conversation.delta', turn: 3, step: 2, text: 'Hel' })
  assert.deepEqual(polled.events[3].sections, ['conversation'])
  assert.deepEqual(polled.events[4].sections, ['conversation', 'status'])
  const filtered = await service.eventsPoll({ cursor: 0, sections: ['status'] })
  assert.deepEqual(filtered.events.map(event => event.type), ['conversation.delta', 'conversation.delta', 'invalidate'])
  assert.deepEqual(filtered.events.at(-1).sections, ['conversation', 'status'])
  const history = await service.conversationHistory({})
  assert.equal(history.running, true)
  assert.equal(history.active, true)

  ctx.emit('agent/disposed', { agent: { id: 'other' } })
  assert.equal((await service.status()).state, 'ready')
  ctx.emit('agent/disposed', { agent })
  const status = await service.status()
  assert.equal(status.state, 'unavailable')
  assert.equal(status.error, 'internal session was disposed')
  assert.deepEqual((await service.eventsPoll({ cursor: polled.cursor })).events.at(-1).sections, ['status', 'conversation'])
  await assert.rejects(service.conversationSend({ text: 'no core' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'unavailable')
    assert.equal(error.details.resource, 'core')
    return true
  })
})

test('SectaryService token lifecycle keeps only hashes at rest and enforces scopes', async t => {
  await useFakeDshHome(t)
  const { ctx, domain } = makeFakeContext({ coreSessionId: 'core-token' })
  const service = await startService(t, ctx)
  assert.deepEqual(await service.listTokens(), [])

  const created = await service.createToken({ label: '  CI  ', scopes: ['write', 'read'] })
  assert.match(created.token, /^sect_[A-Za-z0-9_-]{20,}$/u)
  assert.equal(created.view.label, 'CI')
  assert.deepEqual(created.view.scopes, ['write', 'read'])
  assert.equal(created.view.prefix, created.token.slice(0, 12))
  assert.equal(created.token.startsWith(created.view.prefix), true)
  assert.match(created.view.id, /^token-/u)
  assert.equal(Object.hasOwn(created.view, 'hash'), false)
  assert.equal(Object.hasOwn(created.view, 'token'), false)
  assert.equal(created.view.lastUsedAt, undefined)
  const stored = [...domain.table('tokens').entries()].map(([, record]) => record)
  assert.equal(stored.length, 1)
  assert.equal(stored[0].hash.length, 64)
  assert.equal(stored[0].hash, stored[0].hash.toLowerCase())
  assert.equal(stored[0].hash.includes(created.token), false)
  assert.equal(stored[0].scopes.join(','), 'write,read')

  const listed = await service.listTokens()
  assert.deepEqual(listed, [created.view])
  assert.deepEqual(await service.verifyToken('sect_not-a-real-token'), undefined)
  assert.deepEqual(await service.verifyToken(''), undefined)
  const verified = await service.verifyToken(created.token)
  assert.ok(verified)
  assert.equal(verified.id, created.view.id)
  assert.equal(typeof verified.lastUsedAt, 'string')
  assert.equal((await service.listTokens())[0].lastUsedAt, verified.lastUsedAt)
  const [recordAfterUse] = [...domain.table('tokens').entries()].map(([, record]) => record)
  assert.equal(recordAfterUse.lastUsedAt, verified.lastUsedAt)

  const readOnly = await service.createToken({ label: 'Reader', scopes: ['read'] })
  assert.deepEqual(readOnly.view.scopes, ['read'])
  assert.notEqual(readOnly.token, created.token)
  await service.revokeToken({ id: created.view.id })
  assert.equal(await service.verifyToken(created.token), undefined)
  assert.equal((await service.listTokens()).map(view => view.id).join(','), readOnly.view.id)
  await assert.rejects(service.revokeToken({ id: created.view.id }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'not_found')
    assert.equal(error.httpStatus, 404)
    return true
  })

  await service.stop()
  const restarted = makeFakeContext({ domain, initialAgents: [makeFakeAgent({ id: 'core-token' })] })
  const resumed = await startService(t, restarted.ctx)
  assert.equal((await resumed.status()).sessionId, 'core-token')
  const stillValid = await resumed.verifyToken(readOnly.token)
  assert.ok(stillValid)
  assert.equal(stillValid.id, readOnly.view.id)
  assert.equal(await resumed.verifyToken(created.token), undefined)
})

test('SectaryService aggregates event poll errors and option defaults', async t => {
  await useFakeDshHome(t)
  const { ctx } = makeFakeContext({ coreSessionId: 'core-options' })
  const service = await startService(t, ctx, { eventBufferSize: 20, maxPollTimeoutMs: 25 })
  const result = await service.eventsPoll({ cursor: 0, timeoutMs: 5000 })
  assert.deepEqual(result, { cursor: 0, events: [], reset: false })
  assert.equal(SECTARY_ERROR_CODES.forbidden, 'sectary/forbidden')
})
