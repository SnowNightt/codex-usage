# Codex 用量统计

Windows Codex 的全局用量面板。可按日期查看模型用量，展开项目、会话和实际使用的模型，并核对每类 Token 的 API 等值金额。

## 本机安装

需要 Windows、Node.js 24.12 或更新的 24.x，以及可从 PowerShell 运行的 `codex.exe`。在本项目目录执行：

```powershell
npm ci
npm run plugin:install
```

重新打开 Codex，从左侧「用量统计」进入「采集设置」，点击「启用本地统计」。按提示重启 Codex 后发起新请求，等待日志批量导出。页面打开时每 8 秒刷新一次。安装脚本注册本地插件市场和当前用户的登录启动项，项目目录需保留在安装时的位置。首次启用才会设置 Codex 的 `otel.exporter`。已有其他接收器时会提示配置冲突。

## 数据与统计

- 接收器监听 `127.0.0.1:4318/v1/logs`。SQLite 文件默认位于 `%USERPROFILE%\AppData\Local\CodexUsage\usage.sqlite`。关闭面板后继续采集。可在采集设置中停止采集或清除本地统计。
- 时间范围按本地日历日计算，仅包含接收器实际记录的请求。项目归属使用 App Server 的项目 ID 和名称；未分配项目的会话按工作目录分组。
- 缓存命中率按命中输入总数除以输入总数计算。当前验证的完成事件未提供可关联的完整请求耗时，页面将平均 TPS 显示为「未上报」。
- [本地价目表](server/prices.json) 从 2026-11-25 起使用当日公开的 GPT-6 系列及 GPT-5.6 系列价格。按单笔请求的模型、档位、上下文长度和已知缓存写入保留期取价。计数、价格或档位依据不足时显示待估算笔数。金额是 API 等值。定价来源见 [OpenAI 定价](https://developers.openai.com/api/docs/pricing)。

## 开发与验证

```powershell
npm run build
npm test
```

构建产物包括单文件 MCP App 页面 `dist/index.html` 和本机插件市场 `build/marketplace/`。页面依靠 MCP 宿主提供查询接口。验收使用本机 Edge、隔离的 Codex 配置和临时数据库。

[工程文档](docs/index.md) · [需求与概念图](Codex%20用量统计插件.md)
