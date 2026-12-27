import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

async function waitFor(read, predicate, label = 'condition') {
  const deadline = Date.now() + 1500
  let value
  while (Date.now() < deadline) {
    value = await read()
    if (predicate(value)) return value
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.fail(`timed out waiting for ${label}: ${JSON.stringify(value)}`)
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function listenerFor(ctx, event) {
  const listeners = ctx.listeners.get(event)
  assert.ok(listeners, `missing listener for ${event}`)
  assert.equal(listeners.size, 1)
  return [...listeners][0]
}

async function setup(t, options = {}) {
  await useFakeDshHome(t)
  const harness = makeFakeContext({ coreSessionId: 'core-interactions', ...options })
  const service = new SectaryService(harness.ctx)
  t.after(async () => { await service.stop() })
  await service.start()
  return { service, ...harness }
}

test('core questions are published, listed, answered with mapped answers and rejected when invalid', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const questionHandler = listenerFor(ctx, 'user-questions/request')
  let nextCalls = 0
  const next = async () => { nextCalls += 1; return { answers: [{ id: 'native', selected: ['N'] }] } }
  const controller = new AbortController()
  const pendingAnswer = questionHandler({
    agent: core,
    signal: controller.signal,
    questions: [
      { id: 'q1', question: 'Proceed?', header: 'Confirm', detail: 'Details', options: [{ label: 'Yes', description: 'Go' }, { label: 'No' }], multiSelect: false },
      { id: 'q2', question: 'Anything else?' },
    ],
  }, next)

  const interactions = await waitFor(() => service.listInteractions(), list => list.length === 1, 'pending question')
  const [interaction] = interactions
  assert.match(interaction.id, /^[0-9a-f-]{36}$/u)
  assert.equal(interaction.kind, 'question')
  assert.equal(interaction.toolName, 'ask_user_question')
  assert.equal(interaction.title, 'Proceed?')
  assert.equal(interaction.detail, 'Details')
  assert.equal(typeof interaction.createdAt, 'number')
  assert.deepEqual(interaction.questions, [
    { id: 'q1', question: 'Proceed?', header: 'Confirm', options: [{ label: 'Yes', description: 'Go' }, { label: 'No' }], multiSelect: false, allowCustom: true },
    { id: 'q2', question: 'Anything else?', allowCustom: true },
  ])
  assert.equal(Object.hasOwn(interaction, 'options'), false)

  const opened = await service.eventsPoll({ cursor: 0 })
  assert.deepEqual(opened.events.map(entry => entry.type), ['interaction', 'invalidate'])
  assert.deepEqual(opened.events[0].interaction, interaction)
  assert.deepEqual(opened.events[1].sections, ['interactions', 'conversation', 'tasks'])

  await assert.rejects(service.answerInteraction(interaction.id, { decision: 'allow' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })
  assert.equal((await service.listInteractions()).length, 1)
  assert.equal(nextCalls, 0)

  assert.deepEqual(await service.answerInteraction(interaction.id, {
    answers: [{ id: 'q1', selected: ['Yes', 'Extra'], custom: 'note' }, { id: 'q2', selected: [] }],
  }), { ok: true })
  assert.deepEqual(await pendingAnswer, {
    answers: [{ id: 'q1', selected: ['Yes', 'Extra'], custom: 'note' }, { id: 'q2', selected: [] }],
  })
  assert.equal(nextCalls, 0)
  assert.deepEqual(await service.listInteractions(), [])
  const resolved = await service.eventsPoll({ cursor: opened.cursor })
  assert.deepEqual(resolved.events.map(entry => entry.type), ['interaction.resolved', 'invalidate'])
  assert.equal(resolved.events[0].interactionId, interaction.id)
  assert.deepEqual(await service.answerInteraction(interaction.id, { answers: [] }), { ok: false })

  const second = questionHandler({ agent: core, signal: new AbortController().signal, questions: [{ id: 'q', question: 'Again?' }] }, next)
  const [secondInteraction] = await waitFor(() => service.listInteractions(), list => list.length === 1, 'second question')
  assert.deepEqual(await service.answerInteraction(secondInteraction.id, { answers: [] }), { ok: true })
  assert.deepEqual(await second, { answers: [] })
  assert.equal(nextCalls, 0)
})

test('core questions honor pre-aborted, mid-flight and shutdown cancellation', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const questionHandler = listenerFor(ctx, 'user-questions/request')
  let nextCalls = 0
  const next = async () => { nextCalls += 1; return { answers: [] } }

  await assert.rejects(
    questionHandler({ agent: core, questions: [], signal: AbortSignal.abort() }, next),
    /aborted/u,
  )
  assert.deepEqual(await service.listInteractions(), [])
  assert.equal(nextCalls, 0)

  const controller = new AbortController()
  const aborted = questionHandler({ agent: core, questions: [{ id: 'q', question: 'Abort?' }], signal: controller.signal }, next)
  const [interaction] = await waitFor(() => service.listInteractions(), list => list.length === 1, 'abortable question')
  controller.abort()
  await assert.rejects(aborted, /interaction aborted/u)
  assert.deepEqual(await service.listInteractions(), [])
  assert.equal(nextCalls, 0)

  const events = await service.eventsPoll({ cursor: 0 })
  assert.ok(events.events.some(entry => entry.type === 'interaction.resolved' && entry.interactionId === interaction.id))

  const foreground = deferred()
  const shutdown = questionHandler({ agent: core, questions: [] }, async () => { nextCalls += 1; return foreground.promise })
  await waitFor(() => service.listInteractions(), list => list.length === 1, 'question before shutdown')
  assert.equal(nextCalls, 0)
  await service.stop()
  await assert.rejects(shutdown, /interaction aborted/u)
  assert.deepEqual(await service.listInteractions(), [])
  foreground.resolve({ answers: [] })
})

test('core approvals map allow and reject decisions and pass through unrelated agents', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const approvalHandler = listenerFor(ctx, 'approval/request')
  let nextCalls = 0
  const next = async () => { nextCalls += 1; return 'next-outcome' }

  assert.equal(await approvalHandler({ agent: { id: 'unrelated' }, toolName: 'x' }, next), 'next-outcome')
  assert.equal(nextCalls, 1)
  assert.deepEqual(await service.listInteractions(), [])

  const allow = approvalHandler({
    agent: core,
    toolName: 'sectary_task_dispatch',
    reason: 'Dispatch work',
    displayReason: { en: 'Display reason' },
  }, next)
  const [allowInteraction] = await waitFor(() => service.listInteractions(), list => list.length === 1, 'approval')
  assert.equal(allowInteraction.kind, 'approval')
  assert.equal(allowInteraction.toolName, 'sectary_task_dispatch')
  assert.equal(allowInteraction.title, 'sectary_task_dispatch')
  assert.equal(allowInteraction.reason, 'Dispatch work')
  assert.equal(allowInteraction.detail, 'Display reason')
  assert.deepEqual(allowInteraction.options, [{ label: 'Allow' }, { label: 'Reject' }])
  await assert.rejects(service.answerInteraction(allowInteraction.id, { decision: 'maybe' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })
  assert.deepEqual(await service.listInteractions(), [allowInteraction])
  assert.deepEqual(await service.answerInteraction(allowInteraction.id, { decision: 'allow' }), { ok: true })
  assert.equal(await allow, 'allowed-once')
  assert.equal(nextCalls, 1)

  const reject = approvalHandler({ agent: core, toolName: 'tool.reject' }, next)
  const [rejectInteraction] = await waitFor(() => service.listInteractions(), list => list.length === 1, 'reject approval')
  assert.equal(Object.hasOwn(rejectInteraction, 'reason'), false)
  assert.equal(Object.hasOwn(rejectInteraction, 'detail'), false)
  assert.deepEqual(await service.answerInteraction(rejectInteraction.id, { decision: 'reject' }), { ok: true })
  assert.equal(await reject, 'rejected')

  assert.equal(await approvalHandler({ agent: core, toolName: 'x', signal: AbortSignal.abort() }, next), 'cancelled')
  assert.equal(nextCalls, 1)
  assert.deepEqual(await service.listInteractions(), [])

  const controller = new AbortController()
  const aborted = approvalHandler({ agent: core, toolName: 'x', signal: controller.signal }, next)
  await waitFor(() => service.listInteractions(), list => list.length === 1, 'abortable approval')
  controller.abort()
  assert.equal(await aborted, 'cancelled')
  assert.deepEqual(await service.listInteractions(), [])
  assert.equal(nextCalls, 1)
})

test('worker questions are observed as waiting tasks and delegated to the native answerer', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const view = await service.dispatchTask({ title: 'Worker wait', instruction: 'Ask the user.' })
  const worker = agentsMap.get(view.workerSessionId)
  assert.ok(worker)
  const questionHandler = listenerFor(ctx, 'user-questions/request')
  const answer = deferred()
  let nextCalls = 0
  const next = () => { nextCalls += 1; return answer.promise }
  const nativeAnswer = { answers: [{ id: 'q1', selected: ['Native'] }] }
  const pending = questionHandler({
    agent: worker,
    questions: [{ id: 'q1', question: 'Native question?' }],
  }, next)

  const state = await waitFor(
    async () => ({ task: await service.getTask(view.id), calls: nextCalls }),
    value => value.task.status === 'waiting_interaction' && value.calls === 1,
    'worker waiting',
  )
  const waiting = state.task
  assert.equal(waiting.pendingInteraction, true)
  assert.equal(nextCalls, 1)
  assert.deepEqual(await service.listInteractions(), [])
  assert.equal(core.followups.length, 1)
  assert.ok(core.followups[0].content[0].text.includes('is waiting for human interaction (question)'))
  assert.equal((await service.listInteractions()).length, 0)
  assert.equal((await service.eventsPoll({ cursor: 0 })).events.some(entry => entry.type === 'interaction'), false)

  answer.resolve(nativeAnswer)
  assert.deepEqual(await pending, nativeAnswer)
  const restored = await waitFor(() => service.getTask(view.id), task => task.status === 'running' && task.pendingInteraction === undefined, 'worker running after answer')
  assert.equal(restored.error, undefined)
  assert.equal(nextCalls, 1)
  assert.equal(core.followups.length, 1)
})

test('worker approvals mark the task waiting once, notify the core once and return the native outcome', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const view = await service.dispatchTask({ title: 'Worker approval', instruction: 'Need approval.' })
  const worker = agentsMap.get(view.workerSessionId)
  const approvalHandler = listenerFor(ctx, 'approval/request')
  const first = deferred()
  const second = deferred()
  let nextCalls = 0
  const next = () => { nextCalls += 1; return first.promise }
  const pending = approvalHandler({ agent: worker, toolName: 'tool.write', reason: 'Write a file' }, next)
  await waitFor(
    async () => ({ task: await service.getTask(view.id), calls: nextCalls }),
    value => value.task.status === 'waiting_interaction' && value.calls === 1,
    'worker approval waiting',
  )
  assert.equal(nextCalls, 1)
  assert.equal(core.followups.length, 1)
  assert.ok(core.followups[0].content[0].text.includes('is waiting for human interaction (approval)'))
  assert.deepEqual(await service.listInteractions(), [])
  const waitingAgain = approvalHandler({ agent: worker, toolName: 'tool.two' }, () => { nextCalls += 1; return second.promise })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(nextCalls, 2)
  assert.equal(core.followups.length, 1)
  assert.equal((await service.getTask(view.id)).status, 'waiting_interaction')
  assert.equal((await service.getTask(view.id)).pendingInteraction, true)

  first.resolve('allowed-once')
  assert.equal(await pending, 'allowed-once')
  assert.equal((await service.getTask(view.id)).pendingInteraction, true)
  assert.equal((await service.getTask(view.id)).status, 'waiting_interaction')
  second.resolve('rejected')
  assert.equal(await waitingAgain, 'rejected')
  const restored = await waitFor(() => service.getTask(view.id), task => task.status === 'running' && task.pendingInteraction === undefined, 'worker restored after duplicate approvals')
  assert.equal(restored.status, 'running')
  assert.equal(core.followups.length, 1)
})

test('worker interaction observation passes through on aborted signals and leaves non-task agents alone', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const view = await service.dispatchTask({ title: 'Abort passthrough', instruction: 'Do work.' })
  const worker = agentsMap.get(view.workerSessionId)
  const questionHandler = listenerFor(ctx, 'user-questions/request')
  let nextCalls = 0
  const next = async () => { nextCalls += 1; return { answers: [{ id: 'q', selected: ['Native'] }] } }
  assert.deepEqual(
    await questionHandler({ agent: worker, questions: [], signal: AbortSignal.abort() }, next),
    { answers: [{ id: 'q', selected: ['Native'] }] },
  )
  assert.equal(nextCalls, 1)
  assert.equal((await service.getTask(view.id)).status, 'running')
  assert.equal((await service.getTask(view.id)).pendingInteraction, undefined)

  const unknown = { id: 'unknown-worker' }
  assert.deepEqual(await questionHandler({ agent: unknown, questions: [] }, next), { answers: [{ id: 'q', selected: ['Native'] }] })
  assert.equal(nextCalls, 2)
})
