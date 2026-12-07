## ADDED Requirements

### Requirement: 粘贴配置 Host 侧解析

安装弹窗的“粘贴配置”MUST 把文本发送到 Host 解析，Client MUST NOT 自行解析并回传明文。Host MUST 返回一次性 token、脱敏预览项与 warnings；token MUST 在 10 分钟后失效且只能使用一次。

#### Scenario: 解析 JSON
- **WHEN** 用户粘贴 `{ "mcpServers": { "docs": { "url": "https://example.com/mcp" } } }`
- **THEN** Host 返回一个 HTTP 预览项，配置值已脱敏
- **AND** Client 只拿到 token 与预览，不拿到明文

#### Scenario: token 过期
- **WHEN** 用户在 10 分钟后使用旧 token 安装
- **THEN** Host 拒绝并返回 token 过期
- **AND** 页面提示重新解析

### Requirement: 粘贴配置格式识别

粘贴解析 MUST 支持 JSON、JSONC 与 TOML，MUST 识别 `mcpServers`、`servers`、`mcp`、`mcp_servers`、数组与单 server 对象。无法识别时 MUST 返回空列表与可读 warning，不得抛出未处理异常。

#### Scenario: 多服务器 JSON
- **WHEN** 用户粘贴含两个 server 的 `mcpServers`
- **THEN** 预览显示两项，均可单独勾选

#### Scenario: 非法文本
- **WHEN** 用户粘贴纯文本
- **THEN** 预览为空并显示“未识别到 MCP 配置”
- **AND** 安装按钮保持禁用

### Requirement: 预览与勾选

安装弹窗 MUST 显示解析预览列表，每项包含名称、传输方式、目标摘要与勾选框。默认 MUST 全选；用户 MUST 能取消个别项。未勾选任何项时 MUST 阻止安装并提示。

#### Scenario: 取消一项
- **WHEN** 用户取消第二项的勾选并点击安装
- **THEN** 只安装第一项

### Requirement: 安装所选 MCP

安装所选 MUST 复用 MCP row 写入管线。每项 MUST 独立报告成功、跳过或失败；同名已存在 MUST 跳过。全部成功或部分成功后 MUST 返回汇总与可撤销 token。

#### Scenario: 安装两项
- **WHEN** 用户选中两个不冲突的配置并确认
- **THEN** DSH 新增两行 server row
- **AND** Toast 显示安装数量，5 秒内可整体撤销

### Requirement: Skill 来源安装

“Skill 来源”MUST 支持本地目录、`SKILL.md`/`.md` 文件与 Git 地址。名称 MUST 为 kebab-case；路径 MUST 非空。系统 MUST 在写入前校验 frontmatter，失败时不得留下目标。

#### Scenario: 名称非法
- **WHEN** 用户输入 `PDF Reader`
- **THEN** 系统提示名称必须为 kebab-case
- **AND** 不执行复制或克隆

#### Scenario: 路径为空
- **WHEN** 用户未填写路径就点击安装
- **THEN** 安装按钮无效或返回校验错误

### Requirement: 内置索引

“索引”tab MUST 从随包 `catalog/catalog.json` 读取能力条目，MUST NOT 访问网络。每项 MUST 显示名称、描述、类型与安装量（来自本地目录数据）；安装 MUST 复用同一安装管线。

#### Scenario: 安装索引项
- **WHEN** 用户点击一个内置索引项的“安装”
- **THEN** 系统按该项类型创建 MCP row 或复制 Skill
- **AND** 不执行索引提供的任意脚本

#### Scenario: 空索引
- **WHEN** `catalog.json` 缺失或为空
- **THEN** 索引 tab 显示空态
- **AND** 其它安装来源不受影响

### Requirement: 安装目标固定 DSH

安装弹窗的“安装到”MUST 固定为 DSH，选择器 MUST 禁用并说明当前策略。系统 MUST NOT 提供任何写入第三方 Agent 的安装路径。

#### Scenario: 目标选择器
- **WHEN** 用户打开安装弹窗
- **THEN** 目标显示 DeepSeek Harness 且不可更改
- **AND** 旁边显示“当前策略仅写入 DSH”

### Requirement: 安装错误与回滚

任一步骤失败 MUST 返回可读错误，MUST 清理临时文件与未完成的目标。批量安装 MUST 继续处理后续项，并在汇总中标记失败项；MUST NOT 把部分失败报告为全部成功。

#### Scenario: 第二项失败
- **WHEN** 批量安装中第二项因名称冲突失败
- **THEN** 第一项保持已安装，第二项标记跳过/失败
- **AND** 汇总列出两项结果

#### Scenario: 复制中断
- **WHEN** Skill 复制过程中发生 I/O 错误
- **THEN** 系统删除未完成的目标目录
- **AND** 原来源保持不变

### Requirement: 输入限制与安全

系统 MUST 限制单个配置文件读取 ≤ 2MB、粘贴文本 ≤ 1MB、Git 克隆 ≤ 60 秒。系统 MUST 拒绝路径穿越、指向允许根之外的 symlink、非白名单 Git 协议与包含控制字符的名称。

#### Scenario: 超大文件
- **WHEN** 一个第三方配置文件超过 2MB
- **THEN** 系统跳过该文件并记录 warning
- **AND** 不把内容读入内存

#### Scenario: 路径穿越
- **WHEN** Skill 名称或来源路径解析后落在目标根之外
- **THEN** 系统拒绝安装
- **AND** 不创建任何目标文件
