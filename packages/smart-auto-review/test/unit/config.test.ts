import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../../lib/index.js'

describe('config resolution', () => {
  it('fills documented defaults', () => {
    const config = resolveConfig({})
    expect(config.claimOfficialAutoPreset).toBe(true)
    expect(config.injectAgentGuidance).toBe(true)
    expect(config.maxContextChars).toBe(12000)
    expect(config.userIntentBudgetChars).toBe(4000)
    expect(config.assistantPlanChars).toBe(1500)
    expect(config.toolOutputSummaryChars).toBe(600)
    expect(config.toolOutputTotalChars).toBe(2400)
    expect(config.includeToolOutputSummaries).toBe(true)
    expect(config.maxTokens).toBe(512)
    expect(config.reviewerTimeoutMs).toBe(15000)
    expect(config.onL1Deny).toBe('deny')
    expect(config.onL1Error).toBe('deny')
    expect(config.auditLog).toBe(true)
    expect(config.reviewerProvider).toBeUndefined()
    expect(config.reviewerModel).toBeUndefined()
    expect(config.reviewerTemperature).toBeUndefined()
    expect(config.reviewerReasoningEffort).toBeUndefined()
    expect(config.allowTools).toContain('web_search')
    expect(config.allowTools).toContain('web_fetch')
    expect(config.allowBashPrefixes).toContain('git status')
  })

  it('preserves explicit values including reviewer temperature 0', () => {
    const config = resolveConfig({
      reviewerProvider: ' custom-provider ',
      reviewerModel: ' custom-model ',
      reviewerTemperature: 0,
      reviewerReasoningEffort: ' low ',
      maxTokens: 256,
      reviewerTimeoutMs: 5000,
      onL1Deny: 'ask',
      onL1Error: 'ask',
      allowBashPrefixes: ['git status'],
      trustedPaths: ['/workspace/trusted'],
    })
    expect(config.reviewerProvider).toBe('custom-provider')
    expect(config.reviewerModel).toBe('custom-model')
    expect(config.reviewerTemperature).toBe(0)
    expect(config.reviewerReasoningEffort).toBe('low')
    expect(config.maxTokens).toBe(256)
    expect(config.reviewerTimeoutMs).toBe(5000)
    expect(config.onL1Deny).toBe('ask')
    expect(config.onL1Error).toBe('ask')
    expect(config.allowBashPrefixes).toEqual(['git status'])
    expect(config.trustedPaths).toEqual(['/workspace/trusted'])
  })

  it('rejects invalid numbers, regexes, routes, and fallback modes', () => {
    expect(() => resolveConfig({ maxTokens: 0 })).toThrow(/maxTokens/)
    expect(() => resolveConfig({ reviewerTimeoutMs: 1.5 })).toThrow(/reviewerTimeoutMs/)
    expect(() => resolveConfig({ maxContextChars: 10 })).toThrow(/maxContextChars/)
    expect(() => resolveConfig({ reviewerTemperature: -1 })).toThrow(/reviewerTemperature/)
    expect(() => resolveConfig({ allowToolPatterns: ['('] })).toThrow(/invalid regex in allowToolPatterns/)
    expect(() => resolveConfig({ hardDenyPatterns: ['['] })).toThrow(/invalid regex in hardDenyPatterns/)
    expect(() => resolveConfig({ reviewerProvider: 'provider-only' })).toThrow(/configure reviewerProvider and reviewerModel together/)
    expect(() => resolveConfig({ reviewerModel: 'model-only' })).toThrow(/configure reviewerProvider and reviewerModel together/)
    expect(() => resolveConfig({ onL1Deny: 'maybe' as 'deny' })).toThrow(/onL1Deny/)
    expect(() => resolveConfig({ onL1Error: 'maybe' as 'deny' })).toThrow(/onL1Error/)
  })
})
