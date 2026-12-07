## ADDED Requirements

### Requirement: 列出 DSH MCP 能力

系统 MUST 合并三类 MCP 来源：本插件插入的 profile row、其它 profile/bundle row、`mcpManager.config.servers` 继承条目。每项 MUST 包含名称、描述、传输方式、目标、运行状态、工具信息、配置来源与管理能力标记。

#### Scenario: 合并来源
- **WHEN** profile 中同时存在插件插入 row 与 `mcpManager` 继承条目
- **THEN** 页面都显示，并分别标记为可管理或只读
- **AND** 同名条目只显示一次，合并安装范围与状态

#### Scenario: 禁用 row
- **WHEN** 一个 server row 的 `disabled` 为 true
- **THEN** `mcpManager` 不返回该实例时，页面仍显示该项，状态为“已停用”

### Requirement: 新增 MCP row

系统 MUST 通过 `configEditor.insert` 写入独立 `@deepseek-ai/dsh-mcp-manager/server` row。row id MUST 唯一且可预测，serverName MUST 通过 MCP 名称校验；写入失败 MUST NOT 留下部分配置。

#### Scenario: 成功新增
- **WHEN** 用户提交一个合法的 stdio 配置
- **THEN** profile 补丁层新增一行 `insert` row
- **AND** Loader 热重载后该服务器出现在列表中

#### Scenario: 名称冲突
- **WHEN** 目标 serverName 已被 row 或 `mcpManager` 条目占用
- **THEN** 系统拒绝写入并返回冲突错误
- **AND** 页面提示用户重命名或跳过

### Requirement: 编辑 MCP 配置

系统 MUST 使用 `configEditor.editRow` 更新本插件插入的 row。编辑前 MUST 读取当前配置并脱敏；保存时 MUST 保留未修改的 `${credential:REF}`，并把用户新输入的明文秘密转换为凭据引用（凭据服务可用时）。

#### Scenario: 修改命令
- **WHEN** 用户把 `command` 从 `npx` 改为 `node`
- **THEN** row 配置原子更新，Loader 只重载该行
- **AND** 其它 server 不受影响

#### Scenario: 保存明文秘密
- **WHEN** 用户在一个 token 字段输入明文并保存
- **THEN** 系统将明文写入凭据存储并把配置改为 `${credential:REF}`
- **AND** 返回值与后续快照都不包含明文

### Requirement: 删除 MCP row

系统 MUST 只删除本插件插入的 row，并在删除前显示影响预览。删除 MUST 通过 `configEditor.remove` 完成，MUST 保留可撤销的原始 row 配置。

#### Scenario: 删除可撤销
- **WHEN** 用户确认删除一个 MCP
- **THEN** row 从 profile 补丁层移除，服务器工具下线
- **AND** 5 秒内撤销会以相同 id/config 重新插入

#### Scenario: 只读来源
- **WHEN** 目标是 bundle row 或 `mcpManager` 继承条目
- **THEN** 删除按钮禁用，tooltip 说明只读原因

### Requirement: 启停 MCP

系统 MUST 通过 `pluginManager.setPluginEnabled` 启停 row，MUST NOT 通过改写 `mcpManager.config.servers` 实现。对不可寻址或受保护的 row MUST 返回只读原因。

#### Scenario: 停用
- **WHEN** 用户关闭一个 MCP 开关
- **THEN** 对应 row 被 Loader 卸载，状态变为“已停用”
- **AND** 其工具从工具注册表移除

#### Scenario: 覆盖或需重启
- **WHEN** `setPluginEnabled` 返回 `overridden` 或 `restart-required`
- **THEN** 页面提示实际应用状态，不把开关伪装成已生效

### Requirement: 重启与探测

系统 MUST 支持 `mcpManager.restart(name)` 与 `mcpManager.probe(name)`。重启时页面 MUST 先显示“连接中”，完成后以真实状态替换；探测 MUST 返回连接结果与工具名，失败 MUST 返回阶段与诊断。

#### Scenario: 重启成功
- **WHEN** 用户点击“重启连接”
- **THEN** 状态先变为“连接中”
- **AND** 成功后变为“已连接”，工具列表刷新

#### Scenario: 探测失败
- **WHEN** 服务器在 connect 阶段失败
- **THEN** 返回 `stage: connect` 与脱敏后的错误
- **AND** 页面在抽屉中显示该诊断

### Requirement: 运行状态与工具展示

系统 MUST 把 MCP 客户端状态映射为页面状态：`connected`、`connecting`、`reconnecting`、`waiting-authorization`、`waiting-credentials`、`closed`、`failed`、`disabled`。已连接时 MUST 通过 `ctx.tools` 列出 `mcp__<serverName>__` 工具及描述；未连接时 MUST 显示提示而不是伪造工具。

#### Scenario: 待补凭据
- **WHEN** 状态为 `waiting-credentials`
- **THEN** 徽章显示“待补凭据”
- **AND** 抽屉提示需要补充对应的 `${credential:REF}`

#### Scenario: 已连接工具
- **WHEN** 服务器连接成功
- **THEN** “工具” tab 列出工具名与描述，数量与状态一致

### Requirement: 配置脱敏与凭据引用

读取 MCP 配置时，系统 MUST 递归掩码字段名命中 `key/token/secret/password/authorization/cookie/credential` 的值。展示、复制与导出 MUST 使用 `••••••••` 或 `${credential:REF}`；MUST NOT 返回明文。`${credential:REF}` 本身 MUST 原样保留以便编辑。

#### Scenario: 掩码嵌套环境变量
- **WHEN** 配置包含 `env.GITHUB_TOKEN`
- **THEN** 概览与配置 tab 显示掩码
- **AND** “复制（凭据用占位符）”输出 `${credential:...}`

#### Scenario: 保留已有占位符
- **WHEN** 配置值已经是 `${credential:GITHUB_TOKEN}`
- **THEN** 编辑草稿保留该占位符，不替换成掩码

### Requirement: 管理归属与只读规则

系统 MUST 区分 `inserted`、`bundle-or-inherited`、`manager-config` 三种归属。只有 `inserted` 允许编辑与删除；所有来源只要有可寻址 entryId 即可启停/重启；无 entryId 时 MUST 禁用对应操作。

#### Scenario: bundle row
- **WHEN** 一个 MCP 来自随包 patch
- **THEN** 可以查看、启停与重启
- **AND** 编辑与删除禁用

### Requirement: 失败与回滚

任何写入失败 MUST 返回可读错误，MUST NOT 让 profile 补丁层停留在不可解析状态。ConfigEditor 回滚后，页面 MUST 保持旧快照并提示失败原因。

#### Scenario: 非法配置
- **WHEN** 用户提交缺少 `command` 的 stdio 配置
- **THEN** 写入被拒绝，文件不变
- **AND** 页面指出缺失字段
