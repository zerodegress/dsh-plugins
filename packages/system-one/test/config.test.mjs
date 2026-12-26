import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as pluginMod from '../lib/index.js'

describe('Config defaults', () => {
  it('fills every documented default', () => {
    const config = pluginMod.Config({})
    assert.equal(config.baseUrl, '')
    assert.equal(config.apiKey, '')
    assert.equal(config.apiKeyEnv, 'DSH_SYSTEM_ONE_API_KEY')
    assert.equal(config.model, '')
    assert.deepEqual(config.headers, {})
    assert.equal(config.timeoutMs, 60_000)
    assert.equal(config.maxResponseBytes, 1_048_576)
    assert.equal(config.longContext, false)
    assert.equal(config.advertiseModel, false)
    assert.equal(config.allowThreshold, 0.9)
    assert.equal(config.denyThreshold, 0.5)
  })

  it('keeps explicit overrides', () => {
    const config = pluginMod.Config({
      baseUrl: 'https://api.example.com',
      apiKey: 'fixture-api-key',
      apiKeyEnv: 'SYSTEM_ONE_TEST_KEY',
      model: 'review-model',
      headers: { 'X-Trace': 'trace-1' },
      timeoutMs: 1500,
      maxResponseBytes: 2048,
      longContext: true,
      advertiseModel: true,
      allowThreshold: 0.8,
      denyThreshold: 0.4,
    })
    assert.equal(config.baseUrl, 'https://api.example.com')
    assert.equal(config.apiKey, 'fixture-api-key')
    assert.equal(config.apiKeyEnv, 'SYSTEM_ONE_TEST_KEY')
    assert.equal(config.model, 'review-model')
    assert.deepEqual(config.headers, { 'X-Trace': 'trace-1' })
    assert.equal(config.timeoutMs, 1500)
    assert.equal(config.maxResponseBytes, 2048)
    assert.equal(config.longContext, true)
    assert.equal(config.advertiseModel, true)
    assert.equal(config.allowThreshold, 0.8)
    assert.equal(config.denyThreshold, 0.4)
  })

  it('rejects thresholds outside [0, 1]', () => {
    for (const key of ['allowThreshold', 'denyThreshold']) {
      for (const value of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        assert.throws(() => pluginMod.Config({ [key]: value }), `${key}=${String(value)}`)
      }
    }
  })

  it('rejects invalid timeout and response-size bounds', () => {
    for (const value of [0, -1, 1.5, Number.NaN, 2_147_483_648]) {
      assert.throws(() => pluginMod.Config({ timeoutMs: value }), `timeoutMs=${String(value)}`)
    }
    for (const value of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => pluginMod.Config({ maxResponseBytes: value }), `maxResponseBytes=${String(value)}`)
    }
  })

  it('rejects wrong field types', () => {
    assert.throws(() => pluginMod.Config({ longContext: 'true' }))
    assert.throws(() => pluginMod.Config({ advertiseModel: 1 }))
    assert.throws(() => pluginMod.Config({ headers: { 'X-Numeric': 1 } }))
    assert.throws(() => pluginMod.Config({ apiKeyEnv: 1 }))
  })
})
