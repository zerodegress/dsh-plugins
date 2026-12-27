import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { SectaryService } from './host/core.js';
import { SectaryError } from './host/errors.js';
export { SectaryError };
export { SectaryService };
export type { SectaryConfig } from './host/core.js';
export { EventHub } from './host/events.js';
export { SoulStore, DEFAULT_SOUL } from './host/soul.js';
export { handleRpc, dispatchOperation, boundaryError, mountApiRoute, handleApiRequest } from './host/ops.js';
export declare const name = "sectary";
export declare const inject: string[];
export interface Config {
    eventBufferSize?: number;
    maxPollTimeoutMs?: number;
}
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    eventBufferSize: z<number, number, "defined">;
    maxPollTimeoutMs: z<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    eventBufferSize: z<number, number, "defined">;
    maxPollTimeoutMs: z<number, number, "defined">;
}>>, "plain">;
export declare function apply(ctx: Context, config?: Config): Promise<void>;
declare module '@deepseek-ai/cordis' {
    interface Context {
        sectary: SectaryService;
    }
}
//# sourceMappingURL=index.d.ts.map