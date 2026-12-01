## Why

Windows PowerShell 的目录未加入 `PATH` 时，用量统计服务无法启动。Windows 也会拒绝直接运行商店版 Codex 安装目录中的 CLI。

## What Changes

- 在用量统计插件中使用桌面宿主已选用的 Codex CLI 启动 App Server。

## Capabilities

### Modified Capabilities

- `codex-desktop-connection` 使用桌面宿主实际运行的 CLI 查询用量和项目会话。

## Impact

- App Server 启动方式和 MCP 插件清单。
