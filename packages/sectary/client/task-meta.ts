import type { Translate } from './types.ts'

export interface TaskMetaSource {
  readonly provider?: string
  readonly model?: string
  readonly reasoningEffort?: string
  readonly agentTeam?: boolean
  readonly permissionMode?: string
}

export type TaskMetaKind = 'model' | 'team' | 'permission'

export interface TaskMetaItem {
  readonly kind: TaskMetaKind
  readonly text: string
}

function clean(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function taskModelLabel(task: TaskMetaSource): string {
  const provider = clean(task.provider)
  const model = clean(task.model)
  const effort = clean(task.reasoningEffort)
  const base = provider !== '' && model !== '' ? `${provider}/${model}` : model !== '' ? model : provider
  if (base === '') return effort
  return effort === '' ? base : `${base} · ${effort}`
}

export function taskMetaItems(task: TaskMetaSource, t: Translate): TaskMetaItem[] {
  const items: TaskMetaItem[] = []
  const model = taskModelLabel(task)
  if (model !== '') items.push({ kind: 'model', text: model })
  if (task.agentTeam === true) items.push({ kind: 'team', text: t('conv.task.agentTeam') })
  const permission = clean(task.permissionMode)
  if (permission !== '') items.push({ kind: 'permission', text: t('conv.task.permissionModeValue', { mode: permission }) })
  return items
}
