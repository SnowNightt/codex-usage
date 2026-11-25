import { createServer } from 'node:http'
import { gunzipSync } from 'node:zlib'
import { ingest, type Export } from './ingest.ts'
import { collection, port } from './db.ts'
import { logsMessage } from './protocol.ts'

const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.end('codex-usage')
    return
  }
  if (req.method !== 'POST' || req.url !== '/v1/logs') {
    res.writeHead(404).end()
    return
  }
  if (
    !['application/json', 'application/x-protobuf'].includes(
      req.headers['content-type']?.split(';')[0] ?? '',
    )
  ) {
    res.writeHead(415).end()
    return
  }
  if (!collection()?.enabled) {
    res.writeHead(503).end()
    return
  }
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const payload = Buffer.concat(chunks)
    const body =
      req.headers['content-encoding'] === 'gzip' ? gunzipSync(payload) : payload
    const json = req.headers['content-type']?.startsWith('application/json')
    const batch = json
      ? JSON.parse(body.toString())
      : logsMessage.toObject(logsMessage.decode(body), { longs: String })
    ingest(batch as Export)
    res
      .writeHead(200, {
        'Content-Type': json ? 'application/json' : 'application/x-protobuf',
      })
      .end(json ? '{}' : Buffer.alloc(0))
  } catch (error) {
    console.error(error)
    res.writeHead(400).end()
  }
})
server.listen(port, '127.0.0.1', () => process.send?.('ready'))
setInterval(() => {
  if (!collection()?.enabled) server.close(() => process.exit(0))
}, 1000).unref()
