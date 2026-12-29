import { redactSecrets } from './redaction.js';
import { truncateWithLabel } from './text.js';
export const AGENT_GUIDANCE = [
    'Auto-approval review is active for this session. A tool result beginning with "[AUTO-APPROVAL REJECTED]" is an automatic policy decision by the smart-auto-review plugin, not a human rejection.',
    'After [AUTO-APPROVAL REJECTED], do not retry the same call unchanged or reword it to bypass the gate.',
    'Prefer a safer, read-only, or narrower-scope alternative.',
    'If the operation is truly necessary and cannot be replaced, explain why to the user and ask for explicit confirmation.',
].join('\n');
function cleanField(value, maxChars) {
    return redactSecrets(truncateWithLabel(redactSecrets(value.trim()), maxChars, 0.7));
}
export function formatDenialFeedback(input) {
    const reason = cleanField(input.reason, 1500) || 'No reason was provided by the automatic policy gate.';
    const suggestion = input.suggestion === undefined ? '' : cleanField(input.suggestion, 800);
    const lines = [
        `[AUTO-APPROVAL REJECTED] Tool "${cleanField(input.toolName, 120)}" was blocked by the smart-auto-review plugin's automatic policy gate.`,
        'This is NOT a human rejection; the user did not manually reject this call.',
        `Layer: ${input.layer}`,
        `Risk: ${input.risk}`,
        `Reason: ${reason}`,
        ...suggestion === '' ? [] : [`Suggestion: ${suggestion}`],
        'Next steps:',
        '- Do not retry the same call unchanged or reword it to bypass the gate.',
        '- Prefer a safer, read-only, or narrower-scope alternative.',
        '- If this operation is truly necessary and cannot be replaced, explain why to the user and ask for explicit confirmation.',
    ];
    return lines.join('\n');
}
export function buildAskDisplayReason(input) {
    const reason = cleanField(input.reason, 1000);
    const suggestion = input.suggestion === undefined ? '' : cleanField(input.suggestion, 600);
    const enSuffix = suggestion === '' ? '' : ` Suggestion: ${suggestion}`;
    const zhSuffix = suggestion === '' ? '' : ` 建议：${suggestion}`;
    return {
        en: `Smart auto review requests your confirmation for tool "${cleanField(input.toolName, 120)}" (layer: ${input.layer}). Reason: ${reason}.${enSuffix}`,
        zh: `智能自动审批请求你确认工具 "${cleanField(input.toolName, 120)}"（层级：${input.layer}）。原因：${reason}。${zhSuffix}`,
    };
}
//# sourceMappingURL=feedback.js.map