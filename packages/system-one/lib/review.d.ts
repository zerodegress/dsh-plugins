export declare const AUTO_REVIEW_PURPOSE = "auto-review";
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
export declare function buildReviewRequest(input: BuildReviewRequestInput): ReviewRequest;
export declare function parseSystemOneResponse(value: unknown): ParsedSystemOneResponse;
export declare function decideReview(parsed: ParsedSystemOneResponse, thresholds: ReviewThresholds): ReviewDecision;
//# sourceMappingURL=review.d.ts.map