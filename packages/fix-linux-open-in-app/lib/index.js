import { interceptDesktopFiles, runNativeCommand, } from './interceptor.js';
export * from './interceptor.js';
export const name = 'fix-linux-open-in-app';
export const inject = ['desktopFiles'];
export function apply(ctx) {
    const service = ctx.get('desktopFiles');
    if (service === undefined)
        return;
    const restore = interceptDesktopFiles(service, { run: runNativeCommand });
    if (restore === undefined)
        return;
    ctx.effect(() => restore, 'fix-linux-open-in-app: gio default open');
}
//# sourceMappingURL=index.js.map