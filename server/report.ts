import { basename } from 'node:path'
import prices from './prices.json' with { type: 'json' }
import { resolveProjects, sessionProjects } from './projects.ts'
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
export type UsageSummary = {
  requests: number
  total: number
  missing: number
  pending: number
  usd: number
  hit: number | null
}
export type Row = UsageSummary & {
  id: string
  name: string
  tps: number | null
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
type UsageBucket = {
  requests: number
  total: number
  missing: number
  pending: number
  picos: bigint
  hitTokens: number
  input: number
  incompleteCache: boolean
  lines: Map<string, Omit<Line, 'usd'> & { picos: bigint }>
}
type Bucket = UsageBucket & {
  id: string
  name: string
  tpsOutput: number
  tpsElapsedMs: number
  children: Map<string, Bucket>
}
function usageBucket(): UsageBucket {
  return {
    requests: 0,
    total: 0,
    missing: 0,
    pending: 0,
    picos: 0n,
    hitTokens: 0,
    input: 0,
    incompleteCache: false,
    lines: new Map(),
  }
}
function bucket(id: string, name: string): Bucket {
  return { id, name, ...usageBucket(), tpsOutput: 0, tpsElapsedMs: 0, children: new Map() }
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
function add(b: UsageBucket, r: RequestUsage, q: ReturnType<typeof quote>) {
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
function summarize(b: UsageBucket): UsageSummary {
  return {
    requests: b.requests,
    total: b.total,
    missing: b.missing,
    pending: b.pending,
    usd: Number(b.picos) / 1e12,
    hit: b.incompleteCache || !b.input ? null : b.hitTokens / b.input,
  }
}
function finish(b: Bucket): Row {
  return {
    id: b.id,
    name: b.name,
    ...summarize(b),
    tps: b.tpsElapsedMs > 0 ? b.tpsOutput * 1000 / b.tpsElapsedMs : null,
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
export type SeriesPoint = { time: number; total: number; usd: number; missing: number }

export function usageSeries(requests: RequestUsage[], from: number, to: number) {
  const hour = 60 * 60 * 1000
  const step = to - from <= 2 * 24 * hour ? hour : 24 * hour
  const align = (time: number) => {
    const date = new Date(time)
    if (step === hour) date.setMinutes(0, 0, 0)
    else date.setHours(0, 0, 0, 0)
    return date.getTime()
  }
  const points = new Map<number, SeriesPoint>()
  for (let time = align(from); time <= align(to); time += step) {
    points.set(time, { time, total: 0, usd: 0, missing: 0 })
  }
  for (const request of requests) {
    const point = points.get(align(request.time))
    if (!point) continue
    const priced = quote(request)
    if (request.input === null || request.output === null) point.missing++
    else point.total += request.input + request.output
    for (const line of priced.lines) {
      if (line.tokens === null || priced.pending || line.rate === null) continue
      point.usd += Number(BigInt(line.tokens) * BigInt(Math.round(line.rate * 1000000))) / 1e12
    }
  }
  return { step, points: [...points.values()] }
}

export async function report(from: number, to: number) {
  const { requests, turns } = await readUsage(from, to)
  const names = readThreadNames()
  const assigned = await resolveProjects([...new Set([...requests, ...turns].map((row) => row.thread))])
  const all = bucket('all', '全部模型'),
    projects = bucket('projects', '项目')
  const sessions = new Map<string, Session>()
  function sessionBuckets(r: Pick<RequestUsage, 'thread' | 'cwd' | 'time' | 'model'>) {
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
    const model = r.model ?? '未上报'
    return { project, thread, model: child(thread, model, model) }
  }
  for (const r of requests) {
    const q = quote(r)
    const { project, thread, model } = sessionBuckets(r)
    const name = r.model ?? '未上报'
    for (const b of [
      all,
      child(all, name, name),
      project,
      thread,
      model,
    ])
      add(b, r, q)
  }
  for (const turn of turns) {
    const { model } = sessionBuckets(turn)
    model.tpsOutput += turn.output
    model.tpsElapsedMs += turn.elapsedMs
  }
  return {
    total: finish(all),
    projects: finish(projects).children,
    sessions: [...sessions.values()].sort((a, b) => b.latest - a.latest),
    series: usageSeries(requests, from, to),
  }
}
export type Report = Awaited<ReturnType<typeof report>>

export async function sessionReport(from: number, to: number) {
  const [{ projects }, { requests }] = await Promise.all([
    sessionProjects(from, to),
    readUsage(from, to),
  ])
  const byThread = new Map<string, { usage: UsageBucket; models: Map<string, number> }>()
  for (const request of requests) {
    const { thread, model, time } = request
    let entry = byThread.get(thread)
    if (!entry) {
      entry = { usage: usageBucket(), models: new Map() }
      byThread.set(thread, entry)
    }
    add(entry.usage, request, quote(request))
    if (model && time > (entry.models.get(model) ?? -Infinity)) entry.models.set(model, time)
  }
  return {
    projects: projects.map((project) => ({
      ...project,
      sessions: project.sessions.map((session) => {
        const entry = byThread.get(session.id)
        return {
          ...session,
          usage: entry ? summarize(entry.usage) : null,
          models: entry ? [...entry.models].sort((a, b) => b[1] - a[1]).map(([model]) => model) : [],
        }
      }),
    })),
  }
}
export type SessionReport = Awaited<ReturnType<typeof sessionReport>>
