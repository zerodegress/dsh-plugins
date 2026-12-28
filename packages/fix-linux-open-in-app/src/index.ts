import type { Context } from '@deepseek-ai/cordis'
import {
  interceptDesktopFiles, runNativeCommand,
  type DesktopFilesService,
} from './interceptor.js'

export * from './interceptor.js'

export const name = 'fix-linux-open-in-app'
export const inject = ['desktopFiles']

export function apply(ctx: Context): void {
  const service = ctx.get('desktopFiles') as DesktopFilesService | undefined
  if (service === undefined) return
  const restore = interceptDesktopFiles(service, { run: runNativeCommand })
  if (restore === undefined) return
  ctx.effect(() => restore, 'fix-linux-open-in-app: gio default open')
}
