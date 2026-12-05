import { useState } from 'react'
import type { Report } from '../server/report.ts'
import { type Theme } from './themes/index.ts'

export function StatisticsPanel({ theme, report, days, onOpenSession }: {
  theme: Theme
  report: Report
  days: number
  onOpenSession: (id: string) => void
}) {
  const latest = new Map(report.sessions.map((item) => [item.rowId, item.latest]))
  const projects = report.projects.map((project) => ({
    ...project,
    children: project.children.toSorted((a, b) => latest.get(b.id)! - latest.get(a.id)!),
  }))
  const first = projects[0]
  const [scopeId, selectScope] = useState(first?.children[0]?.id ?? report.total.id)
  const [modelId, selectModel] = useState<string | undefined>(first?.children[0]?.children[0]?.id)
  const [expanded, setExpanded] = useState<string[]>(first ? [first.id] : [])
  const Layout = theme.statistics
  return (
    <Layout key={theme.id} total={report.total} series={report.series} projects={projects} sessions={report.sessions} days={days}
      scopeId={scopeId} modelId={modelId} expanded={expanded}
      onScope={(row, model) => { selectScope(row.id); selectModel(model?.id) }}
      onModel={selectModel}
      onToggle={(id) => setExpanded(expanded.includes(id) ? expanded.filter((item) => item !== id) : [...expanded, id])}
      onOpenSession={onOpenSession} />
  )
}
