import { useCallback, useEffect, useRef, useState } from 'react'
import type { CoreStatus, EventsPollResult, PendingInteraction } from '../src/shared.ts'
import { SECTARY_ID, SECTARY_RPC_CHANNEL, SECTARY_SOUL_MAX_BYTES } from '../src/shared.ts'
import { ConversationPanel, InteractionsPanel } from './conversation.tsx'
import { ApiPanel, SchedulesPanel, SoulPanel, TasksPanel } from './control.tsx'
import { ModelPanel } from './model.tsx'
import { errorText, isAbort, RpcCallError } from './common.tsx'
import type { Call } from './common.tsx'
import { NS, en, zh } from './locales.ts'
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

type Tab = 'conversation' | 'interactions' | 'tasks' | 'schedules' | 'soul' | 'model' | 'api'
const TABS: readonly { id: Tab; key: string }[] = [
  { id: 'conversation', key: 'nav.conversation' },
  { id: 'interactions', key: 'nav.interactions' },
  { id: 'tasks', key: 'nav.tasks' },
  { id: 'schedules', key: 'nav.schedules' },
  { id: 'soul', key: 'nav.soul' },
  { id: 'model', key: 'nav.model' },
  { id: 'api', key: 'nav.api' },
]
const SECTION_KEYS = ['status', 'conversation', 'interactions', 'tasks', 'schedules', 'soul', 'model', 'tokens'] as const

export const inject = ['slots', 'locale', 'connection', 'uiWorkspace']

export function SectaryIcon({ size = 18 }: { size?: number; active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7.5A2.5 2.5 0 0 1 5 18.5v-13Z" />
      <path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h4.5" />
    </svg>
  )
}

interface Notice { readonly tone: 'ok' | 'error'; readonly text: string }

export function SectaryPage({ t, bridge }: { t: Translate; bridge: SectaryBridge }) {
  const [phase, setPhase] = useState<ConnectionPhase | undefined>(() => bridge.getConnectionState())
  const [tab, setTab] = useState<Tab>('conversation')
  const [rev, setRev] = useState<Record<string, number>>({ status: 0, conversation: 0, interactions: 0, tasks: 0, schedules: 0, soul: 0, model: 0, tokens: 0 })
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
    setRev(prev => {
      const next: Record<string, number> = { ...prev }
      const targets = sections.length === 0 ? SECTION_KEYS : sections
      let changed = false
      for (const section of targets) {
        if (Object.prototype.hasOwnProperty.call(next, section)) {
          next[section] = (next[section] ?? 0) + 1
          changed = true
        }
      }
      return changed ? next : prev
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
  const refreshTasks = useCallback(() => bump(['tasks']), [bump])
  const refreshSchedules = useCallback(() => bump(['schedules']), [bump])
  const refreshSoul = useCallback(() => bump(['soul', 'status']), [bump])
  const refreshModel = useCallback(() => bump(['model', 'status']), [bump])
  const refreshTokens = useCallback(() => bump(['tokens']), [bump])
  const clearStream = useCallback(() => setStream(null), [])
  const handleResolved = useCallback((id: string) => setInteractions(previous => previous.filter(item => item.id !== id)), [])
  const openWorker = useCallback((sessionId: string) => bridge.openWorkerSession(sessionId), [bridge])
  const showNotice = useCallback((text: string) => setNotice({ tone: 'ok', text }), [])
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
      setTab('conversation')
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
    <section className="sectary-root" aria-label={t('app.title')}>
      <header className="sectary-header">
        <div className="sectary-brand">
          <div className="sectary-logo" aria-hidden="true"><SectaryIcon size={20} /></div>
          <div><h1 className="sectary-title">{t('app.title')}</h1><p className="sectary-subtitle">{t('app.subtitle')}</p></div>
        </div>
        <div className="sectary-header-meta">
          <span className={`sectary-pill sectary-pill-state is-${stateName}`} title={t('status.core')}><span className="sectary-dot" aria-hidden="true" />{stateLabel}</span>
          <span className={`sectary-pill is-conn-${shownPhase}`} title={t('status.connection')}>{t(`conn.${shownPhase}`)}</span>
          {status !== null && <span className="sectary-version">v{status.version}</span>}
          <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => void resetCore()} disabled={!online || resetting} title={t('status.reset')}>{resetting ? t('status.resetting') : t('status.reset')}</button>
        </div>
      </header>
      {!online && <div className="sectary-banner sectary-banner-warn" role="status">{t('notice.offline')}</div>}
      {online && statusLoading && status === null && <div className="sectary-banner" role="status">{t('state.loading')}</div>}
      {online && statusError !== '' && <div className="sectary-banner sectary-banner-error" role="alert"><span>{t('status.loadError')}: {statusError}</span><button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={refreshStatus}>{t('common.retry')}</button></div>}
      {status?.state === 'unavailable' && (
        <section className="sectary-banner sectary-banner-error sectary-unavailable" role="alert">
          <div><strong>{t('status.unavailableTitle')}</strong><p>{t('status.unavailableHint')}{status.error !== undefined ? ` ${status.error}.` : ''}</p></div>
          <button type="button" className="sectary-btn sectary-btn-danger" onClick={() => void resetCore()} disabled={!online || resetting}>{resetting ? t('status.resetting') : t('status.resetConfirmAction')}</button>
        </section>
      )}
      {status !== null && (
        <details className="sectary-details">
          <summary>{t('status.title')}</summary>
          <dl className="sectary-dl">
            <dt>{t('status.version')}</dt><dd>{status.version}</dd>
            <dt>{t('status.preset')}</dt><dd>{status.preset}</dd>
            <dt>{t('status.core')}</dt><dd>{stateLabel}{status.sessionId !== undefined ? ` · ${status.sessionId}` : ''}</dd>
            {status.cwd !== undefined && <><dt>{t('status.cwd')}</dt><dd><code className="sectary-code">{status.cwd}</code></dd></>}
            <dt>{t('status.apiBase')}</dt><dd><code className="sectary-code">{status.apiBasePath}</code></dd>
            <dt>{t('status.soul')}</dt><dd>{status.soul.exists ? t('soul.exists') : t('soul.missing')} · {t('soul.bytes', { bytes: status.soul.bytes, max: SECTARY_SOUL_MAX_BYTES })}</dd>
          </dl>
        </details>
      )}
      <nav className="sectary-tabs" role="tablist" aria-label={t('app.title')}>
        {TABS.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`sectary-tab${tab === item.id ? ' is-active' : ''}`} onClick={() => setTab(item.id)}>
            {t(item.key)}
            {item.id === 'interactions' && interactions.length > 0 && <span className="sectary-tab-count">{interactions.length}</span>}
          </button>
        ))}
      </nav>
      <main className="sectary-content" role="tabpanel">
        {tab === 'conversation' && (
          <ConversationPanel call={call} t={t} online={online} available={ready} revision={rev.conversation ?? 0} stream={stream}
            onStreamClear={clearStream} onRefresh={refreshConversation} interactions={interactions} onInteractionResolved={handleResolved} onInteractionRefresh={refreshInteractions} />
        )}
        {tab === 'interactions' && (
          <div className="sectary-panel"><InteractionsPanel interactions={interactions} call={call} t={t} onResolved={handleResolved} onRefresh={refreshInteractions} /></div>
        )}
        {tab === 'tasks' && (
          <TasksPanel call={call} t={t} online={online} revision={rev.tasks ?? 0} onNotice={showNotice} onRefresh={refreshTasks} onOpenWorker={openWorker} />
        )}
        {tab === 'schedules' && (
          <SchedulesPanel call={call} t={t} online={online} available={ready} revision={rev.schedules ?? 0} onNotice={showNotice} onRefresh={refreshSchedules} />
        )}
        {tab === 'soul' && (
          <SoulPanel call={call} t={t} online={online} revision={rev.soul ?? 0} onNotice={showNotice} onRefresh={refreshSoul} />
        )}
        {tab === 'model' && (
          <ModelPanel call={call} t={t} online={online} available={ready} revision={rev.model ?? 0} onNotice={showNotice} onRefresh={refreshModel} />
        )}
        {tab === 'api' && (
          <ApiPanel call={call} t={t} online={online} revision={rev.tokens ?? 0} onNotice={showNotice} onRefresh={refreshTokens} />
        )}
      </main>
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
}
