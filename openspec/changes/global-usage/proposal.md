## Why
Windows Codex 用户需要跨项目核对模型用量与 API 等值。

## What Changes
从 Codex 已保存的本地 JSONL 读取逐请求用量，并通过全局用量统计插件入口展示。

## Capabilities
### New Capabilities
- `global-usage`：按时间汇总和逐层费用核对。

## Impact
通过本地 MCP 服务和 React 面板展示用量。移除插件的 OTel 接收器和采集设置。
