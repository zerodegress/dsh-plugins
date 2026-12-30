import { attributionHeaders, LlmAdapter, LlmError, ToolCallId, } from "@deepseek-ai/dsh-llm";
import { randomUUID } from "node:crypto";
import { MODEL_ID, filterCustomHeaders } from "./config.js";
import { AUTO_REVIEW_PURPOSE, VERDICT_TOOL_NAME, analyzeAutoReviewMessages, buildCompactionSummary, buildReviewRequest, buildVerdictArguments, decideReview, parseSystemOneResponse, toVerdictEntry, } from "./review.js";
function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
function assertNotStopped(callerSignal, timeoutSignal) {
    if (callerSignal?.aborted === true) {
        throw new LlmError("System One request was aborted", "ABORTED");
    }
    if (timeoutSignal.aborted) {
        throw new LlmError("System One request timed out", "TIMEOUT");
    }
}
function isTimeoutError(error) {
    return error !== null && typeof error === "object" && error.name === "TimeoutError";
}
function transportError(error, callerSignal, timeoutSignal) {
    if (callerSignal?.aborted === true) {
        return new LlmError("System One request was aborted", "ABORTED");
    }
    if (timeoutSignal.aborted || isTimeoutError(error)) {
        return new LlmError("System One request timed out", "TIMEOUT");
    }
    return new LlmError("System One transport request failed", "TRANSPORT");
}
async function readFallbackBody(response, maxBytes) {
    const runtime = response;
    const encoder = new TextEncoder();
    if (typeof runtime.text === "function") {
        const text = await runtime.text();
        if (typeof text !== "string")
            return { text: "", exceeded: false };
        if (encoder.encode(text).byteLength > maxBytes)
            return { text: "", exceeded: true };
        return { text, exceeded: false };
    }
    if (typeof runtime.json === "function") {
        const value = await runtime.json();
        const text = JSON.stringify(value);
        if (typeof text !== "string")
            return { text: "", exceeded: false };
        if (encoder.encode(text).byteLength > maxBytes)
            return { text: "", exceeded: true };
        return { text, exceeded: false };
    }
    return { text: "", exceeded: false };
}
async function readBoundedBody(response, maxBytes, signal) {
    const body = response.body;
    if (body === null || body === undefined) {
        return readFallbackBody(response, maxBytes);
    }
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let bytes = 0;
    let exceeded = false;
    let stopped = false;
    const cancel = (reason) => {
        try {
            void reader.cancel(reason).catch(() => undefined);
        }
        catch {
            return;
        }
    };
    const onAbort = () => {
        stopped = true;
        cancel(signal?.reason);
    };
    if (signal !== undefined) {
        if (signal.aborted)
            onAbort();
        else
            signal.addEventListener("abort", onAbort, { once: true });
    }
    try {
        while (!stopped) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (value === undefined)
                continue;
            bytes += value.byteLength;
            if (bytes > maxBytes) {
                exceeded = true;
                stopped = true;
                cancel();
                break;
            }
            chunks.push(decoder.decode(value, { stream: true }));
        }
        if (!exceeded && !stopped)
            chunks.push(decoder.decode());
        return { text: exceeded ? "" : chunks.join(""), exceeded };
    }
    finally {
        if (signal !== undefined)
            signal.removeEventListener("abort", onAbort);
        try {
            reader.releaseLock();
        }
        catch {
            void 0;
        }
    }
}
function collectErrorValue(value, detail, classify) {
    if (typeof value === "string") {
        if (value.length > 0) {
            detail.push(value);
            classify.push(value);
        }
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value)
            collectErrorValue(item, detail, classify);
        return;
    }
    if (!isRecord(value))
        return;
    for (const key of ["message", "detail"]) {
        const item = value[key];
        if (typeof item === "string" && item.length > 0) {
            detail.push(item);
            classify.push(item);
        }
    }
    for (const key of ["code", "type"]) {
        const item = value[key];
        if (typeof item === "string" && item.length > 0)
            classify.push(item);
    }
}
function redactDetail(text, apiKey) {
    return text
        .split(`Bearer ${apiKey}`).join("[redacted]")
        .split(`bearer ${apiKey}`).join("[redacted]")
        .split(apiKey).join("[redacted]");
}
function extractErrorFields(bodyText, apiKey) {
    if (bodyText.trim().length === 0)
        return { detail: "", classifyText: "" };
    let parsed;
    try {
        parsed = JSON.parse(bodyText);
    }
    catch {
        return { detail: "", classifyText: bodyText.slice(0, 4000) };
    }
    if (!isRecord(parsed))
        return { detail: "", classifyText: "" };
    const detailParts = [];
    const classifyParts = [];
    if (Object.hasOwn(parsed, "error"))
        collectErrorValue(parsed["error"], detailParts, classifyParts);
    for (const key of ["detail", "message"]) {
        const item = parsed[key];
        if (typeof item === "string" && item.length > 0) {
            detailParts.push(item);
            classifyParts.push(item);
        }
    }
    for (const key of ["code", "type"]) {
        const item = parsed[key];
        if (typeof item === "string" && item.length > 0)
            classifyParts.push(item);
    }
    const normalizedDetail = detailParts
        .join(" ")
        .replace(/[\u0000-\u001f\u007f]+/gu, " ")
        .replace(/\s+/gu, " ")
        .trim();
    const detail = redactDetail(normalizedDetail, apiKey).slice(0, 200);
    return { detail, classifyText: classifyParts.join(" ").slice(0, 4000) };
}
function classifyHttpStatus(status, classifyText) {
    if (status === 400) {
        return /max_tokens_exceeded|context[\s_-]*(?:length|window)/iu.test(classifyText)
            ? "CONTEXT_WINDOW_EXCEEDED"
            : "INVALID_REQUEST";
    }
    if (status === 401 || status === 403)
        return "AUTH";
    if (status === 402)
        return "QUOTA";
    if (status === 408)
        return "TIMEOUT";
    if (status === 413 || status === 422)
        return "INVALID_REQUEST";
    if (status === 429)
        return "RATE_LIMIT";
    if (status >= 500 && status <= 599)
        return "SERVER";
    return `HTTP_${status}`;
}
export class SystemOneAdapter extends LlmAdapter {
    options;
    constructor(options) {
        super();
        this.options = options;
    }
    providerInfo(provider) {
        return { id: provider, name: "System One" };
    }
    listModels(provider) {
        if (!this.options.advertiseModel)
            return Promise.resolve([]);
        return Promise.resolve([
            {
                provider,
                id: MODEL_ID,
                name: "System One",
                description: "Decision model dedicated to the official Auto review permission preset",
            },
        ]);
    }
    resolveModel(provider, model) {
        return Promise.resolve({ provider, id: model, name: "System One" });
    }
    async requestDecision(endpoint, apiKey, system, items, upstreamModel, callerSignal) {
        const { timeoutMs, maxResponseBytes, longContext } = this.options;
        const request = buildReviewRequest({ system, items, upstreamModel });
        const headers = {};
        Object.assign(headers, filterCustomHeaders(this.options.headers ?? {}));
        Object.assign(headers, attributionHeaders());
        headers["content-type"] = "application/json";
        headers["accept"] = "application/json";
        headers["authorization"] = `Bearer ${apiKey}`;
        if (longContext)
            headers["typesafe-danger-zone-long-context"] = "true";
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        const signal = callerSignal === undefined ? timeoutSignal : AbortSignal.any([callerSignal, timeoutSignal]);
        let response;
        try {
            response = await fetch(endpoint, {
                method: "POST",
                redirect: "error",
                headers,
                body: JSON.stringify(request),
                signal,
            });
        }
        catch (error) {
            throw transportError(error, callerSignal, timeoutSignal);
        }
        const status = typeof response.status === "number" ? response.status : (response.ok ? 200 : 500);
        if (status >= 200 && status < 300) {
            let bounded;
            try {
                bounded = await readBoundedBody(response, maxResponseBytes, signal);
            }
            catch (error) {
                throw transportError(error, callerSignal, timeoutSignal);
            }
            assertNotStopped(callerSignal, timeoutSignal);
            if (bounded.exceeded) {
                throw new LlmError("System One response body exceeds the configured size limit", "MALFORMED_RESPONSE");
            }
            let value;
            try {
                value = JSON.parse(bounded.text);
            }
            catch {
                throw new LlmError("System One response body is not valid JSON", "MALFORMED_RESPONSE");
            }
            return parseSystemOneResponse(value);
        }
        let fields = { detail: "", classifyText: "" };
        try {
            const bounded = await readBoundedBody(response, maxResponseBytes, signal);
            if (!bounded.exceeded)
                fields = extractErrorFields(bounded.text, apiKey);
        }
        catch {
            fields = { detail: "", classifyText: "" };
        }
        const code = classifyHttpStatus(status, fields.classifyText);
        const detail = redactDetail(fields.detail, apiKey);
        const message = detail.length > 0
            ? redactDetail(`System One HTTP ${status}: ${detail}`, apiKey)
            : `System One HTTP ${status}`;
        const errorOptions = Number.isInteger(status) && status >= 100 && status <= 599 ? { status } : undefined;
        throw new LlmError(message, code, errorOptions);
    }
    async *stream(options) {
        const purpose = options.purpose;
        if (purpose !== AUTO_REVIEW_PURPOSE) {
            throw new LlmError("System One only accepts auto-review requests", "INVALID_REQUEST");
        }
        if (typeof options.system !== "string" || options.system.trim().length === 0) {
            throw new LlmError("System One auto-review requires a non-empty system review policy", "INVALID_REQUEST");
        }
        const analysis = analyzeAutoReviewMessages(options.messages);
        const callerSignal = options.signal;
        if (analysis.kind === "compaction") {
            const text = buildCompactionSummary(analysis.items);
            if (callerSignal?.aborted === true) {
                throw new LlmError("System One request was aborted", "ABORTED");
            }
            yield { type: "block-start", index: 0, blockType: "text" };
            yield { type: "text-delta", index: 0, text };
            yield { type: "block-end", index: 0, block: { type: "text", text } };
            yield { type: "usage", usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } };
            yield { type: "finish", reason: { kind: "stop" } };
            return;
        }
        const { endpoint, configError, apiKey, upstreamModel, allowThreshold, denyThreshold } = this.options;
        if (configError) {
            throw new LlmError(configError, "INVALID_CONFIG");
        }
        if (apiKey === undefined || apiKey.length === 0) {
            throw new LlmError("System One API key is missing; set apiKey or the configured API key environment variable", "MISSING_CREDENTIAL");
        }
        if (endpoint === undefined) {
            throw new LlmError("System One endpoint is not configured", "INVALID_CONFIG");
        }
        const thresholds = { allowThreshold, denyThreshold };
        const verdicts = [];
        let inputTokens = 0;
        let outputTokens = 0;
        for (const call of analysis.calls) {
            if (callerSignal?.aborted === true) {
                throw new LlmError("System One request was aborted", "ABORTED");
            }
            const pendingItem = JSON.stringify({
                kind: "tool-call",
                role: "fact",
                name: call.name,
                arguments: call.arguments,
            });
            const parsed = await this.requestDecision(endpoint, apiKey, options.system, [...analysis.items, pendingItem], upstreamModel, callerSignal);
            const decision = decideReview(parsed, thresholds);
            verdicts.push(toVerdictEntry(call.index, parsed, decision, thresholds));
            inputTokens += parsed.usage.inputTokens;
            outputTokens += parsed.usage.outputTokens;
        }
        if (callerSignal?.aborted === true) {
            throw new LlmError("System One request was aborted", "ABORTED");
        }
        const id = ToolCallId(`system-one-verdict-${randomUUID()}`);
        const argumentsJson = buildVerdictArguments(verdicts);
        yield { type: "block-start", index: 0, blockType: "tool-call" };
        yield { type: "tool-call-delta", index: 0, id, name: VERDICT_TOOL_NAME, argumentsDelta: argumentsJson };
        yield { type: "block-end", index: 0, block: { type: "tool-call", id, name: VERDICT_TOOL_NAME, arguments: argumentsJson } };
        yield {
            type: "usage",
            usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
        };
        yield { type: "finish", reason: { kind: "tool-calls" } };
    }
}
export function createSystemOneAdapter(options) {
    return new SystemOneAdapter(options);
}
//# sourceMappingURL=adapter.js.map