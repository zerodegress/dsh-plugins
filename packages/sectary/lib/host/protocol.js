import { z } from 'zod';
import { SectaryError } from './errors.js';
export const sectionSchema = z.enum(['conversation', 'tasks', 'schedules', 'soul', 'model', 'status', 'tokens', 'interactions']);
export const scopeSchema = z.enum(['read', 'write']);
export const emptyRequestSchema = z.strictObject({});
export const eventsPollSchema = z.strictObject({
    cursor: z.number().int().min(0).optional(),
    timeoutMs: z.number().int().min(0).max(600_000).optional(),
    sections: z.array(sectionSchema).max(16).optional(),
});
export const conversationHistorySchema = z.strictObject({
    limit: z.number().int().min(1).max(500).optional(),
    before: z.number().int().min(0).optional(),
});
export const conversationSendSchema = z.strictObject({
    text: z.string().max(100_000).refine(value => value.trim().length > 0, 'text must not be blank'),
    requestId: z.string().min(1).max(200).optional(),
    mode: z.enum(['followup', 'steer']).optional(),
});
export const interactionAnswerItemSchema = z.strictObject({
    id: z.string().min(1).max(200),
    selected: z.array(z.string().max(2_000)).max(100),
    custom: z.string().max(20_000).optional(),
});
export const interactionAnswerSchema = z.strictObject({
    answers: z.array(interactionAnswerItemSchema).max(100).optional(),
    decision: z.enum(['allow', 'reject']).optional(),
});
export const conversationAnswerSchema = z.strictObject({
    interactionId: z.string().min(1).max(200),
    response: interactionAnswerSchema,
});
export const dispatchTaskSchema = z.strictObject({
    requestId: z.string().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(120),
    instruction: z.string().max(100_000).refine(value => value.trim().length > 0, 'instruction must not be blank'),
    workspaceId: z.string().min(1).max(200).optional(),
    cwd: z.string().min(1).max(4_096).optional(),
    agentPreset: z.string().min(1).max(120).optional(),
    provider: z.string().trim().min(1).max(200).optional(),
    model: z.string().trim().min(1).max(300).optional(),
    reasoningEffort: z.string().trim().min(1).max(200).optional(),
    agentTeam: z.boolean().optional(),
    permissionMode: z.string().trim().min(1).max(200).optional(),
}).superRefine((value, ctx) => {
    if (value.workspaceId !== undefined && value.cwd !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['cwd'], message: 'workspaceId and cwd are mutually exclusive' });
    }
    if ((value.provider === undefined) !== (value.model === undefined)) {
        ctx.addIssue({ code: 'custom', path: [value.provider === undefined ? 'provider' : 'model'], message: 'provider and model must be provided together' });
    }
});
export const workspaceCreateSchema = z.strictObject({
    path: z.string().trim().min(1).max(4_096),
    title: z.string().trim().min(1).max(120).optional(),
});
export const sessionViewSchema = z.strictObject({
    sessionId: z.string().trim().min(1).max(200),
    limit: z.number().int().min(1).max(100).optional(),
});
export const taskMessageSchema = z.strictObject({
    id: z.string().min(1).max(200),
    text: z.string().max(100_000).refine(value => value.trim().length > 0, 'text must not be blank'),
    mode: z.enum(['followup', 'steer']).optional(),
});
export const taskIdSchema = z.strictObject({ id: z.string().min(1).max(200) });
export const scheduleCreateSchema = z.strictObject({
    title: z.string().trim().min(1).max(120),
    prompt: z.string().trim().min(1).max(100_000),
    rrule: z.string().min(1).max(8_192),
});
export const scheduleUpdateSchema = z.strictObject({
    id: z.string().min(1).max(200),
    title: z.string().trim().min(1).max(120).optional(),
    prompt: z.string().trim().min(1).max(100_000).optional(),
    rrule: z.string().min(1).max(8_192).optional(),
    active: z.boolean().optional(),
    expectedUpdatedAt: z.string().max(100).nullable().optional(),
}).superRefine((value, ctx) => {
    if (value.title === undefined && value.prompt === undefined && value.rrule === undefined && value.active === undefined) {
        ctx.addIssue({ code: 'custom', path: ['id'], message: 'at least one of title, prompt, rrule, active is required' });
    }
});
export const soulWriteSchema = z.strictObject({ content: z.string().max(200_000) });
export const modelSelectSchema = z.strictObject({
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(300),
    reasoningEffort: z.string().min(1).max(200).nullable().optional(),
});
export const tokenCreateSchema = z.strictObject({
    label: z.string().trim().min(1).max(120),
    scopes: z.array(scopeSchema).min(1).max(2),
});
export const tokenRevokeSchema = z.strictObject({ id: z.string().min(1).max(200) });
export function parseRequest(schema, input) {
    const result = schema.safeParse(input ?? {});
    if (!result.success) {
        const detail = result.error.issues.slice(0, 4).map(issue => `${issue.path.length > 0 ? issue.path.join('.') : 'request'}: ${issue.message}`).join('; ');
        throw new SectaryError('invalid_request', `invalid request: ${detail}`.slice(0, 600), 400);
    }
    return result.data;
}
//# sourceMappingURL=protocol.js.map