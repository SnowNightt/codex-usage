import { createReadStream, existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { compose } from 'node:stream'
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
  writes: number | null
  tier: string | null
}

type TokenCounts = {
  input_tokens?: number
  cached_input_tokens?: number
  output_tokens?: number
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
}

const home = process.env.CODEX_HOME ?? join(homedir(), '.codex')
const files = new Map<string, Rollout>()

function addUsage(
  rollout: Rollout,
  timestamp: string,
  thread: string,
  turn: string | null,
  response: string,
  usage: TokenCounts,
) {
  rollout.requests.push({
    time: Date.parse(timestamp),
    thread,
    turn,
    response,
    cwd: rollout.cwd,
    model: turn === null ? null : rollout.models.get(turn) ?? null,
    input: usage.input_tokens ?? null,
    cached: usage.cached_input_tokens ?? null,
    output: usage.output_tokens ?? null,
    writes: usage.cache_write_input_tokens ?? null,
    tier: rollout.tiers.get(thread) ?? null,
  })
}

function readRecord(line: string, rollout: Rollout) {
  if (
    !line.includes('"token_usage_record"') &&
    !line.includes('"token_count"') &&
    !line.includes('"turn_context"') &&
    !line.includes('"thread_settings_applied"') &&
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
        addUsage(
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
      addUsage(rollout, record.timestamp, thread_id, turn_id, response_id, usage)
      break
    }
  }
}

async function scan(from: number) {
  const paths = new Set(globSync(
    [
      'sessions/**/rollout-*.jsonl',
      'sessions/**/rollout-*.jsonl.zst',
      'archived_sessions/**/rollout-*.jsonl',
      'archived_sessions/**/rollout-*.jsonl.zst',
    ],
    { cwd: home },
  ))
  for (const file of files.keys()) {
    if (!paths.has(file)) files.delete(file)
  }
  for (const file of paths) {
    const path = join(home, file)
    const info = statSync(path, { throwIfNoEntry: false })
    if (!info || info.mtimeMs < from) continue
    const previous = files.get(file)
    if (previous?.size === info.size && previous.modified === info.mtimeMs) continue
    const compressed = file.endsWith('.zst')
    const rollout: Rollout =
      !compressed && previous && previous.created === info.birthtimeMs && previous.size < info.size
        ? previous
        : {
            offset: 0,
            size: 0,
            modified: 0,
            created: info.birthtimeMs,
            cwd: '',
            thread: '',
            turn: null,
            models: new Map(),
            tiers: new Map(),
            lastTokenTotal: null,
            lastDetailed: null,
            requests: [],
          }
    if (rollout.offset < info.size) {
      const source = createReadStream(path, {
        start: rollout.offset,
        end: info.size - 1,
      })
      const stream = (compressed ? compose(source, createZstdDecompress()) : source)
        .setEncoding('utf8')
      let tail = ''
      for await (const chunk of stream) {
        const lines = (tail + chunk).split('\n')
        tail = lines.pop()!
        for (const line of lines) {
          readRecord(line, rollout)
          rollout.offset += Buffer.byteLength(line) + 1
        }
      }
    }
    rollout.size = info.size
    rollout.modified = info.mtimeMs
    files.set(file, rollout)
  }
}

let scanning: { from: number; done: Promise<void> } | undefined
export async function readUsage(from: number, to: number, thread?: string) {
  while (scanning && scanning.from > from) await scanning.done
  scanning ??= { from, done: scan(from).finally(() => { scanning = undefined }) }
  await scanning.done
  const seen = new Set<string>()
  const requests: RequestUsage[] = []
  for (const file of files.values()) {
    for (const request of file.requests) {
      if (thread !== undefined && request.thread !== thread) continue
      const id = JSON.stringify([request.thread, request.response])
      if (seen.has(id)) continue
      seen.add(id)
      if (request.time >= from && request.time < to) requests.push(request)
    }
  }
  return requests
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
