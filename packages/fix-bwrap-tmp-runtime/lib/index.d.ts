import z from '@deepseek-ai/schemastery';
import type { Context } from '@deepseek-ai/cordis';
declare module '@deepseek-ai/cordis' {
    interface Events {
        dispose(): void;
    }
}
export declare const name = "fix-bwrap-tmp-runtime";
export declare const inject: string[];
export interface Config {
    extraRoBinds: string[];
}
export declare const Config: z<Record<string, unknown>, Config>;
export interface RuntimeRootInput {
    readonly execPath?: string | undefined;
    readonly appDir?: string | undefined;
    readonly extraRoBinds?: readonly string[] | undefined;
}
export declare function resolveReadOnlyRoots(input?: RuntimeRootInput): string[];
export declare function addRuntimeReadOnlyBinds(argv: readonly string[], roots: readonly string[]): string[];
export declare function apply(ctx: Context, config?: Config): void;
//# sourceMappingURL=index.d.ts.map