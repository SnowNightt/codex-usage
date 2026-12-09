import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium, expect } from '@playwright/test'

test(
  '浏览用量统计与会话，筛选活动并查看逐步用量和操作',
  { timeout: 120000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'codex-usage-check-'))
    const home = join(dir, 'codex')
    const sessions = join(home, 'sessions', '2027', '04', '29')
    const archive = join(home, 'archived_sessions')
    for (const folder of [sessions, archive]) mkdirSync(folder, { recursive: true })
    const env = {
      ...process.env,
      CODEX_HOME: home,
      CODEX_APP_RUNTIME_CLI_PATH: 'codex.exe',
    }
    const a = '019ad438-aa00-7000-8000-000000000001'
    const b = '019ad438-aa00-7000-8000-000000000002'
    const c = '019ad438-aa00-7000-8000-000000000003'
    const d = '019ad438-aa00-7000-8000-000000000004'
    const active = join(sessions, `rollout-2027-04-29T23-59-59-${a}.jsonl`)
    const archived = join(archive, `rollout-2027-04-20T12-00-00-${b}.jsonl.zst`)
    const legacy = join(archive, `rollout-2027-04-16T11-59-59-${c}.jsonl.zst`)
    const draft = join(sessions, `rollout-2027-04-29T23-59-59-${d}.jsonl`)
    const now = Date.parse('2027-04-30T12:00:00+08:00')
    const old = Date.parse('2027-04-20T12:00:00+08:00')
    const previousEvening = Date.parse('2027-04-29T23:59:59+08:00')
    const twoWeekStart = Date.parse('2027-04-16T12:00:00+08:00')
    function record(type, payload, at = now - 2000) {
      return JSON.stringify({ timestamp: new Date(at).toISOString(), type, payload }) + '\n'
    }
    function response(thread, turn, id, input, cached, output, at = now - 2000) {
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
    function message(role, text, at) {
      return record('response_item', {
        type: 'message', role,
        content: [{ type: role === 'assistant' ? 'output_text' : 'input_text', text }],
      }, at)
    }
    const skill = '<skill>\n<name>cover-check</name>\n读取封面尺寸与缓存。\n</skill>'
    const coverTools = [
      {
        type: 'function', name: 'check_cover', description: '**检查封面尺寸**，读取 `PNG` 图片。', strict: true,
        parameters: {
          type: 'object', properties: { path: { type: 'string', description: '封面文件路径' } },
          required: ['path'], additionalProperties: false,
        },
      },
      { type: 'function', name: 'list_covers', description: '列出封面', parameters: { type: 'object', properties: {} } },
    ]
    const result = 'cover.png 加载成功\n原图尺寸 320 × 180'
    const diff = '@@ -1 +1 @@\n-cache = false\n+cache = true'
    const callAt = now - 1600
    const usageAt = now - 1500
    const resultAt = now - 1300
    const sol = response(a, 'turn-1', 'resp-1', 1000, 200, 100, previousEvening)
    writeFileSync(active, [
      record('session_meta', { id: a, cwd: join(dir, '阅读器'), base_instructions: { text: '维护书库' } }, old),
      record('event_msg', { type: 'thread_settings_applied', thread_id: a, thread_settings: { service_tier: 'default' } }, old),
      record('turn_context', { turn_id: 'historic-turn', model: 'gpt-6.1-terra' }, old),
      record('response_item', {
        type: 'message', role: 'developer',
        internal_chat_message_metadata_passthrough: {
          content_item_kinds: ['model.base_instructions', 'host_skills.instructions'],
        },
        content: [{ type: 'input_text', text: '维护书库' }, { type: 'input_text', text: '封面检查' }],
      }, old),
      message('user', '初次讨论封面的需求', old + 1000),
      response(a, 'historic-turn', 'resp-historic', 15000, 15000, 1000, old + 1500),
      message('assistant', '先确认封面格式。', old + 2000),
      record('event_msg', { type: 'thread_settings_applied', thread_id: a, thread_settings: { service_tier: 'default' } }, previousEvening),
      record('turn_context', { turn_id: 'turn-1', model: 'gpt-6.2-sol' }, previousEvening),
      message('user', '请修复封面加载', previousEvening),
      sol,
      sol,
      record('event_msg', { type: 'token_count', info: { total_token_usage: { total_tokens: 1100 } } }),
      record('event_msg', { type: 'task_complete', turn_id: 'turn-1', duration_ms: 3000, time_to_first_token_ms: 1000 }, previousEvening + 1000),
      record('event_msg', { type: 'thread_settings_applied', thread_id: a, thread_settings: { service_tier: null } }),
      record('turn_context', { turn_id: 'turn-2', model: 'gpt-6.2-astra' }),
      record('response_item', {
        type: 'message', role: 'user',
        internal_chat_message_metadata_passthrough: { content_item_kinds: ['agents_md.instructions'] },
        content: [{ type: 'input_text', text: '保留封面' }],
      }, now - 1950),
      message('user', '验证修复结果', now - 1900),
      message('user', skill, now - 1800),
      record('response_item', { type: 'additional_tools', tools: [
        { type: 'namespace', name: 'library', description: '管理封面', tools: coverTools },
      ] }, now - 1700),
      record('response_item', { type: 'function_call', name: 'exec_command', call_id: 'cover-test', arguments: '{"cmd":"npm test -- cover"}' }, callAt),
      response(a, 'turn-2', 'resp-2', 1_003_000, 1000, 200, usageAt),
      record('event_msg', { type: 'item_completed', turn_id: 'turn-2', completed_at_ms: resultAt - 10, item: {
        type: 'FileChange', changes: { 'src/cover.ts': { type: 'update', unified_diff: diff, move_path: null } },
      } }, resultAt - 10),
      record('response_item', { type: 'function_call_output', call_id: 'cover-test', output: result }, resultAt),
      message('assistant', '封面已通过验证。', now - 1200),
      record('event_msg', { type: 'task_complete', turn_id: 'turn-2' }, now - 1100),
    ].join(''))
    writeFileSync(archived, zstdCompressSync([
      record('session_meta', { id: b, cwd: join(dir, '书库') }, old),
      record('event_msg', { type: 'thread_settings_applied', thread_id: b, thread_settings: { service_tier: 'default' } }, old),
      record('turn_context', { turn_id: 'old-turn', model: 'gpt-6.2-sol' }, old),
      response(b, 'old-turn', 'resp-1', 4400, 0, 50, old),
      tokenCount(4400, 0, 50, old),
    ].join('')))
    writeFileSync(legacy, zstdCompressSync([
      record('session_meta', { id: c, cwd: join(dir, '旧项目') }, twoWeekStart - 1),
      record('turn_context', { turn_id: 'legacy-turn', model: 'gpt-6.2-sol' }, twoWeekStart - 1),
      response(c, 'legacy-turn', 'before-range', 900, 0, 100, twoWeekStart - 1),
      tokenCount(5000, 500, 150, twoWeekStart),
      tokenCount(5000, 500, 150, twoWeekStart + 1000),
      record('event_msg', { type: 'task_complete', turn_id: 'legacy-turn', duration_ms: 6000, time_to_first_token_ms: 2000 }, twoWeekStart + 1200),
      record('turn_context', { turn_id: 'later-turn', model: 'gpt-6.2-sol' }, twoWeekStart + 1300),
      response(c, 'later-turn', 'later-response', 800, 0, 50, twoWeekStart + 2000),
      record('event_msg', { type: 'task_complete', turn_id: 'later-turn', duration_ms: 2600, time_to_first_token_ms: 1600 }, twoWeekStart + 2500),
    ].join('')))
    writeFileSync(draft, [
      record('session_meta', { id: d, cwd: join(dir, '阅读器') }, old),
      record('turn_context', { turn_id: 'draft-turn', model: 'gpt-6.2-sol' }, now - 90000),
      message('user', '草稿只有消息记录', now - 80000),
    ].join(''))
    for (const [file, time] of [[active, now - 1100], [archived, old], [legacy, twoWeekStart + 2500], [draft, now - 80000]]) {
      const modified = new Date(time)
      utimesSync(file, modified, modified)
    }
    writeFileSync(join(home, 'session_index.jsonl'), [
      { id: a, thread_name: '修复封面加载' },
      { id: b, thread_name: '更新目录' },
      { id: c, thread_name: '初版需求' },
      { id: d, thread_name: '仅记录消息的会话' },
    ].map((entry) => JSON.stringify(entry) + '\n').join(''))

    execFileSync(process.execPath, ['--input-type=module', '-e', [
      "import { withCodex } from './server/codex.ts'",
      "await withCodex((rpc) => rpc('project/create', { name: '空项目', roots: [], idempotencyKey: 'empty-test-project' }))",
    ].join('\n')], { env })

    execFileSync('codex.exe', ['plugin', 'marketplace', 'add', resolve('build/marketplace')], { env })
    const { installedPath } = JSON.parse(execFileSync('codex.exe', [
      'plugin', 'add', 'codex-usage@local-usage', '--json',
    ], { env, encoding: 'utf8' }))
    const { mcpServers: { usage } } = JSON.parse(readFileSync(join(installedPath, '.mcp.json'), 'utf8'))

    async function connectClient() {
      const client = new Client({ name: 'acceptance', version: '1' })
      await client.connect(new StdioClientTransport({
        command: usage.command,
        args: usage.args,
        cwd: resolve(installedPath, usage.cwd),
        env,
      }))
      return client
    }
    let client = await connectClient()
    t.after(async () => {
      await client.close()
      rmSync(dir, { recursive: true })
    })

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
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Shanghai' })
    await page.clock.setFixedTime(now)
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
          : `<body style="margin:0"><iframe title="usage" src="/app" style="width:100%;height:100vh;border:0"></iframe><script>window.addEventListener('message',async e=>{
      const m=e.data;if(!m.id && m.id!==0)return;
      const result=m.method==='ui/initialize'?{protocolVersion:m.params.protocolVersion,hostInfo:{name:'test',version:'1'},hostCapabilities:{serverTools:{}},hostContext:{}}:await window.invoke(m.params);
      e.source.postMessage({jsonrpc:'2.0',id:m.id,result},e.origin)
    })</script>`,
      }),
    )
    await page.goto('http://usage.test/')
    const ui = page.frameLocator('iframe')
    const stats = ui.getByRole('tab', { name: 'Token 统计' })
    const sessionTab = ui.getByRole('tab', { name: '会话详情' })
    await ui.getByText('1.004M', { exact: true }).first().waitFor()
    async function checkToolbar(hostTheme, themeName) {
      await ui.locator('html').evaluate((root, value) => { root.dataset.theme = value }, hostTheme)
      const tabs = await ui.getByRole('tablist', { name: '用量视图' }).boundingBox()
      const picker = await ui.getByRole('button', { name: themeName, exact: true }).boundingBox()
      assert.ok(picker.x >= tabs.x + tabs.width && picker.y < tabs.y + tabs.height && tabs.y < picker.y + picker.height,
        `${themeName}主题的选择器应与页签同排，并位于页签右侧`)
    }
    await checkToolbar('light', '默认')
    await ui.getByRole('button', { name: '默认', exact: true }).click()
    await ui.getByRole('menuitemradio', { name: /墨账/ }).click()
    await checkToolbar('dark', '墨账')
    await ui.getByRole('button', { name: '墨账', exact: true }).click()
    await ui.getByRole('menuitemradio', { name: /默认/ }).click()
    assert.equal(await stats.getAttribute('aria-selected'), 'true')
    const range = (name) => ui.getByRole('group', { name: '时间范围' }).getByRole('button', { name, exact: true })
    await expect(range('7 天')).toHaveAttribute('aria-pressed', 'true')
    await ui.getByRole('navigation', { name: '用量范围' }).getByText('1 笔请求待估算', { exact: true }).waitFor()
    const detail = ui.getByRole('region', { name: '费用账页' })
    await detail.getByRole('button', { name: 'GPT-6.2 Sol' }).click()
    await detail.getByText('50.0 TPS', { exact: true }).waitFor()
    await detail.getByRole('row', { name: '未命中输入 0.8K $2.00 $0.002', exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-details.png', animations: 'disabled' })
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(range('30 天')).toBeInViewport()
    await page.screenshot({ path: 'test-results/usage-statistics-narrow.png' })
    await page.setViewportSize({ width: 1440, height: 900 })
    const session = ui.getByRole('tabpanel', { name: '会话详情' })
    const projects = session.getByRole('navigation', { name: '项目与会话' })
    await sessionTab.click()
    await projects.getByText('阅读器', { exact: true }).waitFor()
    await projects.getByText('书库', { exact: true }).waitFor({ state: 'hidden' })
    await stats.click()
    await range('30 天').click()
    await ui.getByText('1.032M', { exact: true }).first().waitFor()
    await ui.getByRole('button', { name: '展开 书库' }).click()
    const archivedSession = ui.getByRole('navigation', { name: '用量范围' }).getByRole('button', { name: /更新目录/ })
    await archivedSession.click()
    await detail.getByRole('row', { name: '合计 4.45K $0.009' }).waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-history.png' })

    await sessionTab.click()
    await expect(range('30 天')).toHaveAttribute('aria-pressed', 'true')
    await projects.getByText('书库', { exact: true }).click()
    await projects.getByRole('button', { name: '更新目录 4.45K', exact: true }).click()
    const archivedTrace = session.getByRole('region', { name: '更新目录的时间线' })
    await archivedTrace.getByRole('heading', { name: '更新目录', exact: true }).waitFor()
    await archivedTrace.getByText('会话用量', { exact: true }).click()
    await archivedTrace.getByText('$0.009', { exact: true }).waitFor()

    await range('24 小时').click()
    await projects.getByText('书库', { exact: true }).waitFor({ state: 'hidden' })
    await projects.getByText('空项目', { exact: true }).waitFor({ state: 'hidden' })
    await projects.getByRole('button', { name: /仅记录消息的会话/ }).click()
    await session.getByRole('region', { name: '仅记录消息的会话的时间线' })
      .getByText('草稿只有消息记录', { exact: true }).waitFor()
    await projects.getByRole('button', { name: '修复封面加载 1.004M', exact: true }).click()
    const trace = session.getByRole('region', { name: '修复封面加载的时间线' })
    const operations = trace.getByRole('region', { name: '操作记录' })
    const stepUsage = trace.getByRole('region', { name: '本步 Token' })
    await trace.getByText('初次讨论封面的需求', { exact: true }).waitFor()
    await trace.getByRole('button', { name: /^第 2 轮/ }).click()
    await stepUsage.getByText('1.1K', { exact: true }).waitFor()
    await trace.getByRole('button', { name: /^第 3 轮/ }).click()
    await stepUsage.getByText('1M', { exact: true }).waitFor()
    const fullMode = trace.getByRole('tab', { name: '全量' })
    assert.equal(await fullMode.getAttribute('aria-selected'), 'true')
    const categoryRow = (name) => stepUsage.getByRole('listitem').filter({ hasText: name })
    await expect(categoryRow('系统提示词').getByText('3', { exact: true })).toBeVisible()
    await expect(categoryRow('注入内容').getByText('3', { exact: true })).toBeVisible()
    await expect(categoryRow('Skill 注入').getByText('21', { exact: true })).toBeVisible()
    await trace.getByRole('tab', { name: '增量' }).click()
    await expect(categoryRow('系统提示词')).toHaveCount(0)
    await expect(categoryRow('注入内容').getByText('3', { exact: true })).toBeVisible()
    await expect(categoryRow('Skill 注入').getByText('18', { exact: true })).toBeVisible()
    await fullMode.click()
    await page.screenshot({ path: 'test-results/session-workspace-reference-size.png', animations: 'disabled' })

    await operations.getByText('可用工具', { exact: true }).click()
    const markdown = operations.getByRole('tabpanel', { name: 'Markdown' })
    await markdown.getByText('封面文件路径', { exact: true }).waitFor()
    await operations.getByRole('tab', { name: '原文', exact: true }).click()
    await operations.getByRole('tabpanel', { name: '原文', exact: true })
      .getByRole('heading', { name: 'list_covers' }).waitFor()
    await operations.getByText('可用工具', { exact: true }).click()
    await operations.getByText(/exec_command · cover.png 加载成功/).click()
    await operations.getByText(result, { exact: true }).waitFor()
    await page.setViewportSize({ width: 1536, height: 1024 })
    await page.screenshot({ path: 'test-results/session-workspace-desktop.png' })

    const secondStep = operations.getByRole('button', { name: /第 2 步/ })
    await page.setViewportSize({ width: 1440, height: 460 })
    await expect(secondStep).not.toBeInViewport()
    await operations.getByRole('button', { name: /第 1 步/ }).hover()
    await page.mouse.wheel(0, 900)
    await expect(secondStep).toBeInViewport()
    await expect(trace.getByRole('button', { name: /^第 3 轮/ })).toBeInViewport()

    const lastCategory = stepUsage.getByText('注入内容', { exact: true })
    await expect(lastCategory).not.toBeInViewport()
    await stepUsage.getByText('实际总 Token', { exact: true }).hover()
    await page.mouse.wheel(0, 900)
    await expect(lastCategory).toBeInViewport()
    await expect(secondStep).toBeInViewport()
    await expect(sessionTab).toBeInViewport()

    await page.setViewportSize({ width: 1440, height: 1000 })
    await secondStep.click()
    await operations.getByText('本步读取的输入', { exact: true }).click()
    await operations.getByText(/exec_command · cover.png 加载成功/).waitFor()
    assert.equal(await stepUsage.getByText('未记录', { exact: true }).count(), 2)
    await operations.getByText('历史上下文', { exact: true }).click()
    await operations.getByText('初次讨论封面的需求', { exact: true }).waitFor()
    await trace.getByRole('tab', { name: '增量' }).click()
    await operations.getByText('历史上下文', { exact: true }).waitFor({ state: 'hidden' })
    await expect(stepUsage.getByRole('listitem').filter({ hasText: '66.7%' }).getByText('12', { exact: true })).toBeVisible()
    await expect(stepUsage.getByRole('listitem').filter({ hasText: '33.3%' }).getByText('6', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await trace.getByRole('tab', { name: '全量' }).click()
    await trace.getByRole('tab', { name: '增量' }).click()
    await expect(stepUsage.getByRole('listitem').filter({ hasText: '66.7%' }).getByText('12', { exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/session-workspace-narrow.png', fullPage: true })
    await page.setViewportSize({ width: 1440, height: 1000 })

    await range('30 天').click()
    await stats.click()
    await ui.getByRole('button', { name: '展开 书库' }).click()
    await archivedSession.click()
    await detail.getByRole('button', { name: '查看会话详情' }).click()
    await archivedTrace.getByRole('region', { name: '本步 Token' }).getByText('4.45K', { exact: true }).waitFor()
    await stats.click()

    await range('24 小时').click()
    await ui.getByText('1.004M', { exact: true }).first().waitFor()
    await range('14 天').click()
    await ui.getByText('1.031M', { exact: true }).first().waitFor()
    await ui.getByRole('button', { name: '展开 旧项目' }).click()
    await ui.getByRole('button', { name: /初版需求.*6K/ }).click()
    await detail.getByRole('row', { name: /合计 6K 待估算/ }).waitFor()
    await detail.getByText('60.0 TPS', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-two-weeks.png' })
    appendFileSync(active, response(a, 'turn-2', 'resp-3', 3300, 100, 30, now))
    utimesSync(active, new Date(now), new Date(now))
    await ui.getByText('1.034M', { exact: true }).first().waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-refresh.png' })

    await client.close()
    appendFileSync(active, response(a, 'turn-2', 'resp-4', 7000, 100, 100, now))
    utimesSync(active, new Date(now + 1), new Date(now + 1))
    client = await connectClient()
    await tool(entry.name, {})
    await page.reload()
    await ui.getByText('1.015M', { exact: true }).first().waitFor()
    await page.screenshot({ path: 'test-results/usage-jsonl-restart.png' })
    assert.deepEqual(errors, [])
  },
)
