# Codex 用量统计插件

在 Windows 版 Codex 里查看用量和执行过程。可以从整体用量钻取到项目、会话、轮次和单次模型请求，看到用了什么模型、消耗了多少 Token、按 API 价格折合多少美元，以及 Codex 每轮做了什么。

## 1. 会话侧栏

Codex 左侧主导航提供「用量统计」入口，点击打开全局汇总。当前聊天的右侧可以手动打开「会话用量」面板，边工作边查看该会话的输入和输出 Token、缓存命中率、最近一次模型请求的平均 TPS，并可展开查看已记录的逐轮历史。界面中的 Token 用量同时显示对应的 API 等值金额。插件入口可参考 OpenAI 的全局入口和会话入口。实际显示位置和刷新行为以 Windows 客户端验收为准。[官方侧栏扩展文档](https://developers.openai.com/plugins/build/extensions#sidebar-apps)

![会话侧栏概念图，右侧展示会话指标和逐轮执行时间线](images/01-session-panel.png)

侧栏图为早期草图，美元金额的显示规则见第 4 节。

## 2. 全局用量汇总

- **按模型汇总。** 在选定时间范围内，显示所有模型合计用量和 API 等值金额，以及每个模型的总 Token 和对应金额。
- **按项目查看会话。** 展开项目看各会话，再展开会话看实际使用过的模型。每个模型行显示 Token、API 等值、平均 TPS 和缓存命中率。同一会话切换模型时，各模型的用量分别统计。
- **查看费用组成。** 选中一行，可查看未命中输入、缓存命中输入和输出 Token 的数量、对应费用及适用单价。

![全局用量汇总概念图，上方按模型统计，下方按项目、会话和模型展开](images/02-usage-overview.png)

## 3. 会话明细

- **会话概览**显示项目、会话名称、总耗时、轮数、工具调用次数，以及总 Token、输入 Token、输出 Token 和各自的 API 等值金额。
- **时间线**默认打开。每轮收起时显示任务摘要、用到的模型、工具调用次数、Token 和金额。展开后按时间查看已记录的模型请求、已完成的工具调用、文件修改和测试。工具步骤有相应历史数据时显示执行结果、耗时、文件路径、退出码或测试结果。
- **模型用量**提供独立标签页，列出会话内每个模型的请求次数、输入和输出 Token、API 等值金额、平均 TPS 和缓存命中率。
- **请求明细**在选中一次模型请求时打开，显示使用的模型、耗时、平均 TPS、缓存命中率，以及未命中输入、缓存命中输入和输出的 Token 与美元拆分。工具行展示操作和结果，Token 及费用归到模型请求。

![会话明细概念图，中间是逐轮时间线，右侧是选中请求的用量与费用](images/03-session-details.png)

## 4. 指标与金额口径

| 指标 | 统计方式 |
| --- | --- |
| Token 用量 | 使用模型请求返回的计数。可按请求、轮次、会话、项目和模型汇总。上报缺失时显示「未上报」。 |
| 缓存命中率 | 命中的输入 Token ÷ 总输入 Token。汇总时先分别累加分子和分母，再计算比率。 |
| 平均 TPS | 单次请求用输出 Token ÷ 请求耗时。多个请求汇总时用有完整数据的请求计算总输出 Token ÷ 总请求耗时。请求耗时包含等待时间。缺少可对应到该请求的耗时时显示「未上报」。 |
| API 等值（USD） | 逐请求匹配模型和适用的 API 档位，把未命中输入、缓存命中输入和输出分别按对应单价折算，再加总。有可计价的缓存写入时计入费用。价格或用量缺失的请求标为待估算。 |

API 等值用于比较同样用量走 API 大约需要多少美元。Codex 实际扣费以账户账单为准。三张概念图均使用示例数据，图中的费用按示例请求适用的 Standard 短上下文价格折算。[OpenAI API 定价](https://developers.openai.com/api/docs/pricing)

## 5. 数据来源与边界

第一版面向 Windows 上的本地 Codex 会话，采用官方 OpenTelemetry（OTel）日志导出。用户首次启用采集时，将 Codex 的 OTLP/HTTP 日志导出配置指向 `127.0.0.1` 上的本地接收器。这条采集路径无需审查 Hooks。接收器按字段白名单提取会话标识、模型和 Token 计数等统计字段，SQLite 只保存统计所需的数据。Codex 批量导出日志，面板收到新记录后再更新。 [Codex 遥测文档](https://learn.chatgpt.com/docs/config-file/config-advanced#observability-and-telemetry)

**逐请求用量。** Windows Codex CLI 的模拟 HTTP 测试已确认，同一轮的两次请求会分别导出用量。随后用 Windows 桌面端同一版本的 Codex 可执行文件启动独立 App Server，以 GPT-6.2 Sol 发起真实 WebSocket 请求。一次工具调用前后的两笔请求分别上报 19,893 和 19,935 Token，记录包含会话标识、模型、输入、输出和缓存命中计数，与 App Server 用量通知一致。OTel 还上报了一条 WebSocket 预热完成记录，汇总时需识别预热。

**失败、取消和耗时。** 模拟 HTTP 429 时收到失败事件，未收到完成用量。取消真实请求后，App Server 再次发出上一笔用量，累计值未变。随后重新发起请求，累计值正常增加。WebSocket 日志的 `duration_ms` 记录发送耗时，实测为 0–1 ms。此次采集未取得可关联完整耗时的请求标识，逐请求耗时和 TPS 仍待验证。接收器的重复投递去重也待验证。

**会话历史。** 时间线通过 App Server 的只读接口获取已保存的工具步骤和推理摘要。实测从当前桌面会话读到了 3 轮、58 条历史条目，其中 19 条命令执行记录均带轮次标识、时间戳和退出码。仅使用 OTel 日志将用量关联到具体轮次和请求仍待验证。[Codex App Server 文档](https://learn.chatgpt.com/docs/app-server)

用户可停止采集并清除本地统计。若提交公开插件目录，按发布指南说明采集字段、用途、存储和保留方式，以及用户控制入口。 [OpenAI 使用条款](https://openai.com/policies/terms-of-use/) · [插件发布指南](https://developers.openai.com/plugins/plugin-guidelines)

## 6. 开发技术栈

| 模块 | 选型 | 用途 |
| --- | --- | --- |
| 语言与运行时 | TypeScript、Node.js 24 LTS | 采集器、MCP 服务和统计逻辑共用事件与查询结果类型。 |
| 桌面面板 | React、Vite、MCP Apps SDK、`@openai/mcp-extensions` | 将前端打包为 MCP App 的 HTML 资源，复用组件实现全局 `global` 入口和会话 `thread` 入口。 |
| 本地查询服务 | TypeScript、MCP TypeScript SDK、stdio | 向面板提供按时间、项目、会话、轮次和模型查询的只读工具。面板打开时增量刷新用量。 |
| 用量采集 | Codex OTel 日志导出、Node.js 本地 OTLP/HTTP 接收器 | 读取带 Token 计数的 `response.completed` 记录。桌面其他传输的解析规则以实测结果为准。 |
| 本地存储 | SQLite、Node.js 内置 `node:sqlite`、SQL、WAL | 保存用量记录和关联标识，支持采集写入与面板查询并行。 |
| API 等值估算 | 带生效日期的本地 JSON 价目表、整数定点计算 | 按请求适用的模型与档位计价，汇总后按界面精度舍入。 |
| 验证 | `node:test`、模拟 OTLP 负载、Windows 桌面实测 | 覆盖同一轮多次请求、跨会话隔离、缺失计数、价格匹配和两个面板入口。 |

数据从 Codex 经 OTLP/HTTP 进入本地接收器，写入 SQLite，再通过本地 stdio MCP 服务供面板查询。App Server 用于补充实际可获得的会话信息和历史。 [MCP 扩展 SDK](https://github.com/openai/mcp-extensions/tree/main/typescript) · [Node.js SQLite 文档](https://nodejs.org/docs/latest-v24.x/api/sqlite.html)
