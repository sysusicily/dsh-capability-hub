## ADDED Requirements

### Requirement: 插件挂载与入口

系统 MUST 以 DSH bundle 形式挂载 `dsh-capability-hub`，在 `sidebar.panellist` 注册图标入口，并在 `main` 的 `dsh-capability-hub` key 下渲染整页。页面 MUST 不依赖当前会话，在没有选中会话时仍可打开。

#### Scenario: 从侧栏打开能力中心
- **WHEN** 用户点击左侧栏的 Capability Hub 图标
- **THEN** 中栏显示能力中心整页，页内标题、导航与原型一致
- **AND** 关闭或切换会话不会卸载该页面

#### Scenario: 插件未激活
- **WHEN** Host 侧插件启动失败
- **THEN** 侧栏入口不出现，宿主其它页面不受影响

### Requirement: 原型结构与视觉复刻

页面 MUST 复刻 `capability-hub.html` 的 DOM 层级、236px 页内左栏、顶栏、页头、统计、工具栏、卡片/列表、抽屉、弹窗与 Toast。所有类名 MUST 使用 `ch-` 前缀，所有 CSS 变量 MUST 使用 `--ch-` 前缀，所有选择器 MUST 限定在 `.dsh-capability-hub` 下，不得污染宿主样式。

#### Scenario: 视觉对照
- **WHEN** 在 1440px 宽度下并排打开原型与实现
- **THEN** 颜色、字号、间距、圆角、阴影、图标与原型一致
- **AND** 页面外部的宿主元素样式不受影响

#### Scenario: 宿主深色主题
- **WHEN** 宿主处于深色主题
- **THEN** 能力中心仍以原型浅色工作区呈现，文字与控件保持可读

### Requirement: 三种视图与导航

页面 MUST 提供“DSH 能力 / 其它 Agent / 待引入”三种视图；其它 Agent 视图 MUST 提供“全部 + 各 Agent”子导航；每个导航项 MUST 显示实时计数。

#### Scenario: 切换视图
- **WHEN** 用户点击“其它 Agent”
- **THEN** 列表只显示第三方 Agent 的能力，页头与面包屑切换为对应文案
- **AND** 子导航展开且默认选中“全部”

#### Scenario: 计数更新
- **WHEN** 一项能力被安装、卸载或启停
- **THEN** 相关导航计数与统计卡片在不刷新页面的情况下更新

### Requirement: 统计与工具栏

页面 MUST 显示四张统计卡，并按当前视图、类型筛选和可见数据计算数值。工具栏 MUST 提供类型分段、状态筛选、排序、结果计数与列表/卡片切换；待引入视图 MUST 额外提供差异分段与“一键引入全部”。

#### Scenario: 类型筛选
- **WHEN** 用户选择“MCP”
- **THEN** 只显示 MCP 项，统计与结果计数同步更新
- **AND** 状态筛选只提供 MCP 可用状态

#### Scenario: 外部视图统计
- **WHEN** 当前视图为“其它 Agent”
- **THEN** 第二张统计卡显示“已配置”而不是“连接正常”
- **AND** 第四张统计卡显示“待引入”数量

### Requirement: 搜索、筛选、排序与空态

页面 MUST 支持按名称、标识、描述、key、来源、目标搜索；MUST 支持类型与状态筛选；MUST 支持默认/名称/状态排序。无结果时 MUST 显示与原型一致的空态，并提供“清空筛选”。

#### Scenario: 搜索命中
- **WHEN** 用户输入关键词
- **THEN** 列表只保留匹配项，计数同步更新

#### Scenario: 清空筛选
- **WHEN** 用户点击空态中的“清空筛选”
- **THEN** 搜索、类型与状态筛选全部复位，列表恢复

### Requirement: 列表与卡片视图

页面 MUST 支持列表与卡片两种视图；卡片 MUST 显示头像、名称、状态徽章、类型徽章、描述、元信息、安装范围 chips 与操作按钮；列表/卡片切换 MUST 保持当前筛选与选中状态。

#### Scenario: 切换为卡片
- **WHEN** 用户点击卡片视图按钮
- **THEN** 列表使用 `auto-fill minmax(330px, 1fr)` 网格，卡片操作区横向排列

### Requirement: 详情抽屉

点击卡片 MUST 打开右侧抽屉。MCP 抽屉 MUST 包含“概览 / 配置 / 安装范围 / 工具”四个 tab；Skill 抽屉 MUST 包含“概览 / 定义 / 安装范围”三个 tab。抽屉 MUST 显示真实状态、标识、入口/连接方式、工具数或调用方式、最近更新与说明；失败/待授权状态 MUST 显示真实诊断。

#### Scenario: 打开 MCP 详情
- **WHEN** 用户点击一个 MCP 卡片
- **THEN** 抽屉从右侧滑入，默认显示概览
- **AND** 可按 tab 查看配置、安装范围与工具列表

#### Scenario: 打开 Skill 详情
- **WHEN** 用户点击一个 Skill 卡片
- **THEN** 抽屉不显示“工具” tab
- **AND** “定义” tab 显示 frontmatter 与正文摘要

### Requirement: 安装范围矩阵

抽屉的“安装范围”MUST 显示 DSH 与所有已发现 Agent 的安装状态。DSH 行 MUST 可切换安装/卸载；其它 Agent 行 MUST 显示只读状态，按钮禁用并说明不会写入该 Agent。

#### Scenario: 只读 Agent 行
- **WHEN** 用户查看“安装范围”中的 Cursor 行
- **THEN** 状态显示“已安装”或“未安装”
- **AND** 操作按钮禁用，tooltip 说明当前策略只写 DSH

### Requirement: 安装、卸载、记录与集成弹窗

页面 MUST 提供安装能力弹窗（粘贴配置 / 本机发现 / Skill 来源 / 索引）、卸载确认弹窗、操作记录弹窗与集成说明弹窗。弹窗 MUST 使用遮罩、焦点管理与退出动画；卸载确认 MUST 显示影响预览。

#### Scenario: 卸载确认
- **WHEN** 用户点击垃圾桶
- **THEN** 打开卸载确认弹窗，显示该能力当前安装范围与受影响工具/Skill
- **AND** 确认后才执行删除

### Requirement: Toast 与 5 秒撤销

每个可逆变更 MUST 显示带“撤销”的 Toast；撤销窗口 MUST 为 5 秒。点击撤销 MUST 调用 Host 的反向操作并刷新快照；超时后撤销 MUST 失效并提示。

#### Scenario: 撤销删除
- **WHEN** 用户删除一个能力并在 5 秒内点击“撤销”
- **THEN** 能力恢复到删除前状态，列表刷新
- **AND** Toast 显示“已撤销”

#### Scenario: 撤销过期
- **WHEN** 用户在 5 秒后点击已消失的撤销入口或 Host 返回过期
- **THEN** 页面提示“撤销已过期”，不执行部分回滚

### Requirement: 键盘与可访问性

页面 MUST 支持 `⌘/Ctrl + K` 聚焦搜索、`Esc` 关闭弹窗/抽屉、卡片 `Enter` 打开详情。交互控件 MUST 有可读的 `aria-label`；抽屉与弹窗 MUST 管理焦点并在关闭后恢复焦点。

#### Scenario: Esc 关闭
- **WHEN** 抽屉和弹窗同时打开且用户按 `Esc`
- **THEN** 先关闭弹窗，再按一次关闭抽屉

### Requirement: 响应式布局

页面 MUST 在 1180px、860px、520px 三个断点按原型折叠：统计两列/一列、页内左栏转为顶部横向导航、抽屉全宽、弹窗底部贴边、卡片单列。断点 MUST 基于能力中心容器宽度，避免宿主中栏变窄时布局失真。

#### Scenario: 窄容器
- **WHEN** 能力中心容器宽度小于 860px
- **THEN** 页内左栏变为顶部横向导航，抽屉占满宽度

### Requirement: 导出 JSON

页面 MUST 支持导出当前可见能力为 JSON；导出内容 MUST 包含生成时间、当前视图、Agent 与 items，并 MUST 标记 `secretFieldsMasked: true`。任何明文凭据 MUST NOT 出现在导出内容中。

#### Scenario: 导出掩码配置
- **WHEN** 用户点击“导出 JSON”
- **THEN** 浏览器下载 `capability-hub-export.json`
- **AND** 所有敏感字段为 `••••••••` 或 `${credential:REF}`

### Requirement: dsh-only 写入策略

页面 MUST 以“只写 DSH”为默认策略。除 DSH 外的安装范围 chip、抽屉 footer 的“安装到其它 Agent”、安装弹窗的目标选择 MUST 保留原型视觉位置但禁用，并向用户说明原因。把第三方能力引入 DSH MUST 保持可用。

#### Scenario: 禁用第三方安装
- **WHEN** 用户悬停或聚焦非 DSH 的 scope chip
- **THEN** 控件不触发安装/卸载，tooltip 说明“只读，不会修改该 Agent 配置”

### Requirement: 真实状态展示

第三方 Agent 的能力 MUST 显示“已配置”，MUST NOT 显示“已连接”。工具数未知时 MUST 显示“未探测”，最近更新时间未知时 MUST 显示“—”。失败原因 MUST 使用真实诊断，不得硬编码示例错误。

#### Scenario: 第三方 MCP 状态
- **WHEN** 用户在其它 Agent 视图查看一个 MCP
- **THEN** 徽章显示“已配置”，元信息显示“未探测”工具数
