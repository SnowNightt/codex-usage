## Why

Codex 更新会替换带版本号的安装目录。用量统计插件保存了安装时的 `codex.exe` 路径，更新后打开面板会出现 `ENOENT`。

## What Changes

- 用量统计插件启动时从 Windows 查询已安装的 Codex 桌面应用，使用该版本内的 App Server。

## Capabilities

### New Capabilities

- `codex-desktop-connection`：用量统计插件在 Codex 桌面更新后继续连接 App Server。

### Modified Capabilities

无。

## Impact

影响本地插件打包和 App Server 启动。现有安装需更新一次插件。
