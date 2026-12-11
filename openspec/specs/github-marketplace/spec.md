# github-marketplace Specification

## Purpose
让 Windows x64 用户通过 GitHub 插件市场安装和更新用量统计，无需在本机准备 Node.js 开发环境。

## Requirements

### Requirement: 发布可安装的 GitHub 插件市场

GitHub Actions SHALL 在主分支更新时构建 Windows x64 插件，并将完整市场发布到 `marketplace` 分支。

#### Scenario: 首次安装

- **WHEN** 用户通过 Codex CLI 添加 GitHub 仓库的 `marketplace` 分支并安装 `codex-usage@local-usage`
- **THEN** 用户无需安装 Node.js 或编译源码即可打开用量统计面板

#### Scenario: 发布新版本

- **WHEN** 主分支的插件内容变化且构建成功
- **THEN** 用户能通过同一个市场获取新版本，开发分支不包含打包产物
