import { truncateHeadTail } from './text.js'

const SECRET_PATTERNS: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/gi, replacement: '[REDACTED PRIVATE KEY]' },
  { pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{4,}/gi, replacement: 'Bearer [REDACTED]' },
  { pattern: /\b(Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, replacement: '$1 [REDACTED]' },
  { pattern: /(?:^|(?<=[^A-Za-z0-9]))sk-(?:proj-)?[A-Za-z0-9_-]{8,}(?=$|[^A-Za-z0-9])/g, replacement: '[REDACTED API KEY]' },
  { pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{20,})\b/g, replacement: '[REDACTED TOKEN]' },
  { pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, replacement: '[REDACTED AWS KEY]' },
  { pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, replacement: '[REDACTED TOKEN]' },
  { pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g, replacement: '[REDACTED API KEY]' },
  { pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, replacement: '[REDACTED JWT]' },
  { pattern: /(https?:\/\/[^/\s:@]+:)([^@\s/]+)(@)/gi, replacement: '$1[REDACTED]$3' },
  { pattern: /((?:[?&]|^|\s)(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|secret|client[_-]?secret|pass(?:word|wd)?|pwd)=)([^&\s"'#]+)/gi, replacement: '$1[REDACTED]' },
  { pattern: /(\b(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|secret|client[_-]?secret|pass(?:word|wd)?|pwd|authorization)\b\s*["']?\s*[:=]\s*["']?)(?!Bearer\b|Basic\b|Token\b|\[REDACTED\])([^"'\s,;}\[\]]{3,})/gi, replacement: '$1[REDACTED]' },
]

export function redactSecrets(text: string): string {
  let output = text
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    output = output.replace(pattern, replacement)
  }
  return output
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.replace(/[_-]/g, '').toLowerCase()
  return normalized === 'token'
    || normalized === 'apikey'
    || normalized.endsWith('token')
    || normalized.endsWith('secret')
    || normalized.includes('passw')
    || normalized === 'pwd'
    || normalized === 'authorization'
    || normalized === 'proxyauthorization'
    || normalized === 'cookie'
    || normalized === 'setcookie'
    || normalized === 'credential'
    || normalized === 'credentials'
    || normalized.endsWith('privatekey')
    || normalized.endsWith('accesskey')
}

export interface SanitizeOptions {
  readonly maxStringChars: number
}

export function sanitizeValue(value: unknown, options: SanitizeOptions, seen?: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    const redacted = redactSecrets(value)
    const truncated = truncateHeadTail(redacted, options.maxStringChars, 0.65)
    return redactSecrets(truncated)
  }
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date) return value.toISOString()
  const visited = seen ?? new WeakSet<object>()
  if (visited.has(value)) return '[Circular]'
  visited.add(value)
  if (Array.isArray(value)) {
    return value.map(item => sanitizeValue(item, options, visited))
  }
  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (item !== null && item !== undefined && typeof item !== 'function' && isSensitiveKey(key)) {
      result[key] = '[REDACTED]'
      continue
    }
    result[key] = sanitizeValue(item, options, visited)
  }
  return result
}

export function sanitizeJson(value: unknown, maxStringChars: number, space = 2): string {
  const sanitized = sanitizeValue(value, { maxStringChars })
  try {
    const rendered = JSON.stringify(sanitized, null, space)
    return rendered === undefined ? redactSecrets(String(sanitized)) : redactSecrets(rendered)
  } catch {
    return redactSecrets(String(sanitized))
  }
}
