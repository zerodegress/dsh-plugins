import type { EventsPollRequest, EventsPollResult, SectaryEvent, Section } from '../shared.js'
import { SectaryError } from './errors.js'

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type SectaryEventDraft = DistributiveOmit<SectaryEvent, 'cursor'>

export class EventHub {
  private nextCursor = 0
  private readonly buffer: SectaryEvent[] = []
  private readonly waiters = new Set<() => void>()
  private closed = false

  constructor(private readonly capacity = 512, private readonly maxTimeoutMs = 30_000) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('event buffer capacity must be a positive integer')
    if (!Number.isInteger(maxTimeoutMs) || maxTimeoutMs < 0) throw new RangeError('event poll timeout must be a non-negative integer')
  }

  get cursor(): number {
    return this.nextCursor
  }

  publish(event: SectaryEventDraft): SectaryEvent {
    if (this.closed) throw new SectaryError('unavailable', 'sectary is shutting down', 503)
    const full = { ...event, cursor: ++this.nextCursor } as SectaryEvent
    this.buffer.push(full)
    if (this.buffer.length > this.capacity) this.buffer.splice(0, this.buffer.length - this.capacity)
    for (const wake of [...this.waiters]) wake()
    return full
  }

  poll(request: EventsPollRequest, signal?: AbortSignal): Promise<EventsPollResult> {
    const timeoutMs = Math.min(Math.max(request.timeoutMs ?? 0, 0), this.maxTimeoutMs)
    return this.pollLoop(request.cursor, timeoutMs, request.sections, signal)
  }

  shutdown(): void {
    if (this.closed) return
    this.closed = true
    for (const wake of [...this.waiters]) wake()
    this.waiters.clear()
    this.buffer.length = 0
  }

  private async pollLoop(
    cursor: number | undefined,
    timeoutMs: number,
    sections: readonly Section[] | undefined,
    signal?: AbortSignal,
  ): Promise<EventsPollResult> {
    const deadline = Date.now() + timeoutMs
    while (true) {
      if (this.closed) throw new SectaryError('unavailable', 'sectary is shutting down', 503)
      if (signal?.aborted === true) throw new SectaryError('aborted', 'request aborted', 499)
      if (cursor === undefined) return { cursor: this.nextCursor, events: [], reset: false }
      if (cursor > this.nextCursor) return { cursor: this.nextCursor, events: [], reset: true }
      const oldest = this.buffer[0]
      if (this.nextCursor > 0 && (oldest === undefined || cursor < oldest.cursor - 1)) {
        return { cursor: this.nextCursor, events: [], reset: true }
      }
      if (cursor < this.nextCursor) {
        const events = this.buffer.filter(event => event.cursor > cursor && this.matches(event, sections))
        return { cursor: this.nextCursor, events, reset: false }
      }
      if (timeoutMs <= 0 || Date.now() >= deadline) return { cursor: this.nextCursor, events: [], reset: false }
      await this.wait(Math.max(0, deadline - Date.now()), signal)
    }
  }

  private matches(event: SectaryEvent, sections: readonly Section[] | undefined): boolean {
    if (sections === undefined || sections.length === 0) return true
    if (event.type !== 'invalidate') return true
    return event.sections.some(section => sections.includes(section))
  }

  private wait(timeoutMs: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        this.waiters.delete(onWake)
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
      }
      const finish = (): void => {
        if (settled) return
        settled = true
        cleanup()
        resolve()
      }
      const onWake = (): void => { finish() }
      const onAbort = (): void => {
        if (settled) return
        settled = true
        cleanup()
        reject(new SectaryError('aborted', 'request aborted', 499))
      }
      const timer = setTimeout(finish, timeoutMs)
      this.waiters.add(onWake)
      if (signal?.aborted === true) { onAbort(); return }
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }
}
