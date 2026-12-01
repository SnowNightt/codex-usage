# Codex 用量统计

Windows Codex 的全局用量面板。可按日期查看模型用量，按项目、会话和模型展开，并核对每类 Token 的 API 等值金额。

## 通过 PowerShell 安装（免源码，无需 Codex CLI）

此方式尚未开放。安装脚本和 Windows 插件文件发布后，在已安装 Codex 桌面应用的电脑上打开 PowerShell，执行以下命令：

```powershell
irm https://raw.githubusercontent.com/SnowNightt/codex-mana/release/install.ps1 | iex
```

脚本会从 GitHub Releases 下载并安装插件。安装后重新打开 Codex，从左侧打开「用量统计」。此方式采用手动更新：新版发布后，再次运行同一条命令并重新打开 Codex 即可。

## 通过 Codex CLI 安装（免源码）

此方式将在 `release` 分支发布后开放。目前可使用下方的源码安装方式。

发布后，在装有 Windows 版 Codex 桌面应用、可运行 `codex` 命令的 PowerShell 中执行：

```powershell
codex plugin marketplace add SnowNightt/codex-mana --ref release
codex plugin add codex-usage@local-usage
```

安装后重新打开 Codex，从左侧打开「用量统计」。Codex 启动时会在后台检查该分支的更新。要立即检查更新，可运行：

```powershell
codex plugin marketplace upgrade local-usage
```

## 从源码安装

需要 Windows 版 Codex 桌面应用、Node.js 24.12 或更新的 24.x，以及可从 PowerShell 运行的 `codex.exe`。在本项目目录执行：

```powershell
npm ci
npm run plugin:install
```

重新打开 Codex，从左侧打开「用量统计」。面板直接读取已保存的历史会话，打开时每 8 秒刷新一次。插件从 Codex 的安装目录加载随附的 Node、服务和面板。本地市场仍注册在 `build/marketplace`，移动项目后需重新注册才能从新位置更新插件。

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

在 Windows 上构建会生成单文件 MCP App 页面 `dist/index.html` 和插件市场 `build/marketplace/`。插件随附的 Node 采用构建机所用 Windows Node 的架构。验收使用本机 Edge 和隔离的 JSONL 会话目录。

[工程文档](docs/index.md) · [需求与概念图](Codex%20用量统计插件.md)
