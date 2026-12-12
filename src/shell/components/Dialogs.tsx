/**
 * The four dialogs: install (paste/discover/skill/catalog), uninstall
 * confirmation, activity log and integration notes. A closed dialog stays
 * mounted for its 180ms exit transition.
 */
import {
  useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode,
} from 'react'
import type { AgentView, CapabilityItem, CatalogItem, ParsedMcpPreview, SkillSourceInput } from '../../shared/types.js'
import { capabilityReach } from '../../shared/filter.js'
import { isSkillArchiveName, MAX_SKILL_ARCHIVE_BYTES, SKILL_ARCHIVE_EXTENSIONS } from '../../shared/limits.js'
import { Icon } from '../icons.js'
import { useFocusTrap, usePresence } from '../hooks.js'
import type { HubState, HubStore, InstallTab, ModalState } from '../store.js'
import { errorText, INSTALL_TABS } from '../store.js'
import { colorFor, DSH_ONLY_HINT, inDsh, initialOf, uninstallTarget } from '../view.js'

/** Copy hint per install tab. */
const HINTS: Record<HubState['installTab'], string> = {
  paste: '仅本机写入，不会上传配置',
  discover: '只复制配置结构，凭据使用占位符',
  skill: '安装到 $DSH_HOME/skills/<name>，失败会清理临时目录',
  catalog: '内置索引随包发布，不访问网络',
}

const TAB_LABELS: Record<InstallTab, string> = {
  paste: '粘贴配置',
  skill: '本地 / 压缩包',
  discover: '本机发现',
  catalog: '内置索引',
}

/** Human-readable upload size. */
function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Read one browser File as standard base64, in chunks to stay off the call stack. */
async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

/** The fixed target picker. */
function TargetPicker(): ReactNode {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
      <span className="ch-muted" style={{ fontSize: 12.5 }}>安装到</span>
      <select
        className="ch-select2"
        style={{ width: 'auto', minWidth: 230 }}
        value="dsh"
        disabled
        aria-label="安装目标（固定为 DeepSeek Harness）"
        title={DSH_ONLY_HINT}
      >
        <option value="dsh">DeepSeek Harness（唯一可写目标）</option>
      </select>
      <span className="ch-faint" style={{ fontSize: 11.5 }}>{DSH_ONLY_HINT}</span>
    </div>
  )
}

/** Install dialog with all four sources. State stays inside the dialog. */
function InstallDialog({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const kind = state.installKind
  const tab = state.installTab
  const only = state.modal?.kind === 'install' ? state.modal.only : undefined
  const [busy, setBusy] = useState(false)

  // Paste tab.
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<ParsedMcpPreview | null>(null)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const [parseError, setParseError] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)

  // Skill tab.
  const [skillName, setSkillName] = useState('')
  const [skillPath, setSkillPath] = useState('')
  const [skillMode, setSkillMode] = useState<'path' | 'archive'>('path')
  const [skillError, setSkillError] = useState<string | null>(null)
  const [archive, setArchive] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const archiveInput = useRef<HTMLInputElement | null>(null)

  // Catalog tab.
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  useEffect(() => {
    if (text.trim().length === 0) {
      setPreview(null)
      setParseError(null)
      setParsing(false)
      return
    }
    let active = true
    setParsing(true)
    const timer = setTimeout(() => {
      void store.parseMcpConfig(text).then(
        (value) => {
          if (!active) return
          setPreview(value)
          setParseError(null)
          setChecked(new Set(value.items.map((_item, index) => index)))
          setParsing(false)
        },
        (error: unknown) => {
          if (!active) return
          setPreview(null)
          setParseError(errorText(error))
          setParsing(false)
        },
      )
    }, 300)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [text, store])

  const discovered = useMemo(() => {
    const items = (state.snapshot?.items ?? []).filter(item => (
      !inDsh(item) && item.kind === kind && (only === undefined || item.key === only)
    ))
    const agents = new Map((state.snapshot?.agents ?? []).map(agent => [agent.id, agent]))
    return { items, agents }
  }, [state.snapshot, only, kind])

  const catalogItems = useMemo(
    () => catalog?.filter(entry => entry.kind === kind) ?? null,
    [catalog, kind],
  )
  const kindLabel = kind === 'mcp' ? 'MCP' : 'Skill'

  useEffect(() => {
    if (tab !== 'catalog' || catalog !== null) return
    let active = true
    void store.listCatalog().then(
      (value) => { if (active) setCatalog(value) },
      (error: unknown) => { if (active) setCatalogError(errorText(error)) },
    )
    return () => { active = false }
  }, [tab, catalog, store])

  const sample = `{
  "mcpServers": {
    "browser-use": { "command": "npx", "args": ["-y", "@browser-use/mcp"] },
    "docs": { "url": "https://example.com/mcp" }
  }
}`

  const submitPaste = (): void => {
    if (preview === null) {
      store.toast('请先粘贴并解析配置', 'error')
      return
    }
    if (checked.size === 0) {
      store.toast('请先勾选至少一项配置', 'error')
      return
    }
    setBusy(true)
    void store.installParsed(preview.token, [...checked].sort((a, b) => a - b)).finally(() => setBusy(false))
  }

  const chooseArchive = (file: File): void => {
    if (!isSkillArchiveName(file.name)) {
      store.toast(`仅支持 ${SKILL_ARCHIVE_EXTENSIONS.join(' / ')} 压缩包`, 'error')
      return
    }
    if (file.size > MAX_SKILL_ARCHIVE_BYTES) {
      store.toast(`压缩包超过 ${formatBytes(MAX_SKILL_ARCHIVE_BYTES)}`, 'error')
      return
    }
    setArchive(file)
    setSkillError(null)
  }

  const submitSkill = (): void => {
    const name = skillName.trim()
    if (name.length > 0 && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
      store.toast('技能名称需为 kebab-case，例如 pdf-reader；也可以留空', 'error')
      return
    }
    const named = name.length === 0 ? {} : { name }
    // The toast fades after a few seconds; keep the failure in the dialog until the input changes.
    const failed = (error: unknown): void => { setSkillError(errorText(error)) }
    setSkillError(null)
    if (skillMode === 'archive') {
      if (archive === null) {
        store.toast('请先选择压缩包', 'error')
        return
      }
      setBusy(true)
      void fileToBase64(archive)
        .then(
          data => store.installSkillArchive({ ...named, fileName: archive.name, data }),
          (error: unknown) => {
            store.toast(`读取压缩包失败：${errorText(error)}`, 'error')
            throw error
          },
        )
        .catch(failed)
        .finally(() => setBusy(false))
      return
    }
    const value = skillPath.trim()
    if (value.length === 0) {
      store.toast('请填写目录、SKILL.md 或 Git 地址', 'error')
      return
    }
    const kind: SkillSourceInput['kind'] = /^(https?:\/\/|ssh:\/\/|git@[^:]+:)/i.test(value)
      ? 'git'
      : value.endsWith('.md') ? 'file' : 'directory'
    setBusy(true)
    void store.installSkill({ ...named, source: { kind, value } }).catch(failed).finally(() => setBusy(false))
  }

  const submit = (): void => {
    if (tab === 'paste') submitPaste()
    else if (tab === 'discover') {
      if (discovered.items.length === 0) {
        store.toast(`没有可引入的 ${kindLabel}`, 'error')
        return
      }
      setBusy(true)
      void store.installAll(discovered.items.map(item => item.key)).finally(() => setBusy(false))
    } else if (tab === 'skill') submitSkill()
    else store.closeModal()
  }

  const primaryDisabled = tab === 'paste'
    ? preview === null || checked.size === 0 || parsing || busy
    : tab === 'discover'
      ? discovered.items.length === 0 || busy
      : tab === 'catalog' ? busy : busy

  return (
    <>
      <div className="ch-modal-head">
        <h2>安装能力</h2>
        <p>只写入 DeepSeek Harness；其它 Agent 仅只读展示。</p>
        <div className="ch-seg" role="group" aria-label="安装类型" style={{ marginTop: 12 }}>
          <button
            type="button"
            aria-pressed={kind === 'skill'}
            className={kind === 'skill' ? 'active' : ''}
            disabled={only !== undefined && kind !== 'skill'}
            onClick={() => store.setInstallKind('skill')}
          >
            <Icon name="spark" />
            Skill
          </button>
          <button
            type="button"
            aria-pressed={kind === 'mcp'}
            className={kind === 'mcp' ? 'active' : ''}
            disabled={only !== undefined && kind !== 'mcp'}
            onClick={() => store.setInstallKind('mcp')}
          >
            <Icon name="terminal" />
            MCP
          </button>
        </div>
        <div className="ch-tabs" role="tablist">
          {INSTALL_TABS[kind].map(value => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={tab === value ? 'active' : ''}
              onClick={() => store.setInstallTab(value)}
            >
              {TAB_LABELS[value]}
            </button>
          ))}
        </div>
      </div>
      <div className="ch-modal-body">
        <TargetPicker />
        {tab === 'paste' ? (
          <>
            <div className="ch-format-note">
              支持 <code>mcpServers</code>、<code>servers</code>、<code>mcp</code> / <code>mcp.servers</code>、
              Codex / Grok 的 <code>mcp_servers</code>（TOML），以及 <code>httpUrl</code>。凭据字段自动掩码。
            </div>
            <label className="ch-field">
              <span>粘贴 MCP 配置</span>
              <textarea
                className="ch-textarea"
                data-ch-autofocus
                value={text}
                placeholder={'{ "mcpServers": { "my-server": { "command": "npx", "args": ["-y", "pkg"] } } }'}
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)}
              />
            </label>
            <div className="ch-linkline">
              <button type="button" className="ch-textbtn" onClick={() => setText(sample)}>填入示例</button>
              <span>· 自动识别格式与多个服务器</span>
            </div>
            {parseError !== null ? (
              <div className="ch-errorbar"><Icon name="alert" />{parseError}</div>
            ) : null}
            <div className="ch-preview">
              <div className="ch-ph">
                <span>解析预览</span>
                <span>{parsing ? '解析中…' : `${preview?.items.length ?? 0} 项`}</span>
              </div>
              {preview === null ? (
                <div className="ch-pick ch-faint">粘贴配置后，这里会列出识别到的服务器。</div>
              ) : preview.items.length === 0 ? (
                <div className="ch-pick ch-faint">未识别到 MCP 配置。请检查格式后重新粘贴。</div>
              ) : preview.items.map((item, index) => (
                <label className="ch-pick" key={`${item.name}-${index}`}>
                  <input
                    type="checkbox"
                    checked={checked.has(index)}
                    onChange={(event) => {
                      setChecked((current) => {
                        const next = new Set(current)
                        if (event.target.checked) next.add(index)
                        else next.delete(index)
                        return next
                      })
                    }}
                  />
                  <span className="ch-pname">{item.name}</span>
                  {item.exists ? <span className="ch-badge ch-off">已存在</span> : null}
                  {item.needsCredential ? <span className="ch-badge ch-warn">需要凭据</span> : null}
                  <span className="ch-badge">{item.transport === 'stdio' ? 'stdio' : 'HTTP'}</span>
                  <span className="ch-pmeta ch-mono">{item.target}</span>
                </label>
              ))}
            </div>
            {preview !== null && preview.warnings.length > 0 ? (
              <div className="ch-format-note" style={{ marginTop: 10 }}>
                {preview.warnings.map(warning => <div key={warning}>{warning}</div>)}
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'discover' ? (
          <>
            <div className="ch-format-note">
              {only !== undefined
                ? '仅搬运所选能力。'
                : kind === 'mcp'
                  ? '扫描本机各 Agent 的 MCP 配置，列出 DSH 尚未安装的服务器。重复项已折叠。'
                  : '扫描本机各 Agent 的 Skill 目录，列出 DSH 尚未安装的技能。重复项已折叠。'}
              {kind === 'mcp' ? '凭据使用占位符，不复制明文。' : ''}
            </div>
            {discovered.items.length === 0 ? (
              <div className="ch-empty" style={{ padding: 30 }}>
                <div className="ch-em-ico"><Icon name="search" /></div>
                <h3>没有可引入的 {kindLabel}</h3>
                <p>其它 Agent 中的 {kindLabel} 都已经装到 DSH 了。</p>
              </div>
            ) : discovered.items.map((item) => {
              const agent = discovered.agents.get(item.owner)
              return (
                <div className="ch-cand" key={item.key}>
                  <i className="ch-dot" style={{ ['--ch-agent' as string]: agent?.color ?? colorFor(item.name) }} />
                  <div className="ch-grow">
                    <b>{item.name}</b>
                    <small>
                      {agent?.name ?? item.sourceLabel} ·
                      {' '}
                      {item.kind === 'mcp'
                        ? (item.transport === 'streamable-http' ? 'HTTP' : 'stdio')
                        : item.skill?.source ?? 'Skill'}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="ch-btn ch-sm"
                    disabled={state.pending.has(item.key)}
                    onClick={() => { void store.installKey(item.key) }}
                  >
                    引入
                  </button>
                </div>
              )
            })}
          </>
        ) : null}

        {tab === 'skill' ? (
          <>
            <div className="ch-format-note">
              Skill 是一个包含 <code>SKILL.md</code> 的目录、一个 <code>.md</code> 文件，或 zip / tar.gz / tgz / tar 压缩包。
              安装名取自 <code>SKILL.md</code> frontmatter 的 <code>name</code>；Git 地址只接受 <code>https://</code>、<code>ssh://</code> 与 <code>git@host:path</code>。
            </div>
            <div className="ch-seg" role="group" aria-label="Skill 来源" style={{ marginBottom: 14 }}>
              <button
                type="button"
                aria-pressed={skillMode === 'path'}
                className={skillMode === 'path' ? 'active' : ''}
                onClick={() => {
                  setSkillMode('path')
                  setSkillError(null)
                }}
              >
                <Icon name="folder" />
                目录 / Git
              </button>
              <button
                type="button"
                aria-pressed={skillMode === 'archive'}
                className={skillMode === 'archive' ? 'active' : ''}
                onClick={() => {
                  setSkillMode('archive')
                  setSkillError(null)
                }}
              >
                <Icon name="clip" />
                上传压缩包
              </button>
            </div>
            <label className="ch-field">
              <span>技能名称（可选，填写时需与 SKILL.md 中的 name 一致）</span>
              <input
                className="ch-input"
                data-ch-autofocus
                placeholder="留空则使用 SKILL.md 中的 name"
                value={skillName}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  setSkillName(event.target.value)
                  setSkillError(null)
                }}
              />
            </label>
            {skillMode === 'path' ? (
              <label className="ch-field">
                <span>本地目录 / Git 地址 / SKILL.md 路径</span>
                <input
                  className="ch-input"
                  placeholder="~/.claude/skills/pdf-reader"
                  value={skillPath}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setSkillPath(event.target.value)
                    setSkillError(null)
                  }}
                />
              </label>
            ) : (
              <div className="ch-field">
                <span>压缩包</span>
                <div
                  className={dragging ? 'ch-drop over' : 'ch-drop'}
                  role="button"
                  tabIndex={0}
                  aria-label="选择或拖入 Skill 压缩包"
                  onClick={() => archiveInput.current?.click()}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      archiveInput.current?.click()
                    }
                  }}
                  onDragOver={(event: DragEvent<HTMLDivElement>) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event: DragEvent<HTMLDivElement>) => {
                    event.preventDefault()
                    setDragging(false)
                    const file = event.dataTransfer.files[0]
                    if (file !== undefined) chooseArchive(file)
                  }}
                >
                  <Icon name={archive === null ? 'clip' : 'check'} size={19} />
                  <div className="ch-grow">
                    <b>{archive === null ? '点击选择或拖入压缩包' : archive.name}</b>
                    <small>
                      {archive === null
                        ? `支持 ${SKILL_ARCHIVE_EXTENSIONS.join(' / ')}，最大 ${formatBytes(MAX_SKILL_ARCHIVE_BYTES)}`
                        : `${formatBytes(archive.size)} · 解压后必须包含 SKILL.md，且只包含一个 Skill`}
                    </small>
                  </div>
                  {archive === null ? null : (
                    <button
                      type="button"
                      className="ch-textbtn"
                      onClick={(event) => {
                        event.stopPropagation()
                        setArchive(null)
                        setSkillError(null)
                      }}
                    >
                      移除
                    </button>
                  )}
                </div>
                <input
                  ref={archiveInput}
                  type="file"
                  accept={SKILL_ARCHIVE_EXTENSIONS.join(',')}
                  style={{ display: 'none' }}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    const file = event.target.files?.[0]
                    if (file !== undefined) chooseArchive(file)
                    event.target.value = ''
                  }}
                />
              </div>
            )}
            {skillError !== null ? (
              <div className="ch-errorbar" role="alert"><Icon name="alert" />安装失败：{skillError}</div>
            ) : null}
          </>
        ) : null}

        {tab === 'catalog' ? (
          <>
            <div className="ch-format-note">内置索引随包发布，安装走本机安装管线，不访问网络、不执行索引中的脚本。</div>
            {catalogError !== null ? <div className="ch-errorbar"><Icon name="alert" />{catalogError}</div> : null}
            {catalogItems === null ? (
              <div className="ch-loading" style={{ padding: '30px 0' }}>
                <div className="ch-spinner" />
                正在读取内置索引…
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="ch-empty" style={{ padding: 30 }}>
                <div className="ch-em-ico"><Icon name="folder" /></div>
                <h3>索引中没有 {kindLabel}</h3>
                <p>随包发布的 catalog.json 中没有 {kindLabel} 条目。</p>
              </div>
            ) : catalogItems.map(entry => (
              <div className="ch-cand" key={`${entry.kind}:${entry.name}`}>
                <div
                  className={entry.kind === 'skill' ? 'ch-avatar ch-skill' : 'ch-avatar'}
                  style={{
                    ['--ch-av' as string]: colorFor(entry.name),
                    width: 32,
                    height: 32,
                    fontSize: 13,
                    borderRadius: 8,
                  }}
                  aria-hidden="true"
                >
                  {initialOf(entry.name)}
                </div>
                <div className="ch-grow">
                  <b>{entry.name}</b>
                  <small>
                    {entry.description} · {entry.kind.toUpperCase()}
                    {entry.transport === undefined ? '' : ` · ${entry.transport === 'stdio' ? 'stdio' : 'HTTP'}`}
                    {entry.installs === undefined ? '' : ` · ${entry.installs} 次安装`}
                  </small>
                </div>
                <button
                  type="button"
                  className="ch-btn ch-sm"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true)
                    void store.installCatalog([entry.name]).finally(() => setBusy(false))
                  }}
                >
                  安装
                </button>
              </div>
            ))}
          </>
        ) : null}
      </div>
      <div className="ch-modal-foot">
        <span className="ch-hint">
          {tab === 'discover' && kind === 'skill'
            ? '复制到 $DSH_HOME/skills，不改动原目录'
            : tab === 'skill' && skillMode === 'archive'
              ? '压缩包在 Host 临时目录中解压，完成后自动清理'
              : HINTS[tab]}
        </span>
        <button type="button" className="ch-btn" onClick={() => store.closeModal()}>取消</button>
        <button
          type="button"
          className="ch-btn ch-primary"
          disabled={primaryDisabled}
          onClick={submit}
        >
          <Icon name="plus" />
          {tab === 'discover' ? '引入全部' : tab === 'skill' ? '安装' : tab === 'catalog' ? '完成' : '安装所选'}
        </button>
      </div>
    </>
  )
}

/** Join agent names the way a sentence would: A、B 和 C. */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} 和 ${names[1]}`
  return `${names.slice(0, -1).join('、')} 和 ${names[names.length - 1]}`
}

/**
 * Yellow impact note. Name the other copies that stay, and mention tools only
 * when this server actually exposes some in DeepSeek Harness.
 */
function uninstallImpact(item: CapabilityItem, agents: readonly AgentView[], external: boolean, agentName: string): string {
  if (item.kind === 'skill' && capabilityReach(item) === 'global') {
    const readers = item.installedScopes
      .filter(id => id !== 'dsh')
      .map(id => agents.find(agent => agent.id === id)?.name ?? id)
    const shared = readers.length === 0
      ? '还在读取这个目录的 Agent 也会一起失去它。'
      : `${joinNames(readers)} 读取的是同一份文件，卸载后也会一起消失。`
    return `不在 DeepSeek Harness 的技能目录中。文件在所有 Agent 共用的 ~/.agents/skills。${shared}`
  }
  if (external) {
    return `会从 ${agentName} 的 Skill 目录移入回收站。MCP 配置和其它 Agent 的同名 Skill 不会改动。`
  }
  const others = item.installedScopes
    .filter(id => id !== 'dsh')
    .map(id => agents.find(agent => agent.id === id)?.name ?? id)
  const noun = item.kind === 'skill' ? 'Skill' : '配置'
  const tools = item.kind === 'mcp' && item.toolCountKnown ? (item.toolCount ?? item.tools.length) : 0
  const toolNote = tools > 0 ? `它在 DeepSeek Harness 里提供的 ${tools} 个工具会一起消失。` : ''
  if (others.length === 0) {
    return `目前只安装在 DeepSeek Harness。这次只移除这一份${noun}。${toolNote}`
  }
  const kept = others.length === 1 ? `${others[0]} 的${noun}会保留` : `${joinNames(others)} 的${noun}都会保留`
  return `同时还安装在 ${joinNames(others)}。这次只移除 DeepSeek Harness 的${noun}，${kept}。${toolNote}`
}

/** Uninstall confirmation. */
function UninstallDialog({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const modal = state.modal
  const key = modal?.kind === 'uninstall' ? modal.key : ''
  const requested = modal?.kind === 'uninstall' ? modal.agent : undefined
  const item = state.snapshot?.items.find(candidate => candidate.key === key)
  const [busy, setBusy] = useState(false)
  const pending = item === undefined ? false : state.pending.has(item.key)
  const target = item === undefined ? 'dsh' : uninstallTarget(item, requested)
  const agentName = state.snapshot?.agents.find(agent => agent.id === target)?.name ?? target
  const externalSkill = item?.kind === 'skill' && target !== 'dsh'
  const globalSkill = item?.kind === 'skill' && capabilityReach(item) === 'global'

  return (
    <>
      <div className="ch-modal-head">
        <h2>卸载 {item?.name ?? '能力'}</h2>
        <p>
          {globalSkill
            ? '此操作移除所有 Agent 共用的这一份技能文件。'
            : externalSkill
              ? `此操作只移除 ${agentName} 中的这一份技能文件。`
              : item?.kind === 'skill'
                ? '此操作只移除 DeepSeek Harness 中的这一份技能文件。'
                : '此操作只移除 DeepSeek Harness 中的这一份配置。'}
        </p>
      </div>
      <div className="ch-modal-body">
        <div className="ch-impact">
          <Icon name="alert" />
          <div>
            {item === undefined
              ? '未找到这项能力，无法预览影响。'
              : uninstallImpact(item, state.snapshot?.agents ?? [], externalSkill, agentName)}
          </div>
        </div>
        <div className="ch-doc">
          <p>
            {item?.kind === 'skill'
              ? '文件会移入回收站。可在 5 秒内点提示条「撤销」，之后仍可从回收站恢复。'
              : '配置会记入回收站。可在 5 秒内点提示条「撤销」，之后仍可从回收站恢复。'}
          </p>
        </div>
      </div>
      <div className="ch-modal-foot">
        <span className="ch-hint">{globalSkill
          ? '移走的是共享目录里的文件，不是 DeepSeek Harness 的单独副本'
          : externalSkill ? '只移除这一份 Skill，不改 MCP 配置' : DSH_ONLY_HINT}</span>
        <button type="button" className="ch-btn" onClick={() => store.closeModal()}>取消</button>
        <button
          type="button"
          className="ch-btn ch-danger"
          disabled={busy || pending || item === undefined}
          onClick={() => {
            setBusy(true)
            void store.confirmRemove().finally(() => setBusy(false))
          }}
        >
          确认卸载
        </button>
      </div>
    </>
  )
}

/** Recycle bin: restore or permanently delete an uninstalled skill or MCP server. */
function TrashDialog({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const items = [...(state.snapshot?.trash ?? [])].sort((left, right) => right.removedAt - left.removedAt)
  return (
    <>
      <div className="ch-modal-head">
        <h2>回收站</h2>
        <p>卸载的 Skill 和 MCP 会留在这里，可以恢复到原来的位置。</p>
      </div>
      <div className="ch-modal-body">
        {items.length === 0 ? (
          <div className="ch-empty" style={{ padding: 30 }}>
            <div className="ch-em-ico"><Icon name="trash" /></div>
            <h3>回收站是空的</h3>
            <p>卸载 Skill 或 MCP 之后，可以从这里找回。</p>
          </div>
        ) : items.map(item => {
          const pending = state.pending.has(`trash:${item.id}`)
          const when = new Date(item.removedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          return (
            <div className="ch-tool-row" key={item.id}>
              <code>{item.kind === 'skill' ? 'Skill' : 'MCP'}</code>
              <span style={{ flex: 1 }}>
                <b style={{ color: 'var(--ch-ink)', fontWeight: 600 }}>{item.name}</b>
                <br />
                {item.origin} · {when}
              </span>
              <div className="ch-trash-actions">
                <button
                  type="button"
                  className="ch-btn ch-sm"
                  disabled={pending}
                  onClick={() => { void store.restoreTrash(item.id) }}
                >
                  恢复
                </button>
                <button
                  type="button"
                  className="ch-btn ch-sm ch-danger"
                  disabled={pending}
                  onClick={() => { void store.discardTrash(item.id) }}
                >
                  删除
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <div className="ch-modal-foot">
        <span className="ch-hint">恢复到卸载前的位置；原位置已有同名文件时会拒绝恢复</span>
        <button type="button" className="ch-btn ch-primary" onClick={() => store.closeModal()}>关闭</button>
      </div>
    </>
  )
}

/** Activity log. */
function ActivityDialog({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const entries = [...(state.snapshot?.activity ?? [])].reverse()
  return (
    <>
      <div className="ch-modal-head">
        <h2>操作记录</h2>
        <p>本会话内的变更，可用于回溯与快速撤销。</p>
      </div>
      <div className="ch-modal-body">
        {entries.length === 0 ? (
          <div className="ch-empty" style={{ padding: 30 }}>
            <div className="ch-em-ico"><Icon name="clock" /></div>
            <h3>还没有操作</h3>
            <p>安装、启停、卸载都会记录在这里。</p>
          </div>
        ) : entries.map(entry => (
          <div className="ch-tool-row" key={entry.id}>
            <code>{new Date(entry.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</code>
            <span>{entry.text}</span>
            {entry.undoable ? <span className="ch-badge ch-info">可撤销</span> : null}
          </div>
        ))}
      </div>
      <div className="ch-modal-foot">
        <span className="ch-hint" />
        <button type="button" className="ch-btn ch-primary" onClick={() => store.closeModal()}>关闭</button>
      </div>
    </>
  )
}

/** Integration notes for the real bundle mount. */
function IntegrationDialog({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  return (
    <>
      <div className="ch-modal-head">
        <h2>集成说明</h2>
        <p>这是 dsh-skill-mcp-hub bundle 的整页面板，配置读写由 Host 端完成。</p>
      </div>
      <div className="ch-modal-body">
        <div className="ch-doc">
          <h3>挂载点</h3>
          <p>
            作为 bundle 插入当前 profile，在左侧栏注册图标，并在 <code>main</code> 的
            {' '}<code>dsh-skill-mcp-hub</code> key 下渲染整页；不依赖当前会话。
          </p>
          <pre className="ch-code">{`- insert:
    - id: dsh-skill-mcp-hub
      name: dsh-skill-mcp-hub`}</pre>
          <h3>数据流</h3>
          <ul>
            <li>
              MCP：读写 {state.snapshot?.profilePatchPath ?? 'cordis.patch.yml'} 的补丁层，通过
              {' '}<code>ctx.mcpManager.watch()</code> 获取连接状态与工具数。
            </li>
            <li>
              Skill：从用户目录、项目目录与随包目录分层发现；停用状态记录在
              {' '}<code>$DSH_HOME/capability-hub/disabled.json</code>，不删除文件。
            </li>
            <li>其它 Agent：MCP 配置只读解析，不启动进程、不写回。Skill 可以卸载到回收站，DSH Bundled 除外。</li>
          </ul>
          <h3>dsh-only 边界</h3>
          <ul>
            <li>安装只写入 DeepSeek Harness。「安装到其它 Agent」仍然禁用。Skill 可以从已安装的 Agent 卸载，DSH Bundled 不能卸载。</li>
            <li>把第三方能力引入 DSH 只复制配置结构，凭据改为 <code>{'${credential:REF}'}</code> 占位符。</li>
            <li>敏感字段读取时掩码，导出与 Remote 快照不包含明文。</li>
          </ul>
          <h3>快捷键</h3>
          <p><code>⌘/Ctrl + K</code> 聚焦搜索 · <code>Esc</code> 关闭弹窗或抽屉 · 卡片 <code>Enter</code> 打开详情。</p>
        </div>
      </div>
      <div className="ch-modal-foot">
        <span className="ch-hint">capability-hub v0.1.0</span>
        <button type="button" className="ch-btn ch-primary" onClick={() => store.closeModal()}>知道了</button>
      </div>
    </>
  )
}

/** Which body one modal renders. */
function ModalBody({ modal, state, store }: {
  modal: Exclude<ModalState, null>
  state: HubState
  store: HubStore
}): ReactNode {
  if (modal.kind === 'install') return <InstallDialog state={state} store={store} />
  if (modal.kind === 'uninstall') return <UninstallDialog state={state} store={store} />
  if (modal.kind === 'activity') return <ActivityDialog state={state} store={store} />
  if (modal.kind === 'trash') return <TrashDialog state={state} store={store} />
  return <IntegrationDialog state={state} store={store} />
}

/**
 * Portal host for the dialogs. The last closed modal stays for its exit
 * transition.
 * @param props - live state and actions.
 * @returns the overlay DOM.
 */
export function DialogHost({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const modal = state.modal
  const mounted = usePresence(modal !== null, 190)
  const last = useRef<Exclude<ModalState, null> | null>(null)
  if (modal !== null) last.current = modal
  const shown = modal ?? last.current
  const ref = useRef<HTMLDivElement | null>(null)
  useFocusTrap(modal !== null, ref)

  if (!mounted || shown === null) return null
  const label = shown.kind === 'install'
    ? '安装能力'
    : shown.kind === 'uninstall' ? '卸载能力'
      : shown.kind === 'activity' ? '操作记录'
        : shown.kind === 'trash' ? '回收站' : '集成说明'

  return (
    <div className={modal !== null ? 'ch-modal-wrap show' : 'ch-modal-wrap'} aria-hidden={modal === null}>
      <div
        ref={ref}
        className={shown.kind === 'uninstall' ? 'ch-modal ch-small' : 'ch-modal'}
        role="dialog"
        aria-modal={modal !== null}
        aria-label={label}
      >
        <ModalBody modal={shown} state={state} store={store} />
      </div>
    </div>
  )
}

/** Shared overlay scrim. */
export function Scrim({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  const active = state.drawerOpen || state.modal !== null
  const mounted = usePresence(active, 200)
  if (!mounted) return null
  return (
    <div
      className={active ? 'ch-scrim show' : 'ch-scrim'}
      onClick={() => store.escape()}
      aria-hidden="true"
    />
  )
}

/** Toast stack, including the 5-second undo action. */
export function Toasts({ state, store }: { state: HubState; store: HubStore }): ReactNode {
  return (
    <div className="ch-toasts" aria-live="polite">
      {state.toasts.map(toast => (
        <div className={toast.tone === 'error' ? 'ch-toast ch-error' : 'ch-toast'} key={toast.id}>
          <Icon name={toast.tone === 'error' ? 'alert' : 'check'} />
          <span>{toast.text}</span>
          {toast.undoToken !== undefined ? (
            <button type="button" onClick={() => { void store.undo(toast.id) }}>撤销</button>
          ) : null}
        </div>
      ))}
    </div>
  )
}
