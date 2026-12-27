import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { SECTARY_PRESET } from '../lib/shared.js'
import { createMemoryDomain, makeFakeAgent, makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

const PROVIDERS = [
  {
    id: 'alpha',
    name: 'Alpha AI',
    models: [
      {
        id: 'alpha-reasoner',
        name: 'Alpha Reasoner',
        description: 'Balanced reasoning model',
        reasoning: {
          efforts: [
            { id: 'low', name: 'Low', description: 'Quick answer' },
            { id: 'medium', name: 'Medium' },
            { id: 'high', name: 'High' },
          ],
          defaultEffort: 'medium',
        },
      },
      { id: 'alpha-plain', name: 'Alpha Plain' },
      { id: 'alpha-broken-reasoning', name: 'Alpha Broken', resolveError: new Error('upstream sensitive detail') },
    ],
  },
  {
    id: 'beta',
    name: 'Beta Labs',
    models: [{ id: 'beta-one', name: 'Beta One', reasoning: { efforts: [{ id: 'off', name: 'Off' }], defaultEffort: 'off' } }],
  },
  { id: 'gamma', name: 'Gamma Empty', models: [] },
  { id: 'delta', name: 'Delta Broken', models: [], listError: new Error('private upstream stack') },
]

async function startService(t, ctx) {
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

test('core creation installs live default model options and mounts the sectary preset', async t => {
  const home = await useFakeDshHome(t)
  const selection = { provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'low' }
  const { ctx, calls, agentsMap } = makeFakeContext({ coreSessionId: 'core-new', defaultSelection: selection })
  const service = await startService(t, ctx)
  assert.deepEqual(calls.agentsCreate, [{
    meta: { cwd: path.join(home, 'data', 'sectary'), agentPreset: SECTARY_PRESET, origin: 'side' },
    agentOptions: selection,
    setup: true,
  }])
  assert.deepEqual(calls.presetResolves, [SECTARY_PRESET])
  assert.equal(calls.presetMounts.length, 1)
  assert.equal(calls.presetMounts[0].id, SECTARY_PRESET)
  const agent = agentsMap.get('core-new')
  assert.equal(agent.agentCtx, calls.presetMounts[0].agentCtx, 'preset must mount into the created Agent scope')
  assert.ok(agent.agentCtx.listeners.get('agent/pre-step')?.size >= 1, 'installModelSelection must register its pre-step listener')
  assert.deepEqual(agent.model.current(), selection)
  const next = { provider: 'beta', model: 'beta-one', reasoningEffort: 'high' }
  await ctx.agentDefaultModel.saveSelection(next)
  assert.deepEqual(agent.model.current(), next, 'unselected core Agent follows live default changes')
  await service.stop()
})

test('core resume passes default model options and mounts the sectary preset', async t => {
  await useFakeDshHome(t)
  const selection = { provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'high' }
  const domain = createMemoryDomain({ global: { coreSessionId: 'core-old' } })
  const agent = makeFakeAgent({ id: 'core-old' })
  const { ctx, calls } = makeFakeContext({ domain, initialAgents: [agent], defaultSelection: selection })
  const service = await startService(t, ctx)
  assert.deepEqual(calls.agentsResume, [{ resumeSessionId: 'core-old', agentOptions: selection, setup: true }])
  assert.deepEqual(calls.presetResolves, [SECTARY_PRESET])
  assert.equal(calls.presetMounts.length, 1)
  assert.equal(calls.presetMounts[0].id, SECTARY_PRESET)
  assert.equal(agent.agentCtx, calls.presetMounts[0].agentCtx)
  assert.ok(agent.agentCtx.listeners.get('agent/pre-step')?.size >= 1)
  assert.deepEqual(agent.model.current(), selection)
  assert.equal((await service.status()).state, 'ready')
  await service.stop()
})

test('model catalog reports provider models, reasoning efforts, and isolated failures', async t => {
  await useFakeDshHome(t)
  const defaultSelection = { provider: 'beta', model: 'beta-one', reasoningEffort: 'off' }
  const { ctx } = makeFakeContext({ coreSessionId: 'core-catalog', providers: PROVIDERS, defaultSelection })
  const service = await startService(t, ctx)
  const catalog = await service.modelCatalog()
  assert.equal(catalog.state, 'ready')
  assert.deepEqual(catalog.current, defaultSelection)
  assert.deepEqual(catalog.default, defaultSelection)
  assert.deepEqual(catalog.providers.map(provider => provider.id), ['alpha', 'beta', 'gamma', 'delta'])
  const alpha = catalog.providers[0]
  assert.equal(alpha.name, 'Alpha AI')
  assert.equal(alpha.unavailable, undefined)
  assert.deepEqual(alpha.models.map(model => model.id), ['alpha-reasoner', 'alpha-plain', 'alpha-broken-reasoning'])
  assert.deepEqual(alpha.models[0], {
    id: 'alpha-reasoner',
    name: 'Alpha Reasoner',
    description: 'Balanced reasoning model',
    reasoning: {
      efforts: [
        { id: 'low', name: 'Low', description: 'Quick answer' },
        { id: 'medium', name: 'Medium' },
        { id: 'high', name: 'High' },
      ],
      defaultEffort: 'medium',
    },
  })
  assert.equal('reasoning' in alpha.models[1], false)
  assert.equal(alpha.models[1].reasoningUnavailable, undefined)
  assert.equal('reasoning' in alpha.models[2], false)
  assert.equal(alpha.models[2].reasoningUnavailable, true)
  const beta = catalog.providers[1]
  assert.deepEqual(beta.models[0].reasoning, { efforts: [{ id: 'off', name: 'Off' }], defaultEffort: 'off' })
  assert.deepEqual(catalog.providers[2], { id: 'gamma', name: 'Gamma Empty', models: [] })
  assert.deepEqual(catalog.providers[3], { id: 'delta', name: 'Delta Broken', models: [], unavailable: true })
  const serialized = JSON.stringify(catalog)
  assert.equal(serialized.includes('sensitive detail'), false)
  assert.equal(serialized.includes('private upstream'), false)
  assert.ok(!Object.hasOwn(catalog, 'auxiliarySlots'))
})

test('model selection validates provider, model, and effort while preserving the workspace default', async t => {
  await useFakeDshHome(t)
  const defaultSelection = { provider: 'alpha', model: 'alpha-reasoner' }
  const { ctx, calls, agentsMap } = makeFakeContext({ coreSessionId: 'core-select', providers: PROVIDERS, defaultSelection })
  const service = await startService(t, ctx)
  const agent = agentsMap.get('core-select')
  const initial = await service.modelCatalog()
  assert.deepEqual(initial.current, defaultSelection)
  const first = await service.modelSelect({ provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'high' })
  assert.equal(first.state, 'ready')
  assert.deepEqual(first.current, { provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'high' })
  assert.deepEqual(first.default, defaultSelection)
  assert.deepEqual(agent.selects, [{ provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'high' }])
  assert.deepEqual(calls.llmIsModelInCatalog.at(-1), { provider: 'alpha', model: 'alpha-reasoner' })
  assert.deepEqual(calls.llmResolveCallConfig.at(-1), { provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'high' })
  assert.deepEqual(calls.defaultModelSaves, [])
  assert.deepEqual(ctx.agentDefaultModel.currentSelection(), defaultSelection)
  const events = await service.eventsPoll({ cursor: 0 })
  assert.ok(events.events.some(event => event.type === 'invalidate' && event.sections.includes('model')), 'selection must invalidate the model section')
  const cleared = await service.modelSelect({ provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: null })
  assert.deepEqual(cleared.current, { provider: 'alpha', model: 'alpha-reasoner' })
  assert.deepEqual(agent.selects.at(-1), { provider: 'alpha', model: 'alpha-reasoner' })
  assert.deepEqual(cleared.default, defaultSelection)
  const plain = await service.modelSelect({ provider: 'alpha', model: 'alpha-plain' })
  assert.deepEqual(plain.current, { provider: 'alpha', model: 'alpha-plain' })
  assert.equal(calls.llmResolveCallConfig.at(-1).reasoningEffort, undefined)
  const beforeInvalid = agent.selects.length
  const beforeCalls = calls.llmResolveCallConfig.length
  await assert.rejects(service.modelSelect({ provider: 'alpha', model: 'alpha-reasoner', reasoningEffort: 'extreme' }), isSectaryError('invalid_request', 400))
  await assert.rejects(service.modelSelect({ provider: 'alpha', model: 'missing-model' }), isSectaryError('invalid_request', 400))
  await assert.rejects(service.modelSelect({ provider: 'delta', model: 'alpha-reasoner' }), isSectaryError('invalid_request', 400))
  await assert.rejects(service.modelSelect({ provider: '', model: 'alpha-reasoner' }), isSectaryError('invalid_request', 400))
  await assert.rejects(service.modelSelect({ provider: 'alpha', model: 'alpha-plain', reasoningEffort: '' }), isSectaryError('invalid_request', 400))
  assert.equal(agent.selects.length, beforeInvalid)
  assert.equal(calls.llmResolveCallConfig.length, beforeCalls + 1, 'only the supported effort reaches capability validation')
  assert.deepEqual(calls.defaultModelSaves, [])
  assert.deepEqual(await ctx.agentDefaultModel.currentSelection(), defaultSelection)
})

test('model catalog stays readable and selection fails cleanly when the core is unavailable', async t => {
  await useFakeDshHome(t)
  const { ctx, calls } = makeFakeContext({ createError: new Error('no core'), defaultSelection: { provider: 'mock', model: 'mock-model' } })
  const service = await startService(t, ctx)
  const status = await service.status()
  assert.equal(status.state, 'unavailable')
  const catalog = await service.modelCatalog()
  assert.equal(catalog.state, 'unavailable')
  assert.deepEqual(catalog.current, { provider: 'mock', model: 'mock-model' })
  assert.equal(catalog.providers.length, 1)
  await assert.rejects(service.modelSelect({ provider: 'mock', model: 'mock-model' }), isSectaryError('unavailable', 503, { resource: 'core' }))
  assert.deepEqual(calls.defaultModelSaves, [])
})
