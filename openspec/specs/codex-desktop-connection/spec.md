# codex-desktop-connection Specification

## Purpose
让 Windows 上的用量统计插件在 Codex 桌面应用更新后继续连接 App Server，正常显示项目与会话归属，用户无需在每次更新后重装插件。

## Requirements

### Requirement: Codex 桌面更新后的用量查询

用量统计插件 SHALL 使用当前已安装的 Windows Codex 桌面应用提供的 App Server 查询项目和会话。

#### Scenario: 更新 Codex 后打开用量统计

- **WHEN** Windows 更新 Codex 桌面应用且原安装目录已移除，用户重新打开 Codex 和用量统计面板
- **THEN** 面板仍可显示用量和项目会话，不需要再次安装插件
