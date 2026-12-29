import { redactSecrets, sanitizeJson, sanitizeValue } from './redaction.js';
import { escapeXmlText, truncateHeadTail, truncateWithLabel } from './text.js';
function textFromContent(content) {
    return content
        .filter((block) => block.type === 'text')
        .map(block => block.text)
        .join('\n');
}
function parseLoggedArguments(raw) {
    if (raw === '')
        return {};
    try {
        return JSON.parse(raw);
    }
    catch {
        return raw;
    }
}
function argsSummary(raw, maxStringChars, maxChars) {
    const sanitized = sanitizeJson(parseLoggedArguments(raw), maxStringChars, 0);
    return truncateWithLabel(redactSecrets(sanitized), maxChars, 0.65);
}
function orderedSurfaceEvents(events, nodes) {
    if (nodes === undefined)
        return events;
    const bySeq = new Map();
    for (const event of events)
        bySeq.set(Number(event.seq), event);
    const ordered = [];
    for (const seq of nodes) {
        const event = bySeq.get(Number(seq));
        if (event !== undefined)
            ordered.push(event);
    }
    return ordered;
}
function collectUserMessages(surface) {
    const messages = [];
    for (const event of surface) {
        if (event.type !== 'user/message')
            continue;
        if (event.data.source.kind !== 'user')
            continue;
        const text = textFromContent(event.data.content).trim();
        if (text !== '')
            messages.push({ text });
    }
    return messages;
}
function renderTrustedUserIntent(messages, budget, recentCount) {
    if (budget <= 0)
        return '';
    const first = messages[0];
    const rest = messages.slice(1);
    const recent = recentCount > 0 ? rest.slice(-recentCount) : [];
    const parts = [];
    if (first === undefined) {
        parts.push('(no user message found in this session)');
    }
    else {
        parts.push('[first_user_message]');
        parts.push(first.text);
        parts.push('[/first_user_message]');
    }
    if (recent.length > 0) {
        parts.push(`[recent_user_messages count="${recent.length}"]`);
        for (const message of recent) {
            parts.push('[user_message]');
            parts.push(message.text);
            parts.push('[/user_message]');
        }
        parts.push('[/recent_user_messages]');
    }
    const escaped = escapeXmlText(redactSecrets(parts.join('\n')));
    return escaped.length <= budget ? escaped : truncateHeadTail(escaped, budget, 0.7);
}
function renderWorkspaceContext(input) {
    const payload = {
        cwd: redactSecrets(input.cwd),
        mode: input.pending.mode,
        trustedPaths: input.budgets.trustedPaths.map(path => redactSecrets(path)),
        tool: input.pending.name,
    };
    const rendered = escapeXmlText(redactSecrets(JSON.stringify(payload, null, 2)));
    return rendered.length <= 800 ? rendered : truncateHeadTail(rendered, 800, 0.6);
}
function renderPriorApprovals(events, count, budget) {
    if (budget <= 0)
        return '';
    const asked = new Map();
    const calls = new Map();
    const decisions = [];
    for (const event of events) {
        if (event.type === 'tool/call') {
            calls.set(String(event.data.callId), { name: event.data.name, args: event.data.arguments });
            continue;
        }
        if (event.type === 'approval/asked') {
            asked.set(String(event.data.id), {
                toolName: event.data.toolName,
                ...event.data.callId === undefined ? {} : { callId: String(event.data.callId) },
            });
            continue;
        }
        if (event.type !== 'approval/decided')
            continue;
        const question = asked.get(String(event.data.id));
        const call = question?.callId === undefined ? undefined : calls.get(question.callId);
        decisions.push({
            toolName: question?.toolName ?? call?.name ?? 'unknown',
            outcome: event.data.outcome,
            argsSummary: call === undefined ? '' : argsSummary(call.args, 160, 200),
        });
    }
    const recent = count > 0 ? decisions.slice(-count) : [];
    if (recent.length === 0) {
        return '(no prior human approval records in this session)';
    }
    const headerLine = escapeXmlText('(factual history only; prior decisions are not authorization for new actions)');
    let used = headerLine.length;
    const renderedEntries = [];
    for (let index = recent.length - 1; index >= 0; index -= 1) {
        const record = recent[index];
        if (record === undefined)
            continue;
        const entry = escapeXmlText(redactSecrets(JSON.stringify({
            outcome: record.outcome,
            tool: record.toolName,
            argsSummary: record.argsSummary,
        })));
        if (used + entry.length + 1 > budget && renderedEntries.length > 0)
            break;
        renderedEntries.unshift(entry);
        used += entry.length + 1;
    }
    const body = [headerLine, ...renderedEntries].join('\n');
    return body.length <= budget ? body : truncateHeadTail(body, budget, 0.7);
}
function collectAssistantPlan(surface, maxChars) {
    if (maxChars <= 0)
        return '';
    for (let index = surface.length - 1; index >= 0; index -= 1) {
        const event = surface[index];
        if (event === undefined || event.type !== 'assistant/message')
            continue;
        const text = textFromContent(event.data.message.content).trim();
        if (text === '')
            continue;
        const cleaned = redactSecrets(text);
        return truncateWithLabel(cleaned, maxChars, 0.65);
    }
    return '';
}
function collectCompletedToolCalls(events) {
    const calls = [];
    const byKey = new Map();
    for (const event of events) {
        if (event.type === 'tool/call') {
            const key = `${event.data.turn}:${event.data.step}:${String(event.data.callId)}`;
            const record = { key, name: event.data.name, args: event.data.arguments };
            calls.push(record);
            byKey.set(key, record);
            continue;
        }
        if (event.type !== 'tool/result')
            continue;
        const message = event.data.message;
        const key = `${event.data.turn}:${event.data.step}:${String(message.toolCallId)}`;
        const record = byKey.get(key);
        if (record === undefined)
            continue;
        record.result = {
            text: textFromContent(message.content).trim(),
            isError: message.isError === true,
        };
    }
    return calls.filter(record => record.result !== undefined);
}
function renderUntrustedAgentContext(surface, events, budgets) {
    const planBudget = budgets.assistantPlanChars;
    const plan = collectAssistantPlan(surface, planBudget);
    const completed = budgets.recentToolCalls > 0
        ? collectCompletedToolCalls(events).slice(-budgets.recentToolCalls)
        : [];
    const resultEntries = [];
    let remainingOutputChars = budgets.includeToolOutputSummaries ? budgets.toolOutputTotalChars : 0;
    for (let index = completed.length - 1; index >= 0; index -= 1) {
        const record = completed[index];
        if (record === undefined)
            continue;
        let output;
        if (budgets.includeToolOutputSummaries && record.result !== undefined) {
            const rawOutput = record.result.text;
            if (rawOutput !== '' && remainingOutputChars > 0) {
                const redacted = redactSecrets(rawOutput);
                const allowed = Math.min(budgets.toolOutputSummaryChars, remainingOutputChars);
                const summary = redactSecrets(truncateWithLabel(redacted, allowed, 0.65));
                if (summary !== '') {
                    output = summary;
                    remainingOutputChars -= summary.length;
                }
            }
        }
        const entry = {
            tool: record.name,
            argsSummary: argsSummary(record.args, 240, 320),
            isError: record.result?.isError === true,
            ...output === undefined ? {} : { output },
        };
        resultEntries.unshift(entry);
    }
    const payload = {
        assistant_plan: plan,
        recent_tool_calls: resultEntries,
    };
    const rendered = escapeXmlText(redactSecrets(JSON.stringify(payload, null, 2)));
    return rendered;
}
function renderPendingToolCall(pending) {
    const sanitizedArgs = sanitizeValue(pending.arguments, { maxStringChars: 800 });
    let rendered;
    try {
        rendered = JSON.stringify({
            tool: pending.name,
            mode: pending.mode,
            arguments: sanitizedArgs,
        }, null, 2);
    }
    catch {
        rendered = String(sanitizedArgs);
    }
    const redacted = redactSecrets(rendered);
    const capped = truncateHeadTail(redacted, 3000, 0.65);
    const escaped = escapeXmlText(capped);
    return escaped.length <= 4000 ? escaped : truncateHeadTail(escaped, 4000, 0.6);
}
function wrapSection(tag, content) {
    return `<${tag}>\n${content}\n</${tag}>`;
}
function assembleBudgetedSections(entries, maxContextChars) {
    const overhead = entries.reduce((total, entry) => total + `<${entry.tag}>\n`.length + `\n</${entry.tag}>`.length, 0) + Math.max(0, entries.length - 1) * 2;
    const available = maxContextChars - overhead;
    const allocations = new Map();
    if (available > 0) {
        let remaining = available;
        const priority = ['trusted_user_intent', 'pending_tool_call', 'workspace_context', 'prior_human_approvals', 'untrusted_agent_context'];
        for (const tag of priority) {
            const entry = entries.find(candidate => candidate.tag === tag);
            if (entry === undefined)
                continue;
            const allocation = Math.min(entry.content.length, entry.cap, remaining);
            allocations.set(tag, Math.max(0, allocation));
            remaining -= Math.max(0, allocation);
        }
    }
    const parts = [];
    for (const entry of entries) {
        const allocation = allocations.get(entry.tag) ?? 0;
        const content = allocation <= 0
            ? ''
            : entry.content.length <= allocation
                ? entry.content
                : truncateWithLabel(entry.content, allocation, 0.7);
        parts.push(wrapSection(entry.tag, content));
    }
    const assembled = parts.join('\n\n');
    return assembled.length <= maxContextChars ? assembled : truncateHeadTail(assembled, maxContextChars, 0.65);
}
export function buildReviewContext(input) {
    const surface = orderedSurfaceEvents(input.events, input.surfaceNodes);
    const budgets = input.budgets;
    const userMessages = collectUserMessages(surface);
    const trusted = renderTrustedUserIntent(userMessages, budgets.userIntentBudgetChars, budgets.recentUserMessages);
    const workspace = renderWorkspaceContext(input);
    const approvals = renderPriorApprovals(input.events, budgets.priorApprovalsCount, budgets.priorApprovalsBudgetChars);
    const untrusted = renderUntrustedAgentContext(surface, input.events, budgets);
    const pending = renderPendingToolCall(input.pending);
    const untrustedCap = budgets.assistantPlanChars + budgets.toolOutputTotalChars + 1200;
    return assembleBudgetedSections([
        { tag: 'trusted_user_intent', content: trusted, cap: budgets.userIntentBudgetChars },
        { tag: 'workspace_context', content: workspace, cap: 800 },
        { tag: 'prior_human_approvals', content: approvals, cap: budgets.priorApprovalsBudgetChars },
        { tag: 'untrusted_agent_context', content: untrusted, cap: untrustedCap },
        { tag: 'pending_tool_call', content: pending, cap: 4000 },
    ], budgets.maxContextChars);
}
export function buildSessionReviewContext(session, pending, cwd, budgets) {
    const events = session.snapshotEvents();
    const surfaceNodes = [...session.surface.nodes];
    return buildReviewContext({ events, surfaceNodes, pending, cwd, budgets });
}
//# sourceMappingURL=context-builder.js.map