## ADDED Requirements

### Requirement: 第三方 Agent 只读发现

系统 MUST 只读扫描本机第三方 Agent 的 MCP 配置与 Skill 目录。扫描 MUST 覆盖 Claude Code、Cursor、CodeBuddy、WorkBuddy、Codex、OpenCode、VS Code 与 Windsurf 的已知路径；路径不存在时 MUST 标记该来源不可用而不报错。

#### Scenario: 发现 Claude Code 配置
- **WHEN** `~/.claude.json` 或 `~/.claude/settings.json` 存在且包含 `mcpServers`
- **THEN** 页面在 Claude Code 视图列出这些 MCP
- **AND** 不修改这些文件

#### Scenario: 来源不存在
- **WHEN** 某 Agent 的配置与 Skill 目录都不存在
- **THEN** 该 Agent 仍出现在导航中，计数为 0
- **AND** 页面不显示错误 Toast

### Requirement: 配置格式解析

系统 MUST 支持 JSON、JSONC 与 TOML。JSONC MUST 允许注释与尾逗号；TOML MUST 支持 `[mcp_servers.NAME]`。系统 MUST 识别 `mcpServers`、`servers`、`mcp`、`mcp_servers` 容器，以及数组和单 server 对象。

#### Scenario: 带注释的 Cursor 配置
- **WHEN** `~/.cursor/mcp.json` 含 `//` 注释
- **THEN** 系统仍能解析出服务器

#### Scenario: Codex TOML
- **WHEN** `~/.codex/config.toml` 含 `[mcp_servers.docs]` 且 `command = "npx"`
- **THEN** 系统归一化为一个 stdio MCP

### Requirement: 归一化与去重

系统 MUST 把不同 Agent 的字段归一化为 `{ name, transport, command, args, env, cwd, url, headers, source, projectScope }`。系统 MUST 按 `kind + 规范化名称` 去重，MUST 合并 `installedScopes`，并在同一 key 冲突时优先保留 DSH 项。

#### Scenario: 同名服务器
- **WHEN** DSH 与 Cursor 都有名为 `github` 的 MCP
- **THEN** 页面只显示一个 `mcp:github`
- **AND** 安装范围同时包含 DSH 与 Cursor

#### Scenario: 同名不同配置
- **WHEN** 两个 Agent 的 `github` 命令不同
- **THEN** 页面仍折叠为一项，展开详情时显示当前归属来源
- **AND** 不会自动覆盖任何一方

### Requirement: 禁止写第三方配置

系统 MUST NOT 修改、删除、重命名或移动任何第三方 Agent 的配置文件与 Skill 目录。所有第三方路径 MUST 以只读方式打开；导入操作只能写入 DSH。

#### Scenario: 尝试安装到 Cursor
- **WHEN** 用户点击 Cursor 的 scope chip 或“安装到其它 Agent”
- **THEN** 控件禁用，不发生任何文件写入
- **AND** tooltip 说明只写 DSH

#### Scenario: 导入 DSH
- **WHEN** 用户从 Claude Code 引入一个 MCP
- **THEN** 只新增 DSH row
- **AND** Claude Code 的配置文件 mtime 与内容不变

### Requirement: 引入所选能力到 DSH

系统 MUST 支持按 key 导入一个或多个第三方能力到 DSH。MCP MUST 写成独立 server row；Skill MUST 复制到 `$DSH_HOME/skills`。已存在的同名项 MUST 跳过并报告，不得静默覆盖。

#### Scenario: 导入单个 MCP
- **WHEN** 用户点击某个第三方 MCP 的“引入”
- **THEN** DSH 新增对应 row，安装范围更新
- **AND** Toast 显示成功并可在 5 秒内撤销

#### Scenario: 批量引入
- **WHEN** 用户在“待引入”点击“一键引入全部”
- **THEN** 系统按顺序导入所有缺失项
- **AND** 返回每项成功/跳过/失败汇总

### Requirement: 导入时的凭据占位符

从第三方导入 MCP 时，系统 MUST 把敏感字段替换为 `${credential:CH_<SERVER>_<FIELD>}`，MUST NOT 复制明文。若值带有 `Bearer ` / `Basic ` / `Token ` 前缀，MUST 保留前缀。导入结果 MUST 标记 `needsCredential`，直到对应引用可解析。

#### Scenario: 导入 GitHub token
- **WHEN** Claude Code 配置含 `GITHUB_TOKEN: "ghp_xxx"`
- **THEN** DSH row 中该值为 `${credential:CH_GITHUB_GITHUB_TOKEN}`
- **AND** 导出与快照不包含 `ghp_xxx`

#### Scenario: Authorization 头
- **WHEN** 第三方配置含 `Authorization: "Bearer sk-xxx"`
- **THEN** DSH 配置写入 `Authorization: "Bearer ${credential:CH_<SERVER>_AUTHORIZATION}"`

### Requirement: 导入 Skill

系统 MUST 从第三方 Skill 目录复制目录或 `.md` 文件到 DSH user-dsh 根，并执行与本地安装相同的 frontmatter、路径与 symlink 校验。源目录 MUST 保持只读。

#### Scenario: 导入 Cursor Skill
- **WHEN** 用户引入 `~/.cursor/skills/review`
- **THEN** 系统复制到 `$DSH_HOME/skills/review`
- **AND** 原目录内容与权限不变

### Requirement: 解析失败与部分成功

单个配置文件损坏 MUST NOT 阻止其它来源扫描。系统 MUST 在快照 `warnings` 中记录文件路径与脱敏错误，并在页面提示。导入批量操作 MUST 返回逐项结果，不得把部分失败报告为全部成功。

#### Scenario: 一个文件损坏
- **WHEN** `~/.codebuddy/mcp.json` 不是合法 JSON
- **THEN** CodeBuddy 视图为空或只显示可解析来源
- **AND** 页面显示该文件的 warning，其它 Agent 正常

### Requirement: 第三方状态真实性

第三方 MCP MUST 显示“已配置”，MUST NOT 显示“已连接”；工具数 MUST 显示“未探测”。第三方 Skill MUST 显示“已配置”或“只读”，不得伪造启用/禁用运行态。

#### Scenario: 第三方徽章
- **WHEN** 页面渲染一个 Claude Code MCP
- **THEN** 状态徽章为“已配置”，元信息不显示工具数或显示“未探测”
