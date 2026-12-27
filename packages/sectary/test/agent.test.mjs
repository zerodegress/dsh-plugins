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
  lastReply: TASK.lastReply,
  pendingInteraction: TASK.pendingInteraction,
  error: TASK.error,
}

function createAgentContext() {
  const sections = []
  const tools = []
  const calls = []
  const api = {
    soulPrompt: () => 'Current SOUL guidance',
    listWorkspaces: async () => [
      { id: 'ws-1', title: 'Workspace one', path: '/workspaces/one' },
      { id: 'ws-2', title: 'Workspace two' },
    ],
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
  }
  const ctx = {
    sectary: api,
    get: key => (key === 'sectary' ? ctx.sectary : undefined),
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
  return { ctx, api, sections, tools, calls }
}

function toolNamed(tools, toolName) {
  const tool = tools.find(candidate => candidate.name === toolName)
  assert.ok(tool, `missing tool ${toolName}`)
  return tool
}

test('sectary agent exports its Cordis contract and registers the orchestrator role, SOUL section and scoped tools', () => {
  assert.equal(name, 'sectary-agent')
  assert.deepEqual([...inject].sort(), ['sectary', 'systemPrompt', 'tools'])
  const { ctx, sections, tools } = createAgentContext()
  assert.equal(apply(ctx), undefined)
  assert.equal(sections.length, 2)
  const [role, section] = sections
  assert.equal(role.name, 'sectary:role')
  assert.equal(role.order, 11)
  assert.equal(role.interpolate, false)
  assert.equal(typeof role.text, 'function')
  assert.match(role.text(), /orchestrator, not a worker/u)
  assert.match(role.text(), /no shell, filesystem, web, editor, or other execution tools/u)
  assert.match(role.text(), /dispatch ordinary DSH worker sessions/u)
  assert.match(role.text(), /Never invent progress or results/u)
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
    'sectary_task_cancel',
    'sectary_task_dispatch',
    'sectary_task_list',
    'sectary_task_message',
    'sectary_task_view',
    'sectary_workspaces',
  ])
  for (const tool of tools) {
    assert.equal(tool.host, 'independent', tool.name)
    assert.equal(typeof tool.execute, 'function')
    assert.equal(typeof tool.description, 'string')
    assert.ok(tool.output.schema)
  }
  assert.deepEqual(toolNamed(tools, 'sectary_task_dispatch').parameters.required, ['title', 'instruction'])
  assert.match(toolNamed(tools, 'sectary_task_dispatch').description, /ordinary DSH worker session/u)
  assert.match(toolNamed(tools, 'sectary_task_dispatch').description, /activity and result appear in this conversation/u)
  assert.deepEqual(toolNamed(tools, 'sectary_task_view').parameters.required, ['id'])
  assert.deepEqual(toolNamed(tools, 'sectary_task_message').parameters.required, ['id', 'text'])
  assert.equal(toolNamed(tools, 'sectary_task_list').isConcurrencySafe({}), true)
  assert.equal(toolNamed(tools, 'sectary_workspaces').isConcurrencySafe({}), true)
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
  const dispatched = await toolNamed(tools, 'sectary_task_dispatch').execute({
    title: '  Prepare report  ',
    instruction: 'Summarize results.',
    workspaceId: ' ws-1 ',
  })
  assert.deepEqual(dispatched, DETAIL)
  assert.equal(Object.hasOwn(dispatched, 'workerSessionId'), false)
  assert.deepEqual(calls.at(-1), ['dispatchTask', { title: 'Prepare report', instruction: 'Summarize results.', workspaceId: 'ws-1' }])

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
  assert.ok(calls.length >= 7)
})

test('sectary tools validate blank arguments before calling the host', async () => {
  const { ctx, tools, calls } = createAgentContext()
  apply(ctx)
  const dispatch = toolNamed(tools, 'sectary_task_dispatch')
  assert.deepEqual(await dispatch.execute({ title: '   ', instruction: 'Valid' }), { code: 'invalid_request', message: 'title must contain non-empty text.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: '  ' }), { code: 'invalid_request', message: 'instruction must contain non-empty text.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', workspaceId: '  ' }), { code: 'invalid_request', message: 'workspaceId must contain non-empty text when provided.' })
  assert.deepEqual(await dispatch.execute({ title: 'Valid', instruction: 'Valid', cwd: '  ' }), { code: 'invalid_request', message: 'cwd must contain non-empty text when provided.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_view').execute({ id: ' ' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: ' ', text: 'x' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_message').execute({ id: 'task-1', text: ' ' }), { code: 'invalid_request', message: 'text must contain non-empty text.' })
  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: ' ' }), { code: 'invalid_request', message: 'id must contain non-empty text.' })
  assert.deepEqual(calls, [])
  await assert.rejects(toolNamed(tools, 'sectary_task_view').execute({}), { name: 'ToolArgsError' })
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
  api.cancelTask = async () => { throw new SectaryError('unavailable', 'worker gone', 503) }
  assert.deepEqual(await toolNamed(tools, 'sectary_task_cancel').execute({ id: 'task-1' }), { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' })
  assert.ok(calls.length >= 0)
})
