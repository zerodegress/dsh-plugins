import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { TokenCreateResult, TokenView } from '../src/shared.ts'
import { SECTARY_API_BASE } from '../src/shared.ts'
import { errorText, formatTime, isAbort } from './common.tsx'
import type { Call } from './common.tsx'
import type { Translate } from './types.ts'

export interface PanelBaseProps {
  call: Call
  t: Translate
  online: boolean
  revision: number
  onNotice: (text: string) => void
  onRefresh: () => void
}

export function ApiPanel({ call, t, online, revision, onNotice, onRefresh }: PanelBaseProps) {
  const [tokens, setTokens] = useState<TokenView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const [scopes, setScopes] = useState({ read: true, write: false })
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<TokenCreateResult | null>(null)
  const [copied, setCopied] = useState(false)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  useEffect(() => {
    if (!online) { setLoading(false); return }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    call<TokenView[]>('tokens.list', {}, abort.signal).then(list => {
      if (abort.signal.aborted) return
      setTokens(list); setLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false); setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, revision, call, t])
  const create = async (event: FormEvent) => {
    event.preventDefault()
    const cleanLabel = label.trim()
    if (cleanLabel === '') { setError(t('tokens.labelRequired')); return }
    const selected: ('read' | 'write')[] = []
    if (scopes.read) selected.push('read')
    if (scopes.write) selected.push('write')
    if (selected.length === 0) { setError(t('tokens.scopesRequired')); return }
    setCreating(true)
    setError('')
    try {
      const result = await call<TokenCreateResult>('tokens.create', { label: cleanLabel, scopes: selected })
      setCreated(result)
      setCopied(false)
      setLabel('')
      onNotice(t('tokens.tokenReady'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setCreating(false) }
  }
  const copy = async () => {
    if (created === null) return
    try {
      if (typeof navigator === 'undefined' || navigator.clipboard === undefined) throw new Error(t('error.transport'))
      await navigator.clipboard.writeText(created.token)
      setCopied(true)
      onNotice(t('common.copied'))
    } catch (err) {
      setError(errorText(err, t))
    }
  }
  const revoke = async (token: TokenView) => {
    if (revokingId !== null) return
    if (!window.confirm(t('tokens.revokeConfirm'))) return
    setRevokingId(token.id)
    setError('')
    try {
      await call('tokens.revoke', { id: token.id })
      if (created?.view.id === token.id) setCreated(null)
      onNotice(t('tokens.revokeConfirmAction'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setRevokingId(null) }
  }
  return (
    <div className="sectary-panel sectary-api-panel">
      <section className="sectary-card sectary-api-base">
        <div className="sectary-section-head"><h2 className="sectary-section-title">{t('tokens.title')}</h2></div>
        <p className="sectary-hint">{t('tokens.intro')}</p>
        <div className="sectary-kv"><span className="sectary-muted">{t('tokens.basePath')}</span><code className="sectary-code">{SECTARY_API_BASE}</code></div>
      </section>
      {created !== null && (
        <section className="sectary-card sectary-token-ready" role="status">
          <div className="sectary-section-head"><h2 className="sectary-section-title">{t('tokens.tokenReady')}</h2>
            <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => { setCreated(null); setCopied(false) }}>{t('common.dismiss')}</button></div>
          <p className="sectary-warning">{t('tokens.tokenOnce')}</p>
          <div className="sectary-token-row"><code className="sectary-token-value">{created.token}</code>
            <button type="button" className="sectary-btn sectary-btn-primary sectary-btn-small" onClick={() => void copy()}>{copied ? t('common.copied') : t('tokens.copy')}</button></div>
        </section>
      )}
      <section className="sectary-card">
        <h2 className="sectary-section-title">{t('tokens.createTitle')}</h2>
        <form className="sectary-form" onSubmit={event => void create(event)}>
          <label className="sectary-field"><span className="sectary-label">{t('tokens.labelLabel')}</span>
            <input className="sectary-input" type="text" value={label} onChange={event => setLabel(event.target.value)} placeholder={t('tokens.labelPlaceholder')} disabled={!online || creating} /></label>
          <fieldset className="sectary-fieldset"><legend className="sectary-label">{t('tokens.scopesLabel')}</legend>
            <div className="sectary-row sectary-row-wrap">
              <label className="sectary-check"><input type="checkbox" checked={scopes.read} onChange={event => setScopes(prev => ({ ...prev, read: event.target.checked }))} disabled={!online || creating} /><span>{t('tokens.scope.read')}</span></label>
              <label className="sectary-check"><input type="checkbox" checked={scopes.write} onChange={event => setScopes(prev => ({ ...prev, write: event.target.checked }))} disabled={!online || creating} /><span>{t('tokens.scope.write')}</span></label>
            </div>
          </fieldset>
          <div className="sectary-actions"><button type="submit" className="sectary-btn sectary-btn-primary" disabled={!online || creating}>{creating ? t('tokens.creating') : t('tokens.create')}</button></div>
        </form>
      </section>
      {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
      <div className="sectary-section-head"><h2 className="sectary-section-title">{t('tokens.listTitle')}</h2>
        <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={onRefresh} disabled={!online}>{t('common.refresh')}</button></div>
      {loading && <p className="sectary-hint">{t('tokens.loading')}</p>}
      {!loading && tokens.length === 0 && <p className="sectary-empty">{t('tokens.empty')}</p>}
      {tokens.map(token => (
        <article key={token.id} className="sectary-card sectary-token">
          <header className="sectary-row sectary-row-between">
            <div className="sectary-row sectary-row-wrap"><h3 className="sectary-card-title">{token.label}</h3>
              {token.scopes.map(scope => <span key={scope} className="sectary-badge">{t(`tokens.scope.${scope}`)}</span>)}</div>
            <button type="button" className="sectary-btn sectary-btn-danger sectary-btn-small" onClick={() => void revoke(token)} disabled={!online || revokingId !== null}>{t('tokens.revoke')}</button>
          </header>
          <div className="sectary-token-meta"><span className="sectary-muted sectary-small">{t('tokens.prefix')}:</span> <code className="sectary-code">{token.prefix}…</code>
            <span className="sectary-muted sectary-small">{t('tokens.createdAt')}: {formatTime(token.createdAt)}</span>
            <span className="sectary-muted sectary-small">{t('tokens.lastUsedAt')}: {token.lastUsedAt === undefined ? t('tokens.never') : formatTime(token.lastUsedAt)}</span></div>
        </article>
      ))}
    </div>
  )
}
