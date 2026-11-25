## ADDED Requirements

### Requirement: 全局用量查询
系统 SHALL 按选定日期范围显示模型汇总和项目、会话、模型三级明细。

#### Scenario: 查看会话中的不同模型
- **WHEN** 用户展开包含两种模型的会话
- **THEN** 各模型分别显示用量，费用明细显示逐类 Token、适用单价和美元金额

#### Scenario: 指标缺失
- **WHEN** 遥测缺少完整请求耗时或价格依据
- **THEN** 界面分别显示未上报或待估算
