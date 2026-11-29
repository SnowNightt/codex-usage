import { Fragment, type ReactNode, type Ref } from 'react'
import type { Row, UsageSummary } from '../server/report.ts'

const tokenNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })
const money = (n: number, maximumFractionDigits = 2) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits,
  })

function formatTokens(n: number | null) {
  if (n === null) return '未上报'
  return n >= 1_000_000
    ? `${tokenNumber.format(n / 1_000_000)}M`
    : `${tokenNumber.format(n / 1_000)}K`
}

export function tokens(row: UsageSummary) {
  return row.missing === row.requests && row.missing
    ? '未上报'
    : formatTokens(row.total) + (row.missing ? '（部分未上报）' : '')
}

export function amount(row: UsageSummary) {
  return row.pending === row.requests && row.pending
    ? '待估算'
    : money(row.usd) + (row.pending ? ' + 待估算' : '')
}

export function hitRate(row: UsageSummary) {
  return row.hit === null ? '未上报' : (row.hit * 100).toFixed(1) + '%'
}

export function UsageMetrics({ row }: { row: Row }) {
  return (
    <section className="metrics">
      <div>
        <small>总 Token</small>
        <strong>{tokens(row)}</strong>
      </div>
      <div>
        <small>API 等值 <i>USD</i></small>
        <strong>{amount(row)}</strong>
      </div>
    </section>
  )
}

export function CostDetails({ row, onClose, children, ref }: {
  row: Row
  onClose: () => void
  children?: ReactNode
  ref?: Ref<HTMLElement>
}) {
  return (
    <aside ref={ref}>
      <div className="aside-title">
        <h2>费用明细</h2>
        <button aria-label="关闭费用明细" onClick={onClose}>×</button>
      </div>
      <h3>{row.name}</h3>
      <p>{row.requests} 笔模型请求 · {tokens(row)} Token</p>
      {children}
      <table>
        <thead>
          <tr>
            <th>类别</th>
            <th>Token</th>
            <th>单价¹</th>
            <th>USD</th>
          </tr>
        </thead>
        <tbody>
          {row.details.map((line, i) => (
            <Fragment key={i}>
              {row.details[i - 1]?.basis !== line.basis && (
                <tr>
                  <th colSpan={4} className="basis">{line.basis}</th>
                </tr>
              )}
              <tr>
                <td>{line.category}</td>
                <td>{formatTokens(line.tokens)}</td>
                <td>{line.rate === null ? '—' : money(line.rate, 6)}</td>
                <td>{line.usd === null ? '待估算' : money(line.usd)}</td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="subtotal">
        <span>API 等值</span>
        <b>{amount(row)}</b>
      </div>
      {row.pending > 0 && <p>{row.pending} 笔请求待估算</p>}
      <footer>¹ 每百万 Token 的美元单价</footer>
    </aside>
  )
}
