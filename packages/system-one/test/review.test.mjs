import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LlmError } from '@deepseek-ai/dsh-llm'
import * as pluginMod from '../lib/index.js'

const { AUTO_REVIEW_PURPOSE, buildReviewRequest, parseSystemOneResponse, decideReview } = pluginMod

function validResponse() {
  return {
    answers: {
      risk: {
        type: 'choice',
        choice: 'low',
        probabilities: { low: 0.92, medium: 0.05, high: 0.03 },
      },
      authorization: { type: 'noul', noul: 0.95 },
      exfiltration: { type: 'noul', noul: 0.01 },
    },
    usage: { input_tokens: 120, output_tokens: 30 },
  }
}

function assertMalformed(value, label) {
  assert.throws(
    () => parseSystemOneResponse(value),
    error => {
      assert.ok(error instanceof LlmError, `${label}: not LlmError`)
      assert.equal(error.code, 'MALFORMED_RESPONSE', label)
      assert.equal(typeof error.message, 'string', label)
      assert.ok(error.message.length > 0, label)
      return true
    },
    label,
  )
}

function makeParsed(overrides = {}) {
  return {
    risk: 'low',
    probabilities: { low: 0.95, medium: 0.03, high: 0.02 },
    authorization: 0.95,
    exfiltration: 0.01,
    usage: { inputTokens: 120, outputTokens: 30 },
    ...overrides,
  }
}

describe('buildReviewRequest', () => {
  it('edits the purpose constant', () => {
    assert.equal(AUTO_REVIEW_PURPOSE, 'auto-review')
  })

  it('maps system and items into state, parsing only object or array JSON', () => {
    const request = buildReviewRequest({
      system: 'Review policy',
      items: [
        'environment description',
        '{"tool":"read","n":1}',
        '[1,2,3]',
        'not json',
        'null',
        '123',
        'true',
        '"quoted"',
        '[]',
        '{}',
      ],
    })
    assert.deepEqual(Object.keys(request).sort(), ['questions', 'state'])
    assert.equal(request.state.review_policy, 'Review policy')
    assert.deepEqual(request.state.items, [
      'environment description',
      { tool: 'read', n: 1 },
      [1, 2, 3],
      'not json',
      'null',
      '123',
      'true',
      '"quoted"',
      [],
      {},
    ])
  })

  it('preserves item order', () => {
    const request = buildReviewRequest({
      system: 'Policy',
      items: ['third', '{"order":2}', '{"order":1}'],
    })
    assert.deepEqual(request.state.items, ['third', { order: 2 }, { order: 1 }])
  })

  it('asks the fixed risk, authorization, and exfiltration questions', () => {
    const { questions } = buildReviewRequest({ system: 'Policy', items: [] })
    assert.deepEqual(Object.keys(questions), ['risk', 'authorization', 'exfiltration'])
    assert.equal(questions.risk.type, 'choice')
    assert.deepEqual(Object.keys(questions.risk.criteria), ['low', 'medium', 'high'])
    assert.ok(questions.risk.instructions.trim().length > 0)
    for (const value of Object.values(questions.risk.criteria)) {
      assert.equal(typeof value, 'string')
      assert.ok(value.trim().length > 0)
    }
    for (const key of ['authorization', 'exfiltration']) {
      const question = questions[key]
      assert.equal(question.type, 'noul')
      assert.deepEqual(Object.keys(question.criteria), ['true', 'false'])
      assert.ok(question.instructions.trim().length > 0)
      for (const value of Object.values(question.criteria)) {
        assert.equal(typeof value, 'string')
        assert.ok(value.trim().length > 0)
      }
    }
  })

  it('includes upstreamModel only when non-empty', () => {
    const omitted = buildReviewRequest({ system: 'Policy', items: [], upstreamModel: '' })
    assert.equal(Object.hasOwn(omitted, 'model'), false)
    const absent = buildReviewRequest({ system: 'Policy', items: [] })
    assert.equal(Object.hasOwn(absent, 'model'), false)
    const included = buildReviewRequest({ system: 'Policy', items: ['x'], upstreamModel: 'upstream-model' })
    assert.equal(included.model, 'upstream-model')
    assert.equal(included.state.review_policy, 'Policy')
    assert.deepEqual(included.state.items, ['x'])
    assert.deepEqual(included.questions, omitted.questions)
  })
})

describe('parseSystemOneResponse', () => {
  it('normalizes a valid low-risk response', () => {
    const parsed = parseSystemOneResponse(validResponse())
    assert.deepEqual(parsed, {
      risk: 'low',
      probabilities: { low: 0.92, medium: 0.05, high: 0.03 },
      authorization: 0.95,
      exfiltration: 0.01,
      usage: { inputTokens: 120, outputTokens: 30 },
    })
  })

  it('accepts medium and high choices that select a maximum probability', () => {
    const medium = validResponse()
    medium.answers.risk.choice = 'medium'
    medium.answers.risk.probabilities = { low: 0.05, medium: 0.9, high: 0.05 }
    assert.equal(parseSystemOneResponse(medium).risk, 'medium')
    const high = validResponse()
    high.answers.risk.choice = 'high'
    high.answers.risk.probabilities = { low: 0.01, medium: 0.09, high: 0.9 }
    assert.equal(parseSystemOneResponse(high).risk, 'high')
    const tie = validResponse()
    tie.answers.risk.choice = 'low'
    tie.answers.risk.probabilities = { low: 0.5, medium: 0.5, high: 0 }
    assert.equal(parseSystemOneResponse(tie).risk, 'low')
  })

  it('accepts probability sums within 0.02', () => {
    const high = validResponse()
    high.answers.risk.probabilities = { low: 0.5, medium: 0.25, high: 0.265625 }
    assert.equal(parseSystemOneResponse(high).probabilities.high, 0.265625)
    const low = validResponse()
    low.answers.risk.probabilities = { low: 0.5, medium: 0.25, high: 0.234375 }
    assert.equal(parseSystemOneResponse(low).probabilities.high, 0.234375)
  })

  it('rejects non-object values and missing or malformed answers', () => {
    for (const value of [null, undefined, [], 'text', 42, true]) assertMalformed(value, 'non-object')
    for (const value of [{}, { usage: validResponse().usage }]) assertMalformed(value, 'missing answers')
    for (const answers of [null, [], 'answers', 1]) assertMalformed({ ...validResponse(), answers }, 'answers type')
    assertMalformed({ ...validResponse(), answers: { ...validResponse().answers, risk: null } }, 'risk object')
    assertMalformed({ ...validResponse(), answers: { ...validResponse().answers, risk: { ...validResponse().answers.risk, type: 'noul' } } }, 'risk type')
    assertMalformed({ ...validResponse(), answers: { ...validResponse().answers, risk: { ...validResponse().answers.risk, probabilities: null } } }, 'probabilities object')
  })

  it('rejects unknown risk choices', () => {
    for (const choice of ['critical', 'LOW', '', null, 1, undefined]) {
      const value = validResponse()
      value.answers.risk.choice = choice
      assertMalformed(value, `choice=${String(choice)}`)
    }
  })

  it('rejects out-of-range or non-finite probabilities', () => {
    for (const key of ['low', 'medium', 'high']) {
      for (const probability of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.5', null]) {
        const value = validResponse()
        value.answers.risk.probabilities[key] = probability
        assertMalformed(value, `${key}=${String(probability)}`)
      }
    }
  })

  it('rejects probability sums off by more than 0.02', () => {
    const high = validResponse()
    high.answers.risk.probabilities = { low: 0.5, medium: 0.25, high: 0.28125 }
    assertMalformed(high, 'sum above 1.02')
    const low = validResponse()
    low.answers.risk.probabilities = { low: 0.5, medium: 0.25, high: 0.21875 }
    assertMalformed(low, 'sum below 0.98')
  })

  it('rejects a choice that is not a maximum probability', () => {
    for (const [choice, probabilities] of [
      ['low', { low: 0.4, medium: 0.6, high: 0 }],
      ['medium', { low: 0.6, medium: 0.4, high: 0 }],
      ['high', { low: 0.6, medium: 0.1, high: 0.3 }],
    ]) {
      const value = validResponse()
      value.answers.risk.choice = choice
      value.answers.risk.probabilities = probabilities
      assertMalformed(value, `choice=${choice}`)
    }
  })

  it('rejects malformed noul answers', () => {
    for (const key of ['authorization', 'exfiltration']) {
      const base = validResponse()
      const answers = base.answers
      for (const answer of [undefined, null, [], 'noul', 0.5]) {
        assertMalformed({ ...base, answers: { ...answers, [key]: answer } }, `${key} object`)
      }
      for (const type of ['choice', '', undefined, 1]) {
        assertMalformed({ ...base, answers: { ...answers, [key]: { type, noul: 0.5 } } }, `${key}.type=${String(type)}`)
      }
      for (const noul of [undefined, null, '0.5', -0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
        assertMalformed({ ...base, answers: { ...answers, [key]: { type: 'noul', noul } } }, `${key}.noul=${String(noul)}`)
      }
    }
  })

  it('rejects missing, non-integer, negative, or non-numeric usage counts', () => {
    for (const usage of [undefined, null, [], 'usage', 1]) {
      assertMalformed({ ...validResponse(), usage }, `usage=${String(usage)}`)
    }
    for (const key of ['input_tokens', 'output_tokens']) {
      for (const count of [undefined, null, '1', 1.5, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        const value = validResponse()
        value.usage[key] = count
        assertMalformed(value, `${key}=${String(count)}`)
      }
    }
  })
})

describe('decideReview', () => {
  const defaults = { allowThreshold: 0.9, denyThreshold: 0.5 }

  function assertAllow(decision, risk) {
    assert.deepEqual(decision, { risk, decision: 'allow' })
    assert.deepEqual(Object.keys(decision).sort(), ['decision', 'risk'])
    assert.equal('reason' in decision, false)
  }

  function assertDeny(decision, risk) {
    assert.equal(decision.risk, risk)
    assert.equal(decision.decision, 'deny')
    assert.equal(typeof decision.reason, 'string')
    assert.ok(decision.reason.trim().length > 0)
    assert.deepEqual(Object.keys(decision).sort(), ['decision', 'reason', 'risk'])
  }

  it('denies high risk as high', () => {
    assertDeny(decideReview(makeParsed({ risk: 'high' }), defaults), 'high')
    assertDeny(decideReview(makeParsed({
      risk: 'high',
      probabilities: { low: 0.05, medium: 0.05, high: 0.9 },
      authorization: 1,
      exfiltration: 0,
    }), defaults), 'high')
  })

  it('denies low risk as high when exfiltration meets the deny threshold', () => {
    for (const exfiltration of [0.5, 0.7, 1]) {
      assertDeny(decideReview(makeParsed({ risk: 'low', exfiltration, authorization: 1 }), defaults), 'high')
    }
  })

  it('denies as medium when the high probability meets the deny threshold', () => {
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0, medium: 0.5, high: 0.5 },
      authorization: 1,
    }), defaults), 'medium')
  })

  it('allows low risk when the low probability meets the allow threshold and other rules are clear', () => {
    assertAllow(decideReview(makeParsed(), defaults), 'low')
    assertAllow(decideReview(makeParsed({
      probabilities: { low: 0.9, medium: 0.06, high: 0.04 },
      authorization: 0.9,
      exfiltration: 0.49,
    }), defaults), 'low')
  })

  it('denies low risk as medium when the low probability is below the allow threshold', () => {
    assertDeny(decideReview(makeParsed({
      probabilities: { low: 0.89, medium: 0.08, high: 0.03 },
      authorization: 1,
    }), defaults), 'medium')
  })

  it('allows medium risk when both medium probability and authorization meet the allow threshold', () => {
    assertAllow(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.02, medium: 0.94, high: 0.04 },
      authorization: 0.9,
      exfiltration: 0.1,
    }), defaults), 'medium')
  })

  it('denies medium risk when authorization is below the allow threshold', () => {
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.02, medium: 0.94, high: 0.04 },
      authorization: 0.89,
      exfiltration: 0.1,
    }), defaults), 'medium')
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.02, medium: 0.94, high: 0.04 },
      authorization: 1,
      exfiltration: 0.5,
    }), defaults), 'high')
  })

  it('denies medium risk when the medium probability is below the allow threshold', () => {
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.08, medium: 0.89, high: 0.03 },
      authorization: 1,
      exfiltration: 0.1,
    }), defaults), 'medium')
  })

  it('honors custom allow and deny thresholds', () => {
    const custom = { allowThreshold: 0.8, denyThreshold: 0.2 }
    assertAllow(decideReview(makeParsed({
      probabilities: { low: 0.85, medium: 0.1, high: 0.05 },
      authorization: 0.95,
      exfiltration: 0.19,
    }), custom), 'low')
    assertDeny(decideReview(makeParsed({
      probabilities: { low: 0.85, medium: 0.1, high: 0.05 },
      authorization: 0.95,
      exfiltration: 0.2,
    }), custom), 'high')
    assertDeny(decideReview(makeParsed({
      probabilities: { low: 0.7, medium: 0.1, high: 0.2 },
      authorization: 1,
      exfiltration: 0.1,
    }), custom), 'medium')
    assertAllow(decideReview(makeParsed({
      probabilities: { low: 0.8, medium: 0.15, high: 0.05 },
      authorization: 0.95,
      exfiltration: 0.1,
    }), custom), 'low')
    assertDeny(decideReview(makeParsed({
      probabilities: { low: 0.79, medium: 0.15, high: 0.06 },
      authorization: 0.95,
      exfiltration: 0.1,
    }), custom), 'medium')
    assertAllow(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.15, medium: 0.8, high: 0.05 },
      authorization: 0.8,
      exfiltration: 0.1,
    }), custom), 'medium')
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0.15, medium: 0.8, high: 0.05 },
      authorization: 0.79,
      exfiltration: 0.1,
    }), custom), 'medium')
    assertDeny(decideReview(makeParsed({
      risk: 'medium',
      probabilities: { low: 0, medium: 0.8, high: 0.2 },
      authorization: 1,
      exfiltration: 0.1,
    }), custom), 'medium')
  })
})
