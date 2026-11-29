## Why

用户需要在会话用量中查看各模型每秒产生的输出 Token。

## What Changes

- 在「Token 统计 → 项目与会话」添加 TPS 列，只在模型行显示。
- 使用本地会话日志里的逐请求输出用量和整轮耗时计算 TPS。

## Capabilities

### Modified Capabilities

- `global-usage` 在项目、会话、模型三级用量表中展示按会话分组的模型 TPS。
