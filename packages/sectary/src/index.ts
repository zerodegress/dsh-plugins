import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { SectaryService } from './host/core.js'
import { SectaryError } from './host/errors.js'

export { SectaryError }
export { SectaryService }
export type { SectaryConfig } from './host/core.js'
export { EventHub } from './host/events.js'
export { SoulStore, DEFAULT_SOUL } from './host/soul.js'
export { handleRpc, dispatchOperation, boundaryError, mountApiRoute, handleApiRequest } from './host/ops.js'

export const name = 'sectary'
export const inject = ['agents', 'sessions', 'storageDomain', 'webServer', 'connection', 'sessionController', 'schedule', 'workspaceRegistry', 'llm', 'agentDefaultModel', 'agentPresets']

export interface Config {
  eventBufferSize?: number
  maxPollTimeoutMs?: number
}

export const Config = z.object({
  eventBufferSize: z.natural().min(16).max(100_000).default(512),
  maxPollTimeoutMs: z.natural().min(0).max(600_000).default(30_000),
})

export function apply(ctx: Context, config: Config = {}): void {
  const service = new SectaryService(ctx, config)
  ctx.effect(() => async () => { await service.stop() }, 'sectary lifecycle')
  void service.start().catch((error: unknown) => {
    try { ctx.logger.warn(`sectary: initialization failed: ${error instanceof Error ? error.message : String(error)}`) } catch { return }
  })
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    sectary: SectaryService
  }
}
