export interface RpcFailure {
  readonly code: string
  readonly message: string
  readonly details?: object
}

export type RpcResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RpcFailure }

export type ConnectionPhase = 'connected' | 'disconnected' | 'connecting'

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface SectaryBridge {
  readonly rpcCall: (operation: string, payload: unknown, signal?: AbortSignal) => Promise<RpcResult<unknown>>
  readonly openWorkerSession: (sessionId: string) => void
  readonly getConnectionState: () => ConnectionPhase | undefined
  readonly subscribeConnectionState: (listener: () => void) => () => void
}

export interface StreamingReply {
  readonly turn?: number
  readonly step?: number
  readonly text: string
}
