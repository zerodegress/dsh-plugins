import { describe, expect, it } from 'vitest'
import { redactSecrets, sanitizeJson, sanitizeValue } from '../../lib/index.js'

const FAKE_BEARER = 'Bearer fake-bearer-token-12345'
const FAKE_BASIC = 'Basic ZmFrZTpwYXNz'
const FAKE_SK = 'sk-test-fake-000000000001'
const FAKE_GH = 'ghp_FakeToken123456789012'
const FAKE_AWS = 'AKIAFAKE000000000001'
const FAKE_SLACK = 'xoxb-fake-token-123456'
const FAKE_GOOGLE = 'AIzaFakeKey12345678901234567890'
const FAKE_JWT = 'eyJFakeHeader1.eyJFakePayload1.FakeSig1'
const FAKE_PEM = ['-----BEGIN FAKE PRIVATE KEY-----', 'MIIBFAKECONTENT', '-----END FAKE PRIVATE KEY-----'].join('\n')
const FAKE_URL = 'https://alice:fake-pass@example.test/api?api_key=fake-query-key&ok=1'
const FAKE_KV = 'token=fake-kv-value api_key=fake-key-value'

describe('secret redaction', () => {
  it('redacts common API keys, tokens, credentials, and private keys', () => {
    const sample = [
      FAKE_BEARER,
      FAKE_BASIC,
      FAKE_SK,
      FAKE_GH,
      FAKE_AWS,
      FAKE_SLACK,
      FAKE_GOOGLE,
      FAKE_JWT,
      FAKE_PEM,
      FAKE_URL,
      FAKE_KV,
    ].join('\n')

    const redacted = redactSecrets(sample)

    for (const raw of [
      'fake-bearer-token-12345',
      'ZmFrZTpwYXNz',
      FAKE_SK,
      FAKE_GH,
      FAKE_AWS,
      FAKE_SLACK,
      FAKE_GOOGLE,
      FAKE_JWT,
      'MIIBFAKECONTENT',
      'fake-pass',
      'fake-query-key',
      'fake-kv-value',
      'fake-key-value',
    ]) {
      expect(redacted).not.toContain(raw)
    }

    expect(redacted).toContain('Bearer [REDACTED]')
    expect(redacted).toContain('Basic [REDACTED]')
    expect(redacted).toContain('[REDACTED API KEY]')
    expect(redacted).toContain('[REDACTED TOKEN]')
    expect(redacted).toContain('[REDACTED AWS KEY]')
    expect(redacted).toContain('[REDACTED JWT]')
    expect(redacted).toContain('[REDACTED PRIVATE KEY]')
    expect(redacted).toContain('https://alice:[REDACTED]@example.test/api?api_key=[REDACTED]&ok=1')
  })

  it('is idempotent', () => {
    const input = `auth="${FAKE_BEARER}" key=${FAKE_SK} url=${FAKE_URL}`
    const once = redactSecrets(input)
    const twice = redactSecrets(once)
    expect(twice).toBe(once)
  })

  it('sanitizes nested values, sensitive keys, circular refs, dates, and long strings', () => {
    const date = new Date('2026-01-02T03:04:05.000Z')
    const longText = `HEAD-${'x'.repeat(200)}-TAIL`
    const payload: Record<string, unknown> = {
      apiKey: 'fake-json-api-key',
      password: 'fake-json-password',
      authorization: FAKE_BEARER,
      normal: 'visible-value',
      nested: [{ secret_token: 'fake-nested-token', note: `see ${FAKE_SK}` }],
      when: date,
      longText,
    }
    payload['self'] = payload

    const sanitized = sanitizeValue(payload, { maxStringChars: 60 }) as Record<string, unknown>

    expect(sanitized['apiKey']).toBe('[REDACTED]')
    expect(sanitized['password']).toBe('[REDACTED]')
    expect(sanitized['authorization']).toBe('[REDACTED]')
    expect(sanitized['normal']).toBe('visible-value')
    expect(sanitized['when']).toBe('2026-01-02T03:04:05.000Z')
    expect(sanitized['self']).toBe('[Circular]')

    const nested = (sanitized['nested'] as Array<Record<string, unknown>>)[0]
    expect(nested?.['secret_token']).toBe('[REDACTED]')
    expect(String(nested?.['note'])).not.toContain(FAKE_SK)
    expect(String(nested?.['note'])).toContain('[REDACTED API KEY]')

    const truncated = String(sanitized['longText'])
    expect(truncated.length).toBeLessThanOrEqual(60)
    expect(truncated.startsWith('HEAD-')).toBe(true)
    expect(truncated.endsWith('-TAIL')).toBe(true)
    expect(truncated).toContain('[truncated]')
  })

  it('renders sanitized JSON without leaking secrets', () => {
    const rendered = sanitizeJson({
      apiKey: 'fake-json-secret',
      header: `Authorization: ${FAKE_BEARER}`,
      normal: 'visible',
    }, 120)

    expect(rendered).not.toContain('fake-json-secret')
    expect(rendered).not.toContain('fake-bearer-token-12345')
    expect(rendered).toContain('[REDACTED]')
    expect(rendered).toContain('"normal": "visible"')
  })
})
