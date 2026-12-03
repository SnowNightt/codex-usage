import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { SessionReport } from '../server/report.ts'
import type { ActionDetail, ActionSummary, ContentKind, SessionTimeline, TimelineStep } from '../server/timeline.ts'
import { call } from './client.ts'
import { ToolDefinitionDetail } from './tool-definition.tsx'
import { amount, hitRate, modelName, tokens as usageTokens } from './usage.tsx'

type Project = SessionReport['projects'][number]
type Session = Project['sessions'][number]

const dateTime = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
})
const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit',
})
const tokens = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })
const exactTokens = new Intl.NumberFormat('zh-CN')
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
const categories = {
  user: '用户消息',
  skill: 'Skill 注入',
  tool: '命令与工具调用',
  result: '工具结果',
  assistant: '助手回复',
  toolDefinition: '工具定义',
  context: '其他上下文',
} satisfies Record<ContentKind, string>
const modes = [
  { id: 'incremental', label: '增量' },
  { id: 'full', label: '全量' },
] as const
type Mode = typeof modes[number]['id']

function ProjectIndex({ projects, selected, onSelect }: {
  projects: Project[]
  selected: string | undefined
  onSelect: (id: string) => void
}) {
  return (
    <nav className="ledger-index session-index" aria-label="项目与会话">
      <h2>项目与会话</h2>
      <div className="project-list">
        {projects.map((project) => {
          const summary = project.sessions.reduce((total, { usage }) => {
            if (usage) {
              total.total += usage.total
              total.requests += usage.requests
              total.missing += usage.missing
            }
            return total
          }, { total: 0, requests: 0, missing: 0 })
          const projectTokens = summary.requests ? usageTokens(summary) : '未上报'
          return (
            <details key={project.id} className="ledger-project"
              open={project.sessions.some(({ id }) => id === selected)}>
              <summary className="index-entry">
                <span>{project.name}</span>
                <span title={projectTokens}>{projectTokens}</span>
              </summary>
              <ul className="session-branches">
                {project.sessions.map(({ id, name, usage }) => {
                  const count = usage ? usageTokens(usage) : '未上报'
                  return (
                    <li key={id}>
                      <button className="index-entry" aria-current={selected === id} onClick={() => onSelect(id)} title={name}>
                        <span>{name}</span><span title={count}>{count}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </details>
          )
        })}
      </div>
    </nav>
  )
}

function TokenChart({ estimate }: { estimate: TimelineStep[Mode] }) {
  const parts = (Object.keys(categories) as ContentKind[]).flatMap((kind) => {
    const count = estimate[kind]
    return count ? [{ kind, count, label: categories[kind] }] : []
  })
  const total = parts.reduce((sum, part) => sum + part.count, 0)
  if (!total) return null
  return (
    <figure className="token-chart">
      <figcaption>估算构成 <b title={exactTokens.format(total)}>{tokens.format(total)} Token</b></figcaption>
      <div className="token-bar" aria-hidden="true">
        {parts.map(({ kind, count, label }) => (
          <span key={kind} className={'category-' + kind}
            style={{ flexGrow: count }} title={label + ' ' + tokens.format(count) + ' · ' + percent.format(count / total)} />
        ))}
      </div>
      <ul className="token-legend">
        {parts.map(({ kind, count, label }) => (
          <li key={kind}>
            <span className={'swatch category-' + kind} />
            <span>{label}</span>
            <span className="legend-value">{tokens.format(count)} · {percent.format(count / total)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

function ActionRow({ action, id, snapshot }: { action: ActionSummary; id: number; snapshot: string }) {
  const [open, setOpen] = useState(false)
  const [bodyText, setBodyText] = useState<ActionDetail | { error: string }>()
  const { kind, title, preview, expandable, time } = action
  useEffect(() => {
    if (!open || bodyText) return
    let mounted = true
    call('session_action', { snapshot, action: id }).then(
      (result) => { if (mounted) setBodyText(result.structuredContent as ActionDetail) },
      (reason: unknown) => { if (mounted) setBodyText({ error: String(reason) }) },
    )
    return () => { mounted = false }
  }, [open, bodyText, snapshot, id])

  const label = kind === 'file' ? '文件修改' : kind === 'skill' ? 'Skill' : categories[kind]
  const summary = title && kind === 'result' && preview ? title + ' · ' + preview : title || preview
  const body = (
    <span className="action-body">
      <span className={'action-label category-' + kind}>{label}</span>
      <span className="action-title" title={summary}>{summary}</span>
      <time dateTime={new Date(time).toISOString()}>{clock.format(time)}</time>
    </span>
  )
  if (!expandable) return <div className="action-row plain-action">{body}</div>
  return (
    <details className="action-row" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{body}</summary>
      {open && (!bodyText ? <p>正在读取…</p> : 'error' in bodyText
        ? <p role="alert">{bodyText.error}</p> : 'definitions' in bodyText
          ? <ToolDefinitionDetail definitions={bodyText.definitions} /> : <pre>{bodyText.detail}</pre>)}
    </details>
  )
}

function ActionRows({ ids, data }: { ids: number[]; data: SessionTimeline }) {
  return ids.map((id) => <ActionRow key={id} id={id} action={data.items[id]} snapshot={data.snapshot} />)
}

function ActionGroup({ label, children }: { label: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="action-group" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{label}</summary>
      {open && children()}
    </details>
  )
}

function StepTokens({ step, mode, setMode }: {
  step: TimelineStep
  mode: Mode
  setMode: (mode: Mode) => void
}) {
  function switchMode(event: KeyboardEvent<HTMLDivElement>) {
    let next: Mode
    switch (event.key) {
      case 'Home': next = 'incremental'; break
      case 'End': next = 'full'; break
      case 'ArrowLeft':
      case 'ArrowRight': next = mode === 'full' ? 'incremental' : 'full'; break
      default: return
    }
    event.preventDefault()
    setMode(next)
    document.getElementById('mode-' + next)!.focus()
  }
  return (
    <section className="step-tokens" aria-labelledby="step-tokens-title">
      <div className="step-tokens-heading">
        <h2 id="step-tokens-title">本步 Token</h2>
        <div className="usage-tabs estimate-tabs" role="tablist" aria-label="Token 估算口径" onKeyDown={switchMode}>
          {modes.map(({ id, label }) => (
            <button key={id} id={'mode-' + id} type="button" role="tab" aria-controls="step-estimate"
              aria-selected={mode === id} tabIndex={mode === id ? 0 : -1} onClick={() => setMode(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="step-token-content">
        {step.model && <p className="step-model">{modelName(step.model)}</p>}
        <dl className="step-usage session-figures">
          <div><dt>实际总 Token</dt><dd className={step.total === null ? 'word-value' : undefined}
            title={step.total === null ? undefined : exactTokens.format(step.total)}>
            {step.total === null ? '未记录' : tokens.format(step.total)}
          </dd></div>
          <div><dt>缓存命中率</dt><dd className={step.hit === null ? 'word-value' : undefined}>
            {step.hit === null ? '未记录' : percent.format(step.hit)}
          </dd></div>
        </dl>
        <div id="step-estimate" role="tabpanel" aria-labelledby={'mode-' + mode}>
          <TokenChart estimate={step[mode]} />
        </div>
      </div>
    </section>
  )
}

function Timeline({ data }: { data: SessionTimeline }) {
  const [round, setRound] = useState(0)
  const [stepIndex, setStep] = useState(0)
  const [mode, setMode] = useState<Mode>('full')
  const turn = data.turns[round]
  if (!turn) return <p className="empty">暂无可读取的会话记录</p>
  const selected = turn.steps[stepIndex]

  return (
    <>
      <nav className="session-rounds" aria-label="轮次">
        {data.turns.map((_, index) => (
          <button key={index} aria-pressed={round === index} onClick={() => {
            if (round === index) return
            setRound(index)
            setStep(0)
          }}>第 {index + 1} 轮</button>
        ))}
      </nav>
      <div className="session-trace">
        <section className="session-operations" aria-labelledby="session-operations-title">
          <div className="operations-heading">
            <h2 id="session-operations-title">操作记录</h2>
            {turn.time > 0 && <time dateTime={new Date(turn.time).toISOString()}>{dateTime.format(turn.time)}</time>}
          </div>
          <div className="operations-list" key={round}>
            {turn.steps.map((step, index) => (
              <section key={index} className="timeline-step">
                <h3>
                  <button className="step-select" aria-expanded={selected === step} aria-controls={'step-actions-' + index}
                    onClick={() => setStep(index)}>
                    <span className="system-icon" aria-hidden="true">{selected === step ? '\uE70D' : '\uE76C'}</span>
                    <span>第 {index + 1} 步</span>
                    {step.time > 0 && <time dateTime={new Date(step.time).toISOString()}>{clock.format(step.time)}</time>}
                  </button>
                </h3>
                <div className="step-actions" id={'step-actions-' + index} hidden={selected !== step}>
                  {selected === step && <>
                    {mode === 'full' && step.history[1] > step.history[0] && (
                      <ActionGroup label="历史上下文">
                        {() => <ActionRows ids={data.history.slice(...step.history)} data={data} />}
                      </ActionGroup>
                    )}
                    <ActionRows ids={step.actions} data={data} />
                    {step.read.length > 0 && (
                      <ActionGroup label="本步读取的输入">
                        {() => <ActionRows ids={step.read} data={data} />}
                      </ActionGroup>
                    )}
                  </>}
                </div>
              </section>
            ))}
            {turn.actions.length > 0 && <div className="turn-actions">
              <ActionRows ids={turn.actions} data={data} />
            </div>}
          </div>
        </section>
        {selected && <StepTokens key={round + ':' + stepIndex} step={selected} mode={mode} setMode={setMode} />}
      </div>
    </>
  )
}

function SessionDetail({ session, project }: { session: Session; project: string }) {
  const [data, setData] = useState<SessionTimeline>()
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true
    let snapshot: string | undefined
    const release = (id: string) => { void call('session_close', { snapshot: id }).catch(console.error) }
    call('session_usage', { thread: session.id }).then(
      (result) => {
        const timeline = result.structuredContent as SessionTimeline
        snapshot = timeline.snapshot
        if (mounted) setData(timeline)
        else release(snapshot)
      },
      (reason: unknown) => { if (mounted) setError(String(reason)) },
    )
    return () => {
      mounted = false
      if (snapshot) release(snapshot)
    }
  }, [session.id])

  const { usage, models } = session
  return (
    <section className="session-detail" aria-label={session.name + '的时间线'}>
      <header className="session-heading">
        <div className="session-title">
          <span>{project}</span>
          <h1>{session.name}</h1>
        </div>
        <dl className="session-totals session-figures">
          <div><dt>总 Token</dt><dd className={!usage || usage.missing ? 'word-value' : undefined}>
            {usage ? usageTokens(usage) : '未上报'}
          </dd></div>
          <div><dt>API 等值</dt><dd className={!usage || usage.pending ? 'word-value' : undefined}>
            {usage ? amount(usage, 3) : '未上报'}
          </dd></div>
        </dl>
        <p className="session-meta">
          <time dateTime={new Date(session.latest).toISOString()}>{dateTime.format(session.latest)}</time>
          {models.length > 0 && <span title={models.map(modelName).join('、')}>
            {models.slice(0, 2).map(modelName).join('、')}{models.length > 2 && '…'}
          </span>}
          <span>缓存命中率 {usage ? hitRate(usage) : '未上报'}</span>
        </p>
      </header>
      {error ? <p role="alert">{error}</p> : data ? <Timeline data={data} /> : <p>正在读取会话…</p>}
    </section>
  )
}

export function SessionWorkspace({ projects, selected, onSelect }: {
  projects: Project[]
  selected: string | undefined
  onSelect: (id: string) => void
}) {
  const project = projects.find(({ sessions }) => sessions.some(({ id }) => id === selected))
  const session = project?.sessions.find(({ id }) => id === selected)
  return (
    <div className="ledger session-workspace">
      <ProjectIndex projects={projects} selected={selected} onSelect={onSelect} />
      {project && session ? <SessionDetail key={session.id} session={session} project={project.name} />
        : <p className="empty">所选时段暂无会话</p>}
    </div>
  )
}
