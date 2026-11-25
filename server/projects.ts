import { withCodex } from './codex.ts'

export async function resolveProjects(threads: string[]) {
  const projects = new Map<string, { id: string; name: string }>()
  if (!threads.length) return projects
  return withCodex(async (rpc) => {
    const assignments = new Map<string, string>()
    for (let start = 0; start < threads.length; start += 100) {
      const includedThreadIds = threads.slice(start, start + 100)
      const pages = await Promise.all([false, true].map((archived) =>
        rpc('thread/list', { includedThreadIds, archived, limit: 100 }),
      ))
      for (const page of pages) {
        for (const thread of page.data) {
          if (thread.projectId) assignments.set(thread.id, thread.projectId)
        }
      }
    }
    const labels = new Map(await Promise.all(
      [...new Set(assignments.values())].map(async (id) => {
        const { project } = await rpc('project/read', { projectId: id })
        return [id, project.name as string] as const
      }),
    ))
    for (const [thread, id] of assignments) {
      projects.set(thread, { id, name: labels.get(id)! })
    }
    return projects
  })
}
