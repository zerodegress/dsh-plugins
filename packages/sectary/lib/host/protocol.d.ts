import { z } from 'zod';
export declare const sectionSchema: z.ZodEnum<{
    conversation: "conversation";
    tasks: "tasks";
    schedules: "schedules";
    soul: "soul";
    model: "model";
    status: "status";
    tokens: "tokens";
    interactions: "interactions";
}>;
export declare const scopeSchema: z.ZodEnum<{
    read: "read";
    write: "write";
}>;
export declare const emptyRequestSchema: z.ZodObject<{}, z.core.$strict>;
export declare const eventsPollSchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodNumber>;
    timeoutMs: z.ZodOptional<z.ZodNumber>;
    sections: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        conversation: "conversation";
        tasks: "tasks";
        schedules: "schedules";
        soul: "soul";
        model: "model";
        status: "status";
        tokens: "tokens";
        interactions: "interactions";
    }>>>;
}, z.core.$strict>;
export declare const conversationHistorySchema: z.ZodObject<{
    limit: z.ZodOptional<z.ZodNumber>;
    before: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const conversationSendSchema: z.ZodObject<{
    text: z.ZodString;
    requestId: z.ZodOptional<z.ZodString>;
    mode: z.ZodOptional<z.ZodEnum<{
        followup: "followup";
        steer: "steer";
    }>>;
}, z.core.$strict>;
export declare const interactionAnswerItemSchema: z.ZodObject<{
    id: z.ZodString;
    selected: z.ZodArray<z.ZodString>;
    custom: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const interactionAnswerSchema: z.ZodObject<{
    answers: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        selected: z.ZodArray<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>>;
    decision: z.ZodOptional<z.ZodEnum<{
        allow: "allow";
        reject: "reject";
    }>>;
}, z.core.$strict>;
export declare const conversationAnswerSchema: z.ZodObject<{
    interactionId: z.ZodString;
    response: z.ZodObject<{
        answers: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            selected: z.ZodArray<z.ZodString>;
            custom: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>>;
        decision: z.ZodOptional<z.ZodEnum<{
            allow: "allow";
            reject: "reject";
        }>>;
    }, z.core.$strict>;
}, z.core.$strict>;
export declare const dispatchTaskSchema: z.ZodObject<{
    requestId: z.ZodOptional<z.ZodString>;
    title: z.ZodString;
    instruction: z.ZodString;
    workspaceId: z.ZodOptional<z.ZodString>;
    cwd: z.ZodOptional<z.ZodString>;
    agentPreset: z.ZodOptional<z.ZodString>;
    provider: z.ZodOptional<z.ZodString>;
    model: z.ZodOptional<z.ZodString>;
    reasoningEffort: z.ZodOptional<z.ZodString>;
    agentTeam: z.ZodOptional<z.ZodBoolean>;
    permissionMode: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const workspaceCreateSchema: z.ZodObject<{
    path: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const sessionViewSchema: z.ZodObject<{
    sessionId: z.ZodString;
    limit: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const taskMessageSchema: z.ZodObject<{
    id: z.ZodString;
    text: z.ZodString;
    mode: z.ZodOptional<z.ZodEnum<{
        followup: "followup";
        steer: "steer";
    }>>;
}, z.core.$strict>;
export declare const taskIdSchema: z.ZodObject<{
    id: z.ZodString;
}, z.core.$strict>;
export declare const scheduleCreateSchema: z.ZodObject<{
    title: z.ZodString;
    prompt: z.ZodString;
    rrule: z.ZodString;
}, z.core.$strict>;
export declare const scheduleUpdateSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
    prompt: z.ZodOptional<z.ZodString>;
    rrule: z.ZodOptional<z.ZodString>;
    active: z.ZodOptional<z.ZodBoolean>;
    expectedUpdatedAt: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export declare const soulWriteSchema: z.ZodObject<{
    content: z.ZodString;
}, z.core.$strict>;
export declare const modelSelectSchema: z.ZodObject<{
    provider: z.ZodString;
    model: z.ZodString;
    reasoningEffort: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export declare const tokenCreateSchema: z.ZodObject<{
    label: z.ZodString;
    scopes: z.ZodArray<z.ZodEnum<{
        read: "read";
        write: "write";
    }>>;
}, z.core.$strict>;
export declare const tokenRevokeSchema: z.ZodObject<{
    id: z.ZodString;
}, z.core.$strict>;
export declare function parseRequest<T>(schema: z.ZodType<T>, input: unknown): T;
//# sourceMappingURL=protocol.d.ts.map