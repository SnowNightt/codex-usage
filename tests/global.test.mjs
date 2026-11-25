import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium } from '@playwright/test'

test(
  '按日期筛选本地会话用量并查看费用、缓存命中率和自动刷新',
  { timeout: 120000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'codex-usage-check-'))
    const home = join(dir, 'codex')
    const sessions = join(home, 'sessions', '2026', '11', '25')
    const archive = join(home, 'archived_sessions')
    for (const folder of [sessions, archive]) mkdirSync(folder, { recursive: true })
    const env = {
      ...process.env,
      CODEX_HOME: home,
    }
    const a = '019ad438-aa00-7000-8000-000000000001'
    const b = '019ad438-aa00-7000-8000-000000000002'
    const c = '019ad438-aa00-7000-8000-000000000003'
    const active = join(sessions, `rollout-2026-11-25T10-00-00-${a}.jsonl`)
    const archived = join(archive, `rollout-2026-11-17T10-00-00-${b}.jsonl.zst`)
    const legacy = join(archive, `rollout-2026-10-11T10-00-00-${c}.jsonl.zst`)
    const now = Date.now() - 2000
    const old = new Date(now)
    old.setDate(old.getDate() - 10)
    const older = new Date(now)
    older.setDate(older.getDate() - 45)
    function record(type, payload, at = now) {
      return JSON.stringify({ timestamp: new Date(at).toISOString(), type, payload }) + '\n'
    }
    function response(thread, turn, id, input, cached, output, at = now) {
      return record('token_usage_record', {
        thread_id: thread,
        turn_id: turn,
        response_id: id,
        usage: {
          input_tokens: input,
          cached_input_tokens: cached,
          output_tokens: output,
          cache_write_input_tokens: 0,
        },
      }, at)
    }
    function tokenCount(input, cached, output, at) {
      const usage = {
        input_tokens: input,
        cached_input_tokens: cached,
        output_tokens: output,
        cache_write_input_tokens: 0,
        total_tokens: input + output,
      }
      return record('event_msg', {
        type: 'token_count',
        info: { total_token_usage: usage, last_token_usage: usage },
      }, at)
    }
    const sol = response(a, 'turn-1', 'resp-1', 1000, 200, 100)
    writeFileSync(active, [
      record('session_meta', { id: a, cwd: join(dir, '阅读器') }),
      record('event_msg', { type: 'thread_settings_applied', thread_id: a, thread_settings: { service_tier: 'default' } }),
      record('turn_context', { turn_id: 'turn-1', model: 'gpt-6.2-sol' }),
      sol,
      sol,
      record('event_msg', { type: 'token_count', info: { total_token_usage: { total_tokens: 1100 } } }),
      record('event_msg', { type: 'thread_settings_applied', thread_id: a, thread_settings: { service_tier: null } }),
      record('turn_context', { turn_id: 'turn-2', model: 'gpt-6.2-astra' }),
      response(a, 'turn-2', 'resp-2', 1_003_000, 1000, 200),
    ].join(''))
    writeFileSync(archived, zstdCompressSync([
      record('session_meta', { id: b, cwd: join(dir, '书库') }, old),
      record('event_msg', { type: 'thread_settings_applied', thread_id: b, thread_settings: { service_tier: 'default' } }, old),
      record('turn_context', { turn_id: 'old-turn', model: 'gpt-6.2-sol' }, old),
      response(b, 'old-turn', 'resp-1', 4400, 0, 50, old),
      tokenCount(4400, 0, 50, old),
    ].join('')))
    writeFileSync(legacy, zstdCompressSync([
      record('session_meta', { id: c, cwd: join(dir, '旧项目') }, older),
      record('turn_context', { turn_id: 'legacy-turn', model: 'gpt-6.2-sol' }, older),
      tokenCount(5800, 500, 200, older),
      tokenCount(5800, 500, 200, older.getTime() + 1000),
    ].join('')))
    writeFileSync(join(home, 'session_index.jsonl'), [
      { id: a, thread_name: '修复封面加载' },
      { id: b, thread_name: '更新目录' },
      { id: c, thread_name: '初版需求' },
    ].map((entry) => JSON.stringify(entry) + '\n').join(''))

    const client = new Client({ name: 'acceptance', version: '1' })
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve('server/mcp.ts')],
        env,
      }),
    )
    t.after(() => client.close())

    async function tool(name, args) {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError, JSON.stringify(result.content))
      return result
    }
    const tools = await client.listTools()
    const entry = tools.tools.find((x) =>
      x._meta?.['openai/ui']?.entrypoints.some((e) => e.type === 'global'),
    )
    await tool(entry.name, {})
    const resource = await client.readResource({
      uri: entry._meta.ui.resourceUri,
    })
    const browser = await chromium.launch({ channel: 'msedge', headless: true })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.exposeFunction('invoke', (p) => tool(p.name, p.arguments))
    await page.route('http://usage.test/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: route.request().url().endsWith('/app')
          ? resource.contents[0].text
          : `<iframe title="usage" src="/app" style="width:100vw;height:95vh"></iframe><script>window.addEventListener('message',async e=>{
      const m=e.data;if(!m.id && m.id!==0)return;
      const result=m.method==='ui/initialize'?{protocolVersion:m.params.protocolVersion,hostInfo:{name:'test',version:'1'},hostCapabilities:{serverTools:{}},hostContext:{}}:await window.invoke(m.params);
      e.source.postMessage({jsonrpc:'2.0',id:m.id,result},e.origin)
    })</script>`,
      }),
    )
    await page.goto('http://usage.test/')
    const ui = page.frameLocator('iframe')
    await ui.getByText('1.004M', { exact: true }).first().waitFor()
    await ui.getByText('1 笔请求待估算', { exact: true }).waitFor()
    await ui.getByRole('button', { name: '展开 阅读器' }).click()
    await ui.getByRole('button', { name: '展开 修复封面加载' }).click()
    await ui.getByRole('row', { name: /gpt-6.2-sol.*1\.1K.*20\.0%/ }).waitFor()
    await ui
      .getByRole('button', { name: 'gpt-6.2-sol', exact: true })
      .last()
      .click()
    const detail = ui.locator('aside')
    await detail.getByText('0.8K', { exact: true }).waitFor()
    await detail.getByText('$0.00262', { exact: true }).first().waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-details.png' })
    await ui.getByRole('combobox').selectOption('30')
    await ui.getByText('1.009M', { exact: true }).first().waitFor()
    await ui.getByRole('button', { name: '展开 书库' }).click()
    await ui.getByRole('button', { name: '更新目录', exact: true }).click()
    await detail.getByText('$0.0093', { exact: true }).waitFor({ timeout: 5000 })
    await page.screenshot({ path: 'test-results/usage-jsonl-history.png' })
    await ui.getByRole('combobox').selectOption('0')
    await ui.getByText('1.015M', { exact: true }).first().waitFor()
    await ui.getByRole('button', { name: '展开 旧项目' }).click()
    await ui.getByRole('row', { name: /初版需求.*6K.*待估算/ }).waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-all-time.png' })
    appendFileSync(active, response(a, 'turn-2', 'resp-3', 3300, 100, 30, Date.now()))
    await ui.getByText('1.018M', { exact: true }).first().waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-refresh.png' })
    assert.deepEqual(errors, [])
  },
)
