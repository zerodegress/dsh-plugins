import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { createMemoryDomain, makeFakeAgent, makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u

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

async function setup(t, options = {}) {
  await useFakeDshHome(t)
  const harness = makeFakeContext({ coreSessionId: 'core-tasks', ...options })
  const service = new SectaryService(harness.ctx)
  t.after(async () => { await service.stop() })
  await service.start()
  return { service, ...harness }
}

function attachWorkerSettings(ctx, options = {}) {
  const settings = { permissionSet: [], teamSet: [] }
  ctx.permissionPresets = {
    catalog: () => {
      if (options.permissionCatalogError !== undefined) throw options.permissionCatalogError
      return options.permissionCatalog ?? {
        defaultPreset: 'workspace-write',
        defaultOptions: [],
        options: [
          { value: 'workspace-write', name: 'Workspace write', description: 'Write inside the workspace.' },
          { value: 'read-only', name: 'Read only', description: 'Read only access.' },
        ],
      }
    },
    set: (session, name) => {
      settings.permissionSet.push({ session, name })
      if (options.permissionSetError !== undefined) throw options.permissionSetError
    },
  }
  ctx.agentTeams = {
    setEnabled: async (agent, enabled) => {
      settings.teamSet.push({ agent, enabled })
      if (options.teamSetError !== undefined) throw options.teamSetError
    },
    isEnabled: () => false,
  }
  return settings
}

async function dispatch(service, overrides = {}) {
  return service.dispatchTask({
    title: 'Task title',
    instruction: 'Complete the work.',
    ...overrides,
  })
}

function taskRecord(overrides) {
  const now = '2026-01-01T00:00:00.000Z'
  return {
    title: 'Persisted task',
    instruction: 'Instruction',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

test('dispatchTask creates and prompts a worker session, persists the task and deduplicates request ids', async t => {
  const { service, calls, domain, agentsMap } = await setup(t)
  const view = await dispatch(service, {
    requestId: 'req-1',
    title: '  Prepare report  ',
    instruction: 'Summarize results.',
    cwd: '/work/demo',
    agentPreset: 'standard',
  })

  assert.equal(calls.sessionCreate.length, 1)
  const createRequest = calls.sessionCreate[0]
  assert.match(String(createRequest.sessionId), UUID_PATTERN)
  assert.equal(createRequest.cwd, '/work/demo')
  assert.equal(createRequest.agentPreset, 'standard')
  assert.equal(createRequest.workspaceId, undefined)
  const workerSessionId = String(createRequest.sessionId)
  assert.ok(agentsMap.get(workerSessionId))

  assert.equal(calls.sessionPrompt.length, 1)
  const { prompt, signal } = calls.sessionPrompt[0]
  assert.match(String(prompt.requestId), UUID_PATTERN)
  assert.equal(String(prompt.sessionId), workerSessionId)
  assert.equal(prompt.mode, 'queue')
  assert.deepEqual(prompt.content, [{ type: 'text', text: 'Summarize results.' }])
  assert.ok(signal instanceof AbortSignal)

  assert.match(view.id, /^task-/u)
  assert.equal(view.title, 'Prepare report')
  assert.equal(view.instruction, 'Summarize results.')
  assert.equal(view.workerSessionId, workerSessionId)
  assert.equal(view.status, 'running')
  assert.equal(view.cwd, '/work/demo')
  assert.equal(view.agentPreset, 'standard')
  assert.equal(view.workspaceId, undefined)
  assert.equal(view.error, undefined)
  assert.equal(view.lastReply, undefined)
  assert.equal(view.pendingInteraction, undefined)
  assert.ok(!Number.isNaN(Date.parse(view.createdAt)))
  assert.ok(!Number.isNaN(Date.parse(view.updatedAt)))

  const stored = [...domain.table('tasks').entries()]
  assert.equal(stored.length, 1)
  assert.equal(stored[0][0], view.id)
  assert.equal(stored[0][1].requestId, 'req-1')
  assert.equal(stored[0][1].status, 'running')
  assert.deepEqual(await service.getTask(view.id), view)
  assert.deepEqual(await service.listTasks(), [view])

  const duplicate = await dispatch(service, { requestId: 'req-1', title: 'Different', instruction: 'Ignored.' })
  assert.equal(duplicate.id, view.id)
  assert.equal(duplicate.title, 'Prepare report')
  assert.equal(calls.sessionCreate.length, 1)
  assert.equal(calls.sessionPrompt.length, 1)

  const [a, b] = await Promise.all([
    dispatch(service, { requestId: 'req-concurrent', title: 'A', instruction: 'B' }),
    dispatch(service, { requestId: 'req-concurrent', title: 'C', instruction: 'D' }),
  ])
  assert.equal(a.id, b.id)
  assert.equal(a.title, 'A')
  assert.equal(calls.sessionCreate.length, 2)
  assert.equal(calls.sessionPrompt.length, 2)

  const workspaceTask = await dispatch(service, { workspaceId: 'ws-1', title: 'Workspace', instruction: 'Use workspace.' })
  assert.equal(workspaceTask.workspaceId, 'ws-1')
  assert.equal(workspaceTask.cwd, undefined)
  const workspaceRequest = calls.sessionCreate.at(-1)
  assert.equal(workspaceRequest.workspaceId, 'ws-1')
  assert.equal(workspaceRequest.cwd, undefined)

  const counts = { create: calls.sessionCreate.length, prompt: calls.sessionPrompt.length }
  await assert.rejects(dispatch(service, { workspaceId: 'ws-1', cwd: '/tmp', title: 'Invalid', instruction: 'Invalid.' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })
  assert.equal(calls.sessionCreate.length, counts.create)
  assert.equal(calls.sessionPrompt.length, counts.prompt)
})

test('dispatchTask records prompt failure without throwing and reports worker create failure', async t => {
  {
    await useFakeDshHome(t)
    const options = { coreSessionId: 'core-prompt-fail', promptError: new Error('prompt failed') }
    const harness = makeFakeContext(options)
    const service = new SectaryService(harness.ctx)
    t.after(async () => { await service.stop() })
    await service.start()
    const view = await dispatch(service, { requestId: 'req-fail', title: 'Fail once', instruction: 'Try.' })
    assert.equal(view.status, 'failed')
    assert.equal(view.error, 'unable to start worker session')
    assert.equal(harness.calls.sessionCreate.length, 1)
    assert.equal(harness.calls.sessionPrompt.length, 1)
    assert.equal((await service.listTasks())[0].status, 'failed')
    const agent = harness.agentsMap.get(view.workerSessionId)
    assert.ok(agent)
    agent.status = 'running'
    harness.ctx.emit('agent/status', { agent, status: 'running' })
    const recovered = await waitFor(() => service.getTask(view.id), task => task.status === 'running', 'task running after status event')
    assert.equal(recovered.error, undefined)
    assert.equal(recovered.pendingInteraction, undefined)
    const repeat = await dispatch(service, { requestId: 'req-fail', title: 'Again', instruction: 'Ignored.' })
    assert.equal(repeat.id, view.id)
    assert.equal(harness.calls.sessionCreate.length, 1)
  }
  {
    const { service, calls, domain } = await setup(t, { sessionCreateError: new Error('create failed') })
    await assert.rejects(dispatch(service, { title: 'No session', instruction: 'No worker.' }), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, 'unavailable')
      assert.equal(error.httpStatus, 503)
      return true
    })
    assert.equal(calls.sessionPrompt.length, 0)
    assert.equal([...domain.table('tasks').entries()].length, 0)
    assert.deepEqual(await service.listTasks(), [])
  }
})

test('worker events update lastReply and finalize task statuses and notifications', async t => {
  const { service, ctx, calls, agentsMap, domain } = await setup(t)
  const core = agentsMap.get('core-tasks')

  const completed = await dispatch(service, { title: 'Complete me', instruction: 'Work.' })
  const completedWorker = agentsMap.get(completed.workerSessionId)
  ctx.emit('session/event', { id: completed.workerSessionId }, {
    type: 'assistant/message', seq: 10, time: Date.now(),
    data: { turn: 1, step: 1, message: { id: 'reply-1', content: [{ type: 'text', text: 'All done' }] } },
  })
  assert.equal((await service.getTask(completed.id)).lastReply, 'All done')
  ctx.emit('turn/end', {})
  ctx.emit('session/event', { id: completed.workerSessionId }, {
    type: 'turn/end', seq: 11, time: Date.now(), data: { turn: 1, reason: { kind: 'completed' } },
  })
  const done = await waitFor(() => service.getTask(completed.id), task => task.status === 'completed', 'completed task')
  assert.equal(done.lastReply, 'All done')
  assert.equal(done.error, undefined)
  const followupsAfterDone = core.followups.length
  assert.equal(followupsAfterDone, 1)
  const notice = core.followups[0].content[0].text
  assert.ok(notice.includes(`[Sectary worker update ${completed.id}]`))
  assert.ok(notice.includes('"Complete me" completed the work.'))
  assert.ok(notice.includes('Latest worker reply:\nAll done'))
  assert.equal(core.followups[0].source.kind, 'sectary')
  assert.equal(core.followups[0].source.form, 'notice')
  assert.ok(core.followups[0].source.summary.length <= 120)
  assert.ok(core.followups[0].source.summary.includes('Sectary task: Complete me completed the work'))
  const storedDone = [...domain.table('tasks').entries()].map(([, record]) => record).find(record => record.id === completed.id)
  assert.equal(storedDone.notifiedKey, 'turn:1:completed')
  assert.equal(completedWorker.status, 'idle')
  ctx.emit('session/event', { id: completed.workerSessionId }, {
    type: 'turn/end', seq: 12, time: Date.now(), data: { turn: 1, reason: { kind: 'completed' } },
  })
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(core.followups.length, followupsAfterDone)

  const failed = await dispatch(service, { title: 'Fail', instruction: 'Fail.' })
  const failedWorker = agentsMap.get(failed.workerSessionId)
  ctx.emit('session/event', { id: failed.workerSessionId }, {
    type: 'assistant/message', seq: 20, time: Date.now(),
    data: { turn: 2, step: 1, message: { id: 'reply-2', content: [{ type: 'text', text: 'Halfway' }] } },
  })
  ctx.emit('session/event', { id: failed.workerSessionId }, {
    type: 'turn/end', seq: 21, time: Date.now(), data: { turn: 2, reason: { kind: 'error', error: { message: 'Model exploded' } } },
  })
  const failedView = await waitFor(() => service.getTask(failed.id), task => task.status === 'failed', 'failed task')
  assert.equal(failedView.error, 'Model exploded')
  assert.equal(failedView.lastReply, 'Halfway')
  assert.equal(failedWorker.status, 'idle')

  const cancelled = await dispatch(service, { title: 'Abort', instruction: 'Abort.' })
  ctx.emit('session/event', { id: cancelled.workerSessionId }, {
    type: 'turn/end', seq: 30, time: Date.now(), data: { turn: 3, reason: { kind: 'aborted' } },
  })
  assert.equal((await waitFor(() => service.getTask(cancelled.id), task => task.status === 'cancelled', 'cancelled task')).status, 'cancelled')

  const interrupted = await dispatch(service, { title: 'Interrupt', instruction: 'Interrupt.' })
  ctx.emit('session/event', { id: interrupted.workerSessionId }, {
    type: 'turn/end', seq: 40, time: Date.now(), data: { turn: 4, reason: { kind: 'interrupted' } },
  })
  assert.equal((await waitFor(() => service.getTask(interrupted.id), task => task.status === 'orphaned', 'orphaned task')).status, 'orphaned')

  const maxTokens = await dispatch(service, { title: 'Long', instruction: 'Long answer.' })
  ctx.emit('session/event', { id: maxTokens.workerSessionId }, {
    type: 'turn/end', seq: 50, time: Date.now(), data: { turn: 5, reason: { kind: 'max-tokens' } },
  })
  assert.equal((await waitFor(() => service.getTask(maxTokens.id), task => task.status === 'completed', 'max-tokens task')).status, 'completed')

  assert.ok(calls.sessionPrompt.length >= 5)
  assert.ok(core.followups.length >= 5)
})

test('messageTask forwards followup and steer prompts and surfaces delivery failures', async t => {
  const { service, calls, agentsMap, ctx } = await setup(t)
  const view = await dispatch(service, { title: 'Follow up', instruction: 'Start.' })
  const before = calls.sessionPrompt.length
  const accepted = await service.messageTask({ id: view.id, text: 'Keep going' })
  assert.deepEqual(accepted, { accepted: true })
  const followup = calls.sessionPrompt.at(-1)
  assert.match(String(followup.prompt.requestId), UUID_PATTERN)
  assert.equal(followup.prompt.sessionId, view.workerSessionId)
  assert.equal(followup.prompt.mode, 'queue')
  assert.deepEqual(followup.prompt.content, [{ type: 'text', text: 'Keep going' }])
  assert.ok(followup.signal instanceof AbortSignal)

  await service.messageTask({ id: view.id, text: 'Change course', mode: 'steer' })
  const steer = calls.sessionPrompt.at(-1)
  assert.equal(steer.prompt.mode, 'steer')
  assert.deepEqual(steer.prompt.content, [{ type: 'text', text: 'Change course' }])
  assert.notEqual(String(steer.prompt.requestId), String(followup.prompt.requestId))
  assert.equal(calls.sessionPrompt.length, before + 2)
  assert.equal((await service.getTask(view.id)).status, 'running')

  await assert.rejects(service.messageTask({ id: 'task-missing', text: 'Hello' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'task_not_found')
    assert.equal(error.httpStatus, 404)
    return true
  })
  await assert.rejects(service.messageTask({ id: view.id, text: '   ' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })

  const harnessPromptError = new Error('worker unavailable')
  const countBefore = calls.sessionPrompt.length
  service.ctx.sessionController.prompt = async (prompt, signal) => {
    calls.sessionPrompt.push({ prompt: structuredClone(prompt), signal })
    throw harnessPromptError
  }
  await assert.rejects(service.messageTask({ id: view.id, text: 'Will fail' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'unavailable')
    assert.equal(error.httpStatus, 503)
    return true
  })
  assert.equal(calls.sessionPrompt.length, countBefore + 1)
  assert.equal((await service.getTask(view.id)).status, 'running')
  assert.ok(agentsMap.get(view.workerSessionId))
})

test('cancelTask cancels active work, persists cancellation and reports terminal or missing tasks', async t => {
  const { service, calls, agentsMap, domain } = await setup(t)
  const view = await dispatch(service, { title: 'Cancel me', instruction: 'Work.' })
  const worker = agentsMap.get(view.workerSessionId)
  worker.status = 'running'
  const result = await service.cancelTask(view.id)
  assert.deepEqual(result, { cancelled: true })
  assert.deepEqual(worker.cancels.at(-1), { kind: 'user' })
  const cancelled = await service.getTask(view.id)
  assert.equal(cancelled.status, 'cancelled')
  const cancelCalls = worker.cancels.length
  assert.deepEqual(await service.cancelTask(view.id), { cancelled: false })
  assert.equal(worker.cancels.length, cancelCalls)
  const stored = [...domain.table('tasks').entries()].map(([, record]) => record).find(record => record.id === view.id)
  assert.equal(stored.status, 'cancelled')

  const orphan = await dispatch(service, { title: 'No agent', instruction: 'Work.' })
  agentsMap.delete(orphan.workerSessionId)
  assert.deepEqual(await service.cancelTask(orphan.id), { cancelled: true })
  assert.equal((await service.getTask(orphan.id)).status, 'cancelled')

  await assert.rejects(service.cancelTask('task-missing'), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'task_not_found')
    assert.equal(error.httpStatus, 404)
    return true
  })
  await assert.rejects(service.cancelTask(''), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    return true
  })
  assert.ok(calls.sessionPrompt.length >= 2)
})

test('reconcileTasks marks vanished workers as orphaned and restores worker event routing', async t => {
  await useFakeDshHome(t)
  const now = '2026-01-01T00:00:00.000Z'
  const seed = {
    global: { coreSessionId: 'core-reconcile' },
    tasks: {
      'task-running-gone': taskRecord({ id: 'task-running-gone', workerSessionId: 'worker-gone', status: 'running', title: 'Gone' }),
      'task-pending-gone': taskRecord({ id: 'task-pending-gone', workerSessionId: 'worker-pending-gone', status: 'pending_dispatch', title: 'Pending gone' }),
      'task-waiting-alive': taskRecord({ id: 'task-waiting-alive', workerSessionId: 'worker-waiting-alive', status: 'waiting_interaction', title: 'Waiting alive' }),
      'task-running-alive': taskRecord({ id: 'task-running-alive', workerSessionId: 'worker-running-alive', status: 'running', title: 'Alive' }),
      'task-completed-gone': taskRecord({ id: 'task-completed-gone', workerSessionId: 'worker-completed-gone', status: 'completed', title: 'Completed' }),
      'task-failed-gone': taskRecord({ id: 'task-failed-gone', workerSessionId: 'worker-failed-gone', status: 'failed', title: 'Failed', error: 'old error' }),
    },
  }
  const domain = createMemoryDomain(seed)
  const coreAgent = makeFakeAgent({ id: 'core-reconcile' })
  const alive = makeFakeAgent({ id: 'worker-running-alive', status: 'running' })
  const waiting = makeFakeAgent({ id: 'worker-waiting-alive', status: 'idle' })
  const harness = makeFakeContext({ domain, initialAgents: [coreAgent, alive, waiting] })
  const service = new SectaryService(harness.ctx)
  t.after(async () => { await service.stop() })
  await service.start()

  assert.deepEqual(harness.calls.agentsResume, [{ resumeSessionId: 'core-reconcile', agentOptions: { provider: 'mock', model: 'mock-model' }, setup: true }])
  const tasks = await service.listTasks()
  const byId = new Map(tasks.map(task => [task.id, task]))
  assert.equal(byId.get('task-running-gone').status, 'orphaned')
  assert.equal(byId.get('task-pending-gone').status, 'orphaned')
  assert.equal(byId.get('task-waiting-alive').status, 'waiting_interaction')
  assert.equal(byId.get('task-running-alive').status, 'running')
  assert.equal(byId.get('task-completed-gone').status, 'completed')
  assert.equal(byId.get('task-failed-gone').status, 'failed')
  assert.equal(byId.get('task-failed-gone').error, 'old error')
  const records = new Map([...domain.table('tasks').entries()])
  assert.equal(records.get('task-running-gone').updatedAt !== now || records.get('task-running-gone').status === 'orphaned', true)
  assert.equal(records.get('task-waiting-alive').updatedAt, now)
  assert.equal(records.get('task-completed-gone').updatedAt, now)

  harness.ctx.emit('session/event', { id: 'worker-running-alive' }, {
    type: 'assistant/message', seq: 1, time: Date.now(),
    data: { turn: 1, step: 1, message: { id: 'm', content: [{ type: 'text', text: 'restored reply' }] } },
  })
  assert.equal((await service.getTask('task-running-alive')).lastReply, 'restored reply')
})

test('listWorkspaces maps registry entries and reports registry failures', async t => {
  const { service, ctx } = await setup(t, {
    workspaces: [
      { id: 'ws-1', title: 'Demo', defaultEnvironmentId: 'env-1' },
      { id: 'ws-2', title: 'Second', defaultEnvironmentId: 'env-2' },
    ],
  })
  assert.deepEqual(await service.listWorkspaces(), [
    { id: 'ws-1', title: 'Demo', path: '/workspace/env-1' },
    { id: 'ws-2', title: 'Second', path: '/workspace/env-2' },
  ])
  ctx.workspaceRegistry.list = () => { throw new Error('registry offline') }
  await assert.rejects(service.listWorkspaces(), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'unavailable')
    assert.equal(error.httpStatus, 503)
    return true
  })
})

test('dispatchTask validates and applies explicit model, permission mode and agent team settings', async t => {
  const { service, ctx, calls, agentsMap, domain } = await setup(t)
  const settings = attachWorkerSettings(ctx)
  const view = await dispatch(service, {
    provider: ' mock ',
    model: ' mock-model ',
    reasoningEffort: ' high ',
    agentTeam: true,
    permissionMode: ' read-only ',
  })
  const workerSessionId = view.workerSessionId
  const worker = agentsMap.get(workerSessionId)
  assert.ok(worker)

  assert.deepEqual(calls.llmIsModelInCatalog.at(-1), { provider: 'mock', model: 'mock-model' })
  assert.deepEqual(calls.llmResolveCallConfig.at(-1), { provider: 'mock', model: 'mock-model', reasoningEffort: 'high' })
  assert.deepEqual(worker.selects, [{ provider: 'mock', model: 'mock-model', reasoningEffort: 'high' }])
  assert.equal(settings.permissionSet.length, 1)
  assert.equal(settings.permissionSet[0].session, worker.session)
  assert.equal(settings.permissionSet[0].name, 'read-only')
  assert.equal(settings.teamSet.length, 1)
  assert.equal(settings.teamSet[0].agent, worker)
  assert.equal(settings.teamSet[0].enabled, true)

  assert.equal(view.status, 'running')
  assert.equal(view.provider, 'mock')
  assert.equal(view.model, 'mock-model')
  assert.equal(view.reasoningEffort, 'high')
  assert.equal(view.agentTeam, true)
  assert.equal(view.permissionMode, 'read-only')
  assert.equal(calls.sessionPrompt.length, 1)
  assert.deepEqual(calls.sessionPrompt[0].prompt.content, [{ type: 'text', text: 'Complete the work.' }])
  const stored = [...domain.table('tasks').entries()].map(([, record]) => record).find(record => record.id === view.id)
  assert.equal(stored.provider, 'mock')
  assert.equal(stored.model, 'mock-model')
  assert.equal(stored.reasoningEffort, 'high')
  assert.equal(stored.agentTeam, true)
  assert.equal(stored.permissionMode, 'read-only')
  assert.deepEqual(await service.getTask(view.id), view)

  const defaults = await dispatch(service, {})
  assert.deepEqual(agentsMap.get(defaults.workerSessionId).selects, [], 'missing model fields must not touch the worker or default selection')
  assert.equal(calls.sessionPrompt.length, 2)
  for (const key of ['provider', 'model', 'reasoningEffort', 'agentTeam', 'permissionMode']) {
    assert.equal(Object.hasOwn(defaults, key), false, key)
  }
})

test('dispatchTask supports reasoning effort alone and an explicit agentTeam false selection', async t => {
  const { service, ctx, calls, domain, agentsMap } = await setup(t)
  const settings = attachWorkerSettings(ctx)
  const withEffort = await dispatch(service, { reasoningEffort: ' low ' })
  assert.deepEqual(calls.llmIsModelInCatalog.at(-1), { provider: 'mock', model: 'mock-model' })
  assert.deepEqual(calls.llmResolveCallConfig.at(-1), { provider: 'mock', model: 'mock-model', reasoningEffort: 'low' })
  assert.deepEqual(agentsMap.get(withEffort.workerSessionId).selects.at(-1), {
    provider: 'mock',
    model: 'mock-model',
    reasoningEffort: 'low',
  })
  assert.equal(withEffort.provider, 'mock')
  assert.equal(withEffort.model, 'mock-model')
  assert.equal(withEffort.reasoningEffort, 'low')
  assert.equal(Object.hasOwn(withEffort, 'agentTeam'), false)
  assert.equal(Object.hasOwn(withEffort, 'permissionMode'), false)

  const teamOff = await dispatch(service, { agentTeam: false })
  assert.equal(teamOff.agentTeam, false)
  assert.equal(settings.teamSet.length, 1)
  assert.equal(settings.teamSet[0].enabled, false)
  assert.equal(settings.teamSet[0].agent.id, teamOff.workerSessionId)
  const stored = [...domain.table('tasks').entries()].map(([, record]) => record).find(record => record.id === teamOff.id)
  assert.equal(stored.agentTeam, false)
  assert.equal(Object.hasOwn(stored, 'provider'), false)
})

test('dispatchTask accepts agentTeam false when the optional service is absent', async t => {
  const { service, calls } = await setup(t)
  assert.equal(service.ctx.get('agentTeams'), undefined)
  const view = await dispatch(service, { agentTeam: false })
  assert.equal(view.agentTeam, false)
  assert.equal(view.status, 'running')
  assert.equal(calls.sessionCreate.length, 1)
  assert.equal(calls.sessionPrompt.length, 1)
})

test('dispatchTask rejects invalid model, permission and team settings before creating a session', async t => {
  const { service, ctx, calls, domain } = await setup(t)
  assert.equal(calls.sessionCreate.length, 0)
  const rejected = async (overrides, code, status, messagePattern) => {
    await assert.rejects(dispatch(service, overrides), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, code)
      assert.equal(error.httpStatus, status)
      if (messagePattern !== undefined) assert.match(error.message, messagePattern)
      return true
    })
    assert.equal(calls.sessionCreate.length, 0)
    assert.equal(calls.sessionPrompt.length, 0)
    assert.equal([...domain.table('tasks').entries()].length, 0)
  }

  await rejected({ provider: 'mock', model: 'missing-model' }, 'invalid_request', 400, /model selection is not available/u)
  await rejected({ provider: 'mock', model: 'mock-model', reasoningEffort: 'extreme' }, 'invalid_request', 400, /model selection is not available/u)
  await rejected({ provider: 'mock' }, 'invalid_request', 400)
  await rejected({ model: 'mock-model' }, 'invalid_request', 400)
  await rejected({ provider: 'mock', model: 'mock-model', permissionMode: 'read-only' }, 'unavailable', 503, /permission presets/u)

  const settings = attachWorkerSettings(ctx)
  await rejected({ permissionMode: 'admin' }, 'invalid_request', 400, /unknown permissionMode "admin" \(available: workspace-write, read-only\)/u)
  assert.equal(settings.permissionSet.length, 0)
  assert.equal(calls.llmIsModelInCatalog.length >= 2, true)

  delete ctx.agentTeams
  await rejected({ agentTeam: true }, 'unavailable', 503, /agent team/u)

  ctx.agentTeams = {
    setEnabled: async () => {},
    isEnabled: () => false,
  }
  ctx.permissionPresets = {
    catalog: () => { throw new Error('catalog unavailable') },
    set: () => {},
  }
  await rejected({ permissionMode: 'read-only' }, 'unavailable', 503, /permission presets/u)
})

test('dispatchTask records post-creation settings failures as failed tasks without prompting', async t => {
  {
    const { service, ctx, calls, domain, agentsMap } = await setup(t)
    const settings = attachWorkerSettings(ctx, {
      permissionSetError: new Error('preset write failed'),
    })
    const view = await dispatch(service, {
      title: 'Settings fail',
      instruction: 'Do not prompt.',
      provider: 'mock',
      model: 'mock-model',
      reasoningEffort: 'high',
      permissionMode: 'read-only',
      agentTeam: true,
    })
    assert.equal(view.status, 'failed')
    assert.equal(view.error, 'unable to apply worker settings')
    assert.equal(view.provider, 'mock')
    assert.equal(view.model, 'mock-model')
    assert.equal(view.reasoningEffort, 'high')
    assert.equal(view.permissionMode, 'read-only')
    assert.equal(view.agentTeam, true)
    assert.equal(calls.sessionCreate.length, 1)
    assert.equal(calls.sessionPrompt.length, 0)
    assert.ok(agentsMap.get(view.workerSessionId))
    const stored = [...domain.table('tasks').entries()].map(([, record]) => record).find(record => record.id === view.id)
    assert.equal(stored.status, 'failed')
    assert.equal(stored.error, 'unable to apply worker settings')
    assert.equal(stored.provider, 'mock')
    assert.deepEqual(await service.getTask(view.id), view)
    assert.equal(settings.permissionSet.length, 1)
    assert.equal(settings.teamSet.length, 0)
    assert.deepEqual(agentsMap.get(view.workerSessionId).selects, [{ provider: 'mock', model: 'mock-model', reasoningEffort: 'high' }])
  }
  {
    const { service, ctx, calls } = await setup(t)
    attachWorkerSettings(ctx, { teamSetError: new Error('team write failed') })
    const view = await dispatch(service, { title: 'Team fail', instruction: 'Do not prompt.', agentTeam: true })
    assert.equal(view.status, 'failed')
    assert.equal(view.error, 'unable to apply worker settings')
    assert.equal(view.agentTeam, true)
    assert.equal(calls.sessionPrompt.length, 0)
  }
  {
    const { service, calls } = await setup(t, {
      sessionCreateHandler: (request, agentsMap) => {
        const sessionId = String(request.sessionId)
        const agent = makeFakeAgent({ id: sessionId })
        agent.model.select = () => { throw new Error('selection rejected') }
        agentsMap.set(sessionId, agent)
        return { sessionId }
      },
    })
    const view = await dispatch(service, { title: 'Model fail', instruction: 'Do not prompt.', provider: 'mock', model: 'mock-model' })
    assert.equal(view.status, 'failed')
    assert.equal(view.error, 'unable to apply worker settings')
    assert.equal(Object.hasOwn(view, 'provider'), false)
    assert.equal(calls.sessionPrompt.length, 0)
  }
})
