import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SectaryError } from '../lib/host/errors.js'
import {
  conversationAnswerSchema,
  conversationHistorySchema,
  conversationSendSchema,
  dispatchTaskSchema,
  emptyRequestSchema,
  eventsPollSchema,
  interactionAnswerSchema,
  parseRequest,
  scheduleCreateSchema,
  scheduleUpdateSchema,
  soulWriteSchema,
  taskIdSchema,
  taskMessageSchema,
  tokenCreateSchema,
  tokenRevokeSchema,
} from '../lib/host/protocol.js'

function rejectsInvalid(schema, input, fragment) {
  assert.throws(() => parseRequest(schema, input), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    assert.match(error.message, new RegExp('invalid request'))
    if (fragment !== undefined) assert.match(error.message, new RegExp(fragment))
    return true
  })
}

test('parseRequest accepts strict empty requests and formats validation failures', () => {
  assert.deepEqual(parseRequest(emptyRequestSchema, undefined), {})
  assert.deepEqual(parseRequest(emptyRequestSchema, {}), {})
  rejectsInvalid(emptyRequestSchema, { unexpected: true }, 'unexpected')
  rejectsInvalid(conversationSendSchema, { text: '   ' }, 'text must not be blank')
})

test('conversation schemas enforce text, mode, paging and interaction answer shapes', () => {
  assert.deepEqual(parseRequest(conversationSendSchema, { text: '  hello  ' }), { text: '  hello  ' })
  assert.deepEqual(parseRequest(conversationSendSchema, { text: 'hi', requestId: 'r-1', mode: 'steer' }), { text: 'hi', requestId: 'r-1', mode: 'steer' })
  rejectsInvalid(conversationSendSchema, { text: '' })
  rejectsInvalid(conversationSendSchema, { text: 'hi', mode: 'cancel' })
  rejectsInvalid(conversationSendSchema, { text: 'hi', extra: 1 })

  assert.deepEqual(parseRequest(conversationHistorySchema, {}), {})
  assert.deepEqual(parseRequest(conversationHistorySchema, { limit: 500, before: 0 }), { limit: 500, before: 0 })
  rejectsInvalid(conversationHistorySchema, { limit: 0 })
  rejectsInvalid(conversationHistorySchema, { limit: 501 })
  rejectsInvalid(conversationHistorySchema, { before: -1 })

  assert.deepEqual(parseRequest(interactionAnswerSchema, {}), {})
  assert.deepEqual(parseRequest(interactionAnswerSchema, {
    decision: 'allow',
    answers: [{ id: 'q1', selected: ['Yes'], custom: 'details' }],
  }), { decision: 'allow', answers: [{ id: 'q1', selected: ['Yes'], custom: 'details' }] })
  rejectsInvalid(interactionAnswerSchema, { decision: 'maybe' })
  rejectsInvalid(interactionAnswerSchema, { answers: [{ id: 'q1', selected: 'Yes' }] })
  rejectsInvalid(conversationAnswerSchema, { interactionId: 'i1' })
  assert.deepEqual(parseRequest(conversationAnswerSchema, { interactionId: 'i1', response: { decision: 'reject' } }), {
    interactionId: 'i1',
    response: { decision: 'reject' },
  })
})

test('task schemas validate dispatch, follow-up and cancellation requests', () => {
  assert.deepEqual(parseRequest(dispatchTaskSchema, {
    requestId: 'r1',
    title: '  Prepare report  ',
    instruction: 'Summarize the results.',
    cwd: '/workspace/demo',
  }), {
    requestId: 'r1',
    title: 'Prepare report',
    instruction: 'Summarize the results.',
    cwd: '/workspace/demo',
  })
  rejectsInvalid(dispatchTaskSchema, { title: 'Task', instruction: 'x', workspaceId: 'ws-1', cwd: '/tmp' }, 'mutually exclusive')
  rejectsInvalid(dispatchTaskSchema, { title: '   ', instruction: 'x' })
  rejectsInvalid(dispatchTaskSchema, { title: 'Task', instruction: '   ' })
  rejectsInvalid(dispatchTaskSchema, { title: 'Task', instruction: 'x', workspaceId: '' })
  rejectsInvalid(dispatchTaskSchema, { title: 'Task', instruction: 'x', requestId: '' })

  assert.deepEqual(parseRequest(taskMessageSchema, { id: 't1', text: 'continue', mode: 'followup' }), { id: 't1', text: 'continue', mode: 'followup' })
  rejectsInvalid(taskMessageSchema, { id: 't1', text: ' ' })
  rejectsInvalid(taskMessageSchema, { id: '', text: 'x' })
  assert.deepEqual(parseRequest(taskIdSchema, { id: 't1' }), { id: 't1' })
  rejectsInvalid(taskIdSchema, {})
})

test('schedule schemas validate creation and updates with at least one changed field', () => {
  assert.deepEqual(parseRequest(scheduleCreateSchema, { title: '  Daily  ', prompt: '  Review tasks  ', rrule: 'RRULE:FREQ=DAILY' }), {
    title: 'Daily',
    prompt: 'Review tasks',
    rrule: 'RRULE:FREQ=DAILY',
  })
  rejectsInvalid(scheduleCreateSchema, { title: 'Daily', prompt: 'Review', rrule: '' })
  rejectsInvalid(scheduleCreateSchema, { title: 'Daily', prompt: ' ', rrule: 'RRULE:FREQ=DAILY' })

  assert.deepEqual(parseRequest(scheduleUpdateSchema, { id: 's1', active: false }), { id: 's1', active: false })
  assert.deepEqual(parseRequest(scheduleUpdateSchema, { id: 's1', active: true, expectedUpdatedAt: null }), { id: 's1', active: true, expectedUpdatedAt: null })
  rejectsInvalid(scheduleUpdateSchema, { id: 's1', expectedUpdatedAt: null }, 'at least one')
  rejectsInvalid(scheduleUpdateSchema, { id: 's1' }, 'at least one')
  rejectsInvalid(scheduleUpdateSchema, { id: 's1', title: '   ' })
  rejectsInvalid(scheduleUpdateSchema, { id: 's1', expectedUpdatedAt: 'x'.repeat(101), active: true })
})

test('SOUL, token and event polling schemas enforce their limits', () => {
  assert.deepEqual(parseRequest(soulWriteSchema, { content: '# Soul' }), { content: '# Soul' })
  rejectsInvalid(soulWriteSchema, { content: 'x'.repeat(200_001) })
  rejectsInvalid(soulWriteSchema, { content: 'ok', path: '/etc/passwd' })

  assert.deepEqual(parseRequest(tokenCreateSchema, { label: '  CI  ', scopes: ['read', 'write'] }), { label: 'CI', scopes: ['read', 'write'] })
  rejectsInvalid(tokenCreateSchema, { label: 'CI', scopes: [] })
  rejectsInvalid(tokenCreateSchema, { label: 'CI', scopes: ['read', 'admin'] })
  rejectsInvalid(tokenCreateSchema, { label: ' ', scopes: ['read'] })
  assert.deepEqual(parseRequest(tokenRevokeSchema, { id: 'tok-1' }), { id: 'tok-1' })
  rejectsInvalid(tokenRevokeSchema, {})

  assert.deepEqual(parseRequest(eventsPollSchema, {}), {})
  assert.deepEqual(parseRequest(eventsPollSchema, { cursor: 3, timeoutMs: 600_000, sections: ['status', 'tasks'] }), {
    cursor: 3,
    timeoutMs: 600_000,
    sections: ['status', 'tasks'],
  })
  rejectsInvalid(eventsPollSchema, { cursor: -1 })
  rejectsInvalid(eventsPollSchema, { timeoutMs: 600_001 })
  rejectsInvalid(eventsPollSchema, { sections: ['unknown'] })
  rejectsInvalid(eventsPollSchema, { cursor: 1, extra: true })
})
