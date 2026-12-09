import { Fragment } from 'react'
import type { Row } from '../server/report.ts'
import { amount, formatTokens, money, tokens } from './usage.tsx'

export function Receipt({ row, rateLabel }: { row: Row; rateLabel: string }) {
  const multipleBases = row.details.length > 0 && row.details[0].basis !== row.details.at(-1)!.basis
  return (
    <div className="receipt-scroll">
      <table className="receipt" aria-label="费用明细">
        <thead><tr><th>类别</th><th>Token</th><th>{rateLabel}</th><th>API 等值</th></tr></thead>
        <tbody>
          {row.details.map((line, i) => (
            <Fragment key={i}>
              {multipleBases && row.details[i - 1]?.basis !== line.basis &&
                <tr><th colSpan={4} className="basis">{line.basis}</th></tr>}
              <tr>
                <td data-category={line.category}>{line.category}</td><td>{formatTokens(line.tokens)}</td>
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
