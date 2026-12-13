# Codex 用量统计

Codex 用量统计是一款 Windows 版 Codex 桌面插件。它读取本机的会话记录，让你看清每个项目用了多少 Token，以及一次会话的用量主要来自哪里。

[![Codex 用量统计宣传片封面：你的 Token 都花在哪了？](promo/cover.jpg)](promo/codex-usage.mp4)

[▶ 观看 60 秒宣传片](promo/codex-usage.mp4)

## 功能

### Token 统计

- **查看一段时间的总用量。** 可切换过去 24 小时、7 天、14 天或 30 天，查看总 Token 和按 API 单价估算的金额。
- **定位用量来自哪里。** 从全局汇总进入项目或会话，查看各自的用量。支持在全局和单个会话内按模型查看，也可从费用明细直接打开对应会话。
- **核对费用构成。** 明细列出未命中输入、缓存命中输入、输出等类别的 Token 数、单价和估算金额。展开「统计明细」还可查看请求数、缓存命中率，以及有记录时的模型输出速度（TPS）。

### 会话详情

- **按轮次回看执行过程。** 从项目列表选中会话，再切换轮次和步骤，查看用户消息、助手回复、工具调用、返回结果和文件修改。可展开日志里保存的命令参数、输出、文件差异和工具定义。
- **查看每一步的用量。** 选择步骤后，右侧同步显示实际总 Token、缓存命中率，以及消息、工具定义等内容的估算 Token 数和占比。
- **对比全量与增量。** 「全量」包含可重建的历史上下文，支持展开查看。「增量」只统计本步新增的输入和输出。

## 插件工作原理

```mermaid
flowchart TD
    logs["Codex 活动与归档会话日志"] -->|查询用量| scan["增量解析请求记录"]
    scan <-->|进度与解析结果| cache[("SQLite 索引")]
    scan --> filter["请求去重，按时间范围筛选"]
    filter --> link["按会话 ID 关联名称和项目"]
    names["本地会话索引"] -->|会话名称| link
    app["Codex App Server"] -->|项目归属| link
    link --> cost["逐笔统计 Token 并估算费用"]
    prices["内置 API 价格表"] -->|模型与档位单价| cost
    cost --> totals["按项目、会话和模型汇总"]

    logs -->|打开会话详情| read["读取所选会话的完整日志"]
    read --> steps["按轮次和步骤还原执行过程"]
    steps --> usage["匹配用量，估算内容占比"]

    totals -->|MCP| panel["用量统计面板"]
    usage -->|MCP| panel
```

### 统计流程

Codex 在执行任务时会把会话事件和模型用量写入本机日志。一轮对话可能包含多次模型请求，插件以单次请求为单位统计用量。

1. **读取日志。** 打开面板或切换时间范围时，面板通过 MCP 向本地服务发起查询。服务只读扫描活动和归档会话，将解析结果和读取位置保存在 `codex-usage/rollouts-v2.sqlite`。刷新时跳过未变化的文件，普通日志有追加时只读取新增内容。
2. **去重汇总。** 服务读取逐请求记录 `token_usage_record`，也会从 `token_count` 提取最近一次请求的用量。两者记录同一次请求时只计一次。服务按请求时间筛选，再按项目、会话和模型汇总。总 Token 为输入与输出之和，缓存命中部分已包含在输入中。
3. **还原会话。** 打开会话详情时，服务读取该会话的完整可用日志，按轮次和步骤串起消息、工具调用、返回结果和文件修改。展开某项操作时，面板再向服务读取正文。

### 数据获取

插件从 `CODEX_HOME` 指定的目录读取本地数据，Windows 默认目录为 `%USERPROFILE%\.codex`。统计范围取决于本机保留的日志。

| 数据 | 来源与获取方式 |
| --- | --- |
| 请求用量与执行过程 | 读取 `sessions/` 和 `archived_sessions/` 下的 `rollout-*.jsonl` 日志及其 `.zst` 压缩文件，提取输入、缓存命中、输出、模型、服务档位和会话事件。 |
| 会话名称 | 通过会话 ID 匹配 `session_index.jsonl` 中的名称。 |
| 项目归属 | 通过本机 Codex CLI 启动 App Server，查询会话所属的项目及其名称。未分配项目的会话按日志中的工作目录分组。 |
| API 等值金额 | 按模型、服务档位和输入长度匹配[插件内置价格表](server/prices.json)，分项估算费用。插件不查询账户账单，无法定价的请求标为「待估算」。 |


## 安装

### 从 GitHub 安装（推荐）

适用于 Windows x64。安装 Codex 桌面应用和 Git，确认 PowerShell 中能运行 `codex` 和 `git`。发布包已包含 Node.js，无需自行编译。

如果之前用 `npm run plugin:install` 安装过，请先运行 `codex plugin marketplace remove local-usage` 移除同名本地市场。首次安装可跳过这一步。

```powershell
codex plugin marketplace add SnowNightt/codex-usage@marketplace
codex plugin add codex-usage@local-usage
```

重新打开 Codex，在左侧点击「用量统计」。

### 更新插件

GitHub Actions 会在 `main` 更新后自动构建插件，将有变化的产物发布到 [marketplace 分支](https://github.com/SnowNightt/codex-usage/tree/marketplace)。运行以下命令获取最新版本，然后重新打开 Codex。

```powershell
codex plugin marketplace upgrade local-usage
codex plugin add codex-usage@local-usage
```

### 从源码安装

如需在本地构建，请准备 Windows 版 Codex 桌面应用、Git 和 Node.js 24.12 或更新的 24.x 版本。安装脚本会自动查找 Codex CLI。

```powershell
git clone https://github.com/SnowNightt/codex-usage.git
cd codex-usage
npm ci
npm run plugin:install
```

安装完成后，重新打开 Codex，在左侧点击「用量统计」。

## 界面展示

### Token 统计

![Token 统计与费用明细](docs/screenshots/token-usage.png)

### 会话详情

![会话操作记录与每步 Token 用量](docs/screenshots/session-details.png)


> 插件仍在开发完善中...
