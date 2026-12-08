# dsh-capability-hub 实现说明

## 目标与约束

能力中心解决两个问题：把 DSH 自己的 MCP / Skill 管理集中到一个页面，同时把其它 Agent 中已有的能力以只读方式呈现，便于发现和导入。实现遵循三条硬约束：

1. **写入只到 DSH**：第三方 Agent 的配置、Skill 目录和进程状态永远只读。
2. **敏感值不越界**：明文凭据只存在于 Host 进程与 DSH credentials，页面、快照、日志和导出只出现掩码或 `${credential:REF}`。
3. **失败可回退**：Host 侧操作串行执行；单步失败即时回滚，卸载与批量安装返回 5 秒一次性 undo token。

## 模块划分

```text
src/
├── host/
│   ├── index.ts         插件装配、路径解析、生命周期
│   ├── dsh-mcp.ts       DSH MCP 读取、补丁行 CRUD、启停、重启、探测
│   ├── dsh-skills.ts    DSH Skill 发现、安装、停用、卸载、内容读取
│   ├── skill-archive.ts zip / tar / tar.gz 解包与路径安全检查
│   ├── skills-state.ts  disabled.json 与 rank-0 mask provider
│   ├── snapshot.ts      快照折叠、去重、归属合并、revision/hash
│   ├── remote.ts        Typert Remote 服务（命名空间 capabilityHub）
│   ├── install.ts       粘贴解析、批量安装、跨 Agent 导入、内置索引
│   ├── undo.ts          TTL 5s、单次消费、逆序复合撤销
│   ├── activity.ts      操作记录
│   ├── util.ts          原子写、路径边界、限额、串行队列
│   └── interop/         第三方式配置与 Skill 只读扫描
├── shell/
│   ├── index.ts         Client 入口：remote contribution + slot 注册
│   ├── remote.ts        Typert client contribution 与 codec
│   ├── api.ts           RemoteResult 解包
│   ├── store.ts         useSyncExternalStore store
│   ├── App.tsx          整页布局、容器宽度断点
│   ├── components/      Sidebar/Toolbar/Card/Drawer/Dialogs/Portal
│   ├── styles.ts        作用域样式与动画
│   └── slots.ts         SlotMap 类型扩展
└── shared/              类型、key/状态/筛选/脱敏/校验（Host 与 Client 共用）
```

### Host 适配器

**MCP** 读取 `configEditor.entries()`、`configuration()`、`mcpManager.list()` 与 `tools.getAll()`，把结果合并为 `McpView`。归属判定为：

- `inserted`：本插件插入的补丁行，可编辑、可删除、可启停。
- `bundle-or-inherited`：来自 bundle 或继承配置，只读。
- `manager-config`：由 MCP manager 直接配置，只读，但可重启/探测。

写入统一走 `configEditor.insert/editRow/remove`，每一步失败都会反向恢复上一状态。启停通过 `pluginManager.setPluginEnabled`，并映射 `overridden` / `restart-required`。

**Skill** 从 `ctx.skills.snapshot({ cwd })` 与 `$DSH_HOME/skills` 合并。停用是**非破坏性**的：

- `disabled.json` 记录 `{ version, entries: { [name]: { source, disabledAt } } }`。
- 启动时注册 rank 0 的 `DisabledSkillProvider`，只从 `list/get` 中隐藏被停用项，并要求 `invocation: false`。
- 文件损坏时先备份为 `disabled.json.bak-*`，再以空清单继续，并写入 warning。

安装支持目录、单文件、Git 与上传的 zip / tar.gz / tgz / tar 压缩包。目录安装拒绝 symlink 逃逸、超深目录、过多文件与超限总字节；失败会清理半成品。压缩包在 Host 内存中解包到 `$DSH_HOME/capability-hub/tmp/`，拒绝绝对路径、`..` 穿越、链接与解压炸弹，并要求压缩包内恰好一个 `SKILL.md`；安装完成后删除临时目录。删除会移动到 `$DSH_HOME/capability-hub/skill-trash/`，撤销即移回。

### 只读互操作

`interop/agents.ts` 定义每个 Agent 的 MCP 配置路径、Skill 根与可用性；`interop/scan.ts` 做有界读取：

- 文件 ≤ 2MB，目录深度与条目数有上限。
- mtime 缓存避免每 2 秒轮询重复解析。
- JSON/JSONC 用 `jsonc-parser`（容忍注释与尾逗号），TOML 用 `smol-toml`。
- 支持 `mcpServers`、`servers`、`mcp`、`mcp_servers` 容器，以及 Codex `[mcp_servers.*]`。
- 只有**专门存放 MCP 的配置**（`mcp.json` / `.mcp.json` / `connectors.json`）缺少容器时才提示；`~/.claude.json`、`settings.json`、`config.toml`、`opencode.json` 这类通用设置文件没有容器属于正常情况，不会产生 warning。用户通过 `agents.<id>.mcp` 显式指定的路径按专用文件处理。
- 坏文件与超大文件记录为 warning，不阻断其它来源；空目录只是没有能力。

第三方项目在快照中标记 `status: 'configured'`、`toolCountKnown: false`，不会 spawn 进程探测。

### Client 状态

`store.ts` 用 `useSyncExternalStore` 暴露一个 store：

- `watch()` 流订阅快照，断线后指数退避重连。
- 搜索 120ms 防抖；筛选/排序由 `shared/filter.ts` 纯函数完成。
- 开关采用乐观更新；失败回滚并显示错误。
- Drawer、Dialog、Toast、pending 集合都在同一 store 内，避免跨组件竞态。
- Toast 默认 5000ms 关闭；撤销调用 Host 的 undo token。

页面通过 `ResizeObserver` 测量容器宽度，写入 `data-ch-size`：

| 宽度 | 断点 |
| --- | --- |
| `> 1180` | `wide` |
| `≤ 1180` | `medium` |
| `≤ 860` | `narrow` |
| `≤ 520` | `small` |

Drawer 与 Dialog 通过 Portal 挂到 `.dsh-capability-hub` 容器，继承 `--ch-*` 变量，避免被 DSH 布局裁剪。

## Remote 方法

命名空间：`capabilityHub`。Client 侧把 `RemoteResult<T>` 解包为普通 Promise。

| 方法 | 说明 |
| --- | --- |
| `snapshot()` | 当前完整快照 |
| `watch(signal)` | 快照流；revision 去重 |
| `parseMcpConfig(text)` | 解析粘贴配置，返回脱敏预览与一次性 token（10 分钟） |
| `installParsed(token, indices)` | 安装预览中选中的条目 |
| `installMcp(input)` | 直接安装 MCP 草稿 |
| `updateMcp(name, input)` | 编辑补丁行，保留凭据占位符 |
| `removeMcp(name)` | 仅删除 `inserted` 行，返回 undo |
| `setMcpEnabled(name, enabled)` | 启停并返回 restart 提示 |
| `restartMcp(name)` | 重启连接 |
| `probeMcp(name)` | 主动探测工具与状态 |
| `getMcpDraft(name)` | 编辑用脱敏草稿 |
| `installSkill(input)` | 目录 / 文件 / Git 安装 |
| `removeSkill(name)` | 移到 trash，返回 undo |
| `setSkillEnabled(name, enabled)` | 更新 manifest 并 invalidate provider |
| `getSkillContent(name)` | frontmatter + 正文（8KB 截断） |
| `listCatalog()` | 本地索引列表 |
| `installCatalog(names)` | 安装索引条目，复合 undo |
| `importCapabilities(keys, target)` | 从只读来源导入到 DSH |
| `undo(token)` | 单次消费撤销 |
| `refresh()` | 失效缓存并重建快照 |

## 数据流

```text
DSH services ─┐
              ├─> SnapshotBuilder ──> revision/hash ──> Remote.watch ──> store ──> React
External scan ┘

UI action ──> store (optimistic) ──> Remote ──> adapter ──> DSH write
                                      │
                                      └─> 失败回滚 + toast / undo token
```

快照构建做三件事：按 key 去重、合并 `installedScopes`（DSH 优先）、折叠操作记录与统计。只有 hash 变化时才推送，避免 2 秒轮询造成无意义渲染。

## 内置索引

`catalog/catalog.json` 是数组，每条记录：

```jsonc
{
  "name": "memory",
  "kind": "mcp",              // mcp | skill
  "description": "……",
  "transport": "stdio",       // MCP 必填
  "command": "npx",
  "args": ["-y", "..."],
  "tags": ["memory", "local"],
  "source": "index"           // MCP 可省略；Skill 必须指向 catalog 内路径
}
```

Skill 条目示例：

```jsonc
{
  "name": "skill-authoring",
  "kind": "skill",
  "description": "按 frontmatter 与 kebab-case 约定编写可被 DSH 发现的 Skill。",
  "tags": ["skill", "authoring"],
  "source": "skills/skill-authoring"
}
```

维护规则：

- 条目的 `name` 必须唯一，MCP 名称需满足 `[A-Za-z0-9_-]{1,32}`，Skill 名称需为 kebab-case。
- Skill 的 `source` 必须位于 `catalog/` 内，目录包含 `SKILL.md`，或指向单个 `.md`。
- 不添加任何网络安装源；索引只引用随包文件。
- 新增条目后运行 `pnpm test`，`tests/install.spec.ts` 会检查列表、安装与越界/缺失来源。

## 故障排查

| 现象 | 排查 |
| --- | --- |
| 左侧栏没有入口 | 确认 `cordis.patch.yml` 已注册、`dsh.bundle.patch` 指向正确、插件已启用；刷新 DSH。 |
| 页面一直加载 | 看 Host 日志是否有 adapter 初始化失败；确认 `configEditor`、`mcpManager`、`skills` 服务已注入。 |
| 第三方来源为空 | 检查该 Agent 的实际配置路径与 `agentsHome`；空目录、坏文件或超限文件会给出 warning。 |
| MCP 写明失败 | 查看返回错误码：`readonly` 表示来源不可写；`conflict` 表示名称/row 冲突；`invalid-input` 检查传输字段。 |
| Skill 停用后仍出现 | 确认 `disabled.json` 可写、`DisabledSkillProvider` 已注册；必要时调用 `refresh()`。 |
| 卸载无法撤销 | undo token 只有 5 秒且单次有效；trash 目录被外部清理后无法恢复。 |
| 凭据显示为 `${credential:REF}` | 这是预期行为；页面不会显示明文。若需更新，重新填写凭据字段。 |
| 断开连接 | store 会指数退避重连；检查 DSH gateway 与 Host 是否仍在运行。 |

## 测试与验收

```bash
pnpm typecheck
pnpm test
pnpm build
```

测试覆盖：

- `shared.spec.ts`：key、脱敏、状态、筛选/排序/统计、边界校验。
- `interop.spec.ts`：JSONC/TOML、容器归一化、Skill 文档、外部扫描。
- `snapshot.spec.ts`：折叠、DSH 归属、revision。
- `mcp-adapter.spec.ts`：列表、CRUD、凭据掩码、启停、重启、探测。
- `skills-adapter.spec.ts`：列表、停用、目录/文件安装、trash/undo、symlink 拒绝。
- `install.spec.ts`：粘贴预览、批量安装、跨 Agent 导入、本地索引、复合 undo。
- `store.spec.ts`：watch、搜索防抖、筛选、乐观更新、回滚、Toast。
- `client-ui.spec.tsx`：卡片、Drawer、Dialog、Toast 与 dsh-only 禁用。

真实 DSH profile 的验收需要在装有 DSH 的环境中加载本包，检查侧栏入口、整页挂载、热重载与卸载恢复；这部分无法在纯 Node 测试中替代。
