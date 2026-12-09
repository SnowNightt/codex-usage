import { nextView, ranges, type BarProps } from '../index.ts'

const tabs = [
  { id: 'statistics', label: 'Token 统计' },
  { id: 'sessions', label: '会话详情' },
] as const

export function DefaultBar({ view, onView, days, onDays }: BarProps) {
  return (
    <>
      <div className="usage-tabs" role="tablist" aria-label="用量视图" onKeyDown={(event) => {
        const next = nextView(event.key, view)
        if (!next) return
        event.preventDefault()
        onView(next)
        document.getElementById(`tab-${next}`)!.focus()
      }}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={view === tab.id}
            aria-controls={`panel-${tab.id}`}
            tabIndex={view === tab.id ? 0 : -1}
            onClick={() => onView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="range-picker" role="group" aria-label="时间范围">
        {ranges.map((range) => (
          <button key={range.days} type="button" aria-pressed={days === range.days}
            onClick={() => { if (days !== range.days) onDays(range.days) }}>{range.short}</button>
        ))}
      </div>
    </>
  )
}
