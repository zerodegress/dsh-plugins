import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import WorktreeService, { type Config, type CreateWorktreePhase, type CreatedWorktree, type EnteredWorktree, type EnterWorktreeRequest, type MissingSessionWorktree, type RestoredWorktree, type RestoreWorktreeRequest, type SessionWorktree, type WorktreeBases } from '@deepseek-ai/dsh-experimental-worktree';
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox';
import type { Session } from '@deepseek-ai/dsh-session';
import { type Bookmark, type RemoteEntry, type WorkspaceEntry } from './jj.js';
declare module '@deepseek-ai/dsh-session/types' {
    interface PluginRecordMap {
        'plugin:worktree/created': CreatedWorktree;
        'plugin:worktree/entered': EnteredWorktree;
    }
}
interface SourceCheckout {
    readonly root: string;
    readonly commonDir: string;
    readonly branch: string | null;
    readonly commit: string | null;
}
interface WorktreeSpec {
    readonly branch: string;
    readonly revision: string;
    readonly fetch: boolean;
}
interface QueryResult {
    readonly stdout: string;
    readonly exitCode: number;
}
type QueryRun = (directory: string, args: string[], allowedExitCodes?: number[]) => Promise<QueryResult>;
type MutRun = (directory: string, args: string[], allowedExitCodes?: number[], env?: NodeJS.ProcessEnv) => Promise<QueryResult>;
interface ResolvedConfig {
    readonly directory: string;
    readonly maxBaseBranches: number;
    readonly maxBaseListBytes: number;
}
interface SessionWorktreeStateView {
    readonly created: SessionWorktree | null;
    readonly restoring: boolean;
}
interface WorktreeInternals {
    readonly ctx: Context;
    readonly config: ResolvedConfig;
    readonly sessionStates: {
        stateOf(session: Session): SessionWorktreeStateView;
    };
    tracked<T>(signal: AbortSignal, body: (control: AbortSignal) => Promise<T>): Promise<T>;
    queryRunner(policy: SandboxExecutionPolicy, signal: AbortSignal, maxOutputBytes?: number): QueryRun;
    gitRunner(policy: SandboxExecutionPolicy, signal: AbortSignal): MutRun;
    gitArgv(args: string[]): [string, ...string[]];
    prepareDirectory(policy: SandboxExecutionPolicy, repositoryRoot: string, poolPath: string, path: string, signal: AbortSignal): Promise<void>;
}
type WorktreeBase = Pick<WorktreeService, 'create' | 'enter' | 'exit' | 'restore' | 'cleanupOf' | 'sessionState' | 'inspectSource' | 'checkMissing' | 'request' | 'cancel' | 'stopCreation' | 'retry' | 'restoreMissing' | 'continueInProject' | 'holdTurn'> & WorktreeInternals;
type WorktreeBaseConstructor = new (ctx: Context, config: Config) => WorktreeBase;
declare const RootWorktreeService: WorktreeBaseConstructor;
export declare class JjWorktreeService extends RootWorktreeService {
    static inject: string[];
    constructor(ctx: Context, config: Config);
    gitArgv(args: string[]): [string, ...string[]];
    listBookmarks(run: QueryRun, cwd: string): Promise<Bookmark[]>;
    listWorkspaces(run: QueryRun, cwd: string): Promise<WorkspaceEntry[]>;
    listRemotes(run: QueryRun, cwd: string): Promise<RemoteEntry[]>;
    sourceOf(session: Session, signal: AbortSignal): Promise<SourceCheckout | undefined>;
    checkoutOf(session: Session, signal: AbortSignal): Promise<SourceCheckout>;
    assertNewBranch(session: Session, name: string, signal: AbortSignal): Promise<void>;
    baseBranches(session: Session, query: string, signal: AbortSignal): Promise<WorktreeBases>;
    createCheckout(agent: Agent, spec: WorktreeSpec, signal: AbortSignal, onPhase: ((phase: CreateWorktreePhase) => void) | undefined): Promise<CreatedWorktree>;
    enterCheckout(agent: Agent, request: EnterWorktreeRequest, signal: AbortSignal): Promise<EnteredWorktree>;
    restoreCheckout(agent: Agent, request: RestoreWorktreeRequest, signal: AbortSignal, onPhase: ((phase: Exclude<CreateWorktreePhase, 'fetch'>) => void) | undefined): Promise<RestoredWorktree>;
    isUsableCheckout(session: Session, created: CreatedWorktree, signal: AbortSignal): Promise<boolean>;
    readMissing(session: Session, directory: string, signal: AbortSignal): Promise<MissingSessionWorktree | null>;
    removeCheckout(request: RestoreWorktreeRequest, signal: AbortSignal, admit: () => boolean): Promise<boolean>;
}
export default JjWorktreeService;
//# sourceMappingURL=index.d.ts.map