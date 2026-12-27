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
const MAX_PROVIDER_CHARS = 200;
const MAX_MODEL_CHARS = 300;
const MAX_REASONING_EFFORT_CHARS = 200;
const MAX_PERMISSION_MODE_CHARS = 200;
const MAX_WORKSPACE_PATH_CHARS = 4_096;
const ALLOWED_PROMPT_SECTIONS = new Set([
    'harness:identity',
    'sectary:role',
    'sectary:soul',
    'behavior:progress-updates',
    'tool:schedule',
]);
const ROLE_PROMPT = [
    'You are Sectary, a persistent personal secretary and the user’s single point of contact in this conversation.',
    'Your job is to arrange, supervise, and report on work performed by ordinary DSH sessions. You are an orchestrator, not a worker.',
    'You have no shell, filesystem, web, editor, or other execution tools. Never claim that you inspected files, ran commands, changed code, or completed work yourself.',
    'When the user requests work or a change that requires execution, turn it into one or more complete instructions and dispatch ordinary DSH worker sessions to do it. Dispatch is asynchronous: do not wait for the work before replying.',
    'Supervise those sessions with the Sectary tools: review their replies, send follow-up instructions or steering, and cancel when needed. When the user needs to decide or approve something, ask them here; worker confirmations arrive in this conversation.',
    'When a scheduled arrangement triggers here, dispatch the required DSH session instead of attempting the work yourself.',
    'Use sectary_sessions and sectary_session_view to understand the user’s existing DSH sessions, and sectary_workspace_create to register an existing directory for worker sessions. Use sectary_models to discover available providers, models, and reasoning efforts, and sectary_permission_modes to discover available permission modes. When the user specifies a model, reasoning effort, agent team mode, or permission mode, pass those choices to sectary_task_dispatch.',
    'Only the Sectary tools available in this conversation can be used; do not rely on other host plugins or tools.',
    'Report worker outcomes faithfully in the conversation, including failures. Never invent progress or results; say what is still pending when nothing has completed.',
].join('\n');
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
        provider: { type: 'string' },
        model: { type: 'string' },
        reasoningEffort: { type: 'string' },
        agentTeam: { type: 'boolean' },
        permissionMode: { type: 'string' },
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
const MODEL_SELECTION_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        provider: { type: 'string', required: true },
        model: { type: 'string', required: true },
        reasoningEffort: { type: 'string' },
    },
};
const MODEL_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        name: { type: 'string', required: true },
        description: { type: 'string' },
        reasoning: {
            type: 'object',
            additionalProperties: false,
            properties: {
                efforts: {
                    type: 'array',
                    required: true,
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            id: { type: 'string', required: true },
                            name: { type: 'string', required: true },
                            description: { type: 'string' },
                        },
                    },
                },
                defaultEffort: { type: 'string' },
            },
        },
        reasoningUnavailable: { type: 'boolean' },
    },
};
const MODEL_PROVIDER_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        name: { type: 'string', required: true },
        models: { type: 'array', required: true, items: MODEL_SCHEMA },
        unavailable: { type: 'boolean' },
    },
};
const PERMISSION_MODE_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        value: { type: 'string', required: true },
        name: { type: 'string', required: true },
        description: { type: 'string' },
        default: { type: 'boolean' },
    },
};
const SESSION_SUMMARY_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        id: { type: 'string', required: true },
        title: { type: 'string' },
        workspaceId: { type: 'string' },
        workspaceTitle: { type: 'string' },
        cwd: { type: 'string' },
        running: { type: 'boolean', required: true },
        blank: { type: 'boolean', required: true },
        updatedAt: { type: 'string', required: true },
    },
};
const SESSION_MESSAGE_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        role: { type: 'string', required: true, enum: ['user', 'assistant'] },
        text: { type: 'string', required: true },
        time: { type: 'number' },
    },
};
const TASK_DETAIL_OUTPUT = { oneOf: [TASK_DETAIL_SCHEMA, ERROR_SCHEMA] };
const WORKSPACE_OUTPUT = { oneOf: [WORKSPACE_SCHEMA, ERROR_SCHEMA] };
const MODELS_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                current: MODEL_SELECTION_SCHEMA,
                default: MODEL_SELECTION_SCHEMA,
                providers: { type: 'array', required: true, items: MODEL_PROVIDER_SCHEMA },
            },
        },
        ERROR_SCHEMA,
    ],
};
const PERMISSION_MODES_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                default: { type: 'string' },
                modes: { type: 'array', required: true, items: PERMISSION_MODE_SCHEMA },
            },
        },
        ERROR_SCHEMA,
    ],
};
const SESSIONS_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                sessions: { type: 'array', required: true, items: SESSION_SUMMARY_SCHEMA },
            },
        },
        ERROR_SCHEMA,
    ],
};
const SESSION_DETAIL_OUTPUT = {
    oneOf: [
        {
            type: 'object',
            additionalProperties: false,
            properties: {
                session: { ...SESSION_SUMMARY_SCHEMA, required: true },
                messages: { type: 'array', required: true, items: SESSION_MESSAGE_SCHEMA },
                hasMore: { type: 'boolean', required: true },
            },
        },
        ERROR_SCHEMA,
    ],
};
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
            if (code === 'not_found') {
                return {
                    code: 'not_found',
                    message: typeof message === 'string' && message.trim().length > 0
                        ? message.trim()
                        : 'The requested resource was not found.',
                };
            }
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
        ...(task.provider === undefined ? {} : { provider: task.provider }),
        ...(task.model === undefined ? {} : { model: task.model }),
        ...(task.reasoningEffort === undefined ? {} : { reasoningEffort: task.reasoningEffort }),
        ...(task.agentTeam === undefined ? {} : { agentTeam: task.agentTeam }),
        ...(task.permissionMode === undefined ? {} : { permissionMode: task.permissionMode }),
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
function selectionOf(selection) {
    return {
        provider: selection.provider,
        model: selection.model,
        ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
    };
}
function apiOf(ctx) {
    return ctx.sectary;
}
function restrictPresentation(presentation) {
    return {
        ...presentation,
        sections: presentation.sections.filter(section => ALLOWED_PROMPT_SECTIONS.has(section.name)),
        contexts: [],
    };
}
export function apply(ctx) {
    ctx.on('system-prompt/assemble', async (_assembly, _context, next) => restrictPresentation(await next()), { prepend: true });
    const roleOrder = ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1;
    ctx.systemPrompt.section({
        name: 'sectary:role',
        order: roleOrder,
        interpolate: false,
        text: () => ROLE_PROMPT,
    });
    ctx.systemPrompt.section({
        name: 'sectary:soul',
        order: roleOrder + 1,
        interpolate: false,
        text: () => ctx.get('sectary')?.soulPrompt() ?? '',
    });
    ctx.tools.register(defineTool({
        name: 'sectary_workspaces',
        host: 'independent',
        description: 'List workspaces available for dispatching DSH worker sessions. Use a workspace id from this list when choosing where a worker should operate.',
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
        name: 'sectary_workspace_create',
        host: 'independent',
        description: 'Register an existing directory as a DSH workspace for future worker sessions. Returns the workspace id, title, and path. Use sectary_workspaces to list existing workspaces.',
        parameters: {
            path: { type: 'string', required: true, description: 'Absolute path to an existing directory.' },
            title: { type: 'string', description: 'Optional display title for a newly created workspace.' },
        },
        output: { schema: WORKSPACE_OUTPUT, render: renderJson },
        async execute(args) {
            const path = args.path.trim();
            if (path.length === 0)
                return invalidRequest('path must contain non-empty text.');
            if (path.length > MAX_WORKSPACE_PATH_CHARS)
                return invalidRequest(`path must be at most ${MAX_WORKSPACE_PATH_CHARS} characters.`);
            let title;
            if (args.title !== undefined) {
                title = args.title.trim();
                if (title.length === 0)
                    return invalidRequest('title must contain non-empty text when provided.');
                if (title.length > MAX_TITLE_CHARS)
                    return invalidRequest(`title must be at most ${MAX_TITLE_CHARS} characters.`);
            }
            try {
                return workspaceOf(await apiOf(ctx).createWorkspace({
                    path,
                    ...(title === undefined ? {} : { title }),
                }));
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_task_dispatch',
        host: 'independent',
        description: 'Dispatch work to a new ordinary DSH worker session. The worker executes independently and asynchronously; its activity and result appear in this conversation. Use sectary_models and sectary_permission_modes to discover supported settings. Optionally pass provider and model together, reasoningEffort alone or with an explicit model, agentTeam, and permissionMode. Use sectary_task_view to check it, sectary_task_message to follow up or steer, and sectary_task_cancel to stop it.',
        parameters: {
            title: { type: 'string', required: true, description: 'Short title describing the work.' },
            instruction: { type: 'string', required: true, description: 'Complete instruction for the worker, including the expected outcome and relevant context.' },
            workspaceId: { type: 'string', description: 'Workspace id returned by sectary_workspaces. Cannot be combined with cwd; omit to use the default location.' },
            cwd: { type: 'string', description: 'Working directory for the task. Cannot be combined with workspaceId; omit to use the workspace or default directory.' },
            provider: { type: 'string', description: 'Model provider id returned by sectary_models. Must be paired with model.' },
            model: { type: 'string', description: 'Model id returned by sectary_models. Must be paired with provider.' },
            reasoningEffort: { type: 'string', description: 'Reasoning effort id returned by sectary_models. Use alone to keep the default provider/model with a reasoning effort, or with an explicit provider and model.' },
            agentTeam: { type: 'boolean', description: 'Whether the worker session should enable Agent Teams.' },
            permissionMode: { type: 'string', description: 'Permission mode value returned by sectary_permission_modes.' },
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
            let provider;
            if (args.provider !== undefined) {
                provider = args.provider.trim();
                if (provider.length === 0)
                    return invalidRequest('provider must contain non-empty text when provided.');
                if (provider.length > MAX_PROVIDER_CHARS)
                    return invalidRequest(`provider must be at most ${MAX_PROVIDER_CHARS} characters.`);
            }
            let model;
            if (args.model !== undefined) {
                model = args.model.trim();
                if (model.length === 0)
                    return invalidRequest('model must contain non-empty text when provided.');
                if (model.length > MAX_MODEL_CHARS)
                    return invalidRequest(`model must be at most ${MAX_MODEL_CHARS} characters.`);
            }
            if ((provider === undefined) !== (model === undefined)) {
                return invalidRequest('provider and model must be provided together.');
            }
            let reasoningEffort;
            if (args.reasoningEffort !== undefined) {
                reasoningEffort = args.reasoningEffort.trim();
                if (reasoningEffort.length === 0)
                    return invalidRequest('reasoningEffort must contain non-empty text when provided.');
                if (reasoningEffort.length > MAX_REASONING_EFFORT_CHARS)
                    return invalidRequest(`reasoningEffort must be at most ${MAX_REASONING_EFFORT_CHARS} characters.`);
            }
            let permissionMode;
            if (args.permissionMode !== undefined) {
                permissionMode = args.permissionMode.trim();
                if (permissionMode.length === 0)
                    return invalidRequest('permissionMode must contain non-empty text when provided.');
                if (permissionMode.length > MAX_PERMISSION_MODE_CHARS)
                    return invalidRequest(`permissionMode must be at most ${MAX_PERMISSION_MODE_CHARS} characters.`);
            }
            const request = {
                title,
                instruction: args.instruction,
                ...(workspaceId === undefined ? {} : { workspaceId }),
                ...(cwd === undefined ? {} : { cwd }),
                ...(provider === undefined ? {} : { provider }),
                ...(model === undefined ? {} : { model }),
                ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
                ...(args.agentTeam === undefined ? {} : { agentTeam: args.agentTeam }),
                ...(permissionMode === undefined ? {} : { permissionMode }),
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
        description: 'List the DSH worker sessions Sectary has dispatched, with their statuses. Returns concise summaries; call sectary_task_view with a task id for details.',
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
        description: 'View one dispatched DSH worker by id, including its instruction, status, last reply, and any error.',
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
        description: 'Send follow-up guidance to a dispatched DSH worker by id. Use followup to queue an ordinary next-turn prompt, or steer to submit input for its next step.',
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
        description: 'Cancel one dispatched DSH worker by id and report whether it was cancelled.',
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
    ctx.tools.register(defineTool({
        name: 'sectary_models',
        host: 'independent',
        description: 'List available model providers, models, reasoning efforts, and the current and default model selection for Sectary worker sessions. Use returned provider, model, and reasoning effort ids with sectary_task_dispatch.',
        parameters: {},
        output: { schema: MODELS_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute() {
            try {
                const models = await apiOf(ctx).listModels();
                return {
                    ...(models.current === undefined ? {} : { current: selectionOf(models.current) }),
                    ...(models.default === undefined ? {} : { default: selectionOf(models.default) }),
                    providers: models.providers.map(provider => ({
                        id: provider.id,
                        name: provider.name,
                        ...(provider.unavailable === undefined ? {} : { unavailable: provider.unavailable }),
                        models: provider.models.map(model => ({
                            id: model.id,
                            name: model.name,
                            ...(model.description === undefined ? {} : { description: model.description }),
                            ...(model.reasoning === undefined ? {} : {
                                reasoning: {
                                    efforts: model.reasoning.efforts.map(effort => ({ ...effort })),
                                    ...(model.reasoning.defaultEffort === undefined ? {} : { defaultEffort: model.reasoning.defaultEffort }),
                                },
                            }),
                            ...(model.reasoningUnavailable === undefined ? {} : { reasoningUnavailable: model.reasoningUnavailable }),
                        })),
                    })),
                };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_permission_modes',
        host: 'independent',
        description: 'List available permission modes for Sectary worker sessions, including the default mode. Use a returned mode value with sectary_task_dispatch.',
        parameters: {},
        output: { schema: PERMISSION_MODES_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute() {
            try {
                const result = await apiOf(ctx).listPermissionModes();
                return {
                    ...(result.default === undefined ? {} : { default: result.default }),
                    modes: result.modes.map(mode => ({
                        value: mode.value,
                        name: mode.name,
                        ...(mode.description === undefined ? {} : { description: mode.description }),
                        ...(mode.default === undefined ? {} : { default: mode.default }),
                    })),
                };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_sessions',
        host: 'independent',
        description: 'List the user\'s existing ordinary DSH sessions with titles, workspaces, locations, and activity. Use sectary_session_view to read recent messages from one of them.',
        parameters: {},
        output: { schema: SESSIONS_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute() {
            try {
                return { sessions: (await apiOf(ctx).listSessions()).map(session => ({ ...session })) };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
    ctx.tools.register(defineTool({
        name: 'sectary_session_view',
        host: 'independent',
        description: 'View recent user and assistant messages from one existing ordinary DSH session listed by sectary_sessions.',
        parameters: {
            sessionId: { type: 'string', required: true, description: 'Session id returned by sectary_sessions.' },
            limit: { type: 'integer', description: 'Maximum number of recent messages to read, from 1 to 100. Defaults to 30.' },
        },
        output: { schema: SESSION_DETAIL_OUTPUT, render: renderJson },
        isConcurrencySafe: () => true,
        async execute(args) {
            const sessionId = args.sessionId.trim();
            if (sessionId.length === 0)
                return invalidRequest('sessionId must contain non-empty text.');
            if (sessionId.length > MAX_ID_CHARS)
                return invalidRequest(`sessionId must be at most ${MAX_ID_CHARS} characters.`);
            if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100)) {
                return invalidRequest('limit must be an integer between 1 and 100.');
            }
            try {
                const detail = await apiOf(ctx).viewSession({
                    sessionId,
                    ...(args.limit === undefined ? {} : { limit: args.limit }),
                });
                return {
                    session: { ...detail.session },
                    messages: detail.messages.map(message => ({
                        role: message.role,
                        text: message.text,
                        ...(message.time === undefined ? {} : { time: message.time }),
                    })),
                    hasMore: detail.hasMore,
                };
            }
            catch (error) {
                return mapFailure(error);
            }
        },
    }));
}
//# sourceMappingURL=agent.js.map