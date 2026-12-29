import type { Session, SessionEvent, SessionSeq } from '@deepseek-ai/dsh-session';
export interface PendingToolCall {
    readonly name: string;
    readonly arguments: unknown;
    readonly mode: 'native' | 'ptc';
}
export interface ContextBudgets {
    readonly userIntentBudgetChars: number;
    readonly recentUserMessages: number;
    readonly assistantPlanChars: number;
    readonly includeToolOutputSummaries: boolean;
    readonly toolOutputSummaryChars: number;
    readonly toolOutputTotalChars: number;
    readonly recentToolCalls: number;
    readonly priorApprovalsCount: number;
    readonly priorApprovalsBudgetChars: number;
    readonly maxContextChars: number;
    readonly trustedPaths: readonly string[];
}
export interface BuildReviewContextInput {
    readonly events: readonly SessionEvent[];
    readonly surfaceNodes?: readonly SessionSeq[];
    readonly pending: PendingToolCall;
    readonly cwd: string;
    readonly budgets: ContextBudgets;
}
export declare function buildReviewContext(input: BuildReviewContextInput): string;
export declare function buildSessionReviewContext(session: Session, pending: PendingToolCall, cwd: string, budgets: ContextBudgets): string;
//# sourceMappingURL=context-builder.d.ts.map