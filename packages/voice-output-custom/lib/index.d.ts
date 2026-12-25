/**
 * OpenAI-compatible speech-synthesis provider for DeepSeek Harness read-aloud.
 */
import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.js';
export { Config, resolveEndpoint, resolveOptions } from './config.js';
export type { ProviderLocation, ResolvedOptions, ResponseFormat } from './config.js';
export { decodeWavToPcm } from './wav.js';
export declare const name = "voice-output-custom";
export declare const inject: string[];
/**
 * Register the configured provider with the speech-synthesis registry.
 */
export declare function apply(ctx: Context, config: Config): void;
//# sourceMappingURL=index.d.ts.map