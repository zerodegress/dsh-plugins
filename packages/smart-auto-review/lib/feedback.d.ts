export type DecisionLayer = 'L0-hard-deny' | 'L1-reviewer' | 'L1-error';
export type FeedbackRisk = 'low' | 'medium' | 'high' | 'unknown';
export interface DenialFeedbackInput {
    readonly toolName: string;
    readonly layer: DecisionLayer;
    readonly risk: FeedbackRisk;
    readonly reason: string;
    readonly suggestion?: string;
}
export declare const AGENT_GUIDANCE: string;
export declare function formatDenialFeedback(input: DenialFeedbackInput): string;
export interface AskDisplayInput {
    readonly toolName: string;
    readonly layer: DecisionLayer | 'L1-reviewer' | 'L1-error';
    readonly reason: string;
    readonly suggestion?: string;
}
export declare function buildAskDisplayReason(input: AskDisplayInput): {
    readonly en: string;
    readonly zh: string;
};
//# sourceMappingURL=feedback.d.ts.map