export declare const SECTARY_PACKAGE = "@zerodegress/dsh-sectary";
export declare const SECTARY_ID = "sectary";
export declare const SECTARY_PRESET = "sectary";
export declare const SECTARY_RPC_CHANNEL = "/sectary";
export declare const SECTARY_API_BASE = "/sectary/api/v1";
export declare const SECTARY_DOMAIN = "sectary";
export declare const SECTARY_SOUL_MAX_BYTES = 65536;
export declare const SECTARY_VERSION = "0.4.0";
export type JsonValue = null | boolean | number | string | JsonValue[] | {
    [key: string]: JsonValue;
};
export declare const SECTARY_ERROR_CODES: {
    readonly coreUnavailable: "sectary/core-unavailable";
    readonly invalidInput: "sectary/invalid-input";
    readonly notFound: "sectary/not-found";
    readonly scheduleConflict: "sectary/schedule-conflict";
    readonly scheduleNotFound: "sectary/schedule-not-found";
    readonly forbidden: "sectary/forbidden";
    readonly unavailable: "sectary/unavailable";
    readonly internal: "sectary/internal";
};
export type CoreState = 'starting' | 'ready' | 'unavailable';
export type TaskStatus = 'pending_dispatch' | 'running' | 'waiting_interaction' | 'completed' | 'failed' | 'cancelled' | 'orphaned';
export type Section = 'conversation' | 'tasks' | 'schedules' | 'soul' | 'model' | 'status' | 'tokens' | 'interactions';
export type ApiScope = 'read' | 'write';
export interface SoulState {
    readonly path: string;
    readonly displayPath: string;
    readonly exists: boolean;
    readonly bytes: number;
    readonly error?: string;
}
export interface CoreStatus {
    readonly version: string;
    readonly state: CoreState;
    readonly preset: string;
    readonly cwd?: string;
    readonly sessionId?: string;
    readonly soul: SoulState;
    readonly apiBasePath: string;
    readonly error?: string;
}
export interface ModelSelectionView {
    readonly provider: string;
    readonly model: string;
    readonly reasoningEffort?: string;
}
export interface ModelReasoningEffortView {
    readonly id: string;
    readonly name: string;
    readonly description?: string;
}
export interface ModelReasoningView {
    readonly efforts: readonly ModelReasoningEffortView[];
    readonly defaultEffort?: string;
}
export interface ModelView {
    readonly id: string;
    readonly name: string;
    readonly description?: string;
    readonly reasoning?: ModelReasoningView;
    readonly reasoningUnavailable?: boolean;
}
export interface ModelProviderView {
    readonly id: string;
    readonly name: string;
    readonly models: readonly ModelView[];
    readonly unavailable?: boolean;
}
export interface ModelCatalog {
    readonly state: CoreState;
    readonly current?: ModelSelectionView;
    readonly default?: ModelSelectionView;
    readonly providers: readonly ModelProviderView[];
}
export interface ModelListView {
    readonly current?: ModelSelectionView;
    readonly default?: ModelSelectionView;
    readonly providers: readonly ModelProviderView[];
}
export interface ModelSelectRequest {
    readonly provider: string;
    readonly model: string;
    readonly reasoningEffort?: string | null;
}
export interface ConversationMessage {
    readonly id: string;
    readonly role: 'user' | 'assistant' | 'tool';
    readonly text: string;
    readonly time: number;
    readonly seq?: number;
    readonly turn?: number;
    readonly step?: number;
    readonly state?: 'complete' | 'streaming' | 'error';
    readonly toolCallId?: string;
    readonly toolName?: string;
    readonly toolStatus?: 'running' | 'done' | 'error';
}
export interface ConversationHistory {
    readonly messages: ConversationMessage[];
    readonly active: boolean;
    readonly running: boolean;
    readonly truncated: boolean;
    readonly nextBefore?: number;
}
export interface ConversationSendRequest {
    readonly text: string;
    readonly requestId?: string;
    readonly mode?: 'followup' | 'steer';
}
export interface ConversationSendResult {
    readonly accepted: true;
    readonly messageId?: string;
}
export interface QuestionOption {
    readonly label: string;
    readonly description?: string;
}
export interface PendingQuestion {
    readonly id: string;
    readonly question: string;
    readonly header?: string;
    readonly options?: QuestionOption[];
    readonly multiSelect?: boolean;
    readonly allowCustom?: boolean;
}
export interface PendingInteraction {
    readonly id: string;
    readonly kind: 'question' | 'approval';
    readonly taskId?: string;
    readonly createdAt: number;
    readonly toolName?: string;
    readonly title?: string;
    readonly reason?: string;
    readonly detail?: string;
    readonly questions?: PendingQuestion[];
    readonly options?: QuestionOption[];
}
export interface InteractionAnswer {
    readonly answers?: readonly {
        readonly id: string;
        readonly selected: readonly string[];
        readonly custom?: string;
    }[];
    readonly decision?: 'allow' | 'reject';
}
export type SectaryEvent = {
    readonly cursor: number;
    readonly type: 'invalidate';
    readonly sections: readonly Section[];
} | {
    readonly cursor: number;
    readonly type: 'conversation.delta';
    readonly turn?: number;
    readonly step?: number;
    readonly text: string;
    readonly reset?: boolean;
} | {
    readonly cursor: number;
    readonly type: 'interaction';
    readonly interaction: PendingInteraction;
} | {
    readonly cursor: number;
    readonly type: 'interaction.resolved';
    readonly interactionId: string;
};
export interface EventsPollRequest {
    readonly cursor?: number;
    readonly timeoutMs?: number;
    readonly sections?: readonly Section[];
}
export interface EventsPollResult {
    readonly cursor: number;
    readonly events: readonly SectaryEvent[];
    readonly reset: boolean;
}
export interface DispatchTaskRequest {
    readonly requestId?: string;
    readonly title: string;
    readonly instruction: string;
    readonly workspaceId?: string;
    readonly cwd?: string;
    readonly agentPreset?: string;
    readonly provider?: string;
    readonly model?: string;
    readonly reasoningEffort?: string;
    readonly agentTeam?: boolean;
    readonly permissionMode?: string;
}
export interface TaskView {
    readonly id: string;
    readonly title: string;
    readonly instruction: string;
    readonly workerSessionId: string;
    readonly status: TaskStatus;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly workspaceId?: string;
    readonly cwd?: string;
    readonly agentPreset?: string;
    readonly provider?: string;
    readonly model?: string;
    readonly reasoningEffort?: string;
    readonly agentTeam?: boolean;
    readonly permissionMode?: string;
    readonly lastReply?: string;
    readonly pendingInteraction?: boolean;
    readonly error?: string;
}
export interface TaskMessageRequest {
    readonly id: string;
    readonly text: string;
    readonly mode?: 'followup' | 'steer';
}
export interface TaskIdRequest {
    readonly id: string;
}
export interface WorkspaceView {
    readonly id: string;
    readonly title: string;
    readonly path?: string;
}
export interface WorkspaceCreateInput {
    readonly path: string;
    readonly title?: string;
}
export interface PermissionModeView {
    readonly value: string;
    readonly name: string;
    readonly description?: string;
    readonly default?: boolean;
}
export interface PermissionModesView {
    readonly default?: string;
    readonly modes: readonly PermissionModeView[];
}
export interface SessionSummaryView {
    readonly id: string;
    readonly title?: string;
    readonly workspaceId?: string;
    readonly workspaceTitle?: string;
    readonly cwd?: string;
    readonly running: boolean;
    readonly blank: boolean;
    readonly updatedAt: string;
}
export interface SessionMessageView {
    readonly role: 'user' | 'assistant';
    readonly text: string;
    readonly time?: number;
}
export interface SessionDetailView {
    readonly session: SessionSummaryView;
    readonly messages: readonly SessionMessageView[];
    readonly hasMore: boolean;
}
export interface SessionViewRequest {
    readonly sessionId: string;
    readonly limit?: number;
}
export interface ScheduleView {
    readonly id: string;
    readonly title: string;
    readonly prompt: string;
    readonly status: 'active' | 'paused' | 'ended';
    readonly targetSessionId?: string;
    readonly involved: boolean;
    readonly nextAt?: string;
    readonly createdAt?: string;
    readonly updatedAt?: string;
    readonly timing?: JsonValue;
}
export interface ScheduleCreateInput {
    readonly title: string;
    readonly prompt: string;
    readonly rrule: string;
}
export interface ScheduleUpdateInput {
    readonly id: string;
    readonly title?: string;
    readonly prompt?: string;
    readonly rrule?: string;
    readonly active?: boolean;
    readonly expectedUpdatedAt?: string | null;
}
export interface SoulReadResult {
    readonly content: string;
    readonly state: SoulState;
}
export interface SoulWriteRequest {
    readonly content: string;
}
export interface TokenView {
    readonly id: string;
    readonly label: string;
    readonly scopes: readonly ApiScope[];
    readonly prefix: string;
    readonly createdAt: string;
    readonly lastUsedAt?: string;
}
export interface TokenCreateRequest {
    readonly label: string;
    readonly scopes: readonly ApiScope[];
}
export interface TokenCreateResult {
    readonly token: string;
    readonly view: TokenView;
}
export interface TokenRevokeRequest {
    readonly id: string;
}
export interface SectaryRpcMap {
    'status.get': {
        request: Record<string, never>;
        response: CoreStatus;
    };
    'core.reset': {
        request: Record<string, never>;
        response: CoreStatus;
    };
    'events.poll': {
        request: EventsPollRequest;
        response: EventsPollResult;
    };
    'conversation.history': {
        request: {
            limit?: number;
            before?: number;
        };
        response: ConversationHistory;
    };
    'conversation.send': {
        request: ConversationSendRequest;
        response: ConversationSendResult;
    };
    'conversation.cancel': {
        request: Record<string, never>;
        response: {
            cancelled: boolean;
        };
    };
    'conversation.answerInteraction': {
        request: {
            interactionId: string;
            response: InteractionAnswer;
        };
        response: {
            ok: boolean;
        };
    };
    'interactions.list': {
        request: Record<string, never>;
        response: PendingInteraction[];
    };
    'tasks.dispatch': {
        request: DispatchTaskRequest;
        response: TaskView;
    };
    'tasks.list': {
        request: Record<string, never>;
        response: TaskView[];
    };
    'tasks.get': {
        request: TaskIdRequest;
        response: TaskView;
    };
    'tasks.message': {
        request: TaskMessageRequest;
        response: {
            accepted: true;
        };
    };
    'tasks.cancel': {
        request: TaskIdRequest;
        response: {
            cancelled: boolean;
        };
    };
    'workspaces.list': {
        request: Record<string, never>;
        response: WorkspaceView[];
    };
    'schedules.list': {
        request: Record<string, never>;
        response: ScheduleView[];
    };
    'schedules.create': {
        request: ScheduleCreateInput;
        response: ScheduleView;
    };
    'schedules.update': {
        request: ScheduleUpdateInput;
        response: ScheduleView;
    };
    'schedules.run': {
        request: {
            id: string;
        };
        response: {
            queued: true;
        };
    };
    'schedules.delete': {
        request: {
            id: string;
        };
        response: {
            deleted: true;
        };
    };
    'soul.read': {
        request: Record<string, never>;
        response: SoulReadResult;
    };
    'soul.write': {
        request: SoulWriteRequest;
        response: SoulReadResult;
    };
    'soul.reset': {
        request: Record<string, never>;
        response: SoulReadResult;
    };
    'model.catalog': {
        request: Record<string, never>;
        response: ModelCatalog;
    };
    'model.select': {
        request: ModelSelectRequest;
        response: ModelCatalog;
    };
    'tokens.list': {
        request: Record<string, never>;
        response: TokenView[];
    };
    'tokens.create': {
        request: TokenCreateRequest;
        response: TokenCreateResult;
    };
    'tokens.revoke': {
        request: TokenRevokeRequest;
        response: {
            revoked: true;
        };
    };
}
export interface SectaryToolsApi {
    soulPrompt(): string;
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
    listModels(): Promise<ModelListView>;
    listPermissionModes(): Promise<PermissionModesView>;
    listSessions(): Promise<SessionSummaryView[]>;
    viewSession(request: SessionViewRequest): Promise<SessionDetailView>;
}
export type SectaryRpcOperation = keyof SectaryRpcMap;
export type SectaryRpcRequest<K extends SectaryRpcOperation> = SectaryRpcMap[K]['request'];
export type SectaryRpcResponse<K extends SectaryRpcOperation> = SectaryRpcMap[K]['response'];
//# sourceMappingURL=shared.d.ts.map