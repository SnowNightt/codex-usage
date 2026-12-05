主题清单在 `ui/themes/index.ts` 登记每套主题的稳定 ID、显示名称、顶栏布局、统计页布局和会话页布局，并引入各自样式。三份样式以 `?inline` 导入，在模块加载时通过 `document.adoptedStyleSheets` 注入，不生成内联 `<style>` 元素：桌面宿主把面板放在 `codex-sandbox` 协议的独立沙箱会话里，内联样式在该沙箱中不生效，构造式样式表不受此限制。样式通过文档根元素的 `data-usage-theme` 限定作用范围：默认主题的样式由原有三个 CSS 文件加前缀迁入 `ui/themes/default/theme.css`，仅 `*` 与 `body` 的基础重置保持全局；墨账主题的样式写在 `ui/themes/ink-ledger/theme.css`。主题选择器的骨架放在 `ui/themes/picker.css`，配色由各主题的 `--picker-*` 变量提供，因此入口在两套主题里位置和尺寸一致、配色随主题。

切换主题只换呈现，不重新查询。统计页的范围、模型选择和展开状态放在 `ui/statistics-panel.tsx`，会话页的时间线查询、快照释放、轮次、步骤和口径放在 `ui/session-panel.tsx`。两个容器不随主题变化，主题布局以 `key={theme.id}` 挂在其下，切换时只卸载并重新挂载布局组件。布局组件只接收数据和回调，共享 `ui/receipt.tsx`、`ui/action-row.tsx`、`ui/action-body.tsx`、`ui/timeline-format.ts` 和 `ui/statistics-model.ts`，两套主题不复制查询逻辑。操作行按行类名与部件前缀参数化，默认主题传 `action-row` 与 `action`，墨账传 `ink-act`。

主题偏好只存一个字段。`server/settings.ts` 按 `server/rollout.ts` 的规则定位 Codex 主目录，读写 `CODEX_HOME/codex-usage/settings.json`，文件不存在时返回 `default`。`server/mcp.ts` 注册仅面板可调用的 `get_theme` 与 `set_theme`，服务端不校验主题 ID，未知 ID 由面板回落到默认主题。面板打开时读取一次主题，读取期间不渲染内容，用量查询同时启动；选择器先应用新主题再按选择顺序串行提交写入，失败时在面板显示提示。

墨账按原型 `design/ink-ledger.html` 的视觉语言实现。每日墨迹柱的数据来自 `server/report.ts` 新增的 `usageSeries`：范围不超过两天时按小时分桶，否则按天分桶，桶按本地时区对齐并补齐空桶。柱数随范围变化（24 小时 25 根、7 天 8 根、30 天 31 根），柱下日期标签按柱数间隔显示，峰值柱用朱红。接入真实数据后另有两处调整：会话页在原型里没有会话入口，增加一个按项目分组的会话选择框；统计页增加「全部」入口回到全局汇总。数字滚动只在布局首次挂载时播放，后续数据刷新直接更新数值。内容区切换使用约 200 毫秒的淡入，顶栏不动。
