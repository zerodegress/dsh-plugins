import { SECTARY_ERROR_CODES } from '../src/shared.ts'
import type { Translate } from './types.ts'

export type Call = <T>(operation: string, payload: unknown, signal?: AbortSignal) => Promise<T>

export class RpcCallError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'RpcCallError'
    this.code = code
  }
}

const CODE_KEYS: Readonly<Record<string, string>> = {
  [SECTARY_ERROR_CODES.coreUnavailable]: 'error.coreUnavailable',
  [SECTARY_ERROR_CODES.invalidInput]: 'error.invalidInput',
  [SECTARY_ERROR_CODES.notFound]: 'error.notFound',
  [SECTARY_ERROR_CODES.scheduleConflict]: 'error.scheduleConflict',
  [SECTARY_ERROR_CODES.scheduleNotFound]: 'error.scheduleNotFound',
  [SECTARY_ERROR_CODES.forbidden]: 'error.forbidden',
  [SECTARY_ERROR_CODES.unavailable]: 'error.unavailable',
  [SECTARY_ERROR_CODES.internal]: 'error.internal',
}

export function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

export function errorText(error: unknown, t: Translate): string {
  if (isAbort(error)) return ''
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const key = typeof code === 'string' ? CODE_KEYS[code] : undefined
  if (key !== undefined) return message ? `${t(key)} — ${message}` : t(key)
  return message || t('error.transport')
}

export function formatTime(value: string | number | undefined): string {
  if (value === undefined || value === '') return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export function requestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}
