import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium } from '@playwright/test'
import { logsMessage } from '../server/protocol.ts'

test(
  '从本机遥测到全局页面的筛选、展开与费用核对',
  { timeout: 120000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'codex-usage-check-'))
    const home = join(dir, 'codex')
    mkdirSync(home)
    const socket = createServer()
    socket.listen(0, '127.0.0.1')
    await once(socket, 'listening')
    const port = socket.address().port
    await new Promise((done) => socket.close(done))
    const env = {
      ...process.env,
      CODEX_HOME: home,
      CODEX_USAGE_DIR: dir,
      CODEX_USAGE_PORT: String(port),
    }
    const client = new Client({ name: 'acceptance', version: '1' })
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve('server/mcp.ts')],
        env,
      }),
    )

    async function tool(name, args) {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError, JSON.stringify(result.content))
      return result
    }
    await tool('usage_collection', { enabled: true })
    t.after(async () => {
      try {
        await tool('usage_collection', { enabled: false })
      } finally {
        await client.close()
      }
    })
    // The receiver and UI use the normal plugin entry points. Only project metadata and upstream traffic are fixtures.
    const { DatabaseSync } = await import('node:sqlite')
    const fixture = new DatabaseSync(join(dir, 'usage.sqlite'))
    const save = fixture.prepare('INSERT INTO threads VALUES(?,?,?,?)')
    save.run('a', '修复封面加载', 'a-project', '阅读器')
    save.run('b', '更新目录', 'b-project', '书库')
    fixture.close()
    const now = Date.now() - 2000
    function log(thread, model, input, cached, output, at, tier = 'default') {
      const attrs = {
        'event.name': 'codex.sse_event',
        'event.kind': 'response.completed',
        'conversation.id': thread,
        model,
        input_token_count: input,
        cached_token_count: cached,
        cache_write_token_count: 0,
        output_token_count: output,
        service_tier: tier,
      }
      return {
        observedTimeUnixNano: String(BigInt(at) * 1000000n),
        attributes: Object.entries(attrs).map(([key, val]) => ({
          key,
          value: { stringValue: String(val) },
        })),
      }
    }
    const older = new Date(now)
    older.setDate(older.getDate() - 8)
    const logs = [
      log('a', 'gpt-6.2-sol', 1000, 200, 100, now),
      log('a', 'gpt-6.2-astra', 1_003_000, 1000, 200, now + 1),
      log('b', 'unpriced', 4400, 0, 50, older.getTime()),
    ]
    const message = logsMessage.fromObject({
      resourceLogs: [{ scopeLogs: [{ logRecords: logs }] }],
    })
    const body = logsMessage.encode(message).finish()
    for (let i = 0; i < 2; i++) {
      const res = await fetch('http://127.0.0.1:' + port + '/v1/logs', {
        method: 'POST',
        headers: { 'content-type': 'application/x-protobuf' },
        body,
      })
      assert.equal(res.status, 200)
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
    const page = await browser.newPage()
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
    await ui.getByRole('button', { name: '展开 阅读器' }).click()
    await ui.getByRole('button', { name: '展开 修复封面加载' }).click()
    await ui
      .getByRole('button', { name: 'gpt-6.2-sol', exact: true })
      .last()
      .click()
    const detail = ui.locator('aside')
    await detail.getByText('0.8K', { exact: true }).waitFor()
    const priced = now >= Date.parse('2026-11-25')
    await detail
      .getByText(priced ? '$0.00262' : '待估算', { exact: true })
      .first()
      .waitFor()
    await ui.getByRole('combobox').selectOption('0')
    await ui.getByText('1.009M', { exact: true }).first().waitFor()
    await ui.getByRole('button', { name: 'unpriced' }).click()
    await detail.getByText('1 笔请求待估算').waitFor()
    await ui.getByRole('button', { name: '采集设置' }).click()
    await ui.getByRole('button', { name: '停止采集' }).click()
    await ui.getByRole('button', { name: '启用本地统计' }).waitFor()
    await ui.getByRole('button', { name: '清除统计' }).click()
    await ui.getByRole('button', { name: '确认清除' }).click()
    await ui.getByText('本地统计已清除').waitFor()
  },
)
