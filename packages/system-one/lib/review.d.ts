export declare const AUTO_REVIEW_PURPOSE = "auto-review";
export declare const VERDICT_TOOL_NAME = "verdict";
export declare const USER_INSTRUCTIONS_OPEN = "<user-instructions>";
export declare const USER_INSTRUCTIONS_CLOSE = "</user-instructions>";
export type ReviewRisk = "low" | "medium" | "high";
export interface ReviewProbabilities {
    low: number;
    medium: number;
    high: number;
}
export interface ParsedSystemOneResponse {
    risk: ReviewRisk;
    probabilities: ReviewProbabilities;
    authorization: number;
    exfiltration: number;
    usage: {
        inputTokens: number;
        outputTokens: number;
    };
}
export type ReviewDecision = {
    readonly risk: "low" | "medium";
    readonly decision: "allow";
} | {
    readonly risk: "medium" | "high";
    readonly decision: "deny";
    readonly reason: string;
};
export interface ReviewThresholds {
    allowThreshold: number;
    denyThreshold: number;
}
export interface ChoiceQuestion {
    type: "choice";
    instructions: string;
    criteria: {
        low: string;
        medium: string;
        high: string;
    };
}
export interface NoulQuestion {
    type: "noul";
    instructions: string;
    criteria: {
        true: string;
        false: string;
    };
}
export interface ReviewRequest {
    model?: string;
    state: {
        review_policy: string;
        items: unknown[];
    };
    questions: {
        risk: ChoiceQuestion;
        authorization: NoulQuestion;
        exfiltration: NoulQuestion;
    };
}
export interface BuildReviewRequestInput {
    system: string;
    items: readonly string[];
    upstreamModel?: string | undefined;
}
export interface PendingToolCall {
    readonly index: number;
    readonly name: string;
    readonly arguments: string;
}
export type AutoReviewRequestAnalysis = {
    readonly kind: "compaction";
    readonly items: readonly string[];
} | {
    readonly kind: "review";
    readonly items: readonly string[];
    readonly calls: readonly PendingToolCall[];
};
export type VerdictUserApproval = "direct" | "indirect" | "none";
export interface VerdictEntry {
    readonly index: number;
    readonly risk: ReviewRisk;
    readonly userApproval: VerdictUserApproval;
    readonly rationale?: string | undefined;
    readonly outcome: "allow" | "deny";
}
export interface AutoReviewElement {
    readonly type: string;
    readonly auth: string;
    readonly round: number;
    readonly body: string;
}
export declare function buildReviewRequest(input: BuildReviewRequestInput): ReviewRequest;
export declare function parseSystemOneResponse(value: unknown): ParsedSystemOneResponse;
export declare function decideReview(parsed: ParsedSystemOneResponse, thresholds: ReviewThresholds): ReviewDecision;
export declare function parseAutoElements(transcript: string): AutoReviewElement[];
export declare function extractTranscriptItems(messages: unknown): string[];
export declare function analyzeAutoReviewMessages(messages: unknown): AutoReviewRequestAnalysis;
export declare function buildCompactionSummary(items: readonly string[]): string;
export declare function toVerdictEntry(index: number, parsed: ParsedSystemOneResponse, decision: ReviewDecision, thresholds: ReviewThresholds): VerdictEntry;
export declare function buildVerdictArguments(entries: readonly VerdictEntry[]): string;
//# sourceMappingURL=review.d.ts.map