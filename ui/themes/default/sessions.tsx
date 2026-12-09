import { useState, type ReactNode } from 'react'
import type { SessionTimeline, TimelineStep } from '../../../server/timeline.ts'
import { ActionRow } from '../../action-row.tsx'
import { clock, compactTokens, dateTime, estimateParts, exactTokens, modes, nextMode, percent } from '../../timeline-format.ts'
import { amount, hitRate, modelName, tokens } from '../../usage.tsx'
import type { Mode, SessionsProps } from '../index.ts'

const estimateModes = modes.toReversed()

function ProjectIndex({ projects, selected, onSelect }: Pick<SessionsProps, 'projects' | 'selected' | 'onSelect'>) {
  const summaries = projects.map((project) => project.sessions.reduce((total, { usage }) => {
    return {
      total: total.total + (usage?.total ?? 0),
      requests: total.requests + (usage?.requests ?? 0),
      missing: total.missing + (usage?.missing ?? 0),
    }
  }, { total: 0, requests: 0, missing: 0 }))
  const total = summaries.reduce((sum, item) => ({
    total: sum.total + item.total,
    requests: sum.requests + item.requests,
    missing: sum.missing + item.missing,
  }), { total: 0, requests: 0, missing: 0 })

  return (
    <nav className="ledger-index" aria-label="项目与会话">
      <h2>项目与会话</h2>
      <div className="period-totals">
        <span>全局汇总</span><b>{total.requests ? tokens(total) : '未上报'}</b>
      </div>
      <div className="project-list">
        {projects.map((project, index) => (
          <details key={project.id} open={project.sessions.some(({ id }) => id === selected)}>
            <summary className="index-entry" title={project.name}>
              <span>{project.name}</span>
              <span className="index-count">{summaries[index].requests ? tokens(summaries[index]) : '未上报'}</span>
            </summary>
            <ul className="session-branches">
              {project.sessions.map(({ id, name, usage }) => (
                <li key={id}>
                  <button className="index-entry" aria-current={selected === id} onClick={() => onSelect(id)} title={name}>
                    <span>{name}</span><span className="index-count">{usage ? tokens(usage) : '未上报'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </nav>
  )
}

function TokenBar({ parts, miniature = false }: { parts: ReturnType<typeof estimateParts>['parts']; miniature?: boolean }) {
  if (!parts.length) return null
  return (
    <span className={miniature ? 'token-bar token-mini' : 'token-bar'} aria-hidden="true">
      {parts.map(({ kind, count }) => <span key={kind} className={'category-' + kind} style={{ flexGrow: count }} />)}
    </span>
  )
}

function TokenChart({ estimate }: { estimate: TimelineStep[Mode] }) {
  const { parts, total } = estimateParts(estimate)
  if (!total) return null
  parts.sort((a, b) => b.count - a.count)
  return (
    <figure className="token-chart" aria-label={'估算构成 · ' + exactTokens.format(total) + ' Token'}>
      <TokenBar parts={parts} />
      <ul className="token-legend">
        {parts.map(({ kind, count, label }) => (
          <li key={kind}>
            <span className={'swatch category-' + kind} aria-hidden="true" />
            <span>{label}</span>
            <b title={exactTokens.format(count)}>{compactTokens.format(count)}</b>
            <span>{percent.format(count / total)}</span>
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
      <h2 id="step-tokens-title">本步 Token</h2>
      <div className="estimate-tabs" role="tablist" aria-label="Token 估算口径" onKeyDown={(event) => {
        const next = event.key === 'Home' ? 'full' : event.key === 'End' ? 'incremental' : nextMode(event.key, mode)
        if (!next) return
        event.preventDefault()
        onMode(next)
        document.getElementById('mode-' + next)!.focus()
      }}>
        {estimateModes.map(({ id, label }) => (
          <button key={id} id={'mode-' + id} type="button" role="tab" aria-controls="step-estimate"
            aria-selected={mode === id} tabIndex={mode === id ? 0 : -1} onClick={() => onMode(id)}>
            {label}
          </button>
        ))}
      </div>
      <dl className="step-usage">
        <div><dt>实际总 Token</dt><dd className={step.total === null ? 'word-value' : undefined}
          title={step.total === null ? undefined : exactTokens.format(step.total)}>
          {step.total === null ? '未记录' : compactTokens.format(step.total)}
        </dd></div>
        <div><dt>缓存命中率</dt><dd className={'accent' + (step.hit === null ? ' word-value' : '')}>
          {step.hit === null ? '未记录' : percent.format(step.hit)}
        </dd></div>
      </dl>
      <div id="step-estimate" role="tabpanel" aria-labelledby={'mode-' + mode}>
        <TokenChart estimate={step[mode]} />
      </div>
      {(step.model || step.time > 0) && <p className="step-meta">
        <span>{step.model && modelName(step.model)}</span>
        {step.time > 0 && <time dateTime={new Date(step.time).toISOString()}>{clock.format(step.time)}</time>}
      </p>}
    </section>
  )
}

function Timeline({ data, round, step, mode, onRound, onStep }: {
  data: SessionTimeline
  round: number
  step: number
  mode: Mode
  onRound: (round: number) => void
  onStep: (step: number) => void
}) {
  const turn = data.turns[round]
  if (!turn) return <p className="empty">暂无可读取的会话记录</p>
  return (
    <>
      <nav className="session-rounds" aria-label="轮次">
        {data.turns.map(({ steps }, index) => {
          const totals = steps.flatMap(({ total }) => total === null ? [] : [total])
          const count = totals.reduce((sum, value) => sum + value, 0)
          return (
            <button key={index} aria-pressed={round === index} onClick={() => {
              if (round !== index) onRound(index)
            }}>
              第 {index + 1} 轮
              {totals.length > 0 && <span title={totals.length < steps.length ? '部分步骤未上报 Token' : undefined}>
                {compactTokens.format(count)}
              </span>}
            </button>
          )
        })}
      </nav>
      <section className="session-operations" aria-label="操作记录" key={round}>
        <div className="operations-list">
          {turn.steps.map((item, index) => {
            const selected = step === index
            const { parts } = estimateParts(item[mode])
            parts.sort((a, b) => b.count - a.count)
            return (
              <section key={index} className="timeline-step">
                <h3>
                  <button className="step-select" aria-expanded={selected} aria-controls={'step-actions-' + index}
                    onClick={() => onStep(index)}>
                    <b>第 {index + 1} 步</b>
                    <span className="step-count">{item.total === null ? '—' : compactTokens.format(item.total)}</span>
                    <TokenBar parts={parts} miniature />
                    {item.time > 0 && <time dateTime={new Date(item.time).toISOString()}>{clock.format(item.time)}</time>}
                  </button>
                </h3>
                <div className="step-actions" id={'step-actions-' + index} hidden={!selected}>
                  {selected && <>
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
            )
          })}
          {turn.actions.length > 0 && <div className="turn-actions">
            <ActionRows ids={turn.actions} data={data} />
          </div>}
        </div>
      </section>
    </>
  )
}

export function DefaultSessions({ projects, selected, onSelect, project, session, timeline, error,
  round, step, mode, onRound, onStep, onMode }: SessionsProps) {
  const activeStep = timeline?.turns[round]?.steps[step]
  return (
    <div className="ledger session-workspace">
      <ProjectIndex projects={projects} selected={selected} onSelect={onSelect} />
      {project && session ? (
        <section key={session.id} className="session-detail" aria-label={session.name + '的时间线'}>
          <div className="session-main">
            <header className="session-heading">
              <p className="breadcrumb">{project.name} · 会话 · 最近活动{' '}
                <time dateTime={new Date(session.latest).toISOString()}>{dateTime.format(session.latest)}</time>
              </p>
              <div className="session-title">
                <h1>{session.name}</h1>
                <details className="session-summary">
                  <summary>会话用量</summary>
                  <dl>
                    <div><dt>总 Token</dt><dd>{session.usage ? tokens(session.usage) : '未上报'}</dd></div>
                    <div><dt>API 等值</dt><dd>{session.usage ? amount(session.usage, 3) : '未上报'}</dd></div>
                    <div><dt>缓存命中率</dt><dd>{session.usage ? hitRate(session.usage) : '未上报'}</dd></div>
                    {session.models.length > 0 && <div><dt>模型</dt><dd>{session.models.map(modelName).join('、')}</dd></div>}
                  </dl>
                </details>
              </div>
            </header>
            {error ? <p role="alert">{error}</p> : timeline
              ? <Timeline data={timeline} round={round} step={step} mode={mode} onRound={onRound} onStep={onStep} />
              : <p className="empty">正在读取会话…</p>}
          </div>
          {activeStep && <StepTokens key={round + ':' + step} step={activeStep} mode={mode} onMode={onMode} />}
        </section>
      ) : <p className="empty">所选时段暂无会话</p>}
    </div>
  )
}
