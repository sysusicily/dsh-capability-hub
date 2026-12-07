## 1. 工程骨架与构建契约

- [x] 1.1 创建 `package.json`，声明 `dsh-capability-hub`、`type: module`、host/client exports、`dsh.bundle.patch`、`dsh.client`、peer/dev 依赖（含 `jsonc-parser`、`smol-toml`、`yaml`、`@deepseek-ai/dsh-home-paths`）与 `icon.svg`
- [x] 1.2 创建 `cordis.patch.yml`，以 `insert` 行注册 `dsh-capability-hub`
- [x] 1.3 创建 `tsconfig.json`（NodeNext、React JSX、declaration/sourcemap）与 `tsdown.config.ts`（CJS loader banner/intro/footer、external React）
- [x] 1.4 创建 `src/host`、`src/shell`、`src/shared`、`tests` 目录与入口占位（内置索引素材放在包根 `catalog/`，不由 `src/` 承载）
- [x] 1.5 实现 `icon.svg` 与 `CapabilityHubIcon`，确认 sidebar 渲染尺寸
- [x] 1.6 跑通 `pnpm build`，确认 `lib/host/index.js`、`lib/client/index.js` 与 `.d.ts` 产物符合 DSH bundle 契约

## 2. 共享模型与纯函数

- [x] 2.1 定义 `AgentId`、`CapabilityKind`、`CapabilityStatus`、`AgentView`、`CapabilityItem`、`HubSnapshot`、`ActivityEntry`
- [x] 2.2 实现 key 规范化：MCP 小写/空白与下划线转 `-`，Skill 校验 kebab-case
- [x] 2.3 实现跨 Agent 去重与 `installedScopes` 合并，保留 DSH 优先
- [x] 2.4 实现敏感字段识别、递归掩码、`redactedFields` 记录与 `${credential:REF}` 保留
- [x] 2.5 实现 Bearer/Basic/Token 前缀拆分与 credential ref 生成（`CH_<SERVER>_<FIELD>`，去重）
- [x] 2.6 实现状态映射：`McpConnectionStatus`/`McpManagedServerStatus` → `CapabilityStatus`
- [x] 2.7 实现筛选/排序/统计纯函数：类型、状态、关键词、名称/状态排序、四张统计卡
- [x] 2.8 为 2.1–2.7 写单元测试，覆盖空值、冲突、嵌套与异常输入

## 3. DSH MCP Adapter

- [x] 3.1 实现 `listMcpItems()`：读取 `configEditor.entries()`、`configuration()`、`mcpManager.list()`、`tools.getAll()`
- [x] 3.2 实现归属判定：`inserted` / `bundle-or-inherited` / `manager-config`，写入 `managed` 标记
- [x] 3.3 实现 row id 生成与冲突处理（`ch-mcp-<slug>`，冲突追加序号）；`serverName` 规范化为 `[A-Za-z0-9_-]{1,32}`，与现有 manager/row 冲突时追加序号
- [x] 3.4 实现 `installMcp`：校验草稿、`configEditor.insert`、成功/失败返回
- [x] 3.5 实现 `updateMcp`：读取当前 config、`configEditor.editRow`、保留凭据占位符
- [x] 3.6 实现 `removeMcp`：仅允许 inserted、`configEditor.remove`、保存原始 row 供 undo
- [x] 3.7 实现 `setMcpEnabled`：`pluginManager.listPlugins` 找 entryId、`setPluginEnabled`、映射 `overridden/restart-required`
- [x] 3.8 实现 `restartMcp` 与 `probeMcp`，映射真实状态、工具名与诊断
- [x] 3.9 实现 `getMcpDraft`：脱敏展示 + 明文凭据提取/落库/占位符替换
- [x] 3.10 用 fixture profile 写集成测试：新增/编辑/删除/启停/失败回滚/只读来源

## 4. DSH Skill Adapter

- [x] 4.1 实现 `listSkills()`：`ctx.skills.snapshot({ cwd })` + manifest 合并 + 来源/路径/调用策略
- [x] 4.2 实现 `disabled.json` 读写、版本化结构、损坏备份与 warning
- [x] 4.3 实现 mask provider：rank 0、invocation false、`list/get`、`control.invalidate`
- [x] 4.4 实现 `setSkillEnabled`：更新 manifest + invalidate + undo token
- [x] 4.5 实现目录安装：`SKILL.md` 校验、frontmatter name 校验、目标存在拒绝、symlink 检查
- [x] 4.6 实现单文件安装：`.md` 复制为 `<name>.md`、frontmatter 校验
- [x] 4.7 实现 Git 安装：协议白名单、`spawn git clone --depth 1`、超时、tmp 清理
- [x] 4.8 实现 `removeSkill`：可写根判定、移动到 trash、undo 恢复
- [x] 4.9 实现 `getSkillContent`：frontmatter + 正文截断 8KB
- [x] 4.10 实现安装后 300ms 刷新与 `pendingRefresh` 重试
- [x] 4.11 写集成测试：停用/启用/插件卸载恢复、目录/文件/Git、越权路径、symlink、trash/undo

## 5. 第三方 Agent 只读发现

- [x] 5.1 定义 Agent 根配置表与插件 config 覆盖字段（`dshHome`、`agentsHome`、额外路径）
- [x] 5.2 实现 JSON/JSONC 读取（`jsonc-parser`，≤2MB，容错注释/尾逗号）
- [x] 5.3 实现 TOML 读取（`smol-toml`）与 Codex `[mcp_servers.*]` 归一化
- [x] 5.4 实现容器/数组/单 server 归一化：`mcpServers`、`servers`、`mcp`、`mcp_servers`
- [x] 5.5 实现 stdio/HTTP/OpenCode/VS Code/Windsurf 字段映射
- [x] 5.6 实现 Skill 目录扫描：`SKILL.md` 与扁平 `.md`，frontmatter 解析，只读
- [x] 5.7 实现 mtime 缓存、坏文件 warning、来源可用性标记
- [x] 5.8 实现第三方面向 Client 的脱敏视图：状态“已配置”、工具“未探测”、更新时间未知为 `—`
- [x] 5.9 写夹具测试：Claude/Cursor/CodeBuddy/WorkBuddy/Codex/OpenCode 各格式、坏文件、超大文件、空目录

## 6. 安装来源与撤销

- [x] 6.1 实现 Host 侧 `parseMcpConfig`：格式识别、归一化、脱敏预览、一次性 token、10 分钟 TTL
- [x] 6.2 实现 `installParsed`：按 indices 安装、同名跳过、逐项结果、复合 undo
- [x] 6.3 实现 `importCapabilities`：按 key 找原始草稿、MCP row / Skill 复制、逐项结果
- [x] 6.4 实现凭据占位符导入：不写明文、保留 auth 前缀、`needsCredential`
- [x] 6.5 实现 `installSkill` 来源路由（directory/file/git）与统一校验
- [x] 6.6 增加 `catalog/catalog.json` 与 `listCatalog`/`installCatalog`（仅本地、无网络）
- [x] 6.7 实现 `UndoRegistry`：TTL 5s、单次消费、复合逆序、过期结果
- [x] 6.8 实现操作记录 `ActivityEntry` 与快照合并
- [x] 6.9 写测试：token 过期/复用、批量部分失败、同名跳过、undo 过期、凭据不泄漏

## 7. Remote 与快照

- [x] 7.1 定义 `CapabilityHubRemoteMap` 与共享 `parse` 校验器
- [x] 7.2 实现 `CapabilityHubRemote extends TypertRemoteService`，命名空间 `capabilityHub`
- [x] 7.3 用 `@Remote` 暴露 snapshot/parse/install/update/remove/toggle/restart/probe/skill/import/undo/refresh
- [x] 7.4 实现 `watch(signal)` stream：mcpManager.watch + 2s 轮询 + 100ms 合并 + revision 去重
- [x] 7.5 实现快照重建与 stable hash：变更才 yield，操作后主动 bump
- [x] 7.6 实现插件 dispose：abort watch、清 timer、清 undo、注销 mask provider
- [x] 7.7 写 Remote 契约测试：strictCodec 往返、错误包装、取消信号、断线

## 8. Client 外壳与样式

- [x] 8.1 创建 `src/shell/index.ts`：注入 `slots/remote`，注册 `sidebar.panellist` 与 `main`（文案直接使用中文，不引入 locale 包）
- [x] 8.2 实现 `src/shell/remote.ts` 客户端 contribution 与 `api.ts` 解包
- [x] 8.3 从原型提取 CSS，完成 `ch-`/`--ch-` 前缀化与 `.dsh-capability-hub` 作用域
- [x] 8.4 实现 `ensureStyles` 注入、`color-scheme: light`、字体/变量/基础控件样式
- [x] 8.5 实现页内 `HubSidebar`：brand、DSH/其它/待引入、子导航、计数、footer chip/live
- [x] 8.6 实现 `Topbar`、`PageHead`、`Notice`、`Stats`、`Toolbar`，布局与原型一致
- [x] 8.7 实现 `CapabilityList` 与 `CapabilityCard`（列表/卡片、头像、徽章、描述、meta、scope chips、操作区）
- [x] 8.8 实现空态、加载态、断线态与错误条
- [x] 8.9 实现 `ResizeObserver` 容器宽度测量与 1180/860/520 断点（`data-ch-size` 同步到 Portal），验证窄容器折叠
- [x] 8.10 实现 Portal 层与 `.dsh-capability-hub` 变量承接，验证抽屉/弹窗不被裁剪

## 9. Client 交互

- [x] 9.1 实现 store：`useSyncExternalStore` 订阅 watch、快照、连接状态、pending 集合
- [x] 9.2 实现视图状态（scope/agent/type/q/status/sort/view/tab）在页面生命周期内保持，不写入 URL
- [x] 9.3 实现搜索 120ms 防抖、类型/状态筛选、排序、结果计数
- [x] 9.4 实现 `⌘/Ctrl+K`、`Esc`、卡片 Enter/Space、焦点恢复与抽屉/弹窗焦点管理
- [x] 9.5 实现 scope chip：DSH 安装/卸载 + undo；其它 Agent disabled + tooltip
- [x] 9.6 实现开关：乐观状态、失败回滚、pending 禁用
- [x] 9.7 实现重启：MCP 置 connecting、完成后真实状态；Skill 重新扫描
- [x] 9.8 实现卸载：确认弹窗、影响预览、确认删除、Toast undo
- [x] 9.9 实现 Toast 队列、5.0s 自动关闭、撤销调用与“已撤销/已过期”
- [x] 9.10 实现导出 JSON：当前可见 items、`secretFieldsMasked:true`、Blob 下载
- [x] 9.11 实现“一键引入全部”的进度、结果汇总与部分失败提示

## 10. Drawer 与弹窗

- [x] 10.1 实现 Drawer 外壳、滑入/滑出、scrim、关闭按钮
- [x] 10.2 实现 MCP 概览/配置/安装范围/工具四 tab，真实状态与诊断
- [x] 10.3 实现 Skill 概览/定义/安装范围三 tab，frontmatter、正文摘要、查看完整定义
- [x] 10.4 实现安装范围矩阵：DSH 可切换、其它 Agent 只读
- [x] 10.5 实现安装弹窗四 tab：粘贴/本机发现/Skill 来源/索引
- [x] 10.6 实现粘贴预览：防抖解析、勾选、已存在标记、错误提示、示例填充
- [x] 10.7 实现本机发现列表：来源 dot、名称、类型、引入按钮、仅所选过滤
- [x] 10.8 实现 Skill 来源表单：名称/路径/简介、kebab-case 校验、提交
- [x] 10.9 实现内置索引列表与安装
- [x] 10.10 实现卸载/操作记录/集成说明弹窗，文案改为 main 挂载与 dsh-only
- [x] 10.11 实现安装目标固定 DSH、禁用选择器与策略说明

## 11. dsh-only 与真实状态适配

- [x] 11.1 全局策略说明：页面 notice 或集成弹窗明确“只写 DSH，其它 Agent 只读”
- [x] 11.2 禁用所有第三方 scope chip、footer 安装按钮、目标选择器，保留视觉位置与 tooltip
- [x] 11.3 第三方 MCP/Skill 状态改为“已配置/只读”，工具数“未探测”，更新时间“—”
- [x] 11.4 外部/待引入视图统计卡文案改为“已配置/待引入”
- [x] 11.5 失败诊断使用真实 `statusDetail`，移除硬编码示例错误
- [x] 11.6 审计所有交互，确保不存在写入第三方配置的路径

## 12. 测试与验收

- [x] 12.1 单元测试通过：解析、归一化、脱敏、状态映射、筛选/排序/统计
- [x] 12.2 Host 集成测试通过：MCP CRUD/启停/重启/探测、Skill 安装/停用/卸载/undo
- [x] 12.3 安全测试通过：明文不进入 Remote/导出、路径穿越、symlink、超大文件、Git 协议
- [x] 12.4 Client 测试通过：视图切换、搜索筛选、Drawer/Modal/Toast、快捷键、dsh-only 禁用
- [ ] 12.5 视觉验收：1440/1180/860/520 与原型逐屏对比，记录截图
- [x] 12.6 动效验收：抽屉 240ms、遮罩 200ms、弹窗 180ms、Toast 220ms、5.0s 撤销
- [x] 12.7 性能验收：100 项列表筛选 < 16ms、初始快照 < 300ms、2s 轮询无明显 CPU 峰值
- [ ] 12.8 在真实 DSH profile 中安装插件，验证侧栏入口、整页挂载、热重载与卸载恢复

## 13. 文档与发布

- [x] 13.1 编写 `README.md`：安装、挂载点、dsh-only 边界、凭据占位符、数据目录
- [x] 13.2 编写 `docs/implementation.md`：模块划分、Remote 方法、故障排查
- [x] 13.3 增加 `catalog/catalog.json` 的维护说明
- [x] 13.4 检查 `package.json` files/exports/engines，确保发布包含 `icon.svg`、`cordis.patch.yml`、`lib/**`、`catalog/**`
- [x] 13.5 运行 `openspec validate implement-capability-hub` 并修复所有 spec 格式问题
