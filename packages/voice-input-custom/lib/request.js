const STATUS_FAILURES = new Map([
    [400, 'invalid-audio'],
    [401, 'api-key-invalid'],
    [402, 'quota-exceeded'],
    [403, 'api-key-invalid'],
    [404, 'service-unavailable'],
    [408, 'timeout'],
    [413, 'invalid-audio'],
    [415, 'invalid-audio'],
    [422, 'invalid-audio'],
    [429, 'rate-limited'],
    [503, 'rate-limited'],
    [504, 'timeout'],
]);
const MESSAGE_LIMIT = 200;
class ResponseTooLarge extends Error {
}
function describeError(error) {
    if (!(error instanceof Error))
        return String(error);
    const cause = error.cause instanceof Error ? error.cause.message : undefined;
    return cause === undefined ? error.message : `${error.message} (${cause})`;
}
async function readBounded(response, limit) {
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body ?? []) {
        total += chunk.byteLength;
        if (total > limit)
            throw new ResponseTooLarge(`response exceeds ${limit} bytes`);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}
function extractErrorMessage(body) {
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
    if (typeof record.error === 'object' && record.error !== null) {
        const message = record.error.message;
        if (typeof message === 'string' && message.trim() !== '')
            return message.slice(0, MESSAGE_LIMIT);
    }
    if (typeof record.error === 'string' && record.error.trim() !== '') {
        return record.error.slice(0, MESSAGE_LIMIT);
    }
    if (typeof record.message === 'string' && record.message.trim() !== '') {
        return record.message.slice(0, MESSAGE_LIMIT);
    }
    if (typeof record.detail === 'string' && record.detail.trim() !== '') {
        return record.detail.slice(0, MESSAGE_LIMIT);
    }
    return undefined;
}
function classifyResponse(status, body, responseFormat) {
    if (status >= 200 && status < 300) {
        if (responseFormat === 'text') {
            return { kind: 'text', text: body.trim(), durationSeconds: undefined };
        }
        let json;
        try {
            json = JSON.parse(body);
        }
        catch {
            return { kind: 'failed', code: 'service-error', diagnostic: 'recognition result is not valid JSON' };
        }
        if (typeof json !== 'object' || json === null) {
            return { kind: 'failed', code: 'service-error', diagnostic: 'recognition result is invalid' };
        }
        const record = json;
        if (typeof record.text !== 'string') {
            return { kind: 'failed', code: 'service-error', diagnostic: 'recognition result is missing string field "text"' };
        }
        const duration = typeof record.duration === 'number' && Number.isFinite(record.duration) && record.duration >= 0
            ? record.duration
            : typeof record.duration_ms === 'number' && Number.isFinite(record.duration_ms) && record.duration_ms >= 0
                ? record.duration_ms / 1000
                : undefined;
        return { kind: 'text', text: record.text, durationSeconds: duration };
    }
    const detail = extractErrorMessage(body);
    return {
        kind: 'failed',
        code: STATUS_FAILURES.get(status) ?? 'service-error',
        diagnostic: `HTTP ${status}${detail === undefined ? '' : `: ${detail}`}`,
    };
}
/**
 * Send one transcription request to an OpenAI-compatible `/audio/transcriptions` endpoint.
 */
export async function attemptTranscription(request, signal) {
    const timeout = AbortSignal.timeout(request.timeoutMs);
    const combined = AbortSignal.any([signal, timeout]);
    const interrupted = (error) => {
        signal.throwIfAborted();
        if (timeout.aborted) {
            return { kind: 'failed', code: 'timeout', diagnostic: `no response within ${request.timeoutMs} ms` };
        }
        return { kind: 'failed', code: 'service-unavailable', diagnostic: `request failed: ${describeError(error)}` };
    };
    let response;
    try {
        response = await fetch(request.endpoint, {
            method: 'POST',
            body: request.body,
            redirect: 'error',
            signal: combined,
            headers: {
                ...request.headers,
                'content-type': request.contentType,
            },
        });
    }
    catch (error) {
        return interrupted(error);
    }
    if (response.status === 401 || response.status === 403) {
        try {
            await response.body?.cancel();
        }
        catch {
            // Status already determines credential failure.
        }
        return { kind: 'failed', code: 'api-key-invalid', diagnostic: `HTTP ${response.status}` };
    }
    let body;
    try {
        body = await readBounded(response, request.maxResponseBytes);
    }
    catch (error) {
        if (error instanceof ResponseTooLarge) {
            return { kind: 'failed', code: 'service-error', diagnostic: error.message };
        }
        return interrupted(error);
    }
    return classifyResponse(response.status, body, request.responseFormat);
}
//# sourceMappingURL=request.js.map