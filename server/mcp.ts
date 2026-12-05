import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import type { OpenAIUiToolMetadata } from '@openai/mcp-extensions'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { report, sessionReport } from './report.ts'
import { readTheme, writeTheme } from './settings.ts'
import { closeTimeline, openTimeline, readTimelineAction } from './timeline.ts'

const server = new McpServer({ name: 'codex-usage', version: '0.1.0' })
const uri = 'ui://codex-usage/global-v2.html'
const mimeType = 'text/html;profile=mcp-app'
server.registerResource('usage-dashboard', uri, { mimeType }, async () => ({
  contents: [
    {
      uri,
      mimeType,
      text: readFileSync(
        new URL('../dist/index.html', import.meta.url),
        'utf8',
      ),
    },
  ],
}))
server.registerTool(
  'open_usage',
  {
    title: '用量统计',
    description: '打开全局用量汇总',
    annotations: { readOnlyHint: true },
    _meta: {
      ui: { resourceUri: uri },
      'openai/ui': {
        entrypoints: [{ type: 'global' }],
      } satisfies OpenAIUiToolMetadata,
    },
  },
  async () => ({ content: [] }),
)
const appOnly = { ui: { visibility: ['app'] } }
const range = { from: z.number().int(), to: z.number().int() }
server.registerTool(
  'usage_report',
  {
    title: '查询用量',
    inputSchema: range,
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ from, to }) => ({
    structuredContent: await report(from, to),
    content: [],
  }),
)
server.registerTool(
  'session_projects',
  {
    title: '查询项目与会话',
    inputSchema: range,
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ from, to }) => ({
    structuredContent: await sessionReport(from, to),
    content: [],
  }),
)
server.registerTool(
  'get_theme',
  {
    title: '读取面板主题',
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async () => ({
    structuredContent: { themeId: readTheme() },
    content: [],
  }),
)
server.registerTool(
  'set_theme',
  {
    title: '保存面板主题',
    inputSchema: { themeId: z.string() },
    _meta: appOnly,
  },
  async ({ themeId }) => {
    writeTheme(themeId)
    return { content: [] }
  },
)
server.registerTool(
  'session_usage',
  {
    title: '查询会话时间线',
    inputSchema: { thread: z.string() },
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ thread }) => ({
    structuredContent: await openTimeline(thread),
    content: [],
  }),
)
server.registerTool(
  'session_action',
  {
    title: '读取会话操作',
    inputSchema: { snapshot: z.string(), action: z.number().int().nonnegative() },
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ snapshot, action }) => ({
    structuredContent: readTimelineAction(snapshot, action),
    content: [],
  }),
)
server.registerTool(
  'session_close',
  {
    title: '关闭会话时间线',
    inputSchema: { snapshot: z.string() },
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ snapshot }) => {
    closeTimeline(snapshot)
    return { content: [] }
  },
)
await server.connect(new StdioServerTransport())
