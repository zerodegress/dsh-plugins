import { SECTARY_ID, SECTARY_RPC_CHANNEL } from '../src/shared.ts'
import { en, NS, zh } from './locales.ts'
import type { ConnectionPhase, RpcResult, SectaryBridge, Translate } from './types.ts'

interface ClientContext {
  effect(fn: () => (() => void) | void, label?: string): void
  locale: {
    register(ns: string, dictionaries: { en: Record<string, string>; zh: Record<string, string> }): () => void
    bind(ns: string): Translate
  }
  slots: {
    inject(name: string, callback: () => () => void): () => void
    register(options: {
      name: string
      key?: string
      id?: string
      order?: number
      label?: string | (() => string)
      locale?: string
      inject?: () => object
    }, component: unknown): () => void
  }
  connection: {
    rpc: {
      call(channel: string, endpoint: string, payload: unknown, signal?: AbortSignal): Promise<RpcResult<unknown>>
    }
    state: {
      getSnapshot(): ConnectionPhase | undefined
      subscribe(listener: () => void): () => void
    }
  }
  uiWorkspace: { openSession(sessionId: string): void }
}

export const inject = ['slots', 'locale', 'connection', 'uiWorkspace']

export function SectaryIcon({ size = 18 }: { size?: number; active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
      style={{ display: 'block' }}>
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7.5A2.5 2.5 0 0 1 5 18.5v-13Z" />
      <path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h4.5" />
    </svg>
  )
}

export function SectaryPage({ t }: { t: Translate; bridge: SectaryBridge }) {
  return (
    <section className="sectary-root" aria-label={t('app.title')}>
      <p>{t('state.placeholder')}</p>
    </section>
  )
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'sectary: dictionaries')
  const t = ctx.locale.bind(NS)
  const bridge: SectaryBridge = {
    rpcCall: (operation, payload, signal) => ctx.connection.rpc.call(SECTARY_RPC_CHANNEL, operation, payload, signal),
    openWorkerSession: sessionId => ctx.uiWorkspace.openSession(sessionId),
    getConnectionState: () => ctx.connection.state.getSnapshot(),
    subscribeConnectionState: listener => ctx.connection.state.subscribe(listener),
  }
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: SECTARY_ID,
    locale: NS,
    inject: () => ({ bridge }),
  }, SectaryPage)), 'sectary: main panel')
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: SECTARY_ID,
    order: 20,
    locale: NS,
    label: () => t('app.title'),
  }, SectaryIcon)), 'sectary: sidebar entry')
}
