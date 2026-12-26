import z from "@deepseek-ai/schemastery";
export declare const PROVIDER_ID = "system-one";
export declare const MODEL_ID = "system-one";
export declare const ENDPOINT_PATH = "/v1/systemone";
export declare const DEFAULT_BASE_URL = "https://api.typesafe.ai";
export declare const DEFAULT_API_KEY_ENV = "DSH_SYSTEM_ONE_API_KEY";
export declare const DEFAULT_BASE_URL_ENV = "DSH_SYSTEM_ONE_BASE_URL";
export declare const DEFAULT_MODEL_ENV = "DSH_SYSTEM_ONE_MODEL";
export declare const DEFAULT_TIMEOUT_MS = 60000;
export declare const DEFAULT_MAX_RESPONSE_BYTES = 1048576;
export declare const DEFAULT_ALLOW_THRESHOLD = 0.9;
export declare const DEFAULT_DENY_THRESHOLD = 0.5;
export interface Config {
    baseUrl: string;
    apiKey: string;
    apiKeyEnv: string;
    model: string;
    headers: Record<string, string>;
    timeoutMs: number;
    maxResponseBytes: number;
    longContext: boolean;
    advertiseModel: boolean;
    allowThreshold: number;
    denyThreshold: number;
}
export declare const Config: z<Record<string, unknown>, Config>;
export interface ResolvedOptions {
    endpoint: string | undefined;
    configError: string | undefined;
    apiKey: string | undefined;
    upstreamModel: string | undefined;
    headers: Readonly<Record<string, string>>;
    timeoutMs: number;
    maxResponseBytes: number;
    longContext: boolean;
    advertiseModel: boolean;
    allowThreshold: number;
    denyThreshold: number;
}
export declare function resolveEndpoint(baseUrl: string): {
    endpoint?: string;
    error?: string;
};
export declare function filterCustomHeaders(headers: Readonly<Record<string, string>>): Readonly<Record<string, string>>;
export declare function resolveOptions(config: Config, env?: NodeJS.ProcessEnv): ResolvedOptions;
//# sourceMappingURL=config.d.ts.map