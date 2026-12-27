import { Service, type Context } from '@deepseek-ai/cordis';
import { type ConversationHistory, type ConversationSendRequest, type ConversationSendResult, type CoreStatus, type DispatchTaskRequest, type EventsPollRequest, type EventsPollResult, type InteractionAnswer, type ModelCatalog, type ModelListView, type ModelSelectRequest, type PendingInteraction, type PermissionModesView, type ScheduleCreateInput, type ScheduleUpdateInput, type ScheduleView, type SectaryToolsApi, type SessionDetailView, type SessionSummaryView, type SessionViewRequest, type SoulReadResult, type TaskMessageRequest, type TaskView, type TokenCreateRequest, type TokenCreateResult, type TokenView, type WorkspaceCreateInput, type WorkspaceView } from '../shared.js';
import { dispatchOperation } from './ops.js';
declare module '@deepseek-ai/dsh-llm/types' {
    interface MessageSourceMap {
        sectary: {
            kind: 'sectary';
            form: 'notice';
            summary: string;
        };
    }
}
export interface SectaryConfig {
    readonly eventBufferSize?: number;
    readonly maxPollTimeoutMs?: number;
}
export declare class SectaryService extends Service implements SectaryToolsApi {
    private readonly eventBufferSize;
    private readonly maxPollTimeoutMs;
    private readonly dataDir;
    private readonly hub;
    private readonly soul;
    private domain;
    private coreHandle;
    private coreId;
    private coreState;
    private coreError;
    private readonly history;
    private readonly toolNames;
    private readonly attempts;
    private readonly pending;
    private readonly workerIndex;
    private readonly workerReplies;
    private readonly preWaitStatus;
    private readonly taskQueues;
    private readonly notifyKeys;
    private coreTurn;
    private coreStep;
    private dispatchTail;
    private controlTail;
    private stopPromise;
    private startPromise;
    private stopping;
    private listenersRegistered;
    private routesMounted;
    constructor(ctx: Context, config?: SectaryConfig);
    start(): Promise<void>;
    stop(): Promise<void>;
    soulPrompt(): string;
    status(): Promise<CoreStatus>;
    resetCore(): Promise<CoreStatus>;
    soulRead(): Promise<SoulReadResult>;
    soulWrite(input: {
        content: string;
    }): Promise<SoulReadResult>;
    soulReset(): Promise<SoulReadResult>;
    modelCatalog(): Promise<ModelCatalog>;
    listModels(): Promise<ModelListView>;
    modelSelect(input: ModelSelectRequest): Promise<ModelCatalog>;
    eventsPoll(request: EventsPollRequest, signal?: AbortSignal): Promise<EventsPollResult>;
    conversationHistory(input: {
        limit?: number;
        before?: number;
    }): Promise<ConversationHistory>;
    conversationSend(input: ConversationSendRequest): Promise<ConversationSendResult>;
    conversationCancel(): Promise<{
        cancelled: boolean;
    }>;
    listInteractions(): Promise<PendingInteraction[]>;
    answerInteraction(interactionId: string, response: InteractionAnswer): Promise<{
        ok: boolean;
    }>;
    dispatchTask(request: DispatchTaskRequest): Promise<TaskView>;
    listTasks(): Promise<TaskView[]>;
    getTask(id: string): Promise<TaskView>;
    messageTask(request: TaskMessageRequest): Promise<{
        accepted: true;
    }>;
    cancelTask(id: string): Promise<{
        cancelled: boolean;
    }>;
    listWorkspaces(): Promise<WorkspaceView[]>;
    createWorkspace(input: WorkspaceCreateInput): Promise<WorkspaceView>;
    listPermissionModes(): Promise<PermissionModesView>;
    listSessions(): Promise<SessionSummaryView[]>;
    viewSession(input: SessionViewRequest): Promise<SessionDetailView>;
    listSchedules(): Promise<ScheduleView[]>;
    createSchedule(input: ScheduleCreateInput): Promise<ScheduleView>;
    updateSchedule(input: ScheduleUpdateInput): Promise<ScheduleView>;
    runSchedule(id: string): Promise<{
        queued: true;
    }>;
    deleteSchedule(id: string): Promise<{
        deleted: true;
    }>;
    listTokens(): Promise<TokenView[]>;
    createToken(input: TokenCreateRequest): Promise<TokenCreateResult>;
    revokeToken(input: {
        id: string;
    }): Promise<{
        revoked: true;
    }>;
    verifyToken(token: string): Promise<TokenView | undefined>;
    mountRoutes(): void;
    private initialize;
    private startCore;
    private createCoreSession;
    private doResetCore;
    private registerListeners;
    private onSessionEvent;
    private ingestCoreEvent;
    private rebuildHistory;
    private sortedMessages;
    private onAssistantStream;
    private onAgentStatus;
    private onAgentDisposed;
    private onWorkerEvent;
    private doDispatchTask;
    private taskView;
    private reconcileTasks;
    private answerQuestion;
    private answerApproval;
    private isManagedAgent;
    private waitForInteraction;
    private publishInteraction;
    private publishResolved;
    private onInteractionOpened;
    private afterInteraction;
    private restoreWorkerInteraction;
    private rejectPendingFor;
    private rejectAllPending;
    private hasPendingFor;
    private notifyCoreAboutTask;
    private scheduleInvolves;
    private scheduleView;
    private assertScheduleAccessible;
    private scheduleResult;
    private scheduleFailure;
    private workspaceView;
    private permissionPresetsService;
    private agentTeamsService;
    private assertPermissionMode;
    private requireCoreId;
    private agentOptions;
    private agentSetup;
    private requireDomainSync;
    private requireCore;
    private ensureStarted;
    private enqueueDispatch;
    private enqueueControl;
    private queueTask;
    private publishInvalidate;
    private safePublish;
    private warn;
}
export { dispatchOperation };
//# sourceMappingURL=core.d.ts.map