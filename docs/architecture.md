# 架构
Codex 向本机 OTLP/HTTP 接收器导出日志。接收器与 stdio MCP 服务分进程运行，通过启用 WAL 的 SQLite 共享请求记录。App Server 提供会话与项目元数据。React 页面只调用本地 MCP 工具。Windows 登录时启动脚本检查采集开关，已启用才运行接收器。
