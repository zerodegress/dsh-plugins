import z from '@deepseek-ai/schemastery';
import type { SpeechProviderId } from '@deepseek-ai/dsh-experimental-speech-to-text';
export type ResponseFormat = 'json' | 'verbose_json' | 'text';
export type ProviderLocation = 'cloud' | 'host-local';
export interface Config {
    providerId: string;
    displayName: string;
    location: ProviderLocation;
    baseUrl: string;
    endpointPath: string;
    apiKey: string;
    apiKeyEnv: string;
    model: string;
    language: string;
    languages: string[];
    prompt: string;
    responseFormat: ResponseFormat;
    temperature?: number | undefined;
    headers: Record<string, string>;
    timeoutMs: number;
    maxRequestBytes: number;
    maxDurationSeconds: number;
    maxResponseBytes: number;
}
export declare const Config: z<Record<string, unknown>, Config>;
export interface ResolvedOptions {
    readonly providerId: SpeechProviderId;
    readonly displayName: string;
    readonly location: ProviderLocation;
    readonly endpoint: string | undefined;
    readonly configError: string | undefined;
    readonly apiKey: string | undefined;
    readonly model: string;
    readonly forcedLanguage: string | undefined;
    readonly languages: readonly string[];
    readonly prompt: string | undefined;
    readonly responseFormat: ResponseFormat;
    readonly temperature: number | undefined;
    readonly headers: Readonly<Record<string, string>>;
    readonly timeoutMs: number;
    readonly maxRequestBytes: number;
    readonly maxDurationSeconds: number;
    readonly maxResponseBytes: number;
}
/**
 * Resolve an OpenAI-compatible transcription endpoint from `baseUrl` and `endpointPath`.
 * Accepts either a base URL (e.g. `https://api.openai.com/v1` or `http://localhost:8000/v1`)
 * or a full endpoint already ending with `endpointPath`.
 */
export declare function resolveEndpoint(baseUrl: string, endpointPath: string): {
    endpoint?: string;
    error?: string;
};
/**
 * Normalize plugin config with optional environment fallbacks.
 */
export declare function resolveOptions(config: Config, env?: NodeJS.ProcessEnv): ResolvedOptions;
//# sourceMappingURL=config.d.ts.map