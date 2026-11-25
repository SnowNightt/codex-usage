import { fork } from 'node:child_process'
import { join } from 'node:path'
import { collection, db, endpoint } from './db.ts'
import { withCodex } from './codex.ts'

export async function startReceiver() {
  if (!collection()?.enabled) return
  const url = new URL('/health', endpoint)
  const active = await fetch(url).catch(() => null)
  if (active && (await active.text()) === 'codex-usage') return
  await new Promise<void>((resolve, reject) => {
    const child = fork(join(import.meta.dirname, 'collector.ts'), [], {
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    child.once('error', reject)
    child.once('exit', async () => {
      const health = await fetch(url).catch(() => null)
      if (health && (await health.text()) === 'codex-usage') resolve()
      else reject(new Error('本机接收器启动失败，请检查端口 ' + url.port))
    })
    child.once('message', () => {
      child.disconnect()
      child.unref()
      resolve()
    })
  })
}
export async function setCollection(enable: boolean) {
  return withCodex(async (rpc) => {
    const config = await rpc('config/read', { includeLayers: true })
    const user = config.layers.find((l: any) => l.name.type === 'user')
    const exporter = config.config.otel?.exporter ?? user?.config.otel?.exporter
    if (
      exporter &&
      exporter !== 'none' &&
      exporter['otlp-http']?.endpoint !== endpoint
    )
      throw new Error('Codex 已配置其他遥测接收器，请先处理现有配置。')
    if (enable) {
      const previous = collection()
      db.prepare(
        'INSERT INTO collection VALUES(1,?,1) ON CONFLICT(singleton) DO UPDATE SET enabled=1',
      ).run(Date.now())
      try {
        await startReceiver()
        await writeExporter()
      } catch (e) {
        if (!previous) db.exec('DELETE FROM collection')
        else db.prepare('UPDATE collection SET enabled=?').run(previous.enabled)
        throw e
      }
    } else {
      await writeExporter()
      db.exec('UPDATE collection SET enabled=0')
    }
    async function writeExporter() {
      const value = enable
        ? { 'otlp-http': { endpoint, protocol: 'binary' } }
        : 'none'
      await rpc('config/batchWrite', {
        expectedVersion: user?.version,
        edits: [{ keyPath: 'otel.exporter', mergeStrategy: 'replace', value }],
      })
    }
    return '请重启 Codex，使遥测配置生效。'
  })
}
export function clearUsage() {
  db.exec(
    'BEGIN IMMEDIATE; DELETE FROM requests; DELETE FROM threads; UPDATE collection SET started=unixepoch()*1000; COMMIT',
  )
}
