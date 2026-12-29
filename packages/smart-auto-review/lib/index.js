import { AUTO_PRESET } from '@deepseek-ai/dsh-permission-presets';
import { RUN_CODE_NAME } from '@deepseek-ai/dsh-tools';
import { AuditLogger, resolveAuditLogPath } from './audit-log.js';
import { Config, resolveConfig } from './config.js';
import { buildSessionReviewContext } from './context-builder.js';
import { AGENT_GUIDANCE, buildAskDisplayReason, formatDenialFeedback } from './feedback.js';
import { createL0Engine } from './l0-rules.js';
import { redactSecrets } from './redaction.js';
import { REVIEW_SYSTEM_PROMPT, ReviewCallError, reviewWithLlm } from './reviewer.js';
import { truncateWithLabel } from './text.js';
export * from './audit-log.js';
export * from './config.js';
export * from './context-builder.js';
export * from './feedback.js';
export * from './l0-rules.js';
export * from './redaction.js';
export * from './reviewer.js';
export * from './text.js';
export const name = 'smart-auto-review';
export const inject = ['approval', 'llm', 'permissionPresets', 'tools', 'systemPrompt', 'workingDirectory'];
function denyDecision(reason, code) {
    return {
        kind: 'deny',
        reason,
        info: { name: 'SmartAutoReviewDeniedError', code },
    };
}
async function ensureWorkingDirectory(ctx, agent, signal) {
    try {
        return await ctx.workingDirectory.ensure(agent, signal);
    }
    catch {
        return agent.session.header.cwd ?? process.cwd();
    }
}
function cleanError(error) {
    const message = error instanceof Error ? error.message : String(error);
    return redactSecrets(truncateWithLabel(message, 500, 0.7));
}
export function apply(ctx, input = {}) {
    const resolved = resolveConfig(input);
    const audit = new AuditLogger(resolved.auditLog ? resolveAuditLogPath(resolved.auditLogPath) : undefined);
    const l0 = createL0Engine({
        allowTools: resolved.allowTools,
        allowToolPatterns: resolved.allowToolPatterns,
        allowBashPrefixes: resolved.allowBashPrefixes,
        hardDenyPatterns: resolved.hardDenyPatterns,
        extraHardDenyPatterns: resolved.extraHardDenyPatterns,
    });
    const permissionPresets = ctx.permissionPresets;
    const lifecycle = new AbortController();
    let accepting = true;
    const active = new Set();
    ctx.effect(function* () {
        if (resolved.injectAgentGuidance) {
            const stopGuidance = ctx.systemPrompt.section({
                name: 'smart-auto-review:guidance',
                order: ctx.systemPrompt.getSectionOrder('BEHAVIOR_PROGRESS_UPDATES') + 10,
                interpolate: false,
                text: (context) => {
                    const session = context.agent?.session ?? context.session;
                    if (session === undefined)
                        return '';
                    try {
                        return permissionPresets.current(session) === AUTO_PRESET ? AGENT_GUIDANCE : '';
                    }
                    catch {
                        return '';
                    }
                },
            });
            yield stopGuidance;
        }
        const handler = async (exec, next) => {
            const agent = exec.agent;
            if (agent === undefined)
                return next();
            if (exec.parent === undefined && exec.name === RUN_CODE_NAME)
                return next();
            const session = agent.session;
            if (permissionPresets.current(session) !== AUTO_PRESET)
                return next();
            if (!accepting || lifecycle.signal.aborted)
                return { kind: 'cancel' };
            const startedAt = Date.now();
            const sessionId = String(session.id);
            const appendAudit = (entry) => {
                audit.append({
                    time: new Date(startedAt).toISOString(),
                    sessionId,
                    toolName: exec.name,
                    latencyMs: Date.now() - startedAt,
                    ...entry,
                });
            };
            const l0Result = l0.evaluate({ toolName: exec.name, arguments: exec.arguments });
            if (l0Result.kind === 'deny') {
                appendAudit({ layer: 'L0-hard-deny', decision: 'deny', risk: 'high', reason: l0Result.reason, reviewerModel: 'none' });
                const reason = formatDenialFeedback({
                    toolName: exec.name,
                    layer: 'L0-hard-deny',
                    risk: 'high',
                    reason: l0Result.reason,
                });
                return denyDecision(reason, 'SMART_AUTO_REVIEW_L0_DENIED');
            }
            if (l0Result.kind === 'allow') {
                const downstream = await next();
                appendAudit({
                    layer: 'L0-allow',
                    decision: downstream.kind === 'deny' ? 'deny' : downstream.kind === 'ask' ? 'ask' : 'allow',
                    risk: 'low',
                    reason: l0Result.reason,
                    reviewerModel: 'none',
                });
                return downstream;
            }
            const reviewSignal = AbortSignal.any([exec.signal, lifecycle.signal]);
            const pendingCall = {
                name: exec.name,
                arguments: exec.arguments,
                mode: exec.parent === undefined ? 'native' : 'ptc',
            };
            const header = session.requestHeader();
            const useCustomRoute = resolved.reviewerProvider !== undefined && resolved.reviewerModel !== undefined;
            const provider = useCustomRoute ? resolved.reviewerProvider : header?.config.provider;
            const model = useCustomRoute ? resolved.reviewerModel : header?.config.model;
            const routeComplete = provider !== undefined && provider !== '' && model !== undefined && model !== '';
            const reviewerModelLabel = routeComplete ? `${provider}/${model}` : 'unresolved';
            let resolveActive = () => { };
            const activeReview = new Promise((resolve) => { resolveActive = resolve; });
            active.add(activeReview);
            let reviewResult;
            let reviewError;
            try {
                try {
                    if (!routeComplete) {
                        throw new ReviewCallError('provider', 'no reviewer route is configured and the session has no complete request-header model route');
                    }
                    const cwd = await ensureWorkingDirectory(ctx, agent, reviewSignal);
                    const contextText = buildSessionReviewContext(session, pendingCall, cwd, resolved);
                    const reviewerConfig = {
                        maxTokens: resolved.maxTokens,
                        timeoutMs: resolved.reviewerTimeoutMs,
                        ...resolved.reviewerTemperature === undefined ? {} : { temperature: resolved.reviewerTemperature },
                        ...resolved.reviewerReasoningEffort === undefined ? {} : { reasoningEffort: resolved.reviewerReasoningEffort },
                    };
                    reviewResult = await reviewWithLlm({
                        llm: ctx.llm,
                        route: { provider, model },
                        systemPrompt: REVIEW_SYSTEM_PROMPT,
                        context: contextText,
                        sessionId: session.id,
                        signal: reviewSignal,
                        config: reviewerConfig,
                    });
                }
                catch (error) {
                    reviewError = error;
                }
            }
            finally {
                active.delete(activeReview);
                resolveActive();
            }
            if (lifecycle.signal.aborted)
                return { kind: 'cancel' };
            if (exec.signal.aborted)
                return { kind: 'cancel' };
            if (reviewResult === undefined) {
                const kind = reviewError instanceof ReviewCallError ? reviewError.kind : 'network';
                const errorMessage = cleanError(reviewError);
                const mode = resolved.onL1Error;
                const approvalPolicy = ctx.approval.overrideOf(session) ?? ctx.approval.config?.policy ?? 'ask';
                const askAllowed = mode === 'ask' && approvalPolicy !== 'never';
                if (askAllowed) {
                    const downstream = await next();
                    if (lifecycle.signal.aborted)
                        return { kind: 'cancel' };
                    if (downstream.kind === 'cancel')
                        return downstream;
                    appendAudit({
                        layer: 'L1-error',
                        decision: downstream.kind === 'deny' ? 'deny' : 'ask',
                        risk: 'unknown',
                        reason: `reviewer error (${kind}): ${errorMessage}`,
                        reviewerModel: reviewerModelLabel,
                        errorKind: kind,
                    });
                    if (downstream.kind !== 'allow')
                        return downstream;
                    return {
                        kind: 'ask',
                        reason: `Smart auto review could not complete (${kind}) for tool "${exec.name}"; human confirmation is required: ${errorMessage}`,
                        displayReason: buildAskDisplayReason({
                            toolName: exec.name,
                            layer: 'L1-error',
                            reason: `The automatic reviewer failed (${kind}) and needs your decision: ${errorMessage}`,
                        }),
                    };
                }
                appendAudit({
                    layer: 'L1-error',
                    decision: 'deny',
                    risk: 'unknown',
                    reason: `reviewer error (${kind}): ${errorMessage}`,
                    reviewerModel: reviewerModelLabel,
                    errorKind: kind,
                });
                const reason = formatDenialFeedback({
                    toolName: exec.name,
                    layer: 'L1-error',
                    risk: 'unknown',
                    reason: `The automatic reviewer failed (${kind}) and the call was blocked fail-closed.`,
                });
                return denyDecision(reason, 'SMART_AUTO_REVIEW_L1_ERROR');
            }
            const { decision, model: reviewerModel } = reviewResult;
            if (decision.decision === 'allow') {
                const downstream = await next();
                if (lifecycle.signal.aborted)
                    return { kind: 'cancel' };
                appendAudit({
                    layer: 'L1-reviewer',
                    decision: downstream.kind === 'deny' ? 'deny' : downstream.kind === 'ask' ? 'ask' : 'allow',
                    risk: decision.risk,
                    reason: decision.reason,
                    reviewerModel,
                    ...decision.suggestion === undefined ? {} : { suggestion: decision.suggestion },
                });
                return downstream;
            }
            const approvalPolicy = ctx.approval.overrideOf(session) ?? ctx.approval.config?.policy ?? 'ask';
            const askAllowed = resolved.onL1Deny === 'ask' && approvalPolicy !== 'never';
            if (askAllowed) {
                const downstream = await next();
                if (lifecycle.signal.aborted)
                    return { kind: 'cancel' };
                if (downstream.kind === 'cancel')
                    return downstream;
                appendAudit({
                    layer: 'L1-reviewer',
                    decision: downstream.kind === 'deny' ? 'deny' : 'ask',
                    risk: decision.risk,
                    reason: decision.reason,
                    reviewerModel,
                    ...decision.suggestion === undefined ? {} : { suggestion: decision.suggestion },
                });
                if (downstream.kind !== 'allow') {
                    return downstream;
                }
                return {
                    kind: 'ask',
                    reason: `Smart auto review denied tool "${exec.name}" with risk ${decision.risk}: ${decision.reason}`,
                    displayReason: buildAskDisplayReason({
                        toolName: exec.name,
                        layer: 'L1-reviewer',
                        reason: decision.reason,
                        ...decision.suggestion === undefined ? {} : { suggestion: decision.suggestion },
                    }),
                };
            }
            appendAudit({
                layer: 'L1-reviewer',
                decision: 'deny',
                risk: decision.risk,
                reason: decision.reason,
                reviewerModel,
                ...decision.suggestion === undefined ? {} : { suggestion: decision.suggestion },
            });
            const reason = formatDenialFeedback({
                toolName: exec.name,
                layer: 'L1-reviewer',
                risk: decision.risk,
                reason: decision.reason,
                ...decision.suggestion === undefined ? {} : { suggestion: decision.suggestion },
            });
            return denyDecision(reason, 'SMART_AUTO_REVIEW_L1_DENIED');
        };
        const stopListener = ctx.on('tools/pre-execute', handler, { prepend: true });
        yield stopListener;
        if (resolved.claimOfficialAutoPreset) {
            let stopContribution;
            try {
                stopContribution = permissionPresets.registerAuto(() => {
                    if (!accepting || lifecycle.signal.aborted)
                        throw new Error('smart-auto-review: integration is closing');
                });
            }
            catch (error) {
                throw new Error('smart-auto-review: cannot claim the native "auto" preset; disable @deepseek-ai/dsh-experimental-auto-review or set claimOfficialAutoPreset: false', { cause: error });
            }
            yield stopContribution;
        }
        yield async () => {
            accepting = false;
            lifecycle.abort(new Error('smart-auto-review integration disposed'));
            await Promise.allSettled([...active]);
            await audit.flush();
        };
    }, 'smart-auto-review lifecycle');
}
//# sourceMappingURL=index.js.map