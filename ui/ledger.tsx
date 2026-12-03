import { Fragment, useState } from 'react'
import type { Report, Row } from '../server/report.ts'
import { sessionSelection, type SessionSelection } from './session.tsx'
import { amount, formatTokens, hitRate, money, tokens } from './usage.tsx'

function modelName(name: string) {
  return name.replace(/^gpt-([\d.]+)-([a-z])/, (_, version, initial: string) =>
    'GPT-' + version + ' ' + initial.toUpperCase())
}

function Receipt({ row }: { row: Row }) {
  const multipleBases = row.details.length > 0 && row.details[0].basis !== row.details.at(-1)!.basis
  return (
    <div className="receipt-scroll">
      <table className="receipt" aria-label="费用明细">
        <thead><tr><th>类别</th><th>Token</th><th>单价</th><th>API 等值</th></tr></thead>
        <tbody>
          {row.details.map((line, i) => (
            <Fragment key={i}>
              {multipleBases && row.details[i - 1]?.basis !== line.basis &&
                <tr><th colSpan={4} className="basis">{line.basis}</th></tr>}
              <tr>
                <td>{line.category}</td><td>{formatTokens(line.tokens)}</td>
                <td>{line.rate === null ? '—' : money(line.rate, 6)}</td>
                <td>{line.usd === null ? '待估算' : money(line.usd, 3, 3)}</td>
              </tr>
            </Fragment>
          ))}
        </tbody>
        <tfoot><tr><th>合计</th><td>{tokens(row)}</td><td /><td>{amount(row, 3)}</td></tr></tfoot>
      </table>
    </div>
  )
}

export function UsageLedger({ report, onOpenSession }: {
  report: Report
  onOpenSession: (session: SessionSelection) => void
}) {
  const latest = new Map(report.sessions.map((item) => [item.rowId, item.latest]))
  const projects = report.projects.map((project) => ({
    ...project,
    children: project.children.toSorted((a, b) => latest.get(b.id)! - latest.get(a.id)!),
  }))
  const first = projects[0]
  const [scopeId, selectScope] = useState(first?.children[0]?.id ?? report.total.id)
  const [modelId, selectModel] = useState<string | undefined>(first?.children[0]?.children[0]?.id)
  const [expanded, setExpanded] = useState<string[]>(first ? [first.id] : [])
  const session = report.sessions.find((item) => item.rowId === scopeId)
  const project = projects.find((item) => item.id === (session ? session.projectId : scopeId))
  const scope = project?.children.find((item) => item.id === scopeId) ?? project ?? report.total
  const models = session || scope === report.total ? scope.children : []
  const row = models.find((item) => item.id === modelId) ?? scope
  const model = row !== scope
  function select(item: Row, firstModel?: Row) {
    selectScope(item.id)
    selectModel(firstModel?.id)
  }
  return (
    <div className="ledger">
      <nav className="ledger-index" aria-label="用量范围">
        <button className="period-totals" title="按模型查看全局汇总" onClick={() => select(report.total)}>
          <span><small>总 Token</small><strong>{tokens(report.total)}</strong></span>
          <span><small>API 等值</small><strong className={report.total.pending ? "word-value" : undefined}>{amount(report.total)}</strong></span>
        </button>
        {report.total.pending > 0 && <p>{report.total.pending} 笔请求待估算</p>}
        <h2>项目与会话</h2>
        <div className="project-list">
          {projects.map((item) => {
            const open = expanded.includes(item.id)
            return (
              <div key={item.id} className="ledger-project">
                <div className="project-line">
                  <button className="disclose" aria-label={(open ? '收起 ' : '展开 ') + item.name}
                    aria-expanded={open} onClick={() => setExpanded(open
                      ? expanded.filter((id) => id !== item.id) : [...expanded, item.id])}>
                    <span aria-hidden="true" className="system-icon">{open ? '\uE70D' : '\uE76C'}</span>
                  </button>
                  <button className="index-entry" aria-current={scope.id === item.id}
                    onClick={() => select(item)} title={item.name}>
                    <span>{item.name}</span><span>{tokens(item)}</span>
                  </button>
                </div>
                {open && <ul className="session-branches">
                  {item.children.map((thread) => (
                    <li key={thread.id}>
                      <button className="index-entry" aria-current={scope.id === thread.id}
                        title={scope.id === thread.id ? thread.name + ' · 查看会话汇总' : thread.name}
                        onClick={() => select(thread, scope.id === thread.id ? undefined : thread.children[0])}>
                        <span>{thread.name}</span><span>{tokens(thread)}</span>
                      </button>
                    </li>
                  ))}
                </ul>}
              </div>
            )
          })}
        </div>
      </nav>
      <section className="ledger-detail" aria-label="费用账页">
        {report.projects.length === 0 ? <p className="empty">所选时段暂无请求记录</p> : <>
          <div className="receipt-heading">
            <h1>费用明细</h1>
            {models.length > 0 && <div className="model-picker" role="group" aria-label="模型">
              {models.map((item) => <button key={item.id} aria-pressed={row.id === item.id}
                onClick={() => selectModel(item.id)}>{modelName(item.name)}</button>)}
            </div>}
          </div>
          <div className="model-totals">
            <div><small>{model ? '模型 API 等值' : 'API 等值'}</small><strong className={row.pending ? "word-value" : undefined}>{amount(row, 3)}</strong></div>
            <div><small>{model ? '模型 Token' : '总 Token'}</small><strong className={row.missing ? "word-value" : undefined}>{tokens(row)}</strong></div>
          </div>
          <Receipt row={row} />
          <div className="ledger-notes">
            <details key={row.id}>
              <summary>统计明细</summary>
              <p>{row.requests} 笔模型请求 · 缓存命中率 {hitRate(row)}{session && model && ' · TPS ' + (row.tps?.toFixed(1) ?? '-')}</p>
              {row.pending > 0 && <p>{row.pending} 笔请求待估算</p>}
              {row.details.length > 0 && row.details[0].basis === row.details.at(-1)!.basis && <p>{row.details[0].basis}</p>}
            </details>
          </div>
          {session && <button className="ledger-session-link" onClick={(event) =>
            onOpenSession(sessionSelection(session.id, session.name, event))}>查看会话详情 <span aria-hidden="true">→</span></button>}
        </>}
      </section>
    </div>
  )
}
