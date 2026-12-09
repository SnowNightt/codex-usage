import { Receipt } from '../../receipt.tsx'
import { scopeOf } from '../../statistics-model.ts'
import { amount, formatTokens, hitRate, modelName, tokens } from '../../usage.tsx'
import { ranges, type StatisticsProps } from '../index.ts'

const hour = 60 * 60 * 1000
const dateLabel = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit' })
const hourLabel = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function UsageChart({ series, scoped }: { series: StatisticsProps['series']; scoped: boolean }) {
  const hourly = series.step === hour
  const label = hourly ? hourLabel : dateLabel
  const peak = Math.max(1, ...series.points.map(({ total }) => total))
  const spacing = Math.ceil(series.points.length / 8)
  return (
    <section className="usage-chart" aria-labelledby="usage-chart-title">
      <h2 id="usage-chart-title">{scoped && '全局 · '}{hourly ? '每小时' : '每日'} Token</h2>
      <ul className={spacing > 1 ? 'usage-chart-dense' : undefined}>
        {series.points.map(({ time, total, missing }, index) => {
          const date = label.format(time)
          const count = formatTokens(total) + ' Token' + (missing ? ' · ' + missing + ' 笔未上报' : '')
          return (
            <li key={time} title={date + ' · ' + count}>
              <span className="usage-chart-bar" aria-hidden="true">
                <span style={{ height: (total / peak * 100) + '%' }} />
              </span>
              <span className={index % spacing === 0 ? 'usage-chart-date' : 'visually-hidden'}>
                {date}<span className="visually-hidden"> · {count}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function DefaultStatistics(props: StatisticsProps) {
  const { total, series, days, projects, expanded, onScope, onModel, onToggle, onOpenSession } = props
  const { session, project, scope, models, row, model } = scopeOf(props)
  const range = ranges.find((item) => item.days === days)!.short
  return (
    <div className="ledger">
      <nav className="ledger-index" aria-label="用量范围">
        <h2>项目与会话</h2>
        <button className="period-totals" aria-current={scope === total} onClick={() => onScope(total)}>
          <span>全局汇总</span><b>{tokens(total)}</b>
        </button>
        {total.pending > 0 && <p className="index-note">{total.pending} 笔请求待估算</p>}
        <div className="project-list">
          {projects.map((item) => {
            const open = expanded.includes(item.id)
            return (
              <div key={item.id}>
                <div className="project-line">
                  <button className="index-entry" aria-current={scope === item}
                    onClick={() => {
                      onScope(item)
                      if (!open) onToggle(item.id)
                    }} title={item.name}>
                    <span>{item.name}</span><span className="index-count">{tokens(item)}</span>
                  </button>
                  <button className="disclose" aria-label={(open ? '收起 ' : '展开 ') + item.name}
                    aria-expanded={open} onClick={() => onToggle(item.id)} />
                </div>
                {open && <ul className="session-branches">
                  {item.children.map((thread) => (
                    <li key={thread.id}>
                      <button className="index-entry" aria-current={scope === thread}
                        title={scope === thread ? thread.name + ' · 查看会话汇总' : thread.name}
                        onClick={() => onScope(thread, scope === thread ? undefined : thread.children[0])}>
                        <span>{thread.name}</span><span className="index-count">{tokens(thread)}</span>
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
        {projects.length === 0 ? <p className="empty">所选时段暂无请求记录</p> : <>
          <p className="breadcrumb">过去 {range} · {project?.name ?? '全局汇总'}</p>
          <h1>{model ? modelName(row.name) : scope === total ? '全局汇总' : scope.name}</h1>
          <dl className="model-totals">
            <div><dt>API 等值</dt><dd className={'accent' + (row.pending ? ' word-value' : '')}>{amount(row, 3)}</dd></div>
            <div><dt>总 Token</dt><dd className={row.missing ? 'word-value' : undefined}>{tokens(row)}</dd></div>
            <div><dt>模型请求</dt><dd>{row.requests}</dd></div>
            <div><dt>缓存命中率</dt><dd className={row.hit === null ? 'word-value' : undefined}>{hitRate(row)}</dd></div>
          </dl>
          {models.length > 0 && <div className="model-picker" role="group" aria-label="模型">
            {models.map((item) => <button key={item.id} aria-pressed={row.id === item.id}
              onClick={() => onModel(item.id)}>{modelName(item.name)}</button>)}
          </div>}
          <Receipt row={row} rateLabel="单价 / M" />
          <div className="ledger-notes">
            <span>请求 <b>{row.requests}</b></span>
            <span>缓存命中率 <b>{hitRate(row)}</b></span>
            {session && model && <span>输出速度 <b>{row.tps === null ? '—' : row.tps.toFixed(1) + ' TPS'}</b></span>}
            {row.pending > 0 && <span>{row.pending} 笔请求待估算</span>}
            {row.details.length > 0 && row.details[0].basis === row.details.at(-1)!.basis && <span>{row.details[0].basis}</span>}
          </div>
          <UsageChart series={series} scoped={scope !== total || model} />
          {session && <button className="ledger-session-link" onClick={() => onOpenSession(session.id)}>
            查看会话详情 <span aria-hidden="true">→</span>
          </button>}
        </>}
      </section>
    </div>
  )
}
