import assert from 'node:assert/strict'
import http from 'node:http'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import TextToSpeech, { SpeechSynthesisError } from '@deepseek-ai/dsh-text-to-speech'
import * as customPlugin from '../lib/index.js'
import { Config, decodeWavToPcm, resolveEndpoint, resolveOptions } from '../lib/index.js'

function hasCode(code) {
  return error => error instanceof SpeechSynthesisError && error.code === code
}

function pcmBytes(samples) {
  const data = Buffer.alloc(samples.length * 2)
  for (let index = 0; index < samples.length; index += 1) data.writeInt16LE(samples[index], index * 2)
  return data
}

function wavChunk(id, payload) {
  const header = Buffer.alloc(8)
  header.write(id, 0, 'ascii')
  header.writeUInt32LE(payload.length, 4)
  const padded = payload.length % 2 === 1 ? Buffer.concat([payload, Buffer.alloc(1)]) : payload
  return Buffer.concat([header, padded])
}

function makeWav(samples, options = {}) {
  const { sampleRate = 24000, channels = 1, bitsPerSample = 16, formatTag = 1, extraChunk = false } = options
  const data = Buffer.alloc(samples.length * 2)
  for (let index = 0; index < samples.length; index += 1) data.writeInt16LE(samples[index], index * 2)
  const format = Buffer.alloc(16)
  format.writeUInt16LE(formatTag, 0)
  format.writeUInt16LE(channels, 2)
  format.writeUInt32LE(sampleRate, 4)
  format.writeUInt32LE(sampleRate * channels * 2, 8)
  format.writeUInt16LE(channels * 2, 12)
  format.writeUInt16LE(bitsPerSample, 14)
  const chunks = [wavChunk('fmt ', format)]
  if (extraChunk) chunks.push(wavChunk('LIST', Buffer.from('abc', 'ascii')))
  chunks.push(wavChunk('data', data))
  const body = Buffer.concat(chunks)
  const riff = Buffer.alloc(12)
  riff.write('RIFF', 0, 'ascii')
  riff.writeUInt32LE(4 + body.length, 4)
  riff.write('WAVE', 8, 'ascii')
  return { wav: Buffer.concat([riff, body]), data }
}

async function collectAudio(ctx, spec, signal = AbortSignal.timeout(5000)) {
  const chunks = []
  for await (const chunk of ctx.textToSpeech.synthesize(spec, signal)) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks)
}

async function drainSynthesis(ctx, spec, signal) {
  for await (const chunk of ctx.textToSpeech.synthesize(spec, signal)) void chunk
}

describe('voice-output-custom module surface', () => {
  it('exposes the plugin entry points and Config defaults', () => {
    assert.equal(customPlugin.name, 'voice-output-custom')
    assert.deepEqual([...customPlugin.inject], ['textToSpeech'])
    assert.equal(typeof customPlugin.apply, 'function')
    assert.equal(typeof customPlugin.Config, 'function')
    assert.equal(typeof resolveEndpoint, 'function')
    assert.equal(typeof resolveOptions, 'function')
    assert.equal(typeof decodeWavToPcm, 'function')

    const config = Config({})
    assert.equal(config.providerId, 'openai-tts')
    assert.equal(config.displayName, 'Custom TTS (OpenAI)')
    assert.equal(config.location, 'cloud')
    assert.equal(config.baseUrl, '')
    assert.equal(config.endpointPath, '/audio/speech')
    assert.equal(config.apiKey, '')
    assert.equal(config.apiKeyEnv, 'DSH_TTS_API_KEY')
    assert.equal(config.model, 'tts-1')
    assert.deepEqual(config.voices, ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'])
    assert.equal(config.responseFormat, 'pcm')
    assert.equal(config.sampleRate, 24000)
    assert.equal(config.speed, undefined)
    assert.equal(config.instructions, undefined)
    assert.deepEqual(config.headers, {})
    assert.equal(config.timeoutMs, 60000)
    assert.equal(config.maxCharacters, 4096)
    assert.equal(config.maxResponseBytes, 33554432)
  })

  it('validates bounded Config fields', () => {
    assert.equal(Config({ speed: 0.25 }).speed, 0.25)
    assert.equal(Config({ speed: 4 }).speed, 4)
    assert.throws(() => Config({ speed: 0.2 }))
    assert.throws(() => Config({ speed: 4.5 }))
    assert.throws(() => Config({ responseFormat: 'mp3' }))
    assert.throws(() => Config({ location: 'local' }))
    assert.throws(() => Config({ sampleRate: 1000 }))
  })
})

describe('resolveEndpoint', () => {
  it('appends the endpoint path to base URLs and normalizes trailing slashes', () => {
    assert.deepEqual(
      resolveEndpoint('https://api.example.com/v1', '/audio/speech'),
      { endpoint: 'https://api.example.com/v1/audio/speech' },
    )
    assert.deepEqual(
      resolveEndpoint('http://127.0.0.1:8000/v1/', '/audio/speech'),
      { endpoint: 'http://127.0.0.1:8000/v1/audio/speech' },
    )
    assert.deepEqual(
      resolveEndpoint('http://127.0.0.1:8000/', '/audio/speech'),
      { endpoint: 'http://127.0.0.1:8000/audio/speech' },
    )
  })

  it('keeps a full endpoint URL that already ends with endpointPath', () => {
    assert.deepEqual(
      resolveEndpoint('https://api.example.com/custom/audio/speech', '/audio/speech'),
      { endpoint: 'https://api.example.com/custom/audio/speech' },
    )
  })

  it('rejects a missing base URL', () => {
    const blank = resolveEndpoint('', '/audio/speech')
    assert.equal(blank.endpoint, undefined)
    assert.match(blank.error, /baseUrl is not configured/u)
    assert.match(blank.error, /DSH_TTS_BASE_URL/u)
    const whitespace = resolveEndpoint('   ', '/audio/speech')
    assert.equal(whitespace.endpoint, undefined)
    assert.match(whitespace.error, /baseUrl is not configured/u)
  })

  it('rejects invalid, non-http, and credential-bearing URLs', () => {
    const invalid = resolveEndpoint('not a url', '/audio/speech')
    assert.equal(invalid.endpoint, undefined)
    assert.match(invalid.error, /valid http:\/\/ or https:\/\/ URL/u)

    const nonHttp = resolveEndpoint('file:///tmp/tts', '/audio/speech')
    assert.equal(nonHttp.endpoint, undefined)
    assert.match(nonHttp.error, /must use http:\/\/ or https:\/\//u)

    const credentials = resolveEndpoint('http://user:inline-credential@127.0.0.1:8000/v1', '/audio/speech')
    assert.equal(credentials.endpoint, undefined)
    assert.match(credentials.error, /must not embed credentials/u)
    assert.ok(!credentials.error.includes('inline-credential'))
  })
})

describe('resolveOptions', () => {
  it('uses environment fallbacks for base URL, API key, and the default model', () => {
    const resolved = resolveOptions(Config({}), {
      DSH_TTS_BASE_URL: 'https://api.example.com/v1',
      DSH_TTS_API_KEY: 'sk-isolated-env-key',
      DSH_TTS_MODEL: 'tts-1-hd',
    })
    assert.equal(resolved.endpoint, 'https://api.example.com/v1/audio/speech')
    assert.equal(resolved.apiKey, 'sk-isolated-env-key')
    assert.equal(resolved.model, 'tts-1-hd')
    assert.equal(resolved.configError, undefined)
    assert.equal(resolved.providerId, 'openai-tts')
    assert.equal(resolved.displayName, 'Custom TTS (OpenAI)')
    assert.equal(resolved.location, 'cloud')
    assert.deepEqual([...resolved.voices], ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'])
  })

  it('reads the API key from the configured apiKeyEnv variable name', () => {
    const resolved = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      apiKeyEnv: 'CUSTOM_TTS_TOKEN',
    }), { CUSTOM_TTS_TOKEN: 'sk-isolated-custom-env' })
    assert.equal(resolved.apiKey, 'sk-isolated-custom-env')
    assert.equal(resolved.configError, undefined)
  })

  it('applies DSH_TTS_MODEL only to the default tts-1 model', () => {
    const env = { DSH_TTS_BASE_URL: 'https://api.example.com/v1', DSH_TTS_MODEL: 'tts-1-hd' }
    assert.equal(resolveOptions(Config({ model: 'tts-1' }), env).model, 'tts-1-hd')
    assert.equal(resolveOptions(Config({ model: 'custom-tts-model' }), env).model, 'custom-tts-model')
    assert.equal(resolveOptions(Config({ model: 'tts-1' }), {
      DSH_TTS_BASE_URL: 'https://api.example.com/v1',
      DSH_TTS_MODEL: '   ',
    }).model, 'tts-1')
    assert.equal(resolveOptions(Config({}), {
      DSH_TTS_BASE_URL: 'https://api.example.com/v1',
    }).model, 'tts-1')
  })

  it('filters content-type and empty header names while preserving other headers', () => {
    const resolved = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      headers: {
        'Content-Type': 'audio/mpeg',
        'CONTENT-TYPE': 'text/plain',
        'X-Trace': 'trace-1',
        '': 'dropped',
      },
    }), {})
    assert.deepEqual(resolved.headers, { 'X-Trace': 'trace-1' })
  })

  it('trims and dedupes voices and reports an empty list as a config error', () => {
    const normalized = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      voices: [' alloy ', 'echo', 'alloy', 'echo ', '   '],
    }), {})
    assert.deepEqual([...normalized.voices], ['alloy', 'echo'])
    assert.equal(normalized.configError, undefined)

    const empty = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      voices: [],
    }), {})
    assert.deepEqual([...empty.voices], [])
    assert.equal(empty.configError, 'Custom TTS voices must contain at least one non-empty voice id.')
  })

  it('reports baseUrl configuration errors before voice errors', () => {
    const missing = resolveOptions(Config({ voices: [] }), {})
    assert.equal(missing.endpoint, undefined)
    assert.match(missing.configError, /baseUrl is not configured/u)

    const invalid = resolveOptions(Config({ baseUrl: 'not-a-url', voices: [] }), {})
    assert.match(invalid.configError, /valid http:\/\/ or https:\/\/ URL/u)

    const credentials = resolveOptions(Config({
      baseUrl: 'http://user:inline-test-credential@127.0.0.1:8000/v1',
      voices: [],
    }), {})
    assert.match(credentials.configError, /must not embed credentials/u)
  })

  it('normalizes optional instructions and speed and leaves an absent apiKey undefined', () => {
    const configured = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-isolated-config-key',
      instructions: '  Speak with warmth  ',
      speed: 1.25,
      responseFormat: 'wav',
      sampleRate: 16000,
      timeoutMs: 1234,
      maxCharacters: 500,
      maxResponseBytes: 2048,
    }), {})
    assert.equal(configured.instructions, 'Speak with warmth')
    assert.equal(configured.speed, 1.25)
    assert.equal(configured.apiKey, 'sk-isolated-config-key')
    assert.equal(configured.responseFormat, 'wav')
    assert.equal(configured.sampleRate, 16000)
    assert.equal(configured.timeoutMs, 1234)
    assert.equal(configured.maxCharacters, 500)
    assert.equal(configured.maxResponseBytes, 2048)

    const defaults = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      instructions: '   ',
    }), {})
    assert.equal(defaults.instructions, undefined)
    assert.equal(defaults.speed, undefined)
    assert.equal(defaults.apiKey, undefined)
    assert.equal(defaults.responseFormat, 'pcm')
    assert.equal(defaults.sampleRate, 24000)
    assert.equal(defaults.timeoutMs, 60000)
    assert.equal(defaults.maxCharacters, 4096)
    assert.equal(defaults.maxResponseBytes, 33554432)
  })

  it('treats a blank configured or environment API key as absent', () => {
    const resolved = resolveOptions(Config({
      baseUrl: 'https://api.example.com/v1',
      apiKey: '   ',
    }), { DSH_TTS_API_KEY: '   ' })
    assert.equal(resolved.apiKey, undefined)
    assert.equal(resolved.configError, undefined)
  })
})

describe('decodeWavToPcm', () => {
  it('returns identical headerless PCM for a same-rate mono WAV and skips extra chunks', () => {
    const samples = [0, 1, -1, 32767, -32768, 1234, -2345]
    const plain = makeWav(samples, { sampleRate: 24000, channels: 1 })
    assert.deepEqual(Buffer.from(decodeWavToPcm(plain.wav, 24000)), pcmBytes(samples))
    const withExtra = makeWav(samples, { sampleRate: 24000, channels: 1, extraChunk: true })
    assert.deepEqual(Buffer.from(decodeWavToPcm(withExtra.wav, 24000)), pcmBytes(samples))
  })

  it('returns an empty buffer for a valid WAV with no samples', () => {
    const { wav } = makeWav([], { sampleRate: 24000, channels: 1 })
    assert.equal(decodeWavToPcm(wav, 24000).byteLength, 0)
  })

  it('downmixes 48 kHz stereo to 24 kHz mono with rounded averages', () => {
    const frames = [
      [101, 100],
      [10, 20],
      [-100, -101],
      [30, 40],
      [1000, -1000],
      [50, 50],
      [32767, 32767],
      [-32767, -32767],
    ]
    const { wav } = makeWav(frames.flat(), { sampleRate: 48000, channels: 2 })
    const pcm = decodeWavToPcm(wav, 24000)
    assert.deepEqual(Buffer.from(pcm), pcmBytes([101, -100, 0, 32767]))
  })

  it('linearly resamples mono audio to the target sample rate', () => {
    const { wav } = makeWav([0, 3000, 6000, 9000], { sampleRate: 32000, channels: 1 })
    const pcm = decodeWavToPcm(wav, 24000)
    assert.deepEqual(Buffer.from(pcm), pcmBytes([0, 4000, 8000]))
  })

  it('throws SpeechSynthesisError service-error for invalid or unsupported WAV input', () => {
    assert.throws(() => decodeWavToPcm(Buffer.from('not-a-wav'), 24000), hasCode('service-error'))
    assert.throws(() => decodeWavToPcm(Buffer.from('RIFF'), 24000), hasCode('service-error'))

    const floatWav = makeWav([0, 1000], { sampleRate: 24000, channels: 1, formatTag: 3 }).wav
    assert.throws(() => decodeWavToPcm(floatWav, 24000), hasCode('service-error'))

    const eightBit = makeWav([0, 1000], { sampleRate: 24000, channels: 1, bitsPerSample: 8 }).wav
    assert.throws(() => decodeWavToPcm(eightBit, 24000), hasCode('service-error'))

    const threeChannel = makeWav([0, 1000, 0], { sampleRate: 24000, channels: 3 }).wav
    assert.throws(() => decodeWavToPcm(threeChannel, 24000), hasCode('service-error'))
  })
})

describe('voice-output-custom plugin integration', () => {
  let server
  let baseUrl
  let handler
  let lastRequest
  let requestCount = 0
  const stalledResponses = new Set()

  before(async () => {
    server = http.createServer(async (req, res) => {
      try {
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        const body = Buffer.concat(chunks)
        requestCount += 1
        let json
        try {
          json = JSON.parse(body.toString('utf8'))
        } catch {
          json = undefined
        }
        lastRequest = { method: req.method, url: req.url, headers: req.headers, body, json }
        await handler(req, res)
      } catch {
        res.destroy()
      }
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'
  })

  beforeEach(() => {
    lastRequest = undefined
    requestCount = 0
    handler = (_req, res) => {
      res.writeHead(500, { 'content-type': 'text/plain' })
      res.end('no handler configured')
    }
  })

  afterEach(() => {
    for (const response of stalledResponses) response.destroy()
    stalledResponses.clear()
  })

  after(async () => {
    for (const response of stalledResponses) response.destroy()
    stalledResponses.clear()
    server.closeAllConnections?.()
    await new Promise(resolve => server.close(resolve))
  })

  async function withHarness(overrides, run, options = {}) {
    const saved = new Map()
    const keys = ['DSH_TTS_BASE_URL', 'DSH_TTS_API_KEY', 'DSH_TTS_MODEL', ...Object.keys(options.env ?? {})]
    for (const key of keys) {
      if (saved.has(key)) continue
      saved.set(key, process.env[key])
      const value = options.env?.[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    try {
      const config = customPlugin.Config(overrides)
      const ctx = new Context()
      const ttsFiber = await ctx.plugin(TextToSpeech, { defaultProvider: config.providerId })
      const pluginFiber = await ctx.plugin(customPlugin, config)
      try {
        await run(ctx, config)
      } finally {
        await pluginFiber.dispose()
        await ttsFiber.dispose()
      }
    } finally {
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    }
  }

  it('registers a ready provider and round-trips raw PCM with JSON request fields', async () => {
    const pcmChunks = [Buffer.from([0x01, 0x02, 0x03, 0x04]), Buffer.from([0x05, 0x06]), Buffer.from([0x07, 0x08, 0x09])]
    const expectedAudio = Buffer.concat(pcmChunks)
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      for (const chunk of pcmChunks) res.write(chunk)
      res.end()
    }
    const text = 'Hello from the isolated speech synthesis test'

    await withHarness({ baseUrl, apiKey: 'sk-isolated-tts-test', model: 'tts-1' }, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.selected, 'openai-tts')
      assert.equal(snapshot.providers.length, 1)
      const provider = snapshot.providers[0]
      assert.equal(provider.id, 'openai-tts')
      assert.equal(provider.name, 'Custom TTS (OpenAI)')
      assert.equal(provider.location, 'cloud')
      assert.deepEqual(provider.audio, { encoding: 'pcm-s16le', sampleRate: 24000 })
      assert.equal(provider.maxCharacters, 4096)
      assert.deepEqual([...provider.voices], ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'])
      assert.equal(provider.voice, 'alloy')
      assert.equal(provider.availability.phase, 'ready')
      assert.equal(provider.availability.message, undefined)

      const spec = ctx.textToSpeech.resolve({ text })
      assert.equal(spec.voice, 'alloy')
      const audio = await collectAudio(ctx, spec)
      assert.deepEqual(audio, expectedAudio)

      assert.equal(requestCount, 1)
      assert.equal(lastRequest.method, 'POST')
      assert.equal(lastRequest.url, '/v1/audio/speech')
      assert.equal(lastRequest.headers.authorization, 'Bearer sk-isolated-tts-test')
      assert.match(lastRequest.headers['content-type'] ?? '', /^application\/json\b/iu)
      assert.deepEqual(lastRequest.json, {
        model: 'tts-1',
        input: text,
        voice: 'alloy',
        response_format: 'pcm',
      })
    })
  })

  it('includes optional speed and instructions only when configured', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end(Buffer.from([0x11, 0x22]))
    }
    const text = 'Speak this at a measured pace'

    await withHarness({
      baseUrl,
      apiKey: 'sk-isolated-tts-test',
      speed: 1.25,
      instructions: '  Speak clearly  ',
      headers: { 'Content-Type': 'text/plain', 'X-Trace': 'trace-7' },
    }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text })
      const audio = await collectAudio(ctx, spec)
      assert.deepEqual(audio, Buffer.from([0x11, 0x22]))

      assert.equal(lastRequest.headers.authorization, 'Bearer sk-isolated-tts-test')
      assert.equal(lastRequest.headers['x-trace'], 'trace-7')
      assert.match(lastRequest.headers['content-type'] ?? '', /^application\/json\b/iu)
      assert.deepEqual(lastRequest.json, {
        model: 'tts-1',
        input: text,
        voice: 'alloy',
        response_format: 'pcm',
        speed: 1.25,
        instructions: 'Speak clearly',
      })
    })
  })

  it('omits Authorization when no api key is available', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end(Buffer.from([0x31, 0x32]))
    }
    await withHarness({ baseUrl }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'no key configured' })
      assert.deepEqual(await collectAudio(ctx, spec), Buffer.from([0x31, 0x32]))
      assert.equal(lastRequest.headers.authorization, undefined)
      assert.deepEqual(lastRequest.json, {
        model: 'tts-1',
        input: 'no key configured',
        voice: 'alloy',
        response_format: 'pcm',
      })
    })
  })

  it('preserves a user-supplied Authorization header instead of adding a bearer token', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end(Buffer.from([0x41]))
    }
    await withHarness({
      baseUrl,
      apiKey: 'sk-isolated-tts-test',
      headers: {
        Authorization: 'Basic ZHVtbXk6ZHVtbXk=',
        'Content-Type': 'audio/mpeg',
        'X-Trace': 'trace-1',
        '': 'dropped',
      },
    }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'custom authorization' })
      assert.deepEqual(await collectAudio(ctx, spec), Buffer.from([0x41]))
      assert.equal(lastRequest.headers.authorization, 'Basic ZHVtbXk6ZHVtbXk=')
      assert.equal(lastRequest.headers['x-trace'], 'trace-1')
      assert.match(lastRequest.headers['content-type'] ?? '', /^application\/json\b/iu)
    })
  })

  it('registers a custom provider id, display name, location, and normalized voices', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end(Buffer.from([0x51, 0x52]))
    }
    await withHarness({
      providerId: 'lab-tts',
      displayName: 'Lab TTS',
      location: 'host-local',
      baseUrl,
      apiKey: 'sk-isolated-tts-test',
      model: 'lab-model',
      voices: [' alpha ', 'beta', 'alpha'],
    }, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.selected, 'lab-tts')
      assert.equal(snapshot.providers.length, 1)
      const provider = snapshot.providers[0]
      assert.equal(provider.id, 'lab-tts')
      assert.equal(provider.name, 'Lab TTS')
      assert.equal(provider.location, 'host-local')
      assert.equal(provider.audio.encoding, 'pcm-s16le')
      assert.equal(provider.audio.sampleRate, 24000)
      assert.deepEqual([...provider.voices], ['alpha', 'beta'])
      assert.equal(provider.voice, 'alpha')
      assert.equal(provider.availability.phase, 'ready')

      const defaultSpec = ctx.textToSpeech.resolve({ text: 'default voice' })
      assert.equal(defaultSpec.voice, 'alpha')
      await collectAudio(ctx, defaultSpec)
      assert.equal(lastRequest.json.voice, 'alpha')
      assert.equal(lastRequest.json.model, 'lab-model')
      assert.equal(lastRequest.url, '/v1/audio/speech')

      const explicitSpec = ctx.textToSpeech.resolve({ text: 'explicit voice', voice: 'beta' })
      assert.equal(explicitSpec.voice, 'beta')
      await collectAudio(ctx, explicitSpec)
      assert.equal(lastRequest.json.voice, 'beta')
      assert.equal(lastRequest.json.input, 'explicit voice')
    })
  })

  it('uses environment fallbacks when config leaves endpoint, key, and model blank', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end(Buffer.from([0x61, 0x62]))
    }
    await withHarness({}, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.providers[0].availability.phase, 'ready')
      const spec = ctx.textToSpeech.resolve({ text: 'env fallback text' })
      assert.deepEqual(await collectAudio(ctx, spec), Buffer.from([0x61, 0x62]))
      assert.equal(lastRequest.url, '/v1/audio/speech')
      assert.equal(lastRequest.headers.authorization, 'Bearer sk-isolated-env-key')
      assert.equal(lastRequest.json.model, 'tts-1-hd')
      assert.equal(lastRequest.json.input, 'env fallback text')
    }, {
      env: {
        DSH_TTS_BASE_URL: baseUrl,
        DSH_TTS_API_KEY: 'sk-isolated-env-key',
        DSH_TTS_MODEL: 'tts-1-hd',
      },
    })
  })

  it('reports failed availability with the baseUrl diagnostic when baseUrl is missing', async () => {
    await withHarness({}, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.providers.length, 1)
      const provider = snapshot.providers[0]
      assert.equal(provider.id, 'openai-tts')
      assert.equal(provider.availability.phase, 'failed')
      assert.match(provider.availability.message, /baseUrl/u)
      assert.equal(provider.voice, 'alloy')

      const spec = ctx.textToSpeech.resolve({ text: 'missing endpoint' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(1000)),
        error => error instanceof SpeechSynthesisError
          && error.code === 'service-unavailable'
          && /baseUrl/u.test(error.message),
      )
    })
  })

  it('registers a failed provider with non-empty fallback voices when configured voices are empty', async () => {
    await withHarness({ baseUrl, voices: [] }, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.providers.length, 1)
      const provider = snapshot.providers[0]
      assert.equal(provider.id, 'openai-tts')
      assert.equal(provider.availability.phase, 'failed')
      assert.match(provider.availability.message, /voice/iu)
      assert.ok(provider.voices.length > 0)
      assert.ok(provider.voices.every(voice => typeof voice === 'string' && voice.trim() !== ''))
      assert.equal(provider.voice, provider.voices[0])

      const spec = ctx.textToSpeech.resolve({ text: 'empty voices' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(1000)),
        hasCode('service-unavailable'),
      )
      assert.equal(requestCount, 0)
      assert.equal(lastRequest, undefined)
    })
  })

  it('registers a failed provider with non-empty fallback voices when configured voices are blank', async () => {
    await withHarness({ baseUrl, voices: [' ', ''] }, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.providers.length, 1)
      const provider = snapshot.providers[0]
      assert.equal(provider.id, 'openai-tts')
      assert.equal(provider.availability.phase, 'failed')
      assert.match(provider.availability.message, /voice/iu)
      assert.ok(provider.voices.length > 0)
      assert.ok(provider.voices.every(voice => typeof voice === 'string' && voice.trim() !== ''))
      assert.equal(provider.voice, provider.voices[0])

      const spec = ctx.textToSpeech.resolve({ text: 'blank voices' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(1000)),
        hasCode('service-unavailable'),
      )
      assert.equal(requestCount, 0)
      assert.equal(lastRequest, undefined)
    })
  })

  it('maps HTTP error statuses to SpeechSynthesisError codes without retrying', async () => {
    const cases = [
      [400, 'text-rejected'],
      [413, 'text-rejected'],
      [415, 'text-rejected'],
      [422, 'text-rejected'],
      [401, 'api-key-invalid'],
      [403, 'api-key-invalid'],
      [402, 'quota-exceeded'],
      [404, 'service-unavailable'],
      [408, 'timeout'],
      [504, 'timeout'],
      [429, 'rate-limited'],
      [503, 'rate-limited'],
      [500, 'service-error'],
      [409, 'service-error'],
      [418, 'service-error'],
    ]
    for (const [status, expectedCode] of cases) {
      handler = (_req, res) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'status ' + status } }))
      }
      await withHarness({ baseUrl, apiKey: 'sk-isolated-tts-test' }, async (ctx) => {
        requestCount = 0
        const spec = ctx.textToSpeech.resolve({ text: 'status ' + status })
        await assert.rejects(
          () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
          error => {
            assert.ok(error instanceof SpeechSynthesisError, 'expected SpeechSynthesisError, got ' + String(error))
            assert.equal(error.code, expectedCode)
            assert.ok(!error.message.includes('sk-isolated-tts-test'))
            return true
          },
        )
        assert.equal(requestCount, 1)
      })
    }
  })

  it('classifies a 200 JSON error payload as service-error', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'model is temporarily unavailable' } }))
    }
    await withHarness({ baseUrl, apiKey: 'sk-isolated-tts-test' }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'json error body' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        error => {
          assert.ok(error instanceof SpeechSynthesisError)
          assert.equal(error.code, 'service-error')
          assert.match(error.message, /HTTP 200/u)
          assert.ok(!error.message.includes('sk-isolated-tts-test'))
          return true
        },
      )
      assert.equal(requestCount, 1)
    })
  })

  it('classifies an empty audio response as service-error', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.end()
    }
    await withHarness({ baseUrl }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'empty audio' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        error => error instanceof SpeechSynthesisError
          && error.code === 'service-error'
          && /no audio/iu.test(error.message),
      )
    })
  })

  it('rejects responses that exceed maxResponseBytes', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.write(Buffer.alloc(48, 1))
      res.end(Buffer.alloc(48, 2))
    }
    await withHarness({ baseUrl, maxResponseBytes: 64 }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'oversize audio' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        error => error instanceof SpeechSynthesisError
          && error.code === 'service-error'
          && /64/u.test(error.message),
      )
    })
  })

  it('rejects an unsupported PCM media type as service-error', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/mpeg' })
      res.end(Buffer.from('ID3 fake mpeg payload'))
    }
    await withHarness({ baseUrl }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'unsupported media type' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        error => error instanceof SpeechSynthesisError
          && error.code === 'service-error'
          && /unsupported/iu.test(error.message)
          && /audio\/mpeg/u.test(error.message),
      )
    })
  })

  it('classifies an interrupted response body as service-error', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/pcm', 'content-length': '1024' })
      res.write(Buffer.from([0x01, 0x02, 0x03, 0x04]), () => res.socket?.end())
    }
    await withHarness({ baseUrl, timeoutMs: 500 }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'truncated body' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(3000)),
        hasCode('service-error'),
      )
    })
  })

  it('classifies a network failure as service-unavailable', async () => {
    const probe = http.createServer()
    await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
    const port = probe.address().port
    await new Promise(resolve => probe.close(resolve))
    await withHarness({ baseUrl: 'http://127.0.0.1:' + port + '/v1', timeoutMs: 2000 }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'unreachable endpoint' })
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(3000)),
        hasCode('service-unavailable'),
      )
    })
  })

  it('synthesizes a wav response by decoding, downmixing, and resampling to sampleRate', async () => {
    const frames = [
      [101, 100],
      [10, 20],
      [-100, -101],
      [30, 40],
      [1000, -1000],
      [50, 50],
      [32767, 32767],
      [-32767, -32767],
    ]
    const { wav } = makeWav(frames.flat(), { sampleRate: 48000, channels: 2 })
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'audio/wav' })
      res.end(wav)
    }
    await withHarness({ baseUrl, responseFormat: 'wav', sampleRate: 24000 }, async (ctx) => {
      const snapshot = ctx.textToSpeech.snapshot()
      assert.equal(snapshot.providers[0].audio.sampleRate, 24000)
      assert.equal(snapshot.providers[0].audio.encoding, 'pcm-s16le')
      const spec = ctx.textToSpeech.resolve({ text: 'wav roundtrip' })
      const audio = await collectAudio(ctx, spec)
      assert.deepEqual(audio, pcmBytes([101, -100, 0, 32767]))
      assert.equal(lastRequest.url, '/v1/audio/speech')
      assert.equal(lastRequest.json.response_format, 'wav')
      assert.equal(lastRequest.json.model, 'tts-1')
      assert.equal(lastRequest.json.voice, 'alloy')
    })
  })

  it('rejects with timeout when the response headers stall past timeoutMs', async () => {
    handler = (_req, res) => {
      stalledResponses.add(res)
    }
    await withHarness({ baseUrl, timeoutMs: 40 }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'no response headers' })
      const started = performance.now()
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        hasCode('timeout'),
      )
      assert.ok(performance.now() - started < 1500)
    })
  })

  it('rejects with timeout when the response stream stalls past timeoutMs', async () => {
    handler = (_req, res) => {
      stalledResponses.add(res)
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.write(Buffer.from([0x71, 0x72, 0x73, 0x74]))
    }
    await withHarness({ baseUrl, timeoutMs: 40 }, async (ctx) => {
      const spec = ctx.textToSpeech.resolve({ text: 'stalled body' })
      const started = performance.now()
      await assert.rejects(
        () => drainSynthesis(ctx, spec, AbortSignal.timeout(2000)),
        error => error instanceof SpeechSynthesisError && error.code === 'timeout',
      )
      assert.ok(performance.now() - started < 1500)
    })
  })

  it('propagates the caller abort reason promptly', async () => {
    handler = (_req, res) => {
      stalledResponses.add(res)
      res.writeHead(200, { 'content-type': 'audio/pcm' })
      res.write(Buffer.from([0x81]))
    }
    await withHarness({ baseUrl, timeoutMs: 500 }, async (ctx) => {
      const controller = new AbortController()
      const reason = new Error('user cancelled')
      const spec = ctx.textToSpeech.resolve({ text: 'cancel this request' })
      const consume = drainSynthesis(ctx, spec, controller.signal)
      const timer = setTimeout(() => controller.abort(reason), 25)
      const started = performance.now()
      try {
        await assert.rejects(consume, error => error === reason)
      } finally {
        clearTimeout(timer)
      }
      assert.ok(performance.now() - started < 450)
    })
  })
})
