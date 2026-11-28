import { basename } from 'node:path'
import prices from './prices.json' with { type: 'json' }
import { resolveProjects } from './projects.ts'
import { readThreadNames, readUsage, type RequestUsage } from './rollout.ts'

const categories = [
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
  details: Line[]
  children: Row[]
}
export type Session = {
  id: string
  rowId: string
  name: string
  projectId: string
  project: string
  latest: number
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
    lines: new Map(),
    children: new Map<string, Bucket>(),
  }
}
function child(b: Bucket, key: string, name: string) {
  if (!b.children.has(key))
    b.children.set(key, bucket(JSON.stringify([b.id, key]), name))
  return b.children.get(key)!
}
function quote(r: RequestUsage) {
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
  const canPrice = rates && !expired && r.input !== null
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
    const rate = canPrice && i !== 3 ? rates[[0, 2, 1][i] + (long ? 5 : 0)] : null
    return { category, rate, tokens: tokens[i] }
  })
  return {
    lines,
    basis: [
      r.model ?? '模型未上报',
      tier ? '配置档位 ' + tier : '档位未上报',
      r.input === null ? '输入未上报' : long ? '长上下文' : '短上下文',
    ].join(' · '),
    pending:
      r.writes === null ||
      lines.some((l) => l.tokens === null || l.rate === null),
  }
}
function add(b: Bucket, r: RequestUsage, q: ReturnType<typeof quote>) {
  b.requests++
  if (r.input === null || r.output === null) b.missing++
  else b.total += r.input + r.output
  if (q.pending) b.pending++
  if (r.input === null || r.cached === null) b.incompleteCache = true
  else {
    b.input += r.input
    b.hitTokens += r.cached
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
  const rows = await readUsage(from, to)
  const names = readThreadNames()
  const assigned = await resolveProjects([...new Set(rows.map((row) => row.thread))])
  const all = bucket('all', '全部模型'),
    projects = bucket('projects', '项目')
  const sessions = new Map<string, Session>()
  for (const r of rows) {
    const q = quote(r)
    const model = r.model ?? '未上报'
    const assignment = assigned.get(r.thread)
    const project = child(
      projects,
      assignment?.id ?? r.cwd,
      assignment?.name ?? (basename(r.cwd) || r.cwd || '项目未上报'),
    )
    const thread = child(project, r.thread, names.get(r.thread) ?? r.thread)
    const session = sessions.get(r.thread)
    if (!session || r.time > session.latest)
      sessions.set(r.thread, {
        id: r.thread,
        rowId: thread.id,
        name: thread.name,
        projectId: project.id,
        project: project.name,
        latest: r.time,
      })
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
    sessions: [...sessions.values()].sort((a, b) => b.latest - a.latest),
  }
}
export type Report = Awaited<ReturnType<typeof report>>

export async function sessionReport(thread: string, from: number, to: number) {
  const rows = await readUsage(from, to, thread)
  const total = bucket(thread, '')
  const turns = new Map<string | null, {
    time: number
    usage: Bucket
    models: Set<string>
    requests: (Row & { time: number })[]
  }>()
  for (const r of rows.sort((a, b) => a.time - b.time)) {
    const model = r.model ?? '模型未上报'
    let turn = turns.get(r.turn)
    if (!turn) {
      turn = { time: r.time, usage: bucket(r.turn ?? '', ''), models: new Set(), requests: [] }
      turns.set(r.turn, turn)
    }
    const request = bucket(r.response, model)
    const q = quote(r)
    add(total, r, q)
    add(turn.usage, r, q)
    add(request, r, q)
    turn.models.add(model)
    turn.requests.push({ ...finish(request), time: r.time })
  }
  let number = 0
  return {
    total: finish(total),
    turns: [...turns].map(([id, turn]) => ({
      number: id === null ? null : ++number,
      time: turn.time,
      usage: finish(turn.usage),
      models: [...turn.models],
      requests: turn.requests,
    })),
  }
}
export type SessionReport = Awaited<ReturnType<typeof sessionReport>>
