import { defineTool } from '@deepseek-ai/dsh-tools';
export const name = 'sectary-agent';
export const inject = ['tools', 'systemPrompt', 'sectary'];
const TASK_STATUSES = [
    'pending_dispatch',
    'running',
    'waiting_interaction',
    'completed',
    'failed',
    'cancelled',
    'orphaned',
];
const ERROR_CODES = ['invalid_request', 'not_found', 'unavailable', 'internal_error'];
const MAX_TITLE_CHARS = 120;
const MAX_INSTRUCTION_CHARS = 100_000;
const MAX_WORKSPACE_ID_CHARS = 200;
const MAX_CWD_CHARS = 4_096;
const MAX_ID_CHARS = 200;
const MAX_TEXT_CHARS = 100_000;
const ERROR_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        code: { type: 'string', required: true, enum: ERROR_CODES },
        message: { type: 'string', required: true },
    },
};
const TASK_DETAIL_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        title: { type: 'string', required: true },
        instruction: { type: 'string', required: true },
        status: { type: 'string', required: true, enum: TASK_STATUSES },
        createdAt: { type: 'string', required: true },
        updatedAt: { type: 'string', required: true },
        workspaceId: { type: 'string' },
        cwd: { type: 'string' },
        agentPreset: { type: 'string' },
        lastReply: { type: 'string' },
        pendingInteraction: { type: 'boolean' },
        error: { type: 'string' },
    },
};
const TASK_SUMMARY_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        title: { type: 'string', required: true },
        status: { type: 'string', required: true, enum: TASK_STATUSES },
        updatedAt: { type: 'string', required: true },
        pendingInteraction: { type: 'boolean' },
    },
};
const WORKSPACE_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        title: { type: 'string', required: true },
        path: { type: 'string' },
    },
};
const TASK_DETAIL_OUTPUT = { oneOf: [TASK_DETAIL_SCHEMA, ERROR_SCHEMA] };
const TASK_LIST_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                tasks: { type: 'array', required: true, items: TASK_SUMMARY_SCHEMA },
            },
        },
        ERROR_SCHEMA,
    ],
};
const WORKSPACES_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                workspaces: { type: 'array', required: true, items: WORKSPACE_SCHEMA },
            },
        },
        ERROR_SCHEMA,
    ],
};
const MESSAGE_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                accepted: { type: 'boolean', required: true, const: true },
            },
        },
        ERROR_SCHEMA,
    ],
};
const CANCEL_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                cancelled: { type: 'boolean', required: true },
            },
        },
        ERROR_SCHEMA,
    ],
};
const INTERNAL_FAILURE = {
    code: 'internal_error',
    message: 'The Sectary operation could not be completed.',
};
const NOT_FOUND_FAILURE = {
    code: 'not_found',
    message: 'No Sectary task exists with that id.',
};
function invalidRequest(message) {
    return { code: 'invalid_request', message };
}
function mapFailure(error) {
    if (typeof error === 'object' && error !== null) {
        const { code, name, message } = error;
        if (name === 'SectaryError') {
            if (code === 'task_not_found')
                return NOT_FOUND_FAILURE;
            if (code === 'invalid_request') {
                return invalidRequest(typeof message === 'string' && message.trim().length > 0
                    ? message.trim()
                    : 'The Sectary request is not valid.');
            }
            if (code === 'unavailable')
                return { code: 'unavailable', message: 'The Sectary service is temporarily unavailable.' };
        }
    }
    return INTERNAL_FAILURE;
}
function renderJson(_args, value) {
    return [{ type: 'text', text: JSON.stringify(value) ?? '' }];
}
function taskDetail(task) {
    return {
        id: task.id,
        title: task.title,
        instruction: task.instruction,
        status: task.status,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        ...(task.workspaceId === undefined ? {} : { workspaceId: task.workspaceId }),
        ...(task.cwd === undefined ? {} : { cwd: task.cwd }),
        ...(task.agentPreset === undefined ? {} : { agentPreset: task.agentPreset }),
        ...(task.lastReply === undefined ? {} : { lastReply: task.lastReply }),
        ...(task.pendingInteraction === undefined ? {} : { pendingInteraction: task.pendingInteraction }),
        ...(task.error === undefined ? {} : { error: task.error }),
    };
}
function taskSummary(task) {
    return {
        id: task.id,
        title: task.title,
        status: task.status,
        updatedAt: task.updatedAt,
        ...(task.pendingInteraction === undefined ? {} : { pendingInteraction: task.pendingInteraction }),
    };
}
function workspaceOf(workspace) {
    return {
        id: workspace.id,
        title: workspace.title,
        ...(workspace.path === undefined ? {} : { path: workspace.path }),
    };
}
function apiOf(ctx) {
    return ctx.sectary;
}
export function apply(ctx) {
    ctx.systemPrompt.section({
        name: 'sectary:soul',
        order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1,
        interpolate: false,
        text: () => ctx.get('sectary')?.soulPrompt() ?? '',
    });
    ctx.tools.register(defineTool({
        name: 'sectary_workspaces',
        host: 'independent',
        description: 'List workspaces available for Sectary task dispatch. Use a workspace id from this list when dispatching a task.',
        parameters: {},
        output: { schema: WORKSPACES_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute() {
            try {
                const workspaces = await apiOf(ctx).listWorkspaces();
                return { workspaces: workspaces.map(workspaceOf) };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_dispatch',
        host: 'independent',
        description: 'Dispatch a task to a new ordinary DSH worker session. The worker runs asynchronously; use sectary_task_list or sectary_task_view to monitor it, sectary_task_message to follow up or steer, and sectary_task_cancel to stop it.',
        parameters: {
            title: { type: 'string', required: true, description: 'Short task title shown in the task list.' },
            instruction: { type: 'string', required: true, description: 'Complete instruction for the worker, including the expected outcome and relevant context.' },
            workspaceId: { type: 'string', description: 'Workspace id returned by sectary_workspaces. Cannot be combined with cwd; omit to use the default location.' },
            cwd: { type: 'string', description: 'Working directory for the task. Cannot be combined with workspaceId; omit to use the workspace or default directory.' },
        },
        output: { schema: TASK_DETAIL_OUTPUT, render: renderJson },
        async execute(args) {
            const title = args.title.trim();
            if (title.length === 0)
                return invalidRequest('title must contain non-empty text.');
            if (title.length > MAX_TITLE_CHARS)
                return invalidRequest(`title must be at most ${MAX_TITLE_CHARS} characters.`);
            if (args.instruction.trim().length === 0)
                return invalidRequest('instruction must contain non-empty text.');
            if (args.instruction.length > MAX_INSTRUCTION_CHARS)
                return invalidRequest(`instruction must be at most ${MAX_INSTRUCTION_CHARS} characters.`);
            let workspaceId;
            if (args.workspaceId !== undefined) {
                workspaceId = args.workspaceId.trim();
                if (workspaceId.length === 0)
                    return invalidRequest('workspaceId must contain non-empty text when provided.');
                if (workspaceId.length > MAX_WORKSPACE_ID_CHARS)
                    return invalidRequest(`workspaceId must be at most ${MAX_WORKSPACE_ID_CHARS} characters.`);
            }
            let cwd;
            if (args.cwd !== undefined) {
                cwd = args.cwd.trim();
                if (cwd.length === 0)
                    return invalidRequest('cwd must contain non-empty text when provided.');
                if (cwd.length > MAX_CWD_CHARS)
                    return invalidRequest(`cwd must be at most ${MAX_CWD_CHARS} characters.`);
            }
            if (workspaceId !== undefined && cwd !== undefined) {
                return invalidRequest('workspaceId and cwd cannot be combined.');
            }
            const request = {
                title,
                instruction: args.instruction,
                ...(workspaceId === undefined ? {} : { workspaceId }),
                ...(cwd === undefined ? {} : { cwd }),
            };
            try {
                return taskDetail(await apiOf(ctx).dispatchTask(request));
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_list',
        host: 'independent',
        description: 'List Sectary tasks with their statuses. Returns concise summaries; call sectary_task_view with a task id for details.',
        parameters: {},
        output: { schema: TASK_LIST_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute() {
            try {
                const tasks = await apiOf(ctx).listTasks();
                return { tasks: tasks.map(taskSummary) };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_view',
        host: 'independent',
        description: 'View one Sectary task by id, including its instruction, status, last reply, and any error.',
        parameters: {
            id: { type: 'string', required: true, description: 'Task id returned by sectary_task_dispatch or sectary_task_list.' },
        },
        output: { schema: TASK_DETAIL_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute(args) {
            const id = args.id.trim();
            if (id.length === 0)
                return invalidRequest('id must contain non-empty text.');
            if (id.length > MAX_ID_CHARS)
                return invalidRequest(`id must be at most ${MAX_ID_CHARS} characters.`);
            try {
                return taskDetail(await apiOf(ctx).getTask(id));
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_message',
        host: 'independent',
        description: 'Send a message to a Sectary task by id. Use followup to queue an ordinary next-turn prompt, or steer to submit input for the task\'s next step.',
        parameters: {
            id: { type: 'string', required: true, description: 'Task id.' },
            text: { type: 'string', required: true, description: 'Non-blank message text.' },
            mode: {
                type: 'string',
                enum: ['followup', 'steer'],
                description: 'followup queues the next-turn prompt; steer submits next-step input. Omit for the default behavior.',
            },
        },
        output: { schema: MESSAGE_OUTPUT, render: renderJson },
        async execute(args) {
            const id = args.id.trim();
            if (id.length === 0)
                return invalidRequest('id must contain non-empty text.');
            if (id.length > MAX_ID_CHARS)
                return invalidRequest(`id must be at most ${MAX_ID_CHARS} characters.`);
            if (args.text.trim().length === 0)
                return invalidRequest('text must contain non-empty text.');
            if (args.text.length > MAX_TEXT_CHARS)
                return invalidRequest(`text must be at most ${MAX_TEXT_CHARS} characters.`);
            const request = {
                id,
                text: args.text,
                ...(args.mode === undefined ? {} : { mode: args.mode }),
            };
            try {
                await apiOf(ctx).messageTask(request);
                return { accepted: true };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_cancel',
        host: 'independent',
        description: 'Cancel one Sectary task by id and report whether it was cancelled.',
        parameters: {
            id: { type: 'string', required: true, description: 'Task id.' },
        },
        output: { schema: CANCEL_OUTPUT, render: renderJson },
        async execute(args) {
            const id = args.id.trim();
            if (id.length === 0)
                return invalidRequest('id must contain non-empty text.');
            if (id.length > MAX_ID_CHARS)
                return invalidRequest(`id must be at most ${MAX_ID_CHARS} characters.`);
            try {
                const result = await apiOf(ctx).cancelTask(id);
                return { cancelled: result.cancelled };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
}
//# sourceMappingURL=agent.js.map