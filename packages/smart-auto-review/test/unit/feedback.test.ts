import { describe, expect, it } from 'vitest'
import { AGENT_GUIDANCE, buildAskDisplayReason, formatDenialFeedback } from '../../lib/index.js'

const FAKE_SK = 'sk-test-fake-000000000001'

describe('rejection feedback and guidance', () => {
  it('formats structured non-human denial feedback with optional suggestion and secret redaction', () => {
    const withSuggestion = formatDenialFeedback({
      toolName: 'bash',
      layer: 'L1-reviewer',
      risk: 'medium',
      reason: `Writes outside workspace with ${FAKE_SK}.`,
      suggestion: `Use a scoped path without ${FAKE_SK}.`,
    })
    expect(withSuggestion.startsWith('[AUTO-APPROVAL REJECTED]')).toBe(true)
    expect(withSuggestion).toContain('This is NOT a human rejection')
    expect(withSuggestion).toContain('Layer: L1-reviewer')
    expect(withSuggestion).toContain('Risk: medium')
    expect(withSuggestion).toContain('Reason:')
    expect(withSuggestion).toContain('Suggestion:')
    expect(withSuggestion).toContain('Next steps:')
    expect(withSuggestion).not.toContain(FAKE_SK)

    const withoutSuggestion = formatDenialFeedback({
      toolName: 'bash',
      layer: 'L0-hard-deny',
      risk: 'high',
      reason: 'Matched hard deny.',
      suggestion: '   ',
    })
    expect(withoutSuggestion).toContain('Layer: L0-hard-deny')
    expect(withoutSuggestion).toContain('Risk: high')
    expect(withoutSuggestion).not.toContain('Suggestion:')
  })

  it('provides concise 4-line agent guidance referencing the rejection marker', () => {
    const lines = AGENT_GUIDANCE.split('\n')
    expect(lines).toHaveLength(4)
    expect(AGENT_GUIDANCE).toContain('[AUTO-APPROVAL REJECTED]')
    expect(AGENT_GUIDANCE).toContain('not a human rejection')
  })

  it('builds localized en/zh ask display reasons with redaction', () => {
    const display = buildAskDisplayReason({
      toolName: 'bash',
      layer: 'L1-error',
      reason: `Reviewer failed with ${FAKE_SK}`,
      suggestion: 'Check logs',
    })
    expect(display.en).toContain('bash')
    expect(display.en).toContain('L1-error')
    expect(display.en).toContain('Suggestion: Check logs')
    expect(display.en).not.toContain(FAKE_SK)
    expect(display.zh).toContain('bash')
    expect(display.zh).toContain('L1-error')
    expect(display.zh).toContain('建议：Check logs')
    expect(display.zh).not.toContain(FAKE_SK)
  })
})
