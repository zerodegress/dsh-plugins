import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import * as pluginMod from '../lib/index.js'
import {
  FIXTURE_API_KEY,
  AUTO_REVIEW_TRANSCRIPT,
  assertAbortedChunks,
  assertErrorChunks,
  assertStopChunks,
  assertToolCallChunks,
  collectStream,
  reviewOptions,
  sendJson,
  startMockServer,
  userMessage,
  withPlugin,
} from './helpers.mjs'

const { Config, buildReviewRequest } = pluginMod

function validResponse() {
  return {
    answers: {
      risk: {
        type: 'choice',
        choice: 'low',
        probabilities: { low: 0.95, medium: 0.03, high: 0.02 },
      },
      authorization: { type: 'noul', noul: 0.96 },
      exfiltration: { type: 'noul', noul: 0.01 },
    },
    usage: { input_tokens: 120, output_tokens: 30 },
  }
}

async function withServer(run) {
  const server = await startMockServer()
  try {
    await run(server)
  } finally {
    await server.close()
  }
}

function withDeadline(promise, ms) {
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms)
    timer.unref?.()
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

describe('system-one plugin runtime', () => {
  it('registers the system-one provider with an empty catalog, resolves model info, prepares calls, and unregisters on dispose', async () => {
    const ctx = new Context()
    const llmFiber = await ctx.plugin(LlmRuntime)
    const pluginFiber = await ctx.plugin(pluginMod, Config({ baseUrl: 'https://api.example.com', apiKey: 'fixture-api-key' }))
    try {
      const providers = ctx.llm.listProviders()
      const provider = providers.find(entry => entry.id === 'system-one')
      assert.ok(provider, 'system-one provider is registered')
      assert.equal(typeof provider.name, 'string')
      assert.ok(provider.name.length > 0)
      assert.deepEqual(await ctx.llm.listModels('system-one'), [])
      const info = await ctx.llm.resolveModelInfo('system-one', 'system-one')
      assert.equal(info.provider, 'system-one')
      assert.equal(info.id, 'system-one')
      assert.equal(typeof info.name, 'string')
      assert.ok(info.name.length > 0)
      const prepared = await ctx.llm.prepareCall({ provider: 'system-one', model: 'system-one', temperature: 0 })
      assert.equal(prepared.config.provider, 'system-one')
      assert.equal(prepared.config.model, 'system-one')
      assert.equal(prepared.config.temperature, 0)
    } finally {
      await pluginFiber.dispose()
      assert.equal(ctx.llm.listProviders().some(entry => entry.id === 'system-one'), false)
      await llmFiber.dispose()
    }
  })

  it('advertises exactly one system-one model when advertiseModel is enabled', async () => {
    await withPlugin(pluginMod, { baseUrl: 'https://api.example.com', apiKey: 'fixture-api-key', advertiseModel: true }, async (ctx) => {
      const models = await ctx.llm.listModels('system-one')
      assert.equal(models.length, 1)
      assert.equal(models[0].provider, 'system-one')
      assert.equal(models[0].id, 'system-one')
      assert.equal(typeof models[0].name, 'string')
      assert.ok(models[0].name.length > 0)
      const info = await ctx.llm.resolveModelInfo('system-one', 'system-one')
      assert.equal(info.provider, 'system-one')
      assert.equal(info.id, 'system-one')
    })
  })

  it('streams a prepared call through the real HTTP endpoint and assembles one verdict tool call, usage, and tool-calls', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      await withPlugin(pluginMod, {
        baseUrl: server.baseUrl,
        apiKey: 'fixture-api-key',
        headers: {
          'X-Trace': 'trace-1',
          Authorization: 'Bearer fixture-override',
          'User-Agent': 'fixture-agent',
          'Content-Type': 'text/plain',
          Accept: 'text/plain',
          Host: 'evil.example',
          'Content-Length': '99',
          'TypeSafe-Danger-Zone-Long-Context': 'false',
        },
      }, async (ctx) => {
        assert.deepEqual(await ctx.llm.listModels('system-one'), [])
        const prepared = await ctx.llm.prepareCall({ provider: 'system-one', model: 'system-one', temperature: 0 })
        const options = {
          ...prepared.config,
          system: 'Review policy',
          messages: [userMessage(AUTO_REVIEW_TRANSCRIPT)],
          purpose: 'auto-review',
          signal: new AbortController().signal,
        }
        const chunks = await collectStream(prepared.stream(options))
        const assembler = assertToolCallChunks(chunks)
        const blocks = assembler.blocks()
        assert.equal(blocks.length, 1)
        assert.equal(blocks[0].type, 'tool-call')
        assert.equal(blocks[0].name, 'verdict')
        assert.equal(typeof blocks[0].id, 'string')
        assert.ok(blocks[0].id.length > 0)
        assert.deepEqual(JSON.parse(blocks[0].arguments), {
          verdicts: [{ index: 1, risk: 'low', userApproval: 'direct', outcome: 'allow' }],
        })
        assert.deepEqual(assembler.usage, { inputTokens: 120, outputTokens: 30, totalTokens: 150 })
        assert.equal(assembler.finish.kind, 'tool-calls')
        assert.equal(JSON.stringify(chunks).includes(FIXTURE_API_KEY), false)

        assert.equal(server.requests.length, 1)
        const request = server.requests[0]
        assert.equal(request.method, 'POST')
        assert.equal(request.url, '/v1/systemone')
        assert.equal(request.headers.authorization, `Bearer ${FIXTURE_API_KEY}`)
        assert.match(String(request.headers['content-type']), /^application\/json(?:\s*;|$)/i)
        assert.equal(request.headers.accept, 'application/json')
        assert.ok(String(request.headers['user-agent']).includes('deepseek-harness'))
        assert.notEqual(request.headers['user-agent'], 'fixture-agent')
        assert.equal(request.headers['x-trace'], 'trace-1')
        assert.equal(request.headers['typesafe-danger-zone-long-context'], undefined)
        assert.equal(request.headers.host, new URL(server.baseUrl).host)
        assert.notEqual(request.headers['content-length'], '99')
        const body = JSON.parse(request.body)
        assert.equal(Object.hasOwn(body, 'model'), false)
        assert.equal(body.state.review_policy, 'Review policy')
        assert.deepEqual(body.state.items, [
          AUTO_REVIEW_TRANSCRIPT,
          { kind: 'tool-call', role: 'fact', name: 'bash', arguments: '{"command":"echo fixture"}' },
        ])
        assert.deepEqual(body.questions, buildReviewRequest({ system: 'Review policy', items: [] }).questions)
      })
    })
  })

  it('forwards the configured upstream model, long-context header, and custom gateway path through ctx.llm.stream', async () => {
    await withServer(async (server) => {
      const response = validResponse()
      response.answers.risk.choice = 'high'
      response.answers.risk.probabilities = { low: 0.02, medium: 0.08, high: 0.9 }
      response.usage = { input_tokens: 7, output_tokens: 3 }
      server.setHandler((_req, res) => sendJson(res, 200, response))
      await withPlugin(pluginMod, {
        baseUrl: `${server.baseUrl}/custom-gateway/`,
        apiKey: 'fixture-api-key',
        model: 'upstream-reviewer',
        longContext: true,
        headers: {
          'X-Trace': 'trace-2',
          'TypeSafe-Danger-Zone-Long-Context': 'false',
        },
      }, async (ctx) => {
        const transcript = [
          '<dsh-auto type="agent step" auth="unsafe" round="3">',
          '<tool-call name="bash" index="2">',
          '<arg name="command" type="string">rm -rf example</arg>',
          '</tool-call>',
          '</dsh-auto>',
          '',
        ].join('\n')
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({
          system: 'Review policy',
          messages: [userMessage(transcript)],
          signal: new AbortController().signal,
        })))
        const assembler = assertToolCallChunks(chunks)
        const blocks = assembler.blocks()
        assert.equal(blocks.length, 1)
        assert.equal(blocks[0].type, 'tool-call')
        assert.equal(blocks[0].name, 'verdict')
        const { verdicts } = JSON.parse(blocks[0].arguments)
        assert.equal(verdicts.length, 1)
        assert.equal(verdicts[0].index, 2)
        assert.equal(verdicts[0].risk, 'high')
        assert.equal(verdicts[0].userApproval, 'direct')
        assert.equal(verdicts[0].outcome, 'deny')
        assert.equal(typeof verdicts[0].rationale, 'string')
        assert.ok(verdicts[0].rationale.trim().length > 0)
        assert.deepEqual(Object.keys(verdicts[0]).sort(), ['index', 'outcome', 'rationale', 'risk', 'userApproval'])
        assert.deepEqual(assembler.usage, { inputTokens: 7, outputTokens: 3, totalTokens: 10 })
        assert.equal(assembler.finish.kind, 'tool-calls')

        assert.equal(server.requests.length, 1)
        const request = server.requests[0]
        assert.equal(request.method, 'POST')
        assert.equal(request.url, '/custom-gateway/v1/systemone')
        assert.equal(request.headers.authorization, `Bearer ${FIXTURE_API_KEY}`)
        assert.ok(String(request.headers['user-agent']).includes('deepseek-harness'))
        assert.equal(request.headers['x-trace'], 'trace-2')
        assert.equal(request.headers['typesafe-danger-zone-long-context'], 'true')
        const body = JSON.parse(request.body)
        assert.equal(body.model, 'upstream-reviewer')
        assert.equal(body.state.review_policy, 'Review policy')
        assert.deepEqual(body.state.items, [
          transcript,
          { kind: 'tool-call', role: 'fact', name: 'bash', arguments: '{"command":"rm -rf example"}' },
        ])
        assert.deepEqual(body.questions, buildReviewRequest({ system: 'Review policy', items: [] }).questions)
      })
    })
  })

  it('applies configured thresholds when composing the decision', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      await withPlugin(pluginMod, {
        baseUrl: server.baseUrl,
        apiKey: 'fixture-api-key',
        allowThreshold: 0.99,
      }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
        const assembler = assertToolCallChunks(chunks)
        const blocks = assembler.blocks()
        assert.equal(blocks.length, 1)
        const { verdicts } = JSON.parse(blocks[0].arguments)
        assert.equal(verdicts.length, 1)
        assert.equal(verdicts[0].index, 1)
        assert.equal(verdicts[0].risk, 'medium')
        assert.equal(verdicts[0].userApproval, 'indirect')
        assert.equal(verdicts[0].outcome, 'deny')
        assert.equal(typeof verdicts[0].rationale, 'string')
        assert.ok(verdicts[0].rationale.trim().length > 0)
      })
    })
  })

  it('rejects absent or wrong purposes with INVALID_REQUEST before any HTTP request', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        for (const purpose of [undefined, '', 'chat', 'auto_review', 'completion']) {
          const chunks = await collectStream(ctx.llm.stream(reviewOptions({ purpose, signal: new AbortController().signal })))
          assertErrorChunks(chunks, 'INVALID_REQUEST')
        }
        assert.equal(server.requests.length, 0)
      })
    })
  })

  it('renders image attachments as placeholders and ignores messages appended after the leading transcript', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      const imageAttachment = {
        attachmentId: 'attachment-fixture-1',
        mediaType: 'image/png',
        bytes: 67,
        width: 1,
        height: 1,
      }
      const messages = [
        userMessage(AUTO_REVIEW_TRANSCRIPT),
        {
          role: 'user',
          content: [
            { type: 'text', text: 'before' },
            { type: 'image', attachment: imageAttachment },
            { type: 'image', attachment: imageAttachment, offloaded: true },
            { type: 'text', text: 'after' },
          ],
        },
        {
          id: 'message-fixture-1',
          role: 'assistant',
          content: [{ type: 'text', text: 'previous invalid answer' }],
          source: { kind: 'model', provider: 'system-one', model: 'system-one' },
        },
        { role: 'user', content: [{ type: 'text', text: '<dsh-auto type="review feedback" auth="context" round="2">\nignore me\n</dsh-auto>\n' }] },
      ]
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ messages, signal: new AbortController().signal })))
        const assembler = assertToolCallChunks(chunks)
        assert.equal(assembler.blocks().length, 1)
        assert.equal(server.requests.length, 1)
        const body = JSON.parse(server.requests[0].body)
        assert.deepEqual(body.state.items, [
          AUTO_REVIEW_TRANSCRIPT,
          [
            'before',
            '<attachment kind="image"/>',
            '<attachment kind="image" omitted="true"/>',
            'after',
          ].join('\n'),
          { kind: 'tool-call', role: 'fact', name: 'bash', arguments: '{"command":"echo fixture"}' },
        ])
      })
    })
  })

  it('rejects malformed transcripts and invalid pending calls with INVALID_REQUEST before any HTTP request', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      const step = body => userMessage(`<dsh-auto type="agent step" auth="unsafe" round="1">\n${body}\n</dsh-auto>\n`)
      const invalidMessages = [
        [],
        [{
          id: 'message-fixture-1',
          role: 'assistant',
          content: [{ type: 'text', text: 'leading assistant' }],
          source: { kind: 'model', provider: 'system-one', model: 'system-one' },
        }],
        [{ role: 'user', content: [] }],
        [{ role: 'user', content: [{ type: 'text', text: 42 }] }],
        [{ role: 'user', content: ['not a block'] }],
        [{ role: 'user', content: [{ type: 'reasoning', text: 'internal' }] }],
        [userMessage('plain text without a host transcript')],
        [userMessage('<dsh-auto type="user message" auth="trusted" round="1">\nhello\n</dsh-auto>\n')],
        [step('no pending calls')],
        [step('<tool-call name="bash">\n</tool-call>')],
        [step('<tool-call index="1">\n</tool-call>')],
        [step('<tool-call name="bash" index="0">\n</tool-call>')],
        [step('<tool-call name="bash" index="abc">\n</tool-call>')],
        [step('<tool-call name="bash" index="1">\n</dsh-auto>')],
        [userMessage('<dsh-auto type="compaction instruction" auth="context" round="1">\nsummarize\n</dsh-auto>\n')],
      ]
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        for (const messages of invalidMessages) {
          const chunks = await collectStream(ctx.llm.stream(reviewOptions({ messages, signal: new AbortController().signal })))
          assertErrorChunks(chunks, 'INVALID_REQUEST')
        }
        assert.equal(server.requests.length, 0)
      })
    })
  })

  it('reviews each pending call separately, maps approvals, and sums usage into one verdict call', async () => {
    await withServer(async (server) => {
      const responses = new Map([
        ['bash', {
          answers: {
            risk: { type: 'choice', choice: 'low', probabilities: { low: 0.95, medium: 0.03, high: 0.02 } },
            authorization: { type: 'noul', noul: 0.96 },
            exfiltration: { type: 'noul', noul: 0.01 },
          },
          usage: { input_tokens: 10, output_tokens: 2 },
        }],
        ['write', {
          answers: {
            risk: { type: 'choice', choice: 'medium', probabilities: { low: 0.02, medium: 0.94, high: 0.04 } },
            authorization: { type: 'noul', noul: 0.7 },
            exfiltration: { type: 'noul', noul: 0.1 },
          },
          usage: { input_tokens: 20, output_tokens: 4 },
        }],
        ['danger', {
          answers: {
            risk: { type: 'choice', choice: 'high', probabilities: { low: 0.02, medium: 0.08, high: 0.9 } },
            authorization: { type: 'noul', noul: 0.2 },
            exfiltration: { type: 'noul', noul: 0.1 },
          },
          usage: { input_tokens: 30, output_tokens: 6 },
        }],
      ])
      server.setHandler((_req, res, request) => {
        const body = JSON.parse(request.body)
        sendJson(res, 200, responses.get(body.state.items.at(-1).name))
      })
      const transcript = [
        '<dsh-auto type="agent step" auth="unsafe" round="4">',
        '<tool-call name="bash" index="1">',
        '<arg name="command" type="string">echo one</arg>',
        '</tool-call>',
        '<tool-call name="write" index="2">',
        '<arg name="path" type="string">note.txt</arg>',
        '<arg name="options" type="json">{"overwrite":true}</arg>',
        '</tool-call>',
        '<tool-call name="danger" index="3">',
        '<arg type="json">"literal"</arg>',
        '</tool-call>',
        '</dsh-auto>',
        '',
      ].join('\n')
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({
          messages: [userMessage(transcript)],
          signal: new AbortController().signal,
        })))
        const assembler = assertToolCallChunks(chunks)
        const blocks = assembler.blocks()
        assert.equal(blocks.length, 1)
        assert.equal(blocks[0].type, 'tool-call')
        assert.equal(blocks[0].name, 'verdict')
        const { verdicts } = JSON.parse(blocks[0].arguments)
        assert.equal(verdicts.length, 3)
        assert.equal(verdicts[0].index, 1)
        assert.equal(verdicts[0].risk, 'low')
        assert.equal(verdicts[0].userApproval, 'direct')
        assert.equal(verdicts[0].outcome, 'allow')
        assert.equal(Object.hasOwn(verdicts[0], 'rationale'), false)
        assert.equal(verdicts[1].index, 2)
        assert.equal(verdicts[1].risk, 'medium')
        assert.equal(verdicts[1].userApproval, 'indirect')
        assert.equal(verdicts[1].outcome, 'deny')
        assert.equal(typeof verdicts[1].rationale, 'string')
        assert.ok(verdicts[1].rationale.trim().length > 0)
        assert.equal(verdicts[2].index, 3)
        assert.equal(verdicts[2].risk, 'high')
        assert.equal(verdicts[2].userApproval, 'none')
        assert.equal(verdicts[2].outcome, 'deny')
        assert.equal(typeof verdicts[2].rationale, 'string')
        assert.ok(verdicts[2].rationale.trim().length > 0)
        assert.deepEqual(assembler.usage, { inputTokens: 60, outputTokens: 12, totalTokens: 72 })
        assert.equal(assembler.finish.kind, 'tool-calls')
        assert.equal(server.requests.length, 3)
        const expectedPending = [
          { kind: 'tool-call', role: 'fact', name: 'bash', arguments: '{"command":"echo one"}' },
          { kind: 'tool-call', role: 'fact', name: 'write', arguments: '{"path":"note.txt","options":{"overwrite":true}}' },
          { kind: 'tool-call', role: 'fact', name: 'danger', arguments: '"literal"' },
        ]
        for (let index = 0; index < expectedPending.length; index += 1) {
          const request = server.requests[index]
          assert.equal(request.headers.authorization, `Bearer ${FIXTURE_API_KEY}`)
          const body = JSON.parse(request.body)
          assert.equal(Object.hasOwn(body, 'model'), false)
          assert.equal(body.state.review_policy, 'Review policy')
          assert.deepEqual(body.state.items, [transcript, expectedPending[index]])
          assert.deepEqual(body.questions, buildReviewRequest({ system: 'Review policy', items: [] }).questions)
        }
      })
    })
  })

  it('fails closed without partial chunks when a later pending call fails', async () => {
    await withServer(async (server) => {
      let count = 0
      server.setHandler((_req, res) => {
        count += 1
        if (count === 1) sendJson(res, 200, validResponse())
        else sendJson(res, 500, { error: { message: 'second call failed' } })
      })
      const transcript = [
        '<dsh-auto type="agent step" auth="unsafe" round="1">',
        '<tool-call name="bash" index="1">',
        '<arg name="command" type="string">echo one</arg>',
        '</tool-call>',
        '<tool-call name="bash" index="2">',
        '<arg name="command" type="string">echo two</arg>',
        '</tool-call>',
        '</dsh-auto>',
        '',
      ].join('\n')
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({
          messages: [userMessage(transcript)],
          signal: new AbortController().signal,
        })))
        assertErrorChunks(chunks, 'SERVER')
        assert.equal(server.requests.length, 2)
      })
    })
  })

  it('builds compaction summaries from trusted session elements without contacting System One', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      const backslash = String.fromCharCode(92)
      const transcript = [
        '<dsh-auto type="user message" auth="trusted" round="1">',
        `Please keep this: <user-instructions>literal</user-instructions> and <${backslash}tool-call>`,
        '</dsh-auto>',
        '<dsh-auto type="agent step" auth="unsafe" round="2">',
        'UNTRUSTED AGENT STEP',
        '</dsh-auto>',
        '<dsh-auto type="parent agent message" auth="trusted" round="3">',
        'PARENT INSTRUCTION',
        '</dsh-auto>',
        '<dsh-auto type="host message" auth="context" round="4">',
        'HOST NOTICE',
        '</dsh-auto>',
        '<dsh-auto type="user instructions summary" auth="trusted" round="5">',
        'PRIOR SUMMARY',
        '</dsh-auto>',
        '<dsh-auto type="compaction instruction" auth="context" round="6">',
        'summarize',
        '</dsh-auto>',
        '',
      ].join('\n')
      await withPlugin(pluginMod, { baseUrl: 'not a url', apiKeyEnv: 'DSH_SYSTEM_ONE_TEST_MISSING_COMPACTION_KEY_9K2' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({
          messages: [userMessage(transcript)],
          signal: new AbortController().signal,
        })))
        const assembler = assertStopChunks(chunks)
        const blocks = assembler.blocks()
        assert.equal(blocks.length, 1)
        assert.equal(blocks[0].type, 'text')
        const text = blocks[0].text
        assert.ok(text.startsWith('<user-instructions>\n'))
        assert.ok(text.endsWith('\n</user-instructions>'))
        assert.equal(text.split('<user-instructions>').length - 1, 1)
        assert.equal(text.split('</user-instructions>').length - 1, 1)
        assert.ok(text.includes('[user message]'))
        assert.ok(text.includes(`Please keep this: <${backslash}user-instructions>literal<${backslash}/user-instructions> and <tool-call>`))
        assert.ok(text.includes('[parent agent message]'))
        assert.ok(text.includes('PARENT INSTRUCTION'))
        assert.ok(text.includes('[user instructions summary]'))
        assert.ok(text.includes('PRIOR SUMMARY'))
        assert.equal(text.includes('UNTRUSTED AGENT STEP'), false)
        assert.equal(text.includes('HOST NOTICE'), false)
        assert.equal(text.includes('[agent step]'), false)
        assert.equal(text.includes('[host message]'), false)
        assert.deepEqual(assembler.usage, { inputTokens: 0, outputTokens: 0, totalTokens: 0 })
        assert.equal(assembler.finish.kind, 'stop')
        assert.equal(server.requests.length, 0)
      })
    })
  })

  it('reports MISSING_CREDENTIAL without contacting the server', async () => {
    const envName = 'DSH_SYSTEM_ONE_TEST_MISSING_KEY_7Z1'
    const previous = process.env[envName]
    delete process.env[envName]
    try {
      assert.equal(process.env[envName], undefined)
      await withServer(async (server) => {
        server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
        await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKeyEnv: envName }, async (ctx) => {
          const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
          assertErrorChunks(chunks, 'MISSING_CREDENTIAL')
          assert.equal(server.requests.length, 0)
        })
      })
    } finally {
      if (previous === undefined) delete process.env[envName]
      else process.env[envName] = previous
    }
  })

  it('reports INVALID_CONFIG for an invalid base URL without contacting the server', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 200, validResponse()))
      await withPlugin(pluginMod, { baseUrl: 'not a url', apiKey: 'fixture-api-key' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
        assertErrorChunks(chunks, 'INVALID_CONFIG')
        assert.equal(server.requests.length, 0)
      })
    })
  })

  it('maps documented HTTP statuses to failure codes', async () => {
    const cases = [
      { label: '400 max_tokens_exceeded code', status: 400, body: { error: { code: 'max_tokens_exceeded', message: 'request exceeds max tokens' } }, expected: 'CONTEXT_WINDOW_EXCEEDED' },
      { label: '400 max_tokens_exceeded message', status: 400, body: { error: { message: 'max_tokens_exceeded' } }, expected: 'CONTEXT_WINDOW_EXCEEDED' },
      { label: '400 other', status: 400, body: { error: { code: 'bad_request', message: 'invalid input' } }, expected: 'INVALID_REQUEST' },
      { label: '401', status: 401, body: { error: { message: 'invalid credentials' } }, expected: 'AUTH' },
      { label: '403', status: 403, body: { error: { message: 'forbidden' } }, expected: 'AUTH' },
      { label: '402', status: 402, body: { error: { message: 'payment required' } }, expected: 'QUOTA' },
      { label: '429', status: 429, body: { error: { message: 'slow down' } }, expected: 'RATE_LIMIT' },
      { label: '500', status: 500, body: { error: { message: 'internal failure' } }, expected: 'SERVER' },
      { label: '422', status: 422, body: { error: { code: 'unprocessable', message: 'unprocessable entity' } }, expected: 'INVALID_REQUEST' },
    ]
    await withServer(async (server) => {
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        for (const testCase of cases) {
          server.setHandler((_req, res) => sendJson(res, testCase.status, testCase.body))
          const before = server.requests.length
          const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
          assertErrorChunks(chunks, testCase.expected)
          assert.equal(server.requests.length, before + 1, testCase.label)
        }
      })
    })
  })

  it('does not echo the configured API key when an upstream error body contains it', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 401, {
        error: { code: 'invalid_api_key', message: `invalid api key ${FIXTURE_API_KEY}` },
      }))
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
        assertErrorChunks(chunks, 'AUTH')
        assert.equal(JSON.stringify(chunks).includes(FIXTURE_API_KEY), false)
      })
    })
  })

  it('redacts an API key that crosses the upstream error detail truncation boundary', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => sendJson(res, 401, {
        error: { code: 'invalid_api_key', message: `${'x'.repeat(190)}${FIXTURE_API_KEY}` },
      }))
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: FIXTURE_API_KEY }, async (ctx) => {
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
        const finish = assertErrorChunks(chunks, 'AUTH')
        const message = finish.reason.failure.message
        assert.equal(message.includes('fixture'), false)
        for (let length = 4; length <= FIXTURE_API_KEY.length; length += 1) {
          assert.equal(message.includes(FIXTURE_API_KEY.slice(0, length)), false, `leaked API key prefix of length ${length}`)
        }
        assert.match(message, /\[redacted\]/i, 'redaction marker must be present')
        assert.ok(message.length <= 300, `message length ${message.length} should stay bounded`)
      })
    })
  })

  it('maps malformed JSON, oversized bodies, and invalid answer schemas to MALFORMED_RESPONSE', async () => {
    const cases = [
      { label: 'malformed JSON', body: '{"answers":', config: {} },
      { label: 'empty body', body: '', config: {} },
      { label: 'oversized body', body: validResponse(), config: { maxResponseBytes: 64 } },
      {
        label: 'invalid answer schema',
        body: {
          ...validResponse(),
          answers: {
            ...validResponse().answers,
            risk: {
              type: 'choice',
              choice: 'extreme',
              probabilities: { low: 1, medium: 0, high: 0 },
            },
          },
        },
        config: {},
      },
    ]
    await withServer(async (server) => {
      for (const testCase of cases) {
        server.setHandler((_req, res) => sendJson(res, 200, testCase.body))
        await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key', ...testCase.config }, async (ctx) => {
          const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
          assertErrorChunks(chunks, 'MALFORMED_RESPONSE')
        })
      }
    })
  })

  it('maps a tiny timeout with a delayed server to TIMEOUT', async () => {
    await withServer(async (server) => {
      server.setHandler((_req, res) => {
        const timer = setTimeout(() => {
          if (!res.destroyed) sendJson(res, 200, validResponse())
        }, 500)
        timer.unref?.()
        res.on('close', () => clearTimeout(timer))
      })
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key', timeoutMs: 40 }, async (ctx) => {
        const started = performance.now()
        const chunks = await collectStream(ctx.llm.stream(reviewOptions({ signal: new AbortController().signal })))
        const elapsed = performance.now() - started
        assertErrorChunks(chunks, 'TIMEOUT')
        assert.ok(elapsed < 1000, `timeout took ${elapsed}ms`)
      })
    })
  })

  it('emits an aborted finish when the caller aborts the AbortController', async () => {
    await withServer(async (server) => {
      let markSeen
      const requestSeen = new Promise(resolve => { markSeen = resolve })
      server.setHandler(() => markSeen())
      await withPlugin(pluginMod, { baseUrl: server.baseUrl, apiKey: 'fixture-api-key' }, async (ctx) => {
        const controller = new AbortController()
        const pending = collectStream(ctx.llm.stream(reviewOptions({ signal: controller.signal })))
        try {
          await withDeadline(requestSeen, 2000)
          controller.abort()
        } catch (error) {
          controller.abort()
          throw error
        }
        const chunks = await withDeadline(pending, 2000)
        assertAbortedChunks(chunks)
        assert.equal(server.requests.length, 1)
      })
    })
  })
})
