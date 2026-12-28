import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as Protocol from '@deepseek-ai/dsh-cua/protocol'
import { DesktopCatalog } from '../lib/desktop.js'
import { BridgeError, LinuxBridgeSession } from '../lib/native-bridge.js'

const NO_HOST_PROCESSES = { executable: () => undefined, name: () => undefined }

function isolatedCatalog(env = { HOME: '/nonexistent-home', XDG_DATA_DIRS: '/nonexistent' }) {
  return new DesktopCatalog(env)
}

function fakeCul(overrides = {}) {
  const calls = []
  const snapshots = new Map()
  let nextSnapshot = 0
  const window = overrides.window ?? {
    window_id: 77, app_id: 'fake-app', wm_class: 'FakeApp', pid: 4242, title: 'Fake Window',
    bounds: { x: 10, y: 20, width: 800, height: 600 }, focused: true, hidden: false,
  }
  const nodes = [
    { index: 0, depth: 0, role: 'application', name: 'Fake App', actions: [], states: [], object_ref: ':1.2/root', bounds: { x: 10, y: 20, width: 800, height: 600 }, supports_editable_text: false },
    { index: 1, depth: 1, role: 'push button', name: 'Button 1', actions: ['click'], states: ['enabled'], object_ref: ':1.2/button1', bounds: { x: 20, y: 30, width: 50, height: 20 }, supports_editable_text: true },
  ]
  const result = (value, structured = true) => ({
    content: [{ type: 'text', text: JSON.stringify(value) }],
    ...(structured ? { structuredContent: value } : {}),
  })
  const cul = {
    calls,
    async callTool(name, args = {}) {
      calls.push({ name, args })
      switch (name) {
        case 'doctor':
          return result({
            readiness: { can_build_accessibility_tree: true, can_capture_screenshots: true, screenshot_capture_status: 'available' },
            platform: { grim: { ok: true } },
            portals: {},
          })
        case 'list_apps':
          return result({ accessibility_error: null, accessible_apps: [{ name: 'Fake App', pid: 4242, object_ref: ':1.2/root', role: 'application' }] })
        case 'list_windows':
          return result({ windows: [window] })
        case 'get_app_state':
          snapshots.set(`snap-${++nextSnapshot}`, nodes)
          return result({
            snapshot_id: `snap-${nextSnapshot}`,
            accessibility_tree: [],
            accessibility_tree_raw_count: nodes.length,
            accessibility_tree_partial: true,
            accessibility_tree_truncated: false,
            accessibility_error: null,
            message: 'captured',
          })
        case 'get_tree_page': {
          const all = snapshots.get(args.snapshot_id)
          if (!all) return result({ message: 'unknown snapshot', nodes: [], next_offset: null, node_count: 0 })
          const first = Number(args.offset) || 0
          const page = all.slice(first, first + 1)
          return result({ nodes: page, next_offset: first + page.length < all.length ? first + page.length : null, node_count: all.length, snapshot_id: args.snapshot_id, offset: first })
        }
        case 'screenshot':
          return {
            content: [
              { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
              { type: 'text', text: JSON.stringify({ coordinate_width: 1600, coordinate_height: 1200, width: 1, height: 1, scale: 0.00125 }) },
            ],
          }
        default:
          return result({ ok: true, message: `${name} done` })
      }
    },
  }
  return { cul, calls }
}

async function withApp(session) {
  const app = await session.getApp({ selector: 'Fake App' })
  return app.appHandle
}

test('capabilities and app discovery map to CUA records', async () => {
  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const capabilities = await session.getCapabilities()
  assert.equal(capabilities.platform, 'linux')
  assert.equal(capabilities.permissions.accessibility, true)
  assert.equal(capabilities.permissions.screenRecording, true)
  assert.ok(capabilities.methods.includes('getState'))
  assert.ok(!capabilities.methods.includes('paste'))

  const apps = await session.listApps()
  assert.equal(apps.length, 1)
  assert.equal(apps[0].name, 'Fake App')
  assert.match(apps[0].identity, /^app:fake-app$/)
  assert.equal(apps[0].pid, 4242)

  const found = await session.findApps({ query: 'fake', maxAppMatches: 20 })
  assert.equal(found.length, 1)
  assert.equal(found[0].displayName, 'Fake App')
  assert.equal(found[0].isRunning, true)
})

test('getApp authorizes with a stable digest and opens a handle', async () => {
  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const app = await session.getApp({ selector: 'Fake App' })
  assert.equal(app.running, true)
  assert.equal(app.name, 'Fake App')
  assert.match(app.authorization.id, /^[a-f0-9]{64}$/)
  const second = await session.getApp({ selector: 'Fake App' })
  assert.equal(second.authorization.id, app.authorization.id)
})

test('window list and state render a usable accessibility tree', async () => {
  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const appHandle = await withApp(session)
  const windows = await session.listWindows({ appHandle })
  assert.equal(windows.length, 1)
  assert.equal(windows[0].windowId, '77')
  assert.deepEqual(windows[0].bounds, { x: 10, y: 20, width: 800, height: 600 })
  assert.equal(windows[0].isOnScreen, true)

  const state = await session.getState({ appHandle, windowId: '77', maxElements: 100, maxDepth: 10 })
  assert.equal(state.appHandle, appHandle)
  assert.equal(state.windowId, '77')
  assert.match(state.tree, /\[e0\] application "Fake App"/)
  assert.match(state.tree, /\[e1\] push button "Button 1" states=\[enabled\] actions=\[click\] editable/)
  assert.equal(state.truncated, false)
  assert.equal(state.windows[0].windowId, '77')
})

test('element operations use the AT-SPI object reference and validate snapshots', async () => {
  const { cul, calls } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const appHandle = await withApp(session)
  const state = await session.getState({ appHandle, windowId: '77' })
  const clicked = await session.click({ appHandle, windowId: '77', snapshotId: state.snapshotId, elementId: 'e1' })
  assert.equal(clicked.dispatched, true)
  const clickCall = calls.find(call => call.name === 'click')
  assert.equal(clickCall.args.element_identifier, undefined)
  assert.equal(clickCall.args.snapshot_id, state.snapshotId)
  assert.equal(clickCall.args.element_index, 1)
  assert.equal(clickCall.args.window_id, 77)
  assert.equal(clickCall.args.button, 'left')

  assert.deepEqual(await session.listActions({ appHandle, snapshotId: state.snapshotId, elementId: 'e1' }), ['click'])
  const performed = await session.performAction({ appHandle, windowId: '77', snapshotId: state.snapshotId, elementId: 'e1', action: 'click' })
  assert.equal(performed.dispatched, true)
  const actionCall = calls.find(call => call.name === 'perform_action')
  assert.equal(actionCall.args.action, 'click')
  assert.equal(actionCall.args.element_identifier, ':1.2/button1')

  await assert.rejects(() => session.click({ appHandle, windowId: '77', snapshotId: 'bad', elementId: 'e1' }), error => error.code === 'STALE_SNAPSHOT')
  await assert.rejects(() => session.performAction({ appHandle, snapshotId: state.snapshotId, elementId: 'e1', action: 'click', argument: 3 }), error => error.code === 'ACTION_ARGUMENT_UNSUPPORTED')
  const invoked = await session.invoke({ appHandle, snapshotId: state.snapshotId, elementId: 'e0' })
  assert.equal(invoked.dispatched, false)

  const set = await session.setValue({ appHandle, windowId: '77', snapshotId: state.snapshotId, elementId: 'e1', value: 42 })
  assert.equal(set.dispatched, true)
  const setCall = calls.find(call => call.name === 'set_value')
  assert.equal(setCall.args.value, '42')
})

test('coordinate input stays aligned with screenshots and window reports', async () => {
  const { cul, calls } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const appHandle = await withApp(session)
  await session.getState({ appHandle, windowId: '77' })
  await session.click({ appHandle, windowId: '77', x: 400, y: 300 })
  const first = calls.filter(call => call.name === 'click').at(-1)
  assert.equal(first.args.relative, true)
  assert.equal(first.args.x, 400)
  assert.equal(first.args.y, 300)

  const screenshot = await session.screenshot({ appHandle, windowId: '77' })
  assert.equal(screenshot.mimeType, 'image/png')
  assert.equal(screenshot.pixelWidth, 1)
  assert.equal(screenshot.pixelHeight, 1)
  assert.equal(screenshot.bounds.width, 1600)
  assert.equal(screenshot.bounds.height, 1200)
  assert.equal(screenshot.coordinateSpace, 'window-pixels')

  await session.getState({ appHandle, windowId: '77' })
  await session.click({ appHandle, windowId: '77', x: 400, y: 300 })
  const second = calls.filter(call => call.name === 'click').at(-1)
  assert.equal(second.args.x, 800)
  assert.equal(second.args.y, 600)
  assert.equal(second.args.window_id, 77)
})

test('keyboard, scroll, and drag map to computer-use-linux arguments', async () => {
  const { cul, calls } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const appHandle = await withApp(session)
  await session.getState({ appHandle, windowId: '77' })

  await session.typeText({ appHandle, windowId: '77', text: 'hello world' })
  assert.equal(calls.find(call => call.name === 'type_text').args.text, 'hello world')
  assert.equal(calls.find(call => call.name === 'type_text').args.delivery, 'focus')

  await session.pressKey({ appHandle, windowId: '77', key: 'l', modifiers: ['ctrl', 'shift'] })
  assert.equal(calls.find(call => call.name === 'press_key').args.key, 'ctrl+shift+l')
  await assert.rejects(() => session.pressKey({ appHandle, key: 'a', modifiers: ['fn'] }), error => error.code === 'NOT_SUPPORTED')

  await session.scroll({ appHandle, windowId: '77', x: 100, y: 100, deltaLinesX: 0, deltaLinesY: 7 })
  const scrollCall = calls.find(call => call.name === 'scroll')
  assert.equal(scrollCall.args.direction, 'up')
  assert.equal(scrollCall.args.pages, 2)
  assert.equal(scrollCall.args.relative, true)

  await session.drag({ appHandle, windowId: '77', fromX: 100, fromY: 100, toX: 200, toY: 150, mouseButton: 'left' })
  const dragCall = calls.find(call => call.name === 'drag')
  assert.equal(dragCall.args.start_x, 110)
  assert.equal(dragCall.args.start_y, 120)
  assert.equal(dragCall.args.end_x, 210)
  assert.equal(dragCall.args.end_y, 170)
  await assert.rejects(() => session.drag({ appHandle, windowId: '77', fromX: 1, fromY: 1, toX: 2, toY: 2, mouseButton: 'right' }), error => error.code === 'NOT_SUPPORTED')

  await session.click({ appHandle, windowId: '77', x: 1, y: 1, modifiers: ['ctrl'] })
    .then(() => assert.fail('expected modifier click to reject'), error => assert.equal(error.code, 'NOT_SUPPORTED'))
})

test('drag reports unavailable window positions and unsupported methods reject', async () => {
  const window = {
    window_id: 77, app_id: 'fake-app', wm_class: 'FakeApp', pid: 4242, title: 'Fake Window',
    bounds: { x: null, y: null, width: 800, height: 600 }, focused: true, hidden: false,
  }
  const { cul } = fakeCul({ window })
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const appHandle = await withApp(session)
  await assert.rejects(() => session.drag({ appHandle, windowId: '77', fromX: 0, fromY: 0, toX: 1, toY: 1 }), error => error.code === 'WINDOW_POSITION_UNAVAILABLE')
  await assert.rejects(() => session.handle('paste', { appHandle, text: 'x' }), error => error instanceof BridgeError && error.code === 'NOT_SUPPORTED')
})

test('desktop entries feed findApps and launching a configured executable works', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cul-desktop-'))
  const applications = join(root, 'applications')
  const bin = join(root, 'fake-launcher')
  writeFileSync(join(root, 'placeholder'), '')
  chmodSync(root, 0o755)
  mkdirSync(applications)
  const marker = join(root, 'launched')
  writeFileSync(bin, `#!/bin/sh\ntouch "${marker}"\n`)
  chmodSync(bin, 0o755)
  writeFileSync(join(applications, 'fake.desktop'), [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Fake Desktop',
    `Exec=${bin} %U`,
  ].join('\n'))
  const catalog = new DesktopCatalog({ HOME: root, XDG_DATA_HOME: root, XDG_DATA_DIRS: '/nonexistent' })
  const entries = catalog.list()
  assert.equal(entries.length, 1)
  assert.equal(entries[0].name, 'Fake Desktop')
  assert.deepEqual(entries[0].argv, [bin])

  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, catalog, 'computer-use-linux', NO_HOST_PROCESSES)
  const found = await session.findApps({ query: 'Fake Desktop', maxAppMatches: 20 })
  assert.equal(found.length, 1)
  assert.equal(found[0].isRunning, false)

  const app = await session.getApp({ selector: 'Fake Desktop' })
  assert.equal(app.running, false)
  const launched = await session.launchApp({ appHandle: app.appHandle })
  assert.equal(launched.running, true)
  assert.equal(launched.appHandle, app.appHandle)
  for (let attempt = 0; attempt < 20 && !existsSync(marker); attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.equal(existsSync(marker), true)
})

test('findApps rejects whitespace-only queries and oversized matches', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cul-find-'))
  const applications = join(root, 'applications')
  mkdirSync(applications)
  for (const name of ['Alpha App', 'Another App']) {
    writeFileSync(join(applications, `${name.replaceAll(' ', '-').toLowerCase()}.desktop`), [
      '[Desktop Entry]',
      'Type=Application',
      `Name=${name}`,
      'Exec=/bin/true',
    ].join('\n'))
  }
  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog({ HOME: root, XDG_DATA_HOME: root, XDG_DATA_DIRS: '/nonexistent' }), 'computer-use-linux', NO_HOST_PROCESSES)
  await assert.rejects(() => session.findApps({ query: '   ', maxAppMatches: 20 }), error => error.code === 'INVALID_ARGUMENT')
  await assert.rejects(() => session.findApps({ query: 'a', maxAppMatches: 1 }), error => error.code === 'APP_MATCH_LIMIT')
})

test('native replies satisfy the shared CUA protocol schemas', async () => {
  const { cul } = fakeCul()
  const session = new LinuxBridgeSession(cul, isolatedCatalog(), 'computer-use-linux', NO_HOST_PROCESSES)
  const capabilities = await session.getCapabilities()
  Protocol.CapabilitiesResult.parse(capabilities)
  const apps = await session.listApps()
  Protocol.NativeAppsResult.parse(apps)
  const found = await session.findApps({ query: null, maxAppMatches: 20 })
  Protocol.AppsResult.parse(found)
  const app = await session.getApp({ selector: 'Fake App' })
  Protocol.AppResult.parse(app)
  assert.match(app.authorization.id, /^[a-f0-9]{64}$/)
  assert.equal(typeof app.authorization.name, 'string')
  const windows = await session.listWindows({ appHandle: app.appHandle })
  Protocol.WindowsResult.parse(windows)
  const state = await session.getState({ appHandle: app.appHandle, windowId: '77' })
  Protocol.StateResult.parse(state)
  Protocol.ActionNamesResult.parse(await session.listActions({ appHandle: app.appHandle, snapshotId: state.snapshotId, elementId: 'e1' }))
  Protocol.ActionSchemaResult.parse(await session.getActionSchema({ action: 'click' }))
  Protocol.ActionResult.parse(await session.click({ appHandle: app.appHandle, windowId: '77', snapshotId: state.snapshotId, elementId: 'e1' }))
  Protocol.ActionResult.parse(await session.typeText({ appHandle: app.appHandle, windowId: '77', text: 'hello' }))
  Protocol.ActionResult.parse(await session.pressKey({ appHandle: app.appHandle, windowId: '77', key: 'a', modifiers: ['ctrl'] }))
  Protocol.ActionResult.parse(await session.scroll({ appHandle: app.appHandle, windowId: '77', x: 10, y: 10, deltaLinesX: 0, deltaLinesY: 2 }))
  Protocol.ActionResult.parse(await session.drag({ appHandle: app.appHandle, windowId: '77', fromX: 10, fromY: 10, toX: 20, toY: 20 }))
  Protocol.ShowResult.parse(await session.show({ appHandle: app.appHandle }))
  Protocol.NativeScreenshotResult.parse(await session.screenshot({ appHandle: app.appHandle, windowId: '77' }))
})
