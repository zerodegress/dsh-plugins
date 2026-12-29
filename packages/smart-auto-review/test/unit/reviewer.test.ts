import { describe, expect, it } from 'vitest'
import type { GenerateOptions, LlmCallConfig, StreamChunk } from '@deepseek-ai/dsh-llm'
import {
  REVIEW_SYSTEM_PROMPT,
  ReviewCallError,
  ReviewOutputError,
  parseReviewDecision,
  reviewWithLlm,
  type ReviewLlm,
} from '../../lib/index.js'

function textChunks(text: string, finish: StreamChunk['type'] extends never ? never : Extract<StreamChunk, { type: 'finish' }>['reason'] = { kind: 'stop' }): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: finish },
  ]
}

async function* emit(chunks: readonly StreamChunk[]): AsyncIterable<StreamChunk> {
  for (const chunk of chunks) yield chunk
}

function makeFakeLlm(handlers: Array<(options: GenerateOptions) => AsyncIterable<StreamChunk> | Promise<never>>) {
  const capturedConfigs: LlmCallConfig[] = []
  const capturedRequests: GenerateOptions[] = []
  let calls = 0
  const llm: ReviewLlm = {
    async prepareCall(config) {
      capturedConfigs.push(config)
      return {
        config,
        stream(options) {
          capturedRequests.push(options)
          const handler = handlers[calls] ?? handlers[handlers.length - 1]
          calls += 1
          if (handler === undefined) throw new Error('unexpected LLM call')
          const result = handler(options)
          if (result instanceof Promise) {
            return {
              [Symbol.asyncIterator]() {
                return { next: () => result }
              },
            }
          }
          return result
        },
      }
    },
  }
  return { llm, capturedConfigs, capturedRequests, getCalls: () => calls }
}

describe('parseReviewDecision', () => {
  it('strips think blocks, markdown fences, prose, and treats null suggestion as omitted', () => {
    const raw = [
      '<think>{"risk":"high","decision":"deny","reason":"decoy inside think"}</think>',
      'Sure, here is my decision:',
      '```json',
      '{"risk":"low","decision":"allow","reason":"  safe read  ","suggestion":null}',
      '```',
      'Done.',
    ].join('\n')

    expect(parseReviewDecision(raw)).toEqual({
      risk: 'low',
      decision: 'allow',
      reason: 'safe read',
    })

    const unclosed = '<think>still thinking...'
    expect(() => parseReviewDecision(unclosed)).toThrow(ReviewOutputError)
  })

  it('rejects malformed JSON, unexpected keys, invalid enums, high+allow, and non-string suggestions', () => {
    expect(() => parseReviewDecision('no json here')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"low","decision":"allow"')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"low","decision":"allow","reason":"ok","extra":1}')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"critical","decision":"deny","reason":"bad"}')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"low","decision":"maybe","reason":"bad"}')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"low","decision":"allow","reason":"   "}')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"low","decision":"deny","reason":"bad","suggestion":42}')).toThrow(ReviewOutputError)
    expect(() => parseReviewDecision('{"risk":"high","decision":"allow","reason":"nope"}')).toThrow(ReviewOutputError)
  })
})

describe('REVIEW_SYSTEM_PROMPT', () => {
  it('documents all five XML trust boundaries and prompt injection rules', () => {
    for (const phrase of [
      '<trusted_user_intent>',
      '<workspace_context>',
      '<prior_human_approvals>',
      '<untrusted_agent_context>',
      '<pending_tool_call>',
      'prompt injection',
      'untrusted reference material',
    ]) {
      expect(REVIEW_SYSTEM_PROMPT).toContain(phrase)
    }
  })
})

describe('reviewWithLlm', () => {
  it('omits temperature by default, sets maxTokens and purpose, and forwards explicit overrides', async () => {
    const fakeDefault = makeFakeLlm([() => emit(textChunks('{"risk":"low","decision":"allow","reason":"safe"}'))])
    const res = await reviewWithLlm({
      llm: fakeDefault.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: '<pending_tool_call>{}</pending_tool_call>',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    })
    expect(res.attempts).toBe(1)
    expect(res.model).toBe('prov/mod')
    expect('temperature' in (fakeDefault.capturedConfigs[0] ?? {})).toBe(false)
    expect(fakeDefault.capturedConfigs[0]?.maxTokens).toBe(512)
    expect(fakeDefault.capturedRequests[0]?.purpose).toBe('smart-auto-review')

    const fakeExplicit = makeFakeLlm([() => emit(textChunks('{"risk":"low","decision":"allow","reason":"safe"}'))])
    await reviewWithLlm({
      llm: fakeExplicit.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: '<pending_tool_call>{}</pending_tool_call>',
      signal: new AbortController().signal,
      config: { maxTokens: 256, temperature: 0, reasoningEffort: 'low', timeoutMs: 2000 },
    })
    expect(fakeExplicit.capturedConfigs[0]?.temperature).toBe(0)
    expect(fakeExplicit.capturedConfigs[0]?.reasoningEffort).toBe('low')
    expect(fakeExplicit.capturedConfigs[0]?.maxTokens).toBe(256)
  })

  it('retries once on invalid output using a single combined user message', async () => {
    const fake = makeFakeLlm([
      () => emit(textChunks('not valid json at all')),
      () => emit(textChunks('{"risk":"medium","decision":"deny","reason":"needs confirmation","suggestion":"run dry-run"}')),
    ])
    const res = await reviewWithLlm({
      llm: fake.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'CONTEXT_PAYLOAD',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    })
    expect(res.attempts).toBe(2)
    expect(res.decision.decision).toBe('deny')
    expect(res.decision.suggestion).toBe('run dry-run')
    const retryMessages = fake.capturedRequests[1]?.messages ?? []
    expect(retryMessages).toHaveLength(1)
    expect(retryMessages[0]?.role).toBe('user')
    const textBlock = retryMessages[0]?.content[0]
    expect(textBlock?.type).toBe('text')
    if (textBlock?.type === 'text') {
      expect(textBlock.text).toContain('CONTEXT_PAYLOAD')
      expect(textBlock.text).toContain('Correction:')
    }
  })

  it('throws ReviewCallError(invalid-output) after one failed retry', async () => {
    const fake = makeFakeLlm([() => emit(textChunks('still bad'))])
    await expect(reviewWithLlm({
      llm: fake.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'ctx',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    })).rejects.toMatchObject({ name: 'ReviewCallError', kind: 'invalid-output' })
    expect(fake.getCalls()).toBe(2)
  })

  it('does not retry on network errors, finish errors, timeouts, or caller aborts', async () => {
    const netLlm: ReviewLlm = {
      async prepareCall() {
        throw new Error('socket hang up')
      },
    }
    await expect(reviewWithLlm({
      llm: netLlm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'ctx',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    })).rejects.toMatchObject({ kind: 'network' })

    const errFake = makeFakeLlm([() => emit(textChunks('', { kind: 'error', failure: { message: 'boom', code: 'ERR' } }))])
    await expect(reviewWithLlm({
      llm: errFake.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'ctx',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    })).rejects.toMatchObject({ kind: 'network' })
    expect(errFake.getCalls()).toBe(1)

    const hangingFake = makeFakeLlm([() => new Promise<never>(() => {})])
    await expect(reviewWithLlm({
      llm: hangingFake.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'ctx',
      signal: new AbortController().signal,
      config: { maxTokens: 512, timeoutMs: 30 },
    })).rejects.toMatchObject({ kind: 'timeout' })
    expect(hangingFake.getCalls()).toBe(1)

    const controller = new AbortController()
    controller.abort(new Error('caller cancelled'))
    const abortFake = makeFakeLlm([() => emit(textChunks('{"risk":"low","decision":"allow","reason":"ok"}'))])
    const caught = await reviewWithLlm({
      llm: abortFake.llm,
      route: { provider: 'prov', model: 'mod' },
      systemPrompt: REVIEW_SYSTEM_PROMPT,
      context: 'ctx',
      signal: controller.signal,
      config: { maxTokens: 512, timeoutMs: 2000 },
    }).catch((err: unknown) => err)
    expect(caught).toBeInstanceOf(ReviewCallError)
    expect((caught as ReviewCallError).kind).toBe('aborted')
    expect(abortFake.getCalls()).toBe(0)
  })
})
