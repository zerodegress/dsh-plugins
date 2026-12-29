import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { redactSecrets } from './redaction.js'
import { truncateWithLabel } from './text.js'

export type AuditLayer = 'L0-allow' | 'L0-hard-deny' | 'L1-reviewer' | 'L1-error'

export type AuditDecision = 'allow' | 'deny' | 'ask'

export interface AuditEntryInput {
  readonly time: string
  readonly sessionId: string
  readonly toolName: string
  readonly layer: AuditLayer
  readonly decision: AuditDecision
  readonly risk: string
  readonly reason: string
  readonly latencyMs: number
  readonly reviewerModel: string
  readonly suggestion?: string
  readonly errorKind?: string
}

export interface AuditEntryRecord {
  readonly time: string
  readonly sessionId: string
  readonly toolName: string
  readonly layer: AuditLayer
  readonly decision: AuditDecision
  readonly risk: string
  readonly reason: string
  readonly latencyMs: number
  readonly reviewerModel: string
  readonly suggestion?: string
  readonly errorKind?: string
}

export function resolveDefaultAuditLogPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveDshHome(undefined, env), 'logs', 'smart-auto-review.log')
}

export function resolveAuditLogPath(configured: string | undefined, env: NodeJS.ProcessEnv = process.env): string {
  const trimmed = configured?.trim() ?? ''
  return trimmed === '' ? resolveDefaultAuditLogPath(env) : path.resolve(trimmed)
}

function clean(value: string, maxChars: number): string {
  return redactSecrets(truncateWithLabel(redactSecrets(value), maxChars, 0.7))
}

export function sanitizeAuditEntry(input: AuditEntryInput): AuditEntryRecord {
  return {
    time: input.time,
    sessionId: clean(input.sessionId, 200),
    toolName: clean(input.toolName, 200),
    layer: input.layer,
    decision: input.decision,
    risk: clean(input.risk, 80),
    reason: clean(input.reason, 2000),
    latencyMs: Number.isFinite(input.latencyMs) ? Math.max(0, Math.round(input.latencyMs)) : 0,
    reviewerModel: clean(input.reviewerModel, 300),
    ...input.suggestion === undefined ? {} : { suggestion: clean(input.suggestion, 1000) },
    ...input.errorKind === undefined ? {} : { errorKind: clean(input.errorKind, 120) },
  }
}

export class AuditLogger {
  private readonly target: string | undefined
  private queue: Promise<void> = Promise.resolve()

  constructor(target: string | undefined) {
    this.target = target
  }

  get logPath(): string | undefined {
    return this.target
  }

  append(input: AuditEntryInput): void {
    if (this.target === undefined) return
    let line: string
    try {
      line = `${JSON.stringify(sanitizeAuditEntry(input))}\n`
    } catch {
      return
    }
    const target = this.target
    this.queue = this.queue
      .then(async () => {
        await mkdir(path.dirname(target), { recursive: true })
        await appendFile(target, line, 'utf8')
      })
      .catch(() => {})
  }

  async flush(): Promise<void> {
    await this.queue
  }
}
