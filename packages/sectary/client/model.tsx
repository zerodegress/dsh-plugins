import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { ModelCatalog, ModelSelectionView } from '../src/shared.ts'
import { errorText, isAbort } from './common.tsx'
import type { Call } from './common.tsx'
import type { Translate } from './types.ts'

export interface ModelPanelProps {
  call: Call
  t: Translate
  online: boolean
  available: boolean
  revision: number
  onNotice: (text: string) => void
  onRefresh: () => void
}

function selectionLabel(t: Translate, selection: ModelSelectionView | undefined): string {
  if (selection === undefined) return t('model.currentNone')
  const effort = selection.reasoningEffort === undefined ? t('model.followDefaultEffort') : selection.reasoningEffort
  return `${selection.provider}/${selection.model} · ${t('model.reasoning')}: ${effort}`
}

function draftFromCatalog(value: ModelCatalog): { providerId: string; modelId: string; effort: string } {
  const current = value.current
  const provider = value.providers.find(item => item.id === current?.provider && item.models.length > 0)
    ?? value.providers.find(item => item.models.length > 0)
  const model = provider?.models.find(item => item.id === current?.model) ?? provider?.models[0]
  const matchesCurrent = provider?.id === current?.provider && model?.id === current?.model
  return {
    providerId: provider?.id ?? current?.provider ?? '',
    modelId: model?.id ?? current?.model ?? '',
    effort: matchesCurrent ? current?.reasoningEffort ?? '' : '',
  }
}

export function ModelPanel({ call, t, online, available, revision, onNotice, onRefresh }: ModelPanelProps) {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [providerId, setProviderId] = useState('')
  const [modelId, setModelId] = useState('')
  const [effort, setEffort] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!online) { setLoading(false); return }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    call<ModelCatalog>('model.catalog', {}, abort.signal).then(value => {
      if (abort.signal.aborted) return
      const draft = draftFromCatalog(value)
      setCatalog(value)
      setProviderId(draft.providerId)
      setModelId(draft.modelId)
      setEffort(draft.effort)
      setLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false)
      setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, revision, call, t])
  const providers = catalog?.providers ?? []
  const selectedProvider = providers.find(item => item.id === providerId)
  const selectedModel = selectedProvider?.models.find(item => item.id === modelId)
  const reasoning = selectedModel?.reasoning
  const efforts = reasoning?.efforts ?? []
  const editable = online && available && catalog !== null && !loading && !saving
  const hasSelection = providerId !== '' && modelId !== '' && selectedModel !== undefined
  const current = catalog?.current
  const dirty = current === undefined
    ? hasSelection
    : current.provider !== providerId || current.model !== modelId || (current.reasoningEffort ?? '') !== effort
  const defaultEffortLabel = reasoning?.defaultEffort === undefined
    ? undefined
    : efforts.find(item => item.id === reasoning.defaultEffort)?.name ?? reasoning.defaultEffort
  const changeProvider = (nextId: string) => {
    setProviderId(nextId)
    const nextProvider = providers.find(item => item.id === nextId)
    setModelId(nextProvider?.models[0]?.id ?? '')
    setEffort('')
  }
  const changeModel = (nextId: string) => {
    setModelId(nextId)
    setEffort('')
  }
  const reload = () => {
    if (!online || loading || saving) return
    setError('')
    onRefresh()
  }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!editable) return
    if (!hasSelection) { setError(t('model.selectRequired')); return }
    setSaving(true)
    setError('')
    try {
      const value = await call<ModelCatalog>('model.select', { provider: providerId, model: modelId, reasoningEffort: effort === '' ? null : effort })
      const draft = draftFromCatalog(value)
      setCatalog(value)
      setProviderId(draft.providerId)
      setModelId(draft.modelId)
      setEffort(draft.effort)
      onNotice(t('model.saved'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setSaving(false) }
  }
  return (
    <div className="sectary-panel">
      <section className="sectary-card sectary-model">
        <div className="sectary-section-head"><h2 className="sectary-section-title">{t('model.title')}</h2></div>
        <p className="sectary-hint">{t('model.intro')}</p>
        {!available && <p className="sectary-warning">{t('model.unavailableHint')}</p>}
        {loading && <p className="sectary-hint">{t('model.loading')}</p>}
        {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
        {catalog !== null && (<>
          <div className="sectary-kv"><span className="sectary-muted">{t('model.current')}</span><span className="sectary-mono">{selectionLabel(t, catalog.current)}</span></div>
          {catalog.default !== undefined && <div className="sectary-kv"><span className="sectary-muted">{t('model.defaultLabel')}</span><span className="sectary-mono">{selectionLabel(t, catalog.default)}</span></div>}
          <p className="sectary-hint">{t('model.globalHint')}</p>
          {providers.length === 0 && <p className="sectary-hint">{t('model.noProviders')}</p>}
          {providers.length > 0 && (
            <form className="sectary-form" onSubmit={event => void save(event)}>
              <div className="sectary-grid-2">
                <label className="sectary-field"><span className="sectary-label">{t('model.provider')}</span>
                  <select className="sectary-select sectary-model-select" aria-label={t('model.provider')} value={providerId} onChange={event => changeProvider(event.target.value)} disabled={!editable}>
                    {providerId !== '' && !providers.some(item => item.id === providerId) && <option value={providerId}>{providerId}</option>}
                    {providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
                  </select>
                  {selectedProvider?.unavailable === true && <span className="sectary-warning">{t('model.providerUnavailable')}</span>}
                </label>
                <label className="sectary-field"><span className="sectary-label">{t('model.model')}</span>
                  <select className="sectary-select sectary-model-select" aria-label={t('model.model')} value={modelId} onChange={event => changeModel(event.target.value)} disabled={!editable || selectedProvider === undefined || selectedProvider.models.length === 0}>
                    {modelId !== '' && selectedModel === undefined && <option value={modelId}>{modelId}</option>}
                    {selectedProvider?.models.map(model => <option key={model.id} value={model.id}>{model.name === model.id ? model.name : `${model.name} (${model.id})`}</option>)}
                  </select>
                </label>
              </div>
              {selectedProvider !== undefined && selectedProvider.models.length === 0 && selectedProvider.unavailable !== true && <p className="sectary-hint">{t('model.noModels')}</p>}
              {selectedModel?.description !== undefined && <p className="sectary-hint">{selectedModel.description}</p>}
              <div className="sectary-field">
                {reasoning !== undefined && efforts.length > 0 ? (
                  <label className="sectary-field"><span className="sectary-label">{t('model.reasoning')}</span>
                    <select className="sectary-select sectary-model-select" aria-label={t('model.reasoning')} value={effort} onChange={event => setEffort(event.target.value)} disabled={!editable}>
                      <option value="">{t('model.followDefaultEffort')}</option>
                      {effort !== '' && !efforts.some(item => item.id === effort) && <option value={effort}>{effort}</option>}
                      {efforts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                ) : (
                  <>
                    <span className="sectary-label">{t('model.reasoning')}</span>
                    <p className="sectary-hint">{selectedModel?.reasoningUnavailable === true ? t('model.reasoningUnavailable') : t('model.noReasoning')}</p>
                  </>
                )}
                {reasoning !== undefined && defaultEffortLabel !== undefined && <span className="sectary-hint">{t('model.defaultEffort', { effort: defaultEffortLabel })}</span>}
              </div>
              <div className="sectary-row sectary-row-between sectary-row-wrap">
                <span className="sectary-muted sectary-small">{dirty ? t('model.unsaved') : t('model.clean')}</span>
                <div className="sectary-actions">
                  <button type="button" className="sectary-btn sectary-btn-ghost" onClick={reload} disabled={!online || loading || saving}>{t('model.reload')}</button>
                  <button type="submit" className="sectary-btn sectary-btn-primary" disabled={!editable || !hasSelection || !dirty}>{saving ? t('model.saving') : t('model.save')}</button>
                </div>
              </div>
            </form>
          )}
        </>)}
      </section>
    </div>
  )
}
