import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { PassThrough } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { Buffer } from 'node:buffer'
import { CulClient, CulError, resultImage, resultJson } from './cul-client.js'
import { DesktopCatalog, executableExists, launchDesktopEntry, spawnDetached } from './desktop.js'
import { renderAccessibilityTree } from './tree.js'

export const LINUX_METHODS = [
  'activate', 'click', 'drag', 'findApps', 'getActionSchema', 'getApp', 'getCapabilities', 'getState', 'invoke',
  'launchApp', 'listActions', 'listApps', 'listWindows', 'performAction', 'pressKey', 'screenshot', 'scroll',
  'setValue', 'show', 'typeText',
]

export class BridgeError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'BridgeError'
    this.code = code
  }
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(number)))
}

function positive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function processExecutable(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return undefined
  try {
    let path = readlinkSync(`/proc/${pid}/exe`)
    if (path.endsWith(' (deleted)')) path = path.slice(0, -' (deleted)'.length)
    return path
  } catch {
    return undefined
  }
}

function processName(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return undefined
  try {
    return readFileSync(`/proc/${pid}/comm`, 'utf8').trim() || undefined
  } catch {
    return undefined
  }
}

const hostProcesses = {
  executable: processExecutable,
  name: processName,
}

function appIdentityName(record) {
  return record.name || (record.pid ? `process ${record.pid}` : 'Application')
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function pngDimensions(buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (buffer.length < 24 || !signature.every((byte, index) => buffer[index] === byte)) return undefined
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') return undefined
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  if (width < 1 || height < 1) return undefined
  return { width, height }
}

const MODIFIER_ALIASES = new Map([
  ['ctrl', 'ctrl'], ['control', 'ctrl'], ['alt', 'alt'], ['option', 'alt'], ['shift', 'shift'],
  ['meta', 'meta'], ['super', 'super'], ['command', 'command'], ['cmd', 'command'], ['win', 'super'],
  ['windows', 'super'],
])

function modifierList(modifiers) {
  const result = []
  for (const modifier of modifiers ?? []) {
    const mapped = MODIFIER_ALIASES.get(String(modifier).toLowerCase())
    if (!mapped) throw new BridgeError('NOT_SUPPORTED', `computer-use-linux does not support the modifier "${modifier}"`)
    result.push(mapped)
  }
  return result
}

function actionOutcome(value) {
  if (typeof value?.dispatched === 'boolean') return { dispatched: value.dispatched }
  if (typeof value?.performed === 'boolean') return { dispatched: value.performed }
  if (typeof value?.ok === 'boolean') return { dispatched: value.ok }
  return { dispatched: true }
}

export class LinuxBridgeSession {
  constructor(cul, catalog = new DesktopCatalog(), binary = 'computer-use-linux', processes = hostProcesses) {
    this.cul = cul
    this.catalog = catalog
    this.binary = binary
    this.processes = processes
    this.apps = new Map()
    this.handleCounter = 0
    this.snapshotCounter = 0
    this.snapshots = new Map()
    this.snapshotOrder = []
    this.frames = new Map()
    this.windows = new Map()
    this.rawWindowIds = new Map()
  }

  async call(name, args = {}) {
    try {
      return await this.cul.callTool(name, args)
    } catch (error) {
      if (error instanceof BridgeError) throw error
      const message = error?.message ?? String(error)
      if (error instanceof CulError) {
        if (/snapshot/i.test(message)) throw new BridgeError('STALE_SNAPSHOT', message)
        throw new BridgeError('CUL_ERROR', message)
      }
      throw new BridgeError('CUL_ERROR', message)
    }
  }

  async json(name, args = {}) {
    return resultJson(await this.call(name, args))
  }

  async readWindows() {
    const result = await this.json('list_windows', {})
    const windows = Array.isArray(result.windows) ? result.windows : []
    for (const window of windows) {
      if (window?.window_id === undefined || window?.window_id === null) continue
      const key = String(window.window_id)
      this.windows.set(key, window)
      this.rawWindowIds.set(key, window.window_id)
    }
    return { windows, error: result.error ?? undefined }
  }

  async readDesktop() {
    const apps = await this.json('list_apps', {})
    const { windows } = await this.readWindows()
    return {
      accessible: Array.isArray(apps.accessible_apps) ? apps.accessible_apps : [],
      windows,
      accessibilityError: apps.accessibility_error ?? undefined,
    }
  }

  describeRunningApps({ windows, accessible }) {
    const windowsByPid = new Map()
    const accessibleByPid = new Map()
    for (const window of windows) {
      const pid = Number(window?.pid)
      if (!Number.isInteger(pid) || pid <= 0) continue
      if (!windowsByPid.has(pid)) windowsByPid.set(pid, [])
      windowsByPid.get(pid).push(window)
    }
    for (const app of accessible) {
      const pid = Number(app?.pid)
      if (!Number.isInteger(pid) || pid <= 0 || accessibleByPid.has(pid)) continue
      accessibleByPid.set(pid, app)
    }
    const pids = new Set([...windowsByPid.keys(), ...accessibleByPid.keys()])
    const records = []
    for (const pid of pids) {
      const owned = windowsByPid.get(pid) ?? []
      owned.sort((left, right) => Number(Boolean(right.focused)) - Number(Boolean(left.focused)))
      const accessibleApp = accessibleByPid.get(pid)
      const exe = this.processes.executable(pid)
      const sample = owned[0]
      const appId = sample?.app_id || sample?.wm_class || (accessibleApp?.name && accessibleApp.name !== 'Unnamed' ? accessibleApp.name : undefined)
      const wmClass = sample?.wm_class || undefined
      const accessibleName = accessibleApp?.name && accessibleApp.name !== 'Unnamed' ? accessibleApp.name : undefined
      const desktop = this.catalog.match({ appId, wmClass, exe, name: accessibleName })
      const name = accessibleName || desktop?.name || appId || (exe ? basename(exe) : undefined) || this.processes.name(pid) || `process ${pid}`
      const identity = desktop ? `desktop:${desktop.id}` : exe ? `exe:${exe}` : appId ? `app:${appId}` : `process:${pid}`
      records.push({
        pid, appId, wmClass, exe, desktop, identity, name, atspiName: accessibleName,
        bundleId: appId || wmClass, windows: owned, running: true,
      })
    }
    return records
  }

  async runningRecords() {
    const desktop = await this.readDesktop()
    return this.describeRunningApps(desktop)
  }

  pickRecord(records, selector) {
    const exact = records.filter(record => record.identity === selector)
    if (exact.length > 0) return exact.sort((left, right) => Number(Boolean(right.windows?.some(window => window.focused))) - Number(Boolean(left.windows?.some(window => window.focused))))[0]
    if (/^\d+$/.test(selector)) {
      const byPid = records.find(record => String(record.pid) === selector)
      if (byPid) return byPid
    }
    if (selector.startsWith('/')) {
      const byPath = records.find(record => record.exe === selector)
      if (byPath) return byPath
    }
    const lower = selector.toLowerCase()
    const byAppId = records.find(record => record.desktop && (`desktop:${record.desktop.id}`.toLowerCase() === lower || record.desktop.id.toLowerCase() === lower))
    if (byAppId) return byAppId
    const byId = records.find(record => record.appId && record.appId.toLowerCase() === lower)
      ?? records.find(record => record.bundleId && record.bundleId.toLowerCase() === lower)
      ?? records.find(record => record.name.toLowerCase() === lower)
    return byId
  }

  makeRecord(data) {
    const handle = `app-${++this.handleCounter}`
    const record = { ...data, handle }
    this.apps.set(handle, record)
    return record
  }

  requireApp(handle) {
    const record = this.apps.get(handle)
    if (!record) throw new BridgeError('APP_HANDLE_INVALID', 'Select the application with getApp before using this handle')
    return record
  }

  windowsForRecord(record, windows) {
    let matched = []
    if (record.pid) matched = windows.filter(window => Number(window.pid) === record.pid)
    if (matched.length === 0 && (record.appId || record.wmClass)) {
      const ids = [record.appId, record.wmClass].filter(Boolean).map(value => String(value).toLowerCase())
      matched = windows.filter(window => [window.app_id, window.wm_class].filter(Boolean).some(value => ids.includes(String(value).toLowerCase())))
    }
    if (matched.length === 0) {
      matched = windows.filter(window => {
        const pid = Number(window.pid)
        const exe = this.processes.executable(pid)
        const desktop = this.catalog.match({ appId: window.app_id, wmClass: window.wm_class, exe })
        if (record.desktop && desktop?.id === record.desktop.id) return true
        if (record.identity?.startsWith('exe:') && exe) return record.identity === `exe:${exe}`
        if (record.identity?.startsWith('desktop:') && desktop) return record.identity === `desktop:${desktop.id}`
        return false
      })
    }
    if (matched.length > 0 && record.pid === undefined) record.pid = Number(matched[0].pid) || undefined
    return matched
  }

  windowEntries(record, windows) {
    return windows.map(window => {
      const bounds = window.bounds ?? {}
      const width = Math.max(1, Number.isFinite(bounds.width) ? bounds.width : 1)
      const height = Math.max(1, Number.isFinite(bounds.height) ? bounds.height : 1)
      return {
        windowId: String(window.window_id),
        appName: record.name,
        title: typeof window.title === 'string' ? window.title : '',
        bounds: {
          x: Number.isFinite(bounds.x) ? bounds.x : 0,
          y: Number.isFinite(bounds.y) ? bounds.y : 0,
          width,
          height,
        },
        isOnScreen: window.hidden !== true,
        onCurrentSpace: null,
      }
    })
  }

  rememberReportedFrames(entries) {
    for (const entry of entries) {
      const previous = this.frames.get(entry.windowId)
      this.frames.set(entry.windowId, {
        reportedWidth: entry.bounds.width,
        reportedHeight: entry.bounds.height,
        captureWidth: previous?.captureWidth ?? entry.bounds.width,
        captureHeight: previous?.captureHeight ?? entry.bounds.height,
      })
    }
  }

  async listWindowsForRecord(record) {
    const { windows } = await this.readWindows()
    const owned = this.windowsForRecord(record, windows)
    const entries = this.windowEntries(record, owned)
    this.rememberReportedFrames(entries)
    return { windows, owned, entries }
  }

  rawWindowId(key) {
    return this.rawWindowIds.get(String(key)) ?? key
  }

  targetArgs(record, windowId) {
    const args = {}
    if (windowId !== undefined && windowId !== null) {
      args.window_id = this.rawWindowId(windowId)
      return args
    }
    if (record.pid) args.pid = record.pid
    else if (record.appId) args.app_id = record.appId
    else if (record.wmClass) args.wm_class = record.wmClass
    if (!args.window_id && !args.pid && !args.app_id && !args.wm_class) {
      throw new BridgeError('APP_TARGET_UNAVAILABLE', 'The selected application has no window, process, or application selector for this operation')
    }
    return args
  }

  appStateTarget(record, windowId) {
    if (windowId !== undefined && windowId !== null) return { window_id: this.rawWindowId(windowId) }
    if (record.atspiName) return { app_name_or_bundle_identifier: record.atspiName }
    return this.targetArgs(record)
  }

  toCaptureCoordinates(windowId, x, y) {
    const key = String(windowId)
    const frame = this.frames.get(key)
    const rawWindow = this.windows.get(key)
    const rawWidth = positive(frame?.captureWidth) ?? positive(rawWindow?.bounds?.width) ?? positive(frame?.reportedWidth) ?? 1
    const rawHeight = positive(frame?.captureHeight) ?? positive(rawWindow?.bounds?.height) ?? positive(frame?.reportedHeight) ?? 1
    const reportedWidth = positive(frame?.reportedWidth) ?? rawWidth
    const reportedHeight = positive(frame?.reportedHeight) ?? rawHeight
    const numberX = Number(x)
    const numberY = Number(y)
    if (!Number.isFinite(numberX) || !Number.isFinite(numberY)) throw new BridgeError('INVALID_ARGUMENT', 'Coordinates must be finite numbers')
    return {
      x: Math.round(numberX * rawWidth / reportedWidth),
      y: Math.round(numberY * rawHeight / reportedHeight),
    }
  }

  rememberSnapshot(snapshotId, nodes, windowId) {
    const elements = new Map()
    for (const node of nodes) {
      if (node?.index === undefined || node?.index === null) continue
      elements.set(`e${node.index}`, {
        index: node.index,
        objectRef: node.object_ref ?? undefined,
        actions: Array.isArray(node.actions) ? node.actions : [],
        windowId,
      })
    }
    this.snapshots.set(snapshotId, elements)
    this.snapshotOrder.push(snapshotId)
    while (this.snapshotOrder.length > 64) {
      const old = this.snapshotOrder.shift()
      this.snapshots.delete(old)
    }
  }

  resolveElement(params) {
    const snapshot = this.snapshots.get(params.snapshotId)
    if (!snapshot) throw new BridgeError('STALE_SNAPSHOT', 'Read fresh accessibility state before using element ids from this snapshot')
    const element = snapshot.get(params.elementId)
    if (!element) throw new BridgeError('STALE_SNAPSHOT', 'The element id is not part of the named snapshot; read fresh accessibility state')
    return element
  }

  async pageTree(snapshotId, detail, rawCount) {
    const nodes = []
    let offset = 0
    let guard = 0
    const maxPages = Math.min(2000, Math.max(16, Math.ceil(rawCount / 1) + 2))
    while (offset !== null && offset !== undefined && guard < maxPages) {
      guard += 1
      const page = await this.json('get_tree_page', {
        snapshot_id: snapshotId,
        offset,
        interactive_only: false,
        tree_detail: detail,
      })
      if (Array.isArray(page.nodes)) nodes.push(...page.nodes)
      const next = page.next_offset
      if (next === null || next === undefined) break
      if (next === offset) break
      offset = Number(next)
    }
    return nodes
  }

  async getCapabilities() {
    const doctor = await this.json('doctor', {})
    const readiness = doctor.readiness ?? {}
    const platform = doctor.platform ?? {}
    const portals = doctor.portals ?? {}
    const accessibility = readiness.can_build_accessibility_tree === true
    const screenRecording = readiness.can_capture_screenshots === true
      || readiness.screenshot_capture_status === 'available'
      || Boolean(platform.grim?.ok || platform.gnome_screenshot?.ok || platform.dms_screenshot?.ok || platform.x11_display?.ok || portals.screencast?.ok)
    return {
      platform: 'linux',
      permissions: { accessibility, screenRecording },
      appLevelAccessibility: true,
      systemInput: true,
      keyboard: ['app', 'window'],
      sessionLocked: null,
      methods: LINUX_METHODS,
      coordinateSpace: 'screenshot-pixels',
      browser: false,
    }
  }

  async permissionStatus() {
    const capabilities = await this.getCapabilities()
    return {
      platform: 'linux',
      accessibility: capabilities.permissions.accessibility,
      screenRecording: capabilities.permissions.screenRecording,
      helper: { name: 'computer-use-linux', path: this.binary },
    }
  }

  async listApps() {
    const records = await this.runningRecords()
    return records.map(record => ({
      id: record.identity,
      identity: record.identity,
      name: appIdentityName(record),
      ...(record.bundleId ? { bundleId: record.bundleId } : {}),
      isRunning: true,
      ...(record.pid ? { pid: record.pid } : {}),
    }))
  }

  async findApps(params) {
    const query = params.query
    const maxAppMatches = clampInteger(params.maxAppMatches, 1, 1000, 20)
    const running = await this.runningRecords()
    const byDesktop = new Map()
    for (const record of running) if (record.desktop) byDesktop.set(record.desktop.id, record)
    const results = []
    const seen = new Set()
    for (const entry of this.catalog.list()) {
      const owner = byDesktop.get(entry.id)
      const identity = owner ? owner.identity : `desktop:${entry.id}`
      if (seen.has(identity)) continue
      seen.add(identity)
      results.push({
        id: identity,
        identity,
        displayName: owner ? appIdentityName(owner) : entry.name,
        isRunning: Boolean(owner),
        ...(owner?.pid ? { pid: owner.pid } : {}),
      })
    }
    for (const record of running) {
      if (seen.has(record.identity)) continue
      seen.add(record.identity)
      results.push({
        id: record.identity,
        identity: record.identity,
        displayName: appIdentityName(record),
        isRunning: true,
        ...(record.pid ? { pid: record.pid } : {}),
      })
    }
    if (query === null || query === undefined) return results
    if (typeof query !== 'string') throw new BridgeError('INVALID_ARGUMENT', 'query must be a string or null')
    if (query !== '' && query.trim() === '') throw new BridgeError('INVALID_ARGUMENT', 'query must not be whitespace only')
    let matched = results
    if (query !== '') {
      const lower = query.toLowerCase()
      matched = results.filter(item => [item.id, item.identity, item.displayName, item.pid ? String(item.pid) : '']
        .some(value => String(value).toLowerCase().includes(lower)))
    }
    if (query !== '' && matched.length > maxAppMatches) {
      throw new BridgeError('APP_MATCH_LIMIT', `Query matched ${matched.length} applications, above the configured limit of ${maxAppMatches}; use a more specific query`)
    }
    return matched
  }

  authorization(record) {
    return {
      id: sha256(record.identity),
      name: appIdentityName(record),
      ...(record.exe && record.exe.startsWith('/') ? { executablePath: record.exe } : {}),
    }
  }

  appResult(record, running) {
    return {
      appHandle: record.handle,
      name: appIdentityName(record),
      ...(record.bundleId ? { bundleId: record.bundleId } : {}),
      running,
    }
  }

  async getApp(params) {
    const selector = params.selector
    if (typeof selector !== 'string' || selector.length === 0) throw new BridgeError('INVALID_ARGUMENT', 'selector must be a non-empty string')
    const running = await this.runningRecords()
    const matched = this.pickRecord(running, selector)
    if (matched) {
      const record = this.makeRecord({ ...matched })
      return { ...this.appResult(record, true), authorization: this.authorization(record) }
    }
    const entry = this.catalog.find(selector)
    if (entry) {
      const record = this.makeRecord({
        identity: `desktop:${entry.id}`,
        name: entry.name,
        appId: entry.id,
        desktop: entry,
        bundleId: entry.id,
        running: false,
        windows: [],
      })
      return { ...this.appResult(record, false), authorization: this.authorization(record) }
    }
    if (executableExists(selector)) {
      let real = selector
      try {
        if (statSync(selector).isFile()) real = realpathSync(selector)
      } catch {
      }
      if (existsSync(real)) {
        const record = this.makeRecord({
          identity: `exe:${real}`,
          name: basename(real),
          exe: real,
          running: false,
          windows: [],
        })
        return { ...this.appResult(record, false), authorization: this.authorization(record) }
      }
    }
    throw new BridgeError('APP_NOT_FOUND', `No running or installed application matches "${selector}"`)
  }

  async launchApp(params) {
    const record = this.requireApp(params.appHandle)
    if (record.running) return this.appResult(record, true)
    let child
    try {
      if (record.desktop) child = await launchDesktopEntry(record.desktop)
      else if (record.exe) child = await spawnDetached([record.exe])
      else throw new BridgeError('LAUNCH_UNSUPPORTED', 'This application has no desktop entry or executable to launch')
    } catch (error) {
      if (error instanceof BridgeError) throw error
      throw new BridgeError('LAUNCH_FAILED', `Could not launch ${appIdentityName(record)}: ${error?.message ?? String(error)}`)
    }
    record.running = true
    record.pid = Number(child.pid) || record.pid
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await delay(250)
      const apps = await this.runningRecords()
      const match = apps.find(app => app.identity === record.identity || (record.pid && app.pid === record.pid))
      if (match) {
        record.pid = match.pid ?? record.pid
        record.exe = match.exe ?? record.exe
        record.appId = match.appId ?? record.appId
        record.wmClass = match.wmClass ?? record.wmClass
        record.atspiName = match.atspiName ?? record.atspiName
        record.desktop = match.desktop ?? record.desktop
        record.windows = match.windows ?? []
        break
      }
    }
    return this.appResult(record, true)
  }

  async listWindows(params) {
    const record = this.requireApp(params.appHandle)
    const { entries } = await this.listWindowsForRecord(record)
    return entries
  }

  async getState(params) {
    const record = this.requireApp(params.appHandle)
    const windowId = params.windowId
    const detail = params.details === true ? 'full' : 'compact'
    const maxElements = clampInteger(params.maxElements, 1, 10000, 2000)
    const maxDepth = params.maxDepth === undefined ? undefined : clampInteger(params.maxDepth, 1, 64, 25)
    const args = {
      include_screenshot: false,
      max_nodes: maxElements,
      max_tree_bytes: 0,
      tree_detail: detail,
      verbose: false,
      ...this.appStateTarget(record, windowId),
    }
    if (maxDepth !== undefined) args.max_depth = maxDepth
    const state = await this.json('get_app_state', args)
    const snapshotSource = typeof state.snapshot_id === 'string' && state.snapshot_id ? state.snapshot_id : undefined
    const rawCount = Number.isFinite(Number(state.accessibility_tree_raw_count)) ? Number(state.accessibility_tree_raw_count) : 0
    let nodes = Array.isArray(state.accessibility_tree) ? state.accessibility_tree : []
    if (snapshotSource && rawCount > 0) nodes = await this.pageTree(snapshotSource, detail, rawCount)
    const snapshotId = snapshotSource ?? `empty-${++this.snapshotCounter}`
    this.rememberSnapshot(snapshotId, nodes, windowId)
    let tree = renderAccessibilityTree(nodes, { details: params.details === true })
    if (nodes.length === 0) {
      const reason = state.accessibility_error || state.message
      if (reason) tree = `No accessibility nodes matched for this target. ${String(reason).slice(0, 800)}`
    }
    if (state.accessibility_tree_truncated) tree += '\n[Tree truncated at the configured element or depth limit.]'
    const { entries } = await this.listWindowsForRecord(record)
    const windows = windowId === undefined
      ? entries
      : entries.map(entry => entry.windowId === String(windowId) ? entry : { ...entry, cacheOnly: true })
    return {
      appHandle: params.appHandle,
      windowId: windowId ?? null,
      snapshotId,
      tree,
      windows,
      truncated: Boolean(state.accessibility_tree_truncated),
    }
  }

  async listActions(params) {
    const element = this.resolveElement(params)
    return element.actions
  }

  async getActionSchema() {
    return {
      type: 'object',
      properties: { argument: { type: 'object', additionalProperties: true } },
      required: [],
      additionalProperties: false,
    }
  }

  elementCallArgs(record, params, element) {
    return {
      ...this.targetArgs(record, params.windowId),
      ...(element.objectRef ? { element_identifier: element.objectRef } : {}),
    }
  }

  async performAction(params) {
    const record = this.requireApp(params.appHandle)
    const element = this.resolveElement(params)
    if (params.argument !== undefined && params.argument !== null) {
      throw new BridgeError('ACTION_ARGUMENT_UNSUPPORTED', 'computer-use-linux accessibility actions do not accept arguments')
    }
    const args = { ...this.elementCallArgs(record, params, element), action: params.action, include_tree: false }
    return actionOutcome(await this.json('perform_action', args))
  }

  async invoke(params) {
    const record = this.requireApp(params.appHandle)
    const element = this.resolveElement(params)
    if (element.actions.length === 0) return { dispatched: false }
    const args = { ...this.elementCallArgs(record, params, element), include_tree: false }
    return actionOutcome(await this.json('perform_action', args))
  }

  async setValue(params) {
    const record = this.requireApp(params.appHandle)
    const element = this.resolveElement(params)
    let value
    if (typeof params.value === 'string') value = params.value
    else if (typeof params.value === 'number' && Number.isFinite(params.value)) value = String(params.value)
    else if (typeof params.value === 'boolean') value = String(params.value)
    else throw new BridgeError('INVALID_ARGUMENT', 'computer-use-linux setValue accepts only strings, numbers, and booleans')
    const args = { ...this.elementCallArgs(record, params, element), value, include_tree: false }
    return actionOutcome(await this.json('set_value', args))
  }

  async click(params) {
    const record = this.requireApp(params.appHandle)
    if (Array.isArray(params.modifiers) && params.modifiers.length > 0) {
      throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux clicks cannot hold modifier keys')
    }
    if (params.holdMs !== undefined && Number(params.holdMs) > 0) {
      throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux clicks do not support holdMs')
    }
    const args = { button: params.mouseButton ?? 'left', click_count: params.clickCount ?? 1, include_tree: false }
    if (params.elementId !== undefined) {
      const element = this.resolveElement(params)
      Object.assign(args, this.targetArgs(record, params.windowId), {
        snapshot_id: params.snapshotId,
        element_index: element.index,
      })
    } else {
      if (params.windowId === undefined) throw new BridgeError('INVALID_ARGUMENT', 'A coordinate click requires a windowId')
      const point = this.toCaptureCoordinates(params.windowId, params.x, params.y)
      Object.assign(args, this.targetArgs(record, params.windowId))
      args.relative = true
      args.x = point.x
      args.y = point.y
    }
    return actionOutcome(await this.json('click', args))
  }

  async scroll(params) {
    const record = this.requireApp(params.appHandle)
    if (params.windowId === undefined) throw new BridgeError('INVALID_ARGUMENT', 'A scroll requires a windowId')
    const point = this.toCaptureCoordinates(params.windowId, params.x, params.y)
    if (!Number(params.deltaLinesX) && !Number(params.deltaLinesY)) {
      throw new BridgeError('INVALID_ARGUMENT', 'scroll requires a nonzero deltaLinesX or deltaLinesY')
    }
    const deltas = [
      ['vertical', Number(params.deltaLinesY), Number(params.deltaLinesX)],
      ['horizontal', Number(params.deltaLinesX), Number(params.deltaLinesY)],
    ]
    let dispatched = false
    for (const [axis, delta] of deltas) {
      if (!Number.isFinite(delta) || delta === 0) continue
      const direction = axis === 'vertical' ? (delta > 0 ? 'up' : 'down') : (delta > 0 ? 'left' : 'right')
      const pages = Math.max(1, Math.min(10, Math.ceil(Math.abs(delta) / 5)))
      const args = {
        direction,
        pages,
        relative: true,
        x: point.x,
        y: point.y,
        include_tree: false,
        ...this.targetArgs(record, params.windowId),
      }
      const outcome = actionOutcome(await this.json('scroll', args))
      dispatched = dispatched || outcome.dispatched
    }
    if (!dispatched) return { dispatched: false }
    return { dispatched }
  }

  async drag(params) {
    const record = this.requireApp(params.appHandle)
    if ((params.mouseButton ?? 'left') !== 'left') {
      throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux drags only support the left mouse button')
    }
    if (Array.isArray(params.modifiers) && params.modifiers.length > 0) {
      throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux drags cannot hold modifier keys')
    }
    const raw = this.windows.get(String(params.windowId))
    if (!raw) throw new BridgeError('WINDOW_NOT_FOUND', 'No window matches the supplied windowId')
    const bounds = raw.bounds ?? {}
    if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) {
      throw new BridgeError('WINDOW_POSITION_UNAVAILABLE', 'computer-use-linux could not determine this window desktop position; drag is unavailable on this compositor')
    }
    const from = this.toCaptureCoordinates(params.windowId, params.fromX, params.fromY)
    const to = this.toCaptureCoordinates(params.windowId, params.toX, params.toY)
    const frame = this.frames.get(String(params.windowId))
    const scaleX = frame ? (frame.captureWidth ?? frame.reportedWidth) / frame.reportedWidth : 1
    const scaleY = frame ? (frame.captureHeight ?? frame.reportedHeight) / frame.reportedHeight : 1
    const originX = Math.round(bounds.x * scaleX)
    const originY = Math.round(bounds.y * scaleY)
    const args = {
      start_x: originX + from.x,
      start_y: originY + from.y,
      end_x: originX + to.x,
      end_y: originY + to.y,
      delivery: 'focus',
      include_tree: false,
      ...this.targetArgs(record, params.windowId),
    }
    return actionOutcome(await this.json('drag', args))
  }

  composeChord(params) {
    const modifiers = modifierList(params.modifiers)
    const key = String(params.key ?? '')
    if (!key) throw new BridgeError('INVALID_ARGUMENT', 'key must be a non-empty string')
    if (key === '+' || key.toLowerCase() === 'plus') {
      throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux key grammar cannot express a lone plus key')
    }
    return [...modifiers, key].join('+')
  }

  async pressKey(params) {
    const record = this.requireApp(params.appHandle)
    const key = this.composeChord(params)
    const args = {
      key,
      delivery: 'focus',
      include_tree: false,
      ...this.targetArgs(record, params.windowId),
    }
    return actionOutcome(await this.json('press_key', args))
  }

  async typeText(params) {
    const record = this.requireApp(params.appHandle)
    const args = {
      text: String(params.text ?? ''),
      delivery: 'focus',
      include_tree: false,
      ...this.targetArgs(record, params.windowId),
    }
    return actionOutcome(await this.json('type_text', args))
  }

  async activate(params) {
    const record = this.requireApp(params.appHandle)
    const { entries, owned } = await this.listWindowsForRecord(record)
    const requested = params.windowId !== undefined ? String(params.windowId) : undefined
    if (requested !== undefined && !entries.some(entry => entry.windowId === requested)) {
      throw new BridgeError('WINDOW_NOT_FOUND', `No window ${requested} belongs to ${appIdentityName(record)}`)
    }
    const focused = owned.find(window => window.focused)?.window_id
    const chosen = requested ?? (focused !== undefined ? String(focused) : entries[0]?.windowId)
    const args = chosen !== undefined ? { window_id: this.rawWindowId(chosen) } : this.targetArgs(record)
    await this.json('activate_window', { ...args, include_tree: false })
    return { dispatched: true, foregroundChanged: null, windowId: chosen ?? null }
  }

  async show(params) {
    const record = this.requireApp(params.appHandle)
    const { entries } = await this.listWindowsForRecord(record)
    const requested = params.windowId !== undefined ? String(params.windowId) : undefined
    if (requested !== undefined && !entries.some(entry => entry.windowId === requested)) {
      throw new BridgeError('WINDOW_NOT_FOUND', `No window ${requested} belongs to ${appIdentityName(record)}`)
    }
    const chosen = requested ?? entries[0]?.windowId
    const args = chosen !== undefined ? { window_id: this.rawWindowId(chosen) } : this.targetArgs(record)
    await this.json('activate_window', { ...args, include_tree: false })
    return { dispatched: true, windowId: chosen ?? null, foregroundChanged: null }
  }

  async screenshot(params) {
    const record = this.requireApp(params.appHandle)
    if (params.windowId === undefined) throw new BridgeError('INVALID_ARGUMENT', 'Screenshots require a windowId')
    const key = String(params.windowId)
    await this.readWindows()
    const raw = this.windows.get(key)
    if (!raw) throw new BridgeError('WINDOW_NOT_FOUND', `No window matches ${key}`)
    const result = await this.call('screenshot', {
      window_id: this.rawWindowId(key),
      format: 'png',
      raise_window: true,
    })
    const image = resultImage(result)
    if (!image) throw new BridgeError('SCREENSHOT_FAILED', 'computer-use-linux returned no screenshot image')
    const buffer = Buffer.from(image.data, 'base64')
    const dimensions = pngDimensions(buffer)
    if (!dimensions) throw new BridgeError('SCREENSHOT_FAILED', `computer-use-linux returned a non-PNG screenshot (${image.mimeType ?? 'unknown'})`)
    const caption = resultJson(result)
    const rawWidth = positive(caption.coordinate_width) ?? dimensions.width
    const rawHeight = positive(caption.coordinate_height) ?? dimensions.height
    const bounds = raw.bounds ?? {}
    this.frames.set(key, {
      reportedWidth: rawWidth,
      reportedHeight: rawHeight,
      captureWidth: rawWidth,
      captureHeight: rawHeight,
    })
    return {
      mimeType: 'image/png',
      data: buffer.toString('base64'),
      pixelWidth: dimensions.width,
      pixelHeight: dimensions.height,
      windowId: key,
      bounds: {
        x: Number.isFinite(bounds.x) ? bounds.x : 0,
        y: Number.isFinite(bounds.y) ? bounds.y : 0,
        width: rawWidth,
        height: rawHeight,
      },
      coordinateSpace: 'window-pixels',
    }
  }

  async handle(method, params = {}) {
    switch (method) {
      case 'getCapabilities': return this.getCapabilities()
      case 'listApps': return this.listApps()
      case 'findApps': return this.findApps(params)
      case 'getApp': return this.getApp(params)
      case 'launchApp': return this.launchApp(params)
      case 'activate': return this.activate(params)
      case 'show': return this.show(params)
      case 'listWindows': return this.listWindows(params)
      case 'getState': return this.getState(params)
      case 'listActions': return this.listActions(params)
      case 'getActionSchema': return this.getActionSchema(params)
      case 'performAction': return this.performAction(params)
      case 'invoke': return this.invoke(params)
      case 'setValue': return this.setValue(params)
      case 'typeText': return this.typeText(params)
      case 'pressKey': return this.pressKey(params)
      case 'click': return this.click(params)
      case 'scroll': return this.scroll(params)
      case 'drag': return this.drag(params)
      case 'screenshot': return this.screenshot(params)
      case 'permissionStatus': return this.permissionStatus()
      case 'applicationIcons': return {}
      case 'requestPermission': return this.permissionStatus()
      case 'openPermissionSettings': throw new BridgeError('NOT_SUPPORTED', 'computer-use-linux does not open desktop settings from this provider')
      case 'mouseMove':
      case 'toggleMouse':
      case 'paste':
      case 'selectText':
      case 'sendKeyEvent':
      case 'getHeldInputs':
      case 'releaseHeldInputs':
        throw new BridgeError('NOT_SUPPORTED', `computer-use-linux does not expose ${method}`)
      default:
        throw new BridgeError('NOT_SUPPORTED', `Unknown native operation ${method}`)
    }
  }
}

export function createLinuxChannel(owner, config, binary, catalog = new DesktopCatalog(), processes = hostProcesses) {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const done = Promise.withResolvers()
  let closed = false
  let buffer = ''
  let active
  const queue = []
  let busy = false
  const cul = new CulClient(owner, binary, {
    graceMs: config.graceMs,
    onExit: error => {
      if (!closed) {
        try {
          stdout.destroy(error)
        } catch {
        }
      }
    },
  })
  const session = new LinuxBridgeSession(cul, catalog, binary, processes)

  const write = frame => {
    if (closed) return
    try {
      stdout.write(`${JSON.stringify(frame)}\n`)
    } catch {
    }
  }

  const processQueue = async () => {
    if (busy) return
    busy = true
    while (queue.length > 0 && !closed) {
      const { frame } = queue.shift()
      const id = frame.id
      active = { id, cancelled: false }
      try {
        const result = await session.handle(frame.method, frame.params ?? {})
        if (active?.cancelled) write({ id, error: { code: 'NATIVE_CANCELLED', message: 'Operation cancelled' } })
        else write({ id, result })
      } catch (error) {
        if (active?.cancelled) write({ id, error: { code: 'NATIVE_CANCELLED', message: 'Operation cancelled' } })
        else if (error instanceof BridgeError) write({ id, error: { code: error.code, message: error.message } })
        else write({ id, error: { code: 'CUL_ERROR', message: error?.message ?? String(error) } })
      } finally {
        active = undefined
      }
    }
    busy = false
  }

  const accept = frame => {
    if (!frame || typeof frame !== 'object') return
    if (frame.type === 'cancel') {
      if (active && frame.id === active.id) active.cancelled = true
      return
    }
    if (frame.type === 'dispatch') return
    if (typeof frame.method === 'string' && frame.id !== undefined) {
      queue.push({ frame })
      void processQueue()
    }
  }

  stdin.on('data', chunk => {
    buffer += chunk.toString('utf8')
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line) continue
      try {
        accept(JSON.parse(line))
      } catch {
      }
    }
  })

  const terminate = async () => {
    if (closed) return
    closed = true
    queue.length = 0
    await cul.dispose()
  }

  const close = () => {
    if (closed) return
    closed = true
    queue.length = 0
    void cul.dispose()
    try {
      stdout.end()
      stdin.destroy()
    } catch {
    }
    done.resolve()
  }

  stdin.on('end', () => { void terminate().finally(() => done.resolve()) })
  stdin.on('error', () => { close() })
  stdout.on('error', () => {})
  void cul.start().catch(error => {
    if (!closed) {
      try {
        stdout.destroy(error instanceof Error ? error : new Error(String(error)))
      } catch {
      }
    }
  })
  return {
    stdin,
    stdout,
    done: done.promise,
    close,
    waitForClose: () => done.promise,
  }
}
