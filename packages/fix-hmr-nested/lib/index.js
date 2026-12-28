import { AsyncLocalStorage } from 'node:async_hooks';
export const name = 'fix-hmr-nested';
export const inject = ['hmr'];
const PATCH_KEY = Symbol.for('zerodegress.dsh-fix-hmr-nested');
function isPromiseLike(value) {
    return (typeof value === 'object' || typeof value === 'function')
        && value !== null
        && typeof value.then === 'function';
}
class ExecutingStoreAdapter {
    storage = new AsyncLocalStorage();
    getStore() {
        return this.storage.getStore()?.active === true ? true : undefined;
    }
    enter(transaction, callback) {
        return this.storage.run(transaction, callback);
    }
    run(store, callback) {
        const transaction = { active: store === true };
        return this.storage.run(transaction, () => {
            let result;
            try {
                result = callback();
            }
            catch (error) {
                transaction.active = false;
                throw error;
            }
            if (isPromiseLike(result)) {
                return Promise.resolve(result).finally(() => {
                    transaction.active = false;
                });
            }
            transaction.active = false;
            return result;
        });
    }
    exit(callback) {
        return this.storage.exit(callback);
    }
}
function ownValue(target, key) {
    return Object.getOwnPropertyDescriptor(target, key)?.value;
}
function lookupMethod(target, key) {
    let cursor = target;
    while (cursor !== null) {
        const descriptor = Object.getOwnPropertyDescriptor(cursor, key);
        if (descriptor !== undefined)
            return descriptor.value;
        cursor = Object.getPrototypeOf(cursor);
    }
    return undefined;
}
function installPatch(target) {
    const executingDescriptor = Object.getOwnPropertyDescriptor(target, 'executing');
    const runExclusiveDescriptor = Object.getOwnPropertyDescriptor(target, 'runExclusive');
    const originalRunExclusive = (runExclusiveDescriptor?.value ?? lookupMethod(target, 'runExclusive'));
    if (typeof originalRunExclusive !== 'function') {
        throw new Error('HMR runExclusive is unavailable');
    }
    const adapter = new ExecutingStoreAdapter();
    const wrappedRunExclusive = function (operation) {
        const execute = async () => {
            const transaction = { active: true };
            try {
                return await adapter.enter(transaction, operation);
            }
            finally {
                transaction.active = false;
            }
        };
        return originalRunExclusive.call(this, execute);
    };
    if (executingDescriptor !== undefined) {
        Object.defineProperty(target, 'executing', { ...executingDescriptor, value: adapter });
    }
    else {
        Object.defineProperty(target, 'executing', { value: adapter, writable: true, enumerable: true, configurable: true });
    }
    Object.defineProperty(target, 'runExclusive', { value: wrappedRunExclusive, writable: true, enumerable: true, configurable: true });
    return {
        refs: 0,
        restore() {
            restoreProperty(target, 'executing', executingDescriptor, adapter);
            restoreProperty(target, 'runExclusive', runExclusiveDescriptor, wrappedRunExclusive);
        },
    };
}
function restoreProperty(target, key, descriptor, replacement) {
    const current = Object.getOwnPropertyDescriptor(target, key);
    if (current?.value !== replacement)
        return;
    if (descriptor !== undefined) {
        Object.defineProperty(target, key, descriptor);
    }
    else {
        Reflect.deleteProperty(target, key);
    }
}
export function apply(ctx) {
    const target = ctx.hmr;
    let state = ownValue(target, PATCH_KEY);
    if (state === undefined) {
        state = installPatch(target);
        Object.defineProperty(target, PATCH_KEY, {
            value: state,
            writable: true,
            enumerable: false,
            configurable: true,
        });
    }
    state.refs += 1;
    let released = false;
    const release = () => {
        if (released)
            return;
        released = true;
        state.refs -= 1;
        if (state.refs > 0)
            return;
        state.restore();
        if (ownValue(target, PATCH_KEY) === state)
            Reflect.deleteProperty(target, PATCH_KEY);
    };
    ctx.on('dispose', release);
    if (typeof ctx.effect === 'function')
        ctx.effect(() => release, 'fix-hmr-nested: restore HMR transaction guard');
}
//# sourceMappingURL=index.js.map