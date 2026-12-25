import z from '@deepseek-ai/schemastery';
import type { SynthesisProviderId } from '@deepseek-ai/dsh-text-to-speech';
export type ProviderLocation = 'cloud' | 'host-local';
export type ResponseFormat = 'pcm' | 'wav';
export interface Config {
    providerId: string;
    displayName: string;
    location: ProviderLocation;
    baseUrl: string;
    endpointPath: string;
    apiKey: string;
    apiKeyEnv: string;
    model: string;
    voices: string[];
    responseFormat: ResponseFormat;
    sampleRate: number;
    speed?: number | undefined;
    instructions?: string | undefined;
    headers: Record<string, string>;
    timeoutMs: number;
    maxCharacters: number;
    maxResponseBytes: number;
}
export declare const Config: z<Record<string, unknown>, Config>;
export interface ResolvedOptions {
    readonly providerId: SynthesisProviderId;
    readonly displayName: string;
    readonly location: ProviderLocation;
    readonly endpoint: string | undefined;
    readonly configError: string | undefined;
    readonly apiKey: string | undefined;
    readonly model: string;
    readonly voices: readonly string[];
    readonly responseFormat: ResponseFormat;
    readonly sampleRate: number;
    readonly speed: number | undefined;
    readonly instructions: string | undefined;
    readonly headers: Readonly<Record<string, string>>;
    readonly timeoutMs: number;
    readonly maxCharacters: number;
    readonly maxResponseBytes: number;
}
/**
 * Resolve an OpenAI-compatible speech endpoint from `baseUrl` and `endpointPath`, accepting a base or full URL.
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