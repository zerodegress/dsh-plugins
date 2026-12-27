import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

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
  const profileDir = path.join(home, 'profiles', PROFILE_NAME)
  let child
  const state = { stdout: '', stderr: '', exitCode: null, signal: null, spawnError: undefined }
  let checks = 0
  const ok = message => {
    checks += 1
    console.log(`OK ${message}`)
  }

  try {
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

    const config = runSync('composed config dump', dsh, ['--profile', PROFILE_NAME, '--dump-config'], { env }).stdout
    const hostStart = config.search(/^- id: sectary$/m)
    const presetStart = config.search(/^- id: preset-sectary$/m)
    assert.ok(hostStart >= 0, 'composed config must contain the sectary host row')
    assert.ok(presetStart > hostStart, 'composed config must contain the preset-sectary row after the host row')
    const hostSection = config.slice(hostStart, presetStart)
    assert.match(hostSection, /^  name: '@zerodegress\/dsh-sectary'$/m)
    for (const dependency of ['agents', 'sessions', 'storageDomain', 'webServer', 'connection', 'sessionController', 'schedule', 'workspaceRegistry']) {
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
      '@deepseek-ai/dsh-tool-todo',
      '@deepseek-ai/dsh-compaction-basic',
      '@deepseek-ai/dsh-command-compact',
      '@deepseek-ai/dsh-compaction-tool-result-pruner',
    ]) {
      assert.ok(presetSection.includes(`name: '${presetPlugin}'`), `preset-sectary must compose ${presetPlugin}`)
    }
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

    child = spawn(dsh, ['--profile', PROFILE_NAME, '--no-open', '--port', '0'], {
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
    const entryUrl = await waitForServerUrl(child, state)
    ok('real DSH web server started on an isolated loopback port')

    const entryResponse = await fetch(entryUrl, { redirect: 'manual' })
    assert.equal(entryResponse.status, 303)
    assert.equal(entryResponse.headers.get('location'), './')
    const cookie = cookieHeaderFrom(entryResponse)
    ok('entry token exchange issues a scoped auth cookie with a redirect')

    const baseUrl = new URL('/', entryUrl)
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
    assert.equal(status.version, '0.1.0')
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
  } finally {
    if (child !== undefined) {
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
    assertInside(SCRATCH_ROOT, root, 'temporary DSH home before removal')
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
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
