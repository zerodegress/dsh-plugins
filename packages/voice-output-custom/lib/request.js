import { SpeechSynthesisError } from '@deepseek-ai/dsh-text-to-speech';
import { decodeWavToPcm } from './wav.js';
const ERROR_BODY_LIMIT = 16 * 1024;
const MESSAGE_LIMIT = 200;
const STATUS_FAILURES = new Map([
    [400, 'text-rejected'],
    [401, 'api-key-invalid'],
    [402, 'quota-exceeded'],
    [403, 'api-key-invalid'],
    [404, 'service-unavailable'],
    [408, 'timeout'],
    [413, 'text-rejected'],
    [415, 'text-rejected'],
    [422, 'text-rejected'],
    [429, 'rate-limited'],
    [503, 'rate-limited'],
    [504, 'timeout'],
]);
const UNSUPPORTED_AUDIO_TYPES = new Set([
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/opus',
    'audio/aac',
    'audio/flac',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/webm',
]);
function describeError(error) {
    if (!(error instanceof Error))
        return String(error);
    const cause = error.cause instanceof Error ? error.cause.message : undefined;
    return cause === undefined ? error.message : `${error.message} (${cause})`;
}
function abortReason(signal) {
    const reason = signal.reason;
    if (reason !== undefined)
        return reason;
    const error = new Error('The operation was aborted');
    error.name = 'AbortError';
    return error;
}
function raceAbort(promise, signal, cancel) {
    if (signal.aborted) {
        promise.catch(() => { });
        cancel?.();
        return Promise.reject(abortReason(signal));
    }
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            signal.removeEventListener('abort', onAbort);
            promise.catch(() => { });
            cancel?.();
            reject(abortReason(signal));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(value => {
            signal.removeEventListener('abort', onAbort);
            resolve(value);
        }, error => {
            signal.removeEventListener('abort', onAbort);
            reject(error);
        });
    });
}
class IdleTimer {
    timeoutMs;
    controller = new AbortController();
    timer;
    expired = false;
    constructor(timeoutMs) {
        this.timeoutMs = timeoutMs;
        this.arm();
    }
    get signal() {
        return this.controller.signal;
    }
    get timedOut() {
        return this.expired;
    }
    arm() {
        this.pause();
        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.expired = true;
            this.controller.abort(new Error('Custom TTS idle timeout'));
        }, this.timeoutMs);
    }
    pause() {
        if (this.timer !== undefined) {
            clearTimeout(this.timer);
            this.timer = undefined;
        }
    }
    dispose() {
        this.pause();
    }
}
function timedOutError(idle) {
    return new SpeechSynthesisError('timeout', `Custom TTS request timed out after ${idle.timeoutMs} ms of inactivity.`);
}
async function* readChunksFrom(reader, caller, requestSignal, idle) {
    for (;;) {
        caller.throwIfAborted();
        idle.arm();
        const result = await raceAbort(reader.read(), requestSignal, () => {
            void reader.cancel().catch(() => { });
        }).catch((error) => {
            caller.throwIfAborted();
            if (idle.timedOut)
                throw timedOutError(idle);
            throw new SpeechSynthesisError('service-error', `Custom TTS response body could not be read: ${describeError(error)}`);
        });
        idle.pause();
        if (result.done)
            return;
        const chunk = result.value;
        if (chunk === undefined || chunk.byteLength === 0)
            continue;
        yield chunk;
    }
}
async function readTextBody(reader, caller, requestSignal, idle, limit) {
    if (reader === undefined)
        return '';
    const chunks = [];
    let total = 0;
    for await (const chunk of readChunksFrom(reader, caller, requestSignal, idle)) {
        const remaining = limit - total;
        if (remaining <= 0)
            break;
        const take = Math.min(chunk.byteLength, remaining);
        chunks.push(take === chunk.byteLength ? chunk : chunk.subarray(0, take));
        total += take;
        if (total >= limit)
            break;
    }
    return Buffer.concat(chunks).toString('utf8');
}
function mediaTypeOf(header) {
    if (header === null)
        return '';
    const [first] = header.split(';', 1);
    return (first ?? '').trim().toLowerCase();
}
function isJsonMediaType(mediaType) {
    return mediaType === 'application/json' || mediaType.endsWith('+json');
}
function extractJsonErrorMessage(body) {
    let json;
    try {
        json = JSON.parse(body);
    }
    catch {
        return undefined;
    }
    if (typeof json !== 'object' || json === null)
        return undefined;
    const record = json;
    const error = record.error;
    if (typeof error === 'object' && error !== null) {
        const message = error.message;
        if (typeof message === 'string' && message.trim() !== '')
            return message.slice(0, MESSAGE_LIMIT);
    }
    if (typeof error === 'string' && error.trim() !== '')
        return error.slice(0, MESSAGE_LIMIT);
    if (typeof record.message === 'string' && record.message.trim() !== '')
        return record.message.slice(0, MESSAGE_LIMIT);
    if (typeof record.detail === 'string' && record.detail.trim() !== '')
        return record.detail.slice(0, MESSAGE_LIMIT);
    return undefined;
}
function httpDiagnostic(status, detail) {
    return `HTTP ${status}${detail === undefined ? '' : `: ${detail}`}`;
}
function buildRequestHeaders(options) {
    const headers = { ...options.headers };
    const hasAuthorization = Object.keys(headers).some(key => key.toLowerCase() === 'authorization');
    if (!hasAuthorization && options.apiKey !== undefined) {
        headers.authorization = `Bearer ${options.apiKey}`;
    }
    headers['content-type'] = 'application/json';
    return headers;
}
function buildRequestBody(options, input) {
    const body = {
        model: options.model,
        input: input.text,
        voice: input.voice,
        response_format: options.responseFormat,
    };
    if (options.speed !== undefined)
        body.speed = options.speed;
    if (options.instructions !== undefined)
        body.instructions = options.instructions;
    return body;
}
function concatenate(chunks, total) {
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return data;
}
/**
 * Stream one synthesis request to the configured OpenAI-compatible speech endpoint as s16le mono PCM.
 */
export async function* synthesizeSpeech(options, input, caller) {
    caller.throwIfAborted();
    if (options.configError !== undefined) {
        throw new SpeechSynthesisError('service-unavailable', options.configError);
    }
    const endpoint = options.endpoint;
    if (endpoint === undefined) {
        throw new SpeechSynthesisError('service-unavailable', options.configError ?? 'Custom TTS endpoint is not configured.');
    }
    const idle = new IdleTimer(options.timeoutMs);
    const requestSignal = AbortSignal.any([caller, idle.signal]);
    let response;
    let reader;
    try {
        let fetched;
        try {
            fetched = await raceAbort(fetch(endpoint, {
                method: 'POST',
                redirect: 'error',
                signal: requestSignal,
                headers: buildRequestHeaders(options),
                body: JSON.stringify(buildRequestBody(options, input)),
            }), requestSignal);
        }
        catch (error) {
            caller.throwIfAborted();
            if (idle.timedOut)
                throw timedOutError(idle);
            throw new SpeechSynthesisError('service-unavailable', `Custom TTS request failed: ${describeError(error)}`);
        }
        response = fetched;
        caller.throwIfAborted();
        idle.arm();
        const openReader = () => {
            if (reader === undefined && fetched.body !== null) {
                reader = fetched.body.getReader();
            }
            return reader;
        };
        if (!fetched.ok) {
            let detail;
            try {
                detail = extractJsonErrorMessage(await readTextBody(openReader(), caller, requestSignal, idle, ERROR_BODY_LIMIT));
            }
            catch {
                caller.throwIfAborted();
                if (idle.timedOut)
                    throw timedOutError(idle);
            }
            caller.throwIfAborted();
            const code = STATUS_FAILURES.get(fetched.status) ?? 'service-error';
            throw new SpeechSynthesisError(code, `Custom TTS failed: ${httpDiagnostic(fetched.status, detail)}`);
        }
        const mediaType = mediaTypeOf(fetched.headers.get('content-type'));
        if (isJsonMediaType(mediaType)) {
            const text = await readTextBody(openReader(), caller, requestSignal, idle, ERROR_BODY_LIMIT);
            caller.throwIfAborted();
            throw new SpeechSynthesisError('service-error', `Custom TTS failed: ${httpDiagnostic(fetched.status, extractJsonErrorMessage(text))}`);
        }
        if (options.responseFormat === 'pcm' && UNSUPPORTED_AUDIO_TYPES.has(mediaType)) {
            caller.throwIfAborted();
            throw new SpeechSynthesisError('service-error', `Custom TTS response format is unsupported: server returned ${mediaType}`);
        }
        if (options.responseFormat === 'wav') {
            const chunks = [];
            let total = 0;
            const activeReader = openReader();
            if (activeReader !== undefined) {
                for await (const chunk of readChunksFrom(activeReader, caller, requestSignal, idle)) {
                    total += chunk.byteLength;
                    if (total > options.maxResponseBytes) {
                        throw new SpeechSynthesisError('service-error', `Custom TTS response exceeds the ${options.maxResponseBytes}-byte limit.`);
                    }
                    chunks.push(chunk);
                }
            }
            caller.throwIfAborted();
            const decoded = decodeWavToPcm(concatenate(chunks, total), options.sampleRate);
            if (decoded.byteLength === 0) {
                throw new SpeechSynthesisError('service-error', 'Custom TTS returned no audio.');
            }
            caller.throwIfAborted();
            yield decoded;
            return;
        }
        let total = 0;
        const activeReader = openReader();
        if (activeReader !== undefined) {
            for await (const chunk of readChunksFrom(activeReader, caller, requestSignal, idle)) {
                caller.throwIfAborted();
                total += chunk.byteLength;
                if (total > options.maxResponseBytes) {
                    throw new SpeechSynthesisError('service-error', `Custom TTS response exceeds the ${options.maxResponseBytes}-byte limit.`);
                }
                caller.throwIfAborted();
                yield chunk;
            }
        }
        if (total === 0) {
            throw new SpeechSynthesisError('service-error', 'Custom TTS returned no audio.');
        }
    }
    finally {
        idle.dispose();
        if (reader !== undefined) {
            try {
                await reader.cancel();
            }
            catch { }
        }
        else {
            try {
                await response?.body?.cancel();
            }
            catch { }
        }
    }
}
//# sourceMappingURL=request.js.map