import type { Context } from '@deepseek-ai/cordis';
import { type SectaryRpcOperation, type SectaryRpcRequest, type SectaryRpcResponse } from '../shared.js';
import type { SectaryService } from './core.js';
export interface RpcPeer {
    readonly principal: {
        readonly kind: string;
    };
}
export declare function isRpcOperation(value: string): value is SectaryRpcOperation;
export declare function operationScope(operation: SectaryRpcOperation): 'read' | 'write';
export declare function dispatchOperation(service: SectaryService, operation: SectaryRpcOperation, input: unknown, signal?: AbortSignal): Promise<unknown>;
export interface BoundaryError {
    readonly code: string;
    readonly message: string;
    readonly httpStatus: number;
    readonly details: Record<string, unknown>;
}
export declare function boundaryError(error: unknown): BoundaryError;
export declare function handleRpc(service: SectaryService, endpoint: string, payload: unknown, signal: AbortSignal, peer: RpcPeer): Promise<{
    readonly ok: true;
    readonly value: unknown;
} | {
    readonly ok: false;
    readonly error: {
        readonly code: string;
        readonly message: string;
        readonly details: object;
    };
}>;
export declare function mountApiRoute(ctx: Context, service: SectaryService): () => void;
export declare function handleApiRequest(service: SectaryService, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void>;
export type { SectaryRpcRequest, SectaryRpcResponse };
//# sourceMappingURL=ops.d.ts.map