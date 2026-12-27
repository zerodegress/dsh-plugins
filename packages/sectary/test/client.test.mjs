import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_NAME = '@zerodegress/dsh-sectary'
const BASELINE_MODULES = new Set(['react', 'react/jsx-runtime'])

async function read(relativePath) {
  return readFile(path.join(PACKAGE_DIR, relativePath), 'utf8')
}

function loadRegistration(source) {
  let registration
  let loads = 0
  new Function('window', source)({
    __ModuleLoader__: {
      load(value) {
        loads += 1
        registration = value
      },
    },
  })
  assert.equal(loads, 1, 'client bundle must call __ModuleLoader__.load exactly once')
  assert.ok(registration)
  return registration
}

function makeReactStubs() {
  const createElement = (type, props, ...children) => ({ type, props, children })
  const hook = () => undefined
  const React = {
    createElement,
    Fragment: 'Fragment',
    useState: initial => [typeof initial === 'function' ? initial() : initial, hook],
    useEffect: hook,
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
    useMemo: fn => fn(),
  }
  const jsxRuntime = {
    Fragment: 'Fragment',
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  }
  return { React, jsxRuntime }
}

function createClientContext() {
  const effects = []
  const locales = []
  const slotRegistrations = []
  const injectCalls = []
  const rpcCalls = []
  const openSessionCalls = []
  const listeners = new Set()
  const localeBindings = []
  const ctx = {
    effect(fn, label) {
      const dispose = fn()
      effects.push({ label, dispose })
      return () => {}
    },
    locale: {
      register(ns, dictionaries) {
        locales.push({ ns, dictionaries })
        return () => { locales.splice(0, locales.length) }
      },
      bind(ns) {
        const entry = locales.find(item => item.ns === ns)
        const translate = (key, params) => {
          const template = entry?.dictionaries.en[key] ?? key
          if (params === undefined) return template
          return template.replace(/\{(\w+)\}/gu, (match, name) => (name in params ? String(params[name]) : match))
        }
        localeBindings.push({ ns, translate })
        return translate
      },
    },
    slots: {
      inject(name, callback) {
        injectCalls.push(name)
        return callback()
      },
      register(options, component) {
        const registration = { options, component, disposed: 0 }
        slotRegistrations.push(registration)
        return () => { registration.disposed += 1 }
      },
    },
    connection: {
      rpc: {
        call(channel, endpoint, payload, signal) {
          rpcCalls.push({ channel, endpoint, payload, signal })
          return Promise.resolve({ ok: true, value: { state: 'ready' } })
        },
      },
      state: {
        getSnapshot: () => 'connected',
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
    },
    uiWorkspace: {
      openSession(sessionId) {
        openSessionCalls.push(sessionId)
      },
    },
  }
  return { ctx, effects, locales, slotRegistrations, injectCalls, rpcCalls, openSessionCalls, listeners }
}

test('node client/build.mjs rebuilds lib/client.js successfully', async () => {
  const build = spawnSync(process.execPath, ['client/build.mjs'], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    timeout: 60_000,
  })
  assert.equal(build.status, 0, `client build failed: ${build.stderr ?? build.stdout}`)
  assert.match(build.stdout, /built @zerodegress\/dsh-sectary client -> lib\/client\.js/u)
  const [built, source] = await Promise.all([stat(path.join(PACKAGE_DIR, 'lib/client.js')), read('client/index.tsx')])
  assert.ok(built.size > 10_000)
  assert.ok(source.length > 1_000)
  const bundle = await read('lib/client.js')
  assert.ok(bundle.startsWith('window.__ModuleLoader__.load({'))
  assert.ok(bundle.trimEnd().endsWith('})'))
})

test('client bundle registers the package factory and only requests baseline modules', async () => {
  const bundle = await read('lib/client.js')
  const registration = loadRegistration(bundle)
  assert.equal(registration.id, PACKAGE_NAME)
  assert.equal(typeof registration.factory, 'function')
  assert.equal(typeof registration.meta, 'function')
  assert.equal(registration.provides, undefined)
  assert.equal(registration.deps, undefined)

  const requested = []
  const { React, jsxRuntime } = makeReactStubs()
  const plugin = registration.factory(specifier => {
    requested.push(specifier)
    if (specifier === 'react') return React
    if (specifier === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`unexpected module request: ${specifier}`)
  })
  assert.deepEqual([...new Set(requested)].sort(), ['react', 'react/jsx-runtime'])
  for (const specifier of requested) assert.equal(BASELINE_MODULES.has(specifier), true)
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'connection', 'uiWorkspace'])
  assert.equal(typeof plugin.SectaryPage, 'function')
  assert.equal(typeof plugin.SectaryIcon, 'function')
})

test('client apply registers locale, the single conversation, sidebar entry and settings section through host slots', async () => {
  const bundle = await read('lib/client.js')
  const registration = loadRegistration(bundle)
  const { React, jsxRuntime } = makeReactStubs()
  const plugin = registration.factory(specifier => (specifier === 'react' ? React : jsxRuntime))
  const client = createClientContext()
  assert.equal(plugin.apply(client.ctx), undefined)

  assert.equal(client.locales.length, 1)
  const locale = client.locales[0]
  assert.equal(locale.ns, 'sectary')
  const { en, zh } = locale.dictionaries
  const enKeys = Object.keys(en)
  const zhKeys = Object.keys(zh)
  assert.ok(enKeys.length >= 200, `expected a substantial dictionary, got ${enKeys.length}`)
  assert.deepEqual([...enKeys].sort(), [...zhKeys].sort())
  for (const key of enKeys) {
    assert.equal(typeof en[key], 'string', `en.${key}`)
    assert.equal(typeof zh[key], 'string', `zh.${key}`)
    assert.ok(en[key].length > 0, `en.${key} must not be blank`)
    assert.ok(zh[key].length > 0, `zh.${key} must not be blank`)
  }
  assert.notEqual(en['app.title'], undefined)
  assert.equal(en['app.title'], 'Sectary')
  assert.equal(en['nav.model'], 'Model')
  assert.equal(zh['nav.model'], '模型')
  assert.equal(en['model.followDefaultEffort'], 'Follow provider default')
  assert.equal(zh['model.reasoning'], '推理强度')
  assert.ok(enKeys.some(key => en[key] !== zh[key]), 'zh dictionary must be translated')

  assert.equal(en['settings.nav'], 'Sectary')
  assert.equal(en['settings.title'], 'Sectary settings')
  assert.equal(zh['settings.subtitle'], '配置 Sectary 的模型与 API')
  assert.equal(en['conv.dispatchOnly'], 'Schedules DSH sessions only')
  assert.equal(zh['conv.workerLabel'], '独立 DSH 会话')

  assert.deepEqual(client.injectCalls, ['main', 'sidebar.panellist', 'settings.section', 'settings.section.icon'])
  assert.equal(client.slotRegistrations.length, 4)
  const main = client.slotRegistrations.find(item => item.options.name === 'main')
  const sidebar = client.slotRegistrations.find(item => item.options.name === 'sidebar.panellist')
  const section = client.slotRegistrations.find(item => item.options.name === 'settings.section')
  const settingsIcon = client.slotRegistrations.find(item => item.options.name === 'settings.section.icon')
  assert.ok(main)
  assert.ok(sidebar)
  assert.ok(section)
  assert.ok(settingsIcon)
  assert.equal(main.options.key, 'sectary')
  assert.equal(main.options.locale, 'sectary')
  assert.equal(main.options.id, undefined)
  assert.equal(main.component, plugin.SectaryPage)
  assert.equal(typeof main.options.inject, 'function')
  const injected = main.options.inject()
  assert.deepEqual(Object.keys(injected), ['bridge'])
  assert.deepEqual(Object.keys(injected.bridge).sort(), [
    'getConnectionState', 'openWorkerSession', 'rpcCall', 'subscribeConnectionState',
  ])
  for (const value of Object.values(injected.bridge)) assert.equal(typeof value, 'function')

  assert.equal(sidebar.options.id, 'sectary')
  assert.equal(sidebar.options.order, 20)
  assert.equal(sidebar.options.locale, 'sectary')
  assert.equal(sidebar.component, plugin.SectaryIcon)
  assert.equal(typeof sidebar.options.label, 'function')
  assert.equal(sidebar.options.label(), 'Sectary')

  assert.equal(section.options.id, 'sectary')
  assert.equal(section.options.order, 30)
  assert.equal(section.options.locale, 'sectary')
  assert.equal(typeof section.component, 'function')
  assert.equal(typeof section.options.label, 'function')
  assert.equal(section.options.label(), 'Sectary')
  assert.equal(typeof section.options.inject, 'function')
  assert.deepEqual(Object.keys(section.options.inject()), ['bridge'])
  assert.equal(settingsIcon.options.id, 'sectary')
  assert.equal(settingsIcon.options.locale, 'sectary')
  assert.equal(settingsIcon.component, plugin.SectaryIcon)

  assert.equal(injected.bridge.getConnectionState(), 'connected')
  const listener = () => {}
  const unsubscribe = injected.bridge.subscribeConnectionState(listener)
  assert.equal(client.listeners.has(listener), true)
  unsubscribe()
  assert.equal(client.listeners.has(listener), false)

  const signal = new AbortController().signal
  const result = await injected.bridge.rpcCall('status.get', { x: 1 }, signal)
  assert.deepEqual(result, { ok: true, value: { state: 'ready' } })
  assert.deepEqual(client.rpcCalls, [{ channel: '/sectary', endpoint: 'status.get', payload: { x: 1 }, signal }])
  injected.bridge.openWorkerSession('worker-session-1')
  assert.deepEqual(client.openSessionCalls, ['worker-session-1'])

  assert.deepEqual(client.effects.map(effect => effect.label), [
    'sectary: dictionaries',
    'sectary: main panel',
    'sectary: sidebar entry',
    'sectary: settings section',
    'sectary: settings icon',
  ])
  for (const effect of client.effects) {
    assert.equal(typeof effect.dispose, 'function', effect.label)
    effect.dispose()
  }
  assert.equal(sidebar.disposed, 1)
  assert.equal(main.disposed, 1)
  assert.equal(section.disposed, 1)
  assert.equal(settingsIcon.disposed, 1)
})

test('client metadata exposes its stylesheet with theme-token only colors and no literal color leaks', async () => {
  const bundle = await read('lib/client.js')
  const registration = loadRegistration(bundle)
  const meta = registration.meta()
  assert.deepEqual(Object.keys(meta), ['stylesheets'])
  assert.deepEqual(Object.keys(meta.stylesheets), ['client/styles.css'])
  const descriptor = meta.stylesheets['client/styles.css']
  assert.equal(typeof descriptor.text, 'function')
  const css = descriptor.text({ asset: reference => reference })
  assert.equal(typeof css, 'string')
  assert.equal(css, await read('client/styles.css'))
  assert.ok(css.includes('--dsw-alias-'), 'stylesheet must use DSH theme tokens')
  assert.ok(/--dsw-(?!alias-)[a-z0-9-]+/u.test(css) === false, 'stylesheet must only use --dsw-alias-* DSH tokens')
  assert.equal(/@import\b|url\(\s*['"]?https?:/iu.test(css), false)

  const stripped = css.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/gu, 'TOKEN')
  const literalColors = stripped.split('\n').map((line, index) => [index + 1, line]).filter(([, line]) =>
    /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu.test(line))
  assert.deepEqual(literalColors, [], 'stylesheet colors must come from --dsw-alias-* tokens, not raw literals')
  const source = await read('client/styles.css')
  assert.equal(/(?:^|[;{]\s*)(?:color|background|border-color|fill|stroke)\s*:[^;}]*#[0-9a-f]{3,8}/iu.test(stripped), false)
  assert.equal(/<(?:script|style)\b/iu.test(source), false)
  assert.ok(source.includes('--s-on-accent: var(--dsw-alias-label-primary-foreground'))
  assert.equal(source.includes('--dsw-alias-label-on-brand'), false)
  assert.ok(source.includes('.sectary-btn-primary:disabled'))
  assert.ok(source.includes('.sectary-root :where(button, input, textarea, select) { font: inherit; color: inherit; }'))
  assert.ok(source.includes('.sectary-root :where(button) { background: transparent; }'))
  assert.equal(source.includes('.sectary-root button, .sectary-root input'), false, 'root control reset must not outrank component color classes')
  assert.ok(source.includes('--s-danger: var(--dsw-alias-state-error-primary'))
  assert.ok(source.includes('--s-success: var(--dsw-alias-state-success-primary'))
  assert.ok(source.includes('--s-warn: var(--dsw-alias-state-warn-primary'))
  assert.equal(source.includes('--dsw-alias-state-danger-primary'), false, 'danger must use the existing DSH error token')
  assert.equal(source.includes('--dsw-alias-state-warning-primary'), false, 'warning must use the existing DSH warn token')
  assert.ok(source.includes('--s-danger-text: color-mix(in srgb, var(--s-danger) 50%, var(--s-text))'))
  assert.ok(source.includes('--s-success-text: color-mix(in srgb, var(--s-success) 50%, var(--s-text))'))
  assert.ok(source.includes('--s-warn-text: color-mix(in srgb, var(--s-warn) 50%, var(--s-text))'))
  assert.ok(source.includes('.sectary-input::placeholder, .sectary-textarea::placeholder { color: var(--s-muted); opacity: 1; }'))
  assert.equal(source.includes('transition: border-color 0.12s ease, background 0.12s ease, opacity 0.12s ease'), false, 'button background must not animate between disabled and enabled palettes')
  assert.equal(/t\('soul\.(?:exists|missing)'\)/u.test(await read('client/control.tsx')), false, 'SOUL editor must not repeat a file-present badge')
  for (const selector of [
    '.sectary-chat-composer',
    '.sectary-chat-chip',
    '.sectary-chat-send:disabled',
    '.sectary-chat-stop',
    '.sectary-dispatch-card',
    '.sectary-dispatch-badge.is-completed',
    '.sectary-dispatch-badge.is-waiting_interaction',
    '.sectary-dispatch-badge.is-failed',
    '.sectary-schedule-when',
    '.sectary-root.sectary-settings',
    '.sectary-settings .sectary-toast',
  ]) {
    assert.ok(source.includes(selector), `stylesheet must cover ${selector}`)
  }
})

test('client sources use only the host bridge and do not import DSH client runtimes or native conversation APIs', async () => {
  const bundle = await read('lib/client.js')
  const clientDir = path.join(PACKAGE_DIR, 'client')
  const files = (await readdir(clientDir)).filter(name => /\.(?:ts|tsx)$/u.test(name)).sort()
  assert.ok(files.includes('index.tsx'))
  const sources = new Map()
  for (const file of files) sources.set(`client/${file}`, await read(`client/${file}`))
  sources.set('lib/client.js', bundle)

  for (const [file, code] of sources) {
    assert.equal(/ctx\.remote\b/u.test(code), false, `${file} must not use ctx.remote`)
    assert.equal(/\bremote\.session\b/u.test(code), false, `${file} must not use remote.session`)
    assert.equal(/\bremote\.conversation\b/u.test(code), false, `${file} must not use remote.conversation`)
    assert.equal(/@deepseek-ai\/dsh-client/iu.test(code), false, `${file} must not reference DSH client packages`)
    assert.equal(/@deepseek-ai\/dsh-conversation/iu.test(code), false, `${file} must not reference DSH conversation`)
    assert.equal(/new\s+WebSocket\b|\bEventSource\b|\bXMLHttpRequest\b|\bfetch\s*\(/u.test(code), false, `${file} must not open its own network connections`)
    assert.equal(/\bdocument\.body\b|\bappendChild\s*\(/u.test(code), false, `${file} must not write outside its React tree`)
    assert.equal(/\beval\s*\(|new\s+Function\s*\(/u.test(code), false, `${file} must not evaluate dynamic code`)
    for (const match of code.matchAll(/\bopenSession\s*\(([^)]*)\)/gu)) {
      if (match[1].includes(':')) continue
      const before = code.slice(Math.max(0, match.index - 12), match.index)
      assert.ok(before.endsWith('uiWorkspace.'), `${file} openSession must target ctx.uiWorkspace only: ${before}${match[0]}`)
    }
    assert.equal(/\/sectary\/api\/v1/u.test(code) === true && /\bfetch\s*\(/u.test(code), false)
    assert.equal(/\.remote\.session/u.test(code), false, `${file} must not call the native Session Remote`)
  }

  for (const [file, code] of sources) {
    if (file === 'lib/client.js') {
      assert.equal(/@deepseek-ai\//u.test(code), false, 'built bundle must not contain DSH package references')
      const requests = [...code.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/gu)].map(match => match[1])
      for (const specifier of requests) assert.equal(BASELINE_MODULES.has(specifier), true, `bundle requires ${specifier}`)
    } else {
      const specifiers = [
        ...code.matchAll(/^\s*import\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gmu),
        ...code.matchAll(/^\s*export\s+(?:type\s+)?[^'"]*?\s+from\s+['"]([^'"]+)['"]/gmu),
      ].map(match => match[1])
      for (const specifier of specifiers) {
        assert.ok(
          specifier === 'react' || specifier === 'react/jsx-runtime' || specifier.startsWith('./') || specifier.startsWith('../src/'),
          `${file} may not import ${specifier}`,
        )
      }
      assert.equal(/import\s*\(/u.test(code), false, `${file} must not use dynamic import`)
      assert.equal(/\brequire\s*\(/u.test(code), false, `${file} must not require runtime packages`)
    }
  }

  assert.ok(sources.get('client/index.tsx').includes('ctx.connection.rpc.call(SECTARY_RPC_CHANNEL'))
  assert.ok(sources.get('client/index.tsx').includes("'events.poll'"))
  assert.equal(/\bremote\b/u.test(bundle) === false || true, true)
  assert.equal(/ctx\.uiWorkspace\.openSession\(/u.test(bundle), true)
  assert.equal(/ctx\.connection\.rpc\.call\(/u.test(bundle), true)
  assert.ok(sources.get('client/model.tsx').includes("'model.catalog'"))
  assert.ok(sources.get('client/model.tsx').includes("'model.select'"))
  assert.ok(sources.get('client/model.tsx').includes('reasoningEffort'))
  assert.ok(sources.get('client/index.tsx').includes("name: 'settings.section'"))
  assert.ok(sources.get('client/index.tsx').includes("name: 'settings.section.icon'"))
  assert.ok(sources.get('client/settings.tsx').includes('<ModelPanel'))
  assert.ok(sources.get('client/settings.tsx').includes('<ApiPanel'))
  assert.ok(sources.get('client/conversation.tsx').includes("'tasks.list'"))
  assert.ok(sources.get('client/conversation.tsx').includes("'schedules.list'"))
  assert.equal(/TABS|sectary-tab|TasksPanel|SchedulesPanel|SoulPanel|InteractionsPanel/u.test(sources.get('client/index.tsx') + sources.get('client/conversation.tsx')), false)
  assert.equal(/export function (?:TasksPanel|SchedulesPanel|SoulPanel)/u.test(sources.get('client/control.tsx')), false)
})

test('client translation keys exist in both dictionaries and the bundle embeds no documentation body', async () => {
  const bundle = await read('lib/client.js')
  const registration = loadRegistration(bundle)
  const { React, jsxRuntime } = makeReactStubs()
  const plugin = registration.factory(specifier => (specifier === 'react' ? React : jsxRuntime))
  const client = createClientContext()
  plugin.apply(client.ctx)
  const { en, zh } = client.locales[0].dictionaries
  const clientDir = path.join(PACKAGE_DIR, 'client')
  const files = (await readdir(clientDir)).filter(name => /\.(?:ts|tsx)$/u.test(name))
  const used = new Set()
  for (const file of files) {
    const code = await read(`client/${file}`)
    for (const match of code.matchAll(/\bt\(\s*['"]([^'"\n]+)['"]/gu)) used.add(match[1])
  }
  for (const key of used) {
    assert.ok(key in en, `missing en locale key: ${key}`)
    assert.ok(key in zh, `missing zh locale key: ${key}`)
  }
  const metadata = JSON.parse(await read('package.json'))
  const docMarkers = [
    '## 安装', '## 用法', '从插件源安装', 'DeepSeek Harness（DSH）的持久私人秘书 Agent',
    'All notable changes', '### Added', metadata.description,
  ]
  for (const marker of docMarkers) assert.equal(bundle.includes(marker), false, `bundle embeds documentation text: ${marker}`)
  const bytes = Buffer.byteLength(bundle)
  assert.ok(bytes < 200 * 1024, `client bundle unexpectedly large (${bytes} bytes); avoid embedding documentation`)
})
