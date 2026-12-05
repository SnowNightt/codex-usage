import { createReadStream, existsSync, globSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream'
import { deserialize, serialize } from 'node:v8'
import { createZstdDecompress } from 'node:zlib'

export type RequestUsage = {
  time: number
  thread: string
  turn: string | null
  response: string
  cwd: string
  model: string | null
  input: number | null
  cached: number | null
  output: number | null
  total: number | null
  writes: number | null
  tier: string | null
}

type TurnTiming = { time: number; elapsedMs: number }
type ModelTurn = TurnTiming & { thread: string; cwd: string; model: string }

type TokenCounts = {
  input_tokens?: number
  cached_input_tokens?: number
  output_tokens?: number
  total_tokens?: number
  cache_write_input_tokens?: number
}
type RolloutLine =
  | { type: 'session_meta'; payload: { id: string; cwd: string } }
  | { type: 'turn_context'; payload: { turn_id: string; model: string } }
  | {
      type: 'event_msg'
      timestamp: string
      payload:
        | {
            type: 'thread_settings_applied'
            thread_id: string
            thread_settings: { service_tier?: string | null }
          }
        | {
            type: 'token_count'
            info?: {
              total_token_usage: { total_tokens: number }
              last_token_usage?: TokenCounts
            } | null
          }
        | {
            type: 'task_complete'
            turn_id: string
            duration_ms?: number | null
            time_to_first_token_ms?: number | null
          }
    }
  | {
      type: 'token_usage_record'
      timestamp: string
      payload: { thread_id: string; turn_id: string; response_id: string; usage: TokenCounts }
    }

type Rollout = {
  offset: number
  size: number
  modified: number
  created: number
  cwd: string
  thread: string
  turn: string | null
  models: Map<string, string>
  tiers: Map<string, string | null>
  lastTokenTotal: number | null
  lastDetailed: { turn: string; usage: TokenCounts } | null
  requests: RequestUsage[]
  completedTurns: Map<string, TurnTiming>
  activity: number[]
}

export const home = process.env.CODEX_HOME ?? join(homedir(), '.codex')
const files = new Map<string, Rollout>()

function openRolloutIndex() {
  const directory = join(home, 'codex-usage')
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(join(directory, 'rollouts-v2.sqlite'), { timeout: 5000 })
  db.exec('CREATE TABLE IF NOT EXISTS rollouts (path TEXT PRIMARY KEY, state BLOB NOT NULL)')
  return {
    paths: db.prepare('SELECT path FROM rollouts'),
    load: db.prepare('SELECT state FROM rollouts WHERE path = ?'),
    save: db.prepare('INSERT OR REPLACE INTO rollouts (path, state) VALUES (?, ?)'),
    remove: db.prepare('DELETE FROM rollouts WHERE path = ?'),
  }
}

let rolloutIndex: ReturnType<typeof openRolloutIndex> | undefined

function emptyRollout(created: number): Rollout {
  return {
    offset: 0,
    size: 0,
    modified: 0,
    created,
    cwd: '',
    thread: '',
    turn: null,
    models: new Map(),
    tiers: new Map(),
    lastTokenTotal: null,
    lastDetailed: null,
    requests: [],
    completedTurns: new Map(),
    activity: [],
  }
}

function requestUsage(
  rollout: Rollout,
  timestamp: string,
  thread: string,
  turn: string | null,
  response: string,
  usage: TokenCounts,
) {
  return {
    time: Date.parse(timestamp),
    thread,
    turn,
    response,
    cwd: rollout.cwd,
    model: turn === null ? null : rollout.models.get(turn) ?? null,
    input: usage.input_tokens ?? null,
    cached: usage.cached_input_tokens ?? null,
    output: usage.output_tokens ?? null,
    total: usage.total_tokens ?? null,
    writes: usage.cache_write_input_tokens ?? null,
    tier: rollout.tiers.get(thread) ?? null,
  } satisfies RequestUsage
}

function readRecord(line: string, rollout: Rollout): RequestUsage | undefined {
  if (
    !line.includes('"token_usage_record"') &&
    !line.includes('"token_count"') &&
    !line.includes('"turn_context"') &&
    !line.includes('"thread_settings_applied"') &&
    !line.includes('"task_complete"') &&
    !line.includes('"session_meta"')
  ) return
  const record = JSON.parse(line) as RolloutLine
  switch (record.type) {
    case 'session_meta':
      rollout.cwd = record.payload.cwd
      rollout.thread = record.payload.id
      break
    case 'turn_context': {
      const { turn_id, model } = record.payload
      rollout.turn = turn_id
      rollout.models.set(turn_id, model)
      break
    }
    case 'event_msg':
      if (record.payload.type === 'task_complete') {
        const { turn_id, duration_ms, time_to_first_token_ms } = record.payload
        if (duration_ms != null && time_to_first_token_ms != null && duration_ms > time_to_first_token_ms) {
          rollout.completedTurns.set(turn_id, {
            time: Date.parse(record.timestamp),
            elapsedMs: duration_ms - time_to_first_token_ms,
          })
        }
      }
      if (record.payload.type === 'thread_settings_applied') {
        const { thread_id, thread_settings } = record.payload
        rollout.tiers.set(thread_id, thread_settings.service_tier ?? null)
      }
      if (record.payload.type === 'token_count') {
        const { info } = record.payload
        if (!info?.last_token_usage) break
        const total = info.total_token_usage.total_tokens
        // Rate-limit updates can repeat the last usage without advancing the total.
        if (total === rollout.lastTokenTotal) break
        rollout.lastTokenTotal = total
        const usage = info.last_token_usage
        const detailed = rollout.lastDetailed
        rollout.lastDetailed = null
        if (
          detailed?.turn === rollout.turn &&
          detailed.usage.input_tokens === usage.input_tokens &&
          detailed.usage.cached_input_tokens === usage.cached_input_tokens &&
          detailed.usage.output_tokens === usage.output_tokens &&
          detailed.usage.cache_write_input_tokens === usage.cache_write_input_tokens
        ) break
        return requestUsage(
          rollout,
          record.timestamp,
          rollout.thread,
          rollout.turn,
          `token_count:${record.timestamp}:${total}`,
          usage,
        )
      }
      break
    case 'token_usage_record': {
      const { thread_id, turn_id, response_id, usage } = record.payload
      rollout.lastDetailed = { turn: turn_id, usage }
      return requestUsage(rollout, record.timestamp, thread_id, turn_id, response_id, usage)
    }
  }
}

export function usageReader() {
  const rollout = emptyRollout(0)
  return (line: string) => readRecord(line, rollout)
}

function rolloutPaths() {
  return globSync(
    [
      'sessions/**/rollout-*.jsonl',
      'sessions/**/rollout-*.jsonl.zst',
      'archived_sessions/**/rollout-*.jsonl',
      'archived_sessions/**/rollout-*.jsonl.zst',
    ],
    { cwd: home },
  )
}

async function* rolloutLines(file: string, start: number, end?: number) {
  const source = createReadStream(join(home, file), { start, end })
  const decompressor = file.endsWith('.zst') ? createZstdDecompress() : undefined
  if (decompressor) pipeline(source, decompressor, () => {})
  const stream = (decompressor ?? source).setEncoding('utf8')
  let tail = ''
  for await (const chunk of stream) {
    const lines = (tail + chunk).split('\n')
    tail = lines.pop()!
    yield* lines
  }
}

type HistoryBase = { thread_id: string; end_ordinal_exclusive: number }
type SessionMeta = { type: 'session_meta'; payload: { history_base?: HistoryBase } }

export async function* readSessionLines(thread: string) {
  const paths = rolloutPaths()
  async function* read(id: string, limit: number): AsyncGenerator<string> {
    const candidates = paths.filter((file) => file.endsWith(`-${id}.jsonl`) || file.endsWith(`-${id}.jsonl.zst`))
    const file = candidates.find((file) => file.startsWith('sessions')) ?? candidates[0]
    if (!file) return
    let ordinal = 0
    for await (const line of rolloutLines(file, 0)) {
      if (ordinal === limit) break
      if (ordinal++ === 0) {
        const meta = JSON.parse(line) as SessionMeta
        const base = meta.type === 'session_meta' && meta.payload.history_base
        if (base) yield* read(base.thread_id, base.end_ordinal_exclusive)
      }
      yield line
    }
  }
  yield* read(thread, Infinity)
}

async function scan(from: number, inventory: boolean) {
  const paths = new Set(rolloutPaths())
  const index = rolloutIndex ??= openRolloutIndex()
  for (const file of files.keys()) {
    if (!paths.has(file)) files.delete(file)
  }
  for (const { path } of index.paths.all() as { path: string }[]) {
    if (!paths.has(path)) index.remove.run(path)
  }
  function remember(file: string, rollout: Rollout) {
    index.save.run(file, serialize(rollout))
    files.set(file, rollout)
  }
  for (const file of paths) {
    const path = join(home, file)
    const info = statSync(path, { throwIfNoEntry: false })
    if (!info || (info.mtimeMs < from && !inventory)) continue
    let previous = files.get(file)
    if (!previous) {
      const entry = index.load.get(file) as { state: Uint8Array } | undefined
      if (entry) {
        previous = deserialize(entry.state) as Rollout
        files.set(file, previous)
      }
    }
    if (info.mtimeMs < from) {
      if (previous?.created !== info.birthtimeMs) {
        const rollout = emptyRollout(info.birthtimeMs)
        for await (const line of rolloutLines(file, 0)) {
          readRecord(line, rollout)
          break
        }
        remember(file, rollout)
      }
      continue
    }
    if (previous?.created === info.birthtimeMs && previous.size === info.size && previous.modified === info.mtimeMs) continue
    const compressed = file.endsWith('.zst')
    const rollout: Rollout =
      !compressed && previous && previous.created === info.birthtimeMs && previous.size < info.size
        ? previous
        : emptyRollout(info.birthtimeMs)
    if (rollout.offset < info.size) {
      for await (const line of rolloutLines(file, rollout.offset, info.size - 1)) {
        const usage = readRecord(line, rollout)
        if (usage) rollout.requests.push(usage)
        const timestamp = line.match(/"timestamp"\s*:\s*"([^"]+)"/)
        if (timestamp) rollout.activity.push(Date.parse(timestamp[1]))
        rollout.offset += Buffer.byteLength(line) + 1
      }
    }
    rollout.size = info.size
    rollout.modified = info.mtimeMs
    remember(file, rollout)
  }
}

let scanning: { from: number; inventory: boolean; done: Promise<void> } | undefined
async function scanRollouts(from: number, inventory: boolean) {
  while (scanning && (scanning.from > from || (inventory && !scanning.inventory))) await scanning.done
  scanning ??= { from, inventory, done: scan(from, inventory).finally(() => { scanning = undefined }) }
  await scanning.done
}

export async function readUsage(from: number, to: number) {
  await scanRollouts(from, false)
  const seen = new Set<string>()
  const requests: RequestUsage[] = []
  const turnsByThread = new Map<string, Map<string, ModelTurn>>()
  for (const { thread, cwd, models, completedTurns } of files.values()) {
    for (const [id, timing] of completedTurns) {
      const model = models.get(id)
      if (!model || timing.time < from || timing.time >= to) continue
      if (!turnsByThread.has(thread)) turnsByThread.set(thread, new Map())
      turnsByThread.get(thread)!.set(id, { ...timing, thread, cwd, model })
    }
  }
  const outputByTurn = new Map<ModelTurn, number | null>()
  for (const file of files.values()) {
    for (const request of file.requests) {
      const id = JSON.stringify([request.thread, request.response])
      if (seen.has(id)) continue
      seen.add(id)
      if (request.time >= from && request.time < to) requests.push(request)
      const turn = request.turn === null ? undefined : turnsByThread.get(request.thread)?.get(request.turn)
      if (turn) {
        const output = outputByTurn.get(turn)
        outputByTurn.set(turn, output === null || request.output === null ? null : (output ?? 0) + request.output)
      }
    }
  }
  const turns = [...outputByTurn].flatMap(([turn, output]) => output === null ? [] : [{ ...turn, output }])
  return { requests, turns }
}

export async function readSessionActivity(from: number, to: number) {
  await scanRollouts(from, true)
  const sessions = new Map<string, { id: string; cwd: string; latest: number | null }>()
  for (const { thread, cwd, activity } of files.values()) {
    if (!thread) continue
    const session = sessions.get(thread) ?? { id: thread, cwd, latest: null }
    for (const time of activity) {
      if (time >= from && time < to && (session.latest === null || time > session.latest)) {
        session.latest = time
      }
    }
    sessions.set(thread, session)
  }
  return [...sessions.values()]
}

export function readThreadNames() {
  const index = join(home, 'session_index.jsonl')
  const names = new Map<string, string>()
  if (existsSync(index)) {
    const text = readFileSync(index, 'utf8')
    for (const line of text.slice(0, text.lastIndexOf('\n') + 1).split('\n')) {
      if (!line) continue
      const entry = JSON.parse(line) as { id: string; thread_name: string }
      names.set(entry.id, entry.thread_name)
    }
  }
  return names
}
