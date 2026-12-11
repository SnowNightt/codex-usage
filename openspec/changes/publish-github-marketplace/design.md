## Context

`npm run build` 生成包含市场清单、面板、MCP 服务和当前 Windows Node.js 运行时的 `build/marketplace`。

## Goals / Non-Goals

用户可以通过 Codex CLI 安装和更新插件。保留本地构建方式，插件功能和数据目录保持不变。

## Decisions

- 在 Windows x64 上从 `main` 构建，支持推送触发和手动发布。共用一个发布队列。
- 将生成目录的 Git 树作为发布分支根目录。首次创建独立历史，后续基于已发布版本追加提交，内容相同时跳过推送。
- 使用现有 `codex-usage@local-usage` 标识。README 说明如何从同名本地市场迁移。

## Risks / Trade-offs

内置运行时增加下载体积，发布包适用于 Windows x64。构建或推送失败时，用户仍能安装上次成功发布的版本。
