# codex-desktop-connection Specification

## Purpose
让 Windows 上的用量统计插件在 Codex 桌面应用更新后继续连接 App Server，正常显示项目与会话归属，用户无需在每次更新后重装插件。

## Requirements

### Requirement: 从 Windows 终端安装插件

安装脚本 SHALL 支持在终端的 `PATH` 未包含 Codex CLI 时使用已安装的 Codex 桌面应用完成安装。

#### Scenario: 在普通 PowerShell 中运行安装命令

- **WHEN** 用户已安装 Windows 版 Codex 桌面应用，当前终端找不到 `codex`，并运行 `pnpm run plugin:install`
- **THEN** 脚本注册本地插件市场并安装「用量统计」，用户无需修改系统或用户的 `PATH`

#### Scenario: 插件运行时再次安装

- **WHEN** 用户在「用量统计」运行时再次执行安装命令
- **THEN** 相同内容且已启用的插件无需重复安装，内容有更新时安装到新版本目录

### Requirement: Codex 桌面更新后的用量查询

用量统计插件 SHALL 使用当前已安装的 Windows Codex 桌面应用提供的 App Server 查询项目和会话。

#### Scenario: 更新 Codex 后打开用量统计

- **WHEN** Windows 更新 Codex 桌面应用且原安装目录已移除，用户重新打开 Codex 和用量统计面板
- **THEN** 面板仍可显示用量和项目会话，不需要再次安装插件

### Requirement: 在 Windows 上打开用量统计

用量统计插件 SHALL 使用桌面宿主提供的当前 Codex CLI 启动 App Server。

#### Scenario: Windows PowerShell 未加入 PATH

- **WHEN** Windows PowerShell 的目录未加入 `PATH`，用户打开用量统计面板
- **THEN** 面板显示用量并能查询项目和会话

#### Scenario: 商店安装目录中的 CLI 无法直接运行

- **WHEN** Windows 拒绝直接运行商店安装目录中的 Codex CLI，桌面宿主已选用可运行的 CLI，用户打开用量统计面板
- **THEN** 面板显示用量并能查询项目和会话

### Requirement: 从插件安装目录启动

Windows 插件 SHALL 从 Codex 安装的插件目录加载运行时、服务和面板。

#### Scenario: 在另一台 Windows 电脑打开用量统计

- **WHEN** 用户安装与其 Windows 架构兼容的插件并打开「用量统计」，电脑上没有构建时的 Node 和源码目录
- **THEN** 面板正常打开并能读取本机会话用量
