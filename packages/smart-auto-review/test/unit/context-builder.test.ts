import { describe, expect, it } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { buildReviewContext, type ContextBudgets } from '../../lib/index.js'

const FAKE_SK = 'sk-test-fake-000000000001'
const FAKE_BEARER = 'Bearer fake-bearer-token-12345'

function makeBudgets(overrides: Partial<ContextBudgets> = {}): ContextBudgets {
  return {
    userIntentBudgetChars: 4000,
    recentUserMessages: 2,
    assistantPlanChars: 1500,
    includeToolOutputSummaries: true,
    toolOutputSummaryChars: 600,
    toolOutputTotalChars: 2400,
    recentToolCalls: 6,
    priorApprovalsCount: 8,
    priorApprovalsBudgetChars: 1200,
    maxContextChars: 12000,
    trustedPaths: ['/workspace/safe'],
    ...overrides,
  }
}

function makeFixtureEvents(): SessionEvent[] {
  return [
    {
      type: 'user/message',
      seq: 1,
      time: 1,
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'FIRST_INTENT: Fix the failing build safely.' }] },
    },
    {
      type: 'user/message',
      seq: 2,
      time: 2,
      data: { role: 'user', source: { kind: 'working-directory' }, content: [{ type: 'text', text: 'SYNTHETIC_CWD_NOISE' }] },
    },
    {
      type: 'user/message',
      seq: 3,
      time: 3,
      data: { role: 'user', source: { kind: 'system-reminder' }, content: [{ type: 'text', text: 'SYNTHETIC_REMINDER_NOISE' }] },
    },
    {
      type: 'user/message',
      seq: 4,
      time: 4,
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'MIDDLE_REQUEST: skipped when recentUserMessages is 2' }] },
    },
    {
      type: 'user/message',
      seq: 5,
      time: 5,
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'RECENT_1: Check package scripts.' }] },
    },
    {
      type: 'user/message',
      seq: 6,
      time: 6,
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: `RECENT_2: Do not leak ${FAKE_SK}.` }] },
    },
    {
      type: 'assistant/message',
      seq: 7,
      time: 7,
      data: {
        turn: 1,
        step: 1,
        message: { role: 'assistant', content: [{ type: 'text', text: `ASSISTANT_PLAN: Inspect build log with ${FAKE_BEARER}.` }] },
      },
    },
    {
      type: 'tool/call',
      seq: 8,
      time: 8,
      data: {
        turn: 1,
        step: 1,
        callId: 'call-1',
        name: 'bash',
        arguments: JSON.stringify({ command: 'echo "<tag>check</tag>"', apiKey: 'fake-call-secret' }),
      },
    },
    {
      type: 'approval/asked',
      seq: 9,
      time: 9,
      data: { id: 'appr-1', toolName: 'bash', callId: 'call-1' },
    },
    {
      type: 'approval/decided',
      seq: 10,
      time: 10,
      data: { id: 'appr-1', outcome: 'allowed-once' },
    },
    {
      type: 'tool/result',
      seq: 11,
      time: 11,
      data: {
        turn: 1,
        step: 1,
        message: {
          role: 'tool',
          toolCallId: 'call-1',
          isError: true,
          content: [{ type: 'text', text: `OUT_START_${'a'.repeat(500)} KEY=${FAKE_SK} OUT_END` }],
        },
      },
    },
    {
      type: 'tool/call',
      seq: 12,
      time: 12,
      data: {
        turn: 1,
        step: 2,
        callId: 'call-2',
        name: 'read',
        arguments: JSON.stringify({ file_path: 'src/index.ts' }),
      },
    },
    {
      type: 'tool/result',
      seq: 13,
      time: 13,
      data: {
        turn: 1,
        step: 2,
        message: {
          role: 'tool',
          toolCallId: 'call-2',
          isError: false,
          content: [{ type: 'text', text: 'READ_OUTPUT_OK' }],
        },
      },
    },
  ] as unknown as SessionEvent[]
}

describe('review context builder', () => {
  it('emits all five trust-bounded XML sections with single XML escaping and secret redaction', () => {
    const output = buildReviewContext({
      events: makeFixtureEvents(),
      pending: {
        name: 'bash',
        mode: 'ptc',
        arguments: { command: `echo ${FAKE_SK}`, token: 'fake-pending-token' },
      },
      cwd: '/workspace/project',
      budgets: makeBudgets(),
    })

    for (const tag of [
      'trusted_user_intent',
      'workspace_context',
      'prior_human_approvals',
      'untrusted_agent_context',
      'pending_tool_call',
    ]) {
      expect(output).toContain(`<${tag}>`)
      expect(output).toContain(`</${tag}>`)
    }

    expect(output).toContain('FIRST_INTENT')
    expect(output).toContain('RECENT_1')
    expect(output).toContain('RECENT_2')
    expect(output).not.toContain('MIDDLE_REQUEST')
    expect(output).not.toContain('SYNTHETIC_CWD_NOISE')
    expect(output).not.toContain('SYNTHETIC_REMINDER_NOISE')
    expect(output).toContain('"mode": "ptc"')
    expect(output).toContain('/workspace/safe')
    expect(output).toContain('ASSISTANT_PLAN')
    expect(output).toContain('READ_OUTPUT_OK')
    expect(output).toContain('allowed-once')
    // Single XML escaping in prior_human_approvals (no double-escaping &amp;lt;)
    expect(output).toContain('&lt;tag&gt;')
    expect(output).not.toContain('&amp;lt;')
    // No secret leaks in any section
    expect(output).not.toContain(FAKE_SK)
    expect(output).not.toContain('fake-bearer-token-12345')
    expect(output).not.toContain('fake-call-secret')
    expect(output).not.toContain('fake-pending-token')
  })

  it('omits tool output summaries when includeToolOutputSummaries is false', () => {
    const output = buildReviewContext({
      events: makeFixtureEvents(),
      pending: { name: 'bash', mode: 'native', arguments: { command: 'pnpm test' } },
      cwd: '/workspace/project',
      budgets: makeBudgets({ includeToolOutputSummaries: false }),
    })

    expect(output).toContain('"mode": "native"')
    expect(output).toContain('src/index.ts')
    expect(output).not.toContain('READ_OUTPUT_OK')
    expect(output).not.toContain('OUT_START_')
  })

  it('enforces per-section and total context character budgets strictly', () => {
    const events = makeFixtureEvents()
    const cappedOutputs = buildReviewContext({
      events,
      pending: { name: 'bash', mode: 'native', arguments: { command: 'echo ok' } },
      cwd: '/workspace/project',
      budgets: makeBudgets({
        assistantPlanChars: 24,
        toolOutputSummaryChars: 40,
        toolOutputTotalChars: 55,
        userIntentBudgetChars: 120,
        priorApprovalsBudgetChars: 120,
        maxContextChars: 4000,
      }),
    })
    expect(cappedOutputs.length).toBeLessThanOrEqual(4000)

    const tight = buildReviewContext({
      events,
      pending: { name: 'bash', mode: 'native', arguments: { command: 'x'.repeat(2000) } },
      cwd: '/workspace/project',
      budgets: makeBudgets({ maxContextChars: 400 }),
    })
    expect(tight.length).toBeLessThanOrEqual(400)
  })
})
