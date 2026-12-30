import { createServer } from 'node:http'

export const MOCK_PROVIDER_ID = 'sectary-mock'
export const MOCK_PROVIDER_NAME = 'Sectary Mock LLM'
export const MOCK_PRIMARY_MODEL_ID = 'sectary-mock-alpha'
export const MOCK_PRIMARY_MODEL_NAME = 'Sectary Mock Alpha'
export const MOCK_SECONDARY_MODEL_ID = 'sectary-mock-beta'
export const MOCK_SECONDARY_MODEL_NAME = 'Sectary Mock Beta'
export const MOCK_REASONING_EFFORTS = ['off', 'low', 'high']
export const MOCK_DEFAULT_EFFORT = 'high'
export const MOCK_API_KEY_ENV = 'SECTARY_MOCK_LLM_API_KEY'
export const MOCK_API_KEY = 'mock-key'
export const MOCK_REPLY_TEXT = 'Mock stream reply: Sectary local provider is working.'

const MOCK_MODELS = [
  { id: MOCK_PRIMARY_MODEL_ID, name: MOCK_PRIMARY_MODEL_NAME },
  { id: MOCK_SECONDARY_MODEL_ID, name: MOCK_SECONDARY_MODEL_NAME },
]

function messageText(message) {
  if (typeof message?.content === 'string') return message.content
  if (Array.isArray(message?.content)) {
    return message.content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('')
  }
  return ''
}

function responseChunk(id, created, model, delta, finishReason = null, usage = undefined) {
  return {
    id,
    object: 'chat.completion.chunk',
    created,
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...(usage === undefined ? {} : { usage }),
  }
}

export function mockProviderPatch(port, defaultModel = MOCK_PRIMARY_MODEL_ID) {
  return [
    '- id: agent-default-model',
    '  config:',
    `    provider: '${MOCK_PROVIDER_ID}'`,
    `    model: '${defaultModel}'`,
    '- id: agent-preset-registry',
    '  config:',
    '    default: standard',
    '    legacyEnabled: true',
    '- insert:',
    '    - id: llm-sectary-mock',
    "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'",
    '      config:',
    `        provider: '${MOCK_PROVIDER_ID}'`,
    `        displayName: '${MOCK_PROVIDER_NAME}'`,
    `        apiKeyEnv: '${MOCK_API_KEY_ENV}'`,
    "        api: 'openai-completions'",
    `        baseURL: 'http://127.0.0.1:${port}/v1'`,
    `        reasoning: '${MOCK_DEFAULT_EFFORT}'`,
    '        models:',
    `          - id: '${MOCK_PRIMARY_MODEL_ID}'`,
    `            name: '${MOCK_PRIMARY_MODEL_NAME}'`,
    '            contextWindow: 65536',
    '            maxTokens: 4096',
    '            reasoningEfforts:',
    '              "off": null',
    '              low: low',
    '              high: high',
    `          - id: '${MOCK_SECONDARY_MODEL_ID}'`,
    `            name: '${MOCK_SECONDARY_MODEL_NAME}'`,
    '            contextWindow: 65536',
    '            maxTokens: 4096',
    '            reasoningEfforts:',
    '              "off": null',
    '              low: low',
    '              high: high',
    '',
  ].join('\n')
}

export async function startMockLlmProvider(options = {}) {
  const replyText = options.replyText ?? MOCK_REPLY_TEXT
  const script = typeof options.script === 'function' ? options.script : undefined
  const requests = []
  let requestSequence = 0
  const server = createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase()
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (method === 'GET' && url.pathname === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        object: 'list',
        data: MOCK_MODELS.map(model => ({ id: model.id, object: 'model', created: 0, owned_by: MOCK_PROVIDER_ID })),
      }))
      return
    }
    if (method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'not found', type: 'invalid_request_error' } }))
      return
    }
    let raw = ''
    try {
      for await (const chunk of req) {
        raw += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
        if (raw.length > 16 * 1024 * 1024) throw new Error('mock request body exceeds limit')
      }
      const body = JSON.parse(raw)
      const model = typeof body.model === 'string' ? body.model : MOCK_PRIMARY_MODEL_ID
      const messages = Array.isArray(body.messages) ? body.messages : []
      const userTexts = messages.filter(message => message?.role === 'user').map(messageText)
      const stream = body.stream !== false
      const toolNames = Array.isArray(body.tools)
        ? body.tools.map(tool => typeof tool?.function?.name === 'string' ? tool.function.name : (typeof tool?.name === 'string' ? tool.name : '')).filter(Boolean)
        : []
      const record = {
        method,
        path: url.pathname,
        model,
        reasoningEffort: typeof body.reasoning_effort === 'string' ? body.reasoning_effort : null,
        stream,
        lastUserText: userTexts.at(-1) ?? '',
        userTexts,
        lastToolText: messages.filter(message => message?.role === 'tool').map(messageText).at(-1) ?? '',
        systemTexts: messages.filter(message => message?.role === 'system' || message?.role === 'developer').map(messageText),
        authorized: typeof req.headers.authorization === 'string' && req.headers.authorization.length > 0,
        toolCount: Array.isArray(body.tools) ? body.tools.length : 0,
        toolNames,
      }
      const scripted = script?.(body, { request: record, messages, userTexts, toolNames })
      if (scripted !== undefined && scripted !== null && (typeof scripted !== 'object' || Array.isArray(scripted))) throw new Error('mock script must return an object or nothing')
      const outputText = typeof scripted?.text === 'string' ? scripted.text : replyText
      const toolCalls = Array.isArray(scripted?.toolCalls)
        ? scripted.toolCalls.map((call, index) => {
          if (typeof call?.name !== 'string' || call.name.length === 0) throw new Error('scripted tool call requires a name')
          const args = call.arguments === undefined ? {} : call.arguments
          return {
            id: typeof call.id === 'string' && call.id.length > 0 ? call.id : `call_sectary_mock_${requestSequence + 1}_${index}`,
            name: call.name,
            arguments: typeof args === 'string' ? args : JSON.stringify(args),
          }
        })
        : []
      record.text = outputText
      record.toolCalls = toolCalls.map(call => call.name)
      requests.push(record)
      requestSequence += 1
      const id = `chatcmpl-sectary-mock-${requestSequence}`
      const created = Math.floor(Date.now() / 1000)
      if (!stream) {
        const message = toolCalls.length === 0
          ? { role: 'assistant', content: outputText }
          : {
            role: 'assistant',
            content: outputText.length === 0 ? null : outputText,
            tool_calls: toolCalls.map(call => ({ id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } })),
          }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({
          id,
          object: 'chat.completion',
          created,
          model,
          choices: [{ index: 0, message, finish_reason: toolCalls.length === 0 ? 'stop' : 'tool_calls' }],
          usage: { prompt_tokens: 16, completion_tokens: 8, total_tokens: 24 },
        }))
        return
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      const send = value => res.write(`data: ${JSON.stringify(value)}\n\n`)
      if (toolCalls.length > 0) {
        send(responseChunk(id, created, model, { role: 'assistant' }, null))
        for (const [index, call] of toolCalls.entries()) {
          send(responseChunk(id, created, model, { tool_calls: [{ index, id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } }] }, null))
          await new Promise(resolve => setImmediate(resolve))
        }
        send(responseChunk(id, created, model, {}, 'tool_calls', {
          prompt_tokens: 16,
          completion_tokens: 8,
          total_tokens: 24,
        }))
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }
      const split = Math.max(1, Math.floor(outputText.length / 2))
      const first = outputText.slice(0, split)
      const second = outputText.slice(split)
      send(responseChunk(id, created, model, { role: 'assistant', content: first }, null))
      await new Promise(resolve => setImmediate(resolve))
      send(responseChunk(id, created, model, { content: second }, null))
      await new Promise(resolve => setImmediate(resolve))
      send(responseChunk(id, created, model, {}, 'stop', {
        prompt_tokens: 16,
        completion_tokens: 8,
        total_tokens: 24,
      }))
      res.write('data: [DONE]\n\n')
      res.end()
    } catch (error) {
      if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' })
      if (!res.writableEnded) res.end(JSON.stringify({ error: { message: error instanceof Error ? error.message : 'invalid request', type: 'invalid_request_error' } }))
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('mock LLM provider did not bind a TCP port')
  let closed = false
  return {
    port: address.port,
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    replyText,
    async stop() {
      if (closed) return
      closed = true
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections?.()
      })
    },
  }
}
