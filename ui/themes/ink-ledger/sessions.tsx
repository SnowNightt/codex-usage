import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { SessionTimeline, TimelineStep } from '../../../server/timeline.ts'
import { ActionRow } from '../../action-row.tsx'
import { clock, compactTokens, dateTime, estimateParts, exactTokens, modes, nextMode, percent } from '../../timeline-format.ts'
import { amount, hitRate, modelName, tokens as usageTokens } from '../../usage.tsx'
import type { Mode, SessionsProps } from '../index.ts'

function InkGroup({ label, children }: { label: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="ink-group" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{label}</summary>
      {open && children()}
    </details>
  )
}

function InkRail({ steps, step, onStep }: { steps: TimelineStep[]; step: number; onStep: (step: number) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const [dense, setDense] = useState(false)
  const maxTotal = Math.max(...steps.map((item) => item.total ?? 0), 1)
  const current = steps[step]
  useEffect(() => {
    const element = track.current
    if (!element) return
    const measure = () => setDense(element.clientWidth / steps.length < 64)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [steps.length])
  const tokens = (item: TimelineStep) => item.total === null ? '未记录' : compactTokens.format(item.total)
  const time = (item: TimelineStep) => item.time > 0 ? clock.format(item.time) : ''
  const tip = (item: TimelineStep, index: number) =>
    '第 ' + (index + 1) + ' 步 · ' + tokens(item) + (time(item) ? ' · ' + time(item) : '')
  return (
    <div className="ink-rail">
      {current && (
        <p className="ink-rail-head">
          <b>第 {step + 1} 步</b>
          <span>{tokens(current)}</span>
          {time(current) && <time dateTime={new Date(current.time).toISOString()}>{time(current)}</time>}
        </p>
      )}
      <div className="ink-rail-track" role="group" aria-label="步骤" data-dense={dense} ref={track}>
        {steps.map((item, index) => (
          <button key={index} className="ink-bar" aria-pressed={step === index} aria-label={tip(item, index)}
            data-tip={tip(item, index)} data-missing={item.total === null} onClick={() => onStep(index)}>
            <i style={{ '--h': ((item.total ?? 0) / maxTotal * 100).toFixed(1) + '%' } as CSSProperties} />
            <span>{tokens(item)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function InkActions({ ids, data }: { ids: number[]; data: SessionTimeline }) {
  return ids.map((id) => <ActionRow key={id} id={id} action={data.items[id]} snapshot={data.snapshot} row="ink-act" part="ink-act" />)
}

function InkTokens({ step, mode, onMode }: { step: TimelineStep; mode: Mode; onMode: (mode: Mode) => void }) {
  const { parts, total } = estimateParts(step[mode])
  return (
    <aside className="ink-side">
      <h2>本步 TOKEN</h2>
      <div className="ink-modes" role="tablist" aria-label="Token 估算口径" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        const next = nextMode(event.key, mode)
        if (!next) return
        event.preventDefault()
        onMode(next)
        document.getElementById('mode-' + next)!.focus()
      }}>
        {modes.map(({ id, label }) => (
          <button key={id} id={'mode-' + id} type="button" role="tab" aria-selected={mode === id}
            tabIndex={mode === id ? 0 : -1} onClick={() => onMode(id)}>{label}</button>
        ))}
      </div>
      <dl className="ink-step-nums">
        <div>
          <dt>实际总 Token</dt>
          <dd title={step.total === null ? undefined : exactTokens.format(step.total)}>
            {step.total === null ? '未记录' : compactTokens.format(step.total)}
          </dd>
        </div>
        <div><dt>缓存命中率</dt><dd className="ink-seal">{step.hit === null ? '未记录' : percent.format(step.hit)}</dd></div>
      </dl>
      {total > 0 && <>
        <div className="ink-stack" aria-hidden="true">
          {parts.map(({ kind, count }) => <i key={kind} className={'category-' + kind} style={{ flexGrow: count }} />)}
        </div>
        <ul className="ink-legend">
          {parts.map(({ kind, count, label }) => (
            <li key={kind}>
              <i className={'category-' + kind} />
              <span>{label}</span>
              <b>{compactTokens.format(count)}</b>
              <span>{percent.format(count / total)}</span>
            </li>
          ))}
        </ul>
      </>}
      <p className="ink-side-foot">
        <span>{step.model ? modelName(step.model) : ''}</span>
        <span>{step.time > 0 ? clock.format(step.time) : ''}</span>
      </p>
    </aside>
  )
}

export function InkLedgerSessions(props: SessionsProps) {
  const { projects, selected, onSelect, project, session, timeline, error, round, step, mode, onRound, onStep, onMode } = props
  if (!project || !session) return <p className="ink-empty">所选时段暂无会话</p>
  const { usage, models } = session
  const turn = timeline?.turns[round]
  const current = turn?.steps[step]
  const turnTotals = timeline?.turns.map((item) => item.steps.reduce((sum, item) => sum + (item.total ?? 0), 0)) ?? []
  const maxTurn = Math.max(...turnTotals, 1)
  return (
    <div className="ink-trace">
      <nav className="ink-rounds" aria-label="轮次">
        <h2>轮次</h2>
        {timeline?.turns.map((item, index) => (
          <button key={index} className="ink-round" aria-pressed={round === index} onClick={() => {
            if (round !== index) onRound(index)
          }}>
            <b>第 {index + 1} 轮</b>
            {item.time > 0 && <time dateTime={new Date(item.time).toISOString()}>{dateTime.format(item.time)}</time>}
            <span>{item.steps.some((item) => item.total !== null) ? compactTokens.format(turnTotals[index]) : '未记录'}</span>
            <div className="ink-spark"><i style={{ width: (turnTotals[index] / maxTurn * 100).toFixed(1) + '%' }} /></div>
          </button>
        ))}
      </nav>
      <section className="ink-ops">
        <div className="ink-session-head">
          <div>
            <span className="ink-crumb">{project.name}</span>
            <h1>{session.name}</h1>
          </div>
          <dl>
            <div><dt>总 Token</dt><dd>{usage ? usageTokens(usage) : '未上报'}</dd></div>
            <div><dt>API 等值</dt><dd className="ink-seal">{usage ? amount(usage, 3) : '未上报'}</dd></div>
          </dl>
        </div>
        <div className="ink-session-meta">
          <select className="ink-session-picker" aria-label="切换会话" value={selected ?? ''} onChange={(event) => onSelect(event.target.value)}>
            {projects.map((item) => (
              <optgroup key={item.id} label={item.name}>
                {item.sessions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </optgroup>
            ))}
          </select>
          {models.length > 0 && <span title={models.map(modelName).join('、')}>
            {models.slice(0, 2).map(modelName).join('、')}{models.length > 2 && '…'}
          </span>}
          <span>缓存命中率 {usage ? hitRate(usage) : '未上报'}</span>
        </div>
        {error ? <p role="alert">{error}</p> : !timeline ? <p>正在读取会话…</p> : !turn
          ? <p className="ink-empty">暂无可读取的会话记录</p>
          : <>
            <InkRail steps={turn.steps} step={step} onStep={onStep} />
            <div className="ink-ops-list">
              <h2>第 {round + 1} 轮 · 第 {step + 1} 步 · 操作记录</h2>
              {current && <>
                {mode === 'full' && current.history[1] > current.history[0] && (
                  <InkGroup label="历史上下文">
                    {() => <InkActions ids={timeline.history.slice(...current.history)} data={timeline} />}
                  </InkGroup>
                )}
                <InkActions ids={current.actions} data={timeline} />
                {current.read.length > 0 && (
                  <InkGroup label="本步读取的输入">
                    {() => <InkActions ids={current.read} data={timeline} />}
                  </InkGroup>
                )}
              </>}
              {turn.actions.length > 0 && <InkActions ids={turn.actions} data={timeline} />}
            </div>
          </>}
      </section>
      {current && <InkTokens step={current} mode={mode} onMode={onMode} />}
    </div>
  )
}
