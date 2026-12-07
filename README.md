# dsh-capability-hub

DeepSeek Harness（DSH）的 MCP 与 Skill 统一管理页。它从 DSH 及本机其它 Agent 收集能力，提供一致的状态视图、安装来源、启停与撤销，并把所有写入严格限制在 DSH。

## 安装

把本包安装到 DSH profile 后，`cordis.patch.yml` 会以 `insert` 行注册插件：

```yaml
- insert:
    - id: dsh-capability-hub
      name: dsh-capability-hub
```

构建与本地验证：

```bash
pnpm install
pnpm build     # tsc 产出声明 + tsdown 打包 lib/client/index.js
pnpm test      # vitest：Host / Client / 安全与撤销
```

## 挂载点

| 位置 | Slot | 说明 |
| --- | --- | --- |
| 左侧栏入口 | `sidebar.panellist` | id `dsh-capability-hub`，order `40`，图标 `icon.svg` |
| 主区域整页 | `main` | 能力中心整页，不占用 DSH 原有页面 |

页面状态（搜索、筛选、视图、Drawer 选中项）只在当前页面生命周期内保持，不写入 URL。

## 功能

- **能力总览**：DSH 的 MCP 服务器与 Skill、工具数量、连接状态、最近更新时间。
- **只读发现**：Claude Code、Cursor、CodeBuddy、WorkBuddy、Codex、OpenCode、VS Code、Windsurf 的配置与 Skill 目录。
- **安装来源**：粘贴 MCP JSON/JSONC/TOML、本机发现、Skill 目录/单文件/Git、随包内置索引。
- **管理操作**：启停、重启、卸载；卸载与批量安装支持 5 秒撤销。
- **详情抽屉**：概览、配置、安装范围矩阵、工具清单；Skill 额外展示定义。
- **导出**：导出当前可见能力为 JSON，所有敏感字段已掩码。

## dsh-only 写入边界

`capability-hub` 只写入 DSH：

- MCP 写入 DSH profile 的 `insert` 补丁行，由 `configEditor` 热重载接管。
- Skill 写入 `$DSH_HOME/skills`（用户级）或工作区 DSH Skill 根。
- 停用 Skill 只更新 `$DSH_HOME/capability-hub/disabled.json`，不移动原文件；删除插件即恢复全部 Skill。
- 其它 Agent 的配置、Skill 目录和状态只读；它们的 scope chip、目标选择器和“安装到其它 Agent”按钮禁用并带 tooltip。
- 第三方 MCP/Skill 显示为“已配置”，工具数“未探测”，更新时间“—”，不会为其启动进程。

第三方能力可以通过“本机发现”导入到 DSH；导入只读取来源并创建 DSH 自己的副本或补丁行。

## 凭据处理

- 配置中的 `env`、`headers`、URL 查询参数等敏感字段在 Host 侧递归掩码，页面、快照与导出都只看到 `••••••••`。
- 需要保留的凭据会转换为 `${credential:REF}` 占位符（`CH_<SERVER>_<FIELD>`），明文写入 DSH credentials，不跨 Remote 边界。
- 编辑时占位符原样保留；未修改的凭据不会被重新落库。

## 数据目录

| 路径 | 用途 |
| --- | --- |
| `$DSH_HOME/skills/` | DSH 用户级 Skill |
| `$DSH_HOME/capability-hub/disabled.json` | Skill 停用清单（版本化，损坏时自动备份） |
| `$DSH_HOME/capability-hub/skill-trash/` | 卸载 Skill 的临时位置，撤销后恢复 |
| DSH profile `cordis.patch.yml` | MCP 服务器 `insert` 行 |

可通过插件配置覆盖 `dshHome`、`agentsHome`、`workspaceRoot` 与每个 Agent 的额外只读路径。

## 配置

```ts
interface Config {
  dshHome?: string
  agentsHome?: string
  workspaceRoot?: string
  agents?: Partial<Record<AgentId, { mcp?: string[]; skills?: string[] }>>
}
```

默认值依次读取 `DSH_HOME`、`DSH_AGENTS_HOME`、`DSH_WORKSPACE`，最后回退到 `~/.dsh`、`~/.agents` 与 DSH 的 sandbox workspace。

## 内置索引

`catalog/catalog.json` 是随包发布的本地索引，不访问网络。每条记录包含名称、类型、描述以及 MCP 或 Skill 的安装字段；Skill 的 `source` 指向 `catalog/` 内的目录或 `.md` 文件。维护方式见 [docs/implementation.md](docs/implementation.md#内置索引)。

## 文档

- [实现说明](docs/implementation.md)：模块划分、Remote 方法、数据流、故障排查。
- [OpenSpec 变更](openspec/changes/implement-capability-hub/)：设计、规格与任务清单。

## 许可证

Apache-2.0
