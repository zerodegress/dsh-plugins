import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { redactSecrets } from './redaction.js';
import { truncateWithLabel } from './text.js';
export function resolveDefaultAuditLogPath(env = process.env) {
    return path.join(resolveDshHome(undefined, env), 'logs', 'smart-auto-review.log');
}
export function resolveAuditLogPath(configured, env = process.env) {
    const trimmed = configured?.trim() ?? '';
    return trimmed === '' ? resolveDefaultAuditLogPath(env) : path.resolve(trimmed);
}
function clean(value, maxChars) {
    return redactSecrets(truncateWithLabel(redactSecrets(value), maxChars, 0.7));
}
export function sanitizeAuditEntry(input) {
    return {
        time: input.time,
        sessionId: clean(input.sessionId, 200),
        toolName: clean(input.toolName, 200),
        layer: input.layer,
        decision: input.decision,
        risk: clean(input.risk, 80),
        reason: clean(input.reason, 2000),
        latencyMs: Number.isFinite(input.latencyMs) ? Math.max(0, Math.round(input.latencyMs)) : 0,
        reviewerModel: clean(input.reviewerModel, 300),
        ...input.suggestion === undefined ? {} : { suggestion: clean(input.suggestion, 1000) },
        ...input.errorKind === undefined ? {} : { errorKind: clean(input.errorKind, 120) },
    };
}
export class AuditLogger {
    target;
    queue = Promise.resolve();
    constructor(target) {
        this.target = target;
    }
    get logPath() {
        return this.target;
    }
    append(input) {
        if (this.target === undefined)
            return;
        let line;
        try {
            line = `${JSON.stringify(sanitizeAuditEntry(input))}\n`;
        }
        catch {
            return;
        }
        const target = this.target;
        this.queue = this.queue
            .then(async () => {
            await mkdir(path.dirname(target), { recursive: true });
            await appendFile(target, line, 'utf8');
        })
            .catch(() => { });
    }
    async flush() {
        await this.queue;
    }
}
//# sourceMappingURL=audit-log.js.map