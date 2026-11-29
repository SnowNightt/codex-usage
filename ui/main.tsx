import { useEffect, useState, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import type { Report, Row, SessionReport } from '../server/report.ts'
import { call } from './client.ts'
import { SessionDialog, SessionProjects, sessionSelection, type SessionSelection } from './session.tsx'
import { amount, CostDetails, hitRate, tokens, UsageMetrics } from './usage.tsx'
import './style.css'

const tabs = [
  { id: 'statistics', label: 'Token 统计' },
  { id: 'sessions', label: '会话详情' },
] as const
type View = typeof tabs[number]['id']

function Dashboard() {
  const [days, setDays] = useState(7)
  const [report, setReport] = useState<Report>()
  const [projects, setProjects] = useState<SessionReport['projects']>()
  const [view, setView] = useState<View>('statistics')
  const [session, chooseSession] = useState<SessionSelection>()
  const [chosen, choose] = useState<string>()
  const [open, expand] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true,
      timer: ReturnType<typeof setTimeout>
    async function refresh() {
      const now = Date.now()
      const range = { from: now - days * 24 * 60 * 60 * 1000, to: now + 1 }
      try {
        const res = await call(view === 'statistics' ? 'usage_report' : 'session_projects', range)
        if (mounted) {
          if (view === 'statistics') setReport(res.structuredContent as Report)
          else setProjects((res.structuredContent as SessionReport).projects)
          setError('')
        }
      } catch (e) {
        if (mounted) setError(String(e))
      }
      if (mounted) timer = setTimeout(refresh, 8000)
    }
    void refresh()
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [days, view])
  const selected =
    report &&
    [
      report.total,
      ...report.total.children,
      ...report.projects.flatMap((p) => [
        p,
        ...p.children.flatMap((t) => [t, ...t.children]),
      ]),
    ].find((r) => r.id === chosen)
  const selectedSession = report?.sessions.find((session) => session.rowId === chosen)
  function label(r: Row) {
    return (
      <button className="name" onClick={() => choose(r.id)}>
        {r.name}
      </button>
    )
  }
  function tree(r: Row, depth: number): React.ReactNode {
    const expanded = open.includes(r.id)
    return (
      <Fragment key={r.id}>
        <tr
          className={chosen === r.id ? 'selected' : ''}
          onClick={() => choose(r.id)}
        >
          <td>
            <div className="tree" style={{ paddingLeft: depth * 18 }}>
              {r.children.length > 0 ? (
                <button
                  className="twist"
                  aria-label={(expanded ? '收起 ' : '展开 ') + r.name}
                  aria-expanded={expanded}
                  onClick={(e) => {
                    e.stopPropagation()
                    expand(
                      expanded
                        ? open.filter((x) => x !== r.id)
                        : [...open, r.id],
                    )
                  }}
                >
                  {expanded ? '▾' : '▸'}
                </button>
              ) : (
                <span className="branch">└</span>
              )}
              {label(r)}
            </div>
          </td>
          <td>{tokens(r)}</td>
          <td>{hitRate(r)}</td>
          <td>{depth === 2 && (r.tps === null ? '-' : r.tps.toFixed(1))}</td>
          <td>{amount(r)}</td>
        </tr>
        {expanded && r.children.map((c) => tree(c, depth + 1))}
      </Fragment>
    )
  }
  return (
    <main>
      <div className="usage-tabs" role="tablist" aria-label="用量视图" onKeyDown={(event) => {
        let next: View
        switch (event.key) {
          case 'Home': next = 'statistics'; break
          case 'End': next = 'sessions'; break
          case 'ArrowLeft':
          case 'ArrowRight': next = view === 'statistics' ? 'sessions' : 'statistics'; break
          default: return
        }
        event.preventDefault()
        setView(next)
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
            onClick={() => setView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <header>
        {view === 'statistics' && <h1>用量统计</h1>}
        <select
          className="range-picker"
          aria-label="时间范围"
          value={days}
          onChange={(e) => {
            setDays(Number(e.target.value))
            setReport(undefined)
            setProjects(undefined)
            choose(undefined)
          }}
        >
          <option value="1">过去24小时</option>
          <option value="7">过去7天</option>
          <option value="14">过去14天</option>
          <option value="30">过去30天</option>
        </select>
      </header>
      {error && <p role="alert">{error}</p>}
      {!(view === 'statistics' ? report : projects) && !error && <p>正在读取{view === 'statistics' ? '用量' : '项目'}…</p>}
      <div role="tabpanel" id="panel-statistics" aria-labelledby="tab-statistics" hidden={view !== 'statistics'}>
        {report && (
          <div className={'layout' + (selected ? ' detail-open' : '')}>
            <article>
              <UsageMetrics row={report.total} />
              {report.total.pending > 0 && <p>{report.total.pending} 笔请求待估算</p>}
              <section>
                <h2>按模型汇总</h2>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>模型</th>
                        <th>总 Token</th>
                        <th>API 等值</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.total.children.map((r) => (
                        <tr
                          key={r.id}
                          className={r.id === chosen ? 'selected' : ''}
                          onClick={() => choose(r.id)}
                        >
                          <td>{label(r)}</td>
                          <td>{tokens(r)}</td>
                          <td>{amount(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!report.total.requests && (
                  <div className="empty">所选时段暂无请求记录</div>
                )}
              </section>
              <section>
                <h2>项目与会话</h2>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>项目 / 会话 / 模型</th>
                        <th>总 Token</th>
                        <th>缓存命中率</th>
                        <th>TPS</th>
                        <th>API 等值</th>
                      </tr>
                    </thead>
                    <tbody>{report.projects.map((p) => tree(p, 0))}</tbody>
                  </table>
                </div>
              </section>
            </article>
            {selected && (
              <CostDetails row={selected} onClose={() => choose(undefined)}>
                {selectedSession && (
                  <button className="session-link" onClick={(event) => {
                    chooseSession(sessionSelection(selectedSession.id, selectedSession.name, event))
                    setView('sessions')
                    document.getElementById('tab-sessions')!.focus()
                  }}>
                    查看会话详情
                  </button>
                )}
              </CostDetails>
            )}
          </div>
        )}
      </div>
      <div role="tabpanel" id="panel-sessions" aria-labelledby="tab-sessions" hidden={view !== 'sessions'}>
        {projects && <SessionProjects projects={projects} onSelect={chooseSession} />}
      </div>
      {session && <SessionDialog key={session.id} session={session} onClose={() => chooseSession(undefined)} />}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Dashboard />)
