import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { ConversationHistory, ConversationMessage, InteractionAnswer, PendingInteraction, PendingQuestion, ScheduleView, TaskView } from '../src/shared.ts'
import { errorText, formatTime, isAbort, requestId } from './common.tsx'
import type { Call } from './common.tsx'
import { SectaryIcon } from './icon.tsx'
import { Markdown } from './markdown.tsx'
import { taskMetaItems } from './task-meta.ts'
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

function TaskGlyph() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m7 9 3 3-3 3M13 15h4" /></svg>
}

function TeamGlyph() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14c2.8 0 4.5 1.8 4.5 4.5" /></svg>
}

function CalendarGlyph({ size = 15 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" /></svg>
}

function ClockGlyph() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
}

function ShieldGlyph() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 4 7v6c0 5 3.4 7.7 8 8 4.6-.3 8-3 8-8V7l-8-4Z" /><path d="m8.5 12 2.3 2.3 4.7-4.6" /></svg>
}

function SendGlyph() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
}

function StopGlyph() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
}

function ExternalGlyph() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>
}

function clipText(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`
}

function taskTime(task: TaskView): number {
  const value = Date.parse(task.createdAt)
  return Number.isNaN(value) ? 0 : value
}

function scheduleTime(schedule: ScheduleView): number {
  const value = Date.parse(schedule.createdAt ?? schedule.updatedAt ?? schedule.nextAt ?? '')
  return Number.isNaN(value) ? Number.MAX_SAFE_INTEGER : value
}

interface TurnBlock {
  key: string
  start?: number
  nextStart?: number
  lastTurn?: number
  messages: ConversationMessage[]
  tasks: TaskView[]
  schedules: ScheduleView[]
}

function buildBlocks(messages: ConversationMessage[], tasks: TaskView[], schedules: ScheduleView[]): TurnBlock[] {
  const visible = messages.filter(message => message.role !== 'tool' && message.text.trim() !== '')
  const blocks: TurnBlock[] = []
  for (const message of visible) {
    const previous = blocks.at(-1)
    const startsBlock = message.role === 'user' || previous === undefined
      || (message.role === 'assistant' && message.turn !== undefined && previous.lastTurn !== undefined && message.turn !== previous.lastTurn)
    let block = previous
    if (startsBlock || block === undefined) {
      block = { key: `block-${blocks.length}-${message.id}`, messages: [], tasks: [], schedules: [] }
      blocks.push(block)
    }
    block.messages.push(message)
    if (message.turn !== undefined) block.lastTurn = message.turn
  }
  if (blocks.length === 0) blocks.push({ key: 'block-only-cards', messages: [], tasks: [], schedules: [] })
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (block === undefined) continue
    const first = block.messages[0]
    if (first !== undefined) block.start = first.time
    const next = blocks[index + 1]
    if (next !== undefined) block.nextStart = next.messages[0]?.time
  }
  const firstStart = blocks[0]?.start
  let oldest: TurnBlock | undefined
  const place = (time: number): TurnBlock => {
    const firstBlock = blocks[0]
    if (firstBlock === undefined) {
      const created = { key: 'block-cards', messages: [], tasks: [], schedules: [] }
      blocks.push(created)
      return created
    }
    if (firstStart !== undefined && time < firstStart) {
      if (oldest === undefined) {
        oldest = { key: 'block-oldest-cards', start: time, nextStart: firstStart, messages: [], tasks: [], schedules: [] }
        blocks.unshift(oldest)
      }
      return oldest
    }
    for (const block of blocks) {
      if (block.key === 'block-oldest-cards') continue
      if (block.nextStart === undefined || time < block.nextStart) return block
    }
    return blocks.at(-1) ?? firstBlock
  }
  const orderedTasks = [...tasks].sort((left, right) => taskTime(left) - taskTime(right))
  for (const task of orderedTasks) place(taskTime(task)).tasks.push(task)
  const orderedSchedules = [...schedules].sort((left, right) => scheduleTime(left) - scheduleTime(right))
  for (const schedule of orderedSchedules) place(scheduleTime(schedule)).schedules.push(schedule)
  return blocks
}

const WEEKDAY_KEYS: Readonly<Record<string, string>> = { MO: 'mon', TU: 'tue', WE: 'wed', TH: 'thu', FR: 'fri', SA: 'sat', SU: 'sun' }

function scheduleRuleLabel(schedule: ScheduleView, t: Translate): string {
  const timing = schedule.timing
  if (typeof timing !== 'object' || timing === null || Array.isArray(timing)) return ''
  const raw = (timing as Record<string, unknown>).rrule
  if (typeof raw !== 'string') return ''
  const rule = raw.split(/\r?\n/u).map(line => line.trim()).find(line => line.toUpperCase().startsWith('RRULE:'))?.slice(6) ?? raw.trim()
  const fields = new Map<string, string>()
  for (const part of rule.split(';')) {
    const [name, value] = part.split('=', 2)
    if (name !== undefined && value !== undefined) fields.set(name.toUpperCase(), value)
  }
  const frequency = fields.get('FREQ')?.toUpperCase()
  const hours = fields.get('BYHOUR')?.split(',') ?? []
  const minutes = fields.get('BYMINUTE')?.split(',') ?? []
  const days = fields.get('BYDAY')?.split(',') ?? []
  if (hours.length > 1 || minutes.length > 1 || days.some(day => !Object.hasOwn(WEEKDAY_KEYS, day))) return rule
  let base = ''
  if (frequency === 'WEEKLY' && days.length > 0) {
    const labels = days.map(day => t(`conv.weekday.${WEEKDAY_KEYS[day]}`))
    base = t('conv.schedule.weekly', { days: labels.join(t('conv.weekdaySeparator')) })
  } else if (frequency === 'DAILY') base = t('conv.schedule.daily')
  else if (frequency === 'HOURLY') base = t('conv.schedule.hourly')
  else return rule
  if (hours.length === 1 && minutes.length <= 1) {
    const hour = Number(hours[0])
    const minute = minutes.length === 1 ? Number(minutes[0]) : 0
    if (Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      return t('conv.schedule.withTime', { rule: base, time })
    }
  }
  return base
}

interface TaskCardProps {
  task: TaskView
  interactions: PendingInteraction[]
  call: Call
  t: Translate
  onResolved: (id: string) => void
  onRefresh: () => void
  onOpenWorker: (sessionId: string) => void
}

function TaskCard({ task, interactions, call, t, onResolved, onRefresh, onOpenWorker }: TaskCardProps) {
  const pending = interactions.filter(item => item.taskId === task.id)
  const latest = task.lastReply?.trim() ?? ''
  const running = task.status === 'running' || task.status === 'pending_dispatch' || task.status === 'waiting_interaction'
  const settings = taskMetaItems(task, t)
  return (
    <section className={`sectary-dispatch-card is-${task.status}`} aria-label={t('conv.workerCard')}>
      <header className="sectary-dispatch-head">
        <span className="sectary-dispatch-icon" aria-hidden="true"><TaskGlyph /></span>
        <h3 className="sectary-dispatch-title">{task.title}</h3>
        <span className={`sectary-dispatch-badge is-${task.status}`}><span className="sectary-dispatch-badge-dot" aria-hidden="true" />{t(`tasks.status.${task.status}`)}</span>
      </header>
      <div className="sectary-dispatch-body">
        {running && (
          <div className="sectary-dispatch-progress">
            <span className="sectary-dispatch-pulse" aria-hidden="true" />
            <span>{latest !== '' ? clipText(latest, 800) : t(`conv.taskProgress.${task.status}`)}</span>
          </div>
        )}
        {task.status === 'waiting_interaction' && latest !== '' && <Markdown className="sectary-dispatch-result" text={clipText(latest, 1200)} />}
        {task.status === 'completed' && (
          latest !== ''
            ? <Markdown className="sectary-dispatch-result" text={clipText(latest, 4000)} />
            : <div className="sectary-dispatch-result">{t('conv.taskNoReply')}</div>
        )}
        {task.status === 'failed' && (
          latest !== ''
            ? <Markdown className="sectary-dispatch-result is-error" text={clipText(latest, 1200)} />
            : <div className="sectary-dispatch-result is-error">{task.error ?? t('conv.taskFailed')}</div>
        )}
        {task.status === 'cancelled' && <div className="sectary-dispatch-result">{t('conv.taskCancelled')}</div>}
        {task.status === 'orphaned' && <div className="sectary-dispatch-result">{t('conv.taskOrphaned')}</div>}
        {task.status === 'waiting_interaction' && pending.length === 0 && <div className="sectary-dispatch-hint">{t('conv.taskWaitingHint')}</div>}
        {pending.map(item => <div key={item.id} className="sectary-task-interaction"><InteractionCard item={item} call={call} t={t} onResolved={onResolved} onRefresh={onRefresh} /></div>)}
      </div>
      <footer className="sectary-dispatch-footer">
        <div className="sectary-dispatch-metas">
          <span className="sectary-dispatch-meta">{task.agentPreset === undefined ? t('conv.workerLabel') : `${t('conv.workerLabel')} · ${task.agentPreset}`}</span>
          {settings.length > 0 && (
            <span className="sectary-dispatch-chips">
              {settings.map(item => (
                <span key={item.kind} className={`sectary-dispatch-chip is-${item.kind}`}
                  title={item.kind === 'model' ? t('conv.task.model') : item.kind === 'team' ? t('conv.task.agentTeam') : t('conv.task.permissionMode')}>
                  {item.kind === 'team' && <TeamGlyph />}
                  {item.text}
                </span>
              ))}
            </span>
          )}
        </div>
        <button type="button" className="sectary-dispatch-link" onClick={() => onOpenWorker(task.workerSessionId)}>{t('conv.openSession')}<ExternalGlyph /></button>
      </footer>
    </section>
  )
}

function ScheduleCard({ schedule, t }: { schedule: ScheduleView; t: Translate }) {
  const rule = scheduleRuleLabel(schedule, t)
  const next = schedule.nextAt === undefined ? '' : t('conv.schedule.next', { time: formatTime(schedule.nextAt) })
  const timing = [rule, next].filter(part => part !== '').join(' · ')
  return (
    <section className={`sectary-dispatch-card sectary-schedule-card is-${schedule.status}`} aria-label={t('conv.scheduleCard')}>
      <header className="sectary-dispatch-head">
        <span className="sectary-dispatch-icon" aria-hidden="true"><CalendarGlyph /></span>
        <h3 className="sectary-dispatch-title">{schedule.title}</h3>
        <span className={`sectary-dispatch-badge is-${schedule.status}`}><span className="sectary-dispatch-badge-dot" aria-hidden="true" />{t(`schedules.status.${schedule.status}`)}</span>
      </header>
      <div className="sectary-schedule-body">
        {timing !== '' && <div className="sectary-schedule-when"><ClockGlyph /><span>{timing}</span></div>}
        <div className="sectary-schedule-hint">{t('conv.scheduleHint')}</div>
      </div>
    </section>
  )
}

export interface ConversationPanelProps {
  call: Call
  t: Translate
  online: boolean
  available: boolean
  unavailable?: boolean
  revision: number
  stream: StreamingReply | null
  onStreamClear: () => void
  onRefresh: () => void
  interactions: PendingInteraction[]
  onInteractionResolved: (id: string) => void
  onInteractionRefresh: () => void
  onOpenWorker: (sessionId: string) => void
}

export function ConversationPanel(props: ConversationPanelProps) {
  const { call, t, online, available, unavailable = false, revision, stream, onStreamClear, onRefresh, interactions, onInteractionResolved, onInteractionRefresh, onOpenWorker } = props
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const [tasks, setTasks] = useState<TaskView[]>([])
  const [schedules, setSchedules] = useState<ScheduleView[]>([])
  const [running, setRunning] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [nextBefore, setNextBefore] = useState<number | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [olderBusy, setOlderBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement | null>(null)
  const stick = useRef(true)
  useEffect(() => {
    if (!online || !available) {
      setLoading(false)
      if (!available) { setMessages([]); setRunning(false); setNextBefore(undefined); setTruncated(false); setTasks([]); setSchedules([]) }
      return
    }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    const background = <T,>(operation: string): Promise<T[] | null> => call<T[]>(operation, {}, abort.signal).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return null
      return null
    })
    void Promise.all([
      call<ConversationHistory>('conversation.history', { limit: 100 }, abort.signal),
      background<TaskView>('tasks.list'),
      background<ScheduleView>('schedules.list'),
    ]).then(([history, taskList, scheduleList]) => {
      if (abort.signal.aborted) return
      setMessages(history.messages)
      setRunning(history.running)
      setTruncated(history.truncated)
      setNextBefore(history.nextBefore)
      if (taskList !== null) setTasks(taskList)
      if (scheduleList !== null) setSchedules(scheduleList)
      setLoading(false)
      if (!history.running) onStreamClear()
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false)
      setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, available, revision, call, t, onStreamClear])
  useEffect(() => {
    const node = scroller.current
    if (node !== null && stick.current) node.scrollTop = node.scrollHeight
  }, [messages, tasks, schedules, stream?.text, interactions])
  const trackScroll = () => {
    const node = scroller.current
    if (node !== null) stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96
  }
  const loadOlder = async () => {
    if (nextBefore === undefined || !online || olderBusy) return
    setOlderBusy(true)
    setError('')
    try {
      const older = await call<ConversationHistory>('conversation.history', { limit: 100, before: nextBefore })
      const seen = new Set<string>()
      setMessages(previous => {
        const result: ConversationMessage[] = []
        for (const message of [...older.messages, ...previous]) {
          const key = message.seq !== undefined ? `seq:${message.seq}:${message.id}` : `id:${message.id}`
          if (seen.has(key)) continue
          seen.add(key)
          result.push(message)
        }
        return result
      })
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
      await call('conversation.send', { text, requestId: requestId() })
      setDraft('')
      setRunning(true)
      stick.current = true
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
  const visibleCount = messages.filter(message => message.role !== 'tool' && message.text.trim() !== '').length
  const empty = visibleCount === 0 && tasks.length === 0 && schedules.length === 0 && stream === null
  const blocks = buildBlocks(messages, tasks, schedules)
  const coreInteractions = interactions.filter(item => item.taskId === undefined)
  return (
    <div className="sectary-conversation">
      <div className="sectary-thread" ref={scroller} onScroll={trackScroll} role="log" aria-live="polite" aria-label={t('nav.conversation')}>
        <div className="sectary-thread-inner">
          {truncated && nextBefore !== undefined && (
            <button type="button" className="sectary-btn sectary-btn-ghost sectary-load-older" disabled={olderBusy} onClick={() => void loadOlder()}>{olderBusy ? t('conv.loadingOlder') : t('conv.loadOlder')}</button>
          )}
          {!online && <p className="sectary-hint">{t('conv.offlineHint')}</p>}
          {online && unavailable && <p className="sectary-hint">{t('conv.coreUnavailableHint')}</p>}
          {loading && messages.length === 0 && tasks.length === 0 && schedules.length === 0 && <p className="sectary-hint">{t('state.loading')}</p>}
          {!loading && ready && empty && (
            <div className="sectary-chat-empty">
              <span className="sectary-chat-empty-mark" aria-hidden="true"><SectaryIcon size={24} /></span>
              <h2 className="sectary-chat-empty-title">{t('conv.emptyTitle')}</h2>
              <p className="sectary-chat-empty-hint">{t('conv.emptyHint')}</p>
            </div>
          )}
          {blocks.map(block => (
            <div key={block.key} className="sectary-turn">
              {block.messages.map(message => message.role === 'user' ? (
                <div key={`${message.id}:${message.seq ?? 'x'}`} className="sectary-chat-user-row" aria-label={t('conv.you')}>
                  <div className="sectary-chat-bubble">{message.text}</div>
                </div>
              ) : (
                <div key={`${message.id}:${message.seq ?? 'x'}`} className={`sectary-chat-assistant${message.state === 'error' ? ' is-error' : ''}`} aria-label={t('conv.assistant')}>
                  <span className="sectary-chat-avatar" aria-hidden="true"><SectaryIcon size={16} /></span>
                  <div className="sectary-chat-body"><Markdown className="sectary-chat-text" text={message.text} /></div>
                </div>
              ))}
              {block.tasks.map(task => (
                <div key={task.id} className="sectary-chat-assistant sectary-chat-cardrow">
                  <span className="sectary-chat-avatar is-spacer" aria-hidden="true" />
                  <div className="sectary-chat-body sectary-chat-cardwrap">
                    <TaskCard task={task} interactions={interactions} call={call} t={t} onResolved={onInteractionResolved} onRefresh={onInteractionRefresh} onOpenWorker={onOpenWorker} />
                  </div>
                </div>
              ))}
              {block.schedules.map(schedule => (
                <div key={schedule.id} className="sectary-chat-assistant sectary-chat-cardrow">
                  <span className="sectary-chat-avatar is-spacer" aria-hidden="true" />
                  <div className="sectary-chat-body sectary-chat-cardwrap"><ScheduleCard schedule={schedule} t={t} /></div>
                </div>
              ))}
            </div>
          ))}
          {stream !== null && stream.text !== '' && (
            <div className="sectary-chat-assistant sectary-chat-streaming" aria-label={t('conv.assistant')}>
              <span className="sectary-chat-avatar" aria-hidden="true"><SectaryIcon size={16} /></span>
              <div className="sectary-chat-body"><Markdown className="sectary-chat-text is-streaming" text={stream.text} streaming /></div>
            </div>
          )}
          {coreInteractions.map(item => <div key={item.id} className="sectary-chat-interaction"><InteractionCard item={item} call={call} t={t} onResolved={onInteractionResolved} onRefresh={onInteractionRefresh} /></div>)}
        </div>
      </div>
      <div className="sectary-chat-composer-wrap">
        {error !== '' && <p className="sectary-error sectary-composer-error" role="alert">{error}</p>}
        <form className="sectary-chat-composer" onSubmit={onSubmit}>
          <textarea className="sectary-chat-input" rows={1} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown}
            placeholder={ready ? t('conv.placeholder') : t('state.placeholder')} disabled={!ready || sending} aria-label={t('conv.placeholder')} />
          <div className="sectary-chat-composer-row">
            <span className="sectary-chat-chip"><ShieldGlyph />{t('conv.dispatchOnly')}</span>
            <div className="sectary-chat-composer-actions">
              {running && (
                <button type="button" className="sectary-chat-stop" disabled={!ready || cancelling} onClick={() => void cancel()} aria-label={t('conv.stop')} title={t('conv.stop')}>
                  {cancelling ? <span className="sectary-chat-stopbusy">…</span> : <StopGlyph />}
                </button>
              )}
              <button type="submit" className="sectary-chat-send" disabled={!ready || sending || draft.trim() === ''} aria-label={t('conv.send')} title={t('conv.send')}><SendGlyph /></button>
            </div>
          </div>
        </form>
        <p className="sectary-chat-composer-hint">{t('conv.composerHint')}</p>
      </div>
    </div>
  )
}
