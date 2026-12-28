import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { Context, Service } from '@deepseek-ai/cordis'
import * as plugin from '../lib/index.js'

const WORKSPACE = '/workspace'
const MOUNT_ROOT = '/tmp/.mount_dsh123'
const MOUNT_NODE = '/tmp/.mount_dsh123/usr/bin/node'

function defaultProfile(mode, workspaceRoot = WORKSPACE) {
  const profile = ['--ro-bind', '/', '/', '--dev', '/dev', '--unshare-pid', '--proc', '/proc', '--die-with-parent']
  if (mode === 'workspace-write') profile.push('--tmpfs', '/tmp', '--bind', workspaceRoot, workspaceRoot)
  return profile
}

function bwrapResult(mode, commandArgv, options = {}) {
  const runner = options.runner ?? ['bwrap']
  const profile = options.profile ?? defaultProfile(mode, options.workspaceRoot)
  return {
    argv: [...runner, ...profile, '--', ...commandArgv],
    enforcement: 'full',
    denialSignatures: ['read-only file system'],
    runnerFailureRules: [{ fatalSignatures: ['bwrap: '] }],
  }
}

function fixtureConfine(options = {}) {
  const calls = []
  const confine = async function (argv, policy, signal) {
    calls.push({ thisArg: this, argv, policy, signal })
    if (options.result !== undefined) return options.result(argv, policy, signal)
    return bwrapResult(policy.mode, argv, options)
  }
  confine.calls = calls
  return confine
}

async function withProcessEnv(overrides, run) {
  const originalExecPath = process.execPath
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
  const hadAppDir = Object.hasOwn(process.env, 'APPDIR')
  const originalAppDir = process.env.APPDIR
  if (overrides.execPath !== undefined) process.execPath = overrides.execPath
  if (overrides.appDir === undefined) delete process.env.APPDIR
  else process.env.APPDIR = overrides.appDir
  if (overrides.platform !== undefined) {
    Object.defineProperty(process, 'platform', { ...originalPlatform, value: overrides.platform })
  }
  try {
    return await run()
  } finally {
    process.execPath = originalExecPath
    if (hadAppDir) process.env.APPDIR = originalAppDir
    else delete process.env.APPDIR
    Object.defineProperty(process, 'platform', originalPlatform)
  }
}

function createFakeCtx(originalConfine, options = {}) {
  const sandbox = options.prototypeMethod
    ? Object.create({ confine: originalConfine })
    : { confine: originalConfine }
  const listeners = new Map()
  const effects = []
  const ctx = {
    sandbox,
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        const current = listeners.get(event) ?? []
        const index = current.indexOf(listener)
        if (index >= 0) current.splice(index, 1)
      }
    },
    effect(execute) {
      const dispose = execute()
      if (typeof dispose === 'function') effects.push(dispose)
      return () => {
        const index = effects.indexOf(dispose)
        if (index >= 0) effects.splice(index, 1)
      }
    },
    emitDispose() {
      for (const listener of [...(listeners.get('dispose') ?? [])]) listener()
    },
    disposeEffects() {
      for (const dispose of effects.splice(0)) dispose()
    },
  }
  return { ctx, sandbox }
}

describe('fix-bwrap-tmp-runtime plugin', { concurrency: false }, () => {
  it('declares sandbox injection and a schema default for extraRoBinds', () => {
    assert.deepEqual(plugin.inject, ['sandbox'])
    assert.equal(plugin.name, 'fix-bwrap-tmp-runtime')
    assert.deepEqual(plugin.Config({}), { extraRoBinds: [] })
    assert.deepEqual(plugin.Config({ extraRoBinds: ['/tmp/a'] }), { extraRoBinds: ['/tmp/a'] })
  })

  it('inserts an AppImage mount root ro-bind immediately after --tmpfs /tmp and before --', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original)
      plugin.apply(ctx, plugin.Config({}))
      const signal = new AbortController().signal
      const policy = { mode: 'workspace-write', workspaceRoot: WORKSPACE }
      const commandArgv = [MOUNT_NODE, '--version']
      const result = await sandbox.confine(commandArgv, policy, signal)
      const argv = result.argv
      const separator = argv.indexOf('--')
      const tmpfs = argv.findIndex((value, index) => value === '--tmpfs' && argv[index + 1] === '/tmp')
      assert.ok(separator > 0)
      assert.ok(tmpfs > 0)
      assert.deepEqual(
        argv.slice(tmpfs, tmpfs + 5),
        ['--tmpfs', '/tmp', '--ro-bind', MOUNT_ROOT, MOUNT_ROOT],
      )
      assert.ok(tmpfs + 5 < separator)
      assert.deepEqual(argv.slice(separator), ['--', ...commandArgv])
      assert.equal(argv.filter(value => value === MOUNT_ROOT).length, 2)
      assert.ok(argv.indexOf('--bind', tmpfs + 2) > tmpfs + 4)
      assert.equal(result.enforcement, 'full')
      assert.deepEqual(result.denialSignatures, ['read-only file system'])
      assert.deepEqual(result.runnerFailureRules, [{ fatalSignatures: ['bwrap: '] }])
      assert.equal(original.calls.length, 1)
      assert.equal(original.calls[0].argv, commandArgv)
      assert.equal(original.calls[0].policy, policy)
      assert.equal(original.calls[0].signal, signal)
    })
  })

  it('passes through unchanged for a non-/tmp execPath', async () => {
    await withProcessEnv({ execPath: '/usr/bin/node', appDir: undefined }, async () => {
      let returned
      const original = fixtureConfine({
        result: (argv, policy) => {
          returned = bwrapResult(policy.mode, argv)
          return returned
        },
      })
      const { ctx, sandbox } = createFakeCtx(original)
      plugin.apply(ctx, plugin.Config({}))
      const commandArgv = ['/usr/bin/node', '--version']
      const result = await sandbox.confine(commandArgv, { mode: 'workspace-write', workspaceRoot: WORKSPACE })
      assert.equal(result, returned)
      assert.deepEqual(result.argv, ['bwrap', ...defaultProfile('workspace-write'), '--', ...commandArgv])
    })
  })

  it('passes through unchanged for read-only and danger-full-access policies', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      for (const mode of ['read-only', 'danger-full-access']) {
        let returned
        const original = fixtureConfine({
          result: (argv) => {
            returned = bwrapResult('workspace-write', argv)
            return returned
          },
        })
        const { ctx, sandbox } = createFakeCtx(original)
        plugin.apply(ctx, plugin.Config({}))
        const result = await sandbox.confine([MOUNT_NODE], { mode, workspaceRoot: WORKSPACE })
        assert.equal(result, returned)
        assert.deepEqual(result.argv.slice(0, result.argv.indexOf('--')).includes(MOUNT_ROOT), false)
      }
    })
  })

  it('does not touch non-bwrap executables and matches bwrap by exact basename', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      for (const runner of [['/opt/landlock-run'], ['/usr/bin/bwrap-custom'], ['/usr/bin/bwrap2']]) {
        let returned
        const original = fixtureConfine({
          result: (argv, policy) => {
            returned = bwrapResult(policy.mode, argv, { runner, profile: defaultProfile(policy.mode) })
            return returned
          },
        })
        const { ctx, sandbox } = createFakeCtx(original)
        plugin.apply(ctx, plugin.Config({}))
        const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
        assert.equal(result, returned)
        assert.equal(result.argv.slice(0, result.argv.indexOf('--')).includes(MOUNT_ROOT), false)
      }
      const original = fixtureConfine({ runner: ['/usr/bin/bwrap'] })
      const { ctx, sandbox } = createFakeCtx(original)
      plugin.apply(ctx, plugin.Config({}))
      const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
      assert.ok(result.argv.includes('--ro-bind'))
      assert.equal(result.argv.filter(value => value === MOUNT_ROOT).length, 2)
    })
  })

  it('skips roots already present as --ro-bind or --bind before --', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      for (const existingOption of ['--ro-bind', '--bind']) {
        const profile = [
          ...defaultProfile('workspace-write'),
          existingOption,
          MOUNT_ROOT,
          MOUNT_ROOT,
        ]
        let returned
        const original = fixtureConfine({
          result: (argv, policy) => {
            returned = bwrapResult(policy.mode, argv, { profile })
            return returned
          },
        })
        const { ctx, sandbox } = createFakeCtx(original)
        plugin.apply(ctx, plugin.Config({}))
        const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
        assert.equal(result, returned)
        assert.equal(result.argv.filter(value => value === MOUNT_ROOT).length, 2)
      }
    })
  })

  it('inserts execPath, APPDIR, and extraRoBinds roots in order without duplicates', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: '/tmp/.mount_dsh123' }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original)
      plugin.apply(ctx, plugin.Config({
        extraRoBinds: ['/tmp/extra-runtime/', '/tmp/extra-runtime', '/opt/shared-runtime'],
      }))
      const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
      const argv = result.argv
      const tmpfs = argv.findIndex((value, index) => value === '--tmpfs' && argv[index + 1] === '/tmp')
      assert.deepEqual(argv.slice(tmpfs + 2, tmpfs + 11), [
        '--ro-bind', MOUNT_ROOT, MOUNT_ROOT,
        '--ro-bind', '/tmp/extra-runtime', '/tmp/extra-runtime',
        '--ro-bind', '/opt/shared-runtime', '/opt/shared-runtime',
      ])
    })
  })

  it('uses APPDIR and non-AppImage /tmp layouts to derive runtime roots', async () => {
    const cases = [
      { execPath: '/usr/bin/node', appDir: '/tmp/.mount_app456', expected: '/tmp/.mount_app456' },
      { execPath: '/tmp/runtime/bin/node', appDir: undefined, expected: '/tmp/runtime/bin' },
      { execPath: '/usr/bin/node', appDir: '/tmp/custom-runtime', expected: '/tmp/custom-runtime' },
    ]
    for (const testCase of cases) {
      await withProcessEnv({ execPath: testCase.execPath, appDir: testCase.appDir }, async () => {
        const original = fixtureConfine()
        const { ctx, sandbox } = createFakeCtx(original)
        plugin.apply(ctx, plugin.Config({}))
        const result = await sandbox.confine([testCase.execPath], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
        const argv = result.argv
        const tmpfs = argv.findIndex((value, index) => value === '--tmpfs' && argv[index + 1] === '/tmp')
        assert.deepEqual(
          argv.slice(tmpfs + 2, tmpfs + 5),
          ['--ro-bind', testCase.expected, testCase.expected],
        )
      })
    }
  })

  it('resolves roots from explicit inputs and resolves symlinks', () => {
    assert.deepEqual(
      plugin.resolveReadOnlyRoots({ execPath: '/tmp/.mount_abc/usr/bin/node', appDir: '' }),
      ['/tmp/.mount_abc'],
    )
    assert.deepEqual(
      plugin.resolveReadOnlyRoots({ execPath: '/tmp/runtime/bin/node', appDir: '' }),
      ['/tmp/runtime/bin'],
    )
    assert.deepEqual(
      plugin.resolveReadOnlyRoots({ execPath: '/usr/bin/node', appDir: '/tmp/.mount_app' }),
      ['/tmp/.mount_app'],
    )
    assert.deepEqual(
      plugin.resolveReadOnlyRoots({
        execPath: '/usr/bin/node',
        appDir: '',
        extraRoBinds: ['/tmp/extra/', '/tmp/extra', '/opt/a'],
      }),
      ['/tmp/extra', '/opt/a'],
    )
    assert.deepEqual(plugin.resolveReadOnlyRoots({ execPath: '/tmp/../usr/bin/node', appDir: '' }), [])

    const root = mkdtempSync(path.join(tmpdir(), 'dsh-bwrap-test-'))
    try {
      const realDir = path.join(root, 'runtime', 'bin')
      mkdirSync(realDir, { recursive: true })
      const realNode = path.join(realDir, 'node')
      writeFileSync(realNode, '')
      const link = path.join(root, 'node-link')
      symlinkSync(realNode, link)
      assert.deepEqual(plugin.resolveReadOnlyRoots({ execPath: link, appDir: '' }), [realDir])
      const outsideLink = path.join(root, 'outside-link')
      symlinkSync(process.execPath, outsideLink)
      assert.deepEqual(plugin.resolveReadOnlyRoots({ execPath: outsideLink, appDir: '' }), [])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('restores the original prototype method and removes wrapper symbols after dispose', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original, { prototypeMethod: true })
      assert.equal(sandbox.confine, original)
      assert.equal(Object.hasOwn(sandbox, 'confine'), false)
      plugin.apply(ctx, plugin.Config({}))
      assert.notEqual(sandbox.confine, original)
      assert.equal(Object.hasOwn(sandbox, 'confine'), true)
      ctx.emitDispose()
      assert.equal(sandbox.confine, original)
      assert.equal(Object.hasOwn(sandbox, 'confine'), false)
      assert.equal(Object.getOwnPropertySymbols(sandbox).length, 0)
      ctx.disposeEffects()
      assert.equal(sandbox.confine, original)
    })
  })

  it('restores an originally own confine property and restores on effect cleanup alone', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original)
      const before = Object.getOwnPropertyDescriptor(sandbox, 'confine')
      plugin.apply(ctx, plugin.Config({}))
      assert.notEqual(sandbox.confine, original)
      ctx.disposeEffects()
      assert.equal(sandbox.confine, original)
      assert.deepEqual(Object.getOwnPropertyDescriptor(sandbox, 'confine'), before)
      assert.equal(Object.getOwnPropertySymbols(sandbox).length, 0)
    })
  })

  it('is idempotent across repeated apply and restores once all owners dispose', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original, { prototypeMethod: true })
      plugin.apply(ctx, plugin.Config({}))
      const firstWrapper = sandbox.confine
      plugin.apply(ctx, plugin.Config({}))
      assert.equal(sandbox.confine, firstWrapper)
      const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
      assert.equal(original.calls.length, 1)
      assert.equal(result.argv.filter(value => value === '--ro-bind').length, 2)
      ctx.emitDispose()
      assert.equal(sandbox.confine, original)
      assert.equal(Object.hasOwn(sandbox, 'confine'), false)
    })
  })

  it('does nothing when process.platform is not linux', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined, platform: 'darwin' }, async () => {
      const original = fixtureConfine()
      const { ctx, sandbox } = createFakeCtx(original)
      plugin.apply(ctx, plugin.Config({}))
      assert.equal(sandbox.confine, original)
      assert.equal(Object.getOwnPropertySymbols(sandbox).length, 0)
      const result = await sandbox.confine([MOUNT_NODE], { mode: 'workspace-write', workspaceRoot: WORKSPACE })
      assert.equal(result.argv.slice(0, result.argv.indexOf('--')).includes(MOUNT_ROOT), false)
    })
  })
})

class FakeSandbox extends Service {
  constructor(ctx) {
    super(ctx, 'sandbox')
    this.calls = []
  }

  async confine(argv, policy, signal) {
    this.calls.push({ argv, policy, signal })
    return bwrapResult(policy.mode, argv)
  }
}

describe('fix-bwrap-tmp-runtime with real Cordis lifecycle', { concurrency: false }, () => {
  it('wraps a sandbox service and restores it when the plugin fiber disposes', async () => {
    await withProcessEnv({ execPath: MOUNT_NODE, appDir: undefined }, async () => {
      const ctx = new Context()
      const provider = await ctx.plugin(FakeSandbox)
      const pluginFiber = await ctx.plugin(plugin, plugin.Config({}))
      try {
        const commandArgv = [MOUNT_NODE, '--version']
        const result = await ctx.sandbox.confine(commandArgv, { mode: 'workspace-write', workspaceRoot: WORKSPACE })
        const separator = result.argv.indexOf('--')
        const tmpfs = result.argv.findIndex((value, index) => value === '--tmpfs' && result.argv[index + 1] === '/tmp')
        assert.deepEqual(
          result.argv.slice(tmpfs, tmpfs + 5),
          ['--tmpfs', '/tmp', '--ro-bind', MOUNT_ROOT, MOUNT_ROOT],
        )
        assert.ok(tmpfs + 5 < separator)
        assert.equal(Object.hasOwn(ctx.sandbox, 'confine'), true)
        await pluginFiber.dispose()
        assert.equal(Object.hasOwn(ctx.sandbox, 'confine'), false)
        const after = await ctx.sandbox.confine(commandArgv, { mode: 'workspace-write', workspaceRoot: WORKSPACE })
        assert.equal(after.argv.slice(0, after.argv.indexOf('--')).includes(MOUNT_ROOT), false)
      } finally {
        await Promise.resolve(pluginFiber.dispose()).catch(() => {})
        await provider.dispose()
      }
    })
  })
})
