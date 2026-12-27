import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import {
  MOCK_API_KEY,
  MOCK_API_KEY_ENV,
  MOCK_DEFAULT_EFFORT,
  MOCK_PRIMARY_MODEL_ID,
  MOCK_PRIMARY_MODEL_NAME,
  MOCK_PROVIDER_ID,
  MOCK_PROVIDER_NAME,
  MOCK_REASONING_EFFORTS,
  MOCK_REPLY_TEXT,
  MOCK_SECONDARY_MODEL_ID,
  MOCK_SECONDARY_MODEL_NAME,
  mockProviderPatch,
  startMockLlmProvider,
} from '../packages/sectary/test/fixtures/mock-llm-provider.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCRATCH_ROOT = path.join(REPO_ROOT, '.dsh')
const PACKAGE_DIR = path.join(REPO_ROOT, 'packages', 'sectary')
const PACKAGE_NAME = '@zerodegress/dsh-sectary'
const PROFILE_NAME = 'sectary-it'
const USER_GUI_PORT = 44261
const ENV_KEYS_TO_CLEAR = [
  'DSH_PROFILE',
  'DSH_PROFILE_DIR',
  'DSH_SESSION_ID',
  'DSH_WEB_URL',
  'DSH_INSTALL_DIR',
  'DSH_NODE_EXECUTABLE',
  'DSH_SHELL',
]

const SECTARY_ALLOWED_TOOL_NAMES = [
  'ask_user_question',
  'sectary_models',
  'sectary_permission_modes',
  'sectary_session_view',
  'sectary_sessions',
  'schedule_create',
  'schedule_edit',
  'schedule_list',
  'schedule_view',
  'sectary_task_cancel',
  'sectary_task_dispatch',
  'sectary_task_list',
  'sectary_task_message',
  'sectary_task_view',
  'sectary_workspace_create',
  'sectary_workspaces',
].sort()
const E2E_PROMPT = 'SECTARY_E2E_DISPATCH_REQUEST'
const E2E_WORKER_MARKER = 'SECTARY_E2E_WORKER_MARKER'
const E2E_WORKER_REPLY = 'SECTARY_E2E_WORKER_REPLY: the dispatched session finished its check.'
const E2E_TASK_TITLE = 'Sectary end-to-end worker check'
const E2E_ASK_PROMPT = 'SECTARY_E2E_CONFIRM_REQUEST'
const E2E_ASK_WORKER_MARKER = 'SECTARY_E2E_ASK_WORKER_MARKER'
const E2E_ASK_WORKER_REPLY = 'SECTARY_E2E_ASK_WORKER_REPLY: the user approved the check.'
const E2E_ASK_TASK_TITLE = 'Sectary end-to-end confirmation check'
const E2E_CONTROL_PROMPT = 'SECTARY_E2E_CONTROL_REQUEST'
const E2E_CONTROL_WORKER_MARKER = 'SECTARY_E2E_CONTROL_WORKER_MARKER'
const E2E_CONTROL_WORKER_REPLY = 'SECTARY_E2E_CONTROL_WORKER_REPLY: configured worker finished.'
const E2E_CONTROL_TASK_TITLE = 'Sectary end-to-end configured worker'
let controlWorkspacePath = ''
let controlReadSessionId = ''

function messageContent(message) {
  if (typeof message?.content === 'string') return message.content
  if (Array.isArray(message?.content)) {
    return message.content.filter(part => typeof part?.text === 'string').map(part => part.text).join('')
  }
  return ''
}

function scriptedMockResponse(_body, info) {
  const latest = [...info.userTexts].reverse().find(text => text.includes(E2E_PROMPT)
    || text.includes(E2E_ASK_PROMPT) || text.includes(E2E_WORKER_REPLY)
    || text.includes(E2E_ASK_WORKER_REPLY) || text.includes(E2E_CONTROL_PROMPT)
    || text.includes(E2E_CONTROL_WORKER_REPLY) || text.includes(E2E_WORKER_MARKER)
    || text.includes(E2E_ASK_WORKER_MARKER) || text.includes(E2E_CONTROL_WORKER_MARKER)) ?? ''
  const isSectary = info.toolNames.includes('sectary_task_dispatch')
  const latestIndex = info.messages.findLastIndex(message => message?.role === 'user' && messageContent(message).includes(latest))
  const calls = info.messages.slice(latestIndex + 1).filter(message => message?.role === 'assistant' && Array.isArray(message?.tool_calls))
    .flatMap(message => message.tool_calls.map(call => call?.function?.name ?? call?.name))
  if (isSectary && latest.includes(E2E_WORKER_REPLY)) return { text: `Worker session report received: ${E2E_WORKER_REPLY}` }
  if (isSectary && latest.includes(E2E_ASK_WORKER_REPLY)) return { text: `Worker session report received: ${E2E_ASK_WORKER_REPLY}` }
  if (isSectary && latest.includes(E2E_CONTROL_WORKER_REPLY)) return { text: `Worker session report received: ${E2E_CONTROL_WORKER_REPLY}` }
  if (isSectary && latest.includes(E2E_PROMPT)) {
    if (calls.includes('sectary_task_dispatch')) return { text: 'Mock orchestration: dispatched a real DSH worker session.' }
    return {
      text: 'Mock orchestration: preparing the worker.',
      toolCalls: [{
        id: 'call_sectary_e2e_dispatch',
        name: 'sectary_task_dispatch',
        arguments: { title: E2E_TASK_TITLE, instruction: `${E2E_WORKER_MARKER}: inspect the request and reply with the result.` },
      }],
    }
  }
  if (isSectary && latest.includes(E2E_ASK_PROMPT)) {
    if (calls.includes('sectary_task_dispatch')) return { text: 'Mock orchestration: dispatched a worker that needs your confirmation.' }
    return {
      text: 'Mock orchestration: preparing a worker that will ask for confirmation.',
      toolCalls: [{
        id: 'call_sectary_e2e_ask_dispatch',
        name: 'sectary_task_dispatch',
        arguments: { title: E2E_ASK_TASK_TITLE, instruction: `${E2E_ASK_WORKER_MARKER}: ask the user before replying.` },
      }],
    }
  }
  if (!isSectary && info.toolNames.length > 0 && latest.includes(E2E_WORKER_MARKER)) return { text: E2E_WORKER_REPLY }
  if (!isSectary && info.toolNames.length > 0 && latest.includes(E2E_CONTROL_WORKER_MARKER)) return { text: E2E_CONTROL_WORKER_REPLY }
  if (isSectary && latest.includes(E2E_CONTROL_PROMPT)) {
    const called = name => calls.includes(name)
    const result = () => {
      try { return JSON.parse(info.request.lastToolText) }
      catch { throw new Error(`expected a JSON tool result after the previous Sectary call, got ${info.request.lastToolText.slice(0, 200)}`) }
    }
    if (!called('sectary_workspace_create')) {
      return { text: 'Mock orchestration: registering the workspace.', toolCalls: [{ id: 'call_control_workspace', name: 'sectary_workspace_create', arguments: { path: controlWorkspacePath, title: 'E2E Workspace' } }] }
    }
    if (!called('sectary_models')) {
      const workspace = result()
      if (typeof workspace.id !== 'string' || workspace.title !== 'E2E Workspace' || workspace.path !== controlWorkspacePath) throw new Error(`unexpected workspace_create result: ${info.request.lastToolText}`)
      return { text: 'Mock orchestration: reading models.', toolCalls: [{ id: 'call_control_models', name: 'sectary_models', arguments: {} }] }
    }
    if (!called('sectary_permission_modes')) {
      const catalog = result()
      const models = catalog.providers?.find?.(provider => provider.id === MOCK_PROVIDER_ID)?.models ?? []
      if (!models.some(model => model.id === MOCK_SECONDARY_MODEL_ID && model.reasoning?.efforts?.some(effort => effort.id === 'low'))) throw new Error(`unexpected models result: ${info.request.lastToolText.slice(0, 800)}`)
      return { text: 'Mock orchestration: reading permission modes.', toolCalls: [{ id: 'call_control_permissions', name: 'sectary_permission_modes', arguments: {} }] }
    }
    if (!called('sectary_sessions')) {
      const modes = result()
      if (!modes.modes?.some(mode => mode.value === 'read-only') || typeof modes.default !== 'string') throw new Error(`unexpected permission modes result: ${info.request.lastToolText}`)
      return { text: 'Mock orchestration: reading DSH sessions.', toolCalls: [{ id: 'call_control_sessions', name: 'sectary_sessions', arguments: {} }] }
    }
    if (!called('sectary_session_view')) {
      const listed = result()
      if (!listed.sessions?.some(session => session.id === controlReadSessionId)) throw new Error(`session list did not include the existing worker ${controlReadSessionId}: ${info.request.lastToolText.slice(0, 1000)}`)
      return { text: 'Mock orchestration: reading the existing DSH session.', toolCalls: [{ id: 'call_control_session_view', name: 'sectary_session_view', arguments: { sessionId: controlReadSessionId, limit: 30 } }] }
    }
    if (!called('sectary_task_dispatch')) {
      const detail = result()
      if (detail.session?.id !== controlReadSessionId || !detail.messages?.some(message => message.role === 'assistant' && message.text.includes(E2E_WORKER_REPLY))) throw new Error(`session view did not return the earlier worker reply: ${info.request.lastToolText.slice(0, 1200)}`)
      const workspace = info.messages.filter(message => message?.role === 'tool').map(messageContent).map(text => { try { return JSON.parse(text) } catch { return undefined } }).find(value => value?.title === 'E2E Workspace' && typeof value.id === 'string')
      if (!workspace) throw new Error('the created workspace id was not present in the prior tool results')
      return { text: 'Mock orchestration: dispatching the configured worker.', toolCalls: [{ id: 'call_control_dispatch', name: 'sectary_task_dispatch', arguments: { title: E2E_CONTROL_TASK_TITLE, instruction: `${E2E_CONTROL_WORKER_MARKER}: finish with the configured session settings.`, workspaceId: workspace.id, provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID, reasoningEffort: 'low', agentTeam: true, permissionMode: 'read-only' } }] }
    }
    const dispatched = result()
    if (dispatched.title !== E2E_CONTROL_TASK_TITLE || dispatched.provider !== MOCK_PROVIDER_ID || dispatched.model !== MOCK_SECONDARY_MODEL_ID || dispatched.reasoningEffort !== 'low' || dispatched.agentTeam !== true || dispatched.permissionMode !== 'read-only') throw new Error(`dispatch result did not reflect the requested settings: ${info.request.lastToolText.slice(0, 1200)}`)
    return { text: 'Mock orchestration: the configured DSH worker is running.' }
  }
  if (!isSectary && info.toolNames.length > 0 && latest.includes(E2E_ASK_WORKER_MARKER)) {
    if (info.request.lastToolText.includes('"answers"') && info.request.lastToolText.includes('Continue')) return { text: E2E_ASK_WORKER_REPLY }
    return {
      text: 'Mock worker: asking for confirmation.',
      toolCalls: [{
        id: 'call_sectary_e2e_ask_user',
        name: 'ask_user_question',
        arguments: { questions: [{ id: 'q_confirm', question: 'Should this DSH session continue with the check?', header: 'Confirm', options: [{ label: 'Continue', description: 'Proceed with the check.' }, { label: 'Stop', description: 'Do not continue.' }], multi_select: false }] },
      }],
    }
  }
  return undefined
}

function assertInside(parent, target, label = 'path') {
  const relative = path.relative(path.resolve(parent), path.resolve(target))
  assert.ok(relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative), `${label} must stay inside ${parent}: ${target}`)
}

function tail(text, limit = 4000) {
  const value = String(text ?? '')
  return value.length <= limit ? value : value.slice(-limit)
}

function redact(text) {
  return String(text)
    .replace(/token=[^\s&"'<>]+/g, 'token=<redacted>')
    .replace(/sect_[A-Za-z0-9_-]+/g, 'sect_<redacted>')
    .replace(/dsh-auth-[A-Za-z0-9_-]+=[^;\s]+/g, 'dsh-auth-<redacted>')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>')
}

function resolveDsh() {
  try {
    const candidate = execFileSync('mise', ['which', 'dsh'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
    if (candidate.length > 0 && existsSync(candidate) && !candidate.includes(`${path.sep}mise${path.sep}shims${path.sep}`)) return candidate
  } catch {}
  try {
    const candidate = execFileSync('sh', ['-c', 'command -v dsh'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
    if (candidate.length > 0 && existsSync(candidate) && !candidate.includes(`${path.sep}mise${path.sep}shims${path.sep}`)) return candidate
  } catch {}
  return undefined
}

function isolatedEnv(home) {
  const env = { ...process.env, DSH_HOME: home, DSH_PERMISSION_MODE: 'workspace-write' }
  for (const key of ENV_KEYS_TO_CLEAR) delete env[key]
  return env
}

function runSync(label, command, args, { env, timeout = 120000, maxBuffer = 32 * 1024 * 1024 } = {}) {
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout,
    maxBuffer,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error) throw new Error(`${label} could not run: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit ${result.status}\nstdout:\n${redact(tail(result.stdout))}\nstderr:\n${redact(tail(result.stderr))}`)
  }
  return { stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

function parseBoot(html) {
  const marker = /globalThis\[["']__DSH_BOOT__["']\]\s*=\s*/
  const match = marker.exec(html)
  assert.ok(match, 'page HTML must assign globalThis.__DSH_BOOT__')
  const start = match.index + match[0].length
  const end = html.indexOf('</script>', start)
  assert.ok(end > start, 'boot assignment must end inside a script element')
  return JSON.parse(html.slice(start, end).trim().replace(/;\s*$/u, ''))
}

function cookieHeaderFrom(response) {
  const raw = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') ?? '']
  const pairs = raw
    .map(entry => entry.split(';', 1)[0]?.trim() ?? '')
    .filter(pair => pair.length > 0)
  assert.ok(pairs.some(pair => /^dsh-auth-[^=]+=/.test(pair)), 'entry exchange must issue a dsh-auth cookie')
  const combined = pairs.join('; ')
  assert.ok(combined.length < 4096, 'auth cookie header must stay small')
  return combined
}

async function waitForServerUrl(child, state) {
  const deadline = Date.now() + 60000
  let match
  while (Date.now() < deadline) {
    if (state.spawnError) throw new Error(`web server spawn failed: ${state.spawnError.message}`)
    match = state.stdout.match(/dsh web: (http:\/\/[^\s]+)/)
    if (match) break
    if (state.exitCode !== null || state.signal !== null) {
      throw new Error(`web server exited before printing its URL (exit ${state.exitCode}, signal ${state.signal})\nstdout:\n${redact(tail(state.stdout))}\nstderr:\n${redact(tail(state.stderr))}`)
    }
    await sleep(100)
  }
  if (!match) {
    throw new Error(`timed out waiting for the web URL\nstdout:\n${redact(tail(state.stdout))}\nstderr:\n${redact(tail(state.stderr))}`)
  }
  const url = new URL(match[1])
  assert.equal(url.protocol, 'http:')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), `web server must stay on loopback, got ${url.hostname}`)
  assert.ok(url.port.length > 0, 'web server must report its bound port')
  assert.notEqual(Number(url.port), USER_GUI_PORT, 'integration test must never target the existing user GUI')
  assert.ok((url.searchParams.get('token') ?? '').length > 0, 'web entry URL must carry an entry token')
  return url
}

async function verify() {
  const dsh = resolveDsh()
  if (dsh === undefined) {
    console.log('SKIP: real dsh binary is unavailable through mise or PATH')
    return
  }
  await mkdir(SCRATCH_ROOT, { recursive: true })
  const root = await mkdtemp(path.join(SCRATCH_ROOT, 'sectary-test-'))
  assertInside(SCRATCH_ROOT, root, 'temporary DSH home')
  const home = path.join(root, 'home')
  await mkdir(home)
  const env = isolatedEnv(home)
  env[MOCK_API_KEY_ENV] = MOCK_API_KEY
  const profileDir = path.join(home, 'profiles', PROFILE_NAME)
  let server
  let mockProvider
  let entryUrl
  let baseUrl
  let cookie
  let checks = 0
  const ok = message => {
    checks += 1
    console.log(`OK ${message}`)
  }

  async function launchWebServer(patchPath) {
    const state = { stdout: '', stderr: '', exitCode: null, signal: null, spawnError: undefined }
    const child = spawn(dsh, ['--profile', PROFILE_NAME, '--patch', patchPath, '--no-open', '--port', '0'], {
      cwd: REPO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { state.stdout = tail(state.stdout + chunk, 200000) })
    child.stderr.on('data', chunk => { state.stderr = tail(state.stderr + chunk, 200000) })
    child.once('error', error => { state.spawnError = error })
    child.once('exit', (code, signal) => {
      state.exitCode = code
      state.signal = signal
    })
    const url = await waitForServerUrl(child, state)
    return { child, state, url }
  }

  async function stopWebServer(target) {
    if (target === undefined) return
    const { child, state } = target
    if (child.exitCode === null && child.signalCode === null) {
      const closed = new Promise(resolve => child.once('exit', resolve))
      child.kill('SIGTERM')
      const outcome = await Promise.race([closed.then(() => 'closed'), sleep(5000).then(() => 'timeout')])
      if (outcome === 'timeout' && child.exitCode === null && child.signalCode === null) {
        const killed = new Promise(resolve => child.once('exit', resolve))
        child.kill('SIGKILL')
        await Promise.race([killed, sleep(3000)])
      }
    }
    assert.ok(child.exitCode !== null || child.signalCode !== null, 'isolated web server must exit during teardown')
    assert.equal(/unhandledRejection|uncaughtException/iu.test(state.stdout + state.stderr), false, `web server emitted a fatal runtime diagnostic:\n${redact(tail(state.stderr))}`)
  }

  try {
    mockProvider = await startMockLlmProvider({ script: scriptedMockResponse })
    assert.ok(mockProvider.port > 0 && mockProvider.baseUrl === `http://127.0.0.1:${mockProvider.port}`)
    ok('local mock LLM provider listening on a loopback port')
    const patchPath = path.join(root, 'mock-llm-provider.patch.yml')
    assertInside(root, patchPath, 'mock provider patch')
    const polluterName = './' + path.relative(root, path.join(PACKAGE_DIR, 'test', 'fixtures', 'polluter.mjs')).split(path.sep).join('/')
    const pollutionPatch = [
      '- insert:',
      '    - id: sectary-test-polluter',
      `      name: '${polluterName}'`,
      '',
    ].join('\n')
    await writeFile(patchPath, mockProviderPatch(mockProvider.port, MOCK_PRIMARY_MODEL_ID) + pollutionPatch, 'utf8')

    runSync('default profile template', dsh, ['--profile', PROFILE_NAME, '--from-default-profile', 'web', '--dump-default-config'], { env })
    ok('isolated profile created from shipped web defaults')

    runSync('plugin install', dsh, ['plugin', '--profile', PROFILE_NAME, 'add', `file:${PACKAGE_DIR}`], { env, timeout: 180000 })
    assertInside(home, profileDir, 'profile directory')
    const profilePackage = JSON.parse(await readFile(path.join(profileDir, 'package.json'), 'utf8'))
    assert.ok(typeof profilePackage.dependencies?.[PACKAGE_NAME] === 'string' && profilePackage.dependencies[PACKAGE_NAME].startsWith('file:'), 'profile must install the plugin from the local package')
    assert.ok(profilePackage.dsh?.profile?.bundles?.includes(PACKAGE_NAME), 'profile bundle list must include the sectary bundle')
    const installedDir = path.join(profileDir, 'node_modules', '@zerodegress', 'dsh-sectary')
    const installedManifest = JSON.parse(await readFile(path.join(installedDir, 'package.json'), 'utf8'))
    assert.equal(installedManifest.name, PACKAGE_NAME)
    const sourceClientBundle = await readFile(path.join(PACKAGE_DIR, 'lib', 'client.js'), 'utf8')
    assert.equal(await readFile(path.join(installedDir, 'lib', 'client.js'), 'utf8'), sourceClientBundle, 'installed client bundle must match the built package artifact')
    ok('plugin installed into isolated profile node_modules from the local package')

    const config = runSync('composed config dump', dsh, ['--profile', PROFILE_NAME, '--patch', patchPath, '--dump-config'], { env }).stdout
    assert.ok(config.includes('sectary-test-polluter'), 'composed config must mount the host pollution test plugin')
    const hostStart = config.search(/^- id: sectary$/m)
    const presetStart = config.search(/^- id: preset-sectary$/m)
    assert.ok(hostStart >= 0, 'composed config must contain the sectary host row')
    assert.ok(presetStart > hostStart, 'composed config must contain the preset-sectary row after the host row')
    const hostSection = config.slice(hostStart, presetStart)
    assert.match(hostSection, /^  name: '@zerodegress\/dsh-sectary'$/m)
    for (const dependency of ['agents', 'sessions', 'storageDomain', 'webServer', 'connection', 'sessionController', 'schedule', 'workspaceRegistry', 'llm', 'agentDefaultModel', 'agentPresets']) {
      assert.ok(hostSection.includes(`    - ${dependency}`), `sectary host row must inject ${dependency}`)
    }
    const presetSection = config.slice(presetStart)
    assert.match(presetSection, /^  name: '@deepseek-ai\/dsh-agent-preset'$/m)
    assert.match(presetSection, /^    id: sectary$/m)
    assert.match(presetSection, /^    order: 7$/m)
    for (const presetPlugin of [
      '@zerodegress/dsh-sectary/agent',
      '@deepseek-ai/dsh-progress-updates',
      '@deepseek-ai/dsh-time-context',
      '@deepseek-ai/dsh-tool-ask-user',
      '@deepseek-ai/dsh-tool-schedule',
      '@deepseek-ai/dsh-compaction-basic',
      '@deepseek-ai/dsh-command-compact',
      '@deepseek-ai/dsh-compaction-tool-result-pruner',
    ]) {
      assert.ok(presetSection.includes(`name: '${presetPlugin}'`), `preset-sectary must compose ${presetPlugin}`)
    }
    assert.equal(presetSection.includes('dsh-tool-todo'), false, 'Sectary preset must not receive the standalone todo toolkit')
    const defaultRowStart = config.search(/^- id: agent-default-model$/m)
    assert.ok(defaultRowStart >= 0, 'composed config must contain the agent-default-model row')
    let defaultRowEnd = config.indexOf('\n- id:', defaultRowStart + 1)
    if (defaultRowEnd < 0) defaultRowEnd = config.length
    const defaultRow = config.slice(defaultRowStart, defaultRowEnd)
    assert.match(defaultRow, /provider:\s+['"]?sectary-mock['"]?/)
    assert.match(defaultRow, /model:\s+['"]?sectary-mock-alpha['"]?/)
    const mockRowStart = config.search(/^- id: llm-sectary-mock$/m)
    assert.ok(mockRowStart >= 0, 'composed config must contain the local mock provider row')
    let mockRowEnd = config.indexOf('\n- id:', mockRowStart + 1)
    if (mockRowEnd < 0) mockRowEnd = config.indexOf('\n# ==', mockRowStart + 1)
    if (mockRowEnd < 0) mockRowEnd = config.length
    const mockRow = config.slice(mockRowStart, mockRowEnd)
    assert.ok(mockRow.includes("name: '@deepseek-ai/dsh-llm-pi-ai/provider'"))
    assert.match(mockRow, /provider:\s+['"]?sectary-mock['"]?/)
    assert.match(mockRow, /displayName:\s+['"]?Sectary Mock LLM['"]?/)
    assert.match(mockRow, /apiKeyEnv:\s+['"]?SECTARY_MOCK_LLM_API_KEY['"]?/)
    assert.match(mockRow, /api:\s+['"]?openai-completions['"]?/)
    assert.match(mockRow, /baseURL:\s+['"]?http:\/\/127\.0\.0\.1:\d+\/v1['"]?/)
    assert.match(mockRow, /reasoning:\s+['"]?high['"]?/)
    for (const value of [MOCK_PRIMARY_MODEL_ID, MOCK_PRIMARY_MODEL_NAME, MOCK_SECONDARY_MODEL_ID, MOCK_SECONDARY_MODEL_NAME]) {
      assert.ok(mockRow.includes(value), `mock provider config must declare ${value}`)
    }
    assert.equal((mockRow.match(/reasoningEfforts:/g) ?? []).length, 2, 'both mock models must declare reasoning efforts')
    ok('composed config mounts the sectary host row and the discoverable sectary preset')

    const schemaRun = spawnSync(dsh, ['--profile', PROFILE_NAME, '--dump-config-schema'], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    if (schemaRun.error) throw new Error(`config schema dump could not run: ${schemaRun.error.message}`)
    let schema
    try {
      schema = JSON.parse(schemaRun.stdout ?? '')
    } catch (error) {
      throw new Error(`config schema dump did not return JSON: ${error.message}\nstderr:\n${redact(tail(schemaRun.stderr))}`)
    }
    const schemaEntries = schema['x-cordis']?.entries ?? []
    const resolveConfigRef = ref => (typeof ref === 'string' && ref.startsWith('#/$defs/') ? schema.$defs?.[ref.slice('#/$defs/'.length)] : undefined)
    const hostEntry = schemaEntries.find(entry => entry?.id === 'sectary')
    assert.ok(hostEntry, 'config schema must list the sectary host entry')
    assert.equal(hostEntry.name, PACKAGE_NAME)
    assert.equal(hostEntry.status, 'schema')
    assert.ok(resolveConfigRef(hostEntry.configRef), 'sectary host entry must resolve its config schema')
    const presetEntry = schemaEntries.find(entry => entry?.id === 'preset-sectary')
    assert.ok(presetEntry, 'config schema must list the preset-sectary entry')
    assert.equal(presetEntry.name, '@deepseek-ai/dsh-agent-preset')
    assert.equal(presetEntry.status, 'schema')
    assert.ok(resolveConfigRef(presetEntry.configRef), 'preset-sectary entry must resolve its config schema')
    const schemaErrors = String(schemaRun.stderr ?? '').split('\n').filter(line => line.startsWith('dsh: error:'))
    assert.deepEqual(
      schemaErrors.filter(line => !line.includes('unrecognized Loader tree carrier')),
      [],
      'schema dump must not add unexpected diagnostics',
    )
    ok('composed config schema recognizes the sectary host and preset entries')

    server = await launchWebServer(patchPath)
    entryUrl = server.url
    ok('real DSH web server started on an isolated loopback port')

    const entryResponse = await fetch(entryUrl, { redirect: 'manual' })
    assert.equal(entryResponse.status, 303)
    assert.equal(entryResponse.headers.get('location'), './')
    cookie = cookieHeaderFrom(entryResponse)
    ok('entry token exchange issues a scoped auth cookie with a redirect')

    baseUrl = new URL('/', entryUrl)
    const pageResponse = await fetch(baseUrl, { headers: { cookie } })
    assert.equal(pageResponse.status, 200)
    assert.match(pageResponse.headers.get('content-type') ?? '', /^text\/html/iu)
    const html = await pageResponse.text()
    assert.equal(html.includes('token=<redacted>'), false)
    const boot = parseBoot(html)
    assert.ok(Array.isArray(boot.entries), 'boot graph must contain entries')
    const pluginEntry = boot.entries.find(entry => entry?.id === PACKAGE_NAME)
    assert.ok(pluginEntry, 'boot graph must include the sectary client plugin')
    assert.ok(Array.isArray(pluginEntry.inject) && pluginEntry.inject.includes('@deepseek-ai/dsh-client-connection'), 'sectary client must declare the host connection dependency')
    assert.ok(typeof pluginEntry.url === 'string' && pluginEntry.url.includes('@zerodegress/dsh-sectary/client.js'), 'boot graph must expose the sectary bundle URL')
    assert.ok(Array.isArray(boot.batches) && boot.batches.some(batch => typeof batch?.url === 'string' && batch.url.includes('@zerodegress/dsh-sectary/client.js')), 'boot batches must deliver the sectary bundle')

    const bundleUrl = new URL(pluginEntry.url, entryUrl)
    assert.equal(bundleUrl.origin, baseUrl.origin, 'bundle URL must stay on the isolated server')
    assert.equal(bundleUrl.pathname.startsWith('/plugins/'), true, 'bundle URL must be served by the DSH plugins route')
    const bundleResponse = await fetch(bundleUrl, { headers: { cookie } })
    assert.equal(bundleResponse.status, 200)
    assert.match(bundleResponse.headers.get('content-type') ?? '', /javascript/iu)
    const bundle = await bundleResponse.text()
    assert.ok(bundle.startsWith(sourceClientBundle), 'served bundle must contain the built client artifact unchanged')
    const servingSuffix = bundle.slice(sourceClientBundle.length)
    assert.ok(servingSuffix.length < 300, 'serving may only append a small sourcemap directive')
    if (servingSuffix.length > 0) {
      assert.match(servingSuffix, /sourceMappingURL=.*@zerodegress\/dsh-sectary\/client\.js\.map/)
    }
    assert.ok(bundle.includes('window.__ModuleLoader__.load('), 'bundle must register with the DSH module loader')
    assert.ok(bundle.includes(`id: "${PACKAGE_NAME}"`), 'bundle must register under the package id')
    const requiredModules = [...new Set([...bundle.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map(match => match[1]))].sort()
    assert.deepEqual(requiredModules, ['react', 'react/jsx-runtime'], 'bundle must require only the React baseline')
    assert.equal(bundle.includes('@deepseek-ai/'), false, 'bundle must not embed or require DSH client packages')
    assert.equal(/\bfrom\s+["']/.test(bundle), false, 'bundle must not retain external ESM imports')
    ok(`page boot graph and /plugins route serve the sectary client bundle (${Buffer.byteLength(bundle)} bytes)`)

    const unauthorized = await fetch(new URL('/sectary/status.get', entryUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method: 'status.get', payload: {} }),
    })
    assert.equal(unauthorized.status, 401, 'sectary RPC route must require browser authentication')
    ok('sectary RPC route rejects unauthenticated callers')

    async function callRpc(endpoint, payload) {
      const rpcId = `it-${randomUUID()}`
      const response = await fetch(new URL(`/sectary/${endpoint}`, entryUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload }),
      })
      assert.match(response.headers.get('content-type') ?? '', /^application\/json/iu, `RPC ${endpoint} must answer JSON`)
      const body = await response.json()
      return { response, body, rpcId }
    }
    async function rpcOk(endpoint, payload = {}) {
      const { response, body, rpcId } = await callRpc(endpoint, payload)
      assert.equal(response.status, 200)
      assert.equal(body.type, 'server-response')
      assert.equal(body.rpcId, rpcId)
      assert.equal(body.result?.ok, true, `RPC ${endpoint} failed: ${redact(JSON.stringify(body.result?.error ?? body)).slice(0, 400)}`)
      return body.result.value
    }

    let status
    const statusDeadline = Date.now() + 30000
    let lastStatusError
    while (Date.now() < statusDeadline) {
      try {
        status = await rpcOk('status.get', {})
      } catch (error) {
        lastStatusError = error
        await sleep(150)
        continue
      }
      if (status.state === 'ready' || status.state === 'unavailable') break
      await sleep(150)
    }
    assert.ok(status, `owner RPC status never answered: ${lastStatusError?.message}`)
    assert.equal(status.state, 'ready', `core must become ready: ${redact(JSON.stringify(status))}`)
    assert.equal(status.version, '0.4.0')
    assert.equal(status.preset, 'sectary')
    assert.equal(status.apiBasePath, '/sectary/api/v1')
    assert.equal(path.resolve(status.cwd ?? ''), path.join(path.resolve(home), 'data', 'sectary'))
    assert.ok(typeof status.sessionId === 'string' && status.sessionId.length > 0, 'core must expose its hidden session id')
    assert.equal(path.resolve(status.soul?.path ?? ''), path.join(path.resolve(home), 'config', 'sectary', 'SOUL.md'))
    assert.equal(status.soul?.displayPath, '$DSH_HOME/config/sectary/SOUL.md')
    assert.equal(status.soul?.exists, true)
    const seededSoul = await readFile(status.soul.path, 'utf8')
    assert.ok(seededSoul.startsWith('# Sectary SOUL'), 'fresh isolated home must seed SOUL.md')
    assert.equal(status.soul.bytes, Buffer.byteLength(seededSoul))
    ok('owner RPC reports a ready hidden core session and seeded SOUL.md under the isolated home')

    const unknown = await callRpc('not.an.operation', {})
    assert.equal(unknown.response.status, 200)
    assert.equal(unknown.body.result?.ok, false)
    assert.equal(unknown.body.result?.error?.code, 'sectary/invalid-input')
    assert.equal(typeof unknown.body.result?.error?.details, 'object')
    ok('owner RPC rejects unknown operations with the sectary boundary error')

    const readCredential = await rpcOk('tokens.create', { label: '  it-read  ', scopes: ['read'] })
    assert.match(readCredential.token, /^sect_[A-Za-z0-9_-]{20,}$/u)
    assert.equal(readCredential.view?.label, 'it-read')
    assert.deepEqual(readCredential.view?.scopes, ['read'])
    assert.ok(typeof readCredential.view?.prefix === 'string' && readCredential.view.prefix.startsWith('sect_'))
    assert.notEqual(readCredential.token, readCredential.view.prefix, 'token list prefix must not be the full secret')
    const writeCredential = await rpcOk('tokens.create', { label: 'it-write', scopes: ['write'] })
    assert.match(writeCredential.token, /^sect_[A-Za-z0-9_-]{20,}$/u)
    assert.equal(writeCredential.view?.label, 'it-write')
    assert.ok(writeCredential.view?.scopes?.includes('write'), 'write credential must carry the write scope')
    assert.notEqual(readCredential.token, writeCredential.token)
    const listedTokens = await rpcOk('tokens.list', {})
    assert.ok(Array.isArray(listedTokens))
    for (const credential of [readCredential, writeCredential]) {
      const listed = listedTokens.find(item => item?.id === credential.view.id)
      assert.ok(listed, 'tokens.list must include both created tokens')
      assert.equal(Object.hasOwn(listed, 'token'), false)
      assert.equal(Object.hasOwn(listed, 'hash'), false)
      assert.equal(JSON.stringify(listedTokens).includes(credential.token), false, 'owner token list must not reveal full secrets')
    }
    ok('owner RPC creates read/write credentials and lists only token metadata')

    const apiBase = new URL('/sectary/api/v1/', entryUrl)
    async function api(method, route, { token, body } = {}) {
      const headers = {}
      if (token !== undefined) headers.authorization = `Bearer ${token}`
      if (body !== undefined) headers['content-type'] = 'application/json'
      const response = await fetch(new URL(route.replace(/^\//u, ''), apiBase), {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      const text = await response.text()
      let json
      try {
        json = text.length === 0 ? undefined : JSON.parse(text)
      } catch {
        json = undefined
      }
      return { status: response.status, headers: response.headers, json, text }
    }

    const missingToken = await api('GET', 'status')
    assert.equal(missingToken.status, 401)
    assert.equal(missingToken.headers.get('www-authenticate'), 'Bearer')
    assert.equal(missingToken.json?.ok, false)
    assert.equal(missingToken.json?.error?.code, 'sectary/forbidden')
    const badToken = await api('GET', 'status', { token: 'sect_invalid_test_token_value' })
    assert.equal(badToken.status, 401)
    assert.equal(badToken.headers.get('www-authenticate'), 'Bearer')
    assert.equal(badToken.json?.error?.code, 'sectary/forbidden')
    ok('Bearer API rejects missing and invalid tokens with 401 and a Bearer challenge')

    const apiStatus = await api('GET', 'status', { token: readCredential.token })
    assert.equal(apiStatus.status, 200, redact(apiStatus.text).slice(0, 400))
    assert.equal(apiStatus.json?.state, 'ready')
    assert.equal(apiStatus.json?.apiBasePath, '/sectary/api/v1')
    assert.equal(apiStatus.json?.sessionId, status.sessionId)
    const apiEvents = await api('GET', 'events?cursor=0&timeoutMs=0', { token: readCredential.token })
    assert.equal(apiEvents.status, 200, redact(apiEvents.text).slice(0, 400))
    assert.ok(Number.isInteger(apiEvents.json?.cursor) && apiEvents.json.cursor >= 0)
    assert.ok(Array.isArray(apiEvents.json?.events))
    assert.equal(apiEvents.json?.reset, false)
    const apiEventsAlias = await api('GET', 'events/poll?cursor=0&timeout=0', { token: readCredential.token })
    assert.equal(apiEventsAlias.status, 200)
    assert.ok(Array.isArray(apiEventsAlias.json?.events))
    const apiHistory = await api('GET', 'conversation/history', { token: readCredential.token })
    assert.equal(apiHistory.status, 200)
    assert.ok(Array.isArray(apiHistory.json?.messages))
    assert.equal(apiHistory.json?.active, true)
    assert.equal(apiHistory.json?.running, false)
    assert.equal(apiHistory.json?.truncated, false)
    for (const [route, key] of [['interactions', null], ['tasks', null], ['schedules', null]]) {
      const result = await api('GET', route, { token: readCredential.token })
      assert.equal(result.status, 200, `${route}: ${redact(result.text).slice(0, 300)}`)
      assert.ok(Array.isArray(result.json), `${route} must return an array`)
      if (key !== null) assert.ok(Array.isArray(result.json[key]))
    }
    ok('read-scoped Bearer API exposes status, events, conversation and empty supervisor collections')

    const readSoulBefore = await api('GET', 'soul', { token: readCredential.token })
    assert.equal(readSoulBefore.status, 200)
    assert.equal(readSoulBefore.json?.content, seededSoul)
    assert.equal(readSoulBefore.json?.state?.exists, true)
    const deniedSoulWrite = await api('PUT', 'soul', { token: readCredential.token, body: { content: '# Forbidden edit\n' } })
    assert.equal(deniedSoulWrite.status, 403)
    assert.equal(deniedSoulWrite.json?.ok, false)
    assert.equal(deniedSoulWrite.json?.error?.code, 'sectary/forbidden')
    assert.equal(await readFile(status.soul.path, 'utf8'), seededSoul, 'denied write must not modify SOUL.md')
    const deniedDispatch = await api('POST', 'tasks/dispatch', { token: readCredential.token, body: {} })
    assert.equal(deniedDispatch.status, 403, 'read token must be rejected before task input validation or dispatch')
    assert.equal(deniedDispatch.json?.error?.code, 'sectary/forbidden')
    const deniedSend = await api('POST', 'conversation/send', { token: readCredential.token, body: {} })
    assert.equal(deniedSend.status, 403, 'read token must be rejected before conversation validation or prompting')
    assert.equal(deniedSend.json?.error?.code, 'sectary/forbidden')
    const tasksStillEmpty = await api('GET', 'tasks', { token: readCredential.token })
    assert.deepEqual(tasksStillEmpty.json, [])
    ok('read-scoped token cannot write SOUL, dispatch tasks or send conversation prompts')

    const editedSoul = '# Integration SOUL\n\nUpdated through authenticated API.\n'
    const soulWrite = await api('PUT', 'soul', { token: writeCredential.token, body: { content: editedSoul } })
    assert.equal(soulWrite.status, 200, redact(soulWrite.text).slice(0, 300))
    assert.equal(soulWrite.json?.content, editedSoul)
    assert.equal(soulWrite.json?.state?.exists, true)
    assert.equal(soulWrite.json?.state?.bytes, Buffer.byteLength(editedSoul))
    assert.equal(await readFile(status.soul.path, 'utf8'), editedSoul, 'API SOUL write must persist to disk')
    const soulReadAlias = await api('GET', 'soul/read', { token: readCredential.token })
    assert.equal(soulReadAlias.status, 200)
    assert.equal(soulReadAlias.json?.content, editedSoul)
    const oversizedSoul = await api('PUT', 'soul', { token: writeCredential.token, body: { content: 'x'.repeat(65537) } })
    assert.equal(oversizedSoul.status, 413)
    assert.equal(oversizedSoul.json?.error?.code, 'sectary/invalid-input')
    assert.equal(await readFile(status.soul.path, 'utf8'), editedSoul, 'oversized rejected write must keep the last valid SOUL.md')
    const soulReset = await api('POST', 'soul/reset', { token: writeCredential.token, body: {} })
    assert.equal(soulReset.status, 200)
    assert.ok(typeof soulReset.json?.content === 'string' && soulReset.json.content.startsWith('# Sectary SOUL'))
    assert.notEqual(soulReset.json?.content, editedSoul)
    assert.equal(await readFile(status.soul.path, 'utf8'), soulReset.json.content, 'SOUL reset must persist the default to disk')
    ok('write-scoped API updates and resets SOUL.md, rejects oversized bodies and maps boundary errors')

    const nestedCreate = await api('POST', 'tokens', { token: writeCredential.token, body: { label: 'it-nested', scopes: ['read'] } })
    assert.equal(nestedCreate.status, 200, redact(nestedCreate.text).slice(0, 300))
    assert.ok(typeof nestedCreate.json?.token === 'string' && nestedCreate.json.token.startsWith('sect_'))
    assert.equal(nestedCreate.json?.view?.label, 'it-nested')
    const nestedStatus = await api('GET', 'status', { token: nestedCreate.json.token })
    assert.equal(nestedStatus.status, 200)
    assert.equal(nestedStatus.json?.state, 'ready')
    const nestedRevoke = await api('DELETE', `tokens/${encodeURIComponent(nestedCreate.json.view.id)}`, { token: writeCredential.token })
    assert.equal(nestedRevoke.status, 200, redact(nestedRevoke.text).slice(0, 300))
    assert.deepEqual(nestedRevoke.json, { revoked: true })
    const revokedStatus = await api('GET', 'status', { token: nestedCreate.json.token })
    assert.equal(revokedStatus.status, 401)
    assert.equal(revokedStatus.headers.get('www-authenticate'), 'Bearer')
    assert.equal(revokedStatus.json?.error?.code, 'sectary/forbidden')
    const ownerListAfterRevoke = await rpcOk('tokens.list', {})
    assert.equal(ownerListAfterRevoke.some(item => item?.id === nestedCreate.json.view.id), false, 'revoked token must leave the token list')
    assert.ok(ownerListAfterRevoke.some(item => item?.id === readCredential.view.id) && ownerListAfterRevoke.some(item => item?.id === writeCredential.view.id))
    ok('write-scoped API creates and revokes a nested token; revoked credentials immediately stop working')

    const resetViaApi = await api('POST', 'core.reset', { token: writeCredential.token, body: {} })
    assert.equal(resetViaApi.status, 404)
    assert.equal(resetViaApi.json?.error?.code, 'sectary/not-found')
    const unknownApi = await api('GET', 'does-not-exist', { token: writeCredential.token })
    assert.equal(unknownApi.status, 404)
    assert.equal(unknownApi.json?.error?.code, 'sectary/not-found')
    const statusAfter = await api('GET', 'status', { token: readCredential.token })
    assert.equal(statusAfter.status, 200)
    assert.equal(statusAfter.json?.state, 'ready')
    assert.equal(statusAfter.json?.sessionId, status.sessionId, 'core.reset must not run through the Bearer API')
    ok('Bearer API does not expose core.reset and keeps the core session unchanged')

    const initialSessionId = status.sessionId
    const expectedDefault = { provider: MOCK_PROVIDER_ID, model: MOCK_PRIMARY_MODEL_ID }
    const expectedSecondary = { provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID }
    const expectedSecondaryLow = { ...expectedSecondary, reasoningEffort: 'low' }

    async function waitForReadyStatus(label) {
      const deadline = Date.now() + 30000
      let lastError
      while (Date.now() < deadline) {
        try {
          const current = await rpcOk('status.get', {})
          if (current.state === 'ready') return current
          if (current.state === 'unavailable') assert.fail(`${label}: ${redact(JSON.stringify(current))}`)
        } catch (error) {
          lastError = error
        }
        await sleep(150)
      }
      assert.fail(`${label}: timed out waiting for ready status${lastError === undefined ? '' : `: ${lastError.message}`}`)
    }

    async function sendAndAwaitReply(text, expectedModel, expectedEffort) {
      const requestId = randomUUID()
      const beforeHistory = await rpcOk('conversation.history', {})
      const assistantBefore = beforeHistory.messages.filter(message => message.role === 'assistant').length
      const baseline = await rpcOk('events.poll', {})
      const requestsBefore = mockProvider.requests.length
      const sent = await rpcOk('conversation.send', { text, requestId })
      assert.equal(sent.accepted, true)
      assert.equal(sent.messageId, requestId)
      let history
      let reply
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        history = await rpcOk('conversation.history', {})
        const assistants = history.messages.filter(message => message.role === 'assistant')
        const candidate = assistants.at(-1)
        if (assistants.length > assistantBefore && candidate?.state === 'complete' && candidate.text === MOCK_REPLY_TEXT && history.running === false) {
          const user = history.messages.find(message => message.role === 'user' && message.id === requestId)
          if (user?.text === text) {
            reply = candidate
            break
          }
        }
        await sleep(50)
      }
      assert.ok(reply, `mock reply did not complete for prompt: ${text}`)
      assert.ok(history.messages.some(message => message.role === 'user' && message.id === requestId && message.text === text), 'conversation history must contain the sent user message')
      const streamed = await rpcOk('events.poll', { cursor: baseline.cursor, timeoutMs: 0, sections: ['conversation'] })
      assert.equal(streamed.reset, false)
      const deltas = streamed.events.filter(event => event.type === 'conversation.delta')
      assert.ok(deltas.some(event => event.reset === true), 'mock turn must publish a streaming start marker')
      assert.equal(deltas.filter(event => event.reset !== true).map(event => event.text).join(''), MOCK_REPLY_TEXT, 'streamed deltas must assemble into the mock reply')
      const newRequests = mockProvider.requests.slice(requestsBefore)
      const requestRecords = newRequests.filter(request => request.model === expectedModel && request.reasoningEffort === expectedEffort && request.stream && request.toolCount > 0)
      assert.ok(requestRecords.length > 0, `local mock provider must receive the conversation request; new requests: ${JSON.stringify(newRequests.map(request => ({ model: request.model, effort: request.reasoningEffort, stream: request.stream, tools: request.toolCount, lastUser: request.lastUserText.slice(0, 80) })))}`)
      const request = requestRecords.at(-1)
      assert.equal(request.path, '/v1/chat/completions')
      assert.equal(request.authorized, true)
      assert.deepEqual([...request.toolNames].sort(), SECTARY_ALLOWED_TOOL_NAMES, `Sectary model requests must expose only orchestration tools, got ${JSON.stringify(request.toolNames)}`)
      assert.equal(request.toolCount, SECTARY_ALLOWED_TOOL_NAMES.length)
      assert.equal([...request.systemTexts, ...request.userTexts].some(text => text.includes('POLLUTER_')), false, 'host-only prompt sections, contexts and tool guidance must not reach the Sectary model')
      return { reply, request }
    }

    async function restartWebServer() {
      await stopWebServer(server)
      server = await launchWebServer(patchPath)
      entryUrl = server.url
      baseUrl = new URL('/', entryUrl)
      const entryResponse = await fetch(entryUrl, { redirect: 'manual' })
      assert.equal(entryResponse.status, 303)
      assert.equal(entryResponse.headers.get('location'), './')
      cookie = cookieHeaderFrom(entryResponse)
    }

    let catalog = await rpcOk('model.catalog', {})
    assert.equal(catalog.state, 'ready')
    assert.deepEqual(catalog.default, expectedDefault)
    assert.deepEqual(catalog.current, expectedDefault)
    const mockProviderView = catalog.providers.find(provider => provider.id === MOCK_PROVIDER_ID)
    assert.ok(mockProviderView, `model.catalog must list ${MOCK_PROVIDER_ID}; got ${catalog.providers.map(provider => provider.id).join(', ')}`)
    assert.equal(mockProviderView.name, MOCK_PROVIDER_NAME)
    assert.equal(mockProviderView.unavailable, undefined)
    assert.deepEqual(mockProviderView.models.map(model => model.id), [MOCK_PRIMARY_MODEL_ID, MOCK_SECONDARY_MODEL_ID])
    assert.deepEqual(mockProviderView.models.map(model => model.name), [MOCK_PRIMARY_MODEL_NAME, MOCK_SECONDARY_MODEL_NAME])
    for (const model of mockProviderView.models) {
      assert.equal(model.reasoningUnavailable, undefined)
      assert.deepEqual(model.reasoning?.efforts.map(effort => effort.id), MOCK_REASONING_EFFORTS)
      assert.equal(model.reasoning?.defaultEffort, MOCK_DEFAULT_EFFORT)
    }
    ok('model.catalog lists the mock provider, models, reasoning efforts and workspace default')

    const rejectedSelections = [
      { provider: MOCK_PROVIDER_ID, model: 'sectary-mock-unlisted' },
      { provider: 'sectary-mock-unlisted', model: MOCK_PRIMARY_MODEL_ID },
      { provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID, reasoningEffort: 'unsupported-effort' },
    ]
    for (const selection of rejectedSelections) {
      const rejected = await callRpc('model.select', selection)
      assert.equal(rejected.response.status, 200)
      assert.equal(rejected.body.result?.ok, false, `invalid selection must fail: ${JSON.stringify(selection)}`)
      assert.equal(rejected.body.result?.error?.code, 'sectary/invalid-input')
      assert.equal(typeof rejected.body.result?.error?.details, 'object')
    }
    const catalogAfterRejections = await rpcOk('model.catalog', {})
    assert.deepEqual(catalogAfterRejections.current, expectedDefault, 'rejected selections must not change the core selection')
    assert.deepEqual(catalogAfterRejections.default, expectedDefault, 'rejected selections must not change the workspace default')
    ok('model.select rejects unlisted providers/models and unsupported reasoning efforts without changing selection')

    await sendAndAwaitReply('Sectary mock initial default check.', MOCK_PRIMARY_MODEL_ID, MOCK_DEFAULT_EFFORT)
    ok('conversation.send streams a complete mock reply from the default model on core creation')

    await restartWebServer()
    const resumedStatus = await waitForReadyStatus('resumed default status')
    assert.equal(resumedStatus.sessionId, initialSessionId, 'restart must resume the persisted core session')
    const resumedCatalog = await rpcOk('model.catalog', {})
    assert.deepEqual(resumedCatalog.default, expectedDefault)
    assert.deepEqual(resumedCatalog.current, expectedDefault)
    const rebuiltHistory = await rpcOk('conversation.history', {})
    assert.ok(rebuiltHistory.messages.some(message => message.role === 'assistant' && message.text === MOCK_REPLY_TEXT), 'restart must rebuild conversation history from the session log')
    await sendAndAwaitReply('Sectary mock resumed default check.', MOCK_PRIMARY_MODEL_ID, MOCK_DEFAULT_EFFORT)
    ok('resumed core uses the default model and answers through the mock provider')

    const explicit = await rpcOk('model.select', { provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID, reasoningEffort: 'low' })
    assert.deepEqual(explicit.current, expectedSecondaryLow)
    assert.deepEqual(explicit.default, expectedDefault, 'model.select must not change the workspace default')
    await sendAndAwaitReply('Sectary mock explicit effort check.', MOCK_SECONDARY_MODEL_ID, 'low')
    ok('model.select applies an explicit effort and the next conversation uses the selected mock model')

    const cleared = await rpcOk('model.select', { provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID, reasoningEffort: null })
    assert.deepEqual(cleared.current, expectedSecondary)
    assert.equal(Object.hasOwn(cleared.current ?? {}, 'reasoningEffort'), false, 'null effort must clear the recorded reasoning choice')
    assert.equal(cleared.providers.find(provider => provider.id === MOCK_PROVIDER_ID)?.models.find(model => model.id === MOCK_SECONDARY_MODEL_ID)?.reasoning?.defaultEffort, MOCK_DEFAULT_EFFORT)
    assert.deepEqual(cleared.default, expectedDefault, 'null effort must keep the workspace default unchanged')
    await sendAndAwaitReply('Sectary mock provider default effort check.', MOCK_SECONDARY_MODEL_ID, MOCK_DEFAULT_EFFORT)
    ok('null reasoning effort clears the recorded choice back to the provider default high')

    const persistedSelection = await rpcOk('model.select', { provider: MOCK_PROVIDER_ID, model: MOCK_SECONDARY_MODEL_ID, reasoningEffort: 'low' })
    assert.deepEqual(persistedSelection.current, expectedSecondaryLow)
    await restartWebServer()
    const finalStatus = await waitForReadyStatus('persisted selection status')
    assert.equal(finalStatus.sessionId, initialSessionId, 'second restart must resume the same core session')
    const finalCatalog = await rpcOk('model.catalog', {})
    assert.deepEqual(finalCatalog.default, expectedDefault, 'restart must preserve the workspace default')
    assert.deepEqual(finalCatalog.current, expectedSecondaryLow, 'restart must preserve the selected model and explicit effort')
    assert.ok(finalCatalog.providers.find(provider => provider.id === MOCK_PROVIDER_ID)?.models.some(model => model.id === MOCK_SECONDARY_MODEL_ID))
    await sendAndAwaitReply('Sectary mock post-restart selection check.', MOCK_SECONDARY_MODEL_ID, 'low')
    ok('selected mock model and explicit effort persist across restart and drive the resumed core')

    const dispatchPrompt = `${E2E_PROMPT}: delegate this work to a DSH session, wait for it to finish, and report the result here.`
    const e2eRequestId = randomUUID()
    const requestsBeforeE2e = mockProvider.requests.length
    const sentE2e = await rpcOk('conversation.send', { text: dispatchPrompt, requestId: e2eRequestId })
    assert.equal(sentE2e.accepted, true)
    let completedTask
    let historyAfterE2e = { messages: [], running: true }
    const e2eDeadline = Date.now() + 45000
    while (Date.now() < e2eDeadline) {
      const tasks = await rpcOk('tasks.list', {})
      completedTask = tasks.find(task => task.title === E2E_TASK_TITLE && task.status === 'completed')
      historyAfterE2e = await rpcOk('conversation.history', { limit: 100 })
      const reported = historyAfterE2e.messages.some(message => message.role === 'assistant' && message.text.includes(E2E_WORKER_REPLY))
      if (completedTask && reported && historyAfterE2e.running === false) break
      await sleep(100)
    }
    assert.ok(completedTask, 'Sectary must dispatch a real worker session to completion through its own tool call')
    assert.equal(completedTask.lastReply, E2E_WORKER_REPLY, 'the worker result must return to Sectary task state')
    assert.ok(historyAfterE2e.messages.some(message => message.role === 'assistant' && message.text === `Worker session report received: ${E2E_WORKER_REPLY}`), 'the secretary must report the worker result in the conversation')
    assert.equal(historyAfterE2e.running, false, 'the orchestration turn must settle after reporting')
    assert.equal(historyAfterE2e.messages.some(message => message.role === 'user' && message.text.includes('[Sectary worker update')), false, 'worker updates must not be disguised as user messages')
    const e2eRequests = mockProvider.requests.slice(requestsBeforeE2e)
    const coreRequests = e2eRequests.filter(request => request.toolNames.includes('sectary_task_dispatch'))
    assert.ok(coreRequests.length >= 2, `secretary must make model requests before and after the worker result; got ${coreRequests.length}`)
    for (const request of coreRequests) {
      assert.deepEqual([...request.toolNames].sort(), SECTARY_ALLOWED_TOOL_NAMES, `the orchestrator must keep only its eleven tools, got ${JSON.stringify(request.toolNames)}`)
      assert.equal(request.toolCount, SECTARY_ALLOWED_TOOL_NAMES.length)
      assert.equal(request.toolNames.some(name => /^(?:bash|pwsh|read|write|edit|fs|web|shell|exec|file)/iu.test(name)), false, `Sectary must not receive execution tools, got ${JSON.stringify(request.toolNames)}`)
    }
    assert.ok(coreRequests.some(request => request.toolCalls.includes('sectary_task_dispatch')), 'Sectary must choose to dispatch the worker rather than being handed one by the harness')
    const workerRequest = e2eRequests.find(request => !request.toolNames.includes('sectary_task_dispatch') && request.toolNames.length > 0 && request.text === E2E_WORKER_REPLY)
    assert.ok(workerRequest, 'the real worker session must receive its own model request and produce its own reply')
    assert.equal(workerRequest.toolNames.some(name => name.startsWith('sectary_')), false, 'worker sessions must not receive the Sectary orchestration tools')
    assert.ok(workerRequest.toolNames.some(name => /bash|pwsh|fs|web|shell|exec|write|edit/iu.test(name)), 'ordinary worker sessions must keep their execution tools')
    assert.ok(workerRequest.userTexts.some(text => text.includes(E2E_WORKER_MARKER)), 'worker must receive its delegated instruction')
    assert.equal(workerRequest.userTexts.some(text => text.includes(E2E_PROMPT)), false, 'worker must not be handed the secretary conversation')
    ok('Sectary autonomously dispatches a real DSH worker session, reports its result in the conversation and keeps execution tools away from the secretary')

    const askPrompt = `${E2E_ASK_PROMPT}: delegate this check and ask me for confirmation in this conversation before reporting.`
    const askRequestId = randomUUID()
    const requestsBeforeAsk = mockProvider.requests.length
    const sentAsk = await rpcOk('conversation.send', { text: askPrompt, requestId: askRequestId })
    assert.equal(sentAsk.accepted, true)
    let pendingAsk = null
    let waitDiagnostics = null
    const askDeadline = Date.now() + 45000
    while (Date.now() < askDeadline) {
      const interactions = await rpcOk('interactions.list', {})
      pendingAsk = interactions.find(item => item.kind === 'question' && item.taskId !== undefined)
      if (pendingAsk) break
      if (Date.now() + 3500 > askDeadline) {
        waitDiagnostics = {
          tasks: (await rpcOk('tasks.list', {})).map(task => ({ title: task.title, status: task.status, lastReply: task.lastReply, error: task.error, workerSessionId: task.workerSessionId })),
          history: (await rpcOk('conversation.history', { limit: 100 })).messages.slice(-14).map(message => ({ role: message.role, text: message.text.slice(0, 300) })),
          interactions,
          requests: mockProvider.requests.slice(requestsBeforeAsk).map(request => ({ names: request.toolNames.length, calls: request.toolCalls, text: request.text.slice(0, 200), tool: request.lastToolText.slice(-700), users: request.userTexts.map(text => text.slice(-160)) })),
        }
      }
      await sleep(100)
    }
    assert.ok(pendingAsk, `a worker question must surface as a pending interaction in the Sectary conversation; diagnostics=${JSON.stringify(waitDiagnostics)}`)
    assert.equal(pendingAsk.kind, 'question')
    assert.equal(pendingAsk.title, 'Should this DSH session continue with the check?')
    assert.equal(pendingAsk.questions?.[0]?.header, 'Confirm')
    assert.equal(pendingAsk.questions?.[0]?.id, 'q_confirm')
    assert.equal(pendingAsk.questions?.[0]?.multiSelect, false)
    assert.deepEqual(pendingAsk.questions?.[0]?.options?.map(option => option.label), ['Continue', 'Stop'])
    const waitingTask = (await rpcOk('tasks.list', {})).find(task => task.id === pendingAsk.taskId)
    assert.ok(waitingTask, 'the pending question must link back to its worker task')
    assert.equal(waitingTask.status, 'waiting_interaction')
    assert.equal(waitingTask.pendingInteraction, true)
    const duringAsk = await rpcOk('conversation.history', { limit: 100 })
    assert.equal(duringAsk.messages.some(message => message.role === 'user' && message.text.includes('[Sectary worker update')), false, 'pending worker interactions must not appear as fake user updates')
    const answered = await rpcOk('conversation.answerInteraction', { interactionId: pendingAsk.id, response: { answers: [{ id: 'q_confirm', selected: ['Continue'], custom: 'Proceed now' }] } })
    assert.deepEqual(answered, { ok: true }, 'answers submitted in the Sectary conversation must reach the waiting worker')
    let completedAskTask
    let historyAfterAsk = { messages: [], running: true }
    let interactionsAfterAsk = [pendingAsk]
    const askCompletedDeadline = Date.now() + 45000
    while (Date.now() < askCompletedDeadline) {
      const tasks = await rpcOk('tasks.list', {})
      completedAskTask = tasks.find(task => task.title === E2E_ASK_TASK_TITLE && task.status === 'completed')
      historyAfterAsk = await rpcOk('conversation.history', { limit: 100 })
      interactionsAfterAsk = await rpcOk('interactions.list', {})
      const reported = historyAfterAsk.messages.some(message => message.role === 'assistant' && message.text.includes(E2E_ASK_WORKER_REPLY))
      if (completedAskTask && reported && historyAfterAsk.running === false && interactionsAfterAsk.length === 0) break
      await sleep(100)
    }
    assert.ok(completedAskTask, 'the worker must finish after the user confirms in the conversation')
    assert.equal(completedAskTask.lastReply, E2E_ASK_WORKER_REPLY)
    assert.ok(historyAfterAsk.messages.some(message => message.role === 'assistant' && message.text === `Worker session report received: ${E2E_ASK_WORKER_REPLY}`), 'the final result must be reported after confirmation')
    assert.equal(historyAfterAsk.running, false)
    assert.deepEqual(interactionsAfterAsk, [], 'answered interactions must be cleared')
    assert.equal(historyAfterAsk.messages.some(message => message.role === 'user' && message.text.includes('[Sectary worker update')), false)
    const askRequests = mockProvider.requests.slice(requestsBeforeAsk)
    const askCoreRequests = askRequests.filter(request => request.toolNames.includes('sectary_task_dispatch'))
    assert.ok(askCoreRequests.length >= 2, 'the secretary must handle the worker result after confirmation')
    for (const request of askCoreRequests) {
      assert.deepEqual([...request.toolNames].sort(), SECTARY_ALLOWED_TOOL_NAMES)
      assert.equal(request.toolCount, SECTARY_ALLOWED_TOOL_NAMES.length)
    }
    const askWorkerRequests = askRequests.filter(request => request.toolNames.length > 0 && request.userTexts.some(text => text.includes(E2E_ASK_WORKER_MARKER)))
    assert.ok(askWorkerRequests.length >= 2, 'the worker must ask and then continue after receiving the answer')
    assert.ok(askWorkerRequests[0].toolNames.includes('ask_user_question'), 'the worker must own the question tool')
    assert.ok(askWorkerRequests[0].toolCalls.includes('ask_user_question'), 'the worker must decide to ask the user')
    assert.equal(askWorkerRequests.every(request => request.toolNames.every(name => !name.startsWith('sectary_'))), true)
    const continued = askWorkerRequests.slice(1).find(request => request.lastToolText.includes('"answers"'))
    assert.ok(continued, 'the worker continuation must include the answers tool result')
    assert.ok(continued.lastToolText.includes('Continue') && continued.lastToolText.includes('Proceed now'), 'the worker must receive both selection and custom text from the conversation answer')
    assert.ok(askWorkerRequests.some(request => request.text === E2E_ASK_WORKER_REPLY), 'the worker must produce its final reply after confirmation')
    ok('a worker question is surfaced in the conversation, answers reach the real waiting session and the final report returns')

    const e2eWorkspacePath = path.join(root, 'e2e-workspace')
    await mkdir(e2eWorkspacePath)
    controlWorkspacePath = e2eWorkspacePath
    controlReadSessionId = completedTask.workerSessionId
    const controlPrompt = `${E2E_CONTROL_PROMPT}: inspect the available models, permission modes and existing sessions, register the supplied workspace, read the earlier worker session, then dispatch a configured DSH worker.`
    const controlRequestId = randomUUID()
    const requestsBeforeControl = mockProvider.requests.length
    const sentControl = await rpcOk('conversation.send', { text: controlPrompt, requestId: controlRequestId })
    assert.equal(sentControl.accepted, true)
    let configuredTask
    let controlHistory = { messages: [], running: true }
    const controlDeadline = Date.now() + 45000
    while (Date.now() < controlDeadline) {
      const tasks = await rpcOk('tasks.list', {})
      configuredTask = tasks.find(task => task.title === E2E_CONTROL_TASK_TITLE && task.status === 'completed')
      controlHistory = await rpcOk('conversation.history', { limit: 100 })
      const reported = controlHistory.messages.some(message => message.role === 'assistant' && message.text.includes(E2E_CONTROL_WORKER_REPLY))
      if (configuredTask && reported && controlHistory.running === false) break
      await sleep(100)
    }
    assert.ok(configuredTask, `Sectary must finish a worker configured through its native capability tools; tasks=${JSON.stringify((await rpcOk('tasks.list', {})).map(task => ({ title: task.title, status: task.status, error: task.error })))}`)
    assert.equal(configuredTask.lastReply, E2E_CONTROL_WORKER_REPLY)
    assert.equal(configuredTask.provider, MOCK_PROVIDER_ID)
    assert.equal(configuredTask.model, MOCK_SECONDARY_MODEL_ID)
    assert.equal(configuredTask.reasoningEffort, 'low')
    assert.equal(configuredTask.agentTeam, true)
    assert.equal(configuredTask.permissionMode, 'read-only')
    assert.ok(typeof configuredTask.workspaceId === 'string' && configuredTask.workspaceId.length > 0, 'the configured worker must belong to the workspace registered through Sectary')
    assert.ok(controlHistory.messages.some(message => message.role === 'assistant' && message.text === `Worker session report received: ${E2E_CONTROL_WORKER_REPLY}`))
    assert.equal(controlHistory.running, false)
    assert.equal(controlHistory.messages.some(message => message.role === 'user' && message.text.includes('[Sectary worker update')), false)
    const controlRequests = mockProvider.requests.slice(requestsBeforeControl)
    const controlCoreRequests = controlRequests.filter(request => request.toolNames.includes('sectary_task_dispatch'))
    assert.ok(controlCoreRequests.length >= 7, `the secretary must discover settings and dispatch through native tools; got ${controlCoreRequests.length} model requests`)
    for (const request of controlCoreRequests) {
      assert.deepEqual([...request.toolNames].sort(), SECTARY_ALLOWED_TOOL_NAMES, `the configured secretary must still expose only its own toolset, got ${JSON.stringify(request.toolNames)}`)
      assert.equal(request.toolCount, SECTARY_ALLOWED_TOOL_NAMES.length)
      assert.equal([...request.systemTexts, ...request.userTexts].some(text => text.includes('POLLUTER_')), false, 'a polluted host must not inject prompt sections, contexts or guidance into Sectary')
    }
    const called = new Set(controlCoreRequests.flatMap(request => request.toolCalls))
    for (const name of ['sectary_workspace_create', 'sectary_models', 'sectary_permission_modes', 'sectary_sessions', 'sectary_session_view', 'sectary_task_dispatch']) {
      assert.ok(called.has(name), `Sectary must autonomously call ${name}`)
    }
    const configuredWorker = controlRequests.find(request => !request.toolNames.includes('sectary_task_dispatch') && request.toolNames.length > 0 && request.userTexts.some(text => text.includes(E2E_CONTROL_WORKER_MARKER)))
    assert.ok(configuredWorker, 'the configured worker must receive its own model request')
    assert.equal(configuredWorker.model, MOCK_SECONDARY_MODEL_ID)
    assert.equal(configuredWorker.reasoningEffort, 'low')
    assert.equal(configuredWorker.text, E2E_CONTROL_WORKER_REPLY)
    assert.equal(configuredWorker.toolNames.some(name => name.startsWith('sectary_')), false, 'ordinary workers must not receive Sectary orchestration tools')
    assert.ok(configuredWorker.toolNames.some(name => /^team_task_/u.test(name)), 'enabling agentTeam must expose the native Team tools to the worker')
    assert.ok(configuredWorker.toolNames.includes('host_polluter_probe') || [...configuredWorker.systemTexts, ...configuredWorker.userTexts].some(text => text.includes('POLLUTER_')), 'the pollution test plugin must be active for ordinary host sessions so the Sectary isolation assertion is meaningful')
    const catalogAfterControl = await rpcOk('model.catalog', {})
    assert.deepEqual(catalogAfterControl.default, expectedDefault, 'configuring a worker model must not change the workspace default model')
    ok('Sectary discovers models, permission modes, sessions and workspaces through native tools and applies model, reasoning, Team and permission settings to its worker')
  } finally {
    try {
      if (server !== undefined) await stopWebServer(server)
    } finally {
      try {
        if (mockProvider !== undefined) await mockProvider.stop()
      } finally {
        assertInside(SCRATCH_ROOT, root, 'temporary DSH home before removal')
        await rm(root, { recursive: true, force: true, maxRetries: 3 })
      }
    }
  }
  ok('isolated web server stopped and its temporary DSH home was removed')
  console.log(`OK integration verification passed (${checks} checks)`)
}

async function clean() {
  if (!existsSync(SCRATCH_ROOT)) {
    console.log('OK clean: no scratch directory exists')
    return
  }
  const entries = await readdir(SCRATCH_ROOT, { withFileTypes: true })
  const targets = entries
    .filter(entry => entry.isDirectory() && entry.name.startsWith('sectary-test-'))
    .map(entry => path.join(SCRATCH_ROOT, entry.name))
  for (const target of targets) {
    assertInside(SCRATCH_ROOT, target, 'cleanup target')
    await rm(target, { recursive: true, force: true, maxRetries: 3 })
    console.log(`removed ${path.basename(target)}`)
  }
  console.log(`OK clean removed ${targets.length} sectary test director${targets.length === 1 ? 'y' : 'ies'}`)
}

async function main() {
  const command = process.argv[2] ?? 'verify'
  if (command === 'clean') {
    await clean()
    return
  }
  if (command !== 'verify') {
    console.error('Usage: node scripts/sectary-test.mjs [verify|clean]')
    process.exitCode = 2
    return
  }
  try {
    await verify()
  } catch (error) {
    console.error(`FAIL: ${redact(error?.stack ?? error)}`)
    process.exitCode = 1
  }
}

await main()
