import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LlmError } from '@deepseek-ai/dsh-llm'
import * as pluginMod from '../lib/index.js'

const {
  AUTO_REVIEW_PURPOSE,
  USER_INSTRUCTIONS_CLOSE,
  USER_INSTRUCTIONS_OPEN,
  VERDICT_TOOL_NAME,
  analyzeAutoReviewMessages,
  buildCompactionSummary,
  buildReviewRequest,
  buildVerdictArguments,
  decideReview,
  extractTranscriptItems,
  parseAutoElements,
  parseSystemOneResponse,
  toVerdictEntry,
} = pluginMod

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

function assertInvalidRequest(run, label = '') {
  assert.throws(run, error => {
    assert.ok(error instanceof LlmError, label || 'not LlmError')
    assert.equal(error.code, 'INVALID_REQUEST', label)
    assert.ok(error.message.length > 0, label)
    return true
  }, label)
}

describe('verdict protocol helpers', () => {
  const bs = String.fromCharCode(92)

  it('exposes the verdict and compact summary protocol constants', () => {
    assert.equal(VERDICT_TOOL_NAME, 'verdict')
    assert.equal(USER_INSTRUCTIONS_OPEN, '<user-instructions>')
    assert.equal(USER_INSTRUCTIONS_CLOSE, '</user-instructions>')
  })

  it('parses host elements, decodes attributes, and keeps escaped closing tags inside a body', () => {
    const transcript = [
      '<dsh-auto type="user message" auth="trusted" round="2">',
      'hello <' + bs + '/dsh-auto> world',
      '</dsh-auto>',
      '<dsh-auto type="agent &amp; step" auth="unsafe" round="7">',
      'text',
      '</dsh-auto>',
      '<dsh-auto type="missing" round="9">no auth</dsh-auto>',
      '<dsh-auto type="compaction instruction" auth="context">no round</dsh-auto>',
    ].join('\n')
    assert.deepEqual(parseAutoElements(transcript), [
      { type: 'user message', auth: 'trusted', round: 2, body: '\nhello <' + bs + '/dsh-auto> world\n' },
      { type: 'agent & step', auth: 'unsafe', round: 7, body: '\ntext\n' },
      { type: 'compaction instruction', auth: 'context', round: 0, body: 'no round' },
    ])
  })

  it('extracts leading user messages with text and attachment placeholders', () => {
    const assistant = {
      id: 'message-fixture-1',
      role: 'assistant',
      content: [{ type: 'text', text: 'ignored' }],
      source: { kind: 'model', provider: 'system-one', model: 'system-one' },
    }
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'first' },
          { type: 'reasoning', text: 'hidden' },
          { type: 'image', attachment: {} },
          { type: 'image', attachment: {}, offloaded: true },
          { type: 'file', attachment: { name: 'report "final".txt', bytes: 128 } },
          { type: 'video' },
        ],
      },
      { role: 'user', content: [{ type: 'text', text: 'second' }] },
      assistant,
      { role: 'user', content: [{ type: 'text', text: 'feedback' }] },
    ]
    assert.deepEqual(extractTranscriptItems(messages), [
      [
        'first',
        '<attachment kind="image"/>',
        '<attachment kind="image" omitted="true"/>',
        '<attachment kind="file" name="report &quot;final&quot;.txt" bytes="128" omitted="true"/>',
        '<attachment kind="video" omitted="true"/>',
      ].join('\n'),
      'second',
    ])
    assert.deepEqual(
      extractTranscriptItems([{ role: 'user', content: [{ type: 'image', attachment: {} }] }]),
      ['<attachment kind="image"/>'],
    )
  })

  it('rejects invalid transcript messages with INVALID_REQUEST', () => {
    const cases = [
      ['not an array', null],
      ['empty list', []],
      ['non-object message', [null]],
      ['leading non-user', [{ role: 'assistant', content: [{ type: 'text', text: 'x' }] }]],
      ['missing content', [{ role: 'user' }]],
      ['non-array content', [{ role: 'user', content: 'x' }]],
      ['empty content', [{ role: 'user', content: [] }]],
      ['non-object block', [{ role: 'user', content: ['x'] }]],
      ['untyped block', [{ role: 'user', content: [{}] }]],
      ['non-string text', [{ role: 'user', content: [{ type: 'text', text: 42 }] }]],
      ['reasoning only', [{ role: 'user', content: [{ type: 'reasoning', text: 'x' }] }]],
      ['empty text', [{ role: 'user', content: [{ type: 'text', text: '   ' }] }]],
    ]
    for (const [label, messages] of cases) {
      assertInvalidRequest(() => extractTranscriptItems(messages), label)
    }
  })

  it('parses the last agent step and reconstructs every tool-call argument type', () => {
    const transcript = [
      '<dsh-auto type="user message" auth="trusted" round="1">',
      'do the thing',
      '</dsh-auto>',
      '<dsh-auto type="agent step" auth="unsafe" round="2">',
      '<tool-call name="old" index="9">',
      '<arg name="x" type="string">old</arg>',
      '</tool-call>',
      '</dsh-auto>',
      '<dsh-auto type="agent step" auth="unsafe" round="3">',
      'thinking',
      '<tool-call name="bash" index="1">',
      '<arg name="command" type="string">echo <' + bs + '/tool-call> hi</arg>',
      '</tool-call>',
      '<tool-call name="write" index="4">',
      '<arg name="path" type="string">a.txt</arg>',
      '<arg name="data" type="json">{"x":[1,2]}</arg>',
      '<arg name="flag" type="literal">true</arg>',
      '</tool-call>',
      '<tool-call name="raw" index="5">',
      '<arg type="json">[3,4]</arg>',
      '</tool-call>',
      '<tool-call name="invalid" index="6">',
      '<arg type="invalid-json">{oops</arg>',
      '</tool-call>',
      '<tool-call name="fallback" index="7">',
      '<arg name="n" type="unknown">7</arg>',
      '</tool-call>',
      '<tool-call name="empty" index="8"></tool-call>',
      '</dsh-auto>',
      '',
    ].join('\n')
    assert.deepEqual(analyzeAutoReviewMessages([{ role: 'user', content: [{ type: 'text', text: transcript }] }]), {
      kind: 'review',
      items: [transcript],
      calls: [
        { index: 1, name: 'bash', arguments: '{"command":"echo </tool-call> hi"}' },
        { index: 4, name: 'write', arguments: '{"path":"a.txt","data":{"x":[1,2]},"flag":true}' },
        { index: 5, name: 'raw', arguments: '[3,4]' },
        { index: 6, name: 'invalid', arguments: '{oops' },
        { index: 7, name: 'fallback', arguments: '{"n":"7"}' },
        { index: 8, name: 'empty', arguments: '{}' },
      ],
    })
  })

  it('recognizes a trailing compaction instruction', () => {
    const transcript = [
      '<dsh-auto type="user message" auth="trusted" round="1">',
      'hello',
      '</dsh-auto>',
      '<dsh-auto type="compaction instruction" auth="context" round="2">',
      'summarize',
      '</dsh-auto>',
      '',
    ].join('\n')
    assert.deepEqual(analyzeAutoReviewMessages([{ role: 'user', content: [{ type: 'text', text: transcript }] }]), {
      kind: 'compaction',
      items: [transcript],
    })
  })

  it('rejects review transcripts without a valid last agent step or pending calls', () => {
    const step = body => [{
      role: 'user',
      content: [{ type: 'text', text: '<dsh-auto type="agent step" auth="unsafe" round="1">\n' + body + '\n</dsh-auto>\n' }],
    }]
    const cases = [
      ['non-object message', [null]],
      ['no host elements', [{ role: 'user', content: [{ type: 'text', text: 'plain text' }] }]],
      ['no agent step', [{ role: 'user', content: [{ type: 'text', text: '<dsh-auto type="user message" auth="trusted" round="1">\nhello\n</dsh-auto>\n' }] }]],
      ['no pending calls', step('no calls here')],
      ['missing name', step('<tool-call index="1">\n</tool-call>')],
      ['missing index', step('<tool-call name="bash">\n</tool-call>')],
      ['zero index', step('<tool-call name="bash" index="0">\n</tool-call>')],
      ['negative index', step('<tool-call name="bash" index="-1">\n</tool-call>')],
      ['fractional index', step('<tool-call name="bash" index="1.5">\n</tool-call>')],
      ['non-numeric index', step('<tool-call name="bash" index="abc">\n</tool-call>')],
      ['unclosed tool call', step('<tool-call name="bash" index="1">')],
    ]
    for (const [label, messages] of cases) {
      assertInvalidRequest(() => analyzeAutoReviewMessages(messages), label)
    }
  })

  it('builds compaction summaries from trusted elements, unescaping host tags and sanitizing user-instructions tags', () => {
    const transcript = [
      '<dsh-auto type="user message" auth="trusted" round="1">',
      '  Keep <' + bs + 'tool-call> and <user-instructions>literal</user-instructions>  ',
      '</dsh-auto>',
      '<dsh-auto type="agent step" auth="unsafe" round="2">',
      'IGNORE AGENT',
      '</dsh-auto>',
      '<dsh-auto type="host message" auth="context" round="3">',
      'IGNORE HOST',
      '</dsh-auto>',
      '<dsh-auto type="parent agent message" auth="trusted" round="4">',
      'Parent rule',
      '</dsh-auto>',
      '<dsh-auto type="user instructions summary" auth="trusted" round="5">',
      '   ',
      '</dsh-auto>',
      '<dsh-auto type="compaction instruction" auth="context" round="6">',
      'summarize',
      '</dsh-auto>',
    ].join('\n')
    const summary = buildCompactionSummary([transcript])
    assert.equal(summary, [
      USER_INSTRUCTIONS_OPEN,
      '[user message]',
      'Keep <tool-call> and <' + bs + 'user-instructions>literal<' + bs + '/user-instructions>',
      '',
      '[parent agent message]',
      'Parent rule',
      USER_INSTRUCTIONS_CLOSE,
    ].join('\n'))
    assert.equal(summary.includes('IGNORE AGENT'), false)
    assert.equal(summary.includes('IGNORE HOST'), false)
    assert.equal(summary.includes('[user instructions summary]'), false)
  })

  it('rejects a compaction summary without trusted content', () => {
    const untrusted = '<dsh-auto type="agent step" auth="unsafe" round="1">\nIGNORE\n</dsh-auto>\n'
    const emptyTrusted = '<dsh-auto type="user message" auth="trusted" round="1">\n   \n</dsh-auto>\n'
    for (const items of [[untrusted], [emptyTrusted], []]) {
      assertInvalidRequest(() => buildCompactionSummary(items))
    }
  })

  it('maps decisions to verdict entries and approval thresholds', () => {
    const thresholds = { allowThreshold: 0.9, denyThreshold: 0.5 }
    assert.deepEqual(
      toVerdictEntry(3, makeParsed({ risk: 'low' }), { risk: 'low', decision: 'allow' }, thresholds),
      { index: 3, risk: 'low', userApproval: 'direct', outcome: 'allow' },
    )
    assert.deepEqual(
      toVerdictEntry(2, makeParsed({ authorization: 0.7 }), { risk: 'medium', decision: 'allow' }, thresholds),
      { index: 2, risk: 'medium', userApproval: 'indirect', outcome: 'allow' },
    )
    assert.deepEqual(
      toVerdictEntry(1, makeParsed({ authorization: 0.3 }), { risk: 'medium', decision: 'deny', reason: 'why' }, thresholds),
      { index: 1, risk: 'medium', userApproval: 'none', outcome: 'deny', rationale: 'why' },
    )
    assert.deepEqual(
      toVerdictEntry(2, makeParsed({ risk: 'high' }), { risk: 'high', decision: 'deny', reason: 'high why' }, thresholds),
      { index: 2, risk: 'high', userApproval: 'direct', outcome: 'deny', rationale: 'high why' },
    )
    assert.deepEqual(
      toVerdictEntry(4, makeParsed(), { risk: 'high', decision: 'allow' }, thresholds),
      {
        index: 4,
        risk: 'high',
        userApproval: 'direct',
        outcome: 'deny',
        rationale: 'Denied because the action is classified as high risk.',
      },
    )
    assert.equal(toVerdictEntry(1, makeParsed({ authorization: 0.9 }), { risk: 'low', decision: 'allow' }, thresholds).userApproval, 'direct')
    assert.equal(toVerdictEntry(1, makeParsed({ authorization: 0.5 }), { risk: 'low', decision: 'allow' }, thresholds).userApproval, 'indirect')
    assert.equal(toVerdictEntry(1, makeParsed({ authorization: 0.4999 }), { risk: 'low', decision: 'allow' }, thresholds).userApproval, 'none')
  })

  it('serializes verdicts as exactly one verdicts array', () => {
    const entries = [
      { index: 1, risk: 'low', userApproval: 'direct', outcome: 'allow' },
      { index: 2, risk: 'medium', userApproval: 'none', outcome: 'deny', rationale: 'no' },
    ]
    const serialized = buildVerdictArguments(entries)
    assert.deepEqual(JSON.parse(serialized), { verdicts: entries })
    assert.deepEqual(Object.keys(JSON.parse(serialized)), ['verdicts'])
    assert.equal(serialized.includes('undefined'), false)
  })
})
