import { createHash } from 'node:crypto'
import { db } from './db.ts'

type Attribute = {
  key: string
  value: {
    stringValue?: string
    intValue?: string
    boolValue?: boolean
    doubleValue?: number
  }
}
type Log = {
  timeUnixNano?: string
  observedTimeUnixNano?: string
  eventName?: string
  attributes?: Attribute[]
}
export type Export = {
  resourceLogs?: {
    resource?: { attributes?: Attribute[] }
    scopeLogs?: { logRecords?: Log[] }[]
  }[]
}
function fields(attrs: Attribute[] = []) {
  return Object.fromEntries(
    attrs.map(({ key, value }) => [
      key,
      value.stringValue ??
        value.intValue ??
        value.boolValue ??
        value.doubleValue,
    ]),
  )
}
const insert = db.prepare(
  'INSERT INTO requests VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
)
function count(value: unknown) {
  return value == null ? null : Number(value)
}

export function ingest(batch: Export) {
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const resource of batch.resourceLogs ?? []) {
      const common = fields(resource.resource?.attributes)
      for (const scope of resource.scopeLogs ?? [])
        for (const log of scope.logRecords ?? []) {
          const a = { ...common, ...fields(log.attributes) }
          const event = a['event.name'] ?? log.eventName
          if (
            !['codex.sse_event', 'codex.websocket_event'].includes(
              String(event),
            ) ||
            a['event.kind'] !== 'response.completed' ||
            a['error.message']
          )
            continue
          const thread = a['conversation.id']
          const nanos = log.timeUnixNano ?? log.observedTimeUnixNano
          if (typeof thread !== 'string' || !nanos) continue
          const input = count(a.input_token_count),
            output = count(a.output_token_count)
          if (input === null && output === null) continue
          if (a.prewarm === true || (input === 0 && output === 0)) continue
          const id = createHash('sha256')
            .update(
              JSON.stringify([
                thread,
                a.response_id ?? [nanos, event, a.model, input, output],
              ]),
            )
            .digest('hex')
          insert.run(
            id,
            a['event.timestamp']
              ? Date.parse(String(a['event.timestamp']))
              : Number(BigInt(nanos) / 1000000n),
            thread,
            a.model == null ? null : String(a.model),
            input,
            count(a.cached_token_count),
            output,
            count(a.cache_write_token_count),
            a.prompt_cache_retention == null
              ? null
              : String(a.prompt_cache_retention),
            a.service_tier == null ? null : String(a.service_tier),
            null,
          )
        }
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
