import { SpeechTranscriptionError, } from '@deepseek-ai/dsh-experimental-speech-to-text';
import { buildTranscriptionMultipart, recordingSeconds } from './audio.js';
import { Config, resolveOptions } from './config.js';
import { attemptTranscription } from './request.js';
export { Config, resolveEndpoint, resolveOptions } from './config.js';
export { buildTranscriptionMultipart, recordingSeconds } from './audio.js';
export { attemptTranscription } from './request.js';
export const name = 'voice-input-custom';
export const inject = ['speechToText'];
const LOG_TAG = '[voice-input-custom]';
function staticPreparation(state) {
    return {
        snapshot: () => state,
        subscribe: () => () => { },
        prepare: () => { },
        cancel: async () => { },
    };
}
function buildHeaders(options) {
    const headers = { ...options.headers };
    const hasAuthHeader = Object.keys(headers).some(key => key.toLowerCase() === 'authorization');
    if (!hasAuthHeader && options.apiKey !== undefined) {
        headers.authorization = `Bearer ${options.apiKey}`;
    }
    return headers;
}
async function transcribe(options, input, signal) {
    if (options.endpoint === undefined) {
        throw new SpeechTranscriptionError('service-unavailable', options.configError ?? 'Custom ASR endpoint is not configured');
    }
    const started = performance.now();
    const seconds = recordingSeconds(input.audio, options.maxDurationSeconds, options.maxRequestBytes);
    const language = options.forcedLanguage ?? input.language;
    const multipartOptions = {
        model: options.model,
        responseFormat: options.responseFormat,
        ...(language !== 'auto' ? { language } : {}),
        ...(options.prompt !== undefined ? { prompt: options.prompt } : {}),
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    };
    const { body, contentType } = buildTranscriptionMultipart(input.audio, multipartOptions);
    const outcome = await attemptTranscription({
        endpoint: options.endpoint,
        body,
        contentType,
        headers: buildHeaders(options),
        responseFormat: options.responseFormat,
        timeoutMs: options.timeoutMs,
        maxResponseBytes: options.maxResponseBytes,
    }, signal);
    if (outcome.kind === 'text') {
        return {
            text: outcome.text,
            audioSeconds: outcome.durationSeconds ?? seconds,
            inferenceSeconds: (performance.now() - started) / 1000,
        };
    }
    const endpointPath = new URL(options.endpoint).pathname;
    console.error(LOG_TAG, `${endpointPath} failed (${outcome.code}): ${outcome.diagnostic}`);
    throw new SpeechTranscriptionError(outcome.code, `Custom ASR failed: ${outcome.diagnostic}`);
}
export function apply(ctx, config) {
    const options = resolveOptions(config);
    const readiness = options.endpoint === undefined
        ? { phase: 'failed', message: options.configError ?? 'Custom ASR baseUrl is not configured.' }
        : { phase: 'ready' };
    ctx.effect(() => ctx.speechToText.register({
        info: {
            id: options.providerId,
            name: options.displayName,
            location: options.location,
            languages: options.languages,
        },
        preparation: staticPreparation(readiness),
        transcribe: async (input, signal) => await transcribe(options, input, signal),
    }), 'voice-input-custom: provider');
}
//# sourceMappingURL=index.js.map