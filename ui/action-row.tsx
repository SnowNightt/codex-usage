import { useState } from 'react'
import type { ActionSummary } from '../server/timeline.ts'
import { ActionBody, useActionBody } from './action-body.tsx'
import { actionLabel, actionSummary, clock } from './timeline-format.ts'

export function ActionRow({ action, id, snapshot, row, part }: {
  action: ActionSummary
  id: number
  snapshot: string
  row: string
  part: string
}) {
  const [open, setOpen] = useState(false)
  const body = useActionBody(open, snapshot, id)
  const { kind, expandable, time } = action
  const summary = actionSummary(action)
  const content = (
    <span className={part + '-body'}>
      <span className={part + '-label category-' + kind}>{actionLabel(kind)}</span>
      <span className={part + '-title'} title={summary}>{summary}</span>
      <time dateTime={new Date(time).toISOString()}>{clock.format(time)}</time>
    </span>
  )
  if (!expandable) return <div className={row + ' plain-' + part}>{content}</div>
  return (
    <details className={row} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{content}</summary>
      {open && <ActionBody body={body} />}
    </details>
  )
}
