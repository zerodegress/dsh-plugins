export type AuditLayer = 'L0-allow' | 'L0-hard-deny' | 'L1-reviewer' | 'L1-error';
export type AuditDecision = 'allow' | 'deny' | 'ask';
export interface AuditEntryInput {
    readonly time: string;
    readonly sessionId: string;
    readonly toolName: string;
    readonly layer: AuditLayer;
    readonly decision: AuditDecision;
    readonly risk: string;
    readonly reason: string;
    readonly latencyMs: number;
    readonly reviewerModel: string;
    readonly suggestion?: string;
    readonly errorKind?: string;
}
export interface AuditEntryRecord {
    readonly time: string;
    readonly sessionId: string;
    readonly toolName: string;
    readonly layer: AuditLayer;
    readonly decision: AuditDecision;
    readonly risk: string;
    readonly reason: string;
    readonly latencyMs: number;
    readonly reviewerModel: string;
    readonly suggestion?: string;
    readonly errorKind?: string;
}
export declare function resolveDefaultAuditLogPath(env?: NodeJS.ProcessEnv): string;
export declare function resolveAuditLogPath(configured: string | undefined, env?: NodeJS.ProcessEnv): string;
export declare function sanitizeAuditEntry(input: AuditEntryInput): AuditEntryRecord;
export declare class AuditLogger {
    private readonly target;
    private queue;
    constructor(target: string | undefined);
    get logPath(): string | undefined;
    append(input: AuditEntryInput): void;
    flush(): Promise<void>;
}
//# sourceMappingURL=audit-log.d.ts.map