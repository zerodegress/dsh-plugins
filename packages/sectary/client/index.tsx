import { useCallback, useEffect, useRef, useState } from 'react'
import type { CoreStatus, EventsPollResult, PendingInteraction } from '../src/shared.ts'
import { SECTARY_ID, SECTARY_RPC_CHANNEL } from '../src/shared.ts'
import { errorText, isAbort, RpcCallError } from './common.tsx'
import type { Call } from './common.tsx'
import { ConversationPanel } from './conversation.tsx'
import { SectaryIcon } from './icon.tsx'
import { NS, en, zh } from './locales.ts'
import { SectarySettings } from './settings.tsx'
import type { ConnectionPhase, RpcResult, SectaryBridge, StreamingReply, Translate } from './types.ts'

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

const CONTENT_SECTIONS = new Set(['conversation', 'tasks', 'schedules', 'interactions'])

export const inject = ['slots', 'locale', 'connection', 'uiWorkspace']
export { SectaryIcon }
export { Markdown, parseInline, parseMarkdown, safeHref } from './markdown.tsx'
export { taskMetaItems } from './task-meta.ts'

interface Notice { readonly tone: 'ok' | 'error'; readonly text: string }

export function SectaryPage({ t, bridge }: { t: Translate; bridge: SectaryBridge }) {
  const [phase, setPhase] = useState<ConnectionPhase | undefined>(() => bridge.getConnectionState())
  const [rev, setRev] = useState({ status: 0, conversation: 0, interactions: 0 })
  const [status, setStatus] = useState<CoreStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [statusError, setStatusError] = useState('')
  const [resetting, setResetting] = useState(false)
  const [interactions, setInteractions] = useState<PendingInteraction[]>([])
  const [stream, setStream] = useState<StreamingReply | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const cursorRef = useRef<number | undefined>(undefined)
  const online = phase !== 'disconnected' && phase !== 'connecting'
  const shownPhase: ConnectionPhase = phase ?? 'connecting'
  useEffect(() => bridge.subscribeConnectionState(() => setPhase(bridge.getConnectionState())), [bridge])
  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), 5500)
    return () => window.clearTimeout(timer)
  }, [notice])
  const call = useCallback(async <T,>(operation: string, payload: unknown, signal?: AbortSignal): Promise<T> => {
    const result = await bridge.rpcCall(operation, payload, signal)
    if (!result.ok) throw new RpcCallError(result.error.code, result.error.message)
    return result.value as T
  }, [bridge])
  const bump = useCallback((sections: readonly string[]) => {
    setRev(previous => {
      const targets = sections.length === 0 ? [...CONTENT_SECTIONS, 'status'] : sections
      const next = { ...previous }
      let changed = false
      if (targets.includes('status')) { next.status += 1; changed = true }
      if (targets.some(section => CONTENT_SECTIONS.has(section))) { next.conversation += 1; changed = true }
      if (targets.includes('interactions') || targets.includes('conversation')) { next.interactions += 1; changed = true }
      return changed ? next : previous
    })
  }, [])
  useEffect(() => {
    if (!online) return
    const abort = new AbortController()
    setStatusLoading(true)
    call<CoreStatus>('status.get', {}, abort.signal).then(value => {
      if (abort.signal.aborted) return
      setStatus(value)
      setStatusError('')
      setStatusLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setStatusError(errorText(err, t))
      setStatusLoading(false)
    })
    return () => abort.abort()
  }, [online, rev.status, call, t])
  useEffect(() => {
    if (!online) return
    const abort = new AbortController()
    call<PendingInteraction[]>('interactions.list', {}, abort.signal).then(list => {
      if (!abort.signal.aborted) setInteractions(list)
    }).catch(() => undefined)
    return () => abort.abort()
  }, [online, rev.interactions, call])
  useEffect(() => {
    if (!online) return
    const abort = new AbortController()
    let stopped = false
    let retryTimer: number | undefined
    const wait = (ms: number) => new Promise<void>(resolve => {
      const done = () => {
        if (retryTimer !== undefined) window.clearTimeout(retryTimer)
        retryTimer = undefined
        abort.signal.removeEventListener('abort', done)
        resolve()
      }
      retryTimer = window.setTimeout(done, ms)
      abort.signal.addEventListener('abort', done, { once: true })
    })
    const loop = async () => {
      while (!stopped && !abort.signal.aborted) {
        try {
          const payload = cursorRef.current === undefined ? { timeoutMs: 25000 } : { cursor: cursorRef.current, timeoutMs: 25000 }
          const result = await call<EventsPollResult>('events.poll', payload, abort.signal)
          if (stopped || abort.signal.aborted) return
          cursorRef.current = result.cursor
          if (result.reset) bump([])
          for (const event of result.events) {
            if (event.type === 'invalidate') {
              bump(event.sections)
            } else if (event.type === 'conversation.delta') {
              setStream(previous => ({
                ...(event.turn === undefined ? {} : { turn: event.turn }),
                ...(event.step === undefined ? {} : { step: event.step }),
                text: (event.reset === true ? '' : previous?.text ?? '') + event.text,
              }))
            } else if (event.type === 'interaction') {
              setInteractions(previous => [...previous.filter(item => item.id !== event.interaction.id), event.interaction])
            } else if (event.type === 'interaction.resolved') {
              setInteractions(previous => previous.filter(item => item.id !== event.interactionId))
            }
          }
        } catch (err) {
          if (stopped || abort.signal.aborted || isAbort(err)) return
          await wait(1500)
        }
      }
    }
    void loop()
    return () => {
      stopped = true
      abort.abort()
      if (retryTimer !== undefined) window.clearTimeout(retryTimer)
    }
  }, [online, call, bump])
  const refreshStatus = useCallback(() => bump(['status']), [bump])
  const refreshConversation = useCallback(() => bump(['conversation']), [bump])
  const refreshInteractions = useCallback(() => bump(['interactions', 'conversation', 'tasks']), [bump])
  const clearStream = useCallback(() => setStream(null), [])
  const handleResolved = useCallback((id: string) => setInteractions(previous => previous.filter(item => item.id !== id)), [])
  const openWorker = useCallback((sessionId: string) => bridge.openWorkerSession(sessionId), [bridge])
  const resetCore = async () => {
    if (resetting || !online) return
    if (!window.confirm(`${t('status.resetConfirmTitle')}\n\n${t('status.resetConfirmText')}`)) return
    setResetting(true)
    setStatusError('')
    try {
      const value = await call<CoreStatus>('core.reset', {})
      setStatus(value)
      setStream(null)
      setInteractions([])
      bump([])
      setNotice({ tone: 'ok', text: t('status.resetDone') })
    } catch (err) {
      setStatusError(errorText(err, t))
    } finally { setResetting(false) }
  }
  const ready = status?.state === 'ready'
  const stateName = status?.state ?? 'starting'
  const stateLabel = t(`status.state.${stateName}`)
  return (
    <section className="sectary-root sectary-chat" aria-label={t('app.title')}>
      <header className="sectary-chat-header">
        <div className="sectary-shared-identity">
          <span className="sectary-shared-mark" aria-hidden="true"><SectaryIcon size={19} /></span>
          <div><div className="sectary-chat-name">{t('app.title')}</div><div className="sectary-chat-role">{t('app.subtitle')}</div></div>
        </div>
        <div className="sectary-chat-header-meta">
          {online && ready && status?.sessionId !== undefined && (
            <button type="button" className="sectary-native-link" onClick={() => bridge.openWorkerSession(status.sessionId as string)} title={t('conv.openNativeHint')} aria-label={t('conv.openNativeHint')}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>
              <span>{t('conv.openNative')}</span>
            </button>
          )}
          <span className={`sectary-status${online && ready ? ' is-ready' : ''}`} title={`${t('status.connection')} · ${stateLabel}${status === null ? '' : ` · v${status.version}`}`}>
            <span className="sectary-status-dot" aria-hidden="true" />
            {!online ? t(`conn.${shownPhase}`) : status === null && statusLoading ? t('state.loading') : stateLabel}
          </span>
        </div>
      </header>
      {!online && <div className="sectary-banner sectary-banner-warn" role="status">{t('notice.offline')}</div>}
      {online && statusError !== '' && <div className="sectary-banner sectary-banner-error" role="alert"><span>{t('status.loadError')}: {statusError}</span><button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={refreshStatus}>{t('common.retry')}</button></div>}
      {status?.state === 'unavailable' && (
        <section className="sectary-banner sectary-banner-error sectary-unavailable" role="alert">
          <div><strong>{t('status.unavailableTitle')}</strong><p>{t('status.unavailableHint')}{status.error !== undefined ? ` ${status.error}.` : ''}</p></div>
          <button type="button" className="sectary-btn sectary-btn-danger" onClick={() => void resetCore()} disabled={!online || resetting}>{resetting ? t('status.resetting') : t('status.resetConfirmAction')}</button>
        </section>
      )}
      <ConversationPanel call={call} t={t} online={online} available={ready} unavailable={status?.state === 'unavailable'} revision={rev.conversation} stream={stream}
        onStreamClear={clearStream} onRefresh={refreshConversation} interactions={interactions} onInteractionResolved={handleResolved} onInteractionRefresh={refreshInteractions} onOpenWorker={openWorker} />
      {notice !== null && (
        <div className={`sectary-toast sectary-toast-${notice.tone}`} role="status">
          <span>{notice.text}</span>
          <button type="button" className="sectary-toast-close" aria-label={t('common.dismiss')} onClick={() => setNotice(null)}>×</button>
        </div>
      )}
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
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SECTARY_ID,
    order: 30,
    label: () => t('settings.nav'),
    locale: NS,
    inject: () => ({ bridge }),
  }, SectarySettings)), 'sectary: settings section')
  ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: SECTARY_ID,
    locale: NS,
  }, SectaryIcon)), 'sectary: settings icon')
}
