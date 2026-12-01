## ADDED Requirements

### Requirement: 在 Windows 上打开用量统计

用量统计插件 SHALL 使用桌面宿主提供的当前 Codex CLI 启动 App Server。

#### Scenario: Windows PowerShell 未加入 PATH

- **WHEN** Windows PowerShell 的目录未加入 `PATH`，用户打开用量统计面板
- **THEN** 面板显示用量并能查询项目和会话

#### Scenario: 商店安装目录中的 CLI 无法直接运行

- **WHEN** Windows 拒绝直接运行商店安装目录中的 Codex CLI，桌面宿主已选用可运行的 CLI，用户打开用量统计面板
- **THEN** 面板显示用量并能查询项目和会话
