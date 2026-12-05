import { useState, type KeyboardEvent, type ReactNode } from 'react'
import type { SessionTimeline, TimelineStep } from '../../../server/timeline.ts'
import { ActionRow } from '../../action-row.tsx'
import {
  clock, compactTokens, dateTime, estimateParts, exactTokens, modes, nextMode, percent,
} from '../../timeline-format.ts'
import { amount, hitRate, modelName, tokens as usageTokens } from '../../usage.tsx'
import type { Mode, SessionsProps } from '../index.ts'

function ProjectIndex({ projects, selected, onSelect }: Pick<SessionsProps, 'projects' | 'selected' | 'onSelect'>) {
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
  const { parts, total } = estimateParts(estimate)
  if (!total) return null
  return (
    <figure className="token-chart">
      <figcaption>估算构成 <b title={exactTokens.format(total)}>{compactTokens.format(total)} Token</b></figcaption>
      <div className="token-bar" aria-hidden="true">
        {parts.map(({ kind, count, label }) => (
          <span key={kind} className={'category-' + kind}
            style={{ flexGrow: count }} title={label + ' ' + compactTokens.format(count) + ' · ' + percent.format(count / total)} />
        ))}
      </div>
      <ul className="token-legend">
        {parts.map(({ kind, count, label }) => (
          <li key={kind}>
            <span className={'swatch category-' + kind} />
            <span>{label}</span>
            <span className="legend-value">{compactTokens.format(count)} · {percent.format(count / total)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

function ActionRows({ ids, data }: { ids: number[]; data: SessionTimeline }) {
  return ids.map((id) => <ActionRow key={id} id={id} action={data.items[id]} snapshot={data.snapshot} row="action-row" part="action" />)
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

function StepTokens({ step, mode, onMode }: { step: TimelineStep; mode: Mode; onMode: (mode: Mode) => void }) {
  return (
    <section className="step-tokens" aria-labelledby="step-tokens-title">
      <div className="step-tokens-heading">
        <h2 id="step-tokens-title">本步 Token</h2>
        <div className="usage-tabs estimate-tabs" role="tablist" aria-label="Token 估算口径" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          const next = nextMode(event.key, mode)
          if (!next) return
          event.preventDefault()
          onMode(next)
          document.getElementById('mode-' + next)!.focus()
        }}>
          {modes.map(({ id, label }) => (
            <button key={id} id={'mode-' + id} type="button" role="tab" aria-controls="step-estimate"
              aria-selected={mode === id} tabIndex={mode === id ? 0 : -1} onClick={() => onMode(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="step-token-content">
        {step.model && <p className="step-model">{modelName(step.model)}</p>}
        <dl className="step-usage session-figures">
          <div><dt>实际总 Token</dt><dd className={step.total === null ? 'word-value' : undefined}
            title={step.total === null ? undefined : exactTokens.format(step.total)}>
            {step.total === null ? '未记录' : compactTokens.format(step.total)}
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

function Timeline({ data, round, step, mode, onRound, onStep, onMode }: {
  data: SessionTimeline
  round: number
  step: number
  mode: Mode
  onRound: (round: number) => void
  onStep: (step: number) => void
  onMode: (mode: Mode) => void
}) {
  const turn = data.turns[round]
  if (!turn) return <p className="empty">暂无可读取的会话记录</p>
  const selected = turn.steps[step]

  return (
    <>
      <nav className="session-rounds" aria-label="轮次">
        {data.turns.map((_, index) => (
          <button key={index} aria-pressed={round === index} onClick={() => {
            if (round !== index) onRound(index)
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
            {turn.steps.map((item, index) => (
              <section key={index} className="timeline-step">
                <h3>
                  <button className="step-select" aria-expanded={selected === item} aria-controls={'step-actions-' + index}
                    onClick={() => onStep(index)}>
                    <span className="system-icon" aria-hidden="true">{selected === item ? '\uE70D' : '\uE76C'}</span>
                    <span>第 {index + 1} 步</span>
                    {item.time > 0 && <time dateTime={new Date(item.time).toISOString()}>{clock.format(item.time)}</time>}
                  </button>
                </h3>
                <div className="step-actions" id={'step-actions-' + index} hidden={selected !== item}>
                  {selected === item && <>
                    {mode === 'full' && item.history[1] > item.history[0] && (
                      <ActionGroup label="历史上下文">
                        {() => <ActionRows ids={data.history.slice(...item.history)} data={data} />}
                      </ActionGroup>
                    )}
                    <ActionRows ids={item.actions} data={data} />
                    {item.read.length > 0 && (
                      <ActionGroup label="本步读取的输入">
                        {() => <ActionRows ids={item.read} data={data} />}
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
        {selected && <StepTokens key={round + ':' + step} step={selected} mode={mode} onMode={onMode} />}
      </div>
    </>
  )
}

function SessionDetail({ session, project, timeline, error, round, step, mode, onRound, onStep, onMode }: {
  session: NonNullable<SessionsProps['session']>
  project: string
} & Omit<SessionsProps, 'projects' | 'selected' | 'onSelect' | 'project' | 'session'>) {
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
      {error ? <p role="alert">{error}</p> : timeline
        ? <Timeline data={timeline} round={round} step={step} mode={mode}
            onRound={onRound} onStep={onStep} onMode={onMode} />
        : <p>正在读取会话…</p>}
    </section>
  )
}

export function DefaultSessions(props: SessionsProps) {
  const { projects, selected, onSelect, project, session, timeline, error, round, step, mode, onRound, onStep, onMode } = props
  return (
    <div className="ledger session-workspace">
      <ProjectIndex projects={projects} selected={selected} onSelect={onSelect} />
      {project && session
        ? <SessionDetail key={session.id} session={session} project={project.name} timeline={timeline} error={error}
            round={round} step={step} mode={mode} onRound={onRound} onStep={onStep} onMode={onMode} />
        : <p className="empty">所选时段暂无会话</p>}
    </div>
  )
}
