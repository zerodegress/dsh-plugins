import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXPECTED_DSH_HOME = path.join(ROOT_DIR, '.dsh')
const PROFILE_NAME = 'dev-voice-input'
const PROFILE_DIR = path.join(EXPECTED_DSH_HOME, 'profiles', PROFILE_NAME)
const VOICE_BUNDLE = '@deepseek-ai/dsh-experimental-voice-input-bundle'
const READ_ALOUD_BUNDLE = '@deepseek-ai/dsh-read-aloud-bundle'
const PLUGIN_NAME = '@zerodegress/dsh-voice-input-custom'
const PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'voice-input-custom')
const CUA_PLUGIN_NAME = '@zerodegress/dsh-cua-linux'
const CUA_PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'cua-linux')
const TTS_PLUGIN_NAME = '@zerodegress/dsh-voice-output-custom'
const TTS_PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'voice-output-custom')
const SYSTEM_ONE_PLUGIN_NAME = '@zerodegress/dsh-system-one'
const SYSTEM_ONE_PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'system-one')

/** Refuse to touch any DSH_HOME outside `<repo>/.dsh` to protect the user's global `~/.dsh`. */
function assertIsolatedDshHome() {
  const actual = path.resolve(process.env.DSH_HOME ?? '')
  if (actual !== EXPECTED_DSH_HOME) {
    throw new Error(
      `Refusing to run with DSH_HOME=${JSON.stringify(process.env.DSH_HOME)}; `
      + `expected repo-local ${EXPECTED_DSH_HOME}. Run via "mise run dsh:*" or set DSH_HOME=${EXPECTED_DSH_HOME}.`,
    )
  }
}

function dshEnv() {
  return { ...process.env, DSH_HOME: EXPECTED_DSH_HOME }
}

function runDsh(args, opts = {}) {
  return execFileSync('dsh', args, {
    cwd: ROOT_DIR,
    env: dshEnv(),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  })
}

function ensureProfileBundleOrder(pkgPath) {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  pkg.dsh = pkg.dsh ?? {}
  pkg.dsh.profile = pkg.dsh.profile ?? {}
  const bundles = Array.isArray(pkg.dsh.profile.bundles) ? [...pkg.dsh.profile.bundles] : []
  const localPlugins = new Set([READ_ALOUD_BUNDLE, VOICE_BUNDLE, PLUGIN_NAME, CUA_PLUGIN_NAME, TTS_PLUGIN_NAME, SYSTEM_ONE_PLUGIN_NAME])
  pkg.dsh.profile.bundles = [
    ...bundles.filter(name => !localPlugins.has(name)),
    READ_ALOUD_BUNDLE,
    VOICE_BUNDLE,
    PLUGIN_NAME,
    CUA_PLUGIN_NAME,
    TTS_PLUGIN_NAME,
    SYSTEM_ONE_PLUGIN_NAME,
  ]
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
}

function makeWav(durationSeconds = 0.25) {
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

function resolveConfigSchema(schema, packageName) {
  const defs = schema.$defs ?? {}
  const fromRef = (ref) => {
    if (typeof ref !== 'string' || !ref.startsWith('#/$defs/')) return undefined
    return defs[ref.slice('#/$defs/'.length)]
  }
  const entries = schema['x-cordis']?.entries
  if (Array.isArray(entries)) {
    const entry = entries.find(item => item?.name === packageName)
    const resolved = fromRef(entry?.configRef)
    if (resolved !== undefined) return resolved
  }
  const entryDef = defs.entry
  if (Array.isArray(entryDef?.allOf)) {
    const match = entryDef.allOf.find(item => item?.if?.properties?.name?.const === packageName)
    const resolved = fromRef(match?.then?.properties?.config?.anyOf?.[0]?.$ref)
    if (resolved !== undefined) return resolved
  }
  const legacy = entryDef?.anyOf ?? entryDef?.oneOf
  if (Array.isArray(legacy)) {
    return legacy.find(item => JSON.stringify(item).includes(packageName))
  }
  return undefined
}

function setup() {
  assertIsolatedDshHome()
  // Reset test profile cleanly from shipped web template so repeated runs stay deterministic.
  runDsh(['--profile', PROFILE_NAME, '--from-default-profile', 'web', '--dump-default-config'], { capture: true })
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${PLUGIN_DIR}`])
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${CUA_PLUGIN_DIR}`])
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${TTS_PLUGIN_DIR}`])
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${SYSTEM_ONE_PLUGIN_DIR}`])
  ensureProfileBundleOrder(path.join(PROFILE_DIR, 'package.json'))
  console.log(`Isolated DSH profile ready at ${PROFILE_DIR}`)
}

async function verifyInstalledRuntime() {
  // Resolve the plugin from the isolated profile directory and the host services from the active dsh install.
  const profileRequire = createRequire(path.join(PROFILE_DIR, 'package.json'))
  const pluginEntry = profileRequire.resolve(PLUGIN_NAME)
  assert.ok(pluginEntry.startsWith(PROFILE_DIR), `Expected plugin to resolve inside ${PROFILE_DIR}, got ${pluginEntry}`)
  const cuaPluginEntry = profileRequire.resolve(CUA_PLUGIN_NAME)
  assert.ok(cuaPluginEntry.startsWith(PROFILE_DIR), `Expected plugin to resolve inside ${PROFILE_DIR}, got ${cuaPluginEntry}`)
  const ttsPluginEntry = profileRequire.resolve(TTS_PLUGIN_NAME)
  assert.ok(ttsPluginEntry.startsWith(PROFILE_DIR), `Expected TTS plugin to resolve inside ${PROFILE_DIR}, got ${ttsPluginEntry}`)
  const systemOnePluginEntry = profileRequire.resolve(SYSTEM_ONE_PLUGIN_NAME)
  assert.ok(systemOnePluginEntry.startsWith(PROFILE_DIR), `Expected system-one plugin to resolve inside ${PROFILE_DIR}, got ${systemOnePluginEntry}`)

  const dshBin = execFileSync('which', ['dsh'], { encoding: 'utf8', env: dshEnv() }).trim()
  const dshNodeModules = path.dirname(path.dirname(dshBin))
  const hostCandidates = [
    path.join(dshNodeModules, '.mise', 'node_modules'),
    dshNodeModules,
    path.join(path.dirname(dshNodeModules), 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules'),
  ]
  const hostModuleRoot = hostCandidates.find(candidate =>
    existsSync(path.join(candidate, '@deepseek-ai', 'cordis', 'package.json'))
    && existsSync(path.join(candidate, '@deepseek-ai', 'dsh-experimental-speech-to-text', 'package.json')),
  )
  assert.ok(hostModuleRoot, `Could not locate DSH host runtime modules relative to ${dshBin}`)
  const ttsHostPkgPath = path.join(hostModuleRoot, '@deepseek-ai', 'dsh-text-to-speech', 'package.json')
  assert.ok(existsSync(ttsHostPkgPath), `Could not locate @deepseek-ai/dsh-text-to-speech under ${hostModuleRoot}`)
  const llmHostPkgPath = path.join(hostModuleRoot, '@deepseek-ai', 'dsh-llm', 'package.json')
  assert.ok(existsSync(llmHostPkgPath), `Could not locate @deepseek-ai/dsh-llm under ${hostModuleRoot}`)
  const appBootUrl = pathToFileURL(path.join(hostModuleRoot, '@deepseek-ai', 'dsh-app-boot', 'lib', 'index.js')).href
  const { evaluatePluginCompatibility, getDshRuntimeVersion } = await import(appBootUrl)
  for (const [label, entry] of [[PLUGIN_NAME, pluginEntry], [CUA_PLUGIN_NAME, cuaPluginEntry], [TTS_PLUGIN_NAME, ttsPluginEntry], [SYSTEM_ONE_PLUGIN_NAME, systemOnePluginEntry]]) {
    const manifest = JSON.parse(readFileSync(path.join(path.dirname(path.dirname(entry)), 'package.json'), 'utf8'))
    const compatIssue = evaluatePluginCompatibility(manifest)
    assert.equal(compatIssue, undefined, `Plugin ${label} incompatible with DSH ${getDshRuntimeVersion()}: ${JSON.stringify(compatIssue)}`)
  }
  console.log(`OK plugin compatibility verified against DSH ${getDshRuntimeVersion()}`)

  // Match DSH's profile loader behavior by resolving @deepseek-ai/* peers from the active host runtime.
  const hostRequire = createRequire(path.join(hostModuleRoot, '@deepseek-ai', 'cordis', 'package.json'))
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('@deepseek-ai/') && context.parentURL?.startsWith(pathToFileURL(PROFILE_DIR).href)) {
        const resolved = hostRequire.resolve(specifier)
        return { url: pathToFileURL(resolved).href, shortCircuit: true }
      }
      return nextResolve(specifier, context)
    },
  })

  const cordisPkgPath = path.join(hostModuleRoot, '@deepseek-ai', 'cordis', 'package.json')
  const cordisPkg = JSON.parse(readFileSync(cordisPkgPath, 'utf8'))
  const cordisMain = typeof cordisPkg.exports?.['.'] === 'object'
    ? cordisPkg.exports['.'].import ?? cordisPkg.exports['.'].default
    : cordisPkg.main ?? 'lib/index.js'
  const cordisUrl = pathToFileURL(path.join(path.dirname(cordisPkgPath), cordisMain)).href
  const sttPkgPath = path.join(hostModuleRoot, '@deepseek-ai', 'dsh-experimental-speech-to-text', 'package.json')
  const sttPkg = JSON.parse(readFileSync(sttPkgPath, 'utf8'))
  const sttEntry = pathToFileURL(path.join(path.dirname(sttPkgPath), sttPkg.main ?? 'lib/index.js')).href
  const ttsHostPkg = JSON.parse(readFileSync(ttsHostPkgPath, 'utf8'))
  const ttsHostEntry = pathToFileURL(path.join(path.dirname(ttsHostPkgPath), ttsHostPkg.main ?? 'lib/index.js')).href

  let server
  try {
    const { Context } = await import(cordisUrl)
    const { default: SpeechToText } = await import(sttEntry)
    const { default: TextToSpeech } = await import(ttsHostEntry)
    const pluginMod = await import(pathToFileURL(pluginEntry).href)
    const ttsPluginMod = await import(pathToFileURL(ttsPluginEntry).href)
    const cuaPluginMod = await import(pathToFileURL(cuaPluginEntry).href)
    const systemOnePluginMod = await import(pathToFileURL(systemOnePluginEntry).href)
    const { default: LlmRuntime, BlockAssembler } = await import(pathToFileURL(hostRequire.resolve('@deepseek-ai/dsh-llm')).href)
    assert.equal(cuaPluginMod.name, 'dsh-cua-linux')
    assert.ok(cuaPluginMod.inject.includes('computerUse'), 'cua-linux must inject computerUse')
    const cuaConfig = cuaPluginMod.Config({ agentPreset: 'ptc', blockSystemInput: false })
    assert.equal(cuaConfig.agentPreset, 'ptc')
    assert.equal(cuaConfig.blockSystemInput, false)
    assert.equal(typeof cuaConfig.timeoutMs, 'number')
    console.log('OK cua-linux plugin module and config schema verified')
    assert.equal(systemOnePluginMod.name, 'system-one')
    assert.deepEqual(systemOnePluginMod.inject, ['llm'])
    assert.equal(typeof systemOnePluginMod.apply, 'function')
    const systemOneDefaults = systemOnePluginMod.Config({})
    assert.equal(systemOneDefaults.baseUrl, '')
    assert.equal(systemOneDefaults.apiKey, '')
    assert.equal(systemOneDefaults.apiKeyEnv, 'DSH_SYSTEM_ONE_API_KEY')
    assert.equal(systemOneDefaults.model, '')
    assert.deepEqual(systemOneDefaults.headers, {})
    assert.equal(systemOneDefaults.timeoutMs, 60000)
    assert.equal(systemOneDefaults.maxResponseBytes, 1048576)
    assert.equal(systemOneDefaults.longContext, false)
    assert.equal(systemOneDefaults.advertiseModel, false)
    assert.equal(systemOneDefaults.allowThreshold, 0.9)
    assert.equal(systemOneDefaults.denyThreshold, 0.5)
    console.log('OK system-one plugin module and config defaults verified')

    let receivedAuth = ''
    let receivedPath = ''
    let ttsReceivedMethod = ''
    let ttsReceivedPath = ''
    let ttsReceivedAuth = ''
    let ttsRequest
    let systemOneRequest
    let systemOneAuth = ''
    let systemOnePath = ''
    let systemOneUserAgent = ''
    let systemOneLongContext
    const ttsAudioChunks = [
      Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]),
      Buffer.from([0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f]),
    ]
    const ttsExpectedAudio = Buffer.concat(ttsAudioChunks)
    server = http.createServer(async (req, res) => {
      const requestChunks = []
      for await (const chunk of req) requestChunks.push(chunk)
      const requestBody = Buffer.concat(requestChunks)
      receivedAuth = req.headers.authorization ?? ''
      receivedPath = req.url ?? ''
      if (receivedPath === '/v1/audio/speech') {
        ttsReceivedMethod = req.method ?? ''
        ttsReceivedPath = receivedPath
        ttsReceivedAuth = receivedAuth
        try {
          ttsRequest = JSON.parse(requestBody.toString('utf8'))
        } catch {
          ttsRequest = undefined
        }
        res.writeHead(200, { 'content-type': 'audio/pcm' })
        res.write(ttsAudioChunks[0])
        await new Promise(resolve => setTimeout(resolve, 5))
        res.write(ttsAudioChunks[1])
        res.end()
        return
      }
      if (receivedPath === '/v1/systemone') {
        systemOneAuth = req.headers.authorization ?? ''
        systemOnePath = receivedPath
        systemOneUserAgent = req.headers['user-agent'] ?? ''
        systemOneLongContext = req.headers['typesafe-danger-zone-long-context']
        try {
          systemOneRequest = JSON.parse(requestBody.toString('utf8'))
        } catch {
          systemOneRequest = undefined
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({
          answers: {
            risk: { type: 'choice', choice: 'low', confidence: 0.95, probabilities: { low: 0.95, medium: 0.04, high: 0.01 } },
            authorization: { type: 'noul', noul: 0.96 },
            exfiltration: { type: 'noul', noul: 0.02 },
          },
          usage: { input_tokens: 12, output_tokens: 3 },
        }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ text: 'dsh 隔离测试成功', duration: 0.25 }))
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))

    const address = server.address()
    const baseUrl = `http://127.0.0.1:${address.port}/v1`
    const ctx = new Context()
    const sttFiber = await ctx.plugin(SpeechToText, {
      defaultProvider: 'auto',
      autoOrder: ['openai-compatible-asr'],
      language: 'auto',
    })
    const pluginFiber = await ctx.plugin(pluginMod, pluginMod.Config({
      baseUrl,
      apiKey: 'sk-isolated-test',
      model: 'whisper-1',
    }))
    try {
      const snapshot = ctx.speechToText.snapshot()
      const provider = snapshot.providers.find(item => item.id === 'openai-compatible-asr')
      assert.ok(provider, 'openai-compatible-asr provider should be registered')
      assert.equal(provider.preparation.phase, 'ready')

      const spec = ctx.speechToText.resolve({ audio: makeWav(0.25), language: 'zh' })
      const result = await ctx.speechToText.transcribe(spec, AbortSignal.timeout(5000))
      assert.equal(result.text, 'dsh 隔离测试成功')
      assert.equal(result.audioSeconds, 0.25)
      assert.equal(receivedPath, '/v1/audio/transcriptions')
      assert.equal(receivedAuth, 'Bearer sk-isolated-test')
    } finally {
      await pluginFiber.dispose()
      await sttFiber.dispose()
    }

    const ttsCtx = new Context()
    const ttsFiber = await ttsCtx.plugin(TextToSpeech, { defaultProvider: 'openai-tts' })
    const ttsPluginFiber = await ttsCtx.plugin(ttsPluginMod, ttsPluginMod.Config({
      baseUrl,
      apiKey: 'sk-isolated-tts-test',
      model: 'tts-isolated-test',
    }))
    try {
      const snapshot = ttsCtx.textToSpeech.snapshot()
      const provider = snapshot.providers.find(item => item.id === 'openai-tts')
      assert.ok(provider, 'openai-tts provider should be registered')
      assert.equal(provider.availability.phase, 'ready')
      assert.equal(provider.audio.encoding, 'pcm-s16le')
      assert.ok(Number.isFinite(provider.audio.sampleRate) && provider.audio.sampleRate > 0)
      assert.ok(provider.voices.length > 0, 'openai-tts provider should expose voices')
      const ttsText = 'dsh 隔离朗读测试'
      const ttsSpec = ttsCtx.textToSpeech.resolve({ text: ttsText })
      assert.equal(ttsSpec.voice, provider.voices[0])
      const ttsChunks = []
      for await (const chunk of ttsCtx.textToSpeech.synthesize(ttsSpec, AbortSignal.timeout(5000))) {
        ttsChunks.push(Buffer.from(chunk))
      }
      assert.deepEqual(Buffer.concat(ttsChunks), ttsExpectedAudio)
      assert.equal(ttsReceivedMethod, 'POST')
      assert.equal(ttsReceivedPath, '/v1/audio/speech')
      assert.equal(ttsReceivedAuth, 'Bearer sk-isolated-tts-test')
      assert.ok(ttsRequest, 'TTS request body must be JSON')
      assert.equal(ttsRequest.model, 'tts-isolated-test')
      assert.equal(ttsRequest.input, ttsText)
      assert.equal(ttsRequest.voice, ttsSpec.voice)
      assert.equal(ttsRequest.response_format, 'pcm')
    } finally {
      await ttsPluginFiber.dispose()
      await ttsFiber.dispose()
    }
    console.log('OK installed profile runtime synthesis verified')

    const reviewPolicy = 'REVIEW_POLICY\nCall the verdict tool once for every pending tool call.'
    const reviewTranscript = [
      '<dsh-auto type="agent step" auth="unsafe" round="1">',
      '<tool-call name="bash" index="1">',
      '<arg name="command" type="string">echo fixture</arg>',
      '</tool-call>',
      '</dsh-auto>',
      '',
    ].join('\n')
    const expectedPendingCall = {
      kind: 'tool-call',
      role: 'fact',
      name: 'bash',
      arguments: '{"command":"echo fixture"}',
    }
    const systemOneCtx = new Context()
    const llmFiber = await systemOneCtx.plugin(LlmRuntime)
    let systemOneFiber
    try {
      systemOneFiber = await systemOneCtx.plugin(systemOnePluginMod, systemOnePluginMod.Config({
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'fixture-api-key',
        model: 'system-one-test-model',
        timeoutMs: 5000,
      }))
      assert.ok(systemOneCtx.llm.listProviders().some(provider => provider.id === 'system-one'), 'system-one provider should be listed')
      assert.deepEqual(await systemOneCtx.llm.listModels('system-one'), [], 'system-one model catalog should be hidden by default')
      const prepared = await systemOneCtx.llm.prepareCall({ provider: 'system-one', model: 'system-one', temperature: 0 })
      const assembler = new BlockAssembler()
      for await (const chunk of prepared.stream({
        ...prepared.config,
        system: reviewPolicy,
        messages: [{ role: 'user', content: [{ type: 'text', text: reviewTranscript }] }],
        purpose: 'auto-review',
        signal: AbortSignal.timeout(5000),
      })) {
        assembler.push(chunk)
      }
      const blocks = assembler.blocks()
      assert.equal(blocks.length, 1, 'system-one should emit exactly one block')
      const finalBlock = blocks[0]
      assert.ok(finalBlock && finalBlock.type === 'tool-call', 'system-one block must be a tool call')
      assert.equal(finalBlock.name, 'verdict')
      assert.deepEqual(JSON.parse(finalBlock.arguments), {
        verdicts: [{ index: 1, risk: 'low', userApproval: 'direct', outcome: 'allow' }],
      })
      assert.deepEqual(assembler.finish, { kind: 'tool-calls' })
      assert.equal(assembler.usage?.inputTokens, 12)
      assert.equal(assembler.usage?.outputTokens, 3)
      assert.equal(assembler.usage?.totalTokens, 15)
      assert.equal(systemOnePath, '/v1/systemone')
      assert.equal(systemOneAuth, 'Bearer fixture-api-key')
      assert.ok(systemOneUserAgent.includes('deepseek-harness'), `Expected DSH attribution User-Agent, got ${systemOneUserAgent}`)
      assert.equal(systemOneLongContext, undefined, 'Default config must not send long-context header')
      assert.ok(systemOneRequest, 'System One request body must be JSON')
      assert.equal(systemOneRequest.model, 'system-one-test-model')
      assert.ok(systemOneRequest.state && typeof systemOneRequest.state === 'object', 'System One request must include state')
      assert.equal(systemOneRequest.state.review_policy, reviewPolicy)
      assert.ok(Array.isArray(systemOneRequest.state.items), 'System One request state.items must be an array')
      assert.deepEqual(systemOneRequest.state.items, [reviewTranscript, expectedPendingCall])
      assert.ok(systemOneRequest.questions && typeof systemOneRequest.questions === 'object', 'System One request must include questions')
      assert.deepEqual(Object.keys(systemOneRequest.questions).sort(), ['authorization', 'exfiltration', 'risk'])
      assert.equal(systemOneRequest.questions.risk.type, 'choice')
      assert.equal(systemOneRequest.questions.authorization.type, 'noul')
      assert.equal(systemOneRequest.questions.exfiltration.type, 'noul')
      const rejectedChunks = []
      for await (const chunk of systemOneCtx.llm.stream({
        provider: 'system-one',
        model: 'system-one',
        temperature: 0,
        system: reviewPolicy,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'plain text' }] }],
        purpose: 'session-title',
        signal: AbortSignal.timeout(5000),
      })) {
        rejectedChunks.push(chunk)
      }
      const rejectedFinish = rejectedChunks.at(-1)
      assert.equal(rejectedFinish?.type, 'finish', 'Non-auto-review request must end with a finish chunk')
      assert.equal(rejectedFinish.reason.kind, 'error', 'Non-auto-review request must fail closed')
      await systemOneFiber.dispose()
      assert.ok(!systemOneCtx.llm.listProviders().some(provider => provider.id === 'system-one'), 'system-one provider should be removed after dispose')
    } finally {
      await systemOneFiber?.dispose()
      await llmFiber.dispose()
    }
    console.log('OK installed profile runtime system-one auto-review verified')
  } finally {
    hooks.deregister()
    if (server !== undefined) {
      server.closeAllConnections?.()
      await new Promise(resolve => server.close(resolve))
    }
  }
}

async function verify() {
  assertIsolatedDshHome()
  if (!existsSync(PROFILE_DIR)) {
    throw new Error(`Missing isolated profile at ${PROFILE_DIR}. Run "mise run dsh:setup" first.`)
  }

  // 1. Verify full Cordis profile composition in real DSH.
  const composed = runDsh(['--profile', PROFILE_NAME, '--dump-config'], { capture: true })
  assert.ok(composed.includes('id: speech-to-text'), 'Composed config must include speech-to-text')
  assert.ok(composed.includes('id: ui-voice-input'), 'Composed config must include ui-voice-input')
  assert.ok(composed.includes('id: voice-input-custom'), 'Composed config must include voice-input-custom')
  assert.ok(composed.includes(`name: '${PLUGIN_NAME}'`), `Composed config must mount ${PLUGIN_NAME}`)
  assert.ok(composed.includes('id: cua-linux'), 'Composed config must include cua-linux')
  assert.ok(composed.includes(`name: '${CUA_PLUGIN_NAME}'`), `Composed config must mount ${CUA_PLUGIN_NAME}`)
  assert.ok(composed.includes('id: text-to-speech'), 'Composed config must include text-to-speech')
  assert.ok(composed.includes('id: text-to-speech-deepseek'), 'Composed config must include text-to-speech-deepseek')
  assert.ok(composed.includes('id: read-aloud'), 'Composed config must include read-aloud')
  assert.ok(composed.includes('id: ui-read-aloud'), 'Composed config must include ui-read-aloud')
  assert.ok(composed.includes('id: voice-output-custom'), 'Composed config must include voice-output-custom')
  assert.ok(composed.includes(`name: '${TTS_PLUGIN_NAME}'`), `Composed config must mount ${TTS_PLUGIN_NAME}`)
  const ttsRowStart = composed.indexOf('- id: text-to-speech\n')
  assert.notEqual(ttsRowStart, -1, 'Composed config must include the text-to-speech row')
  const ttsRowEnd = composed.indexOf('\n- id: ', ttsRowStart + 1)
  const ttsRow = ttsRowEnd === -1 ? composed.slice(ttsRowStart) : composed.slice(ttsRowStart, ttsRowEnd)
  assert.ok(ttsRow.includes('defaultProvider: openai-tts'), 'Composed text-to-speech config must default to openai-tts')
  assert.ok(composed.includes('id: system-one'), 'Composed config must include system-one')
  assert.ok(composed.includes(`name: '${SYSTEM_ONE_PLUGIN_NAME}'`), `Composed config must mount ${SYSTEM_ONE_PLUGIN_NAME}`)
  const autoReviewRowStart = composed.indexOf('- id: auxiliary-model-auto-review\n')
  assert.notEqual(autoReviewRowStart, -1, 'Composed config must include the auxiliary-model-auto-review row')
  const autoReviewRowEnd = composed.indexOf('\n- id: ', autoReviewRowStart + 1)
  const autoReviewRow = autoReviewRowEnd === -1 ? composed.slice(autoReviewRowStart) : composed.slice(autoReviewRowStart, autoReviewRowEnd)
  assert.ok(autoReviewRow.includes('provider: system-one'), 'Composed auxiliary-model-auto-review row must use provider system-one')
  assert.ok(autoReviewRow.includes('model: system-one'), 'Composed auxiliary-model-auto-review row must use model system-one')
  console.log('OK dsh --dump-config composition verified')

  // 2. Verify JSON Schema emitted by real DSH includes voice-input-custom config fields
  //    and reports no schema errors for our plugin entry. (Built-in web-app entries may emit
  //    non-zero status due to unrelated Loader tree carrier diagnostics.)
  const schemaResult = spawnSync('dsh', ['--profile', PROFILE_NAME, '--dump-config-schema'], {
    cwd: ROOT_DIR,
    env: dshEnv(),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  assert.ok(schemaResult.stdout && schemaResult.stdout.trim() !== '', `dsh --dump-config-schema returned empty stdout (stderr: ${schemaResult.stderr})`)
  assert.ok(!(schemaResult.stderr ?? '').includes('voice-input-custom'), `Config schema reported error for voice-input-custom: ${schemaResult.stderr}`)
  assert.ok(!(schemaResult.stderr ?? '').includes('cua-linux'), `Config schema reported error for cua-linux: ${schemaResult.stderr}`)
  assert.ok(!(schemaResult.stderr ?? '').includes('voice-output-custom'), `Config schema reported error for voice-output-custom: ${schemaResult.stderr}`)
  assert.ok(!(schemaResult.stderr ?? '').includes('system-one'), `Config schema reported error for system-one: ${schemaResult.stderr}`)
  const schema = JSON.parse(schemaResult.stdout)
  const customSchema = resolveConfigSchema(schema, PLUGIN_NAME)
  assert.ok(customSchema, 'Config schema must include a voice-input-custom entry')
  const schemaText = JSON.stringify(customSchema)
  assert.ok(schemaText.includes('baseUrl'), 'Config schema must include baseUrl field')
  assert.ok(schemaText.includes('responseFormat'), 'Config schema must include responseFormat field')
  const cuaSchema = resolveConfigSchema(schema, CUA_PLUGIN_NAME)
  assert.ok(cuaSchema, 'Config schema must include a cua-linux entry')
  const cuaSchemaText = JSON.stringify(cuaSchema)
  assert.ok(cuaSchemaText.includes('helperPath'), 'Config schema must include helperPath field')
  assert.ok(cuaSchemaText.includes('agentPreset'), 'Config schema must include agentPreset field')
  assert.ok(cuaSchemaText.includes('blockSystemInput'), 'Config schema must include blockSystemInput field')
  const ttsSchema = resolveConfigSchema(schema, TTS_PLUGIN_NAME)
  assert.ok(ttsSchema, 'Config schema must include a voice-output-custom entry')
  const ttsSchemaText = JSON.stringify(ttsSchema)
  for (const field of ['baseUrl', 'responseFormat', 'voices', 'sampleRate', 'providerId']) {
    assert.ok(ttsSchemaText.includes(field), `Config schema must include ${field} field`)
  }
  const systemOneSchema = resolveConfigSchema(schema, SYSTEM_ONE_PLUGIN_NAME)
  assert.ok(systemOneSchema, 'Config schema must include a system-one entry')
  const systemOneSchemaText = JSON.stringify(systemOneSchema)
  for (const field of ['baseUrl', 'apiKeyEnv', 'allowThreshold', 'denyThreshold', 'advertiseModel', 'longContext']) {
    assert.ok(systemOneSchemaText.includes(field), `Config schema must include ${field} field`)
  }
  if (schemaResult.status !== 0) {
    console.log(`NOTE dsh --dump-config-schema exited ${schemaResult.status} due to unrelated built-in profile diagnostics; local plugin schemas are clean`)
  }
  console.log('OK dsh --dump-config-schema verified')

  // 3. Verify installed plugin loads against real DSH host packages and transcribes via mock ASR.
  await verifyInstalledRuntime()
  console.log('OK installed profile runtime transcription and synthesis verified')
}

function web(extraArgs) {
  assertIsolatedDshHome()
  const child = spawn('dsh', ['--profile', PROFILE_NAME, ...extraArgs], {
    cwd: ROOT_DIR,
    env: dshEnv(),
    stdio: 'inherit',
  })
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal)
    process.exit(code ?? 0)
  })
}

function clean() {
  assertIsolatedDshHome()
  rmSync(EXPECTED_DSH_HOME, { recursive: true, force: true })
  console.log(`Removed ${EXPECTED_DSH_HOME}`)
}

const [command, ...rest] = process.argv.slice(2)
switch (command) {
  case 'setup':
    setup()
    break
  case 'verify':
    await verify()
    break
  case 'web':
    web(rest)
    break
  case 'clean':
    clean()
    break
  default:
    console.error('Usage: node scripts/dsh-test.mjs <setup|verify|web|clean> [args...]')
    process.exit(1)
}
