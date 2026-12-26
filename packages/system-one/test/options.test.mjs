import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as pluginMod from '../lib/index.js'

const { Config, resolveEndpoint, resolveOptions } = pluginMod

describe('resolveEndpoint', () => {
  it('appends /v1/systemone to origin and base paths', () => {
    assert.deepEqual(resolveEndpoint('https://api.example.com'), { endpoint: 'https://api.example.com/v1/systemone' })
    assert.deepEqual(resolveEndpoint('https://api.example.com/custom'), { endpoint: 'https://api.example.com/custom/v1/systemone' })
  })

  it('trims surrounding whitespace and trailing slashes', () => {
    assert.deepEqual(resolveEndpoint('  https://api.example.com/custom/  '), { endpoint: 'https://api.example.com/custom/v1/systemone' })
    assert.deepEqual(resolveEndpoint('https://api.example.com///'), { endpoint: 'https://api.example.com/v1/systemone' })
  })

  it('preserves an existing /v1/systemone suffix', () => {
    assert.deepEqual(resolveEndpoint('https://api.example.com/custom/v1/systemone'), { endpoint: 'https://api.example.com/custom/v1/systemone' })
    assert.deepEqual(resolveEndpoint('https://api.example.com/custom/v1/systemone/'), { endpoint: 'https://api.example.com/custom/v1/systemone' })
  })

  it('accepts loopback http endpoints', () => {
    assert.deepEqual(resolveEndpoint('http://127.0.0.1:8000'), { endpoint: 'http://127.0.0.1:8000/v1/systemone' })
  })

  it('rejects empty, malformed, non-http, and credential-bearing URLs', () => {
    for (const value of ['', '   ', 'not a url', 'file:///tmp/review', 'ftp://api.example.com', 'https://user:fixture-password@api.example.com', 'https://user@api.example.com']) {
      const result = resolveEndpoint(value)
      assert.ok(result.error, `expected error for ${JSON.stringify(value)}`)
      assert.equal(result.endpoint, undefined)
    }
  })
})

describe('resolveOptions', () => {
  it('uses the default endpoint and env fallbacks', () => {
    const resolved = resolveOptions(Config({}), {})
    assert.equal(resolved.endpoint, 'https://api.typesafe.ai/v1/systemone')
    assert.equal(resolved.configError, undefined)
    assert.equal(resolved.apiKey, undefined)
    assert.equal(resolved.upstreamModel, undefined)
  })

  it('reads base URL, API key, and model from the documented env names', () => {
    const resolved = resolveOptions(Config({}), {
      DSH_SYSTEM_ONE_BASE_URL: 'https://api.example.com/gateway/',
      DSH_SYSTEM_ONE_API_KEY: 'fixture-env-key',
      DSH_SYSTEM_ONE_MODEL: 'env-model',
    })
    assert.equal(resolved.endpoint, 'https://api.example.com/gateway/v1/systemone')
    assert.equal(resolved.apiKey, 'fixture-env-key')
    assert.equal(resolved.upstreamModel, 'env-model')
  })

  it('prefers explicit config over environment values', () => {
    const resolved = resolveOptions(Config({
      baseUrl: 'https://api.example.com/configured',
      apiKey: 'fixture-config-key',
      model: 'configured-model',
    }), {
      DSH_SYSTEM_ONE_BASE_URL: 'https://api.example.com/env',
      DSH_SYSTEM_ONE_API_KEY: 'fixture-env-key',
      DSH_SYSTEM_ONE_MODEL: 'env-model',
    })
    assert.equal(resolved.endpoint, 'https://api.example.com/configured/v1/systemone')
    assert.equal(resolved.apiKey, 'fixture-config-key')
    assert.equal(resolved.upstreamModel, 'configured-model')
  })

  it('reads the API key from a custom apiKeyEnv name', () => {
    const resolved = resolveOptions(Config({ apiKeyEnv: 'DSH_SYSTEM_ONE_TEST_CUSTOM_KEY' }), {
      DSH_SYSTEM_ONE_TEST_CUSTOM_KEY: 'fixture-custom-key',
      DSH_SYSTEM_ONE_API_KEY: 'fixture-default-key',
    })
    assert.equal(resolved.apiKey, 'fixture-custom-key')
  })

  it('keeps a missing key undefined', () => {
    const resolved = resolveOptions(Config({ apiKeyEnv: 'DSH_SYSTEM_ONE_TEST_UNSET_KEY' }), {})
    assert.equal(resolved.apiKey, undefined)
  })

  it('treats a blank base URL env value as unset', () => {
    const resolved = resolveOptions(Config({}), { DSH_SYSTEM_ONE_BASE_URL: '   ' })
    assert.equal(resolved.endpoint, 'https://api.typesafe.ai/v1/systemone')
  })

  it('reports endpoint errors without throwing', () => {
    for (const baseUrl of ['not a url', 'file:///tmp/review', 'https://user:fixture-password@api.example.com']) {
      const resolved = resolveOptions(Config({ baseUrl }), {})
      assert.equal(resolved.endpoint, undefined)
      assert.ok(resolved.configError, `expected configError for ${baseUrl}`)
    }
  })

  it('strips reserved headers case-insensitively and preserves custom ones', () => {
    const resolved = resolveOptions(Config({
      headers: {
        authorization: 'Bearer fixture-override',
        'Content-Type': 'text/plain',
        ACCEPT: 'text/plain',
        'user-agent': 'custom-agent',
        Host: 'evil.example',
        'content-length': '99',
        'typesafe-danger-zone-long-context': 'false',
        'X-Trace': 'trace-1',
        'x-custom': 'value-1',
      },
    }), {})
    assert.deepEqual(resolved.headers, { 'X-Trace': 'trace-1', 'x-custom': 'value-1' })
  })

  it('passes through tuning and feature flags', () => {
    const resolved = resolveOptions(Config({
      timeoutMs: 1234,
      maxResponseBytes: 4096,
      longContext: true,
      advertiseModel: true,
      allowThreshold: 0.75,
      denyThreshold: 0.25,
    }), {})
    assert.equal(resolved.timeoutMs, 1234)
    assert.equal(resolved.maxResponseBytes, 4096)
    assert.equal(resolved.longContext, true)
    assert.equal(resolved.advertiseModel, true)
    assert.equal(resolved.allowThreshold, 0.75)
    assert.equal(resolved.denyThreshold, 0.25)
  })
})
