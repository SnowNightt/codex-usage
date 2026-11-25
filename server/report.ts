import { db, collection } from './db.ts'
import prices from './prices.json' with { type: 'json' }
import { resolveThreads } from './threads.ts'

type Usage = {
  time: number
  thread: string
  model: string | null
  input: number | null
  cached: number | null
  output: number | null
  writes: number | null
  retention: string | null
  tier: string | null
  elapsed: number | null
  project: string | null
  label: string | null
  name: string | null
}
export const categories = [
  '未命中输入',
  '缓存命中输入',
  '输出',
  '缓存写入',
] as const
type Line = {
  basis: string
  category: string
  rate: number | null
  tokens: number | null
  usd: number | null
}
export type Row = {
  id: string
  name: string
  requests: number
  total: number
  missing: number
  pending: number
  usd: number
  hit: number | null
  tps: number | null
  details: Line[]
  children: Row[]
}
type Bucket = {
  id: string
  name: string
  requests: number
  total: number
  missing: number
  pending: number
  picos: bigint
  hitTokens: number
  input: number
  incompleteCache: boolean
  timedOutput: number
  elapsed: number
  lines: Map<string, Omit<Line, 'usd'> & { picos: bigint }>
  children: Map<string, Bucket>
}
function bucket(id: string, name: string): Bucket {
  return {
    id,
    name,
    requests: 0,
    total: 0,
    missing: 0,
    pending: 0,
    picos: 0n,
    hitTokens: 0,
    input: 0,
    incompleteCache: false,
    timedOutput: 0,
    elapsed: 0,
    lines: new Map(),
    children: new Map<string, Bucket>(),
  }
}
function child(b: Bucket, key: string, name: string) {
  if (!b.children.has(key))
    b.children.set(key, bucket(JSON.stringify([b.id, key]), name))
  return b.children.get(key)!
}
function quote(r: Usage) {
  let tier = r.tier
  if (tier === 'default') tier = 'standard'
  if (tier === 'priority') tier = 'fast'
  if (tier === 'ultrafast' && r.model?.startsWith('gpt-6.2-'))
    tier =
      r.time < Date.parse('2027-03-01T00:00:00-08:00')
        ? 'ultrafast-promotion'
        : 'ultrafast-list'
  const catalog: Record<string, Record<string, number[]>> = prices.tiers
  const rates = catalog[tier ?? '']?.[r.model ?? '']
  const long = r.input !== null && r.input > prices.threshold
  const expired =
    r.model === 'gpt-5.6-sol' &&
    r.time >= Date.parse('2026-12-01T00:00:00-08:00')
  const canPrice =
    rates && r.time >= Date.parse(prices.from) && !expired && r.input !== null
  const writeIndex =
    r.retention === '12h' ? 4 : r.retention === '30m' ? 3 : null
  const writes = r.writes
  const tokens = [
    r.input !== null && r.cached !== null && writes !== null
      ? r.input - r.cached - writes
      : null,
    r.cached,
    r.output,
    writes,
  ]
  const lines = categories.slice(0, writes === 0 ? 3 : 4).map((category, i) => {
    const index = i === 3 ? writeIndex : [0, 2, 1][i]
    const rate =
      canPrice && index !== null ? rates[index + (long ? 5 : 0)] : null
    return { category, rate, tokens: tokens[i] }
  })
  return {
    lines,
    basis: [
      r.model ?? '模型未上报',
      tier ?? '档位未上报',
      r.input === null ? '输入未上报' : long ? '长上下文' : '短上下文',
    ].join(' · '),
    pending:
      r.writes === null ||
      lines.some((l) => l.tokens === null || l.rate === null),
  }
}
function add(b: Bucket, r: Usage, q: ReturnType<typeof quote>) {
  b.requests++
  if (r.input === null || r.output === null) b.missing++
  else b.total += r.input + r.output
  if (q.pending) b.pending++
  if (r.input === null || r.cached === null) b.incompleteCache = true
  else {
    b.input += r.input
    b.hitTokens += r.cached
  }
  if (r.elapsed && r.output !== null) {
    b.elapsed += r.elapsed
    b.timedOutput += r.output
  }
  for (const l of q.lines) {
    const rate = q.pending ? null : l.rate
    const key = JSON.stringify([q.basis, l.category, rate, l.tokens === null])
    const entry = b.lines.get(key) ?? {
      basis: q.basis,
      category: l.category,
      rate,
      tokens: l.tokens === null ? null : 0,
      picos: 0n,
    }
    if (l.tokens !== null && entry.tokens !== null) {
      entry.tokens += l.tokens
      if (rate !== null) {
        const amount = BigInt(l.tokens) * BigInt(Math.round(rate * 1000000))
        entry.picos += amount
        b.picos += amount
      }
    }
    b.lines.set(key, entry)
  }
}
function finish(b: Bucket): Row {
  return {
    id: b.id,
    name: b.name,
    requests: b.requests,
    total: b.total,
    missing: b.missing,
    pending: b.pending,
    usd: Number(b.picos) / 1e12,
    hit: b.incompleteCache || !b.input ? null : b.hitTokens / b.input,
    tps: b.elapsed ? (b.timedOutput * 1000) / b.elapsed : null,
    details: [...b.lines.values()]
      .sort((a, b) => a.basis.localeCompare(b.basis))
      .map((l) => ({
        basis: l.basis,
        category: l.category,
        rate: l.rate,
        tokens: l.tokens,
        usd: l.rate === null ? null : Number(l.picos) / 1e12,
      })),
    children: [...b.children.values()]
      .map(finish)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
  }
}
export async function report(from: number, to: number) {
  await resolveThreads(from, to)
  const all = bucket('all', '全部模型'),
    projects = bucket('projects', '项目')
  const rows = db.prepare(
    'SELECT r.*, t.project,t.label,t.name FROM requests r LEFT JOIN threads t ON t.id=r.thread WHERE time>=? AND time<? ORDER BY time',
  )
  for (const row of rows.iterate(from, to)) {
    const r = row as Usage,
      q = quote(r),
      model = r.model ?? '未上报'
    const project = child(projects, r.project ?? '', r.label ?? '项目未上报')
    const thread = child(project, r.thread, r.name ?? r.thread)
    for (const b of [
      all,
      child(all, model, model),
      project,
      thread,
      child(thread, model, model),
    ])
      add(b, r, q)
  }
  return {
    total: finish(all),
    projects: finish(projects).children,
    collection: collection() ?? { enabled: 0, started: null },
  }
}
export type Report = Awaited<ReturnType<typeof report>>
