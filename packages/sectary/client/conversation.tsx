import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { ConversationHistory, ConversationMessage, InteractionAnswer, PendingInteraction, PendingQuestion } from '../src/shared.ts'
import { errorText, formatTime, isAbort, requestId } from './common.tsx'
import type { Call } from './common.tsx'
import type { StreamingReply, Translate } from './types.ts'

interface InteractionCardProps {
  item: PendingInteraction
  call: Call
  t: Translate
  onResolved: (id: string) => void
  onRefresh: () => void
}

interface Draft { selected: string[]; custom: string }

function initialDrafts(item: PendingInteraction): Record<string, Draft> {
  const drafts: Record<string, Draft> = {}
  for (const question of item.questions ?? []) drafts[question.id] = { selected: [], custom: '' }
  return drafts
}

function InteractionCard({ item, call, t, onResolved, onRefresh }: InteractionCardProps) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => initialDrafts(item))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const answer = async (response: InteractionAnswer) => {
    setBusy(true)
    setError('')
    try {
      const result = await call<{ ok: boolean }>('conversation.answerInteraction', { interactionId: item.id, response })
      if (!result.ok) {
        setError(t('interactions.stale'))
        onRefresh()
        return
      }
      onResolved(item.id)
      onRefresh()
    } catch (err) {
      const text = errorText(err, t)
      if (text) setError(text)
    } finally { setBusy(false) }
  }
  const toggle = (question: PendingQuestion, label: string) => {
    setDrafts(prev => {
      const current = prev[question.id] ?? { selected: [], custom: '' }
      const selected = question.multiSelect === true
        ? (current.selected.includes(label) ? current.selected.filter(value => value !== label) : [...current.selected, label])
        : [label]
      return { ...prev, [question.id]: { ...current, selected } }
    })
  }
  const setCustom = (id: string, custom: string) => {
    setDrafts(prev => ({ ...prev, [id]: { selected: prev[id]?.selected ?? [], custom } }))
  }
  const submitQuestions = async () => {
    const questions = item.questions ?? []
    const answers: { id: string; selected: string[]; custom?: string }[] = []
    for (const question of questions) {
      const draft = drafts[question.id] ?? { selected: [], custom: '' }
      const custom = draft.custom.trim()
      if (draft.selected.length === 0 && custom === '') {
        setError(t('interactions.required'))
        return
      }
      answers.push({ id: question.id, selected: [...draft.selected], ...(custom === '' ? {} : { custom }) })
    }
    await answer({ answers })
  }
  const isApproval = item.kind === 'approval'
  return (
    <article className={`sectary-card sectary-interaction sectary-interaction-${item.kind}`} data-interaction={item.id}>
      <header className="sectary-interaction-head">
        <span className="sectary-tag">{isApproval ? t('interactions.approval') : t('interactions.question')}</span>
        {item.toolName !== undefined && <span className="sectary-muted">{t('interactions.tool')}: {item.toolName}</span>}
      </header>
      {item.title !== undefined && <h3 className="sectary-interaction-title">{item.title}</h3>}
      {item.reason !== undefined && <p className="sectary-interaction-text"><span className="sectary-muted">{t('interactions.reason')}: </span>{item.reason}</p>}
      {item.detail !== undefined && <p className="sectary-interaction-text"><span className="sectary-muted">{t('interactions.detail')}: </span>{item.detail}</p>}
      {!isApproval && (item.questions ?? []).map(question => {
        const draft = drafts[question.id] ?? { selected: [], custom: '' }
        const options = question.options ?? []
        return (
          <div key={question.id} className="sectary-question">
            {question.header !== undefined && <div className="sectary-question-header">{question.header}</div>}
            <div className="sectary-question-text">{question.question}</div>
            {options.length > 0 && (
              <div className="sectary-options" role="group">
                <div className="sectary-muted sectary-small">{question.multiSelect === true ? t('interactions.selectManyHint') : t('interactions.selectHint')}</div>
                {options.map(option => {
                  const active = draft.selected.includes(option.label)
                  return (
                    <button key={option.label} type="button" className={`sectary-option${active ? ' is-active' : ''}`}
                      aria-pressed={active} onClick={() => toggle(question, option.label)} disabled={busy}>
                      <span className="sectary-option-mark" aria-hidden="true">{active ? '✓' : ''}</span>
                      <span><span className="sectary-option-label">{option.label}</span>{option.description !== undefined && <span className="sectary-option-desc">{option.description}</span>}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {question.allowCustom !== false && (
              <input type="text" className="sectary-input" value={draft.custom} disabled={busy}
                placeholder={t('interactions.customPlaceholder')} aria-label={t('interactions.customPlaceholder')}
                onChange={event => setCustom(question.id, event.target.value)} />
            )}
          </div>
        )
      })}
      {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
      <div className="sectary-actions">
        {isApproval ? (
          <>
            <button type="button" className="sectary-btn sectary-btn-primary" disabled={busy} onClick={() => void answer({ decision: 'allow' })}>{t('interactions.allow')}</button>
            <button type="button" className="sectary-btn sectary-btn-danger" disabled={busy} onClick={() => void answer({ decision: 'reject' })}>{t('interactions.reject')}</button>
          </>
        ) : (
          <button type="button" className="sectary-btn sectary-btn-primary" disabled={busy} onClick={() => void submitQuestions()}>{busy ? t('interactions.submitting') : t('interactions.submit')}</button>
        )}
      </div>
    </article>
  )
}

export interface InteractionsPanelProps {
  interactions: PendingInteraction[]
  call: Call
  t: Translate
  onResolved: (id: string) => void
  onRefresh: () => void
  embedded?: boolean
}

export function InteractionsPanel({ interactions, call, t, onResolved, onRefresh, embedded = false }: InteractionsPanelProps) {
  if (interactions.length === 0) {
    if (embedded) return null
    return <div className="sectary-empty"><h2 className="sectary-empty-title">{t('interactions.title')}</h2><p className="sectary-muted">{t('interactions.none')}</p></div>
  }
  return (
    <section className={embedded ? 'sectary-interactions-inline' : 'sectary-interactions'} aria-label={t('interactions.title')}>
      <div className="sectary-section-head"><h2 className="sectary-section-title">{t('interactions.title')}</h2><span className="sectary-count">{interactions.length}</span></div>
      {interactions.map(item => <InteractionCard key={item.id} item={item} call={call} t={t} onResolved={onResolved} onRefresh={onRefresh} />)}
    </section>
  )
}

function mergeMessages(older: ConversationMessage[], newer: ConversationMessage[]): ConversationMessage[] {
  const seen = new Set<string>()
  const result: ConversationMessage[] = []
  for (const message of [...older, ...newer]) {
    const key = message.seq !== undefined ? `seq:${message.seq}:${message.id}` : `id:${message.id}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(message)
  }
  return result
}

export interface ConversationPanelProps {
  call: Call
  t: Translate
  online: boolean
  available: boolean
  revision: number
  stream: StreamingReply | null
  onStreamClear: () => void
  onRefresh: () => void
  interactions: PendingInteraction[]
  onInteractionResolved: (id: string) => void
  onInteractionRefresh: () => void
}

export function ConversationPanel(props: ConversationPanelProps) {
  const { call, t, online, available, revision, stream, onStreamClear, onRefresh, interactions, onInteractionResolved, onInteractionRefresh } = props
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const [running, setRunning] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [nextBefore, setNextBefore] = useState<number | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [olderBusy, setOlderBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<'followup' | 'steer'>('followup')
  const [sending, setSending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!online || !available) {
      setLoading(false)
      if (!available) { setMessages([]); setRunning(false); setNextBefore(undefined); setTruncated(false) }
      return
    }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    call<ConversationHistory>('conversation.history', { limit: 100 }, abort.signal).then(result => {
      if (abort.signal.aborted) return
      setMessages(result.messages)
      setRunning(result.running)
      setTruncated(result.truncated)
      setNextBefore(result.nextBefore)
      setLoading(false)
      if (!result.running) onStreamClear()
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false)
      setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, available, revision, call, t, onStreamClear])
  useEffect(() => {
    const node = scroller.current
    if (node !== null) node.scrollTop = node.scrollHeight
  }, [messages, stream?.text])
  const loadOlder = async () => {
    if (nextBefore === undefined || !online || olderBusy) return
    setOlderBusy(true)
    setError('')
    try {
      const older = await call<ConversationHistory>('conversation.history', { limit: 100, before: nextBefore })
      setMessages(prev => mergeMessages(older.messages, prev))
      setTruncated(older.truncated)
      setNextBefore(older.nextBefore)
    } catch (err) {
      const text = errorText(err, t)
      if (text) setError(text)
    } finally { setOlderBusy(false) }
  }
  const send = async () => {
    const text = draft.trim()
    if (text === '' || sending) return
    if (!online) { setError(t('conv.offlineHint')); return }
    if (!available) { setError(t('conv.coreUnavailableHint')); return }
    setSending(true)
    setError('')
    try {
      await call('conversation.send', { text, requestId: requestId(), mode })
      setDraft('')
      setRunning(true)
      onStreamClear()
      onRefresh()
    } catch (err) {
      const textError = errorText(err, t)
      if (textError) setError(textError)
    } finally { setSending(false) }
  }
  const cancel = async () => {
    if (cancelling) return
    setCancelling(true)
    setError('')
    try {
      await call<{ cancelled: boolean }>('conversation.cancel', {})
      onRefresh()
    } catch (err) {
      const text = errorText(err, t)
      if (text) setError(text)
    } finally { setCancelling(false) }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send()
    }
  }
  const onSubmit = (event: FormEvent) => { event.preventDefault(); void send() }
  const ready = online && available
  return (
    <div className="sectary-conversation">
      <InteractionsPanel embedded interactions={interactions} call={call} t={t} onResolved={onInteractionResolved} onRefresh={onInteractionRefresh} />
      <div className="sectary-messages" ref={scroller} role="log" aria-live="polite" aria-label={t('nav.conversation')}>
        {truncated && nextBefore !== undefined && (
          <button type="button" className="sectary-btn sectary-btn-ghost sectary-load-older" disabled={olderBusy} onClick={() => void loadOlder()}>{olderBusy ? t('conv.loadingOlder') : t('conv.loadOlder')}</button>
        )}
        {!online && <p className="sectary-hint">{t('conv.offlineHint')}</p>}
        {online && !available && <p className="sectary-hint">{t('conv.coreUnavailableHint')}</p>}
        {loading && messages.length === 0 && <p className="sectary-hint">{t('state.loading')}</p>}
        {!loading && ready && messages.length === 0 && !stream && (
          <div className="sectary-empty sectary-conversation-empty"><h2 className="sectary-empty-title">{t('conv.emptyTitle')}</h2><p className="sectary-muted">{t('conv.emptyHint')}</p></div>
        )}
        {messages.map(message => {
          const roleLabel = message.role === 'user' ? t('conv.you') : message.role === 'assistant' ? t('conv.assistant') : t('conv.tool')
          return (
            <article key={`${message.id}:${message.seq ?? 'x'}`} className={`sectary-msg sectary-msg-${message.role}${message.state === 'error' ? ' is-error' : ''}`}>
              <header className="sectary-msg-head">
                <span className="sectary-msg-role">{roleLabel}</span>
                {message.role === 'tool' && message.toolName !== undefined && <span className="sectary-msg-toolname">{message.toolName}</span>}
                {message.role === 'tool' && message.toolStatus !== undefined && <span className={`sectary-tool-status is-${message.toolStatus}`}>{t(`conv.toolStatus.${message.toolStatus}`)}</span>}
                <time className="sectary-msg-time">{formatTime(message.time)}</time>
              </header>
              <div className="sectary-msg-body">{message.text}</div>
            </article>
          )
        })}
        {stream !== null && stream.text !== '' && (
          <article className="sectary-msg sectary-msg-assistant sectary-msg-streaming">
            <header className="sectary-msg-head"><span className="sectary-msg-role">{t('conv.assistant')}</span><span className="sectary-tag">{t('conv.streaming')}</span></header>
            <div className="sectary-msg-body">{stream.text}</div>
          </article>
        )}
      </div>
      <div className="sectary-composer-wrap">
        {running && <div className="sectary-running"><span className="sectary-dot" aria-hidden="true" />{t('conv.running')}</div>}
        {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
        <form className="sectary-composer" onSubmit={onSubmit}>
          <textarea className="sectary-textarea sectary-composer-input" rows={3} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown}
            placeholder={ready ? t('conv.placeholder') : t('state.placeholder')} disabled={!ready || sending} aria-label={t('conv.placeholder')} />
          <div className="sectary-composer-bar">
            <label className="sectary-field-inline"><span className="sectary-muted sectary-small">{t('conv.modeLabel')}</span>
              <select className="sectary-select sectary-select-small" value={mode} onChange={event => setMode(event.target.value === 'steer' ? 'steer' : 'followup')} disabled={!ready || sending}>
                <option value="followup">{t('conv.mode.followup')}</option>
                <option value="steer">{t('conv.mode.steer')}</option>
              </select>
            </label>
            <div className="sectary-actions sectary-actions-end">
              {running && <button type="button" className="sectary-btn sectary-btn-danger" disabled={!ready || cancelling} onClick={() => void cancel()}>{cancelling ? t('conv.stopping') : t('conv.stop')}</button>}
              <button type="submit" className="sectary-btn sectary-btn-primary" disabled={!ready || sending || draft.trim() === ''}>{sending ? t('conv.sending') : t('conv.send')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
