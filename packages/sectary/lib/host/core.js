import { Service } from '@deepseek-ai/cordis';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { z } from 'zod';
import { installModelSelection } from '@deepseek-ai/dsh-agent';
import { ScheduleId, ScheduleInputError } from '@deepseek-ai/dsh-schedule';
import { SessionId } from '@deepseek-ai/dsh-session';
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import { dshHomeDisplay, dshPath, resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { SECTARY_API_BASE, SECTARY_DOMAIN, SECTARY_PRESET, SECTARY_RPC_CHANNEL, SECTARY_SOUL_MAX_BYTES, SECTARY_VERSION } from '../shared.js';
import { EventHub } from './events.js';
import { SoulStore } from './soul.js';
import { SectaryError, errorMessage } from './errors.js';
import { parseRequest, taskIdSchema, taskMessageSchema, dispatchTaskSchema, workspaceCreateSchema, sessionViewSchema, scheduleCreateSchema, scheduleUpdateSchema, soulWriteSchema, tokenCreateSchema, tokenRevokeSchema, conversationHistorySchema, conversationSendSchema, eventsPollSchema, modelSelectSchema } from './protocol.js';
import { dispatchOperation, handleRpc, mountApiRoute } from './ops.js';
const taskStatusSchema = z.enum(['pending_dispatch', 'running', 'waiting_interaction', 'completed', 'failed', 'cancelled', 'orphaned']);
const taskRecordSchema = z.strictObject({
    id: z.string(),
    requestId: z.string().optional(),
    title: z.string(),
    instruction: z.string(),
    workerSessionId: z.string(),
    status: taskStatusSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
    workspaceId: z.string().optional(),
    cwd: z.string().optional(),
    agentPreset: z.string().optional(),
    provider: z.string().optional(),
    model: z.string().optional(),
    reasoningEffort: z.string().optional(),
    agentTeam: z.boolean().optional(),
    permissionMode: z.string().optional(),
    lastReply: z.string().optional(),
    error: z.string().optional(),
    notifiedKey: z.string().optional(),
});
const tokenRecordSchema = z.strictObject({
    id: z.string(),
    hash: z.string(),
    prefix: z.string(),
    label: z.string(),
    scopes: z.array(z.enum(['read', 'write'])),
    createdAt: z.string(),
    lastUsedAt: z.string().optional(),
});
const coreGlobalSchema = z.strictObject({ coreSessionId: z.string().optional() });
const sectaryDomain = defineDomain({
    name: SECTARY_DOMAIN,
    version: 1,
    global: { schema: coreGlobalSchema, initial: {} },
    tables: {
        tasks: domainTable(taskRecordSchema),
        tokens: domainTable(tokenRecordSchema),
    },
});
function textOf(content) {
    return content.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text).join('');
}
function optional(value) {
    return value ?? {};
}
export class SectaryService extends Service {
    eventBufferSize;
    maxPollTimeoutMs;
    dataDir;
    hub;
    soul;
    domain;
    coreHandle;
    coreId;
    coreState = 'starting';
    coreError;
    history = new Map();
    toolNames = new Map();
    attempts = new Map();
    pending = new Map();
    workerIndex = new Map();
    workerReplies = new Map();
    preWaitStatus = new Map();
    taskQueues = new Map();
    notifyKeys = new Map();
    coreTurn;
    coreStep;
    dispatchTail = Promise.resolve();
    controlTail = Promise.resolve();
    stopPromise;
    startPromise;
    stopping = false;
    listenersRegistered = false;
    routesMounted = false;
    constructor(ctx, config = {}) {
        super(ctx, 'sectary');
        this.eventBufferSize = config.eventBufferSize ?? 512;
        this.maxPollTimeoutMs = config.maxPollTimeoutMs ?? 30_000;
        this.hub = new EventHub(this.eventBufferSize, this.maxPollTimeoutMs);
        this.dataDir = dshPath('data', 'sectary');
        const home = resolveDshHome();
        const displayRoot = dshHomeDisplay(home);
        this.soul = new SoulStore(dshPath('config', 'sectary', 'SOUL.md'), `${displayRoot}/config/sectary/SOUL.md`, SECTARY_SOUL_MAX_BYTES);
    }
    start() {
        this.startPromise ??= this.initialize();
        return this.startPromise;
    }
    stop() {
        if (this.stopPromise !== undefined)
            return this.stopPromise;
        this.stopping = true;
        this.hub.shutdown();
        this.rejectAllPending();
        this.stopPromise = (async () => {
            const handle = this.coreHandle;
            this.coreHandle = undefined;
            if (handle !== undefined) {
                try {
                    await handle.dispose();
                }
                catch (error) {
                    this.warn('failed to release core handle', error);
                }
            }
            const domain = this.domain;
            this.domain = undefined;
            if (domain !== undefined) {
                try {
                    await domain.close();
                }
                catch (error) {
                    this.warn('failed to close storage domain', error);
                }
            }
        })();
        return this.stopPromise;
    }
    soulPrompt() {
        return this.soul.prompt();
    }
    async status() {
        await this.ensureStarted();
        const soul = await this.soul.read();
        return {
            version: SECTARY_VERSION,
            state: this.coreState,
            preset: SECTARY_PRESET,
            cwd: this.dataDir,
            ...(this.coreId === undefined ? {} : { sessionId: String(this.coreId) }),
            soul: soul.state,
            apiBasePath: SECTARY_API_BASE,
            ...(this.coreError === undefined ? {} : { error: this.coreError }),
        };
    }
    resetCore() {
        return this.enqueueControl(() => this.doResetCore());
    }
    async soulRead() {
        await this.ensureStarted();
        return this.soul.read();
    }
    async soulWrite(input) {
        const parsed = parseRequest(soulWriteSchema, input);
        await this.ensureStarted();
        return this.soul.write(parsed.content);
    }
    async soulReset() {
        await this.ensureStarted();
        return this.soul.reset();
    }
    async modelCatalog() {
        await this.ensureStarted();
        const defaultSelection = selectionView(this.ctx.agentDefaultModel.currentSelection());
        const currentSelection = this.coreHandle?.agent.model.current() ?? this.ctx.agentDefaultModel.currentSelection();
        const providers = [];
        for (const provider of this.ctx.llm.listProviders()) {
            let models = [];
            let unavailable = false;
            try {
                const listed = await this.ctx.llm.listModels(provider.id);
                models = await Promise.all(listed.map(async (model) => {
                    let reasoning;
                    let reasoningUnavailable = false;
                    try {
                        const resolved = await this.ctx.llm.resolveModelInfo(provider.id, model.id);
                        if (resolved.reasoning !== undefined) {
                            reasoning = {
                                efforts: resolved.reasoning.efforts.map(effort => ({
                                    id: String(effort.id),
                                    name: effort.name,
                                    ...(effort.description === undefined ? {} : { description: effort.description }),
                                })),
                                ...(resolved.reasoning.defaultEffort === undefined ? {} : { defaultEffort: String(resolved.reasoning.defaultEffort) }),
                            };
                        }
                    }
                    catch {
                        reasoningUnavailable = true;
                    }
                    return {
                        id: model.id,
                        name: model.name,
                        ...(model.description === undefined ? {} : { description: model.description }),
                        ...(reasoning === undefined ? {} : { reasoning }),
                        ...(reasoningUnavailable ? { reasoningUnavailable: true } : {}),
                    };
                }));
            }
            catch {
                unavailable = true;
            }
            providers.push({ id: provider.id, name: provider.name, models, ...(unavailable ? { unavailable: true } : {}) });
        }
        return {
            state: this.coreState,
            ...(currentSelection === undefined ? {} : { current: selectionView(currentSelection) }),
            ...(defaultSelection === undefined ? {} : { default: defaultSelection }),
            providers,
        };
    }
    async listModels() {
        const catalog = await this.modelCatalog();
        return {
            ...(catalog.current === undefined ? {} : { current: catalog.current }),
            ...(catalog.default === undefined ? {} : { default: catalog.default }),
            providers: catalog.providers,
        };
    }
    async modelSelect(input) {
        const parsed = parseRequest(modelSelectSchema, input);
        const handle = await this.requireCore();
        const selection = {
            provider: parsed.provider,
            model: parsed.model,
            ...(parsed.reasoningEffort === undefined || parsed.reasoningEffort === null
                ? {}
                : { reasoningEffort: parsed.reasoningEffort }),
        };
        try {
            if (!await this.ctx.llm.isModelInCatalog(selection.provider, selection.model)) {
                throw new Error('model is not available');
            }
            await this.ctx.llm.resolveCallConfig(selection);
        }
        catch {
            throw new SectaryError('invalid_request', 'invalid request: model selection is not available', 400);
        }
        handle.agent.model.select(selection);
        this.publishInvalidate(['model']);
        return this.modelCatalog();
    }
    eventsPoll(request, signal) {
        return this.hub.poll(request, signal);
    }
    async conversationHistory(input) {
        const parsed = parseRequest(conversationHistorySchema, input);
        await this.ensureStarted();
        const all = this.sortedMessages();
        const limit = parsed.limit ?? 100;
        const filtered = parsed.before === undefined ? all : all.filter(message => (message.seq ?? 0) < parsed.before);
        const truncated = filtered.length > limit;
        const messages = filtered.slice(Math.max(0, filtered.length - limit));
        const first = messages[0];
        const agent = this.coreHandle?.agent;
        return {
            messages,
            active: this.coreState === 'ready' && agent !== undefined,
            running: agent?.status === 'running',
            truncated,
            ...(truncated && first?.seq !== undefined ? { nextBefore: first.seq } : {}),
        };
    }
    async conversationSend(input) {
        const parsed = parseRequest(conversationSendSchema, input);
        const handle = await this.requireCore();
        const agent = handle.agent;
        const requestId = parsed.requestId;
        if (requestId !== undefined) {
            const existing = [...this.sortedMessages()].some(message => message.role === 'user' && message.id === requestId)
                || shallowInbox(agent).some(message => String(message.id) === requestId);
            if (existing)
                return { accepted: true, messageId: requestId };
        }
        const base = createUserMessage({ content: [{ type: 'text', text: parsed.text }], source: { kind: 'user' } });
        const message = requestId === undefined ? base : { ...base, id: requestId };
        try {
            if (parsed.mode === 'steer')
                agent.steer(message);
            else
                agent.followup(message);
        }
        catch (error) {
            throw new SectaryError('unavailable', 'unable to deliver message to the internal session', 503, { resource: 'core' });
        }
        return { accepted: true, messageId: String(message.id) };
    }
    async conversationCancel() {
        await this.ensureStarted();
        const handle = this.coreHandle;
        if (handle === undefined || this.coreState !== 'ready')
            return { cancelled: false };
        const agent = handle.agent;
        const active = agent.status === 'running' || shallowInbox(agent).length > 0;
        try {
            agent.cancel({ kind: 'user' });
        }
        catch (error) {
            this.warn('failed to cancel internal session', error);
        }
        return { cancelled: active };
    }
    async listInteractions() {
        await this.ensureStarted();
        return [...this.pending.values()].map(entry => entry.interaction).sort((left, right) => left.createdAt - right.createdAt);
    }
    async answerInteraction(interactionId, response) {
        await this.ensureStarted();
        const entry = this.pending.get(interactionId);
        if (entry === undefined)
            return { ok: false };
        if (entry.interaction.kind === 'question') {
            if (response.answers === undefined) {
                throw new SectaryError('invalid_request', 'invalid request: answers are required for a question interaction', 400);
            }
        }
        else if (response.decision !== 'allow' && response.decision !== 'reject') {
            throw new SectaryError('invalid_request', 'invalid request: decision must be allow or reject for an approval interaction', 400);
        }
        this.pending.delete(interactionId);
        this.publishResolved(interactionId);
        entry.resolve(response);
        await this.afterInteraction(entry);
        return { ok: true };
    }
    async dispatchTask(request) {
        const parsed = parseRequest(dispatchTaskSchema, request);
        const input = {
            title: parsed.title,
            instruction: parsed.instruction,
            ...(parsed.requestId === undefined ? {} : { requestId: parsed.requestId }),
            ...(parsed.workspaceId === undefined ? {} : { workspaceId: parsed.workspaceId }),
            ...(parsed.cwd === undefined ? {} : { cwd: parsed.cwd }),
            ...(parsed.agentPreset === undefined ? {} : { agentPreset: parsed.agentPreset }),
            ...(parsed.provider === undefined ? {} : { provider: parsed.provider }),
            ...(parsed.model === undefined ? {} : { model: parsed.model }),
            ...(parsed.reasoningEffort === undefined ? {} : { reasoningEffort: parsed.reasoningEffort }),
            ...(parsed.agentTeam === undefined ? {} : { agentTeam: parsed.agentTeam }),
            ...(parsed.permissionMode === undefined ? {} : { permissionMode: parsed.permissionMode }),
        };
        return this.enqueueDispatch(() => this.doDispatchTask(input));
    }
    async listTasks() {
        await this.ensureStarted();
        const domain = this.requireDomainSync();
        const views = [];
        for (const [id, record] of domain.table('tasks').entries())
            views.push(this.taskView({ ...record, id: record.id ?? id }));
        return views.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }
    async getTask(id) {
        const parsed = parseRequest(taskIdSchema, { id });
        await this.ensureStarted();
        const record = this.requireDomainSync().table('tasks').get(parsed.id);
        if (record === undefined)
            throw new SectaryError('task_not_found', 'task not found', 404);
        return this.taskView({ ...record, id: record.id ?? parsed.id });
    }
    async messageTask(request) {
        const parsed = parseRequest(taskMessageSchema, request);
        await this.ensureStarted();
        const record = this.requireDomainSync().table('tasks').get(parsed.id);
        if (record === undefined)
            throw new SectaryError('task_not_found', 'task not found', 404);
        const prompt = {
            requestId: randomUUID(),
            sessionId: SessionId(record.workerSessionId),
            mode: parsed.mode === 'steer' ? 'steer' : 'queue',
            content: [{ type: 'text', text: parsed.text }],
        };
        try {
            await this.ctx.sessionController.prompt(prompt, new AbortController().signal);
        }
        catch (error) {
            throw new SectaryError('unavailable', 'unable to deliver message to worker session', 503);
        }
        await this.queueTask(parsed.id, async () => {
            const table = this.requireDomainSync().table('tasks');
            const current = table.get(parsed.id);
            if (current === undefined)
                return;
            const { error: _previous, ...rest } = current;
            const next = { ...rest, status: 'running', updatedAt: new Date().toISOString() };
            await table.put(parsed.id, next);
            this.publishInvalidate(['tasks']);
        });
        return { accepted: true };
    }
    async cancelTask(id) {
        const parsed = parseRequest(taskIdSchema, { id });
        await this.ensureStarted();
        const record = this.requireDomainSync().table('tasks').get(parsed.id);
        if (record === undefined)
            throw new SectaryError('task_not_found', 'task not found', 404);
        if (record.status === 'completed' || record.status === 'failed' || record.status === 'cancelled' || record.status === 'orphaned') {
            return { cancelled: false };
        }
        const workerId = SessionId(record.workerSessionId);
        const agent = this.ctx.agents.get(workerId);
        const pendingNow = this.hasPendingFor(record.workerSessionId);
        const active = agent !== undefined
            ? agent.status === 'running' || shallowInbox(agent).length > 0 || pendingNow
            : true;
        if (agent !== undefined) {
            try {
                agent.cancel({ kind: 'user' });
            }
            catch (error) {
                this.warn('failed to cancel worker session', error);
            }
        }
        this.rejectPendingFor(record.workerSessionId);
        await this.queueTask(parsed.id, async () => {
            const table = this.requireDomainSync().table('tasks');
            const current = table.get(parsed.id);
            if (current === undefined)
                return;
            const next = { ...current, status: 'cancelled', updatedAt: new Date().toISOString() };
            await table.put(parsed.id, next);
            this.publishInvalidate(['tasks', 'interactions']);
        });
        return { cancelled: active };
    }
    async listWorkspaces() {
        await this.ensureStarted();
        try {
            return this.ctx.workspaceRegistry.list().map(workspace => this.workspaceView(workspace));
        }
        catch (error) {
            throw new SectaryError('unavailable', 'workspace registry is unavailable', 503);
        }
    }
    async createWorkspace(input) {
        const parsed = parseRequest(workspaceCreateSchema, input);
        await this.ensureStarted();
        let registry;
        try {
            registry = this.ctx.workspaceRegistry;
        }
        catch {
            registry = undefined;
        }
        if (registry === undefined || typeof registry.create !== 'function') {
            throw new SectaryError('unavailable', 'workspace registry is unavailable', 503, { resource: 'workspaceRegistry' });
        }
        try {
            const workspace = parsed.title === undefined ? await registry.create(parsed.path) : await registry.create(parsed.path, parsed.title);
            return this.workspaceView(workspace);
        }
        catch (error) {
            if (isWorkspaceInputError(error)) {
                const detail = errorMessage(error).trim().slice(0, 300);
                throw new SectaryError('invalid_request', detail.length > 0 ? `invalid request: ${detail}` : 'invalid request: workspace path is not usable', 400);
            }
            this.warn('failed to create workspace', error);
            throw new SectaryError('unavailable', 'workspace registry is unavailable', 503, { resource: 'workspaceRegistry' });
        }
    }
    async listPermissionModes() {
        await this.ensureStarted();
        const service = this.permissionPresetsService();
        if (service === undefined)
            throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
        let catalog;
        try {
            catalog = service.catalog();
        }
        catch (error) {
            this.warn('failed to read permission modes', error);
            throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
        }
        if (catalog === null || typeof catalog !== 'object' || !Array.isArray(catalog.options)) {
            throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
        }
        const defaultPreset = typeof catalog.defaultPreset === 'string' && catalog.defaultPreset.length > 0 ? catalog.defaultPreset : undefined;
        const modes = [];
        for (const option of catalog.options) {
            if (option === null || typeof option !== 'object' || typeof option.value !== 'string' || typeof option.name !== 'string')
                continue;
            modes.push({
                value: option.value,
                name: option.name,
                ...(typeof option.description === 'string' && option.description.length > 0 ? { description: option.description } : {}),
                ...(defaultPreset !== undefined && option.value === defaultPreset ? { default: true } : {}),
            });
        }
        return { ...(defaultPreset === undefined ? {} : { default: defaultPreset }), modes };
    }
    async listSessions() {
        await this.ensureStarted();
        try {
            const page = await this.ctx.sessionController.list({}, new AbortController().signal);
            const workspaceBySession = new Map();
            for (const workspace of this.ctx.workspaceRegistry.list()) {
                for (const sessionId of workspace.sessionIds) {
                    workspaceBySession.set(String(sessionId), { id: String(workspace.id), title: workspace.title });
                }
            }
            const rows = [];
            for (const item of page.items) {
                if (item.origin === 'subagent' || item.origin === 'side')
                    continue;
                if (this.coreId !== undefined && String(item.sessionId) === String(this.coreId))
                    continue;
                const workspace = workspaceBySession.get(String(item.sessionId));
                const title = sessionTitle(item);
                const cwd = typeof item.cwd === 'string' && item.cwd.length > 0 ? item.cwd : undefined;
                const view = {
                    id: String(item.sessionId),
                    ...(title === undefined ? {} : { title }),
                    ...(workspace === undefined ? {} : { workspaceId: workspace.id, workspaceTitle: workspace.title }),
                    ...(cwd === undefined ? {} : { cwd }),
                    running: item.running === true,
                    blank: item.blank === true,
                    updatedAt: new Date(item.updatedAt).toISOString(),
                };
                rows.push({ updatedAt: item.updatedAt, view });
            }
            rows.sort((left, right) => right.updatedAt - left.updatedAt);
            return rows.map(row => row.view);
        }
        catch (error) {
            if (error instanceof SectaryError)
                throw error;
            this.warn('failed to list sessions', error);
            throw new SectaryError('unavailable', 'unable to list sessions', 503);
        }
    }
    async viewSession(input) {
        const parsed = parseRequest(sessionViewSchema, input);
        await this.ensureStarted();
        const sessions = await this.listSessions();
        const session = sessions.find(item => item.id === parsed.sessionId);
        if (session === undefined)
            throw new SectaryError('not_found', 'session not found', 404);
        const limit = parsed.limit ?? 30;
        const page = await this.ctx.sessionController.events({
            address: { kind: 'session', sessionId: SessionId(parsed.sessionId) },
            maxMessages: Math.min(100, Math.max(1, limit)),
        }, new AbortController().signal).catch((error) => {
            if (isSessionNotFoundError(error))
                throw new SectaryError('not_found', 'session not found', 404);
            this.warn('failed to read session events', error);
            throw new SectaryError('unavailable', 'unable to read session history', 503);
        });
        const messages = [];
        for (const record of page.records) {
            if (record.type !== 'event')
                continue;
            const event = record.event;
            if (event.type === 'user/message') {
                const data = objectOf(event.data);
                if (objectOf(data?.source)?.kind !== 'user')
                    continue;
                const text = contentText(data?.content);
                if (text.trim().length === 0)
                    continue;
                messages.push({ role: 'user', text, ...(typeof event.time === 'number' ? { time: event.time } : {}) });
            }
            else if (event.type === 'assistant/message') {
                const data = objectOf(event.data);
                const text = contentText(objectOf(data?.message)?.content);
                if (text.trim().length === 0)
                    continue;
                messages.push({ role: 'assistant', text, ...(typeof event.time === 'number' ? { time: event.time } : {}) });
            }
        }
        return { session, messages, hasMore: page.hasMore === true };
    }
    async listSchedules() {
        await this.ensureStarted();
        const coreId = this.coreId;
        if (coreId === undefined)
            return [];
        try {
            const entries = await this.ctx.schedule.catalog();
            return entries.filter(entry => this.scheduleInvolves(entry, coreId)).map(entry => this.scheduleView(entry, coreId));
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    async createSchedule(input) {
        const parsed = parseRequest(scheduleCreateSchema, input);
        await this.ensureStarted();
        const coreId = this.requireCoreId();
        try {
            const entry = await this.ctx.schedule.create({
                title: parsed.title,
                prompt: parsed.prompt,
                timing: { kind: 'rrule', rrule: parsed.rrule },
                target: { kind: 'session', sessionId: coreId },
            }, coreId);
            return this.scheduleView(entry, coreId);
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    async updateSchedule(input) {
        const parsed = parseRequest(scheduleUpdateSchema, input);
        await this.ensureStarted();
        const coreId = this.requireCoreId();
        await this.assertScheduleAccessible(parsed.id, coreId);
        const patch = {};
        if (parsed.title !== undefined)
            patch.title = parsed.title;
        if (parsed.prompt !== undefined)
            patch.prompt = parsed.prompt;
        if (parsed.rrule !== undefined)
            patch.timing = { kind: 'rrule', rrule: parsed.rrule };
        if (parsed.active !== undefined)
            patch.active = parsed.active;
        try {
            const result = await this.ctx.schedule.edit({
                id: ScheduleId(parsed.id),
                action: 'update',
                patch,
                ...(parsed.expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt: parsed.expectedUpdatedAt }),
            }, coreId);
            return this.scheduleResult(result, coreId);
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    async runSchedule(id) {
        const parsed = parseRequest(taskIdSchema, { id });
        await this.ensureStarted();
        const coreId = this.requireCoreId();
        await this.assertScheduleAccessible(parsed.id, coreId);
        try {
            const result = await this.ctx.schedule.run({ id: ScheduleId(parsed.id) });
            if ('code' in result) {
                if (result.code === 'schedule_not_found')
                    throw new SectaryError('schedule_not_found', 'schedule not found', 404);
                throw new SectaryError('schedule_execution_pending', 'schedule execution is already pending', 409);
            }
            return { queued: true };
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    async deleteSchedule(id) {
        const parsed = parseRequest(taskIdSchema, { id });
        await this.ensureStarted();
        const coreId = this.requireCoreId();
        await this.assertScheduleAccessible(parsed.id, coreId);
        try {
            const result = await this.ctx.schedule.edit({ id: ScheduleId(parsed.id), action: 'delete' }, coreId);
            if ('code' in result) {
                if (result.code === 'schedule_not_found')
                    throw new SectaryError('schedule_not_found', 'schedule not found', 404);
                throw new SectaryError('schedule_conflict', 'schedule changed since it was read', 409);
            }
            if ('deleted' in result && result.deleted === true)
                return { deleted: true };
            throw new SectaryError('schedule_not_found', 'schedule not found', 404);
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    async listTokens() {
        await this.ensureStarted();
        const table = this.requireDomainSync().table('tokens');
        return [...table.entries()].map(([, record]) => tokenView(record));
    }
    async createToken(input) {
        const parsed = parseRequest(tokenCreateSchema, input);
        await this.ensureStarted();
        const table = this.requireDomainSync().table('tokens');
        const scopes = [...new Set(parsed.scopes)];
        const token = `sect_${randomBytes(24).toString('base64url')}`;
        const record = {
            id: `token-${randomUUID()}`,
            hash: hashToken(token),
            prefix: token.slice(0, 12),
            label: parsed.label,
            scopes,
            createdAt: new Date().toISOString(),
        };
        await table.put(record.id, record);
        this.publishInvalidate(['tokens']);
        return { token, view: tokenView(record) };
    }
    async revokeToken(input) {
        const parsed = parseRequest(tokenRevokeSchema, input);
        await this.ensureStarted();
        const table = this.requireDomainSync().table('tokens');
        const removed = await table.delete(parsed.id);
        if (!removed)
            throw new SectaryError('not_found', 'token not found', 404);
        this.publishInvalidate(['tokens']);
        return { revoked: true };
    }
    async verifyToken(token) {
        await this.ensureStarted();
        let table;
        try {
            table = this.requireDomainSync().table('tokens');
        }
        catch {
            return undefined;
        }
        const digest = hashToken(token);
        let matched;
        for (const [, record] of table.entries()) {
            if (record.hash.length === digest.length && timingSafeEqual(Buffer.from(record.hash), Buffer.from(digest))) {
                matched = record;
                break;
            }
        }
        if (matched === undefined)
            return undefined;
        const next = { ...matched, lastUsedAt: new Date().toISOString() };
        try {
            await table.put(next.id, next);
        }
        catch {
            return tokenView(matched);
        }
        return tokenView(next);
    }
    mountRoutes() {
        if (this.routesMounted)
            return;
        this.routesMounted = true;
        const ctx = this.ctx;
        const disposeRpc = ctx.connection.rpc.handle(SECTARY_RPC_CHANNEL, (endpoint, payload, signal, peer) => handleRpc(this, endpoint, payload, signal, peer));
        const disposeApi = mountApiRoute(ctx, this);
        ctx.effect(() => async () => {
            disposeApi();
            await disposeRpc();
        }, 'sectary routes');
    }
    async initialize() {
        this.registerListeners();
        this.mountRoutes();
        try {
            await mkdir(this.dataDir, { recursive: true });
        }
        catch (error) {
            this.coreError = 'unable to prepare internal session directory';
            this.warn('data directory unavailable', error);
        }
        try {
            await this.soul.ensureDefault();
        }
        catch (error) {
            this.warn('failed to initialize SOUL.md', error);
        }
        try {
            await this.soul.read();
        }
        catch (error) {
            this.warn('failed to read SOUL.md', error);
        }
        try {
            this.domain = await this.ctx.storageDomain.open(sectaryDomain);
        }
        catch (error) {
            this.coreState = 'unavailable';
            this.coreError = 'sectary storage is unavailable';
            this.warn('failed to open storage domain', error);
            return;
        }
        for (const [, record] of this.domain.table('tasks').entries()) {
            this.workerIndex.set(record.workerSessionId, record.id);
        }
        try {
            await this.reconcileTasks();
        }
        catch (error) {
            this.warn('failed to reconcile tasks', error);
        }
        await this.startCore();
    }
    async startCore() {
        const domain = this.requireDomainSync();
        const saved = domain.global.get().coreSessionId;
        this.coreState = 'starting';
        if (saved !== undefined) {
            this.coreId = SessionId(saved);
            try {
                const handle = await this.ctx.agents.resume({
                    resumeSessionId: this.coreId,
                    agentOptions: this.agentOptions(),
                    setup: await this.agentSetup(),
                });
                this.coreHandle = handle;
                await this.rebuildHistory();
                this.coreState = 'ready';
                this.coreError = undefined;
            }
            catch (error) {
                this.coreHandle = undefined;
                this.coreState = 'unavailable';
                this.coreError = 'unable to resume internal session';
                this.warn('failed to resume internal session', error);
            }
            return;
        }
        try {
            await this.createCoreSession();
            await this.rebuildHistory();
            this.coreState = 'ready';
            this.coreError = undefined;
        }
        catch (error) {
            this.coreHandle = undefined;
            this.coreState = 'unavailable';
            this.coreError = 'unable to create internal session';
            this.warn('failed to create internal session', error);
        }
    }
    async createCoreSession() {
        const handle = await this.ctx.agents.create({
            meta: { cwd: this.dataDir, agentPreset: SECTARY_PRESET, origin: 'side' },
            agentOptions: this.agentOptions(),
            setup: await this.agentSetup(),
        });
        try {
            await this.requireDomainSync().global.set({ coreSessionId: String(handle.agent.id) });
        }
        catch (error) {
            await handle.dispose().catch(() => undefined);
            throw error;
        }
        this.coreHandle = handle;
        this.coreId = handle.agent.id;
    }
    async doResetCore() {
        await this.ensureStarted();
        this.coreState = 'starting';
        this.coreError = undefined;
        this.publishInvalidate(['status']);
        if (this.coreId !== undefined)
            this.rejectPendingFor(String(this.coreId));
        const old = this.coreHandle;
        this.coreHandle = undefined;
        if (old !== undefined) {
            try {
                await old.dispose();
            }
            catch (error) {
                this.warn('failed to release old core handle', error);
            }
        }
        this.coreId = undefined;
        this.history.clear();
        this.toolNames.clear();
        this.attempts.clear();
        this.publishInvalidate(['conversation', 'interactions', 'tasks']);
        try {
            const domain = this.requireDomainSync();
            await domain.global.set({});
            await this.createCoreSession();
            await this.rebuildHistory();
            this.coreState = 'ready';
            this.coreError = undefined;
        }
        catch (error) {
            this.coreHandle = undefined;
            this.coreState = 'unavailable';
            this.coreError = 'unable to create internal session';
            this.warn('failed to reset internal session', error);
        }
        this.publishInvalidate(['status', 'conversation', 'interactions', 'tasks']);
        return this.status();
    }
    registerListeners() {
        if (this.listenersRegistered)
            return;
        this.listenersRegistered = true;
        this.ctx.on('session/event', (session, event) => { this.onSessionEvent(session, event); });
        this.ctx.on('agent/assistant-stream', ({ agent, frame }) => { this.onAssistantStream(agent, frame); });
        this.ctx.on('agent/status', ({ agent, status }) => { this.onAgentStatus(agent, status); });
        this.ctx.on('agent/disposed', ({ agent }) => { this.onAgentDisposed(agent); });
        this.ctx.on('schedule/changed', () => { this.publishInvalidate(['schedules', 'conversation']); });
        this.ctx.on('user-questions/request', (request, next) => this.answerQuestion(request, next), { prepend: true });
        this.ctx.on('approval/request', (request, next) => this.answerApproval(request, next), { prepend: true });
    }
    onSessionEvent(session, event) {
        if (this.coreId !== undefined && session.id === this.coreId) {
            const changed = this.ingestCoreEvent(event);
            if (changed)
                this.publishInvalidate(['conversation']);
            return;
        }
        const taskId = this.workerIndex.get(String(session.id));
        if (taskId !== undefined)
            this.onWorkerEvent(taskId, String(session.id), event);
    }
    ingestCoreEvent(event) {
        switch (event.type) {
            case 'turn/start':
                this.coreTurn = event.data.turn;
                this.coreStep = undefined;
                return false;
            case 'step/start':
                this.coreTurn = event.data.turn;
                this.coreStep = event.data.step;
                return false;
            case 'user/message': {
                const message = event.data;
                if (message.source.kind !== 'user')
                    return false;
                const text = textOf(message.content);
                if (/^\[Sectary task task-[^\]]+\] /u.test(text))
                    return false;
                this.history.set(event.seq, {
                    id: String(message.id),
                    role: 'user',
                    text,
                    time: event.time,
                    seq: event.seq,
                    ...(this.coreTurn === undefined ? {} : { turn: this.coreTurn }),
                    ...(this.coreStep === undefined ? {} : { step: this.coreStep }),
                    state: 'complete',
                });
                return true;
            }
            case 'assistant/message': {
                const message = event.data.message;
                this.history.set(event.seq, {
                    id: String(message.id),
                    role: 'assistant',
                    text: textOf(message.content),
                    time: event.time,
                    seq: event.seq,
                    turn: event.data.turn,
                    step: event.data.step,
                    state: event.data.interrupted === true ? 'error' : 'complete',
                });
                return true;
            }
            case 'tool/call': {
                this.toolNames.set(String(event.data.callId), event.data.name);
                this.history.set(event.seq, {
                    id: `tool-call:${String(event.data.callId)}`,
                    role: 'tool',
                    text: event.data.arguments.slice(0, 4_000),
                    time: event.time,
                    seq: event.seq,
                    turn: event.data.turn,
                    step: event.data.step,
                    state: 'complete',
                    toolCallId: String(event.data.callId),
                    toolName: event.data.name,
                    toolStatus: 'running',
                });
                return true;
            }
            case 'tool/result': {
                const message = event.data.message;
                const toolName = this.toolNames.get(String(message.toolCallId));
                this.history.set(event.seq, {
                    id: String(message.id),
                    role: 'tool',
                    text: textOf(message.content),
                    time: event.time,
                    seq: event.seq,
                    turn: event.data.turn,
                    step: event.data.step,
                    state: message.isError === true ? 'error' : 'complete',
                    toolCallId: String(message.toolCallId),
                    ...(toolName === undefined ? {} : { toolName }),
                    toolStatus: message.isError === true ? 'error' : 'done',
                });
                return true;
            }
            case 'turn/end':
                return false;
            default:
                return false;
        }
    }
    async rebuildHistory() {
        const handle = this.coreHandle;
        if (handle === undefined)
            return;
        this.history.clear();
        this.toolNames.clear();
        this.coreTurn = undefined;
        this.coreStep = undefined;
        const events = await handle.agent.session.readEvents();
        for (const event of events)
            this.ingestCoreEvent(event);
    }
    sortedMessages() {
        return [...this.history.values()].sort((left, right) => (left.seq ?? 0) - (right.seq ?? 0));
    }
    onAssistantStream(agent, frame) {
        if (this.stopping || this.coreId === undefined || agent.id !== this.coreId)
            return;
        const attemptId = String(frame.attemptId);
        if (frame.type === 'start') {
            this.attempts.set(attemptId, { turn: frame.turn, step: frame.step });
            this.safePublish({ type: 'conversation.delta', turn: frame.turn, step: frame.step, text: '', reset: true });
            return;
        }
        if (frame.type === 'chunk') {
            const meta = this.attempts.get(attemptId);
            if (meta === undefined || frame.chunk.type !== 'text-delta')
                return;
            this.safePublish({ type: 'conversation.delta', turn: meta.turn, step: meta.step, text: frame.chunk.text });
            return;
        }
        this.attempts.delete(attemptId);
        this.publishInvalidate(['conversation']);
    }
    onAgentStatus(agent, status) {
        if (this.coreId !== undefined && agent.id === this.coreId) {
            this.publishInvalidate(['conversation', 'status']);
            return;
        }
        const taskId = this.workerIndex.get(String(agent.id));
        if (taskId === undefined)
            return;
        if (status !== 'running')
            return;
        void this.queueTask(taskId, async () => {
            const table = this.requireDomainSync().table('tasks');
            const current = table.get(taskId);
            if (current === undefined || current.status === 'running' || current.status === 'waiting_interaction')
                return;
            const { error: _oldError, ...rest } = current;
            const next = { ...rest, status: 'running', updatedAt: new Date().toISOString() };
            await table.put(taskId, next);
            this.publishInvalidate(['tasks']);
        }).catch(error => this.warn('failed to update task status', error));
    }
    onAgentDisposed(agent) {
        if (agent === undefined)
            return;
        if (this.stopping || this.coreId === undefined || agent.id !== this.coreId)
            return;
        if (this.coreHandle?.agent !== agent)
            return;
        this.coreHandle = undefined;
        this.coreState = 'unavailable';
        this.coreError = 'internal session was disposed';
        this.publishInvalidate(['status', 'conversation']);
    }
    onWorkerEvent(taskId, workerId, event) {
        if (event.type === 'assistant/message') {
            const text = textOf(event.data.message.content);
            if (text.trim().length > 0) {
                this.workerReplies.set(workerId, text.slice(0, 20_000));
                this.publishInvalidate(['tasks']);
            }
            return;
        }
        if (event.type !== 'turn/end')
            return;
        const { turn, reason } = event.data;
        const kind = String(reason.kind);
        void this.queueTask(taskId, async () => {
            const table = this.requireDomainSync().table('tasks');
            const current = table.get(taskId);
            if (current === undefined)
                return;
            const reply = this.workerReplies.get(workerId) ?? current.lastReply;
            this.workerReplies.delete(workerId);
            let status;
            if (kind === 'completed' || kind === 'max-tokens' || kind === 'forked')
                status = 'completed';
            else if (kind === 'error')
                status = 'failed';
            else if (kind === 'aborted')
                status = 'cancelled';
            else if (kind === 'interrupted')
                status = 'orphaned';
            else if (kind === 'blocked')
                status = this.hasPendingFor(workerId) ? 'waiting_interaction' : 'failed';
            else
                status = current.status;
            const errorText = kind === 'error' ? failureText(reason) : undefined;
            const { error: _oldError, ...rest } = current;
            const next = {
                ...rest,
                status,
                updatedAt: new Date().toISOString(),
                ...(reply === undefined ? {} : { lastReply: reply }),
                ...(errorText === undefined ? {} : { error: errorText }),
            };
            await table.put(taskId, next);
            this.publishInvalidate(['tasks']);
            if (status !== 'waiting_interaction') {
                const label = status === 'completed' ? 'completed the work' : status === 'failed' ? 'failed' : status === 'cancelled' ? 'was cancelled' : status === 'orphaned' ? 'lost contact' : `ended with ${kind}`;
                await this.notifyCoreAboutTask(next, `turn:${turn}:${kind}`, label);
            }
        }).catch(error => this.warn('failed to finalize task turn', error));
    }
    async doDispatchTask(input) {
        await this.ensureStarted();
        const domain = this.requireDomainSync();
        const table = domain.table('tasks');
        if (input.requestId !== undefined) {
            for (const [, record] of table.entries()) {
                if (record.requestId === input.requestId)
                    return this.taskView(record);
            }
        }
        let permissionPresets;
        if (input.permissionMode !== undefined) {
            permissionPresets = this.permissionPresetsService();
            if (permissionPresets === undefined) {
                throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
            }
            this.assertPermissionMode(permissionPresets, input.permissionMode);
        }
        let agentTeams;
        if (input.agentTeam === true) {
            agentTeams = this.agentTeamsService();
            if (agentTeams === undefined) {
                throw new SectaryError('unavailable', 'agent team service is unavailable', 503, { resource: 'agentTeams' });
            }
        }
        else if (input.agentTeam === false) {
            agentTeams = this.agentTeamsService();
        }
        let requestedSelection;
        if (input.provider !== undefined || input.model !== undefined || input.reasoningEffort !== undefined) {
            let provider = input.provider;
            let model = input.model;
            if (provider === undefined || model === undefined) {
                const defaults = this.ctx.agentDefaultModel.currentSelection();
                if (provider === undefined)
                    provider = defaults.provider;
                if (model === undefined)
                    model = defaults.model;
            }
            requestedSelection = {
                provider,
                model,
                ...(input.reasoningEffort === undefined ? {} : { reasoningEffort: input.reasoningEffort }),
            };
            const validation = {
                provider,
                model,
                ...(input.reasoningEffort === undefined ? {} : { reasoningEffort: input.reasoningEffort }),
            };
            try {
                if (!await this.ctx.llm.isModelInCatalog(provider, model))
                    throw new Error('model is not available');
                await this.ctx.llm.resolveCallConfig(validation);
            }
            catch {
                throw new SectaryError('invalid_request', 'invalid request: model selection is not available', 400);
            }
        }
        const requestedSession = SessionId(randomUUID());
        const createRequest = {
            sessionId: requestedSession,
            ...(input.workspaceId === undefined ? {} : { workspaceId: input.workspaceId }),
            ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
            ...(input.agentPreset === undefined ? {} : { agentPreset: input.agentPreset }),
        };
        let created;
        try {
            created = await this.ctx.sessionController.create(createRequest);
        }
        catch (error) {
            this.warn('failed to create worker session', error);
            throw new SectaryError('unavailable', 'unable to create worker session', 503);
        }
        const now = new Date().toISOString();
        let record = {
            id: `task-${randomUUID()}`,
            ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
            title: input.title,
            instruction: input.instruction,
            workerSessionId: String(created.sessionId),
            status: 'pending_dispatch',
            createdAt: now,
            updatedAt: now,
            ...(input.workspaceId === undefined ? {} : { workspaceId: input.workspaceId }),
            ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
            ...(input.agentPreset === undefined ? {} : { agentPreset: input.agentPreset }),
            ...(input.agentTeam === undefined ? {} : { agentTeam: input.agentTeam }),
            ...(input.permissionMode === undefined ? {} : { permissionMode: input.permissionMode }),
        };
        await table.put(record.id, record);
        this.workerIndex.set(record.workerSessionId, record.id);
        this.publishInvalidate(['tasks']);
        const workerAgent = this.ctx.agents.get(created.sessionId);
        try {
            if (requestedSelection !== undefined) {
                if (workerAgent === undefined)
                    throw new Error('worker agent is unavailable');
                const selected = {
                    provider: requestedSelection.provider,
                    model: requestedSelection.model,
                    ...(requestedSelection.reasoningEffort === undefined ? {} : { reasoningEffort: requestedSelection.reasoningEffort }),
                };
                workerAgent.model.select(selected);
                record = {
                    ...record,
                    provider: selected.provider,
                    model: selected.model,
                    ...(selected.reasoningEffort === undefined ? {} : { reasoningEffort: selected.reasoningEffort }),
                };
            }
            if (input.permissionMode !== undefined) {
                if (permissionPresets === undefined || workerAgent === undefined || typeof permissionPresets.set !== 'function') {
                    throw new Error('permission presets are unavailable');
                }
                permissionPresets.set(workerAgent.session, input.permissionMode);
            }
            if (input.agentTeam !== undefined && agentTeams !== undefined) {
                if (workerAgent === undefined)
                    throw new Error('worker agent is unavailable');
                await agentTeams.setEnabled(workerAgent, input.agentTeam);
            }
        }
        catch (error) {
            this.warn('failed to apply worker settings', error);
            const { error: _previous, ...rest } = record;
            const failed = {
                ...rest,
                status: 'failed',
                error: 'unable to apply worker settings',
                updatedAt: new Date().toISOString(),
            };
            await table.put(record.id, failed);
            this.publishInvalidate(['tasks']);
            return this.taskView(failed);
        }
        if (requestedSelection !== undefined) {
            await table.put(record.id, record);
            this.publishInvalidate(['tasks']);
        }
        const prompt = {
            requestId: randomUUID(),
            sessionId: created.sessionId,
            mode: 'queue',
            content: [{ type: 'text', text: input.instruction }],
        };
        try {
            await this.ctx.sessionController.prompt(prompt, new AbortController().signal);
        }
        catch (error) {
            this.warn('failed to prompt worker session', error);
            const { error: _previous, ...rest } = record;
            const failed = { ...rest, status: 'failed', error: 'unable to start worker session', updatedAt: new Date().toISOString() };
            await table.put(record.id, failed);
            this.publishInvalidate(['tasks']);
            return this.taskView(failed);
        }
        await this.queueTask(record.id, async () => {
            const current = table.get(record.id);
            if (current === undefined)
                return;
            if (current.status !== 'pending_dispatch')
                return;
            const running = { ...current, status: 'running', updatedAt: new Date().toISOString() };
            await table.put(record.id, running);
            this.publishInvalidate(['tasks']);
        });
        return this.taskView(table.get(record.id) ?? record);
    }
    taskView(record) {
        const workerId = record.workerSessionId;
        const agent = this.ctx.agents.get(SessionId(workerId));
        const pendingNow = this.hasPendingFor(workerId);
        let status = record.status;
        if (pendingNow)
            status = 'waiting_interaction';
        else if (agent === undefined && (status === 'running' || status === 'waiting_interaction'))
            status = 'orphaned';
        else if (status === 'waiting_interaction' && agent !== undefined)
            status = 'waiting_interaction';
        else if (agent !== undefined && agent.status === 'running' && status !== 'cancelled')
            status = 'running';
        const liveReply = this.workerReplies.get(workerId);
        const lastReply = liveReply ?? record.lastReply;
        return {
            id: record.id,
            title: record.title,
            instruction: record.instruction,
            workerSessionId: record.workerSessionId,
            status,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
            ...(record.workspaceId === undefined ? {} : { workspaceId: record.workspaceId }),
            ...(record.cwd === undefined ? {} : { cwd: record.cwd }),
            ...(record.agentPreset === undefined ? {} : { agentPreset: record.agentPreset }),
            ...(record.provider === undefined ? {} : { provider: record.provider }),
            ...(record.model === undefined ? {} : { model: record.model }),
            ...(record.reasoningEffort === undefined ? {} : { reasoningEffort: record.reasoningEffort }),
            ...(record.agentTeam === undefined ? {} : { agentTeam: record.agentTeam }),
            ...(record.permissionMode === undefined ? {} : { permissionMode: record.permissionMode }),
            ...(lastReply === undefined ? {} : { lastReply }),
            ...(pendingNow || status === 'waiting_interaction' ? { pendingInteraction: true } : {}),
            ...(record.error === undefined ? {} : { error: record.error }),
        };
    }
    async reconcileTasks() {
        const domain = this.domain;
        if (domain === undefined)
            return;
        const table = domain.table('tasks');
        let changed = false;
        for (const [id, record] of table.entries()) {
            if (record.status !== 'pending_dispatch' && record.status !== 'running' && record.status !== 'waiting_interaction')
                continue;
            if (this.ctx.agents.get(SessionId(record.workerSessionId)) !== undefined)
                continue;
            const next = { ...record, status: 'orphaned', updatedAt: new Date().toISOString() };
            await table.put(id, next);
            changed = true;
        }
        if (changed)
            this.publishInvalidate(['tasks']);
    }
    async answerQuestion(request, next) {
        const agent = request.agent;
        if (agent === undefined)
            return next();
        const agentId = String(agent.id);
        const taskId = this.isManagedAgent(agentId) ? undefined : this.workerIndex.get(agentId);
        if (!this.isManagedAgent(agentId) && taskId === undefined)
            return next();
        if (request.signal?.aborted === true) {
            if (taskId !== undefined)
                return next();
            throw new Error('aborted');
        }
        const interactionId = randomUUID();
        const questions = request.questions.map(item => ({
            id: item.id,
            question: item.question,
            ...(item.header === undefined ? {} : { header: item.header }),
            ...(item.options === undefined ? {} : { options: item.options.map(option => ({ label: option.label, ...(option.description === undefined ? {} : { description: option.description }) })) }),
            ...(item.multiSelect === undefined ? {} : { multiSelect: item.multiSelect }),
            allowCustom: true,
        }));
        const first = request.questions[0];
        const interaction = {
            id: interactionId,
            kind: 'question',
            ...(taskId === undefined ? {} : { taskId }),
            createdAt: Date.now(),
            toolName: 'ask_user_question',
            ...(first?.question === undefined ? {} : { title: first.question }),
            ...(first?.detail === undefined ? {} : { detail: first.detail }),
            questions,
        };
        const answer = await this.waitForInteraction(agentId, interaction, request.signal);
        return { answers: (answer.answers ?? []).map(item => ({ id: item.id, selected: [...item.selected], ...(item.custom === undefined ? {} : { custom: item.custom }) })) };
    }
    async answerApproval(request, next) {
        const agentId = String(request.agent.id);
        const taskId = this.isManagedAgent(agentId) ? undefined : this.workerIndex.get(agentId);
        if (!this.isManagedAgent(agentId) && taskId === undefined)
            return next();
        if (request.signal?.aborted === true)
            return taskId === undefined ? 'cancelled' : next();
        const interaction = {
            id: randomUUID(),
            kind: 'approval',
            ...(taskId === undefined ? {} : { taskId }),
            createdAt: Date.now(),
            toolName: request.toolName,
            title: request.toolName,
            ...(request.reason === undefined ? {} : { reason: request.reason }),
            ...(request.displayReason?.en === undefined ? {} : { detail: request.displayReason.en }),
            options: [{ label: 'Allow' }, { label: 'Reject' }],
        };
        try {
            const answer = await this.waitForInteraction(agentId, interaction, request.signal);
            return answer.decision === 'allow' ? 'allowed-once' : 'rejected';
        }
        catch {
            return this.stopping ? 'cancelled' : 'cancelled';
        }
    }
    isManagedAgent(id) {
        return this.coreId !== undefined && String(this.coreId) === id;
    }
    waitForInteraction(agentId, interaction, signal) {
        return new Promise((resolvePromise, rejectPromise) => {
            let settled = false;
            const onAbort = () => {
                if (settled)
                    return;
                settled = true;
                this.pending.delete(interaction.id);
                signal?.removeEventListener('abort', onAbort);
                this.publishResolved(interaction.id);
                rejectPromise(new Error('interaction aborted'));
            };
            const entry = {
                interaction,
                agentId,
                resolve: (answer) => {
                    if (settled)
                        return;
                    settled = true;
                    signal?.removeEventListener('abort', onAbort);
                    resolvePromise(answer);
                },
                reject: (error) => {
                    if (settled)
                        return;
                    settled = true;
                    signal?.removeEventListener('abort', onAbort);
                    rejectPromise(error);
                },
                abort: () => {
                    if (settled)
                        return;
                    settled = true;
                    this.pending.delete(interaction.id);
                    signal?.removeEventListener('abort', onAbort);
                    rejectPromise(new Error('interaction aborted'));
                },
            };
            this.pending.set(interaction.id, entry);
            if (signal?.aborted === true) {
                onAbort();
                return;
            }
            signal?.addEventListener('abort', onAbort, { once: true });
            this.publishInteraction(interaction);
            void this.onInteractionOpened(entry);
        });
    }
    publishInteraction(interaction) {
        if (this.stopping)
            return;
        try {
            this.hub.publish({ type: 'interaction', interaction });
            this.publishInvalidate(['interactions', 'conversation', 'tasks']);
        }
        catch {
            return;
        }
    }
    publishResolved(interactionId) {
        if (this.stopping)
            return;
        try {
            this.hub.publish({ type: 'interaction.resolved', interactionId });
            this.publishInvalidate(['interactions', 'conversation', 'tasks']);
        }
        catch {
            return;
        }
    }
    async onInteractionOpened(entry) {
        const taskId = this.workerIndex.get(entry.agentId);
        if (taskId === undefined)
            return;
        try {
            await this.queueTask(taskId, async () => {
                const table = this.requireDomainSync().table('tasks');
                const current = table.get(taskId);
                if (current === undefined)
                    return;
                if (current.status === 'waiting_interaction' || current.status === 'cancelled' || current.status === 'completed' || current.status === 'failed' || current.status === 'orphaned')
                    return;
                this.preWaitStatus.set(taskId, current.status);
                const next = { ...current, status: 'waiting_interaction', updatedAt: new Date().toISOString() };
                await table.put(taskId, next);
                this.publishInvalidate(['tasks']);
                await this.notifyCoreAboutTask(next, `wait:${entry.interaction.id}`, `is waiting for the user's ${entry.interaction.kind}`);
            });
        }
        catch (error) {
            this.warn('failed to mark task waiting', error);
        }
    }
    async afterInteraction(entry) {
        const taskId = this.workerIndex.get(entry.agentId);
        if (taskId === undefined)
            return;
        await this.restoreWorkerInteraction(taskId);
    }
    async restoreWorkerInteraction(taskId) {
        const previous = this.preWaitStatus.get(taskId);
        this.preWaitStatus.delete(taskId);
        try {
            await this.queueTask(taskId, async () => {
                const table = this.requireDomainSync().table('tasks');
                const current = table.get(taskId);
                if (current === undefined)
                    return;
                if (current.status === 'cancelled' || current.status === 'completed' || current.status === 'failed' || current.status === 'orphaned')
                    return;
                if (current.status !== 'waiting_interaction')
                    return;
                if (this.hasPendingFor(current.workerSessionId))
                    return;
                const agent = this.ctx.agents.get(SessionId(current.workerSessionId));
                const status = agent?.status === 'running' ? 'running' : (previous && previous !== 'waiting_interaction' ? previous : 'running');
                const next = { ...current, status, updatedAt: new Date().toISOString() };
                await table.put(taskId, next);
                this.publishInvalidate(['tasks']);
            });
        }
        catch (error) {
            this.warn('failed to update task after interaction', error);
        }
    }
    rejectPendingFor(agentId) {
        for (const [id, entry] of [...this.pending.entries()]) {
            if (entry.agentId !== agentId)
                continue;
            this.pending.delete(id);
            this.publishResolved(id);
            entry.abort();
        }
    }
    rejectAllPending() {
        for (const [id, entry] of [...this.pending.entries()]) {
            this.pending.delete(id);
            entry.abort();
        }
    }
    hasPendingFor(agentId) {
        for (const entry of this.pending.values())
            if (entry.agentId === agentId)
                return true;
        return false;
    }
    async notifyCoreAboutTask(record, key, summary) {
        const agent = this.coreHandle?.agent;
        if (this.coreState !== 'ready' || agent === undefined)
            return;
        const table = this.requireDomainSync().table('tasks');
        const current = table.get(record.id);
        if (current === undefined || current.notifiedKey === key)
            return;
        await table.put(record.id, { ...current, notifiedKey: key });
        const reply = current.lastReply === undefined ? '' : `\nLatest worker reply:\n${current.lastReply.slice(0, 4_000)}`;
        const error = current.error === undefined ? '' : `\nError: ${current.error}`;
        const text = `[Sectary worker update ${current.id}] "${current.title}" ${summary}.${reply}${error}\nKeep the user informed in this conversation and decide the next supervision step. You did not perform this work yourself.`;
        const noticeSummary = `Sectary task: ${current.title} ${summary}`.slice(0, 120);
        try {
            agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'sectary', form: 'notice', summary: noticeSummary } }));
        }
        catch (error) {
            this.warn('failed to notify internal session', error);
        }
    }
    scheduleInvolves(entry, coreId) {
        const id = String(coreId);
        if (entry.involvedSessionIds.some(item => String(item) === id))
            return true;
        return (entry.target.kind === 'session' || entry.target.kind === 'new_once') && String(entry.target.sessionId) === id;
    }
    scheduleView(entry, coreId) {
        const targetSessionId = entry.target.kind === 'session' || entry.target.kind === 'new_once' ? String(entry.target.sessionId) : undefined;
        const involved = entry.involvedSessionIds.some(item => String(item) === String(coreId)) || targetSessionId === String(coreId);
        const timing = timingJson(entry);
        return {
            id: String(entry.id),
            title: entry.title,
            prompt: entry.prompt,
            status: entry.status,
            ...(targetSessionId === undefined ? {} : { targetSessionId }),
            involved,
            nextAt: entry.scheduledAt,
            ...(entry.createdAt === undefined ? {} : { createdAt: entry.createdAt }),
            ...(entry.updatedAt === undefined ? {} : { updatedAt: entry.updatedAt }),
            timing,
        };
    }
    async assertScheduleAccessible(id, coreId) {
        try {
            const entries = await this.ctx.schedule.catalog();
            const entry = entries.find(item => String(item.id) === id);
            if (entry === undefined || !this.scheduleInvolves(entry, coreId))
                throw new SectaryError('schedule_not_found', 'schedule not found', 404);
        }
        catch (error) {
            throw this.scheduleFailure(error);
        }
    }
    scheduleResult(result, coreId) {
        if (Array.isArray(result) || typeof result !== 'object' || result === null) {
            throw new SectaryError('internal_error', 'unexpected schedule response', 500);
        }
        if ('code' in result) {
            if (result.code === 'schedule_not_found')
                throw new SectaryError('schedule_not_found', 'schedule not found', 404);
            if (result.code === 'schedule_conflict')
                throw new SectaryError('schedule_conflict', 'schedule changed since it was read', 409);
            throw new SectaryError('internal_error', 'unexpected schedule response', 500);
        }
        if ('deleted' in result)
            throw new SectaryError('internal_error', 'unexpected schedule response', 500);
        return this.scheduleView(result, coreId);
    }
    scheduleFailure(error) {
        if (error instanceof SectaryError)
            return error;
        if (error instanceof ScheduleInputError || (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && error.name === 'ScheduleInputError')) {
            const code = error.code;
            return new SectaryError(`schedule_${code}`, errorMessage(error).slice(0, 300), 400);
        }
        return new SectaryError('unavailable', 'schedule service is unavailable', 503, { resource: 'schedule' });
    }
    workspaceView(workspace) {
        let path;
        try {
            path = this.ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId);
        }
        catch {
            path = undefined;
        }
        return {
            id: String(workspace.id),
            title: workspace.title,
            ...(path === undefined ? {} : { path }),
        };
    }
    permissionPresetsService() {
        let service;
        try {
            service = this.ctx.get('permissionPresets');
        }
        catch {
            return undefined;
        }
        if (service === undefined || service === null || typeof service !== 'object')
            return undefined;
        if (typeof service.catalog !== 'function')
            return undefined;
        return service;
    }
    agentTeamsService() {
        let service;
        try {
            service = this.ctx.get('agentTeams');
        }
        catch {
            return undefined;
        }
        if (service === undefined || service === null || typeof service !== 'object')
            return undefined;
        if (typeof service.setEnabled !== 'function') {
            throw new SectaryError('unavailable', 'agent team service is unavailable', 503, { resource: 'agentTeams' });
        }
        return service;
    }
    assertPermissionMode(service, name) {
        let catalog;
        try {
            catalog = service.catalog();
        }
        catch (error) {
            this.warn('failed to read permission modes', error);
            throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
        }
        if (catalog === null || typeof catalog !== 'object' || !Array.isArray(catalog.options)) {
            throw new SectaryError('unavailable', 'permission presets service is unavailable', 503, { resource: 'permissionPresets' });
        }
        const values = catalog.options
            .filter(option => option !== null && typeof option === 'object' && typeof option.value === 'string')
            .map(option => option.value);
        if (!values.includes(name)) {
            throw new SectaryError('invalid_request', `invalid request: unknown permissionMode "${name}" (available: ${values.length > 0 ? values.join(', ') : 'none'})`, 400);
        }
    }
    requireCoreId() {
        if (this.coreId === undefined)
            throw new SectaryError('unavailable', 'core session is unavailable', 503, { resource: 'core' });
        return this.coreId;
    }
    agentOptions() {
        const defaults = this.ctx.agentDefaultModel;
        return {
            get provider() { return defaults.currentSelection().provider; },
            get model() { return defaults.currentSelection().model; },
            get reasoningEffort() { return defaults.currentSelection().reasoningEffort; },
        };
    }
    async agentSetup() {
        const presets = this.ctx.agentPresets;
        const resolved = await presets.resolve(SECTARY_PRESET);
        return async (agentCtx) => {
            installModelSelection(agentCtx);
            await presets.mount(agentCtx, resolved.id);
        };
    }
    requireDomainSync() {
        if (this.domain === undefined)
            throw new SectaryError('unavailable', 'sectary storage is unavailable', 503);
        return this.domain;
    }
    async requireCore() {
        await this.ensureStarted();
        if (this.coreState !== 'ready' || this.coreHandle === undefined) {
            throw new SectaryError('unavailable', 'core session is unavailable', 503, { resource: 'core' });
        }
        return this.coreHandle;
    }
    async ensureStarted() {
        if (this.startPromise === undefined)
            this.startPromise = this.initialize();
        await this.startPromise;
    }
    enqueueDispatch(job) {
        const run = this.dispatchTail.then(job, job);
        this.dispatchTail = run.then(() => undefined, () => undefined);
        return run;
    }
    enqueueControl(job) {
        const run = this.controlTail.then(job, job);
        this.controlTail = run.then(() => undefined, () => undefined);
        return run;
    }
    queueTask(taskId, job) {
        const previous = this.taskQueues.get(taskId) ?? Promise.resolve();
        const run = previous.then(job, job);
        const settled = run.then(() => undefined, (error) => { this.warn('task operation failed', error); });
        this.taskQueues.set(taskId, settled);
        void settled.finally(() => { if (this.taskQueues.get(taskId) === settled)
            this.taskQueues.delete(taskId); });
        return run;
    }
    publishInvalidate(sections) {
        if (this.stopping)
            return;
        try {
            this.hub.publish({ type: 'invalidate', sections });
        }
        catch {
            return;
        }
    }
    safePublish(event) {
        if (this.stopping)
            return;
        try {
            this.hub.publish(event);
        }
        catch {
            return;
        }
    }
    warn(message, error) {
        const detail = error === undefined ? '' : `: ${errorMessage(error).slice(0, 300)}`;
        try {
            this.ctx.logger.warn(`sectary: ${message}${detail}`);
        }
        catch {
            return;
        }
    }
}
function objectOf(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined;
}
function contentText(content) {
    if (typeof content === 'string')
        return content;
    if (!Array.isArray(content))
        return '';
    const parts = [];
    for (const block of content) {
        if (typeof block !== 'object' || block === null)
            continue;
        const record = block;
        if (record.type === 'text' && typeof record.text === 'string')
            parts.push(record.text);
    }
    return parts.join('');
}
function sessionTitle(item) {
    const values = item.projections?.values;
    const title = values?.title;
    return typeof title === 'string' && title.trim().length > 0 ? title : undefined;
}
function isSessionNotFoundError(error) {
    if (typeof error !== 'object' || error === null)
        return false;
    const code = error.code;
    return code === 'session/not-found' || code === 'session/not_found' || code === 'SESSION_QUERY_SESSION_NOT_FOUND';
}
function isWorkspaceInputError(error) {
    if (error instanceof TypeError)
        return true;
    if (typeof error !== 'object' || error === null)
        return false;
    const code = error.code;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EINVAL' || code === 'ELOOP' || code === 'EACCES' || code === 'EPERM')
        return true;
    const message = error.message;
    return typeof message === 'string' && message.includes('path is not a directory');
}
function shallowInbox(agent) {
    return [...agent.inbox.nextTurn, ...agent.inbox.nextStep];
}
function selectionView(selection) {
    if (selection === undefined)
        return undefined;
    return {
        provider: selection.provider,
        model: selection.model,
        ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: String(selection.reasoningEffort) }),
    };
}
function failureText(reason) {
    const error = reason?.error;
    return typeof error?.message === 'string' ? error.message.slice(0, 500) : 'task failed';
}
function timingJson(entry) {
    const excluded = new Set(['id', 'title', 'prompt', 'scheduledAt', 'target', 'involvedSessionIds', 'status', 'createdAt', 'updatedAt', 'executionActive', 'deliveryFloorEndsAt', 'lastDelivery']);
    const output = { kind: entry.kind };
    for (const [key, value] of Object.entries(entry)) {
        if (excluded.has(key) || value === undefined)
            continue;
        if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
            output[key] = value;
        else if (typeof value === 'object')
            output[key] = JSON.parse(JSON.stringify(value));
    }
    return output;
}
function hashToken(token) {
    return createHash('sha256').update(token, 'utf8').digest('hex');
}
function tokenView(record) {
    return {
        id: record.id,
        label: record.label,
        scopes: record.scopes,
        prefix: record.prefix,
        createdAt: record.createdAt,
        ...(record.lastUsedAt === undefined ? {} : { lastUsedAt: record.lastUsedAt }),
    };
}
export { dispatchOperation };
//# sourceMappingURL=core.js.map