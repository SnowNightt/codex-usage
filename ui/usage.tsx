import type { UsageSummary } from '../server/report.ts'

const tokenNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })

export function modelName(name: string) {
  return name.replace(/^gpt-([\d.]+)-([a-z])/, (_, version, initial: string) =>
    'GPT-' + version + ' ' + initial.toUpperCase())
}

export const money = (n: number, maximumFractionDigits = 2, minimumFractionDigits = 2) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits,
    maximumFractionDigits,
  })

export function formatTokens(n: number | null) {
  if (n === null) return '未上报'
  return n >= 1_000_000
    ? `${tokenNumber.format(n / 1_000_000)}M`
    : `${tokenNumber.format(n / 1_000)}K`
}

export function tokens(row: Pick<UsageSummary, 'total' | 'requests' | 'missing'>) {
  return row.missing === row.requests && row.missing
    ? '未上报'
    : formatTokens(row.total) + (row.missing ? '（部分未上报）' : '')
}

export function amount(row: UsageSummary, digits = 2) {
  return row.pending === row.requests && row.pending
    ? '待估算'
    : money(row.usd, digits, digits) + (row.pending ? ' + 待估算' : '')
}

export function hitRate(row: UsageSummary) {
  return row.hit === null ? '未上报' : (row.hit * 100).toFixed(1) + '%'
}
