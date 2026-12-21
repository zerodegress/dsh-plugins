import type { SpeechFailureCode } from '@deepseek-ai/dsh-experimental-speech-to-text';
import type { ResponseFormat } from './config.js';
export interface AttemptRequest {
    readonly endpoint: string;
    readonly body: Uint8Array<ArrayBuffer>;
    readonly contentType: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly responseFormat: ResponseFormat;
    readonly timeoutMs: number;
    readonly maxResponseBytes: number;
}
export type AttemptOutcome = {
    readonly kind: 'text';
    readonly text: string;
    readonly durationSeconds: number | undefined;
} | {
    readonly kind: 'failed';
    readonly code: SpeechFailureCode;
    readonly diagnostic: string;
};
/**
 * Send one transcription request to an OpenAI-compatible `/audio/transcriptions` endpoint.
 */
export declare function attemptTranscription(request: AttemptRequest, signal: AbortSignal): Promise<AttemptOutcome>;
//# sourceMappingURL=request.d.ts.map