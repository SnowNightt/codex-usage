import { randomUUID } from 'node:crypto'
import { readSessionLines, usageReader, type RequestUsage } from './rollout.ts'

export type ContentKind = 'system' | 'user' | 'injection' | 'skill' | 'tool' | 'result' | 'assistant' | 'toolDefinition' | 'context'
type ToolParameter = {
  type?: string | string[]
  description?: string
  items?: { type?: string }
}
export type Tool = { name: string; description: string } & (
  | { type: 'function'; parameters: { properties?: Record<string, ToolParameter>; required?: string[] } }
  | { type: 'custom'; format: { type: 'text' } | { type: 'grammar'; syntax: string; definition: string } }
)
export type ToolDefinition = Tool | { type: 'namespace'; name: string; description: string; tools: Tool[] }
export type ActionDetail = { detail: string } | { definitions: ToolDefinition[] }
type Action = {
  kind: ContentKind | 'file'
  title: string
  detail: string
  definitions?: ToolDefinition[]
  time: number
}
export type ActionSummary = Omit<Action, 'detail' | 'definitions'> & { preview: string; expandable: boolean }
type Estimate = Partial<Record<ContentKind, number>>
export type TimelineStep = {
  time: number
  model: string | null
  total: number | null
  hit: number | null
  actions: number[]
  read: number[]
  history: [start: number, end: number]
  incremental: Estimate
  full: Estimate
}
type Turn = { time: number; steps: TimelineStep[]; actions: number[] }

type Content = { type: string; text?: string; local_image?: { path: string } }
type Message = {
  type: 'message'
  role: string
  content: Content[]
  internal_chat_message_metadata_passthrough?: { turn_id?: string; content_item_kinds?: string[] }
}
type ToolCall = {
  type: 'function_call' | 'custom_tool_call' | 'local_shell_call'
  id?: string
  call_id?: string
  namespace?: string
  name?: string
  arguments?: string
  input?: string
  action?: { command: string[] }
}
type ToolOutput = {
  type: 'function_call_output' | 'custom_tool_call_output'
  call_id?: string
  name?: string
  output: unknown
}
type ResponseItem = Message | ToolCall | ToolOutput
  | { type: 'reasoning' }
  | { type: 'additional_tools'; tools: ToolDefinition[] }
  | { type: 'web_search_call'; action: unknown }
type FileChange =
  | { type: 'add' | 'delete'; content: string }
  | { type: 'update'; unified_diff: string; move_path: string | null }
type CompletedItem =
  | { type: 'UserMessage' | 'AgentMessage'; id: string; content: Content[] }
  | { type: 'CommandExecution'; id: string; command: string[]; aggregated_output?: string; exit_code?: number | null }
  | { type: 'FileChange'; id: string; changes: Record<string, FileChange> }
  | { type: 'McpToolCall'; id: string; server: string; tool: string; arguments: unknown; result?: unknown; error?: unknown }
  | { type: 'DynamicToolCall'; id: string; tool: string; arguments: unknown; content_items?: unknown }
type LogEvent =
  | { type: 'task_started' | 'task_complete' | 'turn_aborted'; turn_id: string }
  | { type: 'user_message' | 'agent_message'; message: string }
  | { type: 'item_completed'; turn_id: string; item: CompletedItem; started_at_ms?: number; completed_at_ms?: number }
type RecordLine =
  | { type: 'session_meta'; timestamp: string; payload: { base_instructions?: { text: string } } }
  | { type: 'response_item'; timestamp: string; payload: ResponseItem }
  | { type: 'event_msg'; timestamp: string; payload: LogEvent }
  | { type: 'turn_context'; timestamp: string; payload: { turn_id: string; model: string } }
  | { type: 'compacted'; timestamp: string; payload: { message: string; replacement_history?: ResponseItem[] } }

type ActionEvent = {
  type: 'input' | 'output' | 'operation'
  action: Action
  call?: string
  mirror?: string
  native?: boolean
}
type Event =
  | ActionEvent
  | { type: 'turn'; id: string; time: number; model?: string }
  | { type: 'end' }
  | { type: 'reasoning' }
  | { type: 'usage'; usage: RequestUsage }
  | { type: 'compacted'; replacement: Action[]; summarized: boolean }

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.every((item) => typeof item?.text === 'string')) {
    return value.map((item) => item.text).join('\n')
  }
  return JSON.stringify(value, null, 2) ?? ''
}

function messageText(part: Content) {
  if (part.text !== undefined) return part.text
  if (part.local_image) return part.local_image.path
  if (part.type === 'input_image' || part.type === 'image' || part.type === 'local_image') return '图片'
  return text(part)
}

function inputCategory(role: string, source: string | undefined, detail: string): Pick<Action, 'kind' | 'title'> {
  if (source === 'model.base_instructions' || role === 'system') return { kind: 'system', title: '基础指令' }
  if (source === 'tools.deferred_namespaces') return { kind: 'toolDefinition', title: '延迟加载的工具' }
  if (source === 'skills.instructions' || source === 'host_skills.instructions') return { kind: 'skill', title: '技能目录' }

  const unmarked = !source || source === 'unknown'
  if (unmarked || source === 'skills.selected_skill_instructions') {
    const name = detail.match(/^\s*<skill>\s*<name>([^<]+)<\/name>/)?.[1]
    if (name || source === 'skills.selected_skill_instructions') {
      return { kind: 'skill', title: name ?? detail.match(/^name:\s*(.+)$/m)?.[1] ?? 'Skill' }
    }
  }
  if (unmarked) {
    if (/^\s*<skills_instructions>/.test(detail)) return { kind: 'skill', title: '技能目录' }
    if (/^\s*(?:# AGENTS\.md\b|<environment_context>|<permissions instructions>|<app-context>|<collaboration_mode>|<multi_agent_(?:mode|role)>|<recommended_plugins>|<codex_apps_client_time_context>)/.test(detail)) {
      return { kind: 'injection', title: '' }
    }
  } else if (/^(?:agents_md|environments|permissions|multi_agent|collaboration_mode|plugins|additional_content)\./.test(source) || source === 'generic.developer_instructions') {
    return { kind: 'injection', title: '' }
  }
  const user = role === 'user' && (unmarked || source.startsWith('user.'))
  return { kind: user ? 'user' : 'context', title: '' }
}

function messageEvents(item: Message, time: number, baseText?: string): ActionEvent[] {
  const kinds = item.internal_chat_message_metadata_passthrough?.content_item_kinds
  return item.content.flatMap<ActionEvent>((part, index) => {
    const detail = messageText(part)
    if (!detail) return []
    if (item.role === 'assistant') {
      return [{ type: 'output', action: { kind: 'assistant', title: '', detail, time } }]
    }
    let source = kinds?.[index]
    if (item.role === 'developer' && (!source || source === 'unknown') && detail === baseText) {
      source = 'model.base_instructions'
    }
    return [{ type: 'input', action: { ...inputCategory(item.role, source, detail), detail, time } }]
  })
}

function responseEvents(item: ResponseItem, time: number, baseText?: string): ActionEvent[] {
  switch (item.type) {
    case 'message':
      return messageEvents(item, time, baseText)
    case 'function_call':
    case 'custom_tool_call':
    case 'local_shell_call': {
      const title = item.action?.command.join(' ') ?? [item.namespace, item.name].filter(Boolean).join('.')
      const detail = item.arguments ?? item.input ?? title
      return [{ type: 'output', call: item.call_id ?? item.id, action: { kind: 'tool', title, detail, time } }]
    }
    case 'function_call_output':
    case 'custom_tool_call_output':
      return [{
        type: 'input', call: item.call_id,
        action: { kind: 'result', title: item.name ?? '', detail: text(item.output), time },
      }]
    case 'additional_tools':
      return [{ type: 'input', action: {
        kind: 'toolDefinition', title: '可用工具', detail: text(item.tools), definitions: item.tools, time,
      } }]
    case 'web_search_call':
      return [{ type: 'output', action: { kind: 'tool', title: '网页搜索', detail: text(item.action), time } }]
    default:
      return []
  }
}

function completedEvents(event: Extract<LogEvent, { type: 'item_completed' }>, time: number): ActionEvent[] {
  const { item } = event
  const start = event.started_at_ms ?? time
  const end = event.completed_at_ms ?? time
  switch (item.type) {
    case 'UserMessage':
    case 'AgentMessage': {
      const user = item.type === 'UserMessage'
      const detail = item.content.map(messageText).join('\n')
      return [{ type: user ? 'input' : 'output', mirror: detail, action: {
        kind: user ? 'user' : 'assistant', title: '', detail, time: end,
      } }]
    }
    case 'CommandExecution': {
      const command = item.command.join(' ')
      const exit = item.exit_code == null ? '' : '退出码 ' + item.exit_code
      return [
        { type: 'operation', action: { kind: 'tool', title: command, detail: command, time: start } },
        ...(exit || item.aggregated_output ? [{
          type: 'operation', action: { kind: 'result', title: exit, detail: item.aggregated_output ?? '', time: end },
        }] satisfies ActionEvent[] : []),
      ]
    }
    case 'FileChange':
      return Object.entries(item.changes).map(([path, edit]) => ({
        type: 'operation',
        action: {
          kind: 'file',
          title: edit.type === 'update' && edit.move_path ? path + ' → ' + edit.move_path : path,
          detail: edit.type === 'update' ? edit.unified_diff : edit.content,
          time: end,
        },
      }))
    case 'McpToolCall':
    case 'DynamicToolCall': {
      const title = item.type === 'McpToolCall' ? item.server + ' · ' + item.tool : item.tool
      const result = item.type === 'McpToolCall' ? item.result ?? item.error : item.content_items
      return [
        { type: 'operation', native: true, call: item.id, action: { kind: 'tool', title, detail: text(item.arguments), time: start } },
        ...(result == null ? [] : [{
          type: 'operation', native: true, call: item.id,
          action: { kind: 'result', title, detail: text(result), time: end },
        }] satisfies ActionEvent[]),
      ]
    }
    default:
      return []
  }
}

async function readEvents(thread: string) {
  const events: Event[] = []
  const rawMessages = new Set<string>()
  const rawCalls = new Set<string>()
  const seenRequests = new Set<string>()
  const usageFrom = usageReader()
  let current = ''
  let baseInstructions: ActionEvent | undefined
  let instructionsInHistory = false

  function append(event: ActionEvent, turn: string) {
    const { action } = event
    if (event.mirror !== undefined || action.kind === 'user' || action.kind === 'assistant') {
      const key = JSON.stringify([turn, action.kind, action.detail])
      if (event.mirror !== undefined) event.mirror = key
      else rawMessages.add(key)
    }
    if (event.call && !event.native) rawCalls.add(event.call)
    events.push(event)
  }

  for await (const line of readSessionLines(thread)) {
    const record = JSON.parse(line) as RecordLine
    const time = Date.parse(record.timestamp)
    const usage = usageFrom(line)
    if (usage) {
      const key = JSON.stringify([usage.thread, usage.response])
      if (!seenRequests.has(key)) {
        seenRequests.add(key)
        events.push({ type: 'usage', usage })
      }
    }
    switch (record.type) {
      case 'session_meta': {
        const detail = record.payload.base_instructions?.text
        if (detail && !baseInstructions) {
          baseInstructions = { type: 'input', action: { kind: 'system', title: '基础指令', detail, time } }
        }
        break
      }
      case 'turn_context':
        current = record.payload.turn_id
        events.push({ type: 'turn', id: current, time, model: record.payload.model })
        break
      case 'response_item': {
        const item = record.payload
        if (item.type === 'reasoning') events.push({ type: 'reasoning' })
        const metadata = item.type === 'message' ? item.internal_chat_message_metadata_passthrough : undefined
        if (metadata?.content_item_kinds?.includes('model.base_instructions')) instructionsInHistory = true
        const turn = metadata?.turn_id || current
        if (item.type === 'message' && item.role === 'user') {
          rawMessages.add(JSON.stringify([turn, 'user', item.content.map(messageText).join('\n')]))
        }
        for (const event of responseEvents(item, time, baseInstructions?.action.detail)) {
          if (event.action.kind === 'system' && event.action.detail === baseInstructions?.action.detail) instructionsInHistory = true
          append(event, turn)
        }
        break
      }
      case 'event_msg': {
        const event = record.payload
        switch (event.type) {
          case 'task_started':
            current = event.turn_id
            events.push({ type: 'turn', id: current, time })
            break
          case 'task_complete':
          case 'turn_aborted':
            events.push({ type: 'end' })
            break
          case 'item_completed':
            for (const item of completedEvents(event, time)) append(item, event.turn_id)
            break
          case 'user_message':
          case 'agent_message': {
            const user = event.type === 'user_message'
            append({ type: user ? 'input' : 'output', mirror: event.message, action: {
              kind: user ? 'user' : 'assistant', title: '', detail: event.message, time,
            } }, current)
            break
          }
        }
        break
      }
      case 'compacted': {
        const { replacement_history, message } = record.payload
        events.push({ type: 'compacted', summarized: !replacement_history, replacement: replacement_history
          ? replacement_history.flatMap((item) => responseEvents(item, time, baseInstructions?.action.detail).map((event) => event.action))
          : [{ kind: 'context', title: '上下文摘要', detail: message, time }],
        })
        break
      }
    }
  }
  if (baseInstructions && !instructionsInHistory) events.unshift(baseInstructions)
  const shownMirrors = new Set<string>()
  return events.filter((event) => {
    if (!('action' in event)) return true
    if (event.native && event.call && rawCalls.has(event.call)) return false
    const { mirror } = event
    if (mirror === undefined) return true
    if (rawMessages.has(mirror) || shownMirrors.has(mirror)) return false
    shownMirrors.add(mirror)
    return true
  })
}

async function sessionTimeline(thread: string) {
  const items: Action[] = []
  const history: number[] = []
  const turns: Turn[] = []
  const calls = new Map<string, { title: string; actions: number[] }>()
  let base = 0
  let historical: Estimate = {}
  let pending: number[] = []
  let operations: number[] = []
  let turn: Turn | undefined
  let turnId: string | null = null
  let model: string | null = null
  let draft: { inputs: number[]; outputs: number[]; actions: number[] } | undefined

  function add(action: Action) {
    return items.push(action) - 1
  }

  function sum(estimate: Estimate, ids: number[]) {
    for (const id of ids) {
      const { kind, title, detail } = items[id]
      if (kind === 'file') continue
      const content = kind === 'tool' && title !== detail ? title + '\n' + detail : detail
      const tokens = Math.ceil(Buffer.byteLength(content) / 4)
      if (tokens) estimate[kind] = (estimate[kind] ?? 0) + tokens
    }
    return estimate
  }

  function openTurn(time: number) {
    if (!turn) {
      turn = { time, steps: [], actions: [] }
      turns.push(turn)
    }
    if (!turn.time && time) turn.time = time
    return turn
  }

  const shown = new Set<number>()
  function start() {
    if (!draft) {
      draft = { inputs: pending, outputs: [], actions: operations }
      for (const id of pending) {
        if (!shown.has(id)) {
          draft.actions.push(id)
          shown.add(id)
        }
      }
      pending = []
      operations = []
    }
    return draft
  }

  function finish(usage?: RequestUsage) {
    const { inputs, outputs, actions } = start()
    const ids = [...inputs, ...outputs]
    const time = usage?.time ?? items[ids[0]]?.time ?? turn?.time ?? 0
    const input = usage?.input ?? null
    const output = usage?.output ?? null
    const cached = usage?.cached ?? null
    historical = sum({ ...historical }, ids)
    openTurn(time).steps.push({
      time,
      model: usage?.model ?? model,
      total: usage?.total ?? (input === null || output === null ? null : input + output),
      hit: input && cached !== null ? cached / input : null,
      actions,
      read: inputs.filter((id) => !actions.includes(id)),
      history: [base, history.length],
      incremental: sum({}, ids),
      full: historical,
    })
    for (const id of ids) history.push(id)
    draft = undefined
  }

  function endTurn() {
    if (draft) finish()
    const unshown = pending.filter((id) => !shown.has(id))
    if (turn) {
      turn.actions.push(...operations, ...unshown)
      for (const id of unshown) shown.add(id)
    }
    operations = []
    turn = undefined
    turnId = null
    model = null
  }

  for (const event of await readEvents(thread)) {
    switch (event.type) {
      case 'turn':
        if (turnId !== null && turnId !== event.id) endTurn()
        turnId = event.id
        model = event.model ?? model
        openTurn(event.time)
        break
      case 'end':
        endTurn()
        break
      case 'usage':
        finish(event.usage)
        break
      case 'reasoning':
      case 'output': {
        if (draft && pending.length) finish()
        const request = start()
        if (event.type === 'reasoning') break
        const id = add(event.action)
        request.outputs.push(id)
        request.actions.push(id)
        if (event.call) calls.set(event.call, { title: event.action.title, actions: request.actions })
        break
      }
      case 'input': {
        const { action } = event
        const current = openTurn(action.time)
        const owner = event.call && calls.get(event.call)
        const id = add(owner ? { ...action, title: owner.title } : action)
        if (action.kind === 'result') {
          const actions = (owner && owner.actions) || draft?.actions || current.steps.at(-1)?.actions || operations
          actions.push(id)
          shown.add(id)
        }
        pending.push(id)
        break
      }
      case 'operation': {
        const current = openTurn(event.action.time)
        const actions = draft?.actions ?? current.steps.at(-1)?.actions ?? operations
        actions.push(add(event.action))
        break
      }
      case 'compacted': {
        if (draft) finish()
        const users = event.summarized
          ? history.slice(base).filter((id) => items[id].kind === 'user')
          : []
        base = history.length
        const replacement = [...users, ...event.replacement.map(add)]
        for (const id of replacement) history.push(id)
        historical = sum({}, replacement)
        pending = []
        break
      }
    }
  }
  endTurn()
  for (const turn of turns) {
    turn.actions.sort((a, b) => items[a].time - items[b].time || a - b)
    for (const step of turn.steps) step.actions.sort((a, b) => items[a].time - items[b].time || a - b)
  }
  return { items, history, turns: turns.filter((turn) => turn.steps.length || turn.actions.length) }
}

const snapshots = new Map<string, Action[]>()

export async function openTimeline(thread: string) {
  const { items, ...timeline } = await sessionTimeline(thread)
  const snapshot = randomUUID()
  snapshots.set(snapshot, items)
  return {
    ...timeline,
    snapshot,
    items: items.map(({ kind, title, time, detail }): ActionSummary => ({
      kind, title, time,
      preview: detail.trimStart().slice(0, 160).split('\n', 1)[0],
      expandable: detail.length > 0,
    })),
  }
}

export function readTimelineAction(snapshot: string, action: number): ActionDetail {
  const { detail, definitions } = snapshots.get(snapshot)![action]
  return definitions ? { definitions } : { detail }
}

export function closeTimeline(snapshot: string) {
  snapshots.delete(snapshot)
}

export type SessionTimeline = Awaited<ReturnType<typeof openTimeline>>
