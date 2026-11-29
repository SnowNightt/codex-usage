# Codex 用量统计

Windows Codex 的全局用量面板。可按日期查看模型用量，按项目、会话和模型展开，并核对每类 Token 的 API 等值金额。

## 本机安装

需要 Windows 版 Codex 桌面应用、Node.js 24.12 或更新的 24.x，以及可从 PowerShell 运行的 `codex.exe`。在本项目目录执行：

```powershell
npm ci
npm run plugin:install
```

重新打开 Codex，从左侧打开「用量统计」。面板直接读取已保存的历史会话，打开时每 8 秒刷新一次。安装脚本注册本地插件市场，项目目录需保留在安装时的位置。

从已启用旧版采集的安装升级时，可以在旧版先停止采集，或在 Codex 配置中清理指向旧接收器 `127.0.0.1:4318/v1/logs` 的导出设置。

## 数据与统计

- 插件只读访问 `CODEX_HOME` 下的 `sessions`、`archived_sessions` 和会话名称索引，在 `CODEX_HOME/codex-usage` 保存用量索引，供重启后复用。`CODEX_HOME` 默认为 `%USERPROFILE%\.codex`。历史用量来自本机保留的 `.jsonl` 和 `.jsonl.zst` 会话，支持旧版 `token_count` 用量事件。
- 时间范围从查询时刻向前滚动，每天按 24 小时计算。项目归属使用 App Server 的项目 ID 和名称；未分配项目的会话按工作目录分组。缓存命中率为命中输入总数除以输入总数。
- API 等值根据日志中记录的配置模型、档位和输入长度估算，所选范围内的历史请求也使用本地价目表。缺少计数、档位、价格或缓存写入保留期时，对应请求显示「待估算」。[本地价目表](server/prices.json) · [OpenAI 定价](https://developers.openai.com/api/docs/pricing)

## 开发与验证

```powershell
npm run build
npm test
```

构建产物包括单文件 MCP App 页面 `dist/index.html` 和本机插件市场 `build/marketplace/`。验收使用本机 Edge 和隔离的 JSONL 会话目录。

[工程文档](docs/index.md) · [需求与概念图](Codex%20用量统计插件.md)
