import { useLayoutEffect, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { SessionReport } from '../server/report.ts'
import type { ActionDetail, ActionSummary, ContentKind, SessionTimeline, TimelineStep } from '../server/timeline.ts'
import { call } from './client.ts'
import { ToolDefinitionDetail } from './tool-definition.tsx'
import { amount, hitRate, tokens as usageTokens } from './usage.tsx'

export type SessionSelection = { id: string; name: string; x: number; y: number }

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

export function sessionSelection(id: string, name: string, event: MouseEvent<HTMLElement>): SessionSelection {
  const box = event.currentTarget.getBoundingClientRect()
  return {
    id,
    name,
    x: event.detail ? event.clientX : box.left + box.width / 2,
    y: event.detail ? event.clientY : box.top + box.height / 2,
  }
}

export function SessionProjects({ projects, onSelect }: {
  projects: SessionReport['projects']
  onSelect: (session: SessionSelection) => void
}) {
  if (!projects.length) return <p className="empty">暂无项目</p>
  return (
    <ul className="session-projects">
      {projects.map((project) => (
        <li key={project.id}>
          <details open>
            <summary>{project.name}</summary>
            <div className="session-table-scroll">
              <table className="session-table" aria-label={project.name}>
                <thead>
                  <tr>
                    <th scope="col">会话</th>
                    <th scope="col">Token</th>
                    <th scope="col">等价 API 价格（USD）</th>
                    <th scope="col">模型</th>
                    <th scope="col">最后活动时间</th>
                    <th scope="col">缓存命中率</th>
                  </tr>
                </thead>
                <tbody>
                  {project.sessions.map(({ id, name, latest, usage, models }) => (
                    <tr key={id} className="session-row" onClick={(event) => onSelect(sessionSelection(id, name, event))}>
                      <td><button type="button" className="session-name">{name}</button></td>
                      <td className={usage && usage.missing < usage.requests ? 'session-token-value' : undefined}>
                        {usage ? usageTokens(usage) : '未上报'}
                      </td>
                      <td className={usage && usage.pending < usage.requests ? 'session-price-value' : undefined}>
                        {usage ? amount(usage) : '未上报'}
                      </td>
                      <td className={models.length > 1 ? 'session-models-multiple' : undefined}
                        title={models.length > 2 ? models.join('、') : undefined}>
                        {models.length ? models.slice(0, 2).join('、') : '未上报'}{models.length > 2 && '…'}
                      </td>
                      <td><time dateTime={new Date(latest).toISOString()}>{dateTime.format(latest)}</time></td>
                      <td>{usage ? hitRate(usage) : '未上报'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </li>
      ))}
    </ul>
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
      <figcaption>估算 <b title={exactTokens.format(total)}>{tokens.format(total)}</b> Token</figcaption>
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

function Timeline({ data, mode }: { data: SessionTimeline; mode: Mode }) {
  if (!data.turns.length) return <p className="empty">暂无可读取的会话记录</p>
  return data.turns.map((turn, index) => (
    <section className="timeline-turn" key={index}>
      <h2>第 {index + 1} 轮 {turn.time > 0 && <time>{dateTime.format(turn.time)}</time>}</h2>
      {turn.steps.map((step, number) => (
        <section className="timeline-step" key={number}>
          <h3>
            <span>第 {number + 1} 步</span>
            <span className="step-meta">
              {step.model && <span>{step.model}</span>}
              {step.time > 0 && <time dateTime={new Date(step.time).toISOString()}>{clock.format(step.time)}</time>}
            </span>
          </h3>
          <TokenChart estimate={step[mode]} />
          <dl className="step-usage">
            <div><dt>实际总 Token</dt><dd title={step.total === null ? undefined : exactTokens.format(step.total)}>
              {step.total === null ? '未记录' : tokens.format(step.total)}
            </dd></div>
            <div><dt>缓存命中率</dt><dd>{step.hit === null ? '未记录' : percent.format(step.hit)}</dd></div>
          </dl>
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
        </section>
      ))}
      <ActionRows ids={turn.actions} data={data} />
    </section>
  ))
}

export function SessionDialog({ session, onClose }: { session: SessionSelection; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<Mode>('full')
  const [data, setData] = useState<SessionTimeline>()
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    const box = element.getBoundingClientRect()
    element.style.transformOrigin = (session.x - box.left) + 'px ' + (session.y - box.top) + 'px'
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.animate(
        [{ transform: 'scale(.04)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 220, easing: 'cubic-bezier(.2,.75,.25,1)' },
      )
    }
  }, [session])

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

  return (
    <dialog className="session-dialog" ref={dialog} onClose={onClose} aria-label={session.name + '的时间线'}>
      <div className="dialog-header">
        <div className="usage-tabs timeline-tabs" role="tablist" aria-label="Token 估算口径" onKeyDown={(event) => {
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
        }}>
          {modes.map(({ id, label }) => (
            <button key={id} id={'mode-' + id} type="button" role="tab"
              aria-controls={'timeline-' + id} aria-selected={mode === id} tabIndex={mode === id ? 0 : -1}
              onClick={() => setMode(id)}>{label}</button>
          ))}
        </div>
        <button className="dialog-close" aria-label="关闭会话详情" onClick={() => dialog.current!.close()}>×</button>
      </div>
      <div className="dialog-content">
        {modes.map(({ id }) => (
          <div key={id} role="tabpanel" id={'timeline-' + id} aria-labelledby={'mode-' + id} hidden={mode !== id}>
            {mode === id && (error ? <p role="alert">{error}</p> : data
              ? <Timeline data={data} mode={id} />
              : <p>正在读取会话…</p>)}
          </div>
        ))}
      </div>
    </dialog>
  )
}
