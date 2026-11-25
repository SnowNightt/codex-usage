import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
const base = resolve('build/marketplace')
function json(path, value) {
  const file = join(base, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}
json('.agents/plugins/marketplace.json', {
  name: 'local-usage',
  interface: { displayName: '本地用量工具' },
  plugins: [
    {
      name: 'codex-usage',
      source: { source: 'local', path: './plugins/codex-usage' },
      policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
      category: 'Developer Tools',
    },
  ],
})
json('plugins/codex-usage/.codex-plugin/plugin.json', {
  name: 'codex-usage',
  version: '0.1.0',
  description: 'Windows Codex 全局用量汇总',
  mcpServers: './.mcp.json',
  interface: {
    displayName: '用量统计',
    shortDescription: '按模型、项目和会话查看本地用量',
  },
})
json('plugins/codex-usage/.mcp.json', {
  mcpServers: {
    usage: {
      command: process.execPath,
      args: [resolve('server/mcp.ts')],
      env: { CODEX_USAGE_CLI: process.env.CODEX_USAGE_CLI ?? 'codex' },
    },
  },
})
