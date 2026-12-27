export class SectaryError extends Error {
  readonly code: string
  readonly httpStatus: number
  readonly details: Record<string, unknown>

  constructor(code: string, message: string, httpStatus = 500, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'SectaryError'
    this.code = code
    this.httpStatus = httpStatus
    this.details = details
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function toSectaryError(error: unknown): SectaryError {
  if (error instanceof SectaryError) return error
  return new SectaryError('internal_error', 'internal error', 500)
}
