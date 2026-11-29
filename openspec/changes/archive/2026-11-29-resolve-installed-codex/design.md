## Context

Windows 为不同版本的 `OpenAI.Codex` 分配不同的安装目录。插件通过独立的 `codex.exe app-server --stdio` 读取项目和会话归属。

## Decisions

- MCP 服务启动时通过 `Get-AppxPackage -Name OpenAI.Codex` 解析安装目录，在该服务进程中复用选定路径。
- 打包和安装流程移除旧的 `CODEX_USAGE_CLI` 配置，并更新插件版本，使已有安装能加载新配置。
