import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.js';
export * from './audit-log.js';
export * from './config.js';
export * from './context-builder.js';
export * from './feedback.js';
export * from './l0-rules.js';
export * from './redaction.js';
export * from './reviewer.js';
export * from './text.js';
export declare const name = "smart-auto-review";
export declare const inject: string[];
export declare function apply(ctx: Context, input?: Config): void;
//# sourceMappingURL=index.d.ts.map