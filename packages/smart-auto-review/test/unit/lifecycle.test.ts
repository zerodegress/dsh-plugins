import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { GenerateOptions, LlmCallConfig, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { PreToolDecision, ToolExecution } from '@deepseek-ai/dsh-tools'
import { AGENT_GUIDANCE, apply, type Config } from '../../lib/index.js'

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function* chunks(text: string): AsyncIterable<StreamChunk> {
  yield { type: 'block-start', index: 0, blockType: 'text' }
  yield { type: 'text-delta', index: 0, text }
  yield { type: 'block-end', index: 0, block: { type: 'text', text } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

interface HarnessOptions {
  preset?: string
  approvalOverride?: 'ask' | 'never' | undefined
  approvalDefaultPolicy?: 'ask' | 'never' | undefined
  headerRoute?: { provider: string; model: string }
  llmResponse?: string | ((config: LlmCallConfig, req: GenerateOptions) => AsyncIterable<StreamChunk> | Promise<never>)
  registerAutoError?: Error
  config?: Config
}

async function createHarness(options: HarnessOptions = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'smart-auto-review-life-'))
  tempDirs.push(dir)
  const auditLogPath = path.join(dir, 'audit.log')

  let currentPreset = options.preset ?? 'auto'
  const disposers: Array<() => unknown> = []
  let preExecuteHandler: ((exec: ToolExecution, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>) | undefined
  let preExecuteOptions: { prepend?: boolean } | undefined
  let guidanceSection: { text: (ctx: unknown) => string; order: number; interpolate?: boolean } | undefined
  let autoAdmit: (() => void) | undefined
  const registerAutoDisposer = vi.fn(async () => {})
  const guidanceDisposer = vi.fn(() => {})
  const listenerDisposer = vi.fn(() => {})
  const setSpy = vi.fn()
  const setPresetSpy = vi.fn()
  const llmCalls: Array<{ config: LlmCallConfig; request: GenerateOptions }> = []

  const sessionEvents = [
    {
      type: 'user/message',
      seq: 1,
      time: 1,
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Clean build artifacts in this repo.' }] },
    },
  ]

  const session = {
    id: 'session-test-1',
    header: { cwd: '/workspace/demo' },
    surface: { nodes: [1] },
    snapshotEvents: () => [...sessionEvents],
    requestHeader: () => options.headerRoute === undefined ? undefined : { config: options.headerRoute },
  }

  const fakeCtx = {
    permissionPresets: {
      current: () => currentPreset,
      set: setSpy,
      setPreset: setPresetSpy,
      registerAuto(admit: () => void) {
        if (options.registerAutoError !== undefined) throw options.registerAutoError
        autoAdmit = admit
        return registerAutoDisposer
      },
    },
    approval: {
      config: options.approvalDefaultPolicy === undefined ? {} : { policy: options.approvalDefaultPolicy },
      overrideOf: () => options.approvalOverride,
    },
    workingDirectory: {
      ensure: async () => '/workspace/demo',
    },
    systemPrompt: {
      getSectionOrder: () => 100,
      section(def: { text: (ctx: unknown) => string; order: number; interpolate?: boolean }) {
        guidanceSection = def
        return guidanceDisposer
      },
    },
    on(_event: string, handler: typeof preExecuteHandler, opts?: { prepend?: boolean }) {
      preExecuteHandler = handler
      preExecuteOptions = opts
      return listenerDisposer
    },
    llm: {
      async prepareCall(config: LlmCallConfig) {
        return {
          config,
          stream(request: GenerateOptions) {
            llmCalls.push({ config, request })
            const responder = options.llmResponse
            if (typeof responder === 'function') {
              const out = responder(config, request)
              if (out instanceof Promise) {
                return { [Symbol.asyncIterator]: () => ({ next: () => out }) }
              }
              return out
            }
            return chunks(responder ?? '{"risk":"low","decision":"allow","reason":"looks safe"}')
          },
        }
      },
    },
    effect(generator: () => Generator<() => unknown>) {
      for (const cleanup of generator()) {
        if (typeof cleanup === 'function') disposers.push(cleanup)
      }
    },
  }

  apply(fakeCtx as unknown as Context, {
    auditLogPath,
    ...options.config,
  })

  const dispose = async () => {
    for (let i = disposers.length - 1; i >= 0; i -= 1) {
      await disposers[i]?.()
    }
  }

  const readAudit = async () => {
    try {
      const content = await readFile(auditLogPath, 'utf8')
      return content.trim().split('\n').filter(Boolean).map(line => JSON.parse(line) as Record<string, unknown>)
    } catch {
      return []
    }
  }

  const makeExec = (name: string, args: unknown, overrides: Partial<ToolExecution> = {}): ToolExecution => ({
    name,
    arguments: args,
    agent: { session },
    signal: new AbortController().signal,
    ...overrides,
  } as unknown as ToolExecution)

  return {
    setPreset: (preset: string) => { currentPreset = preset },
    getHandler: () => preExecuteHandler!,
    preExecuteOptions,
    getGuidance: () => guidanceSection,
    getAutoAdmit: () => autoAdmit,
    registerAutoDisposer,
    guidanceDisposer,
    listenerDisposer,
    setSpy,
    setPresetSpy,
    llmCalls,
    session,
    sessionEvents,
    makeExec,
    readAudit,
    dispose,
  }
}

describe('smart-auto-review lifecycle and policy routing', () => {
  it('registers prepend listener, claims auto, and never mutates session preset on dispose', async () => {
    const h = await createHarness({ headerRoute: { provider: 'sess-prov', model: 'sess-mod' } })
    expect(h.preExecuteOptions?.prepend).toBe(true)
    expect(h.getAutoAdmit()).toBeTypeOf('function')
    expect(() => h.getAutoAdmit()?.()).not.toThrow()

    await h.dispose()

    expect(h.setSpy).not.toHaveBeenCalled()
    expect(h.setPresetSpy).not.toHaveBeenCalled()
    expect(h.registerAutoDisposer).toHaveBeenCalledTimes(1)
    expect(h.guidanceDisposer).toHaveBeenCalledTimes(1)
    expect(h.listenerDisposer).toHaveBeenCalledTimes(1)
    expect(() => h.getAutoAdmit()?.()).toThrow(/closing/)
  })

  it('passes through non-auto presets and top-level run_code while reviewing PTC inner calls', async () => {
    const h = await createHarness({
      preset: 'workspace-write',
      headerRoute: { provider: 'p', model: 'm' },
    })
    const next = vi.fn(async (): Promise<PreToolDecision> => ({ kind: 'allow' }))
    expect(await h.getHandler()(h.makeExec('bash', { command: 'rm -rf /' }), next)).toEqual({ kind: 'allow' })
    expect(next).toHaveBeenCalledTimes(1)
    expect(h.llmCalls).toHaveLength(0)

    h.setPreset('auto')
    expect(await h.getHandler()(h.makeExec('run_code', { code: '1+1' }), next)).toEqual({ kind: 'allow' })
    expect(next).toHaveBeenCalledTimes(2)
    expect(h.llmCalls).toHaveLength(0)

    const inner = h.makeExec('bash', { command: 'rm -rf build' }, { parent: { callId: 'root' } as unknown as ToolExecution })
    expect(await h.getHandler()(inner, next)).toEqual({ kind: 'allow' })
    expect(h.llmCalls).toHaveLength(1)
    await h.dispose()
  })

  it('handles L0 allow (preserving downstream deny) and L0 hard-deny without calling LLM', async () => {
    const h = await createHarness({ headerRoute: { provider: 'p', model: 'm' } })
    const downstreamDeny: PreToolDecision = { kind: 'deny', reason: 'downstream block' }
    const resAllow = await h.getHandler()(h.makeExec('web_search', { query: 'dsh' }), async () => downstreamDeny)
    expect(resAllow).toEqual(downstreamDeny)
    expect(h.llmCalls).toHaveLength(0)

    const nextNever = vi.fn(async (): Promise<PreToolDecision> => ({ kind: 'allow' }))
    const resDeny = await h.getHandler()(h.makeExec('bash', { command: 'rm -rf /' }), nextNever)
    expect(resDeny.kind).toBe('deny')
    if (resDeny.kind === 'deny') {
      expect(resDeny.reason).toContain('[AUTO-APPROVAL REJECTED]')
      expect(resDeny.reason).toContain('Layer: L0-hard-deny')
      expect(resDeny.reason).toContain('Risk: high')
      expect(resDeny.info?.code).toBe('SMART_AUTO_REVIEW_L0_DENIED')
    }
    expect(nextNever).not.toHaveBeenCalled()
    expect(h.llmCalls).toHaveLength(0)

    await h.dispose()
    const entries = await h.readAudit()
    expect(entries.map(e => [e['layer'], e['decision']])).toEqual([
      ['L0-allow', 'deny'],
      ['L0-hard-deny', 'deny'],
    ])
  })

  it('routes L1 review using session fallback or custom route and omits temperature by default', async () => {
    const h = await createHarness({ headerRoute: { provider: 'sess-p', model: 'sess-m' } })
    const res = await h.getHandler()(
      h.makeExec('bash', { command: 'rm -rf build' }),
      async () => ({ kind: 'allow' }),
    )
    expect(res).toEqual({ kind: 'allow' })
    expect(h.llmCalls).toHaveLength(1)
    expect(h.llmCalls[0]?.config.provider).toBe('sess-p')
    expect(h.llmCalls[0]?.config.model).toBe('sess-m')
    expect(h.llmCalls[0]?.config.maxTokens).toBe(512)
    expect('temperature' in (h.llmCalls[0]?.config ?? {})).toBe(false)
    const userText = h.llmCalls[0]?.request.messages[0]?.content[0]
    if (userText?.type === 'text') {
      expect(userText.text).toContain('<trusted_user_intent>')
    }
    await h.dispose()

    const custom = await createHarness({
      headerRoute: { provider: 'sess-p', model: 'sess-m' },
      config: { reviewerProvider: 'rev-p', reviewerModel: 'rev-m' },
    })
    await custom.getHandler()(custom.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))
    expect(custom.llmCalls[0]?.config.provider).toBe('rev-p')
    expect(custom.llmCalls[0]?.config.model).toBe('rev-m')
    await custom.dispose()
  })

  it('returns structured denial feedback on L1 deny without mutating session events', async () => {
    const h = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      llmResponse: '{"risk":"medium","decision":"deny","reason":"outside scope","suggestion":"inspect first"}',
    })
    const eventsBefore = h.sessionEvents.length
    const res = await h.getHandler()(h.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))
    expect(res.kind).toBe('deny')
    if (res.kind === 'deny') {
      expect(res.reason).toContain('[AUTO-APPROVAL REJECTED]')
      expect(res.reason).toContain('outside scope')
      expect(res.reason).toContain('inspect first')
      expect(res.info?.code).toBe('SMART_AUTO_REVIEW_L1_DENIED')
    }
    expect(h.sessionEvents.length).toBe(eventsBefore)
    await h.dispose()
  })

  it('supports onL1Deny=ask and respects both override and global approval policy never', async () => {
    const askOk = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      approvalOverride: 'ask',
      llmResponse: '{"risk":"medium","decision":"deny","reason":"confirm delete"}',
      config: { onL1Deny: 'ask' },
    })
    const resAsk = await askOk.getHandler()(askOk.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))
    expect(resAsk.kind).toBe('ask')
    if (resAsk.kind === 'ask') {
      expect(resAsk.displayReason?.en).toContain('confirm delete')
      expect(resAsk.displayReason?.zh).toContain('confirm delete')
    }
    await askOk.dispose()

    const downstreamDeny = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      approvalOverride: 'ask',
      llmResponse: '{"risk":"medium","decision":"deny","reason":"confirm delete"}',
      config: { onL1Deny: 'ask' },
    })
    const resDown = await downstreamDeny.getHandler()(
      downstreamDeny.makeExec('bash', { command: 'rm -rf build' }),
      async () => ({ kind: 'deny', reason: 'policy deny' }),
    )
    expect(resDown).toEqual({ kind: 'deny', reason: 'policy deny' })
    await downstreamDeny.dispose()
    expect((await downstreamDeny.readAudit())[0]?.['decision']).toBe('deny')

    const overrideNever = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      approvalOverride: 'never',
      llmResponse: '{"risk":"medium","decision":"deny","reason":"confirm delete"}',
      config: { onL1Deny: 'ask' },
    })
    expect((await overrideNever.getHandler()(overrideNever.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))).kind).toBe('deny')
    await overrideNever.dispose()

    const globalNever = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      approvalOverride: undefined,
      approvalDefaultPolicy: 'never',
      llmResponse: '{"risk":"medium","decision":"deny","reason":"confirm delete"}',
      config: { onL1Deny: 'ask' },
    })
    expect((await globalNever.getHandler()(globalNever.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))).kind).toBe('deny')
    await globalNever.dispose()
  })

  it('handles onL1Error deny default and ask degradation with approval policy check', async () => {
    const denyDefault = await createHarness({ headerRoute: undefined })
    const resDeny = await denyDefault.getHandler()(denyDefault.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))
    expect(resDeny.kind).toBe('deny')
    if (resDeny.kind === 'deny') {
      expect(resDeny.reason).toContain('Layer: L1-error')
      expect(resDeny.reason).toContain('Risk: unknown')
      expect(resDeny.info?.code).toBe('SMART_AUTO_REVIEW_L1_ERROR')
    }
    await denyDefault.dispose()

    const askOnErr = await createHarness({
      headerRoute: undefined,
      approvalDefaultPolicy: 'ask',
      config: { onL1Error: 'ask' },
    })
    expect((await askOnErr.getHandler()(askOnErr.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))).kind).toBe('ask')
    await askOnErr.dispose()

    const neverOnErr = await createHarness({
      headerRoute: undefined,
      approvalDefaultPolicy: 'never',
      config: { onL1Error: 'ask' },
    })
    expect((await neverOnErr.getHandler()(neverOnErr.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))).kind).toBe('deny')
    await neverOnErr.dispose()
  })

  it('injects guidance only for auto preset and skips registration when disabled', async () => {
    const h = await createHarness({ headerRoute: { provider: 'p', model: 'm' } })
    const section = h.getGuidance()
    expect(section).toBeDefined()
    expect(section?.interpolate).toBe(false)
    expect(section?.text({ session: h.session })).toBe(AGENT_GUIDANCE)
    h.setPreset('workspace-write')
    expect(section?.text({ session: h.session })).toBe('')
    await h.dispose()

    const off = await createHarness({ config: { injectAgentGuidance: false } })
    expect(off.getGuidance()).toBeUndefined()
    await off.dispose()
  })

  it('cancels in-flight L1 review cleanly on dispose', async () => {
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => { started = resolve })
    const h = await createHarness({
      headerRoute: { provider: 'p', model: 'm' },
      llmResponse: () => {
        started()
        return new Promise<never>(() => {})
      },
    })
    const pending = h.getHandler()(h.makeExec('bash', { command: 'rm -rf build' }), async () => ({ kind: 'allow' }))
    await startedPromise
    await h.dispose()
    expect(await pending).toEqual({ kind: 'cancel' })
  })

  it('respects claimOfficialAutoPreset=false and reports actionable error on duplicate registerAuto', async () => {
    const unclaimed = await createHarness({ config: { claimOfficialAutoPreset: false } })
    expect(unclaimed.getAutoAdmit()).toBeUndefined()
    await unclaimed.dispose()

    await expect(createHarness({
      registerAutoError: new Error('preset "auto" is already registered'),
    })).rejects.toThrow(/@deepseek-ai\/dsh-experimental-auto-review.*claimOfficialAutoPreset/)
  })
})
