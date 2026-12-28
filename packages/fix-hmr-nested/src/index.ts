import { AsyncLocalStorage } from 'node:async_hooks'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-hmr'

export const name = 'fix-hmr-nested'
export const inject = ['hmr']

interface Transaction {
  active: boolean
}

interface HmrExecuting {
  getStore(): boolean | undefined
  run<T>(store: boolean, callback: () => T): T
  exit<T>(callback: () => T): T
}

interface HmrTarget {
  executing: HmrExecuting
  runExclusive<T>(operation: () => Promise<T>): Promise<T>
}

type PatchHost = HmrTarget & Record<symbol, unknown>

interface PatchState {
  refs: number
  restore(): void
}

const PATCH_KEY = Symbol.for('zerodegress.dsh-fix-hmr-nested')

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (typeof value === 'object' || typeof value === 'function')
    && value !== null
    && typeof (value as { then?: unknown }).then === 'function'
}

class ExecutingStoreAdapter implements HmrExecuting {
  private readonly storage = new AsyncLocalStorage<Transaction>()

  getStore(): boolean | undefined {
    return this.storage.getStore()?.active === true ? true : undefined
  }

  enter<T>(transaction: Transaction, callback: () => T): T {
    return this.storage.run(transaction, callback)
  }

  run<T>(store: boolean, callback: () => T): T {
    const transaction: Transaction = { active: store === true }
    return this.storage.run(transaction, () => {
      let result: T
      try {
        result = callback()
      } catch (error) {
        transaction.active = false
        throw error
      }
      if (isPromiseLike(result)) {
        return Promise.resolve(result).finally(() => {
          transaction.active = false
        }) as unknown as T
      }
      transaction.active = false
      return result
    })
  }

  exit<T>(callback: () => T): T {
    return this.storage.exit(callback)
  }
}

function ownValue(target: object, key: PropertyKey): unknown {
  return Object.getOwnPropertyDescriptor(target, key)?.value
}

function lookupMethod(target: object, key: PropertyKey): unknown {
  let cursor: object | null = target
  while (cursor !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(cursor, key)
    if (descriptor !== undefined) return descriptor.value
    cursor = Object.getPrototypeOf(cursor)
  }
  return undefined
}

function installPatch(target: PatchHost): PatchState {
  const executingDescriptor = Object.getOwnPropertyDescriptor(target, 'executing')
  const runExclusiveDescriptor = Object.getOwnPropertyDescriptor(target, 'runExclusive')
  const originalRunExclusive = (runExclusiveDescriptor?.value ?? lookupMethod(target, 'runExclusive')) as HmrTarget['runExclusive']
  if (typeof originalRunExclusive !== 'function') {
    throw new Error('HMR runExclusive is unavailable')
  }
  const adapter = new ExecutingStoreAdapter()
  const wrappedRunExclusive = function <T>(this: HmrTarget, operation: () => Promise<T>): Promise<T> {
    const execute = async (): Promise<T> => {
      const transaction: Transaction = { active: true }
      try {
        return await adapter.enter(transaction, operation)
      } finally {
        transaction.active = false
      }
    }
    return originalRunExclusive.call(this, execute) as Promise<T>
  }
  if (executingDescriptor !== undefined) {
    Object.defineProperty(target, 'executing', { ...executingDescriptor, value: adapter })
  } else {
    Object.defineProperty(target, 'executing', { value: adapter, writable: true, enumerable: true, configurable: true })
  }
  Object.defineProperty(target, 'runExclusive', { value: wrappedRunExclusive, writable: true, enumerable: true, configurable: true })
  return {
    refs: 0,
    restore(): void {
      restoreProperty(target, 'executing', executingDescriptor, adapter)
      restoreProperty(target, 'runExclusive', runExclusiveDescriptor, wrappedRunExclusive)
    },
  }
}

function restoreProperty(target: PatchHost, key: keyof HmrTarget, descriptor: PropertyDescriptor | undefined, replacement: unknown): void {
  const current = Object.getOwnPropertyDescriptor(target, key)
  if (current?.value !== replacement) return
  if (descriptor !== undefined) {
    Object.defineProperty(target, key, descriptor)
  } else {
    Reflect.deleteProperty(target, key)
  }
}

export function apply(ctx: Context): void {
  const target = ctx.hmr as unknown as PatchHost
  let state = ownValue(target, PATCH_KEY) as PatchState | undefined
  if (state === undefined) {
    state = installPatch(target)
    Object.defineProperty(target, PATCH_KEY, {
      value: state,
      writable: true,
      enumerable: false,
      configurable: true,
    })
  }
  state.refs += 1
  let released = false
  const release = (): void => {
    if (released) return
    released = true
    state.refs -= 1
    if (state.refs > 0) return
    state.restore()
    if (ownValue(target, PATCH_KEY) === state) Reflect.deleteProperty(target, PATCH_KEY)
  }
  ctx.on('dispose' as never, release)
  if (typeof ctx.effect === 'function') ctx.effect(() => release, 'fix-hmr-nested: restore HMR transaction guard')
}
