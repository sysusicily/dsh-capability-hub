## ADDED Requirements

### Requirement: 分层发现 DSH Skill

系统 MUST 使用 `ctx.skills.snapshot({ cwd })` 获取当前工作区的 Skill 目录，MUST 展示 winning skill 的名称、描述、来源层、路径、模型/用户调用策略与启停状态。来源层 MUST 至少区分 `project-dsh`、`project-agents`、`custom`、`user-dsh`、`user-agents`、`bundled`。

#### Scenario: 同名 Skill
- **WHEN** 项目层与用户层存在同名 Skill
- **THEN** 页面只显示胜出的项目层 Skill
- **AND** 来源标记为 `project-dsh` 或 `project-agents`

#### Scenario: 随包 Skill
- **WHEN** 一个 Skill 来自 bundled 目录
- **THEN** 页面显示它，并标记为只读来源

### Requirement: 非破坏性停用与启用

系统 MUST 通过 `$DSH_HOME/capability-hub/disabled.json` 记录停用项，并注册一个高优先级只读 provider 以 mask 原 Skill。系统 MUST NOT 改写或删除原 Skill 文件来实现停用。停用后 MUST 同时从模型与用户调用面移除；启用后 MUST 恢复原 Skill。

#### Scenario: 停用
- **WHEN** 用户关闭一个 Skill 开关
- **THEN** manifest 增加该 Skill，mask provider 以 rank 0 覆盖它
- **AND** `ctx.skills.snapshot()` 返回的该 Skill 为不可调用

#### Scenario: 启用
- **WHEN** 用户重新打开开关
- **THEN** manifest 删除该 Skill，mask 失效
- **AND** 原来源重新胜出

#### Scenario: 插件卸载
- **WHEN** 能力中心插件被卸载
- **THEN** mask provider 注销，所有 Skill 恢复原状

### Requirement: 停用状态持久化

停用 manifest MUST 使用版本化 JSON，包含 `name`、`path`、`source`、`disabledAt`。manifest 损坏时 MUST 备份损坏文件并以空状态继续，MUST NOT 阻止插件启动。

#### Scenario: manifest 损坏
- **WHEN** `disabled.json` 不是合法 JSON
- **THEN** 系统重命名为 `.corrupt-<timestamp>` 并继续启动
- **AND** 页面显示一条 warning

### Requirement: 从目录安装 Skill

系统 MUST 支持从本地目录安装 Skill 到 `$DSH_HOME/skills/<name>`。目录 MUST 含 `SKILL.md`；frontmatter MUST 含 `name` 与 `description`，`name` MUST 匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$` 且与请求名一致。目标已存在时 MUST 拒绝覆盖。

#### Scenario: 安装合法目录
- **WHEN** 用户选择一个含合法 `SKILL.md` 的目录
- **THEN** 系统复制到 user-dsh 根
- **AND** 刷新后 Skill 出现在 DSH 列表

#### Scenario: frontmatter 不合法
- **WHEN** `name` 不是 kebab-case 或与请求名不一致
- **THEN** 系统拒绝安装并返回 frontmatter 错误
- **AND** 不留下目标目录

### Requirement: 从单文件安装 Skill

系统 MUST 支持从本地 `.md` 文件安装 Skill。文件 MUST 含合法 frontmatter；安装目标为 `$DSH_HOME/skills/<name>.md`。目标已存在时 MUST 拒绝覆盖。

#### Scenario: 安装单文件
- **WHEN** 用户选择一个合法 `.md` 文件
- **THEN** 文件复制到 user-dsh 根并以 `<name>.md` 命名
- **AND** 刷新后出现在列表

### Requirement: 从 Git 安装 Skill

系统 MUST 支持从 Git 地址安装 Skill。地址 MUST 仅接受 `https://`、`ssh://`、`git@`；系统 MUST 使用不含 shell 的 `spawn('git', ['clone','--depth','1','--',url,tmp])`，并设置超时。克隆后 MUST 校验 `SKILL.md`，失败时清理临时目录。

#### Scenario: 克隆成功
- **WHEN** 用户输入一个可访问的 Git 地址
- **THEN** 系统浅克隆到临时目录，校验后复制到 user-dsh 根
- **AND** 清理临时目录

#### Scenario: 协议被拒
- **WHEN** 用户输入 `file://` 或任意非白名单协议
- **THEN** 系统拒绝并提示只支持 https/ssh/git
- **AND** 不启动子进程

#### Scenario: 克隆超时
- **WHEN** git clone 超过 60 秒
- **THEN** 系统终止子进程，清理临时目录并返回超时错误

### Requirement: 卸载 Skill 到回收站

系统 MUST 仅允许卸载位于可写 DSH 根下的 Skill（`user-dsh`，或位于当前项目根下的 `project-dsh`）。卸载 MUST 移动到 `$DSH_HOME/capability-hub/trash/<timestamp>-<name>/`，并返回可撤销 token。`bundled`、`custom`、其它 Agent 来源 MUST 只读。

#### Scenario: 卸载 user-dsh Skill
- **WHEN** 用户确认卸载一个 `user-dsh` Skill
- **THEN** 目录移动到 trash，Skill 从列表消失
- **AND** 5 秒内撤销会把目录移回原位

#### Scenario: 随包 Skill
- **WHEN** 用户尝试卸载 `bundled` Skill
- **THEN** 垃圾桶禁用，tooltip 说明只读
- **AND** 用户仍可停用

### Requirement: 查看 Skill 定义

系统 MUST 支持读取 Skill 的 frontmatter 与正文，并在抽屉“定义”tab 中展示。正文 MUST 截断到安全长度（≤ 8KB）后再返回 Client，MUST NOT 返回未转义的可执行内容。

#### Scenario: 查看完整定义
- **WHEN** 用户点击“查看完整定义”
- **THEN** 抽屉加载并展示 frontmatter 与正文
- **AND** 内容按纯文本渲染

### Requirement: 安装刷新与 pending 状态

安装完成后系统 MUST 允许文件 watcher 刷新目录；若 300ms 后 `ctx.skills.snapshot()` 仍未包含新 Skill，系统 MUST 返回 `pendingRefresh: true`，页面显示“已安装，等待目录刷新”，并安排重试。系统 MUST NOT 重复复制同一 Skill。

#### Scenario: watcher 延迟
- **WHEN** 安装成功但快照尚未刷新
- **THEN** 页面显示 pending 提示
- **AND** 2 秒后重试快照，不再次写入文件
