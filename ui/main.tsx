import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Report, SessionReport } from '../server/report.ts'
import { call } from './client.ts'
import { SessionWorkspace } from './session.tsx'
import { UsageLedger } from './ledger.tsx'
import './style.css'
import './ledger.css'
import './session.css'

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
  const [session, chooseSession] = useState<string>()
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
          else {
            const { projects } = res.structuredContent as SessionReport
            setProjects(projects)
            chooseSession((current) => projects.some((project) => project.sessions.some(({ id }) => id === current))
              ? current : projects[0]?.sessions[0].id)
          }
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
  return (
    <main className={view === 'statistics' ? 'statistics-view' : 'sessions-view'}>
      <header className="dashboard-bar">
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
        <select
          className="range-picker"
          aria-label="时间范围"
          value={days}
          onChange={(e) => {
            setDays(Number(e.target.value))
            setReport(undefined)
            setProjects(undefined)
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
        {report && <UsageLedger report={report} onOpenSession={(selected) => {
          chooseSession(selected)
          setProjects(undefined)
          setView('sessions')
          document.getElementById('tab-sessions')!.focus()
        }} />}
      </div>
      <div role="tabpanel" id="panel-sessions" aria-labelledby="tab-sessions" hidden={view !== 'sessions'}>
        {view === 'sessions' && projects && (
          <SessionWorkspace projects={projects} selected={session} onSelect={chooseSession} />
        )}
      </div>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Dashboard />)
