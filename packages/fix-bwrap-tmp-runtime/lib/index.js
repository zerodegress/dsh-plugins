import { realpathSync } from 'node:fs';
import path from 'node:path';
import z from '@deepseek-ai/schemastery';
export const name = 'fix-bwrap-tmp-runtime';
export const inject = ['sandbox'];
export const Config = z.object({
    extraRoBinds: z.array(z.string()).default([]),
});
const TMP_ROOT = '/tmp';
const BWRAP = 'bwrap';
const PATCH_SYMBOL = Symbol.for('@zerodegress/dsh-fix-bwrap-tmp-runtime:confine-patch');
function resolvePath(value) {
    const absolute = path.resolve(value);
    try {
        return realpathSync.native(absolute);
    }
    catch {
        return absolute;
    }
}
function isUnderTmp(value) {
    const relative = path.relative(TMP_ROOT, value);
    return relative !== ''
        && relative !== '..'
        && !relative.startsWith(`..${path.sep}`)
        && !path.isAbsolute(relative);
}
function appImageMountRoot(value) {
    if (!isUnderTmp(value))
        return undefined;
    const relative = path.relative(TMP_ROOT, value);
    const first = relative.split(path.sep)[0];
    if (first === undefined || !first.startsWith('.mount_'))
        return undefined;
    return path.join(TMP_ROOT, first);
}
function execPathRoot(execPath) {
    const trimmed = execPath?.trim() ?? '';
    if (trimmed === '')
        return undefined;
    const resolved = resolvePath(trimmed);
    if (!isUnderTmp(resolved))
        return undefined;
    const mount = appImageMountRoot(resolved);
    if (mount !== undefined)
        return mount;
    const dir = path.dirname(resolved);
    return dir === TMP_ROOT ? undefined : dir;
}
function appDirRoot(appDir) {
    const trimmed = appDir?.trim() ?? '';
    if (trimmed === '')
        return undefined;
    const resolved = resolvePath(trimmed);
    if (!isUnderTmp(resolved))
        return undefined;
    const mount = appImageMountRoot(resolved);
    if (mount !== undefined)
        return mount;
    return resolved === TMP_ROOT ? undefined : resolved;
}
function extraRoBindRoot(value) {
    if (typeof value !== 'string')
        return undefined;
    const trimmed = value.trim();
    if (trimmed === '')
        return undefined;
    return path.normalize(path.resolve(trimmed));
}
export function resolveReadOnlyRoots(input = {}) {
    const roots = [];
    const seen = new Set();
    const add = (root) => {
        if (root === undefined || root === '' || seen.has(root))
            return;
        seen.add(root);
        roots.push(root);
    };
    add(execPathRoot(input.execPath ?? process.execPath));
    add(appDirRoot(input.appDir ?? process.env.APPDIR));
    for (const value of input.extraRoBinds ?? [])
        add(extraRoBindRoot(value));
    return roots;
}
export function addRuntimeReadOnlyBinds(argv, roots) {
    if (roots.length === 0)
        return argv;
    const executable = argv[0];
    if (executable === undefined || path.basename(executable) !== BWRAP)
        return argv;
    const separator = argv.indexOf('--');
    if (separator === -1)
        return argv;
    let tmpfsIndex = -1;
    for (let index = 0; index + 1 < separator; index++) {
        if (argv[index] === '--tmpfs' && argv[index + 1] === TMP_ROOT)
            tmpfsIndex = index;
    }
    if (tmpfsIndex === -1)
        return argv;
    const existing = new Set();
    for (let index = 0; index + 2 < separator; index++) {
        const option = argv[index];
        if ((option === '--ro-bind' || option === '--bind') && argv[index + 1] === argv[index + 2]) {
            const target = argv[index + 1];
            if (target !== undefined)
                existing.add(target);
        }
    }
    const additions = [];
    for (const root of roots) {
        if (existing.has(root))
            continue;
        existing.add(root);
        additions.push('--ro-bind', root, root);
    }
    if (additions.length === 0)
        return argv;
    return [...argv.slice(0, tmpfsIndex + 2), ...additions, ...argv.slice(tmpfsIndex + 2)];
}
export function apply(ctx, config = { extraRoBinds: [] }) {
    if (process.platform !== 'linux')
        return;
    const sandbox = ctx.sandbox;
    if (sandbox === undefined || typeof sandbox.confine !== 'function')
        return;
    const owner = Symbol('fix-bwrap-tmp-runtime owner');
    const existingDescriptor = Object.getOwnPropertyDescriptor(sandbox, PATCH_SYMBOL);
    const existingState = existingDescriptor?.value;
    const currentConfine = Object.getOwnPropertyDescriptor(sandbox, 'confine');
    let state;
    if (existingState !== undefined && currentConfine?.value === existingState.wrapper) {
        state = existingState;
        state.owners.add(owner);
    }
    else {
        if (existingDescriptor !== undefined)
            Reflect.deleteProperty(sandbox, PATCH_SYMBOL);
        const original = sandbox.confine;
        const extraRoBinds = Array.isArray(config.extraRoBinds) ? [...config.extraRoBinds] : [];
        const wrapper = async function (argv, policy, signal) {
            const confined = await Reflect.apply(original, this, [argv, policy, signal]);
            if (policy.mode !== 'workspace-write')
                return confined;
            const roots = resolveReadOnlyRoots({ extraRoBinds });
            if (roots.length === 0)
                return confined;
            const nextArgv = addRuntimeReadOnlyBinds(confined.argv, roots);
            if (nextArgv === confined.argv)
                return confined;
            return { ...confined, argv: nextArgv };
        };
        state = {
            owners: new Set([owner]),
            wrapper,
            original,
            previousDescriptor: currentConfine,
        };
        Object.defineProperty(sandbox, 'confine', {
            value: wrapper,
            configurable: true,
            writable: true,
            enumerable: currentConfine?.enumerable ?? false,
        });
        Object.defineProperty(sandbox, PATCH_SYMBOL, {
            value: state,
            configurable: true,
            writable: true,
            enumerable: false,
        });
    }
    const restore = () => {
        state.owners.delete(owner);
        if (state.owners.size > 0)
            return;
        const liveDescriptor = Object.getOwnPropertyDescriptor(sandbox, PATCH_SYMBOL);
        if (liveDescriptor?.value !== state)
            return;
        Reflect.deleteProperty(sandbox, PATCH_SYMBOL);
        const confineDescriptor = Object.getOwnPropertyDescriptor(sandbox, 'confine');
        if (confineDescriptor?.value !== state.wrapper)
            return;
        if (state.previousDescriptor === undefined) {
            Reflect.deleteProperty(sandbox, 'confine');
        }
        else {
            Object.defineProperty(sandbox, 'confine', state.previousDescriptor);
        }
    };
    if (typeof ctx.on === 'function')
        ctx.on('dispose', restore);
    if (typeof ctx.effect === 'function')
        ctx.effect(() => restore, 'fix-bwrap-tmp-runtime: restore confine');
}
//# sourceMappingURL=index.js.map