import { createReadStream, existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type RequestUsage = {
  time: number
  thread: string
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
  | { type: 'session_meta'; payload: { cwd: string } }
  | { type: 'turn_context'; payload: { turn_id: string; model: string } }
  | {
      type: 'event_msg'
      payload: {
        type: 'thread_settings_applied'
        thread_id: string
        thread_settings: { service_tier?: string | null }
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
  models: Map<string, string>
  tiers: Map<string, string | null>
  requests: RequestUsage[]
}

const home = process.env.CODEX_HOME ?? join(homedir(), '.codex')
const files = new Map<string, Rollout>()

function readRecord(line: string, rollout: Rollout) {
  if (
    !line.includes('"token_usage_record"') &&
    !line.includes('"turn_context"') &&
    !line.includes('"thread_settings_applied"') &&
    !line.includes('"session_meta"')
  ) return
  const record = JSON.parse(line) as RolloutLine
  switch (record.type) {
    case 'session_meta':
      rollout.cwd = record.payload.cwd
      break
    case 'turn_context': {
      const { turn_id, model } = record.payload
      rollout.models.set(turn_id, model)
      break
    }
    case 'event_msg':
      if (record.payload.type === 'thread_settings_applied') {
        const { thread_id, thread_settings } = record.payload
        rollout.tiers.set(thread_id, thread_settings.service_tier ?? null)
      }
      break
    case 'token_usage_record': {
      const { thread_id, turn_id, response_id, usage } = record.payload
      rollout.requests.push({
        time: Date.parse(record.timestamp),
        thread: thread_id,
        response: response_id,
        cwd: rollout.cwd,
        model: rollout.models.get(turn_id) ?? null,
        input: usage.input_tokens ?? null,
        cached: usage.cached_input_tokens ?? null,
        output: usage.output_tokens ?? null,
        writes: usage.cache_write_input_tokens ?? null,
        tier: rollout.tiers.get(thread_id) ?? null,
      })
      break
    }
  }
}

async function scan() {
  const paths = new Set(globSync(
    ['sessions/**/rollout-*.jsonl', 'archived_sessions/**/rollout-*.jsonl'],
    { cwd: home },
  ))
  for (const file of files.keys()) {
    if (!paths.has(file)) files.delete(file)
  }
  for (const file of paths) {
    const path = join(home, file)
    const info = statSync(path, { throwIfNoEntry: false })
    if (!info) continue
    const previous = files.get(file)
    if (previous?.size === info.size && previous.modified === info.mtimeMs) continue
    const rollout: Rollout =
      previous && previous.created === info.birthtimeMs && previous.size < info.size
        ? previous
        : {
            offset: 0,
            size: 0,
            modified: 0,
            created: info.birthtimeMs,
            cwd: '',
            models: new Map(),
            tiers: new Map(),
            requests: [],
          }
    if (rollout.offset < info.size) {
      const stream = createReadStream(path, {
        start: rollout.offset,
        end: info.size - 1,
        encoding: 'utf8',
      })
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

let scanning: Promise<void> | undefined
export async function readUsage(from: number, to: number) {
  scanning ??= scan().finally(() => { scanning = undefined })
  await scanning
  const seen = new Set<string>()
  const requests: RequestUsage[] = []
  for (const file of files.values()) {
    for (const request of file.requests) {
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
