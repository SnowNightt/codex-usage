import type { Row } from '../server/report.ts'
import type { StatisticsProps } from './themes/index.ts'

export function scopeOf({ total, projects, sessions, scopeId, modelId }: StatisticsProps) {
  const session = sessions.find((item) => item.rowId === scopeId)
  const project = projects.find((item) => item.id === (session ? session.projectId : scopeId))
  const scope = project?.children.find((item) => item.id === scopeId) ?? project ?? total
  const models = session || scope === total ? scope.children : []
  const row = models.find((item) => item.id === modelId) ?? scope
  return { session, project, scope, models, row, model: row !== scope }
}
