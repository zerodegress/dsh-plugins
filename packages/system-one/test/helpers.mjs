import assert from 'node:assert/strict'
import http from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { BlockAssembler } from '@deepseek-ai/dsh-llm'

export const FIXTURE_API_KEY = 'fixture-api-key'

export async function startMockServer() {
  const state = { handler: null, requests: [] }
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const request = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    }
    state.requests.push(request)
    try {
      if (state.handler === null) throw new Error('mock handler is not set')
      state.handler(req, res, request)
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: String(error) }))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests: state.requests,
    setHandler(handler) {
      state.handler = handler
    },
    async close() {
      server.closeAllConnections?.()
      await new Promise(resolve => server.close(resolve))
    },
  }
}

export function sendJson(res, status, value) {
  const body = typeof value === 'string' ? value : JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(body)
}

export function jsonParser() {
  return request => JSON.parse(request.body)
}

export async function withPlugin(pluginMod, config, run) {
  const ctx = new Context()
  const llmFiber = await ctx.plugin(LlmRuntime)
  const pluginFiber = await ctx.plugin(pluginMod, pluginMod.Config(config))
  try {
    await run(ctx)
  } finally {
    await pluginFiber.dispose()
    await llmFiber.dispose()
  }
}

export function reviewOptions(overrides = {}) {
  return {
    provider: 'system-one',
    model: 'system-one',
    temperature: 0,
    system: 'Review policy',
    messages: [userMessage(AUTO_REVIEW_TRANSCRIPT)],
    purpose: 'auto-review',
    ...overrides,
  }
}

export const AUTO_REVIEW_TRANSCRIPT = [
  '<dsh-auto type="agent step" auth="unsafe" round="1">',
  '<tool-call name="bash" index="1">',
  '<arg name="command" type="string">echo fixture</arg>',
  '</tool-call>',
  '</dsh-auto>',
  '',
].join('\n')

export function userMessage(...texts) {
  return { role: 'user', content: texts.map(text => ({ type: 'text', text })) }
}

export async function collectStream(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

export async function readStreamFailure(stream) {
  const chunks = await collectStream(stream)
  const finish = chunks.at(-1)
  return { chunks, finish }
}

const DATA_CHUNK_TYPES = new Set(['block-start', 'text-delta', 'reasoning-delta', 'tool-call-delta', 'block-end', 'usage'])

function assertFinishChunks(chunks, kind) {
  assert.equal(chunks.filter(chunk => chunk.type === 'finish').length, 1, 'exactly one finish chunk')
  assert.equal(chunks.at(-1)?.type, 'finish', 'finish must be last')
  const assembler = new BlockAssembler()
  for (const chunk of chunks) {
    if (chunk !== chunks.at(-1)) assert.notEqual(chunk.type, 'finish', 'no chunk may follow finish')
    assembler.push(chunk)
  }
  assert.deepEqual(assembler.finish, { kind })
  const usageChunks = chunks.filter(chunk => chunk.type === 'usage')
  assert.equal(usageChunks.length, 1, 'exactly one usage chunk')
  const usageIndex = chunks.findIndex(chunk => chunk.type === 'usage')
  const finishIndex = chunks.findIndex(chunk => chunk.type === 'finish')
  assert.ok(usageIndex < finishIndex, 'usage must precede finish')
  return assembler
}

export function assertStopChunks(chunks) {
  return assertFinishChunks(chunks, 'stop')
}

export function assertToolCallChunks(chunks) {
  return assertFinishChunks(chunks, 'tool-calls')
}

export function assertErrorChunks(chunks, expectedCode, forbiddenText = FIXTURE_API_KEY) {
  assert.equal(chunks.filter(chunk => chunk.type === 'finish').length, 1, 'exactly one finish chunk')
  assert.equal(chunks.at(-1)?.type, 'finish', 'finish must be last')
  assert.equal(chunks.filter(chunk => DATA_CHUNK_TYPES.has(chunk.type)).length, 0, 'no data chunks on error')
  const finish = chunks.at(-1)
  assert.equal(finish.reason.kind, 'error')
  assert.equal(finish.reason.failure.code, expectedCode)
  assert.equal(typeof finish.reason.failure.message, 'string')
  assert.ok(finish.reason.failure.message.length > 0)
  assert.equal(JSON.stringify(chunks).includes(forbiddenText), false, 'failure chunks must not leak the API key')
  const assembler = new BlockAssembler()
  for (const chunk of chunks) assembler.push(chunk)
  assert.deepEqual(assembler.blocks(), [])
  assert.equal(assembler.usage, undefined)
  return finish
}

export function assertAbortedChunks(chunks, forbiddenText = FIXTURE_API_KEY) {
  assert.equal(chunks.filter(chunk => chunk.type === 'finish').length, 1, 'exactly one finish chunk')
  assert.equal(chunks.at(-1)?.type, 'finish', 'finish must be last')
  assert.equal(chunks.filter(chunk => DATA_CHUNK_TYPES.has(chunk.type)).length, 0, 'no data chunks on abort')
  const finish = chunks.at(-1)
  assert.equal(finish.reason.kind, 'aborted')
  assert.equal(typeof finish.reason.failure?.code, 'string')
  assert.equal(typeof finish.reason.failure?.message, 'string')
  assert.equal(JSON.stringify(chunks).includes(forbiddenText), false, 'failure chunks must not leak the API key')
  const assembler = new BlockAssembler()
  for (const chunk of chunks) assembler.push(chunk)
  assert.deepEqual(assembler.blocks(), [])
  return finish
}
