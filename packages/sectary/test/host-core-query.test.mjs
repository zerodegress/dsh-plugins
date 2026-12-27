import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { parseRequest, dispatchTaskSchema, workspaceCreateSchema, sessionViewSchema } from '../lib/host/protocol.js'
import { makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

async function startService(t, ctx) {
  await useFakeDshHome(t)
  const service = new SectaryService(ctx)
  t.after(async () => { await service.stop() })
  await service.start()
  return service
}

function isSectaryError(code, status, details) {
  return error => {
    assert.ok(error instanceof SectaryError, `expected SectaryError, got ${error}`)
    assert.equal(error.code, code)
    assert.equal(error.httpStatus, status)
    if (details !== undefined) assert.deepEqual(error.details, details)
    return true
  }
}

test('listModels returns the public model catalog without runtime state', async t => {
  const providers = [
    {
      id: 'alpha',
      name: 'Alpha AI',
      models: [
        {
          id: 'alpha-one',
          name: 'Alpha One',
          description: 'Primary model',
          reasoning: {
            efforts: [{ id: 'low', name: 'Low', description: 'Quick' }, { id: 'high', name: 'High' }],
            defaultEffort: 'low',
          },
        },
        { id: 'alpha-broken', name: 'Alpha Broken', resolveError: new Error('private detail') },
      ],
    },
    { id: 'beta', name: 'Beta Broken', models: [], listError: new Error('private stack') },
  ]
  const selection = { provider: 'alpha', model: 'alpha-one', reasoningEffort: 'high' }
  const { ctx } = makeFakeContext({ coreSessionId: 'core-models', providers, defaultSelection: selection })
  const service = await startService(t, ctx)
  const full = await service.modelCatalog()
  const publicCatalog = await service.listModels()
  assert.equal(Object.hasOwn(publicCatalog, 'state'), false)
  assert.ok(!('state' in publicCatalog))
  assert.deepEqual(publicCatalog, {
    current: selection,
    default: selection,
    providers: full.providers,
  })
  assert.deepEqual(publicCatalog.providers[0].models[0].reasoning.efforts.map(effort => effort.id), ['low', 'high'])
  assert.equal(publicCatalog.providers[0].models[0].reasoning.defaultEffort, 'low')
  assert.equal(publicCatalog.providers[0].models[1].reasoningUnavailable, true)
  assert.equal(publicCatalog.providers[1].unavailable, true)
  assert.equal(JSON.stringify(publicCatalog).includes('private'), false)
})

test('createWorkspace creates a workspace through the registry and projects its path', async t => {
  const { ctx } = makeFakeContext({ coreSessionId: 'core-workspace' })
  const service = await startService(t, ctx)
  const createCalls = []
  ctx.workspaceRegistry.create = async (path, title) => {
    createCalls.push({ path, title })
    return { id: `ws-${createCalls.length}`, title: title ?? 'Demo', defaultEnvironmentId: `env-${createCalls.length}` }
  }
  assert.deepEqual(await service.createWorkspace({ path: '  /work/demo  ', title: '  Demo  ' }), {
    id: 'ws-1', title: 'Demo', path: '/workspace/env-1',
  })
  assert.deepEqual(createCalls.at(-1), { path: '/work/demo', title: 'Demo' })
  assert.deepEqual(await service.createWorkspace({ path: '/work/plain' }), {
    id: 'ws-2', title: 'Demo', path: '/workspace/env-2',
  })
  assert.deepEqual(createCalls.at(-1), { path: '/work/plain', title: undefined })

  const beforeInvalid = createCalls.length
  for (const input of [
    { path: '' },
    { path: '   ' },
    { path: '/work/demo', title: '   ' },
    { path: 'x'.repeat(4_097) },
    { path: '/work/demo', title: 'x'.repeat(121) },
    { path: '/work/demo', extra: true },
  ]) {
    await assert.rejects(service.createWorkspace(input), isSectaryError('invalid_request', 400))
  }
  assert.equal(createCalls.length, beforeInvalid)

  ctx.workspaceRegistry.create = async () => { throw Object.assign(new Error('ENOENT: missing directory'), { code: 'ENOENT' }) }
  await assert.rejects(service.createWorkspace({ path: '/missing' }), error => {
    assert.ok(error instanceof SectaryError)
    assert.equal(error.code, 'invalid_request')
    assert.equal(error.httpStatus, 400)
    assert.match(error.message, /invalid request/u)
    return true
  })
  ctx.workspaceRegistry.create = async () => { throw new TypeError('Workspace path is not fully qualified') }
  await assert.rejects(service.createWorkspace({ path: 'relative/path' }), isSectaryError('invalid_request', 400))
  ctx.workspaceRegistry.create = async () => { throw new Error('cannot create a workspace: path is not a directory') }
  await assert.rejects(service.createWorkspace({ path: '/file' }), isSectaryError('invalid_request', 400))
  ctx.workspaceRegistry.create = async () => { throw new Error('storage offline') }
  await assert.rejects(service.createWorkspace({ path: '/work/demo' }), isSectaryError('unavailable', 503, { resource: 'workspaceRegistry' }))
  delete ctx.workspaceRegistry.create
  await assert.rejects(service.createWorkspace({ path: '/work/demo' }), isSectaryError('unavailable', 503, { resource: 'workspaceRegistry' }))
})

test('listPermissionModes maps the permission preset catalog and reports an absent service', async t => {
  const { ctx } = makeFakeContext({ coreSessionId: 'core-modes' })
  const service = await startService(t, ctx)
  await assert.rejects(service.listPermissionModes(), isSectaryError('unavailable', 503, { resource: 'permissionPresets' }))

  ctx.permissionPresets = {
    catalog: () => ({
      defaultPreset: 'workspace-write',
      defaultOptions: [{ value: 'workspace-write', name: 'Workspace write' }],
      options: [
        { value: 'workspace-write', name: 'Workspace write', description: 'Write inside the workspace.' },
        { value: 'read-only', name: 'Read only' },
      ],
    }),
    set: () => { throw new Error('not used') },
  }
  assert.deepEqual(await service.listPermissionModes(), {
    default: 'workspace-write',
    modes: [
      { value: 'workspace-write', name: 'Workspace write', description: 'Write inside the workspace.', default: true },
      { value: 'read-only', name: 'Read only' },
    ],
  })

  ctx.permissionPresets = {
    catalog: () => ({
      options: [
        { value: 'auto', name: 'Auto' },
        { value: 'custom', name: 'Custom', description: '' },
      ],
    }),
    set: () => {},
  }
  assert.deepEqual(await service.listPermissionModes(), {
    modes: [
      { value: 'auto', name: 'Auto' },
      { value: 'custom', name: 'Custom' },
    ],
  })

  ctx.permissionPresets = { catalog: () => { throw new Error('catalog offline') }, set: () => {} }
  await assert.rejects(service.listPermissionModes(), isSectaryError('unavailable', 503, { resource: 'permissionPresets' }))
  ctx.permissionPresets = { catalog: () => ({}), set: () => {} }
  await assert.rejects(service.listPermissionModes(), isSectaryError('unavailable', 503, { resource: 'permissionPresets' }))
})

test('listSessions filters hidden sessions, maps workspaces and titles, and sorts by activity', async t => {
  const workspaces = [
    { id: 'ws-1', title: 'Workspace One', defaultEnvironmentId: 'env-1', sessionIds: ['sess-1'] },
    { id: 'ws-2', title: 'Workspace Two', defaultEnvironmentId: 'env-2', sessionIds: ['sess-2'] },
  ]
  const { ctx } = makeFakeContext({ coreSessionId: 'core-list', workspaces })
  const service = await startService(t, ctx)
  const listCalls = []
  ctx.sessionController.list = async (request, signal) => {
    listCalls.push({ request, signal })
    return {
      items: [
        { sessionId: 'sess-side', updatedAt: 9000, running: false, blank: false, origin: 'side' },
        { sessionId: 'sess-sub', updatedAt: 9500, running: false, blank: false, origin: 'subagent' },
        { sessionId: 'core-list', updatedAt: 9900, running: false, blank: false },
        {
          sessionId: 'sess-1',
          updatedAt: 5000,
          running: false,
          blank: false,
          cwd: '/work/one',
          projections: { kind: 'sequenced', asOfSeq: 4, values: { title: 'First title', ignored: true } },
        },
        {
          sessionId: 'sess-2',
          updatedAt: 7000,
          running: true,
          blank: true,
          projections: { kind: 'cached', asOfSeq: 2, values: { title: null } },
        },
        {
          sessionId: 'sess-3',
          updatedAt: 3000,
          running: false,
          blank: false,
          cwd: '/work/three',
          projections: { kind: 'sequenced', asOfSeq: 1, values: { title: '   ' } },
        },
      ],
    }
  }
  const sessions = await service.listSessions()
  assert.equal(listCalls.length, 1)
  assert.deepEqual(listCalls[0].request, {})
  assert.ok(listCalls[0].signal instanceof AbortSignal)
  assert.deepEqual(sessions, [
    {
      id: 'sess-2',
      workspaceId: 'ws-2',
      workspaceTitle: 'Workspace Two',
      running: true,
      blank: true,
      updatedAt: new Date(7000).toISOString(),
    },
    {
      id: 'sess-1',
      title: 'First title',
      workspaceId: 'ws-1',
      workspaceTitle: 'Workspace One',
      cwd: '/work/one',
      running: false,
      blank: false,
      updatedAt: new Date(5000).toISOString(),
    },
    {
      id: 'sess-3',
      cwd: '/work/three',
      running: false,
      blank: false,
      updatedAt: new Date(3000).toISOString(),
    },
  ])

  ctx.sessionController.list = async () => { throw new Error('session list offline') }
  await assert.rejects(service.listSessions(), isSectaryError('unavailable', 503))
  ctx.sessionController.list = async () => ({ items: [] })
  ctx.workspaceRegistry.list = () => { throw new Error('workspace registry offline') }
  await assert.rejects(service.listSessions(), isSectaryError('unavailable', 503))
})

test('viewSession reads user and assistant messages for visible ordinary sessions', async t => {
  const workspaces = [{ id: 'ws-1', title: 'Workspace One', defaultEnvironmentId: 'env-1', sessionIds: ['sess-view'] }]
  const { ctx } = makeFakeContext({ coreSessionId: 'core-view', workspaces })
  const service = await startService(t, ctx)
  ctx.sessionController.list = async () => ({
    items: [
      { sessionId: 'core-view', updatedAt: 4000, running: false, blank: false, origin: 'side' },
      {
        sessionId: 'sess-view',
        updatedAt: 3000,
        running: true,
        blank: false,
        cwd: '/work/view',
        projections: { kind: 'sequenced', asOfSeq: 3, values: { title: 'Review chat' } },
      },
    ],
  })
  const eventCalls = []
  ctx.sessionController.events = async (request, signal) => {
    eventCalls.push({ request, signal })
    return {
      cursor: 12,
      hasMore: true,
      records: [
        { type: 'event', event: { type: 'system/message', seq: 1, time: 1, data: { content: [{ type: 'text', text: 'System' }] } } },
        {
          type: 'event',
          event: {
            type: 'user/message', seq: 2, time: 10,
            data: { id: 'u1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Line ' }, { type: 'text', text: 'one' }] },
          },
        },
        {
          type: 'event',
          event: {
            type: 'user/message', seq: 3, time: 11,
            data: { id: 'u2', source: { kind: 'sectary', form: 'notice', summary: 'notice' }, content: [{ type: 'text', text: 'Hidden notice' }] },
          },
        },
        {
          type: 'event',
          event: {
            type: 'user/message', seq: 4, time: 12,
            data: { id: 'u3', source: { kind: 'user' }, content: [{ type: 'text', text: '   ' }] },
          },
        },
        {
          type: 'event',
          event: {
            type: 'assistant/message', seq: 5, time: 20,
            data: { turn: 1, step: 1, message: { id: 'a1', content: [{ type: 'text', text: 'Reply ' }, { type: 'text', text: 'two' }] } },
          },
        },
        {
          type: 'event',
          event: {
            type: 'assistant/message', seq: 6, time: 21,
            data: { turn: 1, step: 1, message: { id: 'a2', content: [{ type: 'reasoning', text: 'hidden' }] } },
          },
        },
        { type: 'event', event: { type: 'tool/call', seq: 7, time: 22, data: { callId: 'c1', name: 'tool' } } },
        { type: 'event', event: { type: 'tool/result', seq: 8, time: 23, data: {} } },
      ],
    }
  }
  const detail = await service.viewSession({ sessionId: ' sess-view ', limit: 10 })
  assert.equal(eventCalls.length, 1)
  assert.deepEqual(eventCalls[0].request, {
    address: { kind: 'session', sessionId: 'sess-view' },
    maxMessages: 10,
  })
  assert.ok(eventCalls[0].signal instanceof AbortSignal)
  assert.deepEqual(detail, {
    session: {
      id: 'sess-view',
      title: 'Review chat',
      workspaceId: 'ws-1',
      workspaceTitle: 'Workspace One',
      cwd: '/work/view',
      running: true,
      blank: false,
      updatedAt: new Date(3000).toISOString(),
    },
    messages: [
      { role: 'user', text: 'Line one', time: 10 },
      { role: 'assistant', text: 'Reply two', time: 20 },
    ],
    hasMore: true,
  })

  await service.viewSession({ sessionId: 'sess-view' })
  assert.equal(eventCalls.at(-1).request.maxMessages, 30)
  const beforeInvalid = eventCalls.length
  for (const input of [
    { sessionId: '   ' },
    { sessionId: 'sess-view', limit: 0 },
    { sessionId: 'sess-view', limit: 101 },
    { sessionId: 'sess-view', limit: 1.5 },
    { sessionId: 'sess-view', extra: true },
  ]) {
    await assert.rejects(service.viewSession(input), isSectaryError('invalid_request', 400))
  }
  assert.equal(eventCalls.length, beforeInvalid)

  await assert.rejects(service.viewSession({ sessionId: 'core-view' }), isSectaryError('not_found', 404))
  await assert.rejects(service.viewSession({ sessionId: 'missing' }), isSectaryError('not_found', 404))
  assert.equal(eventCalls.length, beforeInvalid)

  ctx.sessionController.events = async () => { throw Object.assign(new Error('missing'), { code: 'session/not-found' }) }
  await assert.rejects(service.viewSession({ sessionId: 'sess-view' }), isSectaryError('not_found', 404))
  ctx.sessionController.events = async () => { throw Object.assign(new Error('missing'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' }) }
  await assert.rejects(service.viewSession({ sessionId: 'sess-view' }), isSectaryError('not_found', 404))
  ctx.sessionController.events = async () => { throw new Error('storage offline') }
  await assert.rejects(service.viewSession({ sessionId: 'sess-view' }), isSectaryError('unavailable', 503))
})

test('new protocol schemas trim inputs and enforce model, workspace, and session constraints', () => {
  assert.deepEqual(parseRequest(dispatchTaskSchema, {
    title: 'Task',
    instruction: 'Work.',
    provider: ' mock ',
    model: ' mock-model ',
    reasoningEffort: ' high ',
    agentTeam: true,
    permissionMode: ' read-only ',
  }), {
    title: 'Task',
    instruction: 'Work.',
    provider: 'mock',
    model: 'mock-model',
    reasoningEffort: 'high',
    agentTeam: true,
    permissionMode: 'read-only',
  })
  assert.deepEqual(parseRequest(dispatchTaskSchema, { title: 'Task', instruction: 'Work.', reasoningEffort: 'low' }), {
    title: 'Task', instruction: 'Work.', reasoningEffort: 'low',
  })
  assert.deepEqual(parseRequest(dispatchTaskSchema, { title: 'Task', instruction: 'Work.', agentTeam: false }), {
    title: 'Task', instruction: 'Work.', agentTeam: false,
  })
  for (const input of [
    { title: 'Task', instruction: 'Work.', provider: 'mock' },
    { title: 'Task', instruction: 'Work.', model: 'mock-model' },
    { title: 'Task', instruction: 'Work.', provider: '   ', model: 'mock-model' },
    { title: 'Task', instruction: 'Work.', permissionMode: '   ' },
    { title: 'Task', instruction: 'Work.', workspaceId: 'ws-1', cwd: '/work' },
    { title: 'Task', instruction: 'Work.', extra: true },
  ]) {
    assert.throws(() => parseRequest(dispatchTaskSchema, input), error => error instanceof SectaryError && error.code === 'invalid_request')
  }
  assert.throws(() => parseRequest(dispatchTaskSchema, { title: 'Task', instruction: 'Work.', provider: 'mock' }), /provider and model must be provided together/u)

  assert.deepEqual(parseRequest(workspaceCreateSchema, { path: '  /work/demo  ', title: '  Demo  ' }), { path: '/work/demo', title: 'Demo' })
  assert.deepEqual(parseRequest(workspaceCreateSchema, { path: '/work/demo' }), { path: '/work/demo' })
  for (const input of [{ path: '' }, { path: '   ' }, { path: '/work/demo', title: '   ' }, { path: '/work/demo', extra: true }]) {
    assert.throws(() => parseRequest(workspaceCreateSchema, input), error => error instanceof SectaryError && error.code === 'invalid_request')
  }

  assert.deepEqual(parseRequest(sessionViewSchema, { sessionId: '  session-1  ' }), { sessionId: 'session-1' })
  assert.deepEqual(parseRequest(sessionViewSchema, { sessionId: 'session-1', limit: 1 }), { sessionId: 'session-1', limit: 1 })
  assert.deepEqual(parseRequest(sessionViewSchema, { sessionId: 'session-1', limit: 100 }), { sessionId: 'session-1', limit: 100 })
  for (const input of [
    { sessionId: '' },
    { sessionId: 'session-1', limit: 0 },
    { sessionId: 'session-1', limit: 101 },
    { sessionId: 'session-1', limit: 1.5 },
    { sessionId: 'session-1', extra: true },
  ]) {
    assert.throws(() => parseRequest(sessionViewSchema, input), error => error instanceof SectaryError && error.code === 'invalid_request')
  }
})
