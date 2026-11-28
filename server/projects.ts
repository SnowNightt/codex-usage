import { withCodex } from './codex.ts'
import { basename } from 'node:path'
import { readSessionActivity, readThreadNames } from './rollout.ts'

type Project = { id: string; name: string }
type Rpc = Parameters<Parameters<typeof withCodex>[0]>[0]

async function readAssignments(rpc: Rpc, threads: string[]) {
  const assignments = new Map<string, string>()
  for (let start = 0; start < threads.length; start += 100) {
    const includedThreadIds = threads.slice(start, start + 100)
    const pages = await Promise.all([false, true].map((archived) =>
      rpc('thread/list', { includedThreadIds, archived, limit: 100, modelProviders: [] }),
    ))
    for (const page of pages) {
      for (const thread of page.data) {
        if (thread.projectId) assignments.set(thread.id, thread.projectId)
      }
    }
  }
  return assignments
}

function directoryProject(cwd: string): Project {
  return { id: cwd, name: basename(cwd) || cwd || '项目未上报' }
}

export async function resolveProjects(threads: string[]) {
  const projects = new Map<string, { id: string; name: string }>()
  if (!threads.length) return projects
  return withCodex(async (rpc) => {
    const assignments = await readAssignments(rpc, threads)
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

async function readProjects(rpc: Rpc) {
  const projects: Project[] = []
  let cursor: string | null = null
  do {
    const page: { data: Project[]; nextCursor: string | null } =
      await rpc('project/list', { cursor, limit: 100 })
    projects.push(...page.data)
    cursor = page.nextCursor
  } while (cursor !== null)
  return projects
}

export type SessionProject = Project & {
  sessions: { id: string; name: string; latest: number }[]
}

export async function sessionProjects(from: number, to: number) {
  const sessions = await readSessionActivity(from, to)
  const names = readThreadNames()
  const [projects, assignments] = await withCodex((rpc) => Promise.all([
    readProjects(rpc),
    readAssignments(rpc, sessions.map(({ id }) => id)),
  ]))
  const groups = new Map<string, SessionProject>(
    projects.map(({ id, name }) => [id, { id, name, sessions: [] }]),
  )
  for (const session of sessions) {
    const assigned = assignments.get(session.id)
    const project = assigned === undefined ? directoryProject(session.cwd) : groups.get(assigned)!
    const group = groups.get(project.id) ?? { ...project, sessions: [] }
    groups.set(group.id, group)
    if (session.latest !== null) {
      group.sessions.push({ id: session.id, name: names.get(session.id) ?? session.id, latest: session.latest })
    }
  }
  for (const project of groups.values()) project.sessions.sort((a, b) => b.latest - a.latest)
  return { projects: [...groups.values()].filter((project) => project.sessions.length > 0) }
}
