/**
 * OpenAI-compatible speech-to-text provider for DeepSeek Harness experimental voice input.
 * Registers with `ctx.speechToText` and posts recordings to any `/v1/audio/transcriptions` endpoint.
 * @module @zerodegress/dsh-voice-input-custom
 */
import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.js';
export { Config, resolveEndpoint, resolveOptions } from './config.js';
export type { ProviderLocation, ResolvedOptions, ResponseFormat } from './config.js';
export { buildTranscriptionMultipart, recordingSeconds } from './audio.js';
export { attemptTranscription } from './request.js';
export declare const name = "voice-input-custom";
export declare const inject: string[];
export declare function apply(ctx: Context, config: Config): void;
//# sourceMappingURL=index.d.ts.map