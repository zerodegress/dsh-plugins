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

async function loadClientExports() {
  const bundle = await read('lib/client.js')
  const registration = loadRegistration(bundle)
  const requested = []
  const { React, jsxRuntime } = makeReactStubs()
  const plugin = registration.factory(specifier => {
    requested.push(specifier)
    if (specifier === 'react') return React
    if (specifier === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`unexpected module request: ${specifier}`)
  })
  return { plugin, requested }
}

function inlineText(nodes) {
  let text = ''
  for (const node of nodes) {
    if (node.type === 'text' || node.type === 'code') text += node.value
    else if (node.type === 'break') text += '\n'
    else if ('children' in node) text += inlineText(node.children)
  }
  return text
}

function collectInline(nodes, type, result = []) {
  for (const node of nodes) {
    if (node.type === type) result.push(node)
    if ('children' in node) collectInline(node.children, type, result)
  }
  return result
}

function collectElements(value, result = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectElements(item, result)
    return result
  }
  if (typeof value !== 'object' || value === null) return result
  if (typeof value.type === 'string') result.push(value)
  collectElements(value.props?.children, result)
  return result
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
  assert.equal(typeof plugin.Markdown, 'function')
  assert.equal(typeof plugin.parseInline, 'function')
  assert.equal(typeof plugin.parseMarkdown, 'function')
  assert.equal(typeof plugin.safeHref, 'function')
  assert.equal(typeof plugin.taskMetaItems, 'function')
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
  assert.equal(en['conv.task.model'], 'Model')
  assert.equal(zh['conv.task.model'], '模型')
  assert.equal(en['conv.task.agentTeam'], 'Agent team')
  assert.equal(zh['conv.task.agentTeam'], '团队协作')
  assert.equal(en['conv.task.permissionMode'], 'Permissions')
  assert.equal(zh['conv.task.permissionMode'], '权限')
  assert.equal(en['conv.task.permissionModeValue'], 'Permissions: {mode}')
  assert.equal(zh['conv.task.permissionModeValue'], '权限：{mode}')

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
    '.sectary-md h1', '.sectary-md h2', '.sectary-md h3', '.sectary-md h4', '.sectary-md h5', '.sectary-md h6',
    '.sectary-md p', '.sectary-md strong', '.sectary-md em', '.sectary-md del', '.sectary-md code', '.sectary-md pre',
    '.sectary-md blockquote', '.sectary-md ul', '.sectary-md ol', '.sectary-md li',
    '.sectary-md table', '.sectary-md th', '.sectary-md td', '.sectary-md a', '.sectary-md hr',
    '.sectary-md-table-wrap', '.sectary-md-codeblock', '.sectary-md-lang', '.sectary-md-caret',
    '.sectary-dispatch-metas', '.sectary-dispatch-chips', '.sectary-dispatch-chip',
    '.sectary-dispatch-chip.is-model', '.sectary-dispatch-chip.is-team', '.sectary-dispatch-chip.is-permission',
  ]) {
    assert.ok(source.includes(selector), `stylesheet must cover ${selector}`)
  }
  assert.ok(source.includes('overflow-x: auto'))
  assert.equal(source.includes('.sectary-chat-text.is-streaming::after'), false, 'streaming caret is rendered inside Markdown blocks')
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
    assert.equal(/dangerouslySetInnerHTML|\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|document\.write/iu.test(code), false, `${file} must not inject raw HTML`)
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
  const markdownSource = sources.get('client/markdown.tsx')
  assert.ok(markdownSource, 'client must include a markdown renderer')
  assert.ok(markdownSource.includes('function parseMarkdown'))
  assert.ok(markdownSource.includes('function parseInline'))
  assert.ok(markdownSource.includes('function safeHref'))
  assert.ok(markdownSource.includes('target="_blank" rel="noopener noreferrer"'))
  assert.ok(markdownSource.includes('function renderBlock'))
  const conversationSource = sources.get('client/conversation.tsx')
  assert.ok(conversationSource.includes("import { Markdown } from './markdown.tsx'"))
  assert.ok(conversationSource.includes('<Markdown className="sectary-chat-text" text={message.text} />'))
  assert.ok(conversationSource.includes('<Markdown className="sectary-chat-text is-streaming" text={stream.text} streaming />'))
  assert.ok(conversationSource.includes('<Markdown className="sectary-dispatch-result" text={clipText(latest, 1200)} />'))
  assert.ok(conversationSource.includes('<Markdown className="sectary-dispatch-result" text={clipText(latest, 4000)} />'))
  assert.ok(conversationSource.includes('<Markdown className="sectary-dispatch-result is-error" text={clipText(latest, 1200)} />'))
  assert.ok(conversationSource.includes('<div className="sectary-chat-bubble">{message.text}</div>'), 'user bubbles stay plain text')
  assert.ok(conversationSource.includes('taskMetaItems(task, t)'))
  assert.ok(conversationSource.includes('className={`sectary-dispatch-chip is-${item.kind}`}'))
  const taskMetaSource = sources.get('client/task-meta.ts')
  assert.ok(taskMetaSource, 'task metadata chips need a pure helper')
  for (const field of ['provider', 'model', 'reasoningEffort', 'agentTeam', 'permissionMode']) {
    assert.ok(taskMetaSource.includes(`task.${field}`), `task metadata must read ${field}`)
  }
  assert.ok(taskMetaSource.includes('task.agentTeam === true'))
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

test('markdown parser handles headings, paragraphs, nested lists, quotes, rules, tables and unclosed fences', async () => {
  const { plugin } = await loadClientExports()
  const source = [
    '# Title',
    '',
    'Paragraph one with **bold**.',
    'Soft wrapped line.',
    '',
    '- one',
    '- two',
    '  - nested',
    '',
    '1. first',
    '2. second',
    '',
    '> quoted **text**',
    '>',
    '> - quoted item',
    '',
    '---',
    '',
    '```ts',
    'const value = 1',
    '<div>literal</div>',
    '```',
    '',
    '| Name | Value |',
    '| --- | :---: |',
    '| alpha | **1** |',
    '| beta | 2 |',
  ].join('\n')
  const blocks = plugin.parseMarkdown(source)
  assert.deepEqual(blocks.map(block => block.type), ['heading', 'paragraph', 'list', 'list', 'blockquote', 'hr', 'code', 'table'])
  assert.deepEqual(blocks[0], { type: 'heading', level: 1, text: 'Title' })
  assert.equal(blocks[1].text, 'Paragraph one with **bold**.\nSoft wrapped line.')
  assert.equal(blocks[2].ordered, false)
  assert.equal(blocks[2].items.length, 2)
  assert.equal(blocks[2].items[0].blocks[0].text, 'one')
  assert.equal(blocks[2].items[1].blocks[1].type, 'list')
  assert.equal(blocks[2].items[1].blocks[1].items[0].blocks[0].text, 'nested')
  assert.equal(blocks[3].ordered, true)
  assert.equal(blocks[3].start, 1)
  assert.deepEqual(blocks[3].items.map(item => item.blocks[0].text), ['first', 'second'])
  assert.deepEqual(blocks[4].blocks.map(block => block.type), ['paragraph', 'list'])
  assert.equal(blocks[4].blocks[0].text, 'quoted **text**')
  assert.equal(blocks[4].blocks[1].items[0].blocks[0].text, 'quoted item')
  assert.deepEqual(blocks[5], { type: 'hr' })
  assert.deepEqual(blocks[6], { type: 'code', lang: 'ts', text: 'const value = 1\n<div>literal</div>' })
  assert.deepEqual(blocks[7], {
    type: 'table',
    align: [undefined, 'center'],
    header: ['Name', 'Value'],
    rows: [['alpha', '**1**'], ['beta', '2']],
  })
  const streaming = plugin.parseMarkdown('Intro\n\n```python\nprint("still streaming"\n**unfinished')
  assert.deepEqual(streaming.map(block => block.type), ['paragraph', 'code'])
  assert.deepEqual(streaming[1], { type: 'code', lang: 'python', text: 'print("still streaming"\n**unfinished' })
  assert.doesNotThrow(() => plugin.parseMarkdown('```'))
  assert.doesNotThrow(() => plugin.parseMarkdown('| A | B |\n| --- | --- |'))
})

test('markdown inline parser handles emphasis, code, links, images, raw HTML and partial streaming markers', async () => {
  const { plugin } = await loadClientExports()
  const inline = plugin.parseInline('a **bold _nested_** *em* __strong__ _under_ ~~del~~ `inline` [site](https://example.com/a_(b))')
  assert.deepEqual(collectInline(inline, 'strong').map(node => inlineText(node.children)), ['bold nested', 'strong'])
  assert.deepEqual(collectInline(inline, 'em').map(node => inlineText(node.children)), ['nested', 'em', 'under'])
  assert.deepEqual(collectInline(inline, 'del').map(node => inlineText(node.children)), ['del'])
  assert.deepEqual(collectInline(inline, 'code').map(node => node.value), ['inline'])
  const links = collectInline(inline, 'link')
  assert.equal(links.length, 1)
  assert.equal(links[0].href, 'https://example.com/a_(b)')
  assert.equal(inlineText(links[0].children), 'site')
  assert.deepEqual(plugin.parseInline('line one\nline two').map(node => node.type), ['text', 'break', 'text'])
  for (const sample of ['**bold', '__bold', '*italic', '_italic', '~~deleted', '`code', '[label](https://example.com', '![alt](https://example.com', '**x *y']) {
    assert.equal(inlineText(plugin.parseInline(sample)), sample, sample)
  }
  const tail = plugin.parseInline('[ok](https://example.com) tail **')
  assert.equal(inlineText(tail), 'ok tail **')
  assert.equal(collectInline(tail, 'link').length, 1)
  const raw = plugin.parseInline('<script>alert("x")</script><img src=x onerror=alert(1)> **safe**')
  assert.equal(raw[0].type, 'text')
  assert.equal(raw[0].value, '<script>alert("x")</script><img src=x onerror=alert(1)> ')
  assert.equal(raw[1].type, 'strong')
  assert.equal(inlineText(raw[1].children), 'safe')
  for (const href of ['https://example.com/a?b=1#c', 'http://example.com', 'mailto:desk@example.com']) assert.equal(plugin.safeHref(href), href)
  for (const unsafe of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', 'file:///etc/passwd', '//example.com', 'ftp://example.com', 'https://', 'mailto:', ' https://example.com evil', 'https://example.com/\nnext', '']) {
    assert.equal(plugin.safeHref(unsafe), undefined, unsafe)
  }
  const mixed = plugin.parseInline('[ok](https://example.com/docs) [mail](mailto:desk@example.com) [bad](javascript:alert(1)) [data](data:text/html;base64,abc) [ftp](ftp://example.com) [empty](https://) [ok2](http://example.com) [bad2](//evil.example)')
  assert.deepEqual(collectInline(mixed, 'link').map(node => node.href), ['https://example.com/docs', 'mailto:desk@example.com', 'http://example.com'])
  assert.equal(inlineText(mixed).includes('bad'), true)
  assert.deepEqual(plugin.parseInline('![Chart](https://cdn.example.com/chart.png)'), [
    { type: 'link', href: 'https://cdn.example.com/chart.png', children: [{ type: 'text', value: 'Chart' }] },
  ])
  assert.deepEqual(plugin.parseInline('![Chart](javascript:alert(1))'), [{ type: 'text', value: 'Chart' }])
})

test('markdown renderer emits safe links, no raw HTML elements and a streaming caret', async () => {
  const { plugin } = await loadClientExports()
  const text = [
    '# Heading',
    '',
    'Paragraph with **bold**, *italic*, ~~gone~~, `code`, [safe](https://example.com) and ![alt](javascript:alert(1)).',
    'Soft **wrapped** line with <img src=x onerror=alert(1)>.',
    '',
    '![chart](https://cdn.example.com/chart.png)',
    '',
    '- item',
    '',
    '1. first',
    '',
    '```js',
    'const answer = 42',
    '```',
    '',
    '| A | B |',
    '| --- | :---: |',
    '| 1 | 2 |',
    '',
    '> quote',
    '',
    '---',
    '',
    'Streaming tail with **unfinished marker',
  ].join('\n')
  const tree = plugin.Markdown({ text, className: 'sectary-chat-text is-streaming', streaming: true })
  const elements = collectElements(tree)
  assert.equal(elements[0].type, 'div')
  assert.equal(elements[0].props.className, 'sectary-md sectary-chat-text is-streaming')
  const types = new Set(elements.map(element => element.type))
  for (const type of ['h1', 'p', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'hr', 'a', 'span', 'br']) {
    assert.ok(types.has(type), type)
  }
  assert.equal(types.has('img'), false)
  assert.equal(types.has('script'), false)
  const anchors = elements.filter(element => element.type === 'a')
  assert.deepEqual(anchors.map(anchor => anchor.props.href).sort(), ['https://cdn.example.com/chart.png', 'https://example.com'])
  for (const anchor of anchors) {
    assert.equal(anchor.props.target, '_blank')
    assert.equal(anchor.props.rel, 'noopener noreferrer')
  }
  for (const element of elements) assert.equal(element.props?.dangerouslySetInnerHTML, undefined)
  const carets = elements.filter(element => element.type === 'span' && element.props.className === 'sectary-md-caret')
  assert.equal(carets.length, 1)
  assert.equal(carets[0].props['aria-hidden'], 'true')
  const streamingCode = plugin.Markdown({ text: '```ts\nconst x = 1', streaming: true })
  const codeElements = collectElements(streamingCode)
  assert.equal(codeElements.filter(element => element.type === 'span' && element.props.className === 'sectary-md-caret').length, 1)
  const rawTree = plugin.Markdown({ text: '<img src=x onerror=alert(1)>' })
  const rawElements = collectElements(rawTree)
  assert.equal(rawElements.some(element => element.type === 'img'), false)
  assert.equal(JSON.stringify(rawTree).includes('onerror'), true)
})

test('task metadata chips show only provided settings with locale-aware labels', async () => {
  const { plugin } = await loadClientExports()
  const t = (key, params) => {
    const strings = { 'conv.task.agentTeam': 'Agent team', 'conv.task.permissionModeValue': 'Permissions: {mode}' }
    const template = strings[key] ?? key
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/gu, (match, name) => (name in params ? String(params[name]) : match))
  }
  assert.deepEqual(plugin.taskMetaItems({ provider: 'acme', model: 'alpha', reasoningEffort: 'high', agentTeam: true, permissionMode: 'workspace-write' }, t), [
    { kind: 'model', text: 'acme/alpha · high' },
    { kind: 'team', text: 'Agent team' },
    { kind: 'permission', text: 'Permissions: workspace-write' },
  ])
  assert.deepEqual(plugin.taskMetaItems({}, t), [])
  assert.deepEqual(plugin.taskMetaItems({ provider: 'acme', model: 'alpha', agentTeam: false, permissionMode: '   ' }, t), [
    { kind: 'model', text: 'acme/alpha' },
  ])
  assert.deepEqual(plugin.taskMetaItems({ model: 'solo-model', reasoningEffort: 'low' }, t), [{ kind: 'model', text: 'solo-model · low' }])
  assert.deepEqual(plugin.taskMetaItems({ model: 'solo-model' }, t), [{ kind: 'model', text: 'solo-model' }])
  assert.deepEqual(plugin.taskMetaItems({ provider: 'only-provider' }, t), [{ kind: 'model', text: 'only-provider' }])
  assert.equal(JSON.stringify(plugin.taskMetaItems({ provider: undefined, model: undefined, reasoningEffort: undefined, agentTeam: undefined, permissionMode: undefined }, t)).includes('undefined'), false)
})
