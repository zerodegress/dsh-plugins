import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AuditLogger, resolveAuditLogPath, resolveDefaultAuditLogPath } from '../../lib/index.js'

const FAKE_SK = 'sk-test-fake-000000000001'
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('audit logger', () => {
  it('resolves default path from DSH_HOME and respects explicit paths', () => {
    expect(resolveDefaultAuditLogPath({ DSH_HOME: '/tmp/custom-dsh-home' })).toBe(
      path.join('/tmp/custom-dsh-home', 'logs', 'smart-auto-review.log'),
    )
    expect(resolveAuditLogPath(undefined, { DSH_HOME: '/tmp/custom-dsh-home' })).toBe(
      path.join('/tmp/custom-dsh-home', 'logs', 'smart-auto-review.log'),
    )
    expect(resolveAuditLogPath('/tmp/explicit/audit.log', { DSH_HOME: '/tmp/custom-dsh-home' })).toBe(
      '/tmp/explicit/audit.log',
    )
  })

  it('creates parent directories, writes redacted JSONL records, and flushes cleanly', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'smart-auto-review-audit-'))
    tempDirs.push(dir)
    const logPath = path.join(dir, 'nested', 'smart-auto-review.log')
    const logger = new AuditLogger(logPath)
    logger.append({
      time: '2026-12-29T00:00:00.000Z',
      sessionId: 'sess-1',
      toolName: 'bash',
      layer: 'L1-reviewer',
      decision: 'deny',
      risk: 'medium',
      reason: `Blocked secret ${FAKE_SK}`,
      latencyMs: 42.7,
      reviewerModel: 'prov/mod',
      suggestion: 'Use safer command',
      errorKind: undefined as unknown as string,
    })
    await logger.flush()

    const raw = await readFile(logPath, 'utf8')
    const lines = raw.trim().split('\n')
    expect(lines).toHaveLength(1)
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    expect(parsed['time']).toBe('2026-12-29T00:00:00.000Z')
    expect(parsed['sessionId']).toBe('sess-1')
    expect(parsed['toolName']).toBe('bash')
    expect(parsed['layer']).toBe('L1-reviewer')
    expect(parsed['decision']).toBe('deny')
    expect(parsed['risk']).toBe('medium')
    expect(parsed['latencyMs']).toBe(43)
    expect(parsed['reviewerModel']).toBe('prov/mod')
    expect(parsed['suggestion']).toBe('Use safer command')
    expect(String(parsed['reason'])).not.toContain(FAKE_SK)
    expect(String(parsed['reason'])).toContain('[REDACTED API KEY]')
  })

  it('is a no-op when disabled and swallows write failures best-effort', async () => {
    const disabled = new AuditLogger(undefined)
    disabled.append({
      time: '2026-12-29T00:00:00.000Z',
      sessionId: 'sess-1',
      toolName: 'read',
      layer: 'L0-allow',
      decision: 'allow',
      risk: 'low',
      reason: 'ok',
      latencyMs: 1,
      reviewerModel: 'none',
    })
    await expect(disabled.flush()).resolves.toBeUndefined()

    const dir = await mkdtemp(path.join(os.tmpdir(), 'smart-auto-review-bad-'))
    tempDirs.push(dir)
    const fileBlocker = path.join(dir, 'not-a-dir')
    await writeFile(fileBlocker, 'blocker', 'utf8')
    const unwritable = new AuditLogger(path.join(fileBlocker, 'audit.log'))
    unwritable.append({
      time: '2026-12-29T00:00:00.000Z',
      sessionId: 'sess-1',
      toolName: 'read',
      layer: 'L0-allow',
      decision: 'allow',
      risk: 'low',
      reason: 'ok',
      latencyMs: 1,
      reviewerModel: 'none',
    })
    await expect(unwritable.flush()).resolves.toBeUndefined()
  })
})
