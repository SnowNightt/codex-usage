import { useEffect, useState } from 'react'
import type { SessionReport } from '../server/report.ts'
import type { SessionTimeline } from '../server/timeline.ts'
import { call } from './client.ts'
import { type Mode, type Theme } from './themes/index.ts'

export function SessionPanel({ theme, projects, selected, onSelect }: {
  theme: Theme
  projects: SessionReport['projects']
  selected: string | undefined
  onSelect: (id: string) => void
}) {
  const project = projects.find(({ sessions }) => sessions.some(({ id }) => id === selected))
  const session = project?.sessions.find(({ id }) => id === selected)
  const [timeline, setTimeline] = useState<SessionTimeline>()
  const [error, setError] = useState('')
  const [round, setRound] = useState(0)
  const [step, setStep] = useState(0)
  const [mode, setMode] = useState<Mode>('full')
  useEffect(() => {
    if (!session) return
    let mounted = true
    let snapshot: string | undefined
    const release = (id: string) => { void call('session_close', { snapshot: id }).catch(console.error) }
    setTimeline(undefined)
    setError('')
    setRound(0)
    setStep(0)
    setMode('full')
    call('session_usage', { thread: session.id }).then(
      (result) => {
        const data = result.structuredContent as SessionTimeline
        snapshot = data.snapshot
        if (mounted) setTimeline(data)
        else release(snapshot)
      },
      (reason: unknown) => { if (mounted) setError(String(reason)) },
    )
    return () => {
      mounted = false
      if (snapshot) release(snapshot)
    }
  }, [session?.id])
  const Layout = theme.sessions
  return (
    <Layout key={theme.id} projects={projects} selected={selected} onSelect={onSelect}
      project={project} session={session} timeline={timeline} error={error}
      round={round} step={step} mode={mode}
      onRound={(next) => { setRound(next); setStep(0) }}
      onStep={setStep} onMode={setMode} />
  )
}
