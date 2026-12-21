import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, describe, it } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import SpeechToText, { SpeechTranscriptionError } from '@deepseek-ai/dsh-experimental-speech-to-text'
import * as customPlugin from '../lib/index.js'
import {
  buildTranscriptionMultipart,
  recordingSeconds,
  resolveEndpoint,
  resolveOptions,
} from '../lib/index.js'

/** Create a valid canonical 16 kHz mono PCM16 WAV buffer. */
function makeWav(durationSeconds = 0.5) {
  const sampleCount = Math.max(1, Math.round(durationSeconds * 16000))
  const dataBytes = sampleCount * 2
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(16000, 24)
  buf.writeUInt32LE(32000, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataBytes, 40)
  return buf
}

function parseConfig(overrides = {}) {
  return customPlugin.Config(overrides)
}

describe('resolveEndpoint', () => {
  it('appends /audio/transcriptions to base URLs', () => {
    assert.deepEqual(
      resolveEndpoint('https://api.openai.com/v1', '/audio/transcriptions'),
      { endpoint: 'https://api.openai.com/v1/audio/transcriptions' },
    )
    assert.deepEqual(
      resolveEndpoint('http://127.0.0.1:8000/v1/', '/audio/transcriptions'),
      { endpoint: 'http://127.0.0.1:8000/v1/audio/transcriptions' },
    )
  })

  it('keeps an endpoint that already ends with endpointPath', () => {
    assert.deepEqual(
      resolveEndpoint('https://example.com/custom/audio/transcriptions', '/audio/transcriptions'),
      { endpoint: 'https://example.com/custom/audio/transcriptions' },
    )
  })

  it('rejects empty, non-http, and credential-bearing URLs', () => {
    assert.ok(resolveEndpoint('', '/audio/transcriptions').error)
    assert.ok(resolveEndpoint('file:///tmp/asr', '/audio/transcriptions').error)
    assert.ok(resolveEndpoint('https://user:pass@example.com/v1', '/audio/transcriptions').error)
  })
})

describe('resolveOptions', () => {
  it('uses env fallbacks and always includes auto in languages', () => {
    const resolved = resolveOptions(parseConfig({ languages: ['zh', 'en', 'zh'] }), {
      DSH_VOICE_ASR_BASE_URL: 'https://asr.example.com/v1',
      DSH_VOICE_ASR_API_KEY: 'secret-from-env',
      DSH_VOICE_ASR_MODEL: 'whisper-large-v3',
    })
    assert.equal(resolved.endpoint, 'https://asr.example.com/v1/audio/transcriptions')
    assert.equal(resolved.apiKey, 'secret-from-env')
    assert.equal(resolved.model, 'whisper-large-v3')
    assert.deepEqual(resolved.languages, ['auto', 'zh', 'en'])
  })

  it('strips user-supplied content-type header override', () => {
    const resolved = resolveOptions(parseConfig({
      baseUrl: 'https://asr.example.com/v1',
      headers: { 'Content-Type': 'application/json', 'X-Trace': '1' },
    }), {})
    assert.deepEqual(resolved.headers, { 'X-Trace': '1' })
  })
})

describe('audio helpers', () => {
  it('validates canonical WAV duration and byte limit', () => {
    const wav = makeWav(0.5)
    assert.equal(recordingSeconds(wav, 10, 1024 * 1024), 0.5)
    assert.throws(
      () => recordingSeconds(Buffer.from('not-a-wav'), 10, 1024 * 1024),
      error => error instanceof SpeechTranscriptionError && error.code === 'invalid-audio',
    )
    assert.throws(
      () => recordingSeconds(wav, 0.1, 1024 * 1024),
      error => error instanceof SpeechTranscriptionError && error.code === 'invalid-audio',
    )
    assert.throws(
      () => recordingSeconds(wav, 10, 100),
      error => error instanceof SpeechTranscriptionError && error.code === 'invalid-audio',
    )
  })

  it('omits language when auto and includes explicit fields otherwise', () => {
    const wav = makeWav(0.1)
    const autoBody = buildTranscriptionMultipart(wav, {
      model: 'whisper-1',
      responseFormat: 'json',
      language: 'auto',
    })
    assert.match(autoBody.contentType, /^multipart\/form-data; boundary=dsh-asr-/u)
    const autoText = Buffer.from(autoBody.body).toString('utf8')
    assert.ok(autoText.includes('name="model"\r\n\r\nwhisper-1'))
    assert.ok(autoText.includes('name="response_format"\r\n\r\njson'))
    assert.ok(!autoText.includes('name="language"'))

    const zhBody = buildTranscriptionMultipart(wav, {
      model: 'whisper-large-v3',
      responseFormat: 'verbose_json',
      language: 'zh',
      prompt: 'DeepSeek Harness',
      temperature: 0.2,
    })
    const zhText = Buffer.from(zhBody.body).toString('utf8')
    assert.ok(zhText.includes('name="language"\r\n\r\nzh'))
    assert.ok(zhText.includes('name="prompt"\r\n\r\nDeepSeek Harness'))
    assert.ok(zhText.includes('name="temperature"\r\n\r\n0.2'))
  })
})

describe('voice-input-custom plugin integration', () => {
  let server
  let baseUrl
  let lastRequest
  let handler

  before(async () => {
    server = http.createServer(async (req, res) => {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      lastRequest = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }
      await handler(req, res)
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    baseUrl = `http://127.0.0.1:${address.port}/v1`
  })

  after(async () => {
    server.closeAllConnections?.()
    await new Promise(resolve => server.close(resolve))
  })

  async function withHarness(pluginConfig, run) {
    const ctx = new Context()
    const sttFiber = await ctx.plugin(SpeechToText, {
      defaultProvider: 'auto',
      autoOrder: [pluginConfig.providerId ?? 'openai-compatible-asr'],
      language: 'auto',
    })
    const pluginFiber = await ctx.plugin(customPlugin, parseConfig(pluginConfig))
    try {
      await run(ctx)
    } finally {
      await pluginFiber.dispose()
      await sttFiber.dispose()
    }
  }

  it('reports failed preparation when baseUrl is missing', async () => {
    const prev = process.env.DSH_VOICE_ASR_BASE_URL
    delete process.env.DSH_VOICE_ASR_BASE_URL
    try {
      await withHarness({}, async (ctx) => {
        const snap = ctx.speechToText.snapshot()
        assert.equal(snap.providers.length, 1)
        assert.equal(snap.providers[0].preparation.phase, 'failed')
      })
    } finally {
      if (prev !== undefined) process.env.DSH_VOICE_ASR_BASE_URL = prev
    }
  })

  it('transcribes json, verbose_json, and text responses with bearer auth', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ text: '你好世界', duration: 1.25 }))
    }

    await withHarness({
      baseUrl,
      apiKey: 'sk-test-123',
      model: 'SenseVoiceSmall',
      responseFormat: 'verbose_json',
      prompt: '术语提示',
    }, async (ctx) => {
      const snap = ctx.speechToText.snapshot()
      assert.equal(snap.providers[0].preparation.phase, 'ready')
      const spec = ctx.speechToText.resolve({ audio: makeWav(0.5), language: 'zh' })
      const result = await ctx.speechToText.transcribe(spec, AbortSignal.timeout(5000))
      assert.equal(result.text, '你好世界')
      assert.equal(result.audioSeconds, 1.25)
      assert.equal(lastRequest.url, '/v1/audio/transcriptions')
      assert.equal(lastRequest.headers.authorization, 'Bearer sk-test-123')
      assert.ok(lastRequest.body.includes('SenseVoiceSmall'))
      assert.ok(lastRequest.body.includes('name="language"\r\n\r\nzh'))
      assert.ok(lastRequest.body.includes('术语提示'))
    })

    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('plain transcript\n')
    }
    await withHarness({
      baseUrl,
      responseFormat: 'text',
    }, async (ctx) => {
      const spec = ctx.speechToText.resolve({ audio: makeWav(0.5) })
      const result = await ctx.speechToText.transcribe(spec, AbortSignal.timeout(5000))
      assert.equal(result.text, 'plain transcript')
      assert.equal(result.audioSeconds, 0.5)
    })
  })

  it('maps HTTP error statuses to SpeechFailureCode', async () => {
    const cases = [
      [401, 'api-key-invalid'],
      [403, 'api-key-invalid'],
      [400, 'invalid-audio'],
      [402, 'quota-exceeded'],
      [429, 'rate-limited'],
      [500, 'service-error'],
    ]
    for (const [status, expectedCode] of cases) {
      handler = (_req, res) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: `status ${status}` } }))
      }
      await withHarness({ baseUrl }, async (ctx) => {
        const spec = ctx.speechToText.resolve({ audio: makeWav(0.2) })
        await assert.rejects(
          () => ctx.speechToText.transcribe(spec, AbortSignal.timeout(5000)),
          error => error instanceof SpeechTranscriptionError && error.code === expectedCode,
        )
      })
    }
  })

  it('returns timeout when server exceeds timeoutMs', async () => {
    handler = async (_req, res) => {
      await new Promise(resolve => setTimeout(resolve, 300))
      if (!res.writableEnded) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ text: 'too late' }))
      }
    }
    await withHarness({ baseUrl, timeoutMs: 50 }, async (ctx) => {
      const spec = ctx.speechToText.resolve({ audio: makeWav(0.2) })
      await assert.rejects(
        () => ctx.speechToText.transcribe(spec, AbortSignal.timeout(2000)),
        error => error instanceof SpeechTranscriptionError && error.code === 'timeout',
      )
    })
  })

  it('propagates caller abort cleanly', async () => {
    handler = async (_req, res) => {
      await new Promise(resolve => setTimeout(resolve, 300))
      if (!res.writableEnded) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ text: 'cancelled' }))
      }
    }
    await withHarness({ baseUrl, timeoutMs: 5000 }, async (ctx) => {
      const controller = new AbortController()
      const spec = ctx.speechToText.resolve({ audio: makeWav(0.2) })
      const promise = ctx.speechToText.transcribe(spec, controller.signal)
      setTimeout(() => controller.abort(new Error('user cancelled')), 30)
      await assert.rejects(() => promise, /user cancelled/u)
    })
  })
})
