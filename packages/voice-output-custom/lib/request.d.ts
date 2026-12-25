import { type SynthesisInput } from '@deepseek-ai/dsh-text-to-speech';
import type { ResolvedOptions } from './config.js';
/**
 * Stream one synthesis request to the configured OpenAI-compatible speech endpoint as s16le mono PCM.
 */
export declare function synthesizeSpeech(options: ResolvedOptions, input: SynthesisInput, caller: AbortSignal): AsyncGenerator<Uint8Array<ArrayBufferLike>, void, unknown>;
//# sourceMappingURL=request.d.ts.map