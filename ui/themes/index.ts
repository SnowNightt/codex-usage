import type { ComponentType } from 'react'
import type { Report, Row, SessionReport } from '../../server/report.ts'
import type { SessionTimeline } from '../../server/timeline.ts'
import { DefaultBar } from './default/bar.tsx'
import { DefaultSessions } from './default/sessions.tsx'
import { DefaultStatistics } from './default/statistics.tsx'
import { InkLedgerBar } from './ink-ledger/bar.tsx'
import { InkLedgerSessions } from './ink-ledger/sessions.tsx'
import { InkLedgerStatistics } from './ink-ledger/statistics.tsx'
import defaultCss from './default/theme.css?inline'
import inkLedgerCss from './ink-ledger/theme.css?inline'
import pickerCss from './picker.css?inline'

function adopt(css: string) {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
}

adopt(defaultCss)
adopt(inkLedgerCss)
adopt(pickerCss)

export type ThemeId = 'default' | 'ink-ledger'
export type View = 'statistics' | 'sessions'
export type Mode = 'incremental' | 'full'
type Project = SessionReport['projects'][number]
type Session = Project['sessions'][number]

export type BarProps = {
  view: View
  onView: (view: View) => void
  days: number
  onDays: (days: number) => void
}

export type StatisticsProps = {
  total: Row
  series: Report['series']
  days: number
  projects: Row[]
  sessions: Report['sessions']
  scopeId: string
  modelId: string | undefined
  expanded: string[]
  onScope: (row: Row, model?: Row) => void
  onModel: (id: string) => void
  onToggle: (id: string) => void
  onOpenSession: (id: string) => void
}

export type SessionsProps = {
  projects: Project[]
  selected: string | undefined
  onSelect: (id: string) => void
  project: Project | undefined
  session: Session | undefined
  timeline: SessionTimeline | undefined
  error: string
  round: number
  step: number
  mode: Mode
  onRound: (round: number) => void
  onStep: (step: number) => void
  onMode: (mode: Mode) => void
}

export type Theme = {
  id: ThemeId
  name: string
  description: string
  swatches: [string, string]
  bar: ComponentType<BarProps>
  statistics: ComponentType<StatisticsProps>
  sessions: ComponentType<SessionsProps>
}

export const themes: Theme[] = [
  {
    id: 'default',
    name: '默认',
    description: '刻线 · 冷白底与蓝色细线',
    swatches: ['#2f5bff', '#fbfbfc'],
    bar: DefaultBar,
    statistics: DefaultStatistics,
    sessions: DefaultSessions,
  },
  {
    id: 'ink-ledger',
    name: '墨账',
    description: '暖纸衬线，收据式明细',
    swatches: ['#c2401f', '#f3eee4'],
    bar: InkLedgerBar,
    statistics: InkLedgerStatistics,
    sessions: InkLedgerSessions,
  },
]

export const ranges = [
  { days: 1, label: '过去24小时', short: '24 小时' },
  { days: 7, label: '过去7天', short: '7 天' },
  { days: 14, label: '过去14天', short: '14 天' },
  { days: 30, label: '过去30天', short: '30 天' },
]

export function nextView(key: string, view: View) {
  switch (key) {
    case 'Home': return 'statistics' as View
    case 'End': return 'sessions' as View
    case 'ArrowLeft':
    case 'ArrowRight': return (view === 'statistics' ? 'sessions' : 'statistics') as View
    default: return undefined
  }
}

export function resolveTheme(id: string | undefined) {
  return themes.find((theme) => theme.id === id) ?? themes[0]
}
