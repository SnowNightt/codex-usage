## Why

插件进程重启后会从头扫描最近 7 天涉及的会话日志，用户打开「用量统计」时需要等待扫描完成。

## What Changes

- 在本机保存已解析的会话用量和读取进度，缩短重启后的首次查询。
- 每次查询按源文件变化补读或重建对应记录，继续汇总当前时间范围内的用量。

## Capabilities

### New Capabilities

- `usage-startup`: 重启后复用本机用量索引。

### Modified Capabilities

无。

## Impact

用量 MCP 服务在 `CODEX_HOME` 下保存独立的本地索引。
