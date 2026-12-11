# Codex 用量统计

Codex 用量统计是一款 Windows 版 Codex 桌面插件。它读取本机的会话记录，让你看清每个项目用了多少 Token，以及一次会话的用量主要来自哪里。

## 功能

### Token 统计

- **查看一段时间的总用量。** 可切换过去 24 小时、7 天、14 天或 30 天，查看总 Token 和按 API 单价估算的金额。
- **定位用量来自哪里。** 从全局汇总进入项目或会话，查看各自的用量。支持在全局和单个会话内按模型查看，也可从费用明细直接打开对应会话。
- **核对费用构成。** 明细列出未命中输入、缓存命中输入、输出等类别的 Token 数、单价和估算金额。展开「统计明细」还可查看请求数、缓存命中率，以及有记录时的模型输出速度（TPS）。

### 会话详情

- **按轮次回看执行过程。** 从项目列表选中会话，再切换轮次和步骤，查看用户消息、助手回复、工具调用、返回结果和文件修改。可展开日志里保存的命令参数、输出、文件差异和工具定义。
- **查看每一步的用量。** 选择步骤后，右侧同步显示实际总 Token、缓存命中率，以及消息、工具定义等内容的估算 Token 数和占比。
- **对比全量与增量。** 「全量」包含可重建的历史上下文，支持展开查看。「增量」只统计本步新增的输入和输出。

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
