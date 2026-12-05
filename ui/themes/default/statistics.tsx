import { Receipt } from '../../receipt.tsx'
import { scopeOf } from '../../statistics-model.ts'
import { amount, hitRate, modelName, tokens } from '../../usage.tsx'
import type { StatisticsProps } from '../index.ts'

export function DefaultStatistics(props: StatisticsProps) {
  const { total, projects, scopeId, modelId, expanded, onScope, onModel, onToggle, onOpenSession } = props
  const { session, scope, models, row, model } = scopeOf(props)
  return (
    <div className="ledger">
      <nav className="ledger-index" aria-label="用量范围">
        <button className="period-totals" title="按模型查看全局汇总" onClick={() => onScope(total)}>
          <span><small>总 Token</small><strong>{tokens(total)}</strong></span>
          <span><small>API 等值</small><strong className={total.pending ? "word-value" : undefined}>{amount(total)}</strong></span>
        </button>
        {total.pending > 0 && <p>{total.pending} 笔请求待估算</p>}
        <h2>项目与会话</h2>
        <div className="project-list">
          {projects.map((item) => {
            const open = expanded.includes(item.id)
            return (
              <div key={item.id} className="ledger-project">
                <div className="project-line">
                  <button className="disclose" aria-label={(open ? '收起 ' : '展开 ') + item.name}
                    aria-expanded={open} onClick={() => onToggle(item.id)}>
                    <span aria-hidden="true" className="system-icon">{open ? '\uE70D' : '\uE76C'}</span>
                  </button>
                  <button className="index-entry" aria-current={scope.id === item.id}
                    onClick={() => onScope(item)} title={item.name}>
                    <span>{item.name}</span><span>{tokens(item)}</span>
                  </button>
                </div>
                {open && <ul className="session-branches">
                  {item.children.map((thread) => (
                    <li key={thread.id}>
                      <button className="index-entry" aria-current={scope.id === thread.id}
                        title={scope.id === thread.id ? thread.name + ' · 查看会话汇总' : thread.name}
                        onClick={() => onScope(thread, scope.id === thread.id ? undefined : thread.children[0])}>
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
        {projects.length === 0 ? <p className="empty">所选时段暂无请求记录</p> : <>
          <div className="receipt-heading">
            <h1>费用明细</h1>
            {models.length > 0 && <div className="model-picker" role="group" aria-label="模型">
              {models.map((item) => <button key={item.id} aria-pressed={row.id === item.id}
                onClick={() => onModel(item.id)}>{modelName(item.name)}</button>)}
            </div>}
          </div>
          <div className="model-totals">
            <div><small>{model ? '模型 API 等值' : 'API 等值'}</small><strong className={row.pending ? "word-value" : undefined}>{amount(row, 3)}</strong></div>
            <div><small>{model ? '模型 Token' : '总 Token'}</small><strong className={row.missing ? "word-value" : undefined}>{tokens(row)}</strong></div>
          </div>
          <Receipt row={row} rateLabel="单价" />
          <div className="ledger-notes">
            <details key={row.id}>
              <summary>统计明细</summary>
              <p>{row.requests} 笔模型请求 · 缓存命中率 {hitRate(row)}{session && model && ' · TPS ' + (row.tps?.toFixed(1) ?? '-')}</p>
              {row.pending > 0 && <p>{row.pending} 笔请求待估算</p>}
              {row.details.length > 0 && row.details[0].basis === row.details.at(-1)!.basis && <p>{row.details[0].basis}</p>}
            </details>
          </div>
          {session && <button className="ledger-session-link" onClick={() =>
            onOpenSession(session.id)}>查看会话详情 <span aria-hidden="true">→</span></button>}
        </>}
      </section>
    </div>
  )
}
