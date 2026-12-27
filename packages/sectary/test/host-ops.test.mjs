import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SECTARY_API_BASE, SECTARY_ERROR_CODES } from '../lib/shared.js'
import { SectaryError } from '../lib/host/errors.js'
import {
  boundaryError,
  dispatchOperation,
  handleRpc,
  isRpcOperation,
  mountApiRoute,
  operationScope,
} from '../lib/host/ops.js'

const READ_OPERATIONS = [
  'status.get', 'events.poll', 'conversation.history', 'interactions.list', 'tasks.list', 'tasks.get',
  'workspaces.list', 'schedules.list', 'soul.read', 'model.catalog', 'tokens.list',
]
const WRITE_OPERATIONS = [
  'core.reset', 'conversation.send', 'conversation.cancel', 'conversation.answerInteraction',
  'tasks.dispatch', 'tasks.message', 'tasks.cancel', 'schedules.create', 'schedules.update',
  'schedules.run', 'schedules.delete', 'soul.write', 'soul.reset', 'model.select', 'tokens.create', 'tokens.revoke',
]

function makeService() {
  const calls = []
  const handler = name => (...args) => {
    calls.push({ name, args })
    return Promise.resolve({ from: name, args })
  }
  const methods = [
    'status', 'resetCore', 'eventsPoll', 'conversationHistory', 'conversationSend', 'conversationCancel',
    'answerInteraction', 'listInteractions', 'dispatchTask', 'listTasks', 'getTask', 'messageTask',
    'cancelTask', 'listWorkspaces', 'listSchedules', 'createSchedule', 'updateSchedule', 'runSchedule',
    'deleteSchedule', 'soulRead', 'soulWrite', 'soulReset', 'modelCatalog', 'modelSelect', 'listTokens', 'createToken', 'revokeToken',
  ]
  const service = {}
  for (const method of methods) service[method] = handler(method)
  return { calls, service }
}

function isBoundaryFailure(error) {
  assert.ok(error instanceof SectaryError)
  return true
}

test('RPC operation catalog separates read and write scopes', () => {
  const expected = new Set([...READ_OPERATIONS, ...WRITE_OPERATIONS])
  assert.equal(expected.size, 27)
  for (const operation of READ_OPERATIONS) {
    assert.equal(isRpcOperation(operation), true)
    assert.equal(operationScope(operation), 'read')
  }
  for (const operation of WRITE_OPERATIONS) {
    assert.equal(isRpcOperation(operation), true)
    assert.equal(operationScope(operation), 'write')
  }
  for (const unknown of ['', 'core.resetx', 'status', 'constructor', '__proto__', 'tokens.create ']) {
    assert.equal(isRpcOperation(unknown), false)
  }
})

test('dispatchOperation routes every RPC operation to its service method', async () => {
  const controller = new AbortController()
  const cases = [
    ['status.get', {}, 'status', []],
    ['core.reset', {}, 'resetCore', []],
    ['events.poll', { cursor: 2, timeoutMs: 10, sections: ['tasks'] }, 'eventsPoll', [{ cursor: 2, timeoutMs: 10, sections: ['tasks'] }, controller.signal]],
    ['conversation.history', { limit: 2, before: 9 }, 'conversationHistory', [{ limit: 2, before: 9 }]],
    ['conversation.send', { text: 'Hello', requestId: 'r1', mode: 'steer' }, 'conversationSend', [{ text: 'Hello', requestId: 'r1', mode: 'steer' }]],
    ['conversation.cancel', {}, 'conversationCancel', []],
    ['conversation.answerInteraction', { interactionId: 'i1', response: { decision: 'allow' } }, 'answerInteraction', ['i1', { decision: 'allow' }]],
    ['interactions.list', {}, 'listInteractions', []],
    ['tasks.dispatch', { title: '  Report  ', instruction: 'Prepare it.', requestId: 'd1', cwd: '/work/demo' }, 'dispatchTask', [{ title: 'Report', instruction: 'Prepare it.', requestId: 'd1', cwd: '/work/demo' }]],
    ['tasks.list', {}, 'listTasks', []],
    ['tasks.get', { id: 'task-1' }, 'getTask', ['task-1']],
    ['tasks.message', { id: 'task-1', text: 'Continue', mode: 'followup' }, 'messageTask', [{ id: 'task-1', text: 'Continue', mode: 'followup' }]],
    ['tasks.cancel', { id: 'task-1' }, 'cancelTask', ['task-1']],
    ['workspaces.list', {}, 'listWorkspaces', []],
    ['schedules.list', {}, 'listSchedules', []],
    ['schedules.create', { title: 'Daily', prompt: 'Review', rrule: 'RRULE:FREQ=DAILY' }, 'createSchedule', [{ title: 'Daily', prompt: 'Review', rrule: 'RRULE:FREQ=DAILY' }]],
    ['schedules.update', { id: 's1', active: true }, 'updateSchedule', [{ id: 's1', active: true }]],
    ['schedules.run', { id: 's1' }, 'runSchedule', ['s1']],
    ['schedules.delete', { id: 's1' }, 'deleteSchedule', ['s1']],
    ['soul.read', {}, 'soulRead', []],
    ['soul.write', { content: 'Be kind.' }, 'soulWrite', [{ content: 'Be kind.' }]],
    ['soul.reset', {}, 'soulReset', []],
    ['model.catalog', {}, 'modelCatalog', []],
    ['model.select', { provider: 'mock', model: 'mock-model', reasoningEffort: 'high' }, 'modelSelect', [{ provider: 'mock', model: 'mock-model', reasoningEffort: 'high' }]],
    ['tokens.list', {}, 'listTokens', []],
    ['tokens.create', { label: ' CI ', scopes: ['read'] }, 'createToken', [{ label: 'CI', scopes: ['read'] }]],
    ['tokens.revoke', { id: 'token-1' }, 'revokeToken', [{ id: 'token-1' }]],
  ]
  for (const [operation, input, method, args] of cases) {
    const { calls, service } = makeService()
    const value = await dispatchOperation(service, operation, input, controller.signal)
    assert.deepEqual(calls, [{ name: method, args }], operation)
    assert.deepEqual(value, { from: method, args }, operation)
  }
})

test('dispatchOperation rejects invalid inputs before invoking the service', async () => {
  const invalidCases = [
    ['status.get', { extra: true }],
    ['conversation.send', { text: '   ' }],
    ['conversation.history', { limit: 0 }],
    ['tasks.dispatch', { title: 'Task', instruction: 'x', workspaceId: 'ws', cwd: '/tmp' }],
    ['tasks.cancel', {}],
    ['schedules.create', { title: 'Daily', prompt: 'Review', rrule: '' }],
    ['schedules.update', { id: 's1' }],
    ['tokens.create', { label: 'CI', scopes: ['admin'] }],
    ['tokens.revoke', {}],
    ['events.poll', { timeoutMs: 600_001 }],
    ['model.select', { provider: '', model: 'mock-model' }],
  ]
  for (const [operation, input] of invalidCases) {
    const { calls, service } = makeService()
    await assert.rejects(dispatchOperation(service, operation, input), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, 'invalid_request')
      assert.equal(error.httpStatus, 400)
      return true
    }, operation)
    assert.deepEqual(calls, [], operation)
  }
})

test('boundaryError maps internal codes to shared sectary boundary codes', () => {
  const cases = [
    [new SectaryError('invalid_request', 'bad input', 400), SECTARY_ERROR_CODES.invalidInput, 400],
    [new SectaryError('soul_too_large', 'too large', 413), SECTARY_ERROR_CODES.invalidInput, 413],
    [new SectaryError('task_not_found', 'missing', 404), SECTARY_ERROR_CODES.notFound, 404],
    [new SectaryError('schedule_not_found', 'missing', 404), SECTARY_ERROR_CODES.notFound, 404],
    [new SectaryError('not_found', 'missing', 404), SECTARY_ERROR_CODES.notFound, 404],
    [new SectaryError('schedule_conflict', 'conflict', 409), SECTARY_ERROR_CODES.scheduleConflict, 409],
    [new SectaryError('schedule_execution_pending', 'pending', 409), SECTARY_ERROR_CODES.scheduleConflict, 409],
    [new SectaryError('forbidden', 'no', 403), SECTARY_ERROR_CODES.forbidden, 403],
    [new SectaryError('unavailable', 'core down', 503, { resource: 'core' }), SECTARY_ERROR_CODES.coreUnavailable, 503],
    [new SectaryError('unavailable', 'worker down', 503), SECTARY_ERROR_CODES.unavailable, 503],
    [new SectaryError('internal_error', 'internal', 500), SECTARY_ERROR_CODES.internal, 500],
    [new SectaryError('soul_io', 'io', 500), SECTARY_ERROR_CODES.internal, 500],
    [new SectaryError('dispatch_failed', 'dispatch', 502), SECTARY_ERROR_CODES.internal, 502],
    [new SectaryError('aborted', 'aborted', 499), SECTARY_ERROR_CODES.unavailable, 499],
    [new SectaryError('schedule_invalid_rrule', 'bad rule', 400), SECTARY_ERROR_CODES.invalidInput, 400],
  ]
  for (const [error, code, status] of cases) {
    const mapped = boundaryError(error)
    assert.equal(mapped.code, code, error.code)
    assert.equal(mapped.httpStatus, status, error.code)
    assert.deepEqual(mapped.details, error.details, error.code)
    assert.equal(mapped.message, error.message, error.code)
  }
  assert.deepEqual(boundaryError(new SectaryError('invalid_request', 'x'.repeat(800), 400)).message.length, 500)
  const unknown = boundaryError(new Error('sensitive internal detail'))
  assert.deepEqual(unknown, { code: SECTARY_ERROR_CODES.internal, message: 'internal error', httpStatus: 500, details: {} })
  assert.equal(JSON.stringify(unknown).includes('sensitive'), false)
})

test('handleRpc enforces owner-only access and maps results and errors', async () => {
  const signal = new AbortController().signal
  const owner = { principal: { kind: 'owner' } }
  {
    const { calls, service } = makeService()
    const result = await handleRpc(service, 'status.get', {}, signal, { principal: { kind: 'guest' } })
    assert.deepEqual(result, {
      ok: false,
      error: { code: SECTARY_ERROR_CODES.forbidden, message: 'owner access required', details: {} },
    })
    assert.deepEqual(calls, [])
  }
  {
    const { calls, service } = makeService()
    const result = await handleRpc(service, 'core.reset', {}, signal, owner)
    assert.deepEqual(result, { ok: true, value: { from: 'resetCore', args: [] } })
    assert.deepEqual(calls, [{ name: 'resetCore', args: [] }])
  }
  {
    const { calls, service } = makeService()
    const result = await handleRpc(service, 'soul.read', {}, signal, owner)
    assert.deepEqual(result, { ok: true, value: { from: 'soulRead', args: [] } })
    assert.deepEqual(calls, [{ name: 'soulRead', args: [] }])
  }
  {
    const { service } = makeService()
    const result = await handleRpc(service, 'unknown.method', {}, signal, owner)
    assert.deepEqual(result, {
      ok: false,
      error: { code: SECTARY_ERROR_CODES.invalidInput, message: 'unknown operation', details: {} },
    })
  }
  {
    const service = { status: async () => { throw new SectaryError('unavailable', 'core unavailable', 503, { resource: 'core' }) } }
    const result = await handleRpc(service, 'status.get', {}, signal, owner)
    assert.deepEqual(result, {
      ok: false,
      error: { code: SECTARY_ERROR_CODES.coreUnavailable, message: 'core unavailable', details: { resource: 'core' } },
    })
  }
  {
    const service = { listTasks: async () => { throw new SectaryError('soul_too_large', 'too large', 413) } }
    const result = await handleRpc(service, 'tasks.list', {}, signal, owner)
    assert.equal(result.ok, false)
    assert.equal(result.error.code, SECTARY_ERROR_CODES.invalidInput)
  }
})

test('mountApiRoute registers one anonymous prefix route below the sectary API base', () => {
  const registrations = []
  const disposer = () => {}
  const ctx = {
    webServer: {
      register(route) {
        registrations.push(route)
        return disposer
      },
    },
  }
  const service = {}
  const mounted = mountApiRoute(ctx, service)
  assert.equal(mounted, disposer)
  assert.equal(registrations.length, 1)
  const [route] = registrations
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, SECTARY_API_BASE)
  assert.equal(route.path, '/sectary/api/v1')
  assert.equal(route.auth, 'anonymous')
  assert.equal(typeof route.handler, 'function')
  assert.equal(route.handler.length, 2)
})
