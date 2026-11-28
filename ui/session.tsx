import { useEffect, useRef, useState } from 'react'
import type { Session, SessionReport } from '../server/report.ts'
import { call } from './client.ts'
import { amount, CostDetails, hitRate, tokens, UsageMetrics } from './usage.tsx'

export type Range = { from: number; to: number }

const dateTime = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
})
const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit',
})

export function SessionPicker({ sessions, value, onChange }: {
  sessions: Session[]
  value: string
  onChange: (value: string) => void
}) {
  const projects = new Map<string, Session[]>()
  for (const session of sessions) {
    const project = projects.get(session.projectId)
    if (project) project.push(session)
    else projects.set(session.projectId, [session])
  }
  return (
    <label className="session-picker">
      会话
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {[...projects].map(([id, group]) => (
          <optgroup key={id} label={group[0].project}>
            {group.map((session) => (
              <option key={session.id} value={session.id}>{session.name}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

export function SessionDetails({ thread, range }: { thread: string; range: Range }) {
  const [data, setData] = useState<SessionReport>()
  const [error, setError] = useState('')
  const [chosen, choose] = useState<string>()
  const costDetails = useRef<HTMLElement>(null)

  useEffect(() => {
    let mounted = true
    async function refresh() {
      try {
        const result = await call('session_usage', { thread, ...range })
        if (mounted) {
          setData(result.structuredContent as SessionReport)
          setError('')
        }
      } catch (e) {
        if (mounted) setError(String(e))
      }
    }
    void refresh()
    return () => { mounted = false }
  }, [thread, range])
  useEffect(() => {
    costDetails.current?.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  if (!data) return error ? <p role="alert">{error}</p> : <p>正在读取会话…</p>
  const selected = data.turns.flatMap((turn) => turn.requests).find((row) => row.id === chosen)
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className={'layout session-layout' + (selected ? ' detail-open' : '')}>
        <article>
          <UsageMetrics row={data.total} />
          <h2>轮次记录</h2>
          <p>{data.turns.filter((turn) => turn.number !== null).length} 轮 · {data.total.requests} 笔模型请求</p>
          {data.turns.map((turn) => (
            <details className="turn" key={turn.usage.id}>
              <summary>
                <span className="turn-name">
                  <b>{turn.number === null ? '轮次未上报' : `第 ${turn.number} 轮`}</b>
                  <time dateTime={new Date(turn.time).toISOString()}>{dateTime.format(turn.time)}</time>
                </span>
                <span className="turn-usage">
                  {turn.models.join('、')} · {tokens(turn.usage)} Token · {amount(turn.usage)}
                </span>
              </summary>
              <div className="turn-requests">
                <table>
                  <thead>
                    <tr>
                      <th>模型请求</th>
                      <th>时间</th>
                      <th>总 Token</th>
                      <th>缓存命中率</th>
                      <th>API 等值</th>
                    </tr>
                  </thead>
                  <tbody>
                    {turn.requests.map((row) => (
                      <tr key={row.id} className={row.id === chosen ? 'selected' : ''} onClick={() => choose(row.id)}>
                        <td><button className="name" onClick={() => choose(row.id)}>{row.name}</button></td>
                        <td><time dateTime={new Date(row.time).toISOString()}>{clock.format(row.time)}</time></td>
                        <td>{tokens(row)}</td>
                        <td>{hitRate(row)}</td>
                        <td>{amount(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </article>
        {selected && (
          <CostDetails row={selected} onClose={() => choose(undefined)} ref={costDetails}>
            <p>缓存命中率 {hitRate(selected)}</p>
          </CostDetails>
        )}
      </div>
    </>
  )
}
