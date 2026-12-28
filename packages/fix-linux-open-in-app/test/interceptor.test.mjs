import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve as resolvePath } from 'node:path'
import { describe, it } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import * as pluginModule from '../lib/index.js'

const {
  apply, inject, interceptDesktopFiles, isDefaultOpenRequest, isWslHost, name,
  runNativeCommand, shouldInterceptOpen,
} = pluginModule

const linuxFacts = { platform: 'linux', env: {}, osRelease: '6.12.0-1-generic' }
const wslEnvFacts = { ...linuxFacts, env: { WSL_DISTRO_NAME: 'Ubuntu' } }
const wslInteropFacts = { ...linuxFacts, env: { WSL_INTEROP: '/run/WSL/1_interop' } }
const wslKernelFacts = { ...linuxFacts, osRelease: '5.15.153.1-microsoft-standard-WSL2' }

function makeFs(overrides = {}) {
  return {
    processPathFromHostPath: hostPath => hostPath,
    resolve: async path => path,
    processPath: target => target,
    ...overrides,
  }
}

function makeService({ fs = makeFs(), open } = {}) {
  const calls = []
  const original = open ?? (async function (request, signal) {
    calls.push({ request, signal, receiver: this })
    return { opened: true }
  })
  const service = { ctx: { fs }, open: original }
  return { service, calls, original, fs }
}

function makeRunner(behavior) {
  const calls = []
  const run = async (command, args, signal, window) => {
    calls.push({ command, args: [...args], signal, window })
    return behavior ? await behavior(command, args, signal, window) : { stdout: '', stderr: '' }
  }
  return { run, calls }
}

function makeSignal() {
  return new AbortController().signal
}

const fakeGioScript = [
  '#!/usr/bin/env node',
  "const fs = require('node:fs')",
  'fs.writeFileSync(process.env.DSH_GIO_LOG, JSON.stringify(process.argv.slice(2)))',
  'process.exit(Number(process.env.DSH_GIO_EXIT || 0))',
  '',
].join('\n')

async function withFakeGio(options, run) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-fix-linux-open-in-app-'))
  const binDir = join(tempRoot, 'bin')
  const emptyDir = join(tempRoot, 'empty')
  mkdirSync(binDir)
  mkdirSync(emptyDir)
  const logPath = join(tempRoot, 'gio.json')
  const scriptPath = join(binDir, 'gio')
  writeFileSync(scriptPath, fakeGioScript)
  chmodSync(scriptPath, 0o755)
  const previous = {
    PATH: process.env.PATH,
    DSH_GIO_LOG: process.env.DSH_GIO_LOG,
    DSH_GIO_EXIT: process.env.DSH_GIO_EXIT,
  }
  process.env.PATH = options.path === 'empty' ? emptyDir : `${binDir}${delimiter}${previous.PATH ?? ''}`
  process.env.DSH_GIO_LOG = logPath
  if (options.exitCode === undefined) delete process.env.DSH_GIO_EXIT
  else process.env.DSH_GIO_EXIT = String(options.exitCode)
  try {
    return await run({ tempRoot, binDir, emptyDir, logPath })
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(tempRoot, { recursive: true, force: true })
  }
}

describe('plugin module surface', () => {
  it('exports the Cordis plugin entrypoints and helpers', () => {
    assert.equal(name, 'fix-linux-open-in-app')
    assert.deepEqual([...inject], ['desktopFiles'])
    assert.equal(typeof apply, 'function')
    for (const helper of [interceptDesktopFiles, isDefaultOpenRequest, isWslHost, shouldInterceptOpen, runNativeCommand]) {
      assert.equal(typeof helper, 'function')
    }
  })
})

describe('host eligibility', () => {
  it('detects WSL from environment markers and kernel release only on Linux', () => {
    assert.equal(isWslHost(linuxFacts), false)
    assert.equal(isWslHost(wslEnvFacts), true)
    assert.equal(isWslHost(wslInteropFacts), true)
    assert.equal(isWslHost(wslKernelFacts), true)
    assert.equal(isWslHost({ ...wslEnvFacts, platform: 'darwin' }), false)
    assert.equal(isWslHost({ ...wslKernelFacts, platform: 'win32' }), false)
  })

  it('intercepts only default opens on Linux outside WSL', () => {
    assert.equal(isDefaultOpenRequest({ path: '/tmp/a' }), true)
    assert.equal(isDefaultOpenRequest({ path: '/tmp/a', action: 'open' }), true)
    assert.equal(isDefaultOpenRequest({ path: '/tmp/a', action: 'reveal' }), false)
    assert.equal(isDefaultOpenRequest({ path: '/tmp/a', application: '/usr/share/applications/fake.desktop' }), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a' }, linuxFacts), true)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a', action: 'open' }, linuxFacts), true)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a', application: '/usr/share/applications/fake.desktop' }, linuxFacts), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a', action: 'reveal' }, linuxFacts), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a' }, { ...linuxFacts, platform: 'darwin' }), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a' }, { ...linuxFacts, platform: 'win32' }), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a' }, wslEnvFacts), false)
    assert.equal(shouldInterceptOpen({ path: '/tmp/a' }, wslKernelFacts), false)
  })
})

describe('default open interception', () => {
  it('runs gio open with the exact special-character path and no shell', async () => {
    const { service, calls, original } = makeService()
    const { run, calls: runCalls } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    assert.equal(typeof dispose, 'function')
    const path = "/tmp/dsh fix test/space dir/file $HOME; echo pwned & 'quote' \"double\" 中文.txt"
    const signal = makeSignal()
    const result = await service.open({ path }, signal)
    assert.deepEqual(result, { opened: true })
    assert.equal(calls.length, 0)
    assert.equal(runCalls.length, 1)
    const call = runCalls[0]
    assert.equal(call.command, 'gio')
    assert.deepEqual(call.args, ['open', path])
    assert.equal(call.args.length, 2)
    assert.equal(call.signal, signal)
    assert.equal(call.window, 'hidden')
    dispose()
    assert.equal(service.open, original)
  })

  it('verifies the normalized host path through the Host filesystem mapping', async () => {
    const seen = []
    const fs = makeFs({
      processPathFromHostPath: hostPath => {
        seen.push(hostPath)
        return hostPath
      },
    })
    const { service, calls } = makeService({ fs })
    const { run, calls: runCalls } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    const input = '/tmp/dsh fix test/space/../open here $x;'
    const normalized = resolvePath(input)
    const result = await service.open({ path: input }, makeSignal())
    assert.deepEqual(result, { opened: true })
    assert.equal(calls.length, 0)
    assert.deepEqual(seen, [normalized])
    assert.deepEqual(runCalls[0].args, ['open', normalized])
    dispose()
  })

  it('passes explicit application requests through unchanged', async () => {
    const { service, calls } = makeService()
    const { run, calls: runCalls } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    const signal = makeSignal()
    const request = { path: '/tmp/dsh fix test/file.txt', application: '/usr/share/applications/fake.desktop' }
    const result = await service.open(request, signal)
    assert.deepEqual(result, { opened: true })
    assert.equal(runCalls.length, 0)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].request, request)
    assert.equal(calls[0].signal, signal)
    dispose()
  })

  it('passes reveal requests through unchanged', async () => {
    const { service, calls } = makeService()
    const { run, calls: runCalls } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    const signal = makeSignal()
    const request = { path: '/tmp/dsh fix test/file.txt', action: 'reveal' }
    const result = await service.open(request, signal)
    assert.deepEqual(result, { opened: true })
    assert.equal(runCalls.length, 0)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].request, request)
    assert.equal(calls[0].signal, signal)
    dispose()
  })

  it('passes invalid or unverifiable paths through to the Host validation', async () => {
    const scenarios = [
      makeFs({ processPathFromHostPath: () => undefined }),
      makeFs({ resolve: async () => { throw new Error('ENOENT') } }),
      makeFs({ processPath: target => `${String(target)}-mismatch` }),
    ]
    for (const fs of scenarios) {
      const { service, calls } = makeService({ fs })
      const { run, calls: runCalls } = makeRunner()
      const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
      const request = { path: '/tmp/dsh fix test/missing.txt' }
      const signal = makeSignal()
      const result = await service.open(request, signal)
      assert.deepEqual(result, { opened: true })
      assert.equal(runCalls.length, 0)
      assert.equal(calls.length, 1)
      assert.equal(calls[0].request, request)
      assert.equal(calls[0].signal, signal)
      dispose()
    }
    const { service, calls } = makeService()
    const { run, calls: runCalls } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    await service.open({ path: '' }, makeSignal())
    const aborted = new AbortController()
    aborted.abort()
    await service.open({ path: '/tmp/dsh fix test/aborted.txt' }, aborted.signal)
    assert.equal(runCalls.length, 0)
    assert.equal(calls.length, 2)
    dispose()
  })

  it('falls back to the Host opener when gio is unavailable or fails', async () => {
    const gioFailures = [
      Object.assign(new Error('spawn gio ENOENT'), { code: 'ENOENT' }),
      Object.assign(new Error('gio exited with code 1'), { code: 1 }),
    ]
    for (const gioError of gioFailures) {
      const { service, calls } = makeService()
      const { run, calls: runCalls } = makeRunner(() => { throw gioError })
      const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
      const request = { path: '/tmp/dsh fix test/fallback.txt' }
      const signal = makeSignal()
      const result = await service.open(request, signal)
      assert.deepEqual(result, { opened: true })
      assert.equal(runCalls.length, 1)
      assert.equal(calls.length, 1)
      assert.equal(calls[0].request, request)
      assert.equal(calls[0].signal, signal)
      dispose()
    }
  })

  it('propagates the Host error when both gio and the original opener fail', async () => {
    const hostError = new Error('host opener failed')
    const hostCalls = []
    const { service } = makeService({
      open: async (request, signal) => {
        hostCalls.push({ request, signal })
        throw hostError
      },
    })
    const { run, calls: runCalls } = makeRunner(() => {
      throw Object.assign(new Error('gio exited with code 1'), { code: 1 })
    })
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    const signal = makeSignal()
    const request = { path: '/tmp/dsh fix test/both-fail.txt' }
    await assert.rejects(service.open(request, signal), error => error === hostError)
    assert.equal(runCalls.length, 1)
    assert.deepEqual(hostCalls, [{ request, signal }])
    dispose()
  })

  it('does not intercept on non-Linux platforms or under WSL', async () => {
    const scenarios = [
      { ...linuxFacts, platform: 'darwin', env: {}, osRelease: '24.0.0' },
      { ...linuxFacts, platform: 'win32', env: {}, osRelease: '10.0.22631' },
      wslEnvFacts,
      wslInteropFacts,
      wslKernelFacts,
    ]
    for (const facts of scenarios) {
      const { service, calls, original } = makeService()
      const { run, calls: runCalls } = makeRunner()
      const dispose = interceptDesktopFiles(service, { ...facts, run })
      assert.equal(dispose, undefined)
      assert.equal(service.open, original)
      const result = await service.open({ path: '/tmp/dsh fix test/passthrough.txt' }, makeSignal())
      assert.deepEqual(result, { opened: true })
      assert.equal(runCalls.length, 0)
      assert.equal(calls.length, 1)
    }
  })

  it('restores the original opener on dispose and after reload', async () => {
    const { service, calls, original } = makeService()
    const { run, calls: runCalls } = makeRunner()
    const first = interceptDesktopFiles(service, { ...linuxFacts, run })
    assert.notEqual(service.open, original)
    assert.equal(Object.hasOwn(service, 'open'), true)
    const wrapped = service.open
    const disposeFirst = first()
    assert.equal(disposeFirst, undefined)
    assert.equal(service.open, original)
    first()
    assert.equal(service.open, original)
    assert.deepEqual(await service.open({ path: '/tmp/dsh fix test/restored.txt' }, makeSignal()), { opened: true })
    assert.equal(runCalls.length, 0)
    assert.equal(calls.length, 1)
    const second = interceptDesktopFiles(service, { ...linuxFacts, run })
    assert.notEqual(service.open, original)
    assert.notEqual(service.open, wrapped)
    assert.deepEqual(await service.open({ path: '/tmp/dsh fix test/reloaded.txt' }, makeSignal()), { opened: true })
    assert.equal(runCalls.length, 1)
    assert.equal(calls.length, 1)
    second()
    assert.equal(service.open, original)
  })

  it('restores a prototype opener by removing the installed own property', async () => {
    const calls = []
    const original = async function (request, signal) {
      calls.push({ request, signal })
      return { opened: true }
    }
    const service = Object.create({ open: original })
    service.ctx = { fs: makeFs() }
    const { run, calls: runCalls } = makeRunner()
    assert.equal(Object.hasOwn(service, 'open'), false)
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    assert.equal(Object.hasOwn(service, 'open'), true)
    assert.notEqual(service.open, original)
    await service.open({ path: '/tmp/dsh fix test/prototype.txt' }, makeSignal())
    assert.equal(runCalls.length, 1)
    assert.equal(calls.length, 0)
    dispose()
    assert.equal(Object.hasOwn(service, 'open'), false)
    assert.equal(service.open, original)
    await service.open({ path: '/tmp/dsh fix test/prototype.txt' }, makeSignal())
    assert.equal(calls.length, 1)
  })

  it('does not clobber a later replacement during dispose', async () => {
    const { service, original } = makeService()
    const { run } = makeRunner()
    const dispose = interceptDesktopFiles(service, { ...linuxFacts, run })
    assert.notEqual(service.open, original)
    const later = async () => ({ opened: true })
    service.open = later
    dispose()
    assert.equal(service.open, later)
  })
})

describe('real gio execution', () => {
  it('uses execFile argv without shell interpretation for special paths', {
    skip: process.platform === 'win32' ? 'POSIX executable fixture required' : false,
  }, async () => {
    await withFakeGio({ exitCode: 0 }, async ({ tempRoot, logPath }) => {
      const pwned = join(tempRoot, 'shell-was-used')
      const path = `/tmp/dsh fix test/$HOME; touch ${pwned} & 'quote' "double" 中文.txt`
      const { service, calls } = makeService()
      const dispose = interceptDesktopFiles(service, linuxFacts)
      const result = await service.open({ path }, makeSignal())
      assert.deepEqual(result, { opened: true })
      assert.equal(calls.length, 0)
      assert.deepEqual(JSON.parse(readFileSync(logPath, 'utf8')), ['open', path])
      assert.equal(existsSync(pwned), false)
      dispose()
    })
  })

  it('falls back when gio exits non-zero or is unavailable', {
    skip: process.platform === 'win32' ? 'POSIX executable fixture required' : false,
  }, async () => {
    await withFakeGio({ exitCode: 1 }, async () => {
      const { service, calls } = makeService()
      const dispose = interceptDesktopFiles(service, linuxFacts)
      const result = await service.open({ path: '/tmp/dsh fix test/exit-code.txt' }, makeSignal())
      assert.deepEqual(result, { opened: true })
      assert.equal(calls.length, 1)
      dispose()
    })
    await withFakeGio({ path: 'empty' }, async () => {
      const { service, calls } = makeService()
      const dispose = interceptDesktopFiles(service, linuxFacts)
      const result = await service.open({ path: '/tmp/dsh fix test/unavailable.txt' }, makeSignal())
      assert.deepEqual(result, { opened: true })
      assert.equal(calls.length, 1)
      dispose()
    })
  })

  it('runs gio open through the real runner with the caller signal', {
    skip: process.platform === 'win32' ? 'POSIX executable fixture required' : false,
  }, async () => {
    await withFakeGio({ exitCode: 0 }, async ({ logPath }) => {
      const signal = makeSignal()
      const path = '/tmp/dsh fix test/direct runner.txt'
      await runNativeCommand('gio', ['open', path], signal, 'hidden')
      assert.deepEqual(JSON.parse(readFileSync(logPath, 'utf8')), ['open', path])
    })
  })
})

describe('plugin lifecycle', () => {
  it('wraps on activation, restores on dispose, and reapplies after reload', {
    skip: process.platform !== 'linux' || isWslHost({}) ? 'requires non-WSL Linux with a stub gio' : false,
  }, async () => {
    await withFakeGio({ exitCode: 0 }, async ({ logPath }) => {
      const fallbackCalls = []
      const original = async function (request, signal) {
        fallbackCalls.push({ request, signal })
        return { opened: true }
      }
      const service = { ctx: { fs: makeFs() }, open: original }
      const ctx = new Context()
      const provider = {
        name: 'fake-desktop-files',
        apply(scope) {
          scope.provide('desktopFiles', service)
        },
      }
      const providerFiber = await ctx.plugin(provider)
      let pluginFiber
      try {
        pluginFiber = await ctx.plugin(pluginModule)
        const signal = makeSignal()
        assert.deepEqual(await ctx.desktopFiles.open({ path: '/tmp/dsh fix test/lifecycle.txt' }, signal), { opened: true })
        assert.equal(fallbackCalls.length, 0)
        assert.deepEqual(JSON.parse(readFileSync(logPath, 'utf8')), ['open', '/tmp/dsh fix test/lifecycle.txt'])
        await pluginFiber.dispose()
        pluginFiber = undefined
        assert.equal(service.open, original)
        assert.deepEqual(await ctx.desktopFiles.open({ path: '/tmp/dsh fix test/lifecycle.txt' }, signal), { opened: true })
        assert.equal(fallbackCalls.length, 1)
        pluginFiber = await ctx.plugin(pluginModule)
        assert.deepEqual(await ctx.desktopFiles.open({ path: '/tmp/dsh fix test/lifecycle-reloaded.txt' }, signal), { opened: true })
        assert.equal(fallbackCalls.length, 1)
        assert.deepEqual(JSON.parse(readFileSync(logPath, 'utf8')), ['open', '/tmp/dsh fix test/lifecycle-reloaded.txt'])
      } finally {
        if (pluginFiber !== undefined) await pluginFiber.dispose()
        await providerFiber.dispose()
      }
      assert.equal(service.open, original)
    })
  })
})
