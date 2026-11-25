import { basename } from 'node:path'
import { db } from './db.ts'
import { withCodex } from './codex.ts'

const save = db.prepare('INSERT OR REPLACE INTO threads VALUES(?,?,?,?)')
export async function resolveThreads(from: number, to: number) {
  const missing = db
    .prepare(
      'SELECT DISTINCT thread FROM requests LEFT JOIN threads ON thread=threads.id WHERE time>=? AND time<? AND threads.id IS NULL',
    )
    .all(from, to)
  if (!missing.length) return
  await withCodex(async (rpc) => {
    for (const { thread } of missing) {
      try {
        const { thread: t } = await rpc('thread/read', {
          threadId: thread,
          includeTurns: false,
        })
        const project = t.projectId ?? t.cwd
        const label = t.projectId
          ? (await rpc('project/read', { projectId: t.projectId })).project.name
          : basename(t.cwd)
        save.run(thread, t.name || t.id, project, label)
      } catch (error) {
        console.error('会话归属尚未取得', thread, String(error))
      }
    }
  })
}
