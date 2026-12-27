import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parse } from 'yaml'

const source = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
const patch = parse(source, { customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: text => text }] })
const rows = patch[0].insert
const hostRow = rows.find(row => row.id === 'sectary')
const presetRow = rows.find(row => row.id === 'preset-sectary')
const SECTARY_TOOL_NAMES = [
  'ask_user_question',
  'schedule_create',
  'schedule_edit',
  'schedule_list',
  'schedule_view',
  'sectary_task_cancel',
  'sectary_task_dispatch',
  'sectary_task_list',
  'sectary_task_message',
  'sectary_task_view',
  'sectary_workspaces',
  'sectary_workspace_create',
  'sectary_models',
  'sectary_permission_modes',
  'sectary_sessions',
  'sectary_session_view',
].sort()

function flattenPlugins(plugins) {
  const output = []
  for (const plugin of plugins) {
    output.push(plugin)
    if (Array.isArray(plugin.config)) output.push(...flattenPlugins(plugin.config))
  }
  return output
}

test('bundle patch inserts the sectary host plugin with its required injections', () => {
  assert.equal(Array.isArray(patch), true)
  assert.equal(hostRow.name, '@zerodegress/dsh-sectary')
  assert.deepEqual(hostRow.inject, [
    'agents', 'sessions', 'storageDomain', 'webServer', 'connection', 'sessionController', 'schedule', 'workspaceRegistry',
    'llm', 'agentDefaultModel', 'agentPresets',
  ])
  assert.equal(hostRow.config, undefined)
  assert.equal(hostRow.disabled, undefined)
})

test('bundle patch declares the sectary agent preset with scoped built-in plugins', () => {
  assert.equal(presetRow.name, '@deepseek-ai/dsh-agent-preset')
  const { config } = presetRow
  assert.equal(config.id, 'sectary')
  assert.equal(config.name, 'Sectary')
  assert.equal(config.order, 7)
  assert.equal(typeof config.description, 'string')
  assert.match(config.description, /secretary|sectary/iu)
  const plugins = flattenPlugins(config.plugins)
  const ids = plugins.map(plugin => plugin.id)
  assert.equal(new Set(ids).size, ids.length)
  const byId = new Map(plugins.map(plugin => [plugin.id, plugin]))
  assert.equal(byId.get('sectary-agent').name, '@zerodegress/dsh-sectary/agent')
  assert.equal(byId.get('sectary-agent').inject, undefined)
  for (const id of ['progress-updates', 'time-context', 'tool-ask-user', 'tool-schedule', 'compaction']) {
    assert.ok(byId.has(id), `missing plugin row ${id}`)
  }
  assert.equal(byId.get('progress-updates').name, '@deepseek-ai/dsh-progress-updates')
  assert.equal(byId.get('time-context').name, '@deepseek-ai/dsh-time-context')
  assert.equal(byId.get('tool-ask-user').name, '@deepseek-ai/dsh-tool-ask-user')
  assert.equal(byId.get('tool-schedule').name, '@deepseek-ai/dsh-tool-schedule')
  const registry = byId.get('sectary-tool-registry')
  assert.ok(registry, 'missing native root tool registry row')
  assert.equal(registry.name, '@deepseek-ai/dsh-tool-registry-native')
  assert.deepEqual([...registry.config.allow].sort(), SECTARY_TOOL_NAMES)
  assert.equal(new Set(registry.config.allow).size, 16)
  assert.equal(byId.has('tool-todo'), false, 'Sectary must not receive work-planning tools unrelated to orchestration')
  const compaction = byId.get('compaction')
  assert.equal(compaction.name, 'cordis:group')
  assert.equal(compaction.group, true)
  assert.deepEqual(compaction.isolate, { compaction: true, toolResultPruner: true })
  assert.deepEqual(compaction.config.map(item => item.id), ['compaction-basic', 'command-compact', 'tool-result-pruner'])
  assert.equal(byId.get('tool-result-pruner').config.thresholdChars, 8192)
  for (const forbidden of [
    '@deepseek-ai/dsh-tool-bash',
    '@deepseek-ai/dsh-tool-fs',
    '@deepseek-ai/dsh-tool-fs-search',
    '@deepseek-ai/dsh-tool-subagent',
    '@deepseek-ai/dsh-tool-agent-team',
    '@deepseek-ai/dsh-tool-terminal',
    '@deepseek-ai/dsh-tool-web',
    '@deepseek-ai/dsh-tool-skill',
  ]) {
    assert.equal(plugins.some(plugin => plugin.name === forbidden), false, `unexpected plugin ${forbidden}`)
  }
})
