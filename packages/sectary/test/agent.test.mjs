import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, inject, name } from '../lib/agent.js'
import { SectaryError } from '../lib/host/errors.js'

const TASK = {
  id: 'task-1',
  title: 'Prepare report',
  instruction: 'Summarize results.',
  workerSessionId: 'worker-session-1',
  status: 'running',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:01:00.000Z',
  workspaceId: 'ws-1',
  cwd: '/work/demo',
  agentPreset: 'standard',
  provider: 'mock',
  model: 'mock-model',
  reasoningEffort: 'low',
  agentTeam: true,
  permissionMode: 'workspace-write',
  lastReply: 'Working on it',
  pendingInteraction: true,
  error: 'none',
}
const DETAIL = {
  id: TASK.id,
  title: TASK.title,
  instruction: TASK.instruction,
  status: TASK.status,
  createdAt: TASK.createdAt,
  updatedAt: TASK.updatedAt,
  workspaceId: TASK.workspaceId,
  cwd: TASK.cwd,
  agentPreset: TASK.agentPreset,
  provider: TASK.provider,
  model: TASK.model,
  reasoningEffort: TASK.reasoningEffort,
  agentTeam: TASK.agentTeam,
  permissionMode: TASK.permissionMode,
  lastReply: TASK.lastReply,
  pendingInteraction: TASK.pendingInteraction,
  error: TASK.error,
}
const ALL_PROMPT_SECTIONS = [
  'harness:identity',
  'sectary:role',
  'sectary:soul',
  'behavior:progress-updates',
  'tool:schedule',
]
const WORKSPACE = { id: 'ws-3', title: 'New workspace', path: '/workspaces/new' }
const MODEL_LIST = {
  current: { provider: 'mock', model: 'mock-model', reasoningEffort: 'low' },
  default: { provider: 'mock', model: 'mock-model' },
  providers: [
    {
      id: 'mock',
      name: 'Mock provider',
      models: [
        {
          id: 'mock-model',
          name: 'Mock model',
          description: 'Deterministic model',
          reasoning: {
            efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High', description: 'Deep reasoning' }],
            defaultEffort: 'low',
          },
        },
        { id: 'broken', name: 'Broken model', reasoningUnavailable: true },
      ],
    },
    { id: 'offline', name: 'Offline provider', models: [], unavailable: true },
  ],
}
const PERMISSION_MODES = {
  default: 'workspace-write',
  modes: [
    { value: 'workspace-write', name: 'Workspace write', description: 'Write inside the workspace', default: true },
    { value: 'read-only', name: 'Read only' },
  ],
}
const SESSIONS = [
  { id: 'session-1', title: 'Existing work', workspaceId: 'ws-1', workspaceTitle: 'Workspace one', cwd: '/work/demo', running: false, blank: false, updatedAt: '2026-01-01T00:05:00.000Z' },
  { id: 'session-2', running: true, blank: true, updatedAt: '2026-01-01T00:06:00.000Z' },
]
const SESSION_DETAIL = {
  session: SESSIONS[0],
  messages: [
    { role: 'user', text: 'Please check.', time: 1000 },
    { role: 'assistant', text: 'Checked.', time: 2000 },
  ],
  hasMore: true,
}

function createAgentContext() {
  const sections = []
  const tools = []
  const calls = []
  const assembleListeners = []
  const api = {
    soulPrompt: () => 'Current SOUL guidance',
    listWorkspaces: async () => [
      { id: 'ws-1', title: 'Workspace one', path: '/workspaces/one' },
      { id: 'ws-2', title: 'Workspace two' },
    ],
    createWorkspace: async request => {
      calls.push(['createWorkspace', request])
      return { ...WORKSPACE, ...(request.title === undefined ? {} : { title: request.title }) }
    },
    dispatchTask: async request => {
      calls.push(['dispatchTask', request])
      return TASK
    },
    listTasks: async () => {
      calls.push(['listTasks'])
      return [
        TASK,
        { ...TASK, id: 'task-2', title: 'Second', status: 'completed', updatedAt: '2026-01-01T00:02:00.000Z', pendingInteraction: undefined },
      ]
    },
    getTask: async id => {
      calls.push(['getTask', id])
      return TASK
    },
    messageTask: async request => {
      calls.push(['messageTask', request])
      return { accepted: true }
    },
    cancelTask: async id => {
      calls.push(['cancelTask', id])
      return { cancelled: id === 'task-1' }
    },
    listModels: async () => {
      calls.push(['listModels'])
      return MODEL_LIST
    },
    listPermissionModes: async () => {
      calls.push(['listPermissionModes'])
      return PERMISSION_MODES
    },
    listSessions: async () => {
      calls.push(['listSessions'])
      return SESSIONS
    },
    viewSession: async request => {
      calls.push(['viewSession', request])
      return SESSION_DETAIL
    },
  }
  const ctx = {
    sectary: api,
    get: key => (key === 'sectary' ? ctx.sectary : undefined),
    on(event, listener, options) {
      if (event === 'system-prompt/assemble') assembleListeners.push({ listener, options })
      return () => {}
    },
    systemPrompt: {
      sections,
      getSectionOrder(section) {
        assert.equal(section, 'DEPLOYMENT_PERSONA_PREFIX')
        return 10
      },
      section(spec) {
        sections.push(spec)
        return () => {}
      },
    },
    tools: {
      register(tool) {
        tools.push(tool)
        return () => {}
      },
    },
  }
  return { ctx, api, sections, tools, calls, assembleListeners }
}

function toolNamed(tools, toolName) {
  const tool = tools.find(candidate => candidate.name === toolName)
  assert.ok(tool, `missing tool ${toolName}`)
  return tool
}

test('sectary agent exports its Cordis contract and registers the orchestrator role, SOUL section and scoped tools', () => {
  assert.equal(name, 'sectary-agent')
  assert.deepEqual([...inject].sort(), ['sectary', 'systemPrompt', 'tools'])
  const { ctx, sections, tools, assembleListeners } = createAgentContext()
  assert.equal(apply(ctx), undefined)
  assert.equal(sections.length, 2)
  assert.equal(assembleListeners.length, 1)
  assert.equal(assembleListeners[0].options.prepend, true)
  const [role, section] = sections
  assert.equal(role.name, 'sectary:role')
  assert.equal(role.order, 11)
  assert.equal(role.interpolate, false)
  assert.equal(typeof role.text, 'function')
  const rolePrompt = role.text()
  assert.match(rolePrompt, /orchestrator, not a worker/u)
  assert.match(rolePrompt, /no shell, filesystem, web, editor, or other execution tools/u)
  assert.match(rolePrompt, /dispatch ordinary DSH worker sessions/u)
  assert.match(rolePrompt, /Never invent progress or results/u)
  assert.match(rolePrompt, /sectary_sessions and sectary_session_view/u)
  assert.match(rolePrompt, /sectary_workspace_create/u)
  assert.match(rolePrompt, /sectary_models/u)
  assert.match(rolePrompt, /sectary_permission_modes/u)
  assert.match(rolePrompt, /pass those choices to sectary_task_dispatch/u)
  assert.match(rolePrompt, /do not rely on other host plugins or tools/u)
  assert.equal(section.name, 'sectary:soul')
  assert.equal(section.order, 12)
  assert.equal(section.interpolate, false)
  assert.equal(typeof section.text, 'function')
  assert.equal(section.text(), 'Current SOUL guidance')
  const saved = ctx.sectary
  ctx.sectary = undefined
  assert.equal(section.text(), '')
  ctx.sectary = saved

  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'sectary_models',
    'sectary_permission_modes',
    'sectary_session_view',
    'sectary_sessions',
    'sectary_task_cancel',
    'sectary_task_dispatch',
    'sectary_task_list',
    'sectary_task_message',
    'sectary_task_view',
    'sectary_workspace_create',
    'sectary_workspaces',
  ])
  for (const tool of tools) {
    assert.equal(tool.host, 'independent', tool.name)
    assert.equal(typeof tool.execute, 'function')
    assert.equal(typeof tool.description, 'string')
    assert.ok(tool.output.schema)
  }
  const dispatch = toolNamed(tools, 'sectary_task_dispatch')
  assert.deepEqual(dispatch.parameters.required, ['title', 'instruction'])
  assert.match(dispatch.description, /ordinary DSH worker session/u)
  assert.match(dispatch.description, /activity and result appear in this conversation/u)
  assert.match(dispatch.description, /provider and model together/u)
  assert.match(dispatch.description, /reasoningEffort/u)
  assert.match(dispatch.description, /agentTeam/u)
  assert.match(dispatch.description, /permissionMode/u)
  for (const parameter of ['provider', 'model', 'reasoningEffort', 'agentTeam', 'permissionMode']) {
    assert.ok(Object.hasOwn(dispatch.parameters.properties, parameter), parameter)
  }
  assert.equal(dispatch.parameters.properties.agentTeam.type, 'boolean')
  const workspaceCreate = toolNamed(tools, 'sectary_workspace_create')
  assert.deepEqual(workspaceCreate.parameters.required, ['path'])
  assert.match(workspaceCreate.description, /existing directory/u)
  const sessionView = toolNamed(tools, 'sectary_session_view')
  assert.deepEqual(sessionView.parameters.required, ['sessionId'])
  assert.equal(sessionView.parameters.properties.limit.type, 'integer')
  assert.deepEqual(toolNamed(tools, 'sectary_task_view').parameters.required, ['id'])
  assert.deepEqual(toolNamed(tools, 'sectary_task_message').parameters.required, ['id', 'text'])
  assert.equal(toolNamed(tools, 'sectary_task_list').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_workspaces').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_models').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_permission_modes').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_sessions').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_session_view').isConcurrencySafe({ sessionId: 'session-1' }), true)
  for (const toolName of ['sectary_models', 'sectary_permission_modes', 'sectary_sessions', 'sectary_session_view']) {
    const tool = toolNamed(tools, toolName)
    assert.equal(typeof tool.description, 'string')
    assert.equal(tool.description.length > 10, true, toolName)
  }
})

test('prompt assembly waterfall filters sections and contexts after next while retaining variables', async () => {
  const { ctx, assembleListeners } = createAgentContext()
  apply(ctx)
  const { listener, options } = assembleListeners[0]
  assert.equal(options.prepend, true)
  const variables = { current_time: '2026-01-01', user_name: 'Demo' }
  const assembly = {
    sections: [
      ...ALL_PROMPT_SECTIONS.map((sectionName, order) => ({ name: sectionName, order, text: `allowed-${sectionName}` })),
      { name: 'deployment:persona-prefix', order: 0, text: 'HOST_PREFIX_MARKER' },
      { name: 'deployment:persona-suffix', order: 10200, text: 'HOST_SUFFIX_MARKER' },
      { name: 'deepui:presentation', order: 700, text: 'DEEPUI_MARKER' },
      { name: 'tool:ask_user_question', order: 900, text: 'ASK_USER_MARKER' },
      { name: 'tool:host_polluter_probe', order: 650, text: 'POLLUTER_MARKER' },
      { name: 'sectary:late-foreign', order: 20000, text: 'LATE_MARKER' },
    ],
    contexts: [
      { name: 'polluter:standalone-context', text: 'POLLUTER_CONTEXT_MARKER' },
      { name: 'time-context', text: 'now' },
    ],
    variables,
  }
  let awaitedNext = false
  const result = await listener(assembly, {}, async () => {
    awaitedNext = true
    return assembly
  })
  assert.equal(awaitedNext, true)
  assert.deepEqual(result.sections.map(section => section.name), ALL_PROMPT_SECTIONS)
  assert.deepEqual(result.sections.map(section => section.text), ALL_PROMPT_SECTIONS.map(sectionName => `allowed-${sectionName}`))
  assert.deepEqual(result.contexts, [])
  assert.equal(result.variables, variables)
  const serialized = JSON.stringify(result)
  for (const marker of ['HOST_PREFIX_MARKER', 'HOST_SUFFIX_MARKER', 'DEEPUI_MARKER', 'ASK_USER_MARKER', 'POLLUTER_MARKER', 'POLLUTER_CONTEXT_MARKER', 'LATE_MARKER']) {
    assert.equal(serialized.includes(marker), false, marker)
  }
})

test('sectary tools delegate to the host tools API and project their outputs', async () => {
  const { ctx, tools, calls } = createAgentContext()
  apply(ctx)
  assert.deepEqual(await toolNamed(tools, 'sectary_workspaces').execute({}), {
    workspaces: [
      { id: 'ws-1', title: 'Workspace one', path: '/workspaces/one' },
      { id: 'ws-2', title: 'Workspace two' },
    ],
  })
  assert.deepEqual(await toolNamed(tools, 'sectary_workspace_create').execute({ path: ' /workspaces/new ', title: ' New workspace ' }), WORKSPACE)
  assert.deepEqual(calls.at(-1), ['createWorkspace', { path: '/workspaces/new', title: 'New workspace' }])
  assert.deepEqual(await toolNamed(tools, 'sectary_workspace_create').execute({ path: '/workspaces/new' }), WORKSPACE)
  assert.deepEqual(calls.at(-1), ['createWorkspace', { path: '/workspaces/new' }])

  const dispatched = await toolNamed(tools, 'sectary_task_dispatch').execute({
    title: '  Prepare report  ',
    instruction: 'Summarize results.',
    workspaceId: ' ws-1 ',
  })
  assert.deepEqual(dispatched, DETAIL)
  assert.equal(Object.hasOwn(dispatched, 'workerSessionId'), false)
  assert.deepEqual(calls.at(-1), ['dispatchTask', { title: 'Prepare report', instruction: 'Summarize results.', workspaceId: 'ws-1' }])

  const configured = await toolNamed(tools, 'sectary_task_dispatch').execute({
    title: 'Configured',
    instruction: 'Run with settings.',
    provider: ' mock ',
    model: ' mock-model ',
    reasoningEffort: ' high ',
    agentTeam: true,
    permissionMode: ' read-only ',
  })
  assert.deepEqual(configured, DETAIL)
  assert.deepEqual(calls.at(-1), ['dispatchTask', {
    title: 'Configured',
    instruction: 'Run with settings.',
    provider: 'mock',
    model: 'mock-model',
    reasoningEffort: 'high',
    agentTeam: true,
    permissionMode: 'read-only',
  }])
  await toolNamed(tools, 'sectary_task_dispatch').execute({ title: 'Effort only', instruction: 'Keep default model.', reasoningEffort: ' high ' })
  assert.deepEqual(calls.at(-1), ['dispatchTask', { title: 'Effort only', instruction: 'Keep default model.', reasoningEffort: 'high' }])
  await toolNamed(tools, 'sectary_task_dispatch').execute({ title: 'No team', instruction: 'Keep team off.', agentTeam: false })
  assert.deepEqual(calls.at(-1), ['dispatchTask', { title: 'No team', instruction: 'Keep team off.', agentTeam: false }])

  const listed = await toolNamed(tools, 'sectary_task_list').execute({})
  assert.deepEqual(listed, {
    tasks: [
      { id: 'task-1', title: 'Prepare report', status: 'running', updatedAt: TASK.updatedAt, pendingInteraction: true },
      { id: 'task-2', title: 'Second', status: 'completed', updatedAt: '2026-01-01T00:02:00.000Z' },
    ],
  })
  const viewed = await toolNamed(tools, 'sectary_task_view').execute({ id: '  task-1  ' })
  assert.deepEqual(viewed, DETAIL)
  assert.equal(Object.hasOwn(viewed, 'workerSessionId'), false)
  assert.deepEqual(calls.at(-1), ['getTask', 'task-1'])

  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: 'task-1', text: ' Continue ', mode: 'steer' }), { accepted: true })
  assert.deepEqual(calls.at(-1), ['messageTask', { id: 'task-1', text: ' Continue ', mode: 'steer' }])
  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: 'task-1', text: 'Again' }), { accepted: true })
  assert.deepEqual(calls.at(-1), ['messageTask', { id: 'task-1', text: 'Again' }])

  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: ' task-1 ' }), { cancelled: true })
  assert.deepEqual(calls.at(-1), ['cancelTask', 'task-1'])
  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: 'task-2' }), { cancelled: false })

  assert.deepEqual(await toolNamed(tools, 'sectary_models').execute({}), MODEL_LIST)
  assert.deepEqual(await toolNamed(tools, 'sectary_permission_modes').execute({}), PERMISSION_MODES)
  assert.deepEqual(await toolNamed(tools, 'sectary_sessions').execute({}), { sessions: SESSIONS })
  assert.deepEqual(await toolNamed(tools, 'sectary_session_view').execute({ sessionId: ' session-1 ', limit: 10 }), SESSION_DETAIL)
  assert.deepEqual(calls.at(-1), ['viewSession', { sessionId: 'session-1', limit: 10 }])
  assert.deepEqual(await toolNamed(tools, 'sectary_session_view').execute({ sessionId: 'session-1' }), SESSION_DETAIL)
  assert.deepEqual(calls.at(-1), ['viewSession', { sessionId: 'session-1' }])
})

test('sectary task detail omits absent optional settings and maps generic not found failures', async () => {
  const { ctx, api, tools } = createAgentContext()
  apply(ctx)
  api.getTask = async () => {
    const { provider: _provider, model: _model, reasoningEffort: _reasoningEffort, agentTeam: _agentTeam, permissionMode: _permissionMode, ...minimal } = TASK
    return minimal
  }
  const minimal = await toolNamed(tools, 'sectary_task_view').execute({ id: 'task-1' })
  for (const key of ['provider', 'model', 'reasoningEffort', 'agentTeam', 'permissionMode']) {
    assert.equal(Object.hasOwn(minimal, key), false, key)
  }
  api.viewSession = async () => { throw new SectaryError('not_found', 'session not found', 404) }
  assert.deepEqual(await toolNamed(tools, 'sectary_session_view').execute({ sessionId: 'missing' }), { code: 'not_found', message: 'session not found' })
  api.listModels = async () => { throw new SectaryError('unavailable', 'presets down', 503) }
  assert.deepEqual(await toolNamed(tools, 'sectary_models').execute({}), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
})

test('sectary tools validate arguments before calling the host', async () => {
  const { ctx, tools, calls } = createAgentContext()
  apply(ctx)
  const dispatch = toolNamed(tools, 'sectary_task_dispatch')
  assert.deepEqual(await dispatch.execute({ title: '   ', instruction: 'Valid' }), { code: 'invalid_request', message: 'title must contain non-empty text.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: '  ' }), { code: 'invalid_request', message: 'instruction must contain non-empty text.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', workspaceId: '  ' }), { code: 'invalid_request', message: 'workspaceId must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', cwd: '  ' }), { code: 'invalid_request', message: 'cwd must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', provider: 'mock' }), { code: 'invalid_request', message: 'provider and model must be provided together.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', model: 'mock-model' }), { code: 'invalid_request', message: 'provider and model must be provided together.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', provider: '  ', model: 'mock-model' }), { code: 'invalid_request', message: 'provider must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', provider: 'mock', model: '  ' }), { code: 'invalid_request', message: 'model must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', reasoningEffort: '  ' }), { code: 'invalid_request', message: 'reasoningEffort must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', permissionMode: '  ' }), { code: 'invalid_request', message: 'permissionMode must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', workspaceId: 'ws-1', cwd: '/work' }), { code: 'invalid_request', message: 'workspaceId and cwd cannot be combined.' })
  const workspaceCreate = toolNamed(tools, 'sectary_workspace_create')
  assert.deepEqual(await workspaceCreate.execute({ path: '  ' }), { code: 'invalid_request', message: 'path must contain non-empty text.' })
  assert.deepEqual(await workspaceCreate.execute({ path: '/workspace/demo', title: '   ' }), { code: 'invalid_request', message: 'title must contain non-empty text when provided.' })
  assert.deepEqual(await workspaceCreate.execute({ path: '/'.repeat(4_097) }), { code: 'invalid_request', message: 'path must be at most 4096 characters.' })
  assert.deepEqual(await workspaceCreate.execute({ path: '/workspace/demo', title: 'x'.repeat(121) }), { code: 'invalid_request', message: 'title must be at most 120 characters.' })
  const sessionView = toolNamed(tools, 'sectary_session_view')
  assert.deepEqual(await sessionView.execute({ sessionId: '   ' }), { code: 'invalid_request', message: 'sessionId must contain non-empty text.' })
  assert.deepEqual(await sessionView.execute({ sessionId: 'session-1', limit: 0 }), { code: 'invalid_request', message: 'limit must be an integer between 1 and 100.' })
  assert.deepEqual(await sessionView.execute({ sessionId: 'session-1', limit: 101 }), { code: 'invalid_request', message: 'limit must be an integer between 1 and 100.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_view').execute({ id: ' ' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: ' ', text: 'x' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: 'task-1', text: ' ' }), { code: 'invalid_request', message: 'text must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: ' ' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(calls, [])
  await assert.rejects(toolNamed(tools, 'sectary_task_view').execute({}), { name: 'ToolArgsError' })
  await assert.rejects(sessionView.execute({ sessionId: 'session-1', limit: 1.5 }), { name: 'ToolArgsError' })
})

test('sectary tools map host failures without leaking internal details', async () => {
  const { ctx, api, tools, calls } = createAgentContext()
  apply(ctx)
  const dispatch = toolNamed(tools, 'sectary_task_dispatch')
  const failure = async error => {
    api.dispatchTask = async () => { throw error }
    return dispatch.execute({ title: 'Task', instruction: 'Do it.' })
  }
  assert.deepEqual(await failure(new SectaryError('invalid_request', '  bad input  ', 400)), { code: 'invalid_request', message: 'bad input' })
  assert.deepEqual(await failure(new SectaryError('invalid_request', '   ', 400)), { code: 'invalid_request', message: 'The Sectary request is not valid.' })
  assert.deepEqual(await failure(new SectaryError('task_not_found', 'missing', 404)), { code: 'not_found', message: 'No Sectary task exists with that id.' })
  assert.deepEqual(await failure(new SectaryError('unavailable', 'core down', 503)), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
  assert.deepEqual(await failure(new SectaryError('soul_io', 'secret path', 500)), { code: 'internal_error', message: 'The Sectary operation could not be completed.' })
  assert.deepEqual(await failure(new Error('sensitive stack detail')), { code: 'internal_error', message: 'The Sectary operation could not be completed.' })
  assert.equal(JSON.stringify(await failure(new Error('sensitive stack detail'))).includes('sensitive'), false)

  api.getTask = async () => { throw new SectaryError('task_not_found', 'gone', 404) }
  assert.deepEqual(await toolNamed(tools, 'sectary_task_view').execute({ id: 'gone' }), { code: 'not_found', message: 'No Sectary task exists with that id.' })
  api.listWorkspaces = async () => { throw new Error('registry failed') }
  assert.deepEqual(await toolNamed(tools, 'sectary_workspaces').execute({}), { code: 'internal_error', message: 'The Sectary operation could not be completed.' })
  api.createWorkspace = async () => { throw new SectaryError('invalid_request', ' path does not exist ', 400) }
  assert.deepEqual(await toolNamed(tools, 'sectary_workspace_create').execute({ path: '/missing' }), { code: 'invalid_request', message: 'path does not exist' })
  api.listPermissionModes = async () => { throw new SectaryError('unavailable', 'presets down', 503) }
  assert.deepEqual(await toolNamed(tools, 'sectary_permission_modes').execute({}), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
  api.listSessions = async () => { throw new SectaryError('unavailable', 'sessions down', 503) }
  assert.deepEqual(await toolNamed(tools, 'sectary_sessions').execute({}), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
  api.viewSession = async () => { throw new SectaryError('invalid_request', 'bad view', 400) }
  assert.deepEqual(await toolNamed(tools, 'sectary_session_view').execute({ sessionId: 's' }), { code: 'invalid_request', message: 'bad view' })
  api.cancelTask = async () => { throw new SectaryError('unavailable', 'worker gone', 503) }
  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: 'task-1' }), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
  assert.ok(calls.length >= 0)
})
