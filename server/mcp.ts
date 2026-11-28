import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import type { OpenAIUiToolMetadata } from '@openai/mcp-extensions'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { report, sessionReport } from './report.ts'

const server = new McpServer({ name: 'codex-usage', version: '0.1.0' })
const uri = 'ui://codex-usage/global.html'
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
  'session_usage',
  {
    title: '查询会话用量',
    inputSchema: { thread: z.string(), ...range },
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ thread, from, to }) => ({
    structuredContent: await sessionReport(thread, from, to),
    content: [],
  }),
)
await server.connect(new StdioServerTransport())
