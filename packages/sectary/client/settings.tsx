import { useCallback, useEffect, useState } from 'react'
import type { CoreStatus } from '../src/shared.ts'
import { errorText, isAbort, RpcCallError } from './common.tsx'
import type { Call } from './common.tsx'
import { ApiPanel } from './control.tsx'
import { SectaryIcon } from './icon.tsx'
import { ModelPanel } from './model.tsx'
import type { ConnectionPhase, SectaryBridge, Translate } from './types.ts'

interface Notice { readonly tone: 'ok' | 'error'; readonly text: string }

export interface SectarySettingsProps {
  readonly id: string
  readonly close: () => void
  readonly bridge: SectaryBridge
  readonly t: Translate
}

export function SectarySettings({ bridge, t }: SectarySettingsProps) {
  const [phase, setPhase] = useState<ConnectionPhase | undefined>(() => bridge.getConnectionState())
  const [revision, setRevision] = useState({ status: 0, model: 0, tokens: 0 })
  const [status, setStatus] = useState<CoreStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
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
  const bump = useCallback((section: keyof typeof revision) => {
    setRevision(previous => ({ ...previous, [section]: previous[section] + 1 }))
  }, [])
  useEffect(() => {
    if (!online) return
    const abort = new AbortController()
    setStatusError('')
    call<CoreStatus>('status.get', {}, abort.signal).then(value => {
      if (!abort.signal.aborted) setStatus(value)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setStatusError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, revision.status, call, t])
  const onNotice = useCallback((text: string) => setNotice({ tone: 'ok', text }), [])
  const refreshModel = useCallback(() => { bump('model'); bump('status') }, [bump])
  const refreshTokens = useCallback(() => bump('tokens'), [bump])
  const ready = status?.state === 'ready'
  const stateLabel = t(`status.state.${status?.state ?? 'starting'}`)
  return (
    <div className="sectary-root sectary-settings" aria-label={t('settings.title')}>
      <header className="sectary-settings-header">
        <div className="sectary-shared-identity">
          <span className="sectary-shared-mark" aria-hidden="true"><SectaryIcon size={19} /></span>
          <div>
            <div className="sectary-settings-name">{t('app.title')}</div>
            <div className="sectary-settings-subtitle">{t('settings.subtitle')}</div>
          </div>
        </div>
        <span className={`sectary-status${online && ready ? ' is-ready' : ''}`} title={t('status.connection')}>
          <span className="sectary-status-dot" aria-hidden="true" />
          {!online ? t(`conn.${shownPhase}`) : status === null ? t('state.loading') : stateLabel}
        </span>
      </header>
      {!online && <div className="sectary-banner sectary-banner-warn" role="status">{t('notice.offline')}</div>}
      {online && statusError !== '' && <div className="sectary-banner sectary-banner-error" role="alert"><span>{t('status.loadError')}: {statusError}</span><button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => bump('status')}>{t('common.retry')}</button></div>}
      {status?.state === 'unavailable' && <div className="sectary-banner sectary-banner-error" role="alert">{t('settings.unavailable')}</div>}
      <div className="sectary-settings-body">
        {status === null && online ? <p className="sectary-hint">{t('state.loading')}</p> : (
          <>
            <ModelPanel call={call} t={t} online={online} available={ready} revision={revision.model} onNotice={onNotice} onRefresh={refreshModel} />
            <ApiPanel call={call} t={t} online={online} revision={revision.tokens} onNotice={onNotice} onRefresh={refreshTokens} />
          </>
        )}
      </div>
      {notice !== null && (
        <div className={`sectary-toast sectary-toast-${notice.tone}`} role="status">
          <span>{notice.text}</span>
          <button type="button" className="sectary-toast-close" aria-label={t('common.dismiss')} onClick={() => setNotice(null)}>×</button>
        </div>
      )}
    </div>
  )
}
