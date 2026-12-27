import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { ScheduleView, SoulReadResult, TaskView, TokenCreateResult, TokenView, WorkspaceView } from '../src/shared.ts'
import { SECTARY_API_BASE, SECTARY_SOUL_MAX_BYTES } from '../src/shared.ts'
import { errorText, formatTime, isAbort, requestId } from './common.tsx'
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

function statusLabel(t: Translate, prefix: string, status: string): string {
  return t(`${prefix}.${status}`)
}

export interface TasksPanelProps extends PanelBaseProps {
  onOpenWorker: (sessionId: string) => void
}

export function TasksPanel({ call, t, online, revision, onNotice, onRefresh, onOpenWorker }: TasksPanelProps) {
  const [tasks, setTasks] = useState<TaskView[]>([])
  const [workspaces, setWorkspaces] = useState<WorkspaceView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [instruction, setInstruction] = useState('')
  const [workspaceId, setWorkspaceId] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [cwd, setCwd] = useState('')
  const [preset, setPreset] = useState('')
  const [dispatching, setDispatching] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [modes, setModes] = useState<Record<string, 'followup' | 'steer'>>({})
  const [messageBusy, setMessageBusy] = useState<string | null>(null)
  const [cancelBusy, setCancelBusy] = useState<string | null>(null)
  useEffect(() => {
    if (!online) { setLoading(false); return }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    Promise.all([
      call<TaskView[]>('tasks.list', {}, abort.signal),
      call<WorkspaceView[]>('workspaces.list', {}, abort.signal),
    ]).then(([list, workspaceList]) => {
      if (abort.signal.aborted) return
      setTasks(list)
      setWorkspaces(workspaceList)
      setLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false)
      setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, revision, call, t])
  const dispatch = async (event: FormEvent) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    const cleanInstruction = instruction.trim()
    if (cleanTitle === '') { setError(t('tasks.titleRequired')); return }
    if (cleanInstruction === '') { setError(t('tasks.instructionRequired')); return }
    setDispatching(true)
    setError('')
    try {
      const payload: Record<string, string> = { requestId: requestId(), title: cleanTitle, instruction: cleanInstruction }
      if (workspaceId !== '') payload.workspaceId = workspaceId
      else if (cwd.trim() !== '') payload.cwd = cwd.trim()
      if (preset.trim() !== '') payload.agentPreset = preset.trim()
      const task = await call<TaskView>('tasks.dispatch', payload)
      setTitle('')
      setInstruction('')
      setOpenId(task.id)
      onNotice(t('tasks.dispatched'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setDispatching(false) }
  }
  const sendMessage = async (task: TaskView) => {
    const text = (drafts[task.id] ?? '').trim()
    if (text === '' || messageBusy !== null) return
    setMessageBusy(task.id)
    setError('')
    try {
      await call('tasks.message', { id: task.id, text, mode: modes[task.id] ?? 'followup' })
      setDrafts(prev => ({ ...prev, [task.id]: '' }))
      onNotice(t('tasks.messageSent'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setMessageBusy(null) }
  }
  const cancelTask = async (task: TaskView) => {
    if (cancelBusy !== null) return
    if (!window.confirm(t('tasks.cancelConfirm'))) return
    setCancelBusy(task.id)
    setError('')
    try {
      const result = await call<{ cancelled: boolean }>('tasks.cancel', { id: task.id })
      onNotice(result.cancelled ? t('tasks.cancelledTask') : t('tasks.cancelNotActive'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setCancelBusy(null) }
  }
  const updateDraft = (id: string, text: string) => setDrafts(prev => ({ ...prev, [id]: text }))
  const setMode = (id: string, value: string) => setModes(prev => ({ ...prev, [id]: value === 'steer' ? 'steer' : 'followup' }))
  return (
    <div className="sectary-panel">
      <section className="sectary-card">
        <h2 className="sectary-section-title">{t('tasks.dispatchTitle')}</h2>
        <form className="sectary-form" onSubmit={event => void dispatch(event)}>
          <label className="sectary-field"><span className="sectary-label">{t('tasks.titleLabel')}</span>
            <input className="sectary-input" type="text" value={title} maxLength={120} onChange={event => setTitle(event.target.value)} placeholder={t('tasks.titlePlaceholder')} disabled={!online || dispatching} /></label>
          <label className="sectary-field"><span className="sectary-label">{t('tasks.instructionLabel')}</span>
            <textarea className="sectary-textarea" rows={4} value={instruction} onChange={event => setInstruction(event.target.value)} placeholder={t('tasks.instructionPlaceholder')} disabled={!online || dispatching} /></label>
          <label className="sectary-field"><span className="sectary-label">{t('tasks.workspaceLabel')}</span>
            <select className="sectary-select" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)} disabled={!online || dispatching}>
              <option value="">{t('tasks.defaultWorkspace')}</option>
              {workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.title}{workspace.path === undefined ? '' : ` — ${workspace.path}`}</option>)}
            </select></label>
          <button type="button" className="sectary-btn sectary-btn-ghost sectary-advanced-toggle" onClick={() => setAdvanced(value => !value)} aria-expanded={advanced}>{advanced ? t('common.hide') : t('tasks.advanced')}</button>
          {advanced && (
            <div className="sectary-grid-2">
              <label className="sectary-field"><span className="sectary-label">{t('tasks.cwdLabel')}</span>
                <input className="sectary-input" type="text" value={cwd} onChange={event => setCwd(event.target.value)} placeholder={t('tasks.cwdPlaceholder')} disabled={!online || dispatching || workspaceId !== ''} /></label>
              <label className="sectary-field"><span className="sectary-label">{t('tasks.presetLabel')}</span>
                <input className="sectary-input" type="text" value={preset} onChange={event => setPreset(event.target.value)} placeholder={t('tasks.presetPlaceholder')} disabled={!online || dispatching} /></label>
            </div>
          )}
          <div className="sectary-actions">
            <button type="submit" className="sectary-btn sectary-btn-primary" disabled={!online || dispatching}>{dispatching ? t('tasks.dispatching') : t('tasks.dispatch')}</button>
          </div>
        </form>
      </section>
      {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
      <div className="sectary-section-head">
        <h2 className="sectary-section-title">{t('tasks.listTitle')}</h2>
        <span className="sectary-muted sectary-small">{t('tasks.count', { count: tasks.length })}</span>
        <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={onRefresh} disabled={!online}>{t('tasks.refresh')}</button>
      </div>
      {loading && tasks.length === 0 && <p className="sectary-hint">{t('tasks.loading')}</p>}
      {!loading && tasks.length === 0 && <p className="sectary-empty">{t('tasks.empty')}</p>}
      {tasks.map(task => {
        const open = openId === task.id
        const draft = drafts[task.id] ?? ''
        return (
          <article key={task.id} className={`sectary-card sectary-task${open ? ' is-open' : ''}`}>
            <header className="sectary-row sectary-row-between">
              <div className="sectary-row sectary-row-wrap">
                <h3 className="sectary-card-title">{task.title}</h3>
                <span className={`sectary-badge is-${task.status}`}>{statusLabel(t, 'tasks.status', task.status)}</span>
                {task.pendingInteraction === true && <span className="sectary-badge is-waiting_interaction">{t('tasks.pendingInteraction')}</span>}
              </div>
              <span className="sectary-muted sectary-small">{t('tasks.updatedAt')}: {formatTime(task.updatedAt)}</span>
            </header>
            <div className="sectary-actions">
              <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => setOpenId(open ? null : task.id)}>{open ? t('tasks.hide') : t('tasks.view')}</button>
              <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => onOpenWorker(task.workerSessionId)}>{t('tasks.openSession')}</button>
            </div>
            {open && (
              <div className="sectary-task-detail">
                <div className="sectary-kv"><span className="sectary-muted">{t('tasks.instruction')}</span><div className="sectary-pre">{task.instruction}</div></div>
                <div className="sectary-kv"><span className="sectary-muted">{t('tasks.worker')}</span><code className="sectary-code">{task.workerSessionId}</code></div>
                {task.cwd !== undefined && <div className="sectary-kv"><span className="sectary-muted">cwd</span><code className="sectary-code">{task.cwd}</code></div>}
                {task.agentPreset !== undefined && <div className="sectary-kv"><span className="sectary-muted">preset</span><code className="sectary-code">{task.agentPreset}</code></div>}
                {task.lastReply !== undefined && <div className="sectary-kv"><span className="sectary-muted">{t('tasks.lastReply')}</span><div className="sectary-pre">{task.lastReply}</div></div>}
                {task.error !== undefined && <div className="sectary-kv"><span className="sectary-muted">{t('tasks.error')}</span><div className="sectary-pre sectary-error">{task.error}</div></div>}
                {task.pendingInteraction === true && <p className="sectary-hint">{t('tasks.pendingInteraction')}: {t('tasks.openSession')}</p>}
                <div className="sectary-followup">
                  <div className="sectary-label">{t('tasks.followupTitle')}</div>
                  <textarea className="sectary-textarea" rows={2} value={draft} onChange={event => updateDraft(task.id, event.target.value)} placeholder={t('tasks.messagePlaceholder')} disabled={!online || messageBusy === task.id} />
                  <div className="sectary-row sectary-row-between sectary-row-wrap">
                    <label className="sectary-field-inline"><span className="sectary-muted sectary-small">Mode</span>
                      <select className="sectary-select sectary-select-small" value={modes[task.id] ?? 'followup'} onChange={event => setMode(task.id, event.target.value)} disabled={!online || messageBusy === task.id}>
                        <option value="followup">{t('tasks.modeFollowup')}</option>
                        <option value="steer">{t('tasks.modeSteer')}</option>
                      </select></label>
                    <div className="sectary-actions">
                      <button type="button" className="sectary-btn sectary-btn-primary sectary-btn-small" disabled={!online || messageBusy === task.id || draft.trim() === ''} onClick={() => void sendMessage(task)}>{messageBusy === task.id ? t('tasks.sendingMessage') : t('tasks.sendMessage')}</button>
                      <button type="button" className="sectary-btn sectary-btn-danger sectary-btn-small" disabled={!online || cancelBusy === task.id} onClick={() => void cancelTask(task)}>{cancelBusy === task.id ? t('tasks.cancelling') : t('tasks.cancelTask')}</button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}

function rruleOf(schedule: ScheduleView): string {
  const timing = schedule.timing
  if (typeof timing === 'object' && timing !== null && !Array.isArray(timing)) {
    const value = (timing as Record<string, unknown>).rrule
    if (typeof value === 'string') return value
  }
  return ''
}

export interface SchedulesPanelProps extends PanelBaseProps { available: boolean }

export function SchedulesPanel({ call, t, online, available, revision, onNotice, onRefresh }: SchedulesPanelProps) {
  const [schedules, setSchedules] = useState<ScheduleView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [rrule, setRrule] = useState('')
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPrompt, setEditPrompt] = useState('')
  const [editRrule, setEditRrule] = useState('')
  const [editing, setEditing] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  useEffect(() => {
    if (!online || !available) { setLoading(false); setSchedules([]); return }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    call<ScheduleView[]>('schedules.list', {}, abort.signal).then(list => {
      if (abort.signal.aborted) return
      setSchedules(list)
      setLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false)
      setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, available, revision, call, t])
  const resetEdit = () => { setEditingId(null); setEditTitle(''); setEditPrompt(''); setEditRrule('') }
  const create = async (event: FormEvent) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    const cleanPrompt = prompt.trim()
    const cleanRrule = rrule.trim()
    if (cleanTitle === '') { setError(t('schedules.titleRequired')); return }
    if (cleanPrompt === '') { setError(t('schedules.promptRequired')); return }
    if (cleanRrule === '') { setError(t('schedules.rruleRequired')); return }
    setCreating(true)
    setError('')
    try {
      await call<ScheduleView>('schedules.create', { title: cleanTitle, prompt: cleanPrompt, rrule: cleanRrule })
      setTitle(''); setPrompt(''); setRrule('')
      onNotice(t('schedules.created'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setCreating(false) }
  }
  const startEdit = (schedule: ScheduleView) => {
    setEditingId(schedule.id)
    setEditTitle(schedule.title)
    setEditPrompt(schedule.prompt)
    setEditRrule(rruleOf(schedule))
    setError('')
  }
  const saveEdit = async (event: FormEvent) => {
    event.preventDefault()
    if (editingId === null) return
    const current = schedules.find(item => item.id === editingId)
    const cleanTitle = editTitle.trim()
    const cleanPrompt = editPrompt.trim()
    const cleanRrule = editRrule.trim()
    if (cleanTitle === '') { setError(t('schedules.titleRequired')); return }
    if (cleanPrompt === '') { setError(t('schedules.promptRequired')); return }
    if (cleanRrule === '') { setError(t('schedules.rruleRequired')); return }
    setEditing(true)
    setError('')
    try {
      const input: Record<string, string> = { id: editingId, title: cleanTitle, prompt: cleanPrompt, rrule: cleanRrule }
      if (current?.updatedAt !== undefined) input.expectedUpdatedAt = current.updatedAt
      await call<ScheduleView>('schedules.update', input)
      resetEdit()
      onNotice(t('schedules.updated'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setEditing(false) }
  }
  const mutate = async (schedule: ScheduleView, action: 'toggle' | 'run' | 'delete') => {
    if (busyId !== null) return
    if (action === 'delete' && !window.confirm(t('schedules.deleteConfirm'))) return
    setBusyId(schedule.id)
    setError('')
    try {
      if (action === 'toggle') {
        const input: Record<string, unknown> = { id: schedule.id, active: schedule.status !== 'active' }
        if (schedule.updatedAt !== undefined) input.expectedUpdatedAt = schedule.updatedAt
        await call<ScheduleView>('schedules.update', input)
        onNotice(schedule.status === 'active' ? t('schedules.paused') : t('schedules.resumed'))
      } else if (action === 'run') {
        await call('schedules.run', { id: schedule.id })
        onNotice(t('schedules.runQueued'))
      } else {
        await call('schedules.delete', { id: schedule.id })
        if (editingId === schedule.id) resetEdit()
        onNotice(t('schedules.deleted'))
      }
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setBusyId(null) }
  }
  return (
    <div className="sectary-panel">
      {!available && <p className="sectary-hint">{t('error.coreUnavailable')}</p>}
      <section className="sectary-card">
        <h2 className="sectary-section-title">{t('schedules.createTitle')}</h2>
        <form className="sectary-form" onSubmit={event => void create(event)}>
          <label className="sectary-field"><span className="sectary-label">{t('schedules.titleLabel')}</span>
            <input className="sectary-input" type="text" value={title} onChange={event => setTitle(event.target.value)} placeholder={t('schedules.titlePlaceholder')} disabled={!online || !available || creating} /></label>
          <label className="sectary-field"><span className="sectary-label">{t('schedules.promptLabel')}</span>
            <textarea className="sectary-textarea" rows={3} value={prompt} onChange={event => setPrompt(event.target.value)} placeholder={t('schedules.promptPlaceholder')} disabled={!online || !available || creating} /></label>
          <label className="sectary-field"><span className="sectary-label">{t('schedules.rruleLabel')}</span>
            <input className="sectary-input sectary-mono" type="text" value={rrule} onChange={event => setRrule(event.target.value)} placeholder={t('schedules.rrulePlaceholder')} disabled={!online || !available || creating} /></label>
          <div className="sectary-actions"><button type="submit" className="sectary-btn sectary-btn-primary" disabled={!online || !available || creating}>{creating ? t('schedules.creating') : t('schedules.create')}</button></div>
        </form>
      </section>
      {editingId !== null && (
        <section className="sectary-card sectary-card-accent">
          <h2 className="sectary-section-title">{t('schedules.editTitle')}</h2>
          <form className="sectary-form" onSubmit={event => void saveEdit(event)}>
            <label className="sectary-field"><span className="sectary-label">{t('schedules.titleLabel')}</span>
              <input className="sectary-input" type="text" value={editTitle} onChange={event => setEditTitle(event.target.value)} disabled={editing} /></label>
            <label className="sectary-field"><span className="sectary-label">{t('schedules.promptLabel')}</span>
              <textarea className="sectary-textarea" rows={3} value={editPrompt} onChange={event => setEditPrompt(event.target.value)} disabled={editing} /></label>
            <label className="sectary-field"><span className="sectary-label">{t('schedules.rruleLabel')}</span>
              <input className="sectary-input sectary-mono" type="text" value={editRrule} onChange={event => setEditRrule(event.target.value)} placeholder={t('schedules.rrulePlaceholder')} disabled={editing} /></label>
            <div className="sectary-actions">
              <button type="button" className="sectary-btn sectary-btn-ghost" onClick={resetEdit} disabled={editing}>{t('schedules.cancelEdit')}</button>
              <button type="submit" className="sectary-btn sectary-btn-primary" disabled={!online || !available || editing}>{editing ? t('schedules.saving') : t('schedules.save')}</button>
            </div>
          </form>
        </section>
      )}
      {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
      <div className="sectary-section-head"><h2 className="sectary-section-title">{t('schedules.listTitle')}</h2>
        <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={onRefresh} disabled={!online || !available}>{t('schedules.reload')}</button></div>
      {loading && <p className="sectary-hint">{t('schedules.loading')}</p>}
      {!loading && available && schedules.length === 0 && <p className="sectary-empty">{t('schedules.empty')}</p>}
      {schedules.map(schedule => (
        <article key={schedule.id} className="sectary-card sectary-schedule">
          <header className="sectary-row sectary-row-between">
            <div className="sectary-row sectary-row-wrap"><h3 className="sectary-card-title">{schedule.title}</h3><span className={`sectary-badge is-${schedule.status}`}>{statusLabel(t, 'schedules.status', schedule.status)}</span></div>
            {schedule.nextAt !== undefined && <span className="sectary-muted sectary-small">{t('schedules.nextAt')}: {formatTime(schedule.nextAt)}</span>}
          </header>
          <p className="sectary-pre">{schedule.prompt}</p>
          {rruleOf(schedule) !== '' && <code className="sectary-code">{rruleOf(schedule)}</code>}
          <div className="sectary-actions">
            <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => startEdit(schedule)} disabled={!online || !available || busyId !== null}>{t('schedules.edit')}</button>
            <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => void mutate(schedule, 'run')} disabled={!online || !available || busyId !== null || schedule.status === 'ended'}>{t('schedules.run')}</button>
            {schedule.status !== 'ended' && <button type="button" className="sectary-btn sectary-btn-ghost sectary-btn-small" onClick={() => void mutate(schedule, 'toggle')} disabled={!online || !available || busyId !== null}>{schedule.status === 'active' ? t('schedules.pause') : t('schedules.resume')}</button>}
            <button type="button" className="sectary-btn sectary-btn-danger sectary-btn-small" onClick={() => void mutate(schedule, 'delete')} disabled={!online || !available || busyId !== null}>{t('schedules.delete')}</button>
          </div>
        </article>
      ))}
    </div>
  )
}

export interface SoulPanelProps extends PanelBaseProps {}

export function SoulPanel({ call, t, online, revision, onNotice, onRefresh }: SoulPanelProps) {
  const [soul, setSoul] = useState<SoulReadResult | null>(null)
  const [draft, setDraft] = useState('')
  const [baseline, setBaseline] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState('')
  const [localRevision, setLocalRevision] = useState(0)
  useEffect(() => {
    if (!online) { setLoading(false); return }
    const abort = new AbortController()
    setLoading(true)
    setError('')
    call<SoulReadResult>('soul.read', {}, abort.signal).then(result => {
      if (abort.signal.aborted) return
      setSoul(result); setDraft(result.content); setBaseline(result.content); setLoading(false)
    }).catch(err => {
      if (abort.signal.aborted || isAbort(err)) return
      setLoading(false); setError(errorText(err, t))
    })
    return () => abort.abort()
  }, [online, revision, localRevision, call, t])
  const bytes = new TextEncoder().encode(draft).length
  const overLimit = bytes > SECTARY_SOUL_MAX_BYTES
  const dirty = draft !== baseline
  const save = async () => {
    if (saving || overLimit || !online) return
    setSaving(true)
    setError('')
    try {
      const result = await call<SoulReadResult>('soul.write', { content: draft })
      setSoul(result); setDraft(result.content); setBaseline(result.content)
      onNotice(t('soul.saved'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setSaving(false) }
  }
  const reset = async () => {
    if (resetting || !online) return
    if (!window.confirm(t('soul.resetConfirm'))) return
    setResetting(true)
    setError('')
    try {
      const result = await call<SoulReadResult>('soul.reset', {})
      setSoul(result); setDraft(result.content); setBaseline(result.content)
      onNotice(t('soul.resetDone'))
      onRefresh()
    } catch (err) {
      setError(errorText(err, t))
    } finally { setResetting(false) }
  }
  return (
    <div className="sectary-panel">
      <section className="sectary-card sectary-soul">
        <div className="sectary-section-head"><h2 className="sectary-section-title">{t('soul.title')}</h2>
          {soul !== null && (<>
            <span className={`sectary-badge ${soul.state.exists ? 'is-completed' : 'is-failed'}`}>{soul.state.exists ? t('soul.exists') : t('soul.missing')}</span>
            <span className={`sectary-bytes${overLimit ? ' is-over' : ''}`}>{overLimit ? t('soul.bytesOver', { bytes, max: SECTARY_SOUL_MAX_BYTES }) : t('soul.bytes', { bytes, max: SECTARY_SOUL_MAX_BYTES })}</span>
          </>)}
        </div>
        {soul !== null && <div className="sectary-kv"><span className="sectary-muted">{t('soul.path')}</span><code className="sectary-code">{soul.state.displayPath}</code></div>}
        {soul?.state.error !== undefined && <p className="sectary-warning">{t('soul.stateError')}: {soul.state.error}</p>}
        {soul !== null && !soul.state.exists && soul.content !== '' && <p className="sectary-warning">{t('soul.stale')}</p>}
        {loading && <p className="sectary-hint">{t('soul.loading')}</p>}
        {error !== '' && <p className="sectary-error" role="alert">{error}</p>}
        <label className="sectary-field"><span className="sectary-label">{t('soul.editorLabel')}</span>
          <textarea className="sectary-textarea sectary-soul-editor" rows={16} value={draft} spellCheck={false} onChange={event => setDraft(event.target.value)} disabled={!online || loading || saving || resetting} aria-label={t('soul.editorLabel')} /></label>
        {overLimit && <p className="sectary-error" role="alert">{t('soul.overLimit')}</p>}
        <div className="sectary-row sectary-row-between sectary-row-wrap sectary-soul-bar">
          <span className="sectary-muted sectary-small">{dirty ? t('soul.unsaved') : t('soul.clean')}</span>
          <div className="sectary-actions">
            <button type="button" className="sectary-btn sectary-btn-ghost" onClick={() => setLocalRevision(value => value + 1)} disabled={!online || loading || saving || resetting}>{t('soul.reload')}</button>
            <button type="button" className="sectary-btn sectary-btn-danger" onClick={() => void reset()} disabled={!online || loading || saving || resetting}>{resetting ? t('soul.resetting') : t('soul.reset')}</button>
            <button type="button" className="sectary-btn sectary-btn-primary" onClick={() => void save()} disabled={!online || loading || saving || resetting || !dirty || overLimit}>{saving ? t('soul.saving') : t('soul.save')}</button>
          </div>
        </div>
      </section>
    </div>
  )
}

export interface ApiPanelProps extends PanelBaseProps {}

export function ApiPanel({ call, t, online, revision, onNotice, onRefresh }: ApiPanelProps) {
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
    <div className="sectary-panel">
      <section className="sectary-card sectary-api-base">
        <h2 className="sectary-section-title">{t('tokens.title')}</h2>
        <p className="sectary-muted sectary-small">{t('tokens.basePath')}</p>
        <code className="sectary-code">{SECTARY_API_BASE}</code>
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
