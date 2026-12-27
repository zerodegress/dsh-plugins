export const NS = 'sectary'

export const en = {
  'app.title': 'Sectary',
  'nav.conversation': 'Conversation',
  'nav.tasks': 'Tasks',
  'nav.schedules': 'Schedules',
  'nav.soul': 'SOUL',
  'nav.api': 'API',
  'state.loading': 'Loading…',
  'state.placeholder': 'Sectary is starting.',
} as const

export type SectaryLocaleKey = keyof typeof en

export const zh: Record<SectaryLocaleKey, string> = {
  'app.title': 'Sectary',
  'nav.conversation': '对话',
  'nav.tasks': '任务',
  'nav.schedules': '计划',
  'nav.soul': 'SOUL',
  'nav.api': 'API',
  'state.loading': '加载中…',
  'state.placeholder': 'Sectary 正在启动。',
}
