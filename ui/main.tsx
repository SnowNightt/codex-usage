import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Report, SessionReport } from '../server/report.ts'
import { call } from './client.ts'
import { SessionPanel } from './session-panel.tsx'
import { StatisticsPanel } from './statistics-panel.tsx'
import { resolveTheme, type ThemeId, type View } from './themes/index.ts'
import { ThemePicker } from './themes/picker.tsx'

function Dashboard() {
  const [days, setDays] = useState(7)
  const [report, setReport] = useState<Report>()
  const [projects, setProjects] = useState<SessionReport['projects']>()
  const [view, setView] = useState<View>('statistics')
  const [session, chooseSession] = useState<string>()
  const [error, setError] = useState('')
  const [themeId, setThemeId] = useState<ThemeId>()
  const [themeError, setThemeError] = useState('')
  const saves = useRef(Promise.resolve())
  const theme = resolveTheme(themeId)
  const Bar = theme.bar

  useEffect(() => {
    document.documentElement.dataset.usageTheme = theme.id
  }, [theme.id])

  useEffect(() => {
    call('get_theme', {}).then(
      (res) => setThemeId(resolveTheme((res.structuredContent as { themeId: string }).themeId).id),
      () => setThemeId('default'),
    )
  }, [])

  function chooseTheme(id: ThemeId) {
    setThemeId(id)
    saves.current = saves.current
      .then(() => call('set_theme', { themeId: id }))
      .then(() => setThemeError(''), () => setThemeError('主题保存失败，重新打开面板后可能仍是上次的主题。'))
  }

  function changeDays(next: number) {
    setDays(next)
    setReport(undefined)
    setProjects(undefined)
  }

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
        <Bar view={view} onView={setView} days={days} onDays={changeDays} />
        <ThemePicker theme={theme} onChoose={chooseTheme} />
      </header>
      {error && <p role="alert">{error}</p>}
      {themeError && <p role="alert">{themeError}</p>}
      {!themeId && !error && <p>正在读取主题…</p>}
      {themeId && !(view === 'statistics' ? report : projects) && !error &&
        <p>正在读取{view === 'statistics' ? '用量' : '项目'}…</p>}
      <div role="tabpanel" id="panel-statistics" aria-labelledby="tab-statistics" hidden={view !== 'statistics'}>
        {themeId && report && <StatisticsPanel theme={theme} report={report} days={days} onOpenSession={(selected) => {
          chooseSession(selected)
          setProjects(undefined)
          setView('sessions')
          document.getElementById('tab-sessions')!.focus()
        }} />}
      </div>
      <div role="tabpanel" id="panel-sessions" aria-labelledby="tab-sessions" hidden={view !== 'sessions'}>
        {view === 'sessions' && themeId && projects && (
          <SessionPanel theme={theme} projects={projects} selected={session} onSelect={chooseSession} />
        )}
      </div>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Dashboard />)
