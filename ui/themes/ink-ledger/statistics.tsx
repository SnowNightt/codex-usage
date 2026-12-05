import type { Row } from '../../../server/report.ts'
import { Receipt } from '../../receipt.tsx'
import { scopeOf } from '../../statistics-model.ts'
import { amount, formatTokens, hitRate, modelName, money, tokens } from '../../usage.tsx'
import { ranges, type StatisticsProps } from '../index.ts'
import { Rolling } from './rolling.tsx'

function cachedTokens(row: Row) {
  return row.details.reduce((sum, line) => line.category === '缓存命中输入' ? sum + (line.tokens ?? 0) : sum, 0)
}

export function InkLedgerStatistics(props: StatisticsProps) {
  const { total, projects, series, days, onScope, onModel, onOpenSession } = props
  const { session, scope, models, row, model } = scopeOf(props)
  if (!projects.length) return <p className="ink-empty">所选时段暂无请求记录</p>
  const maxProject = Math.max(...projects.map((item) => item.total))
  const range = ranges.find((item) => item.days === days)!.short
  const hour = 60 * 60 * 1000
  const maxTotal = Math.max(...series.points.map((point) => point.total), 1)
  const labelStep = Math.ceil(series.points.length / 8)
  const label = (time: number) => {
    const date = new Date(time)
    return series.step === hour
      ? String(date.getHours()).padStart(2, '0') + ':00'
      : date.getMonth() + 1 + '/' + String(date.getDate()).padStart(2, '0')
  }
  return (
    <div className="ink-ledger">
      <section className="ink-figures">
        <p className="ink-kicker">总 TOKEN · 过去 {range}</p>
        <div className="ink-hero">
          <div className="ink-hero-num">
            <Rolling value={total.total} format={formatTokens} />
            <small>Token</small>
          </div>
          <dl className="ink-hero-side">
            <div><dt>API 等值</dt><dd className="ink-seal">{amount(total)}</dd></div>
            <div><dt>模型请求</dt><dd>{total.requests}</dd></div>
          </dl>
        </div>
        <p className="ink-hitline"><i /><b>{hitRate(total)}</b> 输入命中缓存 · {formatTokens(cachedTokens(total))} 复用</p>
        <div className="inkbars" aria-label="每日 Token">
          {series.points.map((point, index) => (
            <div key={point.time} className={point.total === maxTotal ? 'peak' : ''}>
              <em>{label(point.time)} · {formatTokens(point.total)} · {money(point.usd)}</em>
              <span style={{ height: (point.total / maxTotal * 100).toFixed(1) + '%' }} />
              {index % labelStep === 0 && <label>{label(point.time)}</label>}
            </div>
          ))}
        </div>
        <div className="ink-entries">
          <h2>
            项目分录
            <button type="button" className="ink-all" aria-pressed={scope === total} onClick={() => onScope(total)}>全部</button>
          </h2>
          {projects.map((item) => {
            const open = item.id === scope.id || item.children.some((thread) => thread.id === scope.id)
            return (
              <div key={item.id}>
                <button className="ink-entry" aria-current={item.id === scope.id} onClick={() => onScope(item)} title={item.name}>
                  <span className="ink-name">{item.name}</span>
                  <span className="ink-track"><i style={{ width: (item.total / maxProject * 100).toFixed(1) + '%' }} /></span>
                  <span className="ink-tk">{tokens(item)}</span>
                  <span className="ink-usd">{amount(item)}</span>
                </button>
                {open && (
                  <div className="ink-sessions">
                    {item.children.map((thread) => (
                      <button key={thread.id} aria-current={thread.id === scope.id} title={thread.name}
                        onClick={() => onScope(thread, thread.id === scope.id ? undefined : thread.children[0])}>
                        <span>{thread.name}</span><span>{tokens(thread)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
      <aside className="ink-sheet" aria-label="费用明细">
        <div className="ink-sheet-head">
          <div>
            <h1>{model ? modelName(row.name) : scope.name}</h1>
            <p>{model ? scope.name + ' · ' : ''}{tokens(row)} Token</p>
          </div>
          <div className="ink-stamp">费用<br />明细</div>
        </div>
        {models.length > 0 && (
          <div className="ink-models" role="group" aria-label="模型">
            {models.map((item) => (
              <button key={item.id} aria-pressed={row.id === item.id} onClick={() => onModel(item.id)}>{modelName(item.name)}</button>
            ))}
          </div>
        )}
        <Receipt row={row} rateLabel="单价 / M" />
        <details className="ink-notes" key={row.id}>
          <summary>统计明细</summary>
          <p>{row.requests} 笔模型请求 · 缓存命中率 {hitRate(row)}{session && model && ' · TPS ' + (row.tps?.toFixed(1) ?? '-')}</p>
          {row.pending > 0 && <p>{row.pending} 笔请求待估算</p>}
          {row.details.length > 0 && row.details[0].basis === row.details.at(-1)!.basis && <p>{row.details[0].basis}</p>}
        </details>
        <div className="ink-sheet-foot">
          <span>{row.requests} 笔请求 · 缓存命中率 {hitRate(row)}</span>
          {session && <button type="button" onClick={() => onOpenSession(session.id)}>查看会话详情 <span aria-hidden="true">→</span></button>}
        </div>
      </aside>
    </div>
  )
}
