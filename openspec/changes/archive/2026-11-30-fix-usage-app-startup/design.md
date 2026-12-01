## Context

桌面宿主在 `CODEX_APP_RUNTIME_CLI_PATH` 中提供当前运行的 Codex CLI 路径。商店版 Codex 可以使用为当前用户准备的 CLI。

## Decisions

- 在 MCP 插件清单中声明 `CODEX_APP_RUNTIME_CLI_PATH`，由桌面宿主传给用量统计服务。
- 用量统计服务直接使用该路径启动 App Server。插件版本更新到 `0.1.2`，使已有安装能够加载新清单。
