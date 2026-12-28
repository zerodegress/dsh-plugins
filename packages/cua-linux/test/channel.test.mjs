import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { createInterface } from 'node:readline'
import { DesktopCatalog } from '../lib/desktop.js'
import { createLinuxChannel } from '../lib/native-bridge.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-cul-mcp.mjs', import.meta.url))
const NO_HOST_PROCESSES = { executable: () => undefined, name: () => undefined }

function fakeOwner() {
  return {
    subprocess: {
      spawn(spec) {
        const child = spawn(spec.argv[0], spec.argv.slice(1), {
          cwd: spec.cwd,
          env: process.env,
          stdio: ['pipe', 'pipe', 'inherit'],
        })
        let exited = false
        const done = new Promise((resolve, reject) => {
          child.once('error', reject)
          child.once('exit', (exitCode, signal) => {
            exited = true
            resolve({ exitCode, signal })
          })
        })
        return {
          stdin: child.stdin,
          stdout: child.stdout,
          stderr: child.stderr,
          done,
          terminate() {
            if (!exited) child.kill('SIGTERM')
          },
          async waitForExit() {
            await done
            return true
          },
        }
      },
    },
  }
}

function responses(channel) {
  const lines = createInterface({ input: channel.stdout })
  const queue = []
  const waiters = []
  lines.on('line', line => {
    const message = JSON.parse(line)
    const waiter = waiters.shift()
    if (waiter) waiter(message)
    else queue.push(message)
  })
  return {
    next() {
      if (queue.length > 0) return Promise.resolve(queue.shift())
      return new Promise(resolve => waiters.push(resolve))
    },
  }
}

test('channel speaks the native protocol over a real child process', async () => {
  chmodSync(fixture, 0o755)
  const channel = createLinuxChannel(fakeOwner(), { graceMs: 3000 }, fixture, new DesktopCatalog({ HOME: '/nonexistent-home', XDG_DATA_DIRS: '/nonexistent' }), NO_HOST_PROCESSES)
  const reader = responses(channel)
  channel.stdin.write(`${JSON.stringify({ id: 'caps', method: 'getCapabilities', params: {} })}\n`)
  const capabilities = await reader.next()
  assert.equal(capabilities.id, 'caps')
  assert.equal(capabilities.result.platform, 'linux')
  assert.equal(capabilities.result.methods.includes('click'), true)

  channel.stdin.write(`${JSON.stringify({ id: 'app', method: 'getApp', params: { selector: 'Fake App' } })}\n`)
  const app = await reader.next()
  assert.equal(app.id, 'app')
  assert.equal(app.result.authorization.id, createHash('sha256').update('app:fake-app').digest('hex'))
  const appHandle = app.result.appHandle

  channel.stdin.write(`${JSON.stringify({ id: 'state', method: 'getState', params: { appHandle, windowId: '77' } })}\n`)
  const state = await reader.next()
  assert.match(state.result.tree, /Fake App/)
  assert.match(state.result.tree, /Button 1/)

  channel.stdin.write(`${JSON.stringify({ id: 'click', method: 'click', params: { appHandle, windowId: '77', snapshotId: state.result.snapshotId, elementId: 'e1' } })}\n`)
  const click = await reader.next()
  assert.deepEqual(click.result, { dispatched: true })

  channel.stdin.write(`${JSON.stringify({ id: 'shot', method: 'screenshot', params: { appHandle, windowId: '77' } })}\n`)
  const shot = await reader.next()
  assert.equal(shot.result.mimeType, 'image/png')
  assert.equal(shot.result.bounds.width, 800)
  assert.equal(shot.result.bounds.height, 600)

  channel.stdin.write(`${JSON.stringify({ id: 'bad', method: 'paste', params: { appHandle, text: 'x' } })}\n`)
  const bad = await reader.next()
  assert.equal(bad.error.code, 'NOT_SUPPORTED')

  channel.close()
  await channel.waitForClose()
})
