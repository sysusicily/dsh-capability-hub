# 技术设计：dsh-capability-hub

## 1. 目标与约束

把 `capability-hub.html` 落成 DSH bundle 插件，严格复刻原型的布局、视觉与交互；同时遵守两条已确认的产品边界：

1. **挂载点**：`main` 整页 + `sidebar.panellist` 图标入口。原型自带的 236px 左栏作为页面内部导航保留，形成“宿主侧栏图标 → 中栏整页（含页内导航）”的结构。
2. **写入范围**：只写 DSH。第三方 Agent 的 MCP 配置与 Skill 目录严格只读；允许把能力搬运到 DSH，禁止修改第三方配置。原型中的“安装到其它 Agent”控件保留视觉位置但禁用，并给出只读说明。

非目标：不替换 DSH 既有 Settings/Plugins 页面；不实现远程能力市场；不管理第三方 Agent 的启停；不把明文凭据写入任何新位置。

## 2. 关键决策

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| DSH MCP 写入单位 | 独立 `@deepseek-ai/dsh-mcp-manager/server` row（`cordis.patch.yml` 的 `insert` 行） | 与原型“写入补丁层”一致；单行增删改不会重写整张 `servers` 字典；Loader 热重载只影响该行。 |
| 启停方式 | `ctx.pluginManager.setPluginEnabled(entryId, enabled)` | row 的 `disabled` 是 Loader 字段，不是插件 config；不能通过 `configEditor.editRow` 修改。 |
| 配置编辑 | `ctx.configEditor.editRow(entry, change)` | 原子写入、校验、失败回滚由 ConfigEditor 负责。 |
| Skill 停用 | 非破坏性 mask：`$DSH_HOME/capability-hub/disabled.json` + 高优先级只读 provider | `ctx.skills` 没有内置停用 API；不改写用户/随包 Skill 文件，卸载插件即恢复。 |
| Skill 安装 | 复制到 `$DSH_HOME/skills/<name>` | 与 `skill-filesystem` 的 `user-dsh` 根一致；随包/项目 Skill 保持只读。 |
| 第三方写入 | 全部禁用 | 用户已确认 `dsh-only`；避免破坏 Claude/Cursor/CodeBuddy/WorkBuddy 的配置。 |
| 外部状态 | 显示“已配置”，不显示“已连接” | 不探测第三方进程，不能伪造握手结果。 |
| 粘贴配置 | Host 解析，返回脱敏预览 + 一次性 token | 明文不回到 Client；预览与安装使用同一份 Host 侧草稿。 |
| 主题 | 固定原型浅色工作区，`color-scheme: light` | 严格复刻；不做未定义的深色变体。 |
| 样式隔离 | 所有类名 `ch-*`、变量 `--ch-*`、根 `.dsh-capability-hub` | 避免污染宿主；断点用容器实测宽度（`data-ch-size`）而非全局 viewport。 |
| 覆盖层 | React Portal 到 `document.body`，外层再包 `.dsh-capability-hub` | 避免主栏 `overflow/transform` 裁剪抽屉、弹窗、Toast；变量仍可用。 |

## 3. 总体架构

```text
┌──────────────────────────── Browser (Web Client) ────────────────────────────┐
│ sidebar.panellist: CapabilityHubIcon                                          │
│ main(key=dsh-capability-hub): <CapabilityHub/>                                │
│   ├─ 页内 Sidebar / Header / Stats / Toolbar / CardList                       │
│   ├─ Portal: Drawer / Modal / Scrim / Toasts                                  │
│   └─ store: snapshot + view state + optimistic status + undo timers           │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ Typert Remote (loopback)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ Host: CapabilityHubRemote extends TypertRemoteService                         │
│   ├─ DshMcpAdapter      configEditor + pluginManager + mcpManager + tools     │
│   ├─ DshSkillAdapter    skills + filesystem + disabled manifest + trash       │
│   ├─ InteropScanner     external configs + skill roots (read-only)            │
│   ├─ InstallSources     paste draft / local / git / bundled catalog           │
│   ├─ SnapshotBuilder    merge, normalize, dedupe, redact, stats               │
│   └─ UndoRegistry       in-memory reverse operations (TTL 5s)                 │
└──────────────────────────────────────────────────────────────────────────────┘
```

Host 与 Client 只通过共享类型 + Remote 方法通信；Client 不直接读文件、不直接拼 YAML、不接触明文凭据。

## 4. Host 设计

### 4.1 服务与生命周期

`src/host/index.ts`：

```ts
export const name = 'dsh-capability-hub'
export const inject = ['mcpManager', 'skills', 'configEditor', 'pluginManager', 'tools'] as const
export function apply(ctx: Context): CapabilityHubRemote {
  return new CapabilityHubRemote(ctx)
}
```

- `credentials` 用 `ctx.get('credentials', false)` 可选获取；没有时降级为“只掩码、不落凭据”。
- `sandboxPolicy` 用 `ctx.get('sandboxPolicy', false)` 可选获取；`workspaceRoot` 用于项目级 Skill/配置发现，缺失时退回 `process.cwd()`。
- `$DSH_HOME` 一律用 `resolveDshHome(config.dshHome)` 解析（优先级：插件 config → `DSH_HOME` → `~/.dsh`），不手写 `~/.dsh`。
- `CapabilityHubRemote` 继承 `TypertRemoteService`，命名空间 `capabilityHub`。
- 所有文件写入放在 `ctx.effect()` 或显式 try/finally 中；插件卸载时关闭 watcher、取消 poll、清空 undo。
- 不依赖 Session，页面在没有选中会话时也能挂载。

### 4.2 共享数据模型

`src/shared/types.ts`：

```ts
export type AgentId = 'dsh' | 'claude' | 'cursor' | 'codebuddy' | 'workbuddy' | 'codex' | 'opencode' | 'vscode' | 'windsurf'
export type CapabilityKind = 'mcp' | 'skill'
export type CapabilityStatus =
  | 'connected' | 'connecting' | 'reconnecting'
  | 'waiting-auth' | 'waiting-credential'
  | 'failed' | 'disabled'
  | 'enabled' | 'configured'

export interface AgentView {
  id: AgentId
  name: string
  short: string
  color: string
  sub: string
  root: string
  writable: boolean
  available: boolean
}

export interface ToolView { name: string; description: string }

export interface CapabilityItem {
  key: string                 // `mcp:<normalizedName>` | `skill:<name>`
  kind: CapabilityKind
  name: string
  description: string
  status: CapabilityStatus
  statusDetail?: string
  source: string              // `user-dsh` / `~/.claude/settings.json` ...
  sourceLabel: string
  owner: AgentId              // 当前展示归属
  target: string              // command/url 或 SKILL.md 路径
  transport?: 'stdio' | 'streamable-http'
  tools: ToolView[]
  toolCount?: number
  toolCountKnown: boolean
  config?: Record<string, unknown>   // 已脱敏；编辑时用 draft
  redactedFields: string[]
  needsCredential: boolean
  installedScopes: AgentId[]
  updatedAt?: number
  skill?: {
    path?: string
    modelInvocable: boolean
    userInvocable: boolean
    source: string
    bodyExcerpt?: string
  }
  managed: {
    rowId?: string
    entryId?: string
    serverName?: string
    canEdit: boolean
    canToggle: boolean
    canRestart: boolean
    canRemove: boolean
    readOnlyReason?: string
  }
  error?: { message: string; stage?: string }
}

export interface HubSnapshot {
  revision: string
  generatedAt: number
  agents: AgentView[]
  items: CapabilityItem[]
  activity: ActivityEntry[]
  bridgeMissingCount: number
  warnings: string[]
}
```

`CapabilityItem.key` 用于跨 Agent 折叠：MCP 用规范化 serverName（小写、空白/下划线转 `-`），Skill 用 kebab-case name。展示名保留原始大小写（MCP 可用 `LABEL` 映射或原 name）。

### 4.3 DSH MCP Adapter

`src/host/dsh-mcp.ts` 负责把三类来源合并成一个视图：

1. **本插件插入的 row**：`ctx.configEditor.entries()` 中 `options.name === '@deepseek-ai/dsh-mcp-manager/server'`，且 `inserted === true`。可编辑、可删除、可启停。
2. **其它 profile/bundle row**：同模块名但 `inserted === false`。只读；若 `pluginManager` 可寻址，允许启停/重启，不允许编辑/删除。
3. **`mcpManager.config.servers` 中的继承条目**：只读；只展示状态/重启/探测。

核心操作：

```ts
// 新增
const serverName = normalizeServerName(input.name) // `[A-Za-z0-9_-]{1,32}`，非法字符折成 `-`，冲突追加 `-2`
await ctx.configEditor.insert({
  id: rowId, // `ch-mcp-${slug(name)}`，冲突时追加 `-2`
  name: '@deepseek-ai/dsh-mcp-manager/server',
  config: { serverName, transport, command, args, env, cwd, url, headers, ... }, // 不能带 `enabled`；行 schema 会拒绝
})

// 编辑
await ctx.configEditor.editRow(entry, () => nextConfig)

// 删除
await ctx.configEditor.remove(entry)

// 启停
const row = (await ctx.pluginManager.listPlugins()).find(p => p.patchId === entry.options.id)
await ctx.pluginManager.setPluginEnabled(row.entryId, enabled)

// 运行时
await ctx.mcpManager.restart(name)
const probe = await ctx.mcpManager.probe(name, { signal })
```

状态合并：

- `ctx.mcpManager.list()` 提供 `McpManagedServerView[]`；按 `name` 匹配 row 的 `config.serverName`。`configured=false` 的 retained cleanup 记录不生成能力项，只写入 `warnings`。
- row 被 `disabled` 时，manager 不会列出它；合成 `{ state: 'disabled' }`。
- `McpConnectionStatus` 映射：
  - `connected` → `connected`，`toolCount = status.toolCount`
  - `connecting` / `reconnecting` → `connecting` / `reconnecting`
  - `waiting-credentials` → `waiting-credential`
  - `waiting-authorization` → `waiting-auth`
  - `closed` / `failed(load|cleanup)` → `failed`
- 工具列表：`ctx.tools.getAll()` 过滤 `mcp__${serverName}__`；`ToolDefinition.description` 填入 `ToolView.description`。未连接时为空；`toolCountKnown=false` 的第三方来源显示“未探测”。
- 探测：`mcpManager.probe(name)` 只返回工具名，用于“连接测试/刷新工具”；描述仍从 `ctx.tools` 取。

row 归属判定：

```ts
const entry = ctx.configEditor.entries().find(e => e.options.id === rowId)
const meta = ctx.configEditor.configuration().find(c => c.entry === entry)
const inserted = meta?.inserted === true
```

- `inserted` → 完整管理。`serverName` 创建后不可改名（改名需卸载后重装），避免工具命名空间与凭据引用漂移。
- 非 `inserted` → `managed.canEdit=false`，`readOnlyReason='bundle-or-inherited'`。
- `mcpManager` 继承条目 → `readOnlyReason='manager-config'`；不提供删除，避免与 `servers` 字典冲突。

凭据与脱敏：

- 读取时递归遍历 config，字段名命中 `/(api[-_]?key|token|secret|password|passwd|authorization|cookie|credential|private[-_]?key)/i` 的值替换为 `••••••••`；记录 `redactedFields`。
- 额外识别无字段名的秘密：`args` 中 `--token/--api-key/--password/--secret` 紧跟的值、URL query 中同名参数，以及 `ghp_`/`github_pat_`/`sk-`/`xox[baprs]-`/`Bearer ` 开头的值；一并掩码并记录路径（如 `args[1]`、`url?token`）。
- 如果值本身是 `${credential:REF}`，保留占位符原文（它不含明文），只标记 `needsCredential` 由 `credentials.describe` 决定。
- 编辑时返回 `draftConfig`：把明文秘密替换成 `${credential:CH_<SERVER>_<FIELD>}` 占位符，并在 Host 侧保留 `credentialDrafts`。其中 `<SERVER>`/`<FIELD>` 统一 `toUpperCase()` 并把非 `[A-Z0-9]` 折叠为 `_`，保证满足 `^[A-Za-z_][A-Za-z0-9_]*$`（例如 `github-copilot` → `CH_GITHUB_COPILOT_...`）。保存时：
  - 若 `ctx.credentials` 可用：`credentials.set(ref, value)`，row 写占位符；
  - 不可用：拒绝写入秘密字段并返回 `credentials-unavailable`，不把新明文写进配置；未改动的既有明文保持原值（Host 侧 Raw 保留，不回传 Client）。
  - 未改动的既有 `${credential:REF}` 原样保留。
- 复制/导出时把掩码替换为 `${credential:REF}`，绝不输出明文。

### 4.4 DSH Skill Adapter

`src/host/dsh-skills.ts`：

1. **发现**：`const snap = await ctx.skills.snapshot({ cwd })`。`cwd` 优先取 `ctx.get('sandboxPolicy')?.workspaceRoot`，缺失时用 `process.cwd()`；页面本身不绑定会话，因此不读 session。
2. **停用 manifest**：`$DSH_HOME/capability-hub/disabled.json`

```json
{
  "version": 1,
  "skills": [
    { "name": "pdf-reader", "path": "/Users/.../SKILL.md", "source": "user-dsh", "disabledAt": 1730000000000 }
  ]
}
```

3. **Mask provider**：启动时 `ctx.skills.registerProvider(control => provider)`。
   - `provider.name = 'capability-hub-disabled'`
   - manifest 读写走单一 Promise 队列；写临时文件后 `rename` 原子替换，避免并发启停互相覆盖。
   - `list()` 读取 manifest；对每个 `path` 仍存在的条目返回 `SkillCandidate`，`rank: 0`，`invocation: { modelInvocable: false, userInvocable: false }`，`source: 'custom'`，`description` 用 manifest 中的描述。
   - `get()` 返回同一份只读定义（正文从 `SKILL.md` 读取；失败时返回空正文）。因为 invocation 为 false，模型/用户都不会加载它。
   - `control.invalidate()` 在 manifest 变更后调用，让 `ctx.skills` 立即重算。
   - 不调用 `ctx.skills`，避免 provider 递归。
4. **合并视图**：
   - 以 `snapshot.skills` 为准；`disabled = summary.provider === 'capability-hub-disabled'`（不能只看 manifest，避免路径失效时把实际生效的 Skill 误标为停用）。
   - 被 mask 的 summary 的 `source` 会变成 `custom`，用 manifest 的 `source` 覆盖；`path` 同理。
   - manifest 有条目但 mask 未胜出时标记 `maskStale`，显示 warning“停用记录已失效”，允许重新启用清理。
   - manifest-only 条目（snapshot 中完全没有）也加入，标记 `stale`；路径不存在时显示“来源缺失”，仍允许“重新启用”清理 manifest。
5. **启停**：
   - 停用：校验 name/path（无 `path` 的 runtime skill 不可停用，`canToggle=false`）→ 更新 manifest → `control.invalidate()` → 返回 undo token。
   - 启用：从 manifest 删除 → `invalidate()`。
6. **安装**：`$DSH_HOME/skills/<name>`。
   - 目录：必须含 `SKILL.md`；解析 frontmatter，`name` 必须等于请求名且匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`。
   - 单文件：复制为 `$DSH_HOME/skills/<name>.md`，同样校验 frontmatter。
   - Git：`spawn('git', ['clone','--depth','1','--', url, tmp])`，60s 超时；Git 来源只接受 `https://`、`ssh://`、`git@`，`file://` 与本地路径必须走“目录安装”来源，不进入 Git 分支。
   - 复制前检查目标不存在；存在则拒绝（不覆盖）。
   - 复制时跳过 `.git`、`node_modules`；单 Skill ≤ 10MB / 500 个文件，超出拒绝。
   - 复制前/后从 disabled manifest 删除同名条目，并 `invalidate()`，避免新安装被旧 mask 隐藏。
   - 复制后扫描目标中的 symlink，拒绝指向目标目录之外的链接。
   - 等 300ms 让 `skill-filesystem` watcher 生效，再 `ctx.skills.snapshot()`；若仍未刷新，返回 `pendingRefresh: true`，UI 显示“已安装，等待目录刷新”。
   - 安装成功返回 undo token；撤销时把刚写入的目标移入 trash 并清理 manifest，不触碰来源。
7. **卸载**：
   - 仅允许 `user-dsh` 且路径位于 `$DSH_HOME/skills` 下（`path.resolve` 后按 `root + path.sep` 前缀校验，避免 `/skills-evil` 绕过）；`project-dsh` 仅在路径位于 `workspaceRoot` 下时允许。
   - 移动到 `$DSH_HOME/capability-hub/trash/<timestamp>-<name>/`，返回 undo token。
   - 同时从 disabled manifest 删除该 name（否则重新安装会被旧 mask 再次停用）；undo 时恢复原 manifest 条目。
   - `bundled` / `custom` / 其它 Agent 来源：`canRemove=false`，只能停用或只读。
8. **定义查看**：`getSkillDefinition(name)` 返回 frontmatter + 正文（截断 8KB），供抽屉“查看完整定义”。

### 4.5 第三方 Agent 只读发现

`src/host/interop/`（项目级路径统一用 4.4 解析出的 `workspaceRoot`）：

**Agent 定义**（可被插件 config 覆盖；子导航按此顺序生成，原型四项在前，扩展四项在后）：

| Agent | MCP 配置 | Skill 根 |
| --- | --- | --- |
| Claude Code | `~/.claude.json`（含 `projects.*.mcpServers`）、`~/.claude/settings.json` | `~/.claude/skills` |
| Cursor | `~/.cursor/mcp.json`、`<cwd>/.cursor/mcp.json` | `~/.cursor/skills`、`~/.cursor/skills-cursor`、`~/.agents/skills` |
| CodeBuddy | `~/.codebuddy/mcp.json` | `~/.codebuddy/skills` |
| WorkBuddy | `~/.workbuddy/mcp.json`、`~/.workbuddy/connectors.json`（若存在） | `~/.workbuddy/skills` |
| Codex | `~/.codex/config.toml`、`~/.config/codex/config.toml` | `~/.codex/skills` |
| OpenCode | `~/.config/opencode/opencode.json` | `~/.config/opencode/skills` |
| VS Code | `~/Library/Application Support/Code/User/mcp.json`（Windows `%APPDATA%/Code/User/mcp.json`、Linux `~/.config/Code/User/mcp.json`）、`<cwd>/.vscode/mcp.json` | — |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` | — |

- `~` 展开后统一走 `path.resolve`；Windows/macOS/Linux 各自候选路径按平台过滤，不存在的路径只标记 `available=false`。`~/.agents` 用 `resolveAgentsHome()` 解析，支持 `DSH_AGENTS_HOME` 覆盖。
- 原型四项颜色保持 `#b2623c`（Claude）、`#3a5d94`（Cursor）、`#7a5195`（CodeBuddy）、`#a06b24`（WorkBuddy）；扩展四项从同色系补足，不改变原型四项的视觉。

- JSON/JSONC 用 `jsonc-parser` 的 `parse`（容错注释/尾逗号）；TOML 用 `smol-toml` 的 `parse`。
- 归一化容器：`mcpServers`、`servers`、`mcp`、`mcp_servers`、数组形式；每项转成 `McpDraft`。
- Claude Code 的 `projects.<cwd>.mcpServers` 先按 `cwd` 选中当前项目，再按普通容器处理；`~/.claude.json` 顶层的 `mcpServers` 作为全局项。
- 兼容字段：
  - stdio：`command`（字符串或数组）、`args`、`env`、`cwd`
  - HTTP：`url`、`headers`、`type: 'http'|'remote'|'streamable-http'`
  - OpenCode：`type: 'local'|'remote'`、`command` 数组、`enabled`
  - Codex：`[mcp_servers.NAME]` → `command`/`args`/`env`/`url`
- 解析失败：记录 `warnings`，不阻断其它文件；目录不存在视为 `available=false`。
- 只读：扫描结果只进入快照；导入时才把结构复制到 DSH。
- 去重：按 `kind + normalizedName` 折叠；同一 key 保留 DSH > 扫描顺序中的第一个，其余写入 `installedScopes`。

**提示符格式**（粘贴配置）与文件解析共用同一套归一化器；支持：
- `{ "mcpServers": {...} }`
- `{ "servers": {...} }`
- `{ "mcp": {...} }`
- `{ "mcp_servers": {...} }`
- 数组 `[{ name/serverName, ... }]`
- TOML `[mcp_servers.NAME]`
- 单个 server 对象（无容器）时，若含 `command`/`url`，按一项处理。

### 4.6 安装来源

`src/host/install.ts`：

**粘贴配置**：

```ts
parseMcpConfig(text: string): Promise<{
  token: string
  items: Array<RedactedMcpDraft>
  warnings: string[]
}>
installParsed(token: string, indices: number[]): Promise<InstallResult>
```

- Host 在内存保存 `ParsedDraft`（含明文 config）10 分钟，单次消费；token 用 `crypto.randomUUID()`。最多保留 8 个草稿、单次输入 ≤ 1MB（与 spec 一致），超出时淘汰最旧草稿；插件卸载时清空所有草稿。
- `items` 只返回脱敏字段 + `transport/target/name/description`。
- `installParsed` 把明文秘密抽成 `${credential:...}` 占位符，row 只写占位符；若 `ctx.credentials` 可用，row 写入成功后把对应秘密写入凭据存储（不写进 profile），否则保留未配置状态并标记 `needsCredential`。这样与原型“凭据使用占位符，不复制明文”一致。
- 同名 server 已存在：默认跳过，返回 `skipped` 列表；用户可在预览里看到“已存在”。

**本机发现**：

- `importCapabilities(keys, 'dsh')`：Host 再次校验 `target === 'dsh'`，其它值一律拒绝；对每个 key 找到 Host 侧原始草稿；MCP → 新建 row；Skill → 复制到 user-dsh。
- 批量按 key 顺序串行执行；每项独立结果 `{ key, ok, error? }`；全部完成后返回汇总与 composite undo token。
- 已存在同名项跳过；同名但配置不同也跳过（v1 不做覆盖），UI 提示。

**Skill 来源**：

- `installSkill({ name, source: { kind: 'directory'|'file'|'git', value }, description? })`。
- 目标固定 `$DSH_HOME/skills`。

**内置索引**：

- `catalog/catalog.json` 随包发布，字段：`name/kind/description/transport/command/args/url/headers/tags/installs/source`。
- Skill 索引项的源目录随包放在 `catalog/skills/<name>/SKILL.md`；`installCatalog` 按包内路径复制，不访问网络。
- “安装”走与粘贴/本机发现相同的安装管线；不访问网络，不执行索引中的脚本。
- UI 标注“内置索引”，不伪造远程市场。

### 4.7 快照与 watch

`HubSnapshot` 由 `SnapshotBuilder` 生成：

1. 读 DSH MCP rows + manager views + tools。
2. 读 DSH skills + disabled manifest。
3. 扫第三方 agents（带 mtime 缓存）。
4. 合并、去重、排序、统计、脱敏。
5. 计算 `revision = sha256(stableStringify({ ...snapshot, revision: '', generatedAt: 0 }))`（包含 activity，确保“只新增操作记录”也会触发推送；排除易变的 `revision/generatedAt` 自身）。

`watch(signal)`：

```ts
@Remote({ mode: 'stream' })
async *watch(signal: AbortSignal): RemoteStream<HubSnapshot> { /* ... */ }
```

- 订阅 `ctx.mcpManager.watch(internalSignal)`，状态变化立即触发重建。
- 同时每 2s 轮询：外部配置文件 mtime、skill manifest mtime、DSH skill 目录 mtime、row 数量。
- 重建后只有 `revision` 变化才 `yield`；合并 100ms 内的多次触发。
- 流结束/插件卸载时 abort 内部订阅与定时器。
- 操作成功后主动 `bump()`，不等待轮询。

### 4.8 UndoRegistry

- 每个变更返回 `undoToken`；Host 保存 `{ expiresAt: now + 5_000, run: () => Promise<void> }`，与 UI 的 5 秒窗口一致。
- `undo(token)` 单次消费；过期/不存在返回 `expired`。
- 复合操作（批量引入）保存一个 undo，内部按逆序执行。
- Undo 本身不写 activity、不产生新 token。
- 仅内存保存；Host 重启后失效（原型也只承诺本会话）。

### 4.9 安全边界

- Remote 只经 loopback（DSH 既有 gateway 约束）。
- 所有第三方文件按不可信输入：
  - 限制读取大小（单文件 ≤ 2MB）；
  - 限制扫描深度（Skill 目录 1 层，MCP 配置固定路径）；
  - 路径必须 `realpath` 后落在允许根内；`disabled.json` 中的 `path` 也必须在已知 Skill 根内，否则忽略该条；
  - 拒绝 symlink 逃逸；
  - Git URL 白名单协议，`spawn` 不经过 shell；
  - 不执行第三方配置中的命令，只展示/搬运。
- 凭据：
  - 读取掩码；
  - 预览/导出/复制用 `${credential:REF}`；
  - 导入不把明文写进配置；`credentials` 可用时写入凭据存储，配置只留占位符；
  - 编辑保存时若用户输入明文且 `credentials` 可用，落库并写占位符。
- 写入前由 `ConfigEditor` 校验整份 patch 可解析；失败自动回滚。
- Host 内的写操作（manifest、trash、安装、undo）走同一个串行队列，避免两次点击交错覆盖；Remote 调用仍可并发读快照。

## 5. Remote 协议

`src/shell/remote.ts` 声明 `TypertRemoteMap`，Host 用 `@Remote` 暴露：

```ts
interface CapabilityHubRemoteMap {
  'capabilityHub/watch'(signal?: AbortSignal): RemoteStream<HubSnapshot>
  'capabilityHub/snapshot'(): Promise<RemoteResult<HubSnapshot>>
  'capabilityHub/parseMcpConfig'(text: string): Promise<RemoteResult<ParsedMcpPreview>>
  'capabilityHub/installParsed'(token: string, indices: number[]): Promise<RemoteResult<InstallResult>>
  'capabilityHub/installMcp'(input: McpDraftInput): Promise<RemoteResult<InstallResult>>
  'capabilityHub/updateMcp'(name: string, input: McpDraftInput): Promise<RemoteResult<MutationResult>>
  'capabilityHub/removeMcp'(name: string): Promise<RemoteResult<MutationResult>>
  'capabilityHub/setMcpEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>
  'capabilityHub/restartMcp'(name: string): Promise<RemoteResult<MutationResult>>
  'capabilityHub/probeMcp'(name: string): Promise<RemoteResult<ProbeView>>
  'capabilityHub/getMcpDraft'(name: string): Promise<RemoteResult<McpEditDraft>>
  'capabilityHub/installSkill'(input: SkillInstallInput): Promise<RemoteResult<InstallResult>>
  'capabilityHub/removeSkill'(name: string): Promise<RemoteResult<MutationResult>>
  'capabilityHub/setSkillEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>
  'capabilityHub/getSkillContent'(name: string): Promise<RemoteResult<SkillContentView>>
  'capabilityHub/listCatalog'(): Promise<RemoteResult<CatalogItem[]>>
  'capabilityHub/installCatalog'(names: string[]): Promise<RemoteResult<BulkImportResult>>
  'capabilityHub/importCapabilities'(keys: string[], target: 'dsh'): Promise<RemoteResult<BulkImportResult>>
  'capabilityHub/undo'(token: string): Promise<RemoteResult<UndoResult>>
  'capabilityHub/refresh'(): Promise<RemoteResult<void>>
}
```

- 所有入参在 Host 侧再校验（Remote 类型只是编译期契约）。
- 复杂结果用 `strictCodec` + 共享 `parse` 函数；`watch` 用 stream mode。
- 错误返回 `{ ok:false, error:{ code, message, detail? } }`，Client 统一 toast + 状态回滚。

## 6. Client 设计

### 6.1 组件树

```text
CapabilityHub
├─ HubSidebar (brand / nav / subnav / foot)
├─ HubMain
│  ├─ Topbar (crumb / search / integration)
│  ├─ PageHead (eyebrow / h1 / lede / export / install)
│  ├─ Notice
│  ├─ Stats
│  ├─ Toolbar (type seg / bridge seg / status / sort / count / view toggle)
│  └─ CapabilityList
│     └─ CapabilityCard (avatar / title / badges / desc / meta / scope chips / switch / restart / trash)
└─ Portal
   ├─ Scrim
   ├─ Drawer (head / tabs / body / foot)
   ├─ Modal (install / uninstall / activity / integration)
   └─ Toasts
```

### 6.2 状态管理

- `useSyncExternalStore` 订阅 Remote `watch`；保存 `snapshot`、`connection`。
- 视图过滤（纯函数）：
  - `dsh`：`installedScopes.includes('dsh')`。
  - `other`：`installedScopes.some(scope => scope !== 'dsh')`；子导航再按 `installedScopes.includes(agent)` 过滤。
  - `pending`：`!installedScopes.includes('dsh')`。
  - 合并项（DSH+Cursor）在两个视图都出现，`owner` 仍为 DSH，状态使用 DSH 运行状态；纯外部项显示“已配置”。
- 视图状态与原型一致：`scope/agent/type/q/status/sort/view/selectedKey/selectedScope/tab/bridge/modal/drawerOpen`。
- 本地 `pending` 集合：`restarting`、`toggling`、`installing`、`removing`，用于按钮禁用与乐观状态。
- 搜索 120ms 防抖；筛选/排序纯函数，便于测试。
- 安装向导状态：`tab/target(固定 dsh)/text/parsed/picked/only/skill{name,path,desc}/busy`。
- Toast 队列：`{ id, text, undoToken?, timer }`；5.0s 自动移除（随后播放 220ms 退出动画）；撤销后调用 `undo` 并刷新。

### 6.3 视觉复刻

- 直接以 `capability-hub.html` 的 CSS 为源：
  - `:root` → `.dsh-capability-hub`（只定义变量、字体、颜色与 `box-sizing`，不承载页面布局）
  - `--bg/--panel/...` → `--ch-bg/--ch-panel/...`
  - `.app` → `.ch-app`（页面布局），`.sidebar` → `.ch-sidebar`，`.main` → `.ch-main`，依此类推。
  - Portal 外层用 `.dsh-capability-hub.ch-portal`（复用变量，但不套用 `.ch-app` 布局）。
  - 所有裸标签选择器（`h1`、`h3`、`button`、`input`）限定在 `.dsh-capability-hub` 下。
  - 在根内对 `button/input/select/textarea/h1-h3/p/ul/ol/li` 先 `all: revert` 抹平宿主全局样式，再由 `ch-*` 类写入原型值；根元素显式设置字体、颜色、行高、`color-scheme: light`。
  - 响应式：`useContainerSize` 用 `ResizeObserver` 量 `.ch-app` 宽度，落到 `data-ch-size="lg|md|sm|xs"`（阈值 1180/860/520），同时写到页面根与 Portal 外层；CSS 只按该属性切换。Portal 不在 `.ch-app` 内，因此不能依赖 `@container`。
- 样式以字符串形式随 client bundle 发布，挂载时向 `document.head` 注入一个 `style[data-dsh-capability-hub]`（已存在则复用/更新），不依赖 CSS import 或宿主构建管线。
- 不引入宿主 alias token，避免颜色/间距被宿主主题改写；根上设 `color-scheme: light`。
- 字体、字号、行高、圆角、阴影、动效时长（抽屉 240ms、遮罩 200ms、弹窗 180ms、Toast 220ms）与原型一致。
- 图标使用内联 SVG symbol 集，逐一对应原型的 `i-*`。
- Drawer/Modal 关闭时先播放退出动画再卸载（保留 DOM 200ms），与原型 class 切换一致。

### 6.4 交互映射

| 原型交互 | 实现 |
| --- | --- |
| 左栏 `DSH 能力 / 其它 Agent / 待引入` | 页内 Sidebar；`other` 展开子导航；计数实时 |
| `⌘/Ctrl+K` 搜索 | 全局 keydown；聚焦搜索框 |
| `Esc` | 先关 Modal，再关 Drawer，最后清 scrim |
| 卡片点击 / Enter | 打开 Drawer，默认 `overview` |
| 列表/卡片切换 | `data-view` 状态；grid 使用 `auto-fill minmax(330px,1fr)` |
| 类型/状态/排序 | 纯函数过滤；状态选项随类型变化 |
| 卡片 scope chips | DSH chip 可点击（安装/卸载 + undo）；其它 Agent chip 保留视觉但 disabled |
| 开关 | MCP → `setMcpEnabled`；Skill → `setSkillEnabled`；乐观更新，失败回滚 |
| 重启 | MCP → `restartMcp`，状态先置 `connecting`；Skill → 重新扫描目录 |
| 垃圾桶 | 打开卸载确认 Modal；只读来源禁用 |
| Drawer tabs | MCP: 概览/配置/安装范围/工具；Skill: 概览/定义/安装范围 |
| 工具 tab | 已连接显示 `ctx.tools` 描述；未连接显示提示 |
| 安装 Modal 四 tab | 粘贴/本机发现/Skill 来源/索引；目标固定 DSH |
| 粘贴预览 | Host 解析，输入防抖 250ms；勾选后安装 |
| 一键引入全部 | `importCapabilities(allMissing)`；显示进度与结果 |
| 导出 JSON | Client 用当前可见 items 生成 Blob；`secretFieldsMasked:true` |
| 操作记录 | 当前会话 activity；只读展示 |
| 集成说明 | 文案改为实际 main 挂载与 dsh-only 边界 |
| Toast 撤销 | 5.0s 倒计时；点击 `undo(token)` |
| 空态 | 同一图标/标题/描述/“清空筛选”按钮 |

### 6.5 dsh-only 适配

- 卡片 scope chips：非 DSH 的 chip 加 `aria-disabled="true"`、`title="只读：不会修改 <Agent> 的配置"`、视觉降透明度；不触发安装/卸载。
- Drawer “安装范围”矩阵：DSH 行保留 toggle；其它行按钮 disabled，状态文字显示“只读”。
- Drawer footer “安装到其它 Agent”：保留按钮，disabled，tooltip 说明只写 DSH。
- 安装 Modal 的“安装到”下拉：固定 DSH 且 disabled，旁边加小字“当前策略仅写入 DSH”。
- 页面顶部或集成说明中展示一次策略说明，避免用户误以为可以写第三方。
- 唯一例外：把第三方能力“引入 DSH”始终允许，因为它只写 DSH。

### 6.6 真实状态与原型文案差异

为避免伪造数据，以下文案按实际状态调整，布局不变：

- 第三方 MCP：`已配置`（info badge），不显示 `已连接`；工具数显示“未探测”。
- 第三方统计第二格：`已配置` 而不是 `连接正常`。
- 外部/待引入视图第四格：`待引入` 而不是 `需要处理`。
- 最近更新时间未知时显示 `—`，不写“今天”。
- 失败原因使用真实 `statusDetail`，不硬编码 `spawn npx ENOENT`。
- Skill 抽屉定义中补一个“查看完整定义”按钮，落实原型文案里承诺但缺失的入口。

## 7. 失败模式与处理

| 失败 | 处理 |
| --- | --- |
| `configEditor.insert` 校验失败 | 不写入；返回字段级错误；UI toast + Modal 内错误条 |
| Loader 重载失败 | ConfigEditor 回滚文件；UI 保持旧快照 |
| `setPluginEnabled` 只读/覆盖 | 返回 `overridden`/`restart-required`；UI 提示并提供重启说明 |
| MCP 连接失败 | 卡片 `failed` + 抽屉显示真实诊断；重启按钮重试 |
| 缺凭据/OAuth | `waiting-credential`/`waiting-auth`；提示补占位符或去 Settings 授权 |
| 第三方配置损坏 | 记录 warning，跳过该文件；其它来源继续 |
| Skill 安装校验失败 | 删除临时目录，不落目标；返回 frontmatter 错误 |
| Skill watcher 未刷新 | 显示 `pendingRefresh`，2s 后重试；不重复安装 |
| Git clone 超时/失败 | 终止子进程、清理 tmp、返回 stderr 摘要 |
| Undo 过期 | toast “撤销已过期”；不尝试部分回滚 |
| Remote 断开 | 页面显示连接失败空态；保留最后一次快照只读 |

## 8. 测试与验收

**单元**
- 解析：JSON/JSONC/TOML、容器变体、单 server、坏输入、超限。
- 归一化/去重：同名不同来源、MCP/Skill key、排序。
- 脱敏：字段名、Bearer 前缀、嵌套、数组、`${credential:}` 保留。
- 过滤/排序/统计：空态、类型/状态组合。
- 状态映射：`McpConnectionStatus` 全分支。

**Host 集成**（fixture profile）
- 插入/编辑/删除/启停 MCP row；失败回滚。
- `mcpManager.list/watch/restart/probe` 桩。
- Skill manifest 停用/启用；mask provider 优先级；安装目录/文件/Git（本地 fixture repo）；卸载到 trash；undo。
- 第三方解析 fixture（Claude/Cursor/CodeBuddy/WorkBuddy/Codex/OpenCode）。
- 导入后写入的配置只含 `${credential:}`，不含明文。
- 路径穿越、symlink、超大文件、无效 Git URL 被拒。

**Client**
- 视图切换、搜索、筛选、排序、列表/卡片、空态。
- Drawer tabs、Modal 四 tab、Toast 撤销、Esc/⌘K。
- dsh-only：第三方 chip/footer/下拉 disabled。
- 错误/加载/断线状态。

**视觉验收**
- 1440 / 1180 / 860 / 520 宽度下与原型逐屏对比：间距、字号、颜色、圆角、阴影、断点行为。
- Drawer 打开/关闭、Modal 打开/关闭、Toast 出现/消失的时序。
- 深浅宿主背景下页面保持原型浅色。

## 9. 非目标与后续

- 不做第三方 Agent 写入；不做第三方进程探测。
- 不做远程市场/评分/下载；索引是随包内置目录。
- 不做 OAuth 授权 UI；沿用 DSH Settings 的授权流程，Hub 只展示等待状态。
- 不做跨设备同步；activity/undo 仅本会话。
- 后续可考虑：批量 row 写入以减少热重载、远程索引、项目级 Skill 安装目标选择。
