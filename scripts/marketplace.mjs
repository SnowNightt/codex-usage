import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { build } from 'vite'

const base = resolve('build/marketplace')
const plugin = join(base, 'plugins/codex-usage')

await build({
  configFile: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/mcp.ts',
    target: 'node24',
    outDir: join(plugin, 'server'),
    license: { fileName: 'LICENSES.md' },
    rolldownOptions: { output: { entryFileNames: 'mcp.mjs' } },
  },
})
mkdirSync(join(plugin, 'runtime'), { recursive: true })
copyFileSync(join(dirname(process.execPath), 'node.exe'), join(plugin, 'runtime/node.exe'))
copyFileSync(join(dirname(process.execPath), 'LICENSE'), join(plugin, 'runtime/LICENSE'))
mkdirSync(join(plugin, 'dist'), { recursive: true })
copyFileSync('dist/index.html', join(plugin, 'dist/index.html'))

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
const manifest = {
  name: 'codex-usage',
  version: '0.1.3',
  description: 'Windows Codex 全局用量汇总',
  mcpServers: './.mcp.json',
  interface: {
    displayName: '用量统计',
    shortDescription: '按模型、项目和会话查看本地用量',
  },
}
json('plugins/codex-usage/.mcp.json', {
  mcpServers: {
    usage: {
      command: 'cmd.exe',
      args: ['/d', '/c', 'runtime\\node.exe', 'server\\mcp.mjs'],
      cwd: '.',
      env_vars: ['CODEX_APP_RUNTIME_CLI_PATH'],
    },
  },
})

const fingerprint = createHash('sha256').update(JSON.stringify(manifest))
for (const entry of readdirSync(plugin, { recursive: true }).sort()) {
  const file = join(plugin, entry)
  if (entry === join('.codex-plugin', 'plugin.json')) continue
  if (statSync(file).isFile()) {
    fingerprint.update(entry).update('\0').update(readFileSync(file))
  }
}
manifest.version += '+' + fingerprint.digest('hex').slice(0, 16)
json('plugins/codex-usage/.codex-plugin/plugin.json', manifest)
