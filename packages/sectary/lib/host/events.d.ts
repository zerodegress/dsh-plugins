import type { EventsPollRequest, EventsPollResult, SectaryEvent } from '../shared.js';
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type SectaryEventDraft = DistributiveOmit<SectaryEvent, 'cursor'>;
export declare class EventHub {
    private readonly capacity;
    private readonly maxTimeoutMs;
    private nextCursor;
    private readonly buffer;
    private readonly waiters;
    private closed;
    constructor(capacity?: number, maxTimeoutMs?: number);
    get cursor(): number;
    publish(event: SectaryEventDraft): SectaryEvent;
    poll(request: EventsPollRequest, signal?: AbortSignal): Promise<EventsPollResult>;
    shutdown(): void;
    private pollLoop;
    private matches;
    private wait;
}
export {};
//# sourceMappingURL=events.d.ts.map