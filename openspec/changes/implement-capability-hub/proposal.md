## Why

DeepSeek Harness 的 MCP 服务器与 Skill 目前分散在 profile 补丁层、`mcpManager` 运行时、多个 Skill 根目录，以及本机其它 Agent 的配置中。用户缺少一个统一、可视化、可撤销的管理面；`capability-hub.html` 已经给出完整的 UI 与交互原型，但还没有对应实现。

本变更按原型落地 `dsh-capability-hub` 插件，并把写入边界收紧为“只写 DSH”：第三方 Agent 的能力可以只读发现、搬运到 DSH，但绝不修改它们的配置。

## What Changes

- 新增 `dsh-capability-hub` bundle，包含 Host Remote 与 Web Client；在 `main` 挂载整页，并在 `sidebar.panellist` 注册图标入口。
- 新增能力总览：DSH 能力、其它 Agent、待引入三种视图，以及统计卡片、搜索、类型/状态筛选、排序、列表/卡片切换。
- 新增 DSH MCP 管理：以独立 `@deepseek-ai/dsh-mcp-manager/server` row 为写入单位，支持新增、编辑、删除、启停、重启、探测、工具列表和运行状态展示。
- 新增 DSH Skill 管理：分层发现、启停、安装（目录 / 单文件 / Git）、卸载到回收站、撤销；停用采用非破坏性 mask，不改写原 Skill 文件。
- 新增第三方 Agent 只读发现：解析 Claude Code、Cursor、CodeBuddy、WorkBuddy、Codex、OpenCode、VS Code、Windsurf 等常见 MCP 配置与 Skill 目录，支持单项或一键引入 DSH。
- 新增安装来源：粘贴配置、本机发现、Skill 来源、内置索引；全部先解析/预览/勾选，再写入 DSH。
- 新增操作记录、5 秒撤销、导出 JSON（凭据掩码）和集成说明弹窗。
- UI 严格复刻 `capability-hub.html`：相同的 DOM 层级、颜色、间距、圆角、阴影、动效、空态、断点与快捷键；所有样式作用域到 `.dsh-capability-hub`，类名与 CSS 变量加 `ch-` 前缀。
- 明确一处安全适配：原型中“安装到其它 Agent”的交互保留视觉位置，但在只写 DSH 策略下禁用，并给出只读说明。

## Capabilities

### New Capabilities

- `capability-hub-ui`: 整页外壳、侧栏导航、统计/工具栏、卡片与列表、抽屉、弹窗、Toast/撤销、搜索筛选排序、响应式、键盘与导出。
- `dsh-mcp-management`: DSH MCP row 的新增/编辑/删除/启停/重启/探测、运行状态与工具展示、配置脱敏与凭据占位符。
- `dsh-skill-management`: DSH Skill 的分层发现、启停、安装、卸载、回收站与撤销。
- `agent-capability-interop`: 第三方 Agent 配置与 Skill 目录的只读发现、归一化、去重、DSH-only 写入策略与引入 DSH。
- `capability-install-sources`: 粘贴配置解析、Skill 本地/Git 来源、内置索引、预览勾选、批量安装与错误报告。

### Modified Capabilities

（无：本仓库尚无既有 spec。）

## Impact

- **新增包**：`dsh-capability-hub`，不修改 DSH 核心包；Host 依赖 `configEditor`、`pluginManager`、`mcpManager`、`skills`、`tools`，可选依赖 `credentials`。
- **写入面**：仅当前 profile 的 `cordis.patch.yml` 插入行、`pluginManager` 启停状态、`$DSH_HOME/skills`、`$DSH_HOME/capability-hub/`。
- **只读面**：`~/.claude*`、`~/.cursor*`、`~/.codebuddy*`、`~/.workbuddy*`、`~/.codex*`、`~/.config/opencode*`、VS Code/Windsurf 配置与各 Skill 根目录。
- **新依赖**：`jsonc-parser`、`smol-toml`、`yaml`；路径解析复用 `@deepseek-ai/dsh-home-paths`；构建沿用 DSH 插件的 `tsc + tsdown` CJS loader 契约。
- **风险**：逐行插入会触发多次 Loader 热重载；Skill 停用依赖高优先级 provider mask；第三方配置格式可能随版本漂移；所有外部内容都按不可信输入校验。
