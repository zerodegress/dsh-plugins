#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const logFile = process.env.FAKE_CUL_LOG
const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
let nextSnapshot = 0
const snapshots = new Map()

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

function ok(id, result) {
  send({ jsonrpc: '2.0', id, result })
}

function response(result, structured = true) {
  return {
    content: [{ type: 'text', text: JSON.stringify(result) }],
    ...(structured ? { structuredContent: result } : {}),
  }
}

function failure(id, message) {
  ok(id, { isError: true, content: [{ type: 'text', text: message }] })
}

function log(name, args) {
  if (!logFile) return
  try {
    appendFileSync(logFile, `${JSON.stringify({ name, args })}\n`)
  } catch {
  }
}

function nodesFor(first, count) {
  const nodes = []
  for (let index = first; index < first + count; index += 1) {
    nodes.push({
      index,
      depth: index === 0 ? 0 : 1,
      role: index === 0 ? 'application' : 'push button',
      name: index === 0 ? 'Fake App' : `Button ${index}`,
      description: null,
      text: null,
      value: null,
      bounds: { x: 10 + index, y: 20 + index, width: 50, height: 20 },
      states: ['enabled'],
      actions: index === 0 ? [] : ['click'],
      object_ref: `:1.2/org/a11y/atspi/accessible/${index + 1}`,
      supports_editable_text: index === 1,
      parent_index: index === 0 ? null : 0,
      child_count: 0,
    })
  }
  return nodes
}

function callTool(name, args) {
  log(name, args)
  switch (name) {
    case 'doctor':
      return response({
        readiness: { can_build_accessibility_tree: true, can_capture_screenshots: true, screenshot_capture_status: 'available' },
        platform: { grim: { ok: true } },
        portals: {},
      })
    case 'list_apps':
      return response({
        accessibility_error: null,
        accessible_apps: [{ name: 'Fake App', pid: 4242, object_ref: ':1.2/org/a11y/atspi/accessible/root', role: 'application' }],
        apps: [],
      })
    case 'list_windows':
      return response({
        windows: [{
          window_id: 77,
          app_id: 'fake-app',
          wm_class: 'FakeApp',
          pid: 4242,
          title: 'Fake Window',
          bounds: { x: 10, y: 20, width: 800, height: 600 },
          focused: true,
          hidden: false,
        }],
      })
    case 'get_app_state': {
      const snapshotId = `snap-${++nextSnapshot}`
      snapshots.set(snapshotId, nodesFor(0, 2))
      return response({
        snapshot_id: snapshotId,
        accessibility_tree: [],
        accessibility_tree_raw_count: 2,
        accessibility_tree_partial: true,
        accessibility_tree_truncated: false,
        accessibility_error: null,
        message: 'captured',
      })
    }
    case 'get_tree_page': {
      const nodes = snapshots.get(args.snapshot_id)
      if (!nodes) return { content: [{ type: 'text', text: JSON.stringify({ message: 'unknown snapshot', nodes: [], next_offset: null, offset: args.offset, node_count: 0, snapshot_id: args.snapshot_id }) }], structuredContent: { message: 'unknown snapshot', nodes: [], next_offset: null, offset: args.offset, node_count: 0, snapshot_id: args.snapshot_id } }
      const first = Number(args.offset) || 0
      const page = nodes.slice(first, first + 1)
      const next = first + page.length < nodes.length ? first + page.length : null
      return response({ nodes: page, next_offset: next, offset: first, node_count: nodes.length, snapshot_id: args.snapshot_id, message: 'page' })
    }
    case 'screenshot':
      return {
        content: [
          { type: 'image', data: tinyPng, mimeType: 'image/png' },
          { type: 'text', text: JSON.stringify({ coordinate_width: 800, coordinate_height: 600, width: 1, height: 1, scale: 0.00125, cropped_to_window: true }) },
        ],
      }
    case 'click':
    case 'scroll':
    case 'drag':
    case 'type_text':
    case 'press_key':
    case 'perform_action':
    case 'set_value':
    case 'activate_window':
      return response({ ok: true, message: `${name} done` })
    default:
      throw new Error(`fake-cul does not implement ${name}`)
  }
}

const reader = createInterface({ input: process.stdin })
reader.on('line', line => {
  const trimmed = line.trim()
  if (!trimmed) return
  let message
  try {
    message = JSON.parse(trimmed)
  } catch {
    return
  }
  if (message.method === 'initialize') {
    ok(message.id, { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'fake-cul', version: '0.0.0' } })
    return
  }
  if (message.method === 'notifications/initialized') return
  if (message.method === 'tools/call') {
    try {
      ok(message.id, callTool(message.params.name, message.params.arguments ?? {}))
    } catch (error) {
      failure(message.id, error?.message ?? String(error))
    }
    return
  }
  if (message.method === 'tools/list') {
    ok(message.id, { tools: [] })
    return
  }
  if (message.id !== undefined) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Unknown method ${message.method}` } })
  }
})
