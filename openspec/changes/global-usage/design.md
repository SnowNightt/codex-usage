## Context
需求和示意图位于根目录。第一版仅覆盖全局面板。

## Decisions
查询时只读扫描 Codex 的活动和归档会话，包括 JSONL 和 Zstandard 压缩会话。MCP 进程记住未压缩文件的已读位置，并缓存压缩会话。逐请求用量优先使用 `token_usage_record.usage`，按会话 ID 和响应 ID 去重。旧版 `token_count` 只在累计 Token 变化时计入 `last_token_usage`，并跳过同一请求已有逐请求记录的快照。模型取自轮次上下文，会话名称取自本地索引，项目归属由 App Server 提供。

费用按日志中的配置档位估算，缺少计价依据的请求显示「待估算」。本版面板暂缓 TPS。

## Risks
历史覆盖取决于本机保存的逐请求记录。模型与档位来自本地记录的配置，服务端重路由可能产生差异。
