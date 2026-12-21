import z from '@deepseek-ai/schemastery';
const DEFAULT_LANGUAGES = ['auto', 'zh', 'en', 'yue', 'ja', 'ko', 'fr', 'de', 'es', 'ru'];
const MAX_TIMER_DELAY_MS = 2_147_483_647;
const DEFAULT_ENDPOINT_PATH = '/audio/transcriptions';
const DEFAULT_ENV_BASE_URL = 'DSH_VOICE_ASR_BASE_URL';
const DEFAULT_ENV_API_KEY = 'DSH_VOICE_ASR_API_KEY';
const DEFAULT_ENV_MODEL = 'DSH_VOICE_ASR_MODEL';
export const Config = z.object({
    providerId: z.string().min(1).default('openai-compatible-asr'),
    displayName: z.string().min(1).default('Custom ASR (OpenAI)'),
    location: z.union(['cloud', 'host-local']).default('cloud'),
    baseUrl: z.string().default(''),
    endpointPath: z.string().min(1).default(DEFAULT_ENDPOINT_PATH),
    apiKey: z.string().default(''),
    apiKeyEnv: z.string().default(DEFAULT_ENV_API_KEY),
    model: z.string().min(1).default('whisper-1'),
    language: z.string().default(''),
    languages: z.array(z.string().min(1)).default([...DEFAULT_LANGUAGES]),
    prompt: z.string().default(''),
    responseFormat: z.union(['json', 'verbose_json', 'text']).default('json'),
    temperature: z.number().min(0).max(1),
    headers: z.dict(z.string()).default({}),
    timeoutMs: z.natural().min(1).max(MAX_TIMER_DELAY_MS).default(30_000),
    maxRequestBytes: z.natural().min(1).default(25 * 1024 * 1024),
    maxDurationSeconds: z.number().min(1).default(300),
    maxResponseBytes: z.natural().min(1).default(1024 * 1024),
});
function readEnv(env, key) {
    const trimmedKey = key.trim();
    if (trimmedKey === '')
        return undefined;
    const value = env[trimmedKey]?.trim();
    return value === '' ? undefined : value;
}
/**
 * Resolve an OpenAI-compatible transcription endpoint from `baseUrl` and `endpointPath`.
 * Accepts either a base URL (e.g. `https://api.openai.com/v1` or `http://localhost:8000/v1`)
 * or a full endpoint already ending with `endpointPath`.
 */
export function resolveEndpoint(baseUrl, endpointPath) {
    const rawBase = baseUrl.trim();
    if (rawBase === '') {
        return { error: `Custom ASR baseUrl is not configured. Set baseUrl in plugin settings or ${DEFAULT_ENV_BASE_URL}.` };
    }
    let parsed;
    try {
        parsed = new URL(rawBase);
    }
    catch {
        return { error: 'Custom ASR baseUrl must be a valid http:// or https:// URL.' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { error: 'Custom ASR baseUrl must use http:// or https://.' };
    }
    if (parsed.username !== '' || parsed.password !== '') {
        return { error: 'Custom ASR baseUrl must not embed credentials; use apiKey or apiKeyEnv instead.' };
    }
    const normalizedPath = endpointPath.trim().startsWith('/') ? endpointPath.trim() : `/${endpointPath.trim()}`;
    const basePath = parsed.pathname.replace(/\/+$/u, '');
    if (basePath.endsWith(normalizedPath)) {
        parsed.pathname = basePath;
    }
    else {
        parsed.pathname = `${basePath}${normalizedPath}`;
    }
    return { endpoint: parsed.href };
}
/**
 * Normalize plugin config with optional environment fallbacks.
 */
export function resolveOptions(config, env = process.env) {
    const rawBaseUrl = config.baseUrl.trim() || readEnv(env, DEFAULT_ENV_BASE_URL) || '';
    const { endpoint, error: configError } = resolveEndpoint(rawBaseUrl, config.endpointPath);
    const apiKey = config.apiKey.trim() || readEnv(env, config.apiKeyEnv);
    const model = (config.model === 'whisper-1' ? readEnv(env, DEFAULT_ENV_MODEL) : undefined) ?? config.model.trim();
    const forcedLanguage = config.language.trim() || undefined;
    const uniqueLanguages = [...new Set(['auto', ...config.languages.map(lang => lang.trim()).filter(lang => lang !== '')])];
    const prompt = config.prompt.trim() || undefined;
    const headers = {};
    for (const [key, value] of Object.entries(config.headers)) {
        const trimmed = key.trim();
        if (trimmed !== '' && trimmed.toLowerCase() !== 'content-type') {
            headers[trimmed] = value;
        }
    }
    return {
        providerId: config.providerId.trim(),
        displayName: config.displayName.trim(),
        location: config.location,
        endpoint,
        configError,
        apiKey,
        model,
        forcedLanguage,
        languages: uniqueLanguages,
        prompt,
        responseFormat: config.responseFormat,
        temperature: config.temperature,
        headers,
        timeoutMs: config.timeoutMs,
        maxRequestBytes: config.maxRequestBytes,
        maxDurationSeconds: config.maxDurationSeconds,
        maxResponseBytes: config.maxResponseBytes,
    };
}
//# sourceMappingURL=config.js.map