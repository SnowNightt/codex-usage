import type { ActionSummary, ContentKind, TimelineStep } from '../server/timeline.ts'
import type { Mode } from './themes/index.ts'

export const dateTime = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
})
export const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit',
})
export const compactTokens = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })
export const exactTokens = new Intl.NumberFormat('zh-CN')
export const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

export const modes = [
  { id: 'incremental', label: '增量' },
  { id: 'full', label: '全量' },
] as const

export const categories = {
  system: '系统提示词',
  user: '用户消息',
  injection: '注入内容',
  skill: 'Skill 注入',
  tool: '命令与工具调用',
  result: '工具结果',
  assistant: '助手回复',
  toolDefinition: '工具定义',
  context: '其他上下文',
} satisfies Record<ContentKind, string>

export function actionLabel(kind: ActionSummary['kind']) {
  return kind === 'file' ? '文件修改' : kind === 'skill' ? 'Skill' : categories[kind]
}

export function actionSummary({ kind, title, preview }: ActionSummary) {
  return title && kind === 'result' && preview ? title + ' · ' + preview : title || preview
}

export function estimateParts(estimate: TimelineStep[Mode]) {
  const parts = (Object.keys(categories) as ContentKind[]).flatMap((kind) => {
    const count = estimate[kind]
    return count ? [{ kind, count, label: categories[kind] }] : []
  })
  return { parts, total: parts.reduce((sum, part) => sum + part.count, 0) }
}

export function nextMode(key: string, mode: Mode) {
  switch (key) {
    case 'Home': return 'incremental' as Mode
    case 'End': return 'full' as Mode
    case 'ArrowLeft':
    case 'ArrowRight': return (mode === 'full' ? 'incremental' : 'full') as Mode
    default: return undefined
  }
}
