export declare class SectaryError extends Error {
    readonly code: string;
    readonly httpStatus: number;
    readonly details: Record<string, unknown>;
    constructor(code: string, message: string, httpStatus?: number, details?: Record<string, unknown>);
}
export declare function errorMessage(error: unknown): string;
export declare function toSectaryError(error: unknown): SectaryError;
//# sourceMappingURL=errors.d.ts.map