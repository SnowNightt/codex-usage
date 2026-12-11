## Why

当前用户需要在 Windows 上安装 Node.js、克隆源码并构建插件，才能打开用量面板。每次更新也需要手动拉取源码并重新构建。

## What Changes

- 由 GitHub Actions 构建 Windows x64 插件并发布到独立的 `marketplace` 分支。
- README 优先说明从 GitHub 安装和更新的命令，保留源码安装入口。

## Capabilities

### New Capabilities

- `github-marketplace`：发布可由 Codex CLI 直接安装的 Git 插件市场。

## Impact

工作流使用仓库的内容写入权限。沿用现有市场名、插件 ID 和打包脚本。
