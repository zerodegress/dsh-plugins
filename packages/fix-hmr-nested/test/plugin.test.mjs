import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import http from 'node:http'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import Hmr from '@deepseek-ai/dsh-hmr'
import * as plugin from '../lib/index.js'

const NESTED_MESSAGE = 'HMR transactions cannot be nested'

async function createHost() {
  const root = new Context()
  root.provide('loader', { internal: {} })
  const ctx = root.extend({ baseUrl: 'file:///tmp/' })
  const hmr = new Hmr(ctx, { root: [], debounce: 0, ignored: [] })
  return { root, ctx, hmr }
}

test('rejects a true nested transaction while the transaction is active', async () => {
  const { ctx, hmr } = await createHost()
  const fiber = await ctx.plugin(plugin)
  try {
    const nested = await hmr.runExclusive(async () => {
      assert.equal(hmr.executing.getStore(), true)
      assert.equal(ctx.hmr.executing.getStore(), true)
      return hmr.runExclusive(async () => 'never').then(() => undefined, error => error)
    })
    assert.ok(nested instanceof Error)
    assert.equal(nested.message, NESTED_MESSAGE)
    const proxied = await hmr.runExclusive(async () => {
      return ctx.hmr.runExclusive(async () => 'never').then(() => undefined, error => error)
    })
    assert.ok(proxied instanceof Error)
    assert.equal(proxied.message, NESTED_MESSAGE)
    assert.equal(await hmr.runExclusive(async () => 'after-nested'), 'after-nested')
  } finally {
    await fiber.dispose()
  }
})

test('allows snapshot and timer callbacks inherited from a completed transaction', async () => {
  const { ctx, hmr } = await createHost()
  const fiber = await ctx.plugin(plugin)
  try {
    let snapshot
    let timerResult
    await hmr.runExclusive(async () => {
      snapshot = AsyncLocalStorage.snapshot()
      timerResult = new Promise((resolve, reject) => {
        setTimeout(() => {
          const inherited = hmr.executing.getStore()
          hmr.runExclusive(async () => {
            return { inherited, value: 'timer-ok' }
          }).then(resolve, reject)
        }, 20)
      })
      return 'original'
    })
    assert.equal(typeof snapshot, 'function')
    const fromSnapshot = await snapshot(() => {
      assert.equal(hmr.executing.getStore(), undefined)
      return hmr.runExclusive(async () => {
        return 'snapshot-ok'
      })
    })
    assert.equal(fromSnapshot, 'snapshot-ok')
    const result = await timerResult
    assert.equal(result.inherited, undefined)
    assert.equal(result.value, 'timer-ok')
    assert.equal(await hmr.runExclusive(async () => 'next'), 'next')
  } finally {
    await fiber.dispose()
  }
})

test('allows callbacks inherited from a failed transaction and keeps the queue usable', async () => {
  const { ctx, hmr } = await createHost()
  const fiber = await ctx.plugin(plugin)
  try {
    let snapshot
    await assert.rejects(hmr.runExclusive(async () => {
      snapshot = AsyncLocalStorage.snapshot()
      assert.equal(hmr.executing.getStore(), true)
      throw new Error('operation failed')
    }), /operation failed/u)
    assert.equal(hmr.executing.getStore(), undefined)
    const recovered = await snapshot(() => hmr.runExclusive(async () => {
      return 'snapshot-after-error'
    }))
    assert.equal(recovered, 'snapshot-after-error')
    assert.equal(await hmr.runExclusive(async () => 'queued-after-error'), 'queued-after-error')
    await assert.rejects(hmr.runExclusive(async () => {
      throw new Error('second failure')
    }), /second failure/u)
    assert.equal(await hmr.runExclusive(async () => 'still-usable'), 'still-usable')
  } finally {
    await fiber.dispose()
  }
})

test('preserves the executing.getStore() checks inside Hmr', async () => {
  const { ctx, hmr } = await createHost()
  const fiber = await ctx.plugin(plugin)
  try {
    let snapshot
    await hmr.runExclusive(async () => {
      snapshot = AsyncLocalStorage.snapshot()
      assert.equal(hmr.executing.getStore(), true)
      await assert.rejects(
        hmr.reconcileProfile(),
        /HMR profile reconciliation requires profileContext/u,
      )
    })
    await assert.rejects(
      snapshot(() => hmr.reconcileProfile()),
      /HMR profile reconciliation must run inside runExclusive/u,
    )
    let timerCheck
    await hmr.runExclusive(async () => {
      timerCheck = new Promise(resolve => setTimeout(() => resolve(hmr.executing.getStore()), 10))
    })
    assert.equal(await timerCheck, undefined)
  } finally {
    await fiber.dispose()
  }
})

test('restores the original HMR properties and behavior on dispose', async () => {
  const { ctx, hmr } = await createHost()
  const originalExecuting = hmr.executing
  const originalRunExclusive = hmr.runExclusive
  const fiber = await ctx.plugin(plugin)
  assert.notEqual(hmr.executing, originalExecuting)
  assert.notEqual(hmr.runExclusive, originalRunExclusive)
  const patchedSnapshot = await hmr.runExclusive(async () => AsyncLocalStorage.snapshot())
  assert.equal(await patchedSnapshot(() => hmr.runExclusive(async () => 'patched')), 'patched')
  await fiber.dispose()
  assert.equal(hmr.executing, originalExecuting)
  assert.equal(hmr.runExclusive, originalRunExclusive)
  assert.equal(Object.hasOwn(hmr, 'runExclusive'), false)
  const staleSnapshot = await hmr.runExclusive(async () => AsyncLocalStorage.snapshot())
  await assert.rejects(
    staleSnapshot(() => hmr.runExclusive(async () => 'never')),
    error => error instanceof Error && error.message === NESTED_MESSAGE,
  )
  const trueNested = await hmr.runExclusive(async () => {
    return hmr.runExclusive(async () => 'never').then(() => undefined, error => error)
  })
  assert.ok(trueNested instanceof Error)
  assert.equal(trueNested.message, NESTED_MESSAGE)
})

test('applies once for duplicate plugins and restores after the last disposal', async () => {
  const { ctx, hmr } = await createHost()
  const originalExecuting = hmr.executing
  const first = await ctx.plugin(plugin)
  const patchedExecuting = hmr.executing
  const patchedRunExclusive = hmr.runExclusive
  const second = await ctx.plugin(plugin)
  assert.equal(hmr.executing, patchedExecuting)
  assert.equal(hmr.runExclusive, patchedRunExclusive)
  await first.dispose()
  assert.equal(hmr.executing, patchedExecuting)
  const snapshot = await hmr.runExclusive(async () => AsyncLocalStorage.snapshot())
  assert.equal(await snapshot(() => hmr.runExclusive(async () => 'still-patched')), 'still-patched')
  await second.dispose()
  assert.equal(hmr.executing, originalExecuting)
  assert.equal(Object.hasOwn(hmr, 'runExclusive'), false)
})
test('allows HTTP request callbacks created in a completed transaction to run HMR', async () => {
  const { ctx, hmr } = await createHost()
  const fiber = await ctx.plugin(plugin)
  let server
  try {
    const port = await hmr.runExclusive(async () => {
      server = http.createServer((req, res) => {
        ctx.hmr.runExclusive(async () => {
          return 'http-ok'
        }).then(value => res.end(value), error => {
          res.statusCode = 500
          res.end(error instanceof Error ? error.message : String(error))
        })
      })
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', resolve)
      })
      const address = server.address()
      assert.ok(address && typeof address === 'object')
      return address.port
    })
    const response = await new Promise((resolve, reject) => {
      const request = http.get({ hostname: '127.0.0.1', port, path: '/' }, res => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode, body }))
      })
      request.on('error', reject)
    })
    assert.deepEqual(response, { status: 200, body: 'http-ok' })
  } finally {
    if (server !== undefined) await new Promise(resolve => server.close(resolve))
    await fiber.dispose()
  }
})
