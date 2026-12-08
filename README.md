# dsh-capability-hub

DeepSeek Harness（DSH）的 MCP 与 Skill 统一管理页。包名 `@sysusicily/dsh-capability-hub`，插件 id `dsh-capability-hub`；左侧栏「能力中心「Skill / MCP」」打开 `main` 整页。

- **能力总览**：DSH 的 MCP 服务器与 Skill、工具数量、连接状态与更新时间。
- **管理 DSH**：启停、重启、卸载、批量安装；卸载与批量安装支持 5 秒撤销。
- **只读发现**：Claude Code、Cursor、CodeBuddy、WorkBuddy、Codex、OpenCode、Antigravity、Gemini CLI、OpenClaw、GitHub Copilot CLI、Kiro、Factory Droid、Cline CLI、Crush、Amp、Junie、Grok Build、Mistral Vibe、Kilo Code、Qwen Code、Kimi Code、Trae、Qoder 的 MCP 配置与 Skill 目录；导入只在 DSH 侧创建副本。
- **安装来源**：粘贴 MCP JSON/JSONC/TOML、本机发现、Skill 目录/单文件/Git、上传 zip/tar.gz/tgz/tar 压缩包、随包 `catalog/catalog.json` 内置索引。
- **写入边界**：只写 DSH profile 的 `insert` 补丁行与 `$DSH_HOME/skills`；停用 Skill 只记 `$DSH_HOME/capability-hub/disabled.json`，不移动原文件。
- **凭据**：`env`、`headers`、URL 查询参数在 Host 侧递归掩码，页面、快照与导出只见 `••••••••`；需要保留的值转成 `${credential:REF}`。

页面状态（搜索、筛选、视图、Drawer 选中项）只在当前页面生命周期内保持，不写入 URL。可通过插件配置覆盖 `dshHome`、`agentsHome`、`workspaceRoot`，见 [实现说明](docs/implementation.md)。

## 安装

从 GitHub 直装，装的就是仓库里已构建的 `lib/`，不用再 build：

```bash
dsh plugin --profile <profile> add github:sysusicily/dsh-capability-hub
dsh web
```

本机源码或打过包时也可以用路径 / `.tgz`：

```bash
dsh plugin --profile web add '@sysusicily/dsh-capability-hub@link:/path/to/dsh-capability-hub'   # 路径
dsh plugin --profile web add ./sysusicily-dsh-capability-hub-<version>.tgz                      # pnpm pack 生成
```

声明的宿主范围是 `engines.dsh`：`>=0.2.2-rc.5 <0.3.0`。官方 App `0.2.2-rc.5` 把 MCP 写在 `mcp-manager` 的 `servers` 字典里；`0.2.3` 起才有按服务拆开的配置行（`insert` / `editRow` / `remove`）。插件看宿主有没有这些方法，有就写配置行，没有就改字典。Skill 发现、凭据占位和侧栏入口两边用的是同一套接口。

**从 deepseek-harness 仓库跑（本地开发）时一律用 `pnpm dsh`。** `dsh` 不在 PATH 上，它只是 `@deepseek-ai/dsh` 包提供的 bin；仓库里用 `pnpm dsh` 走 `apps/cli` 源码，版本跟着仓库走，落在上面的范围内即可。所有命令都要在仓库根目录执行：

```bash
cd /path/to/deepseek-harness
pnpm dsh plugin --profile web add '@sysusicily/dsh-capability-hub@link:/path/to/dsh-capability-hub'
pnpm dsh plugin --profile web install   # 之后同步依赖
pnpm dsh web --profile web
```

`pnpm add` 只装进 `node_modules`，不会启用宿主插件层，必须用 `dsh plugin add`。`lib/` 随仓库提交：改完源码要 `pnpm run build` 并把 `lib/` 一起提交，否则直装拿到的是旧产物。

包名用 scope 名而不是 `dsh-capability-hub`，是为了不和 npm 上同名的第三方插件在同一个 profile 里撞依赖。

## 卸载

```bash
dsh plugin --profile <profile> remove @sysusicily/dsh-capability-hub
```

仓库内开发时同样换成 `pnpm dsh plugin --profile web remove @sysusicily/dsh-capability-hub`。

应用在跑时先完全退出（profile 有写锁）；`DSH_HOME` 要与安装时一致。`remove` 不删 `$DSH_HOME/capability-hub/`（`disabled.json`、`skill-trash/`），需要一并清掉时手动删该目录。

## 推送到 dsh-market

dsh-market 本身不收条目，目录来自 [awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)：一个插件一个 YAML（`data/plugins/sysusicily__dsh-capability-hub.yml`），合并后通常一天内自动收录，不要求先发 npm。

```bash
./scripts/submit-market.sh --dry-run   # 检查清单并打印条目，不碰远端
./scripts/submit-market.sh             # fork → 写条目 → 推送 → 开 PR
./scripts/submit-market.sh -y          # 跳过确认
```

前置：`gh auth login`；先 `pnpm run build`，把 `lib/` 提交并推送，评审看的是 GitHub 上的 `main`。脚本会核对 `dsh.bundle`、仓库创建满 1 天、`dsh-plugin` topic，缺 topic 时自动补。

## 开发

```bash
pnpm install
pnpm test
pnpm run build   # tsc 声明 → lib/；tsdown 打包网页端 lib/client/index.js
```

`lib/client/index.js` 是 `window.__ModuleLoader__.load` 工厂，不是裸 ESM。

