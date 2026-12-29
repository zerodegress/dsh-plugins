import z from '@deepseek-ai/schemastery';
import { BUILTIN_HARD_DENY_PATTERNS, DEFAULT_ALLOW_BASH_PREFIXES, DEFAULT_ALLOW_TOOL_PATTERNS, DEFAULT_ALLOW_TOOLS, } from './l0-rules.js';
export const Config = z.object({
    claimOfficialAutoPreset: z.boolean().default(true),
    injectAgentGuidance: z.boolean().default(true),
    allowTools: z.array(z.string()).default([...DEFAULT_ALLOW_TOOLS]),
    allowToolPatterns: z.array(z.string()).default([...DEFAULT_ALLOW_TOOL_PATTERNS]),
    allowBashPrefixes: z.array(z.string()).default([...DEFAULT_ALLOW_BASH_PREFIXES]),
    hardDenyPatterns: z.array(z.string()).default([...BUILTIN_HARD_DENY_PATTERNS]),
    extraHardDenyPatterns: z.array(z.string()).default([]),
    userIntentBudgetChars: z.number().default(4000),
    recentUserMessages: z.number().default(4),
    assistantPlanChars: z.number().default(1500),
    includeToolOutputSummaries: z.boolean().default(true),
    toolOutputSummaryChars: z.number().default(600),
    toolOutputTotalChars: z.number().default(2400),
    recentToolCalls: z.number().default(6),
    priorApprovalsCount: z.number().default(8),
    priorApprovalsBudgetChars: z.number().default(1200),
    maxContextChars: z.number().default(12000),
    trustedPaths: z.array(z.string()).default([]),
    reviewerProvider: z.string(),
    reviewerModel: z.string(),
    reviewerTemperature: z.number(),
    reviewerReasoningEffort: z.string(),
    maxTokens: z.number().default(512),
    reviewerTimeoutMs: z.number().default(15000),
    onL1Deny: z.union(['deny', 'ask']).default('deny'),
    onL1Error: z.union(['deny', 'ask']).default('deny'),
    auditLog: z.boolean().default(true),
    auditLogPath: z.string(),
});
function assertInteger(name, value, minimum) {
    if (!Number.isInteger(value) || value < minimum) {
        throw new Error(`smart-auto-review: ${name} must be an integer >= ${minimum}`);
    }
}
function assertRegexList(name, patterns) {
    patterns.forEach((pattern, index) => {
        try {
            new RegExp(pattern, 'iu');
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`smart-auto-review: invalid regex in ${name}[${index}]: ${message}`);
        }
    });
}
function optionalTrimmed(value) {
    if (value === undefined)
        return undefined;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
}
function copyStringArray(value, fallback) {
    return [...(value ?? fallback)];
}
export function resolveConfig(input = {}) {
    const claimOfficialAutoPreset = input.claimOfficialAutoPreset ?? true;
    const injectAgentGuidance = input.injectAgentGuidance ?? true;
    const allowTools = copyStringArray(input.allowTools, DEFAULT_ALLOW_TOOLS);
    const allowToolPatterns = copyStringArray(input.allowToolPatterns, DEFAULT_ALLOW_TOOL_PATTERNS);
    const allowBashPrefixes = copyStringArray(input.allowBashPrefixes, DEFAULT_ALLOW_BASH_PREFIXES);
    const hardDenyPatterns = copyStringArray(input.hardDenyPatterns, BUILTIN_HARD_DENY_PATTERNS);
    const extraHardDenyPatterns = copyStringArray(input.extraHardDenyPatterns, []);
    assertRegexList('allowToolPatterns', allowToolPatterns);
    assertRegexList('hardDenyPatterns', hardDenyPatterns);
    assertRegexList('extraHardDenyPatterns', extraHardDenyPatterns);
    const userIntentBudgetChars = input.userIntentBudgetChars ?? 4000;
    const recentUserMessages = input.recentUserMessages ?? 4;
    const assistantPlanChars = input.assistantPlanChars ?? 1500;
    const includeToolOutputSummaries = input.includeToolOutputSummaries ?? true;
    const toolOutputSummaryChars = input.toolOutputSummaryChars ?? 600;
    const toolOutputTotalChars = input.toolOutputTotalChars ?? 2400;
    const recentToolCalls = input.recentToolCalls ?? 6;
    const priorApprovalsCount = input.priorApprovalsCount ?? 8;
    const priorApprovalsBudgetChars = input.priorApprovalsBudgetChars ?? 1200;
    const maxContextChars = input.maxContextChars ?? 12000;
    assertInteger('userIntentBudgetChars', userIntentBudgetChars, 0);
    assertInteger('recentUserMessages', recentUserMessages, 0);
    assertInteger('assistantPlanChars', assistantPlanChars, 0);
    assertInteger('toolOutputSummaryChars', toolOutputSummaryChars, 1);
    assertInteger('toolOutputTotalChars', toolOutputTotalChars, 0);
    assertInteger('recentToolCalls', recentToolCalls, 0);
    assertInteger('priorApprovalsCount', priorApprovalsCount, 0);
    assertInteger('priorApprovalsBudgetChars', priorApprovalsBudgetChars, 0);
    assertInteger('maxContextChars', maxContextChars, 128);
    const maxTokens = input.maxTokens ?? 512;
    const reviewerTimeoutMs = input.reviewerTimeoutMs ?? 15000;
    assertInteger('maxTokens', maxTokens, 1);
    assertInteger('reviewerTimeoutMs', reviewerTimeoutMs, 1);
    const reviewerTemperature = input.reviewerTemperature;
    if (reviewerTemperature !== undefined && (!Number.isFinite(reviewerTemperature) || reviewerTemperature < 0)) {
        throw new Error('smart-auto-review: reviewerTemperature must be a finite number >= 0');
    }
    const reviewerProvider = optionalTrimmed(input.reviewerProvider);
    const reviewerModel = optionalTrimmed(input.reviewerModel);
    if ((reviewerProvider === undefined) !== (reviewerModel === undefined)) {
        throw new Error('smart-auto-review: configure reviewerProvider and reviewerModel together, or leave both empty to inherit the current session model');
    }
    const onL1Deny = input.onL1Deny ?? 'deny';
    const onL1Error = input.onL1Error ?? 'deny';
    if (onL1Deny !== 'deny' && onL1Deny !== 'ask')
        throw new Error('smart-auto-review: onL1Deny must be "deny" or "ask"');
    if (onL1Error !== 'deny' && onL1Error !== 'ask')
        throw new Error('smart-auto-review: onL1Error must be "deny" or "ask"');
    const auditLog = input.auditLog ?? true;
    const auditLogPath = optionalTrimmed(input.auditLogPath);
    const trustedPaths = copyStringArray(input.trustedPaths, []);
    return {
        claimOfficialAutoPreset,
        injectAgentGuidance,
        allowTools,
        allowToolPatterns,
        allowBashPrefixes,
        hardDenyPatterns,
        extraHardDenyPatterns,
        userIntentBudgetChars,
        recentUserMessages,
        assistantPlanChars,
        includeToolOutputSummaries,
        toolOutputSummaryChars,
        toolOutputTotalChars,
        recentToolCalls,
        priorApprovalsCount,
        priorApprovalsBudgetChars,
        maxContextChars,
        trustedPaths,
        reviewerProvider,
        reviewerModel,
        reviewerTemperature,
        reviewerReasoningEffort: optionalTrimmed(input.reviewerReasoningEffort),
        maxTokens,
        reviewerTimeoutMs,
        onL1Deny,
        onL1Error,
        auditLog,
        auditLogPath,
    };
}
//# sourceMappingURL=config.js.map