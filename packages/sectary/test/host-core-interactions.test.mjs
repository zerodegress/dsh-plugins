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

test('worker questions appear in the conversation, associate with the task and resolve through Sectary', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const view = await service.dispatchTask({ title: 'Worker wait', instruction: 'Ask the user.' })
  const worker = agentsMap.get(view.workerSessionId)
  assert.ok(worker)
  const questionHandler = listenerFor(ctx, 'user-questions/request')
  let nextCalls = 0
  const next = async () => { nextCalls += 1; return { answers: [] } }
  const pending = questionHandler({
    agent: worker,
    questions: [{ id: 'q1', question: 'Need input?', header: 'Confirm', options: [{ label: 'Yes' }, { label: 'No' }], multiSelect: true }],
  }, next)
  const state = await waitFor(
    async () => ({ task: await service.getTask(view.id), interactions: await service.listInteractions(), followups: core.followups.length }),
    value => value.task.status === 'waiting_interaction' && value.interactions.length === 1,
    'worker question pending',
  )
  assert.equal(state.task.pendingInteraction, true)
  assert.equal(state.followups, 1)
  const [interaction] = state.interactions
  assert.equal(interaction.kind, 'question')
  assert.equal(interaction.taskId, view.id)
  assert.equal(interaction.toolName, 'ask_user_question')
  assert.equal(interaction.title, 'Need input?')
  assert.deepEqual(interaction.questions, [
    { id: 'q1', question: 'Need input?', header: 'Confirm', options: [{ label: 'Yes' }, { label: 'No' }], multiSelect: true, allowCustom: true },
  ])
  assert.equal(nextCalls, 0, 'a managed worker question must be answered inside Sectary rather than sent to the native asker')
  const notice = core.followups[0]
  assert.equal(notice.source.kind, 'sectary')
  assert.equal(notice.source.form, 'notice')
  assert.ok(notice.source.summary.length <= 120)
  assert.ok(notice.source.summary.includes('Sectary task: Worker wait'))
  assert.ok(notice.content[0].text.includes("is waiting for the user's question"))
  const events = await service.eventsPoll({ cursor: 0 })
  assert.ok(events.events.some(entry => entry.type === 'interaction' && entry.interaction.taskId === view.id))
  const answer = { answers: [{ id: 'q1', selected: ['Yes'], custom: 'Urgent' }] }
  assert.deepEqual(await service.answerInteraction(interaction.id, answer), { ok: true })
  assert.deepEqual(await pending, answer)
  assert.equal(nextCalls, 0)
  assert.deepEqual(await service.listInteractions(), [])
  const restored = await waitFor(() => service.getTask(view.id), task => task.status === 'running' && task.pendingInteraction === undefined, 'worker restored after question')
  assert.equal(restored.error, undefined)
})

test('worker approvals stay in the conversation, combine when multiple are pending and return mapped outcomes', async t => {
  const { service, ctx, agentsMap } = await setup(t)
  const core = agentsMap.get('core-interactions')
  const view = await service.dispatchTask({ title: 'Worker approval', instruction: 'Need approval.' })
  const worker = agentsMap.get(view.workerSessionId)
  assert.ok(worker)
  const approvalHandler = listenerFor(ctx, 'approval/request')
  let nextCalls = 0
  const next = () => { nextCalls += 1; return 'native-outcome' }
  const pending = approvalHandler({ agent: worker, toolName: 'tool.write', reason: 'Write a file', displayReason: { en: 'Write file' } }, next)
  const state = await waitFor(
    async () => ({ task: await service.getTask(view.id), interactions: await service.listInteractions(), followups: core.followups.length }),
    value => value.task.status === 'waiting_interaction' && value.interactions.length === 1,
    'worker approval pending',
  )
  assert.equal(state.followups, 1)
  const [firstInteraction] = state.interactions
  assert.equal(firstInteraction.kind, 'approval')
  assert.equal(firstInteraction.taskId, view.id)
  assert.equal(firstInteraction.toolName, 'tool.write')
  assert.equal(firstInteraction.title, 'tool.write')
  assert.equal(firstInteraction.reason, 'Write a file')
  assert.equal(firstInteraction.detail, 'Write file')
  assert.deepEqual(firstInteraction.options, [{ label: 'Allow' }, { label: 'Reject' }])
  assert.equal(nextCalls, 0)
  const notice = core.followups[0]
  assert.equal(notice.source.kind, 'sectary')
  assert.ok(notice.content[0].text.includes("is waiting for the user's approval"))
  const second = approvalHandler({ agent: worker, toolName: 'tool.two' }, next)
  await waitFor(() => service.listInteractions(), list => list.length === 2, 'second pending approval')
  assert.equal(nextCalls, 0)
  assert.equal(core.followups.length, 1, 'a second confirmation for the same waiting worker must not notify the core again')
  const waitingAgain = await service.getTask(view.id)
  assert.equal(waitingAgain.status, 'waiting_interaction')
  assert.equal(waitingAgain.pendingInteraction, true)
  assert.deepEqual(await service.answerInteraction(firstInteraction.id, { decision: 'allow' }), { ok: true })
  assert.equal(await pending, 'allowed-once')
  assert.equal((await service.getTask(view.id)).pendingInteraction, true, 'the task stays waiting while another interaction remains')
  const secondInteraction = (await service.listInteractions())[0]
  assert.equal(secondInteraction.toolName, 'tool.two')
  assert.deepEqual(await service.answerInteraction(secondInteraction.id, { decision: 'reject' }), { ok: true })
  assert.equal(await second, 'rejected')
  const restored = await waitFor(() => service.getTask(view.id), task => task.status === 'running' && task.pendingInteraction === undefined, 'worker restored after approvals')
  assert.equal(nextCalls, 0)
  assert.equal(core.followups.length, 1)
  assert.equal(restored.error, undefined)
})
test('pre-aborted worker requests and unrelated agents pass through to the native answerer', async t => {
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