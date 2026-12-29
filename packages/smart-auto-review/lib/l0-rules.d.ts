export interface L0Call {
    readonly toolName: string;
    readonly arguments: unknown;
}
export interface L0Options {
    readonly allowTools: readonly string[];
    readonly allowToolPatterns: readonly string[];
    readonly allowBashPrefixes: readonly string[];
    readonly hardDenyPatterns: readonly string[];
    readonly extraHardDenyPatterns: readonly string[];
}
export interface HardDenyRule {
    readonly id: string;
    readonly description: string;
    readonly pattern: string;
}
export declare const BUILTIN_HARD_DENY_RULES: readonly HardDenyRule[];
export declare const BUILTIN_HARD_DENY_PATTERNS: readonly string[];
export declare const DEFAULT_ALLOW_TOOLS: readonly string[];
export declare const DEFAULT_ALLOW_TOOL_PATTERNS: readonly string[];
export declare const DEFAULT_ALLOW_BASH_PREFIXES: readonly string[];
export type L0Result = {
    readonly kind: 'deny';
    readonly layer: 'L0-hard-deny';
    readonly risk: 'high';
    readonly reason: string;
    readonly ruleId: string;
} | {
    readonly kind: 'allow';
    readonly layer: 'L0-allow';
    readonly risk: 'low';
    readonly reason: string;
} | {
    readonly kind: 'review';
    readonly layer: 'L1';
};
export interface L0Engine {
    evaluate(call: L0Call): L0Result;
    isSafeBashCommand(command: string): boolean;
}
export declare function createL0Engine(options: L0Options): L0Engine;
export declare function evaluateL0(call: L0Call, options: L0Options): L0Result;
//# sourceMappingURL=l0-rules.d.ts.map