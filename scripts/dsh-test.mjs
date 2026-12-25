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
const PLUGIN_NAME = '@zerodegress/dsh-voice-input-custom'
const PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'voice-input-custom')
const CUA_PLUGIN_NAME = '@zerodegress/dsh-cua-linux'
const CUA_PLUGIN_DIR = path.join(ROOT_DIR, 'packages', 'cua-linux')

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
  const localPlugins = new Set([VOICE_BUNDLE, PLUGIN_NAME, CUA_PLUGIN_NAME])
  pkg.dsh.profile.bundles = [
    ...bundles.filter(name => !localPlugins.has(name)),
    VOICE_BUNDLE,
    PLUGIN_NAME,
    CUA_PLUGIN_NAME,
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

function setup() {
  assertIsolatedDshHome()
  // Reset test profile cleanly from shipped web template so repeated runs stay deterministic.
  runDsh(['--profile', PROFILE_NAME, '--from-default-profile', 'web', '--dump-default-config'], { capture: true })
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${PLUGIN_DIR}`])
  runDsh(['plugin', '--profile', PROFILE_NAME, 'add', `file:${CUA_PLUGIN_DIR}`])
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
  const appBootUrl = pathToFileURL(path.join(hostModuleRoot, '@deepseek-ai', 'dsh-app-boot', 'lib', 'index.js')).href
  const { evaluatePluginCompatibility, getDshRuntimeVersion } = await import(appBootUrl)
  for (const [label, entry] of [[PLUGIN_NAME, pluginEntry], [CUA_PLUGIN_NAME, cuaPluginEntry]]) {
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

  let server
  try {
    const { Context } = await import(cordisUrl)
    const { default: SpeechToText } = await import(sttEntry)
    const pluginMod = await import(pathToFileURL(pluginEntry).href)
    const cuaPluginMod = await import(pathToFileURL(cuaPluginEntry).href)
    assert.equal(cuaPluginMod.name, 'dsh-cua-linux')
    assert.ok(cuaPluginMod.inject.includes('computerUse'), 'cua-linux must inject computerUse')
    const cuaConfig = cuaPluginMod.Config({ agentPreset: 'ptc', blockSystemInput: false })
    assert.equal(cuaConfig.agentPreset, 'ptc')
    assert.equal(cuaConfig.blockSystemInput, false)
    assert.equal(typeof cuaConfig.timeoutMs, 'number')
    console.log('OK cua-linux plugin module and config schema verified')

    let receivedAuth = ''
    let receivedPath = ''
    server = http.createServer(async (req, res) => {
      receivedAuth = req.headers.authorization ?? ''
      receivedPath = req.url ?? ''
      for await (const _chunk of req) {
        // Drain upload body.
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
  const schema = JSON.parse(schemaResult.stdout)
  const entrySchemas = schema.$defs?.entry?.anyOf ?? schema.$defs?.entry?.oneOf ?? []
  const customSchema = entrySchemas.find(item => JSON.stringify(item).includes('voice-input-custom'))
  const schemaText = JSON.stringify(customSchema ?? schema)
  assert.ok(schemaText.includes('voice-input-custom'), 'Config schema must reference voice-input-custom')
  assert.ok(schemaText.includes('baseUrl'), 'Config schema must include baseUrl field')
  assert.ok(schemaText.includes('responseFormat'), 'Config schema must include responseFormat field')
  const cuaSchema = entrySchemas.find(item => JSON.stringify(item).includes('cua-linux'))
  const cuaSchemaText = JSON.stringify(cuaSchema ?? schema)
  assert.ok(cuaSchemaText.includes('cua-linux'), 'Config schema must reference cua-linux')
  assert.ok(cuaSchemaText.includes('helperPath'), 'Config schema must include helperPath field')
  assert.ok(cuaSchemaText.includes('agentPreset'), 'Config schema must include agentPreset field')
  assert.ok(cuaSchemaText.includes('blockSystemInput'), 'Config schema must include blockSystemInput field')
  if (schemaResult.status !== 0) {
    console.log(`NOTE dsh --dump-config-schema exited ${schemaResult.status} due to unrelated built-in profile diagnostics; local plugin schemas are clean`)
  }
  console.log('OK dsh --dump-config-schema verified')

  // 3. Verify installed plugin loads against real DSH host packages and transcribes via mock ASR.
  await verifyInstalledRuntime()
  console.log('OK installed profile runtime transcription verified')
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
