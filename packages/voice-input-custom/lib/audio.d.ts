import type { ResponseFormat } from './config.js';
/**
 * Validate a canonical 16 kHz mono PCM16 WAV recording against plugin limits.
 */
export declare function recordingSeconds(audio: Uint8Array, maxDurationSeconds: number, maxRequestBytes: number): number;
export interface MultipartField {
    readonly name: string;
    readonly value: string;
}
export interface MultipartBody {
    readonly body: Uint8Array<ArrayBuffer>;
    readonly contentType: string;
}
export interface TranscriptionMultipartOptions {
    readonly model: string;
    readonly responseFormat: ResponseFormat;
    readonly language?: string;
    readonly prompt?: string;
    readonly temperature?: number;
}
/**
 * Encode an OpenAI `/v1/audio/transcriptions` multipart/form-data body as raw bytes.
 * Raw bytes avoid undici's `FormData` pump producing unhandled rejections when aborted before upload reads complete.
 */
export declare function buildTranscriptionMultipart(audio: Uint8Array, options: TranscriptionMultipartOptions): MultipartBody;
//# sourceMappingURL=audio.d.ts.map