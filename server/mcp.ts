import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import type { OpenAIUiToolMetadata } from '@openai/mcp-extensions'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { report } from './report.ts'
import { clearUsage, setCollection, startReceiver } from './control.ts'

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
server.registerTool(
  'usage_report',
  {
    title: '查询用量',
    inputSchema: { from: z.number().int(), to: z.number().int() },
    annotations: { readOnlyHint: true },
    _meta: appOnly,
  },
  async ({ from, to }) => ({
    structuredContent: await report(from, to),
    content: [],
  }),
)
server.registerTool(
  'usage_collection',
  {
    title: '管理本地采集',
    inputSchema: { enabled: z.boolean() },
    _meta: appOnly,
  },
  async ({ enabled }) => ({
    content: [{ type: 'text', text: await setCollection(enabled) }],
  }),
)
server.registerTool(
  'clear_usage',
  {
    title: '清除本地统计',
    annotations: { destructiveHint: true },
    _meta: appOnly,
  },
  async () => {
    clearUsage()
    return { content: [] }
  },
)
await server.connect(new StdioServerTransport())
await startReceiver().catch((e) => console.error(e.message))
