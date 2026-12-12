/**
 * DSH Skill adapter. Discovery and installation read the same filesystem the
 * skill registry reads; disabling is non-destructive and lives in this plugin's
 * own manifest, so removing the plugin restores every skill.
 */
import { spawn } from 'node:child_process'
import {
  copyFile, cp, lstat, mkdir, readFile, readdir, realpath, rm, stat,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-skill'
import type { SkillSummary } from '@deepseek-ai/dsh-skill'
import type {
  CapabilityItem, InstallResult, MutationResult, SkillContentView, SkillInstallInput, SkillSourceInput, SkillView,
} from '../shared/types.js'
import { capabilityKey, isSkillName, normalizeSkillKey } from '../shared/keys.js'
import { hubError, errorText } from '../shared/errors.js'
import { InputError, parseSkillArchiveInput, parseSkillInstallInput } from '../shared/parse.js'
import {
  assertInside, exists, expandHome, isDirectChild, MAX_SKILL_FILES, MAX_SKILL_TOTAL_BYTES,
  moveIntoTrash, movePath, writeFileAtomic,
} from './util.js'
import { MAX_SKILL_ARCHIVE_BYTES } from '../shared/limits.js'
import { extractSkillArchive } from './skill-archive.js'
import { formatSkillContent, isDirectory, parseSkillDocument } from './interop/skills.js'
import { MASK_PROVIDER, type DisabledEntry, type DisabledManifest } from './skills-state.js'
import type { ActivityLog } from './activity.js'
import type { SerialQueue } from './util.js'
import type { UndoRegistry } from './undo.js'
import { assertTrashEntry, type TrashCatalog, type TrashSkillRecord } from './trash.js'

/** Name of the directory under `$DSH_HOME`. */
export const SKILLS_DIR = 'skills'

/** One banner sentence for every skill that shares the same reason. */
function warnOnce(warnings: string[], names: readonly string[], detail: string): void {
  if (names.length === 0) return
  const quoted = names.map(name => `「${name}」`).join('、')
  warnings.push(`Skill${quoted}${detail}`)
}

/** A skill copied into the user skills root under its frontmatter name. */
interface InstalledSkill {
  name: string
  target: string
}

/** The opaque identity an agent-preset scope is keyed by (`dsh-scope`'s `ScopeKey`). */
type ScopeKey = object

/** One retained agent-preset revision read through a lease, which releases its reference. */
interface PresetScopeLease {
  readonly key: ScopeKey
}

/** One row of the Host's agent-preset roster. */
interface PresetRow {
  readonly id: string
  readonly broken?: string | undefined
}

/**
 * The subset of `ctx.agentPresets` this adapter reads. Kept structural so the
 * adapter still runs on deployments that mount no preset registry.
 */
interface PresetRoster {
  list(): Promise<readonly PresetRow[]>
  acquireScope(id?: string): Promise<PresetScopeLease>
}

/** `Symbol.asyncDispose`, read structurally because the pinned TS lib may predate it. */
const ASYNC_DISPOSE: symbol | undefined = (Symbol as unknown as { asyncDispose?: symbol }).asyncDispose

/** Release one preset lease; an absent or failing disposer leaves the revision retained for agents. */
async function releaseLease(lease: PresetScopeLease): Promise<void> {
  if (ASYNC_DISPOSE === undefined) return
  const dispose = (lease as unknown as Record<symbol, unknown>)[ASYNC_DISPOSE]
  if (typeof dispose !== 'function') return
  await (dispose as () => Promise<void>).call(lease).catch(() => {})
}

interface AdapterDeps {
  ctx: Context
  dshHome: string
  workspaceRoot: string
  /** Shared agents library, usually `~/.agents`. */
  agentsHome: string
  queue: SerialQueue
  undo: UndoRegistry
  activity: ActivityLog
  manifest: DisabledManifest
  /** Recycle bin. Absent in tests that only exercise the 5-second undo. */
  trash?: TrashCatalog
  /** Invalidate the mask provider's catalog cache after a manifest change. */
  invalidate: () => void
}

/** Map a registry source to the label the page shows. */
export function skillSourceLabel(source: string): string {
  switch (source) {
    case 'project-dsh': return 'DSH · Project'
    case 'user-dsh': return 'DSH · User'
    case 'bundled': return 'DSH · Bundled'
    case 'project-agents': return 'AGENTS · Project'
    case 'user-agents': return 'AGENTS · User'
    case 'runtime': return 'Runtime'
    case 'custom': return 'Custom Provider'
    default: return source
  }
}

/** DSH Bundled skills ship with the product and are never uninstalled. */
function bundledSource(source: string): boolean {
  return source === 'bundled'
}

/** Project skills live in the workspace and stay with the repository. */
function projectSource(source: string): boolean {
  return source === 'project-dsh' || source === 'project-agents'
}

/** The instruction file or flat file path that belongs to a managed skill. */
function skillPathOf(path: string): string {
  return basename(path) === 'SKILL.md' ? dirname(path) : path
}

/** Recursively measure a skill directory, refusing oversized inputs. */
async function measure(directory: string, state: { bytes: number; files: number }, depth = 0): Promise<void> {
  if (depth > 16) throw new Error('skill directory is nested too deeply')
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const full = join(directory, entry.name)
    const info = await lstat(full)
    if (info.isSymbolicLink()) continue
    if (info.isDirectory()) {
      await measure(full, state, depth + 1)
      continue
    }
    state.files += 1
    state.bytes += info.size
    if (state.files > MAX_SKILL_FILES) throw new Error(`skill has more than ${MAX_SKILL_FILES} files`)
    if (state.bytes > MAX_SKILL_TOTAL_BYTES) throw new Error(`skill is larger than ${MAX_SKILL_TOTAL_BYTES} bytes`)
  }
}

/** Reject symlinks that resolve outside the copied skill directory. */
async function assertLinksInside(root: string, directory = root, depth = 0): Promise<void> {
  if (depth > 16) return
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name)
    if (entry.isSymbolicLink()) {
      const target = await realpath(full).catch(() => undefined)
      if (target === undefined) throw new Error(`skill symlink ${full} is broken`)
      assertInside(root, target)
      continue
    }
    if (entry.isDirectory()) await assertLinksInside(root, full, depth + 1)
  }
}

/** Run `git clone --depth 1` with a 60-second budget. */
async function gitClone(url: string, destination: string): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn('git', ['clone', '--depth', '1', '--', url, destination], {
      stdio: ['ignore', 'ignore', 'pipe'],
      // No terminal is attached; a credential prompt would otherwise stall until the timeout.
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('git clone timed out after 60s'))
    }, 60_000)
    timer.unref?.()
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString('utf8')}`.slice(-4000)
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolvePromise()
      else reject(new Error(stderr.trim().length > 0 ? stderr.trim() : `git exited with ${String(code)}`))
    })
  })
}

/** Validate a git URL against the accepted protocols. */
function parseGitSource(value: string): string {
  const url = value.trim()
  if (/^https:\/\//i.test(url) || /^ssh:\/\//i.test(url) || /^git@[^:]+:/.test(url)) return url
  if (/^(file|ftp|git):\/\//i.test(url) || url.startsWith('/') || url.startsWith('.') || url.startsWith('~')) {
    throw new InputError('本地路径请使用“本地目录”来源，Git 只接受 https/ssh/git@ 地址')
  }
  throw new InputError('Git 地址必须使用 https://、ssh:// 或 git@host:path 形式')
}

/** DSH Skill adapter. */
export class DshSkillsAdapter {
  private readonly ctx: Context
  private readonly dshHome: string
  private readonly workspaceRoot: string
  private readonly agentsHome: string
  private readonly queue: SerialQueue
  private readonly undo: UndoRegistry
  private readonly activity: ActivityLog
  private readonly manifest: DisabledManifest
  private readonly trash: TrashCatalog | undefined
  private readonly invalidate: () => void

  constructor(deps: AdapterDeps) {
    this.ctx = deps.ctx
    this.dshHome = deps.dshHome
    this.workspaceRoot = deps.workspaceRoot
    this.agentsHome = deps.agentsHome
    this.queue = deps.queue
    this.undo = deps.undo
    this.activity = deps.activity
    this.manifest = deps.manifest
    this.trash = deps.trash
    this.invalidate = deps.invalidate
  }

  private get root(): string {
    return join(this.dshHome, SKILLS_DIR)
  }

  private get trashRoot(): string {
    return join(this.dshHome, 'capability-hub', 'trash')
  }

  /** Directories that hold the shared `user-agents` library. */
  private agentsSkillRoots(): string[] {
    return [join(this.agentsHome, 'skills'), join(this.agentsHome, 'skill')]
  }

  /**
   * Whether `target` sits inside `root` without being the root itself.
   * `direct` additionally requires a single path segment, so a skill removal
   * cannot take a parent that holds other skills.
   */
  private contained(root: string, target: string, direct: boolean): boolean {
    try {
      const resolved = assertInside(root, target)
      if (resolved === resolve(root)) return false
      return direct ? isDirectChild(root, target) : true
    } catch {
      return false
    }
  }

  /**
   * Whether a discovered skill can be removed. Bundled skills and anything in
   * the workspace stay. A skill is removable only from the user skills root
   * or the global agents library.
   */
  private canRemovePath(path: string | undefined, source: string): boolean {
    if (path === undefined || bundledSource(source) || projectSource(source)) return false
    const target = skillPathOf(path)
    if (source === 'user-dsh') return this.contained(this.root, target, true)
    if (source === 'user-agents') return this.agentsSkillRoots().some(root => this.contained(root, target, true))
    return this.contained(this.root, target, true)
      || this.agentsSkillRoots().some(root => this.contained(root, target, true))
  }

  /** The Host's agent-preset roster, when this deployment mounts one. */
  private presetRoster(): PresetRoster | undefined {
    const lookup = (this.ctx as { get?: (name: string) => unknown }).get
    if (lookup === undefined) return undefined
    const roster = lookup.call(this.ctx, 'agentPresets') as Partial<PresetRoster> | undefined
    return typeof roster?.list === 'function' && typeof roster.acquireScope === 'function'
      ? roster as PresetRoster
      : undefined
  }

  /**
   * Read the registry across the layers an Agent actually sees: the global
   * layer, then every agent preset's standing scope.
   *
   * Web and desktop profiles disable the Host `skill-filesystem` row and mount
   * local discovery inside each preset, so a global-only read publishes just the
   * deployment-registered skills and hides everything under `~/.dsh/skills`, the
   * project roots and the `AGENTS` roots. Each preset is read through a scope
   * lease and merged by normalized name with the nearest view winning, except
   * that a disabled mask keeps the card's disabled state.
   * @returns the merged summaries plus the names a preset still publishes while
   * a global mask hides them.
   */
  private async observe(): Promise<{ skills: SkillSummary[], unenforced: Set<string> }> {
    const merged = new Map<string, SkillSummary>()
    const unenforced = new Set<string>()
    const view = await this.ctx.skills.snapshot({ cwd: this.workspaceRoot })
    for (const skill of view.skills) merged.set(normalizeSkillKey(skill.name), skill)
    const presets = this.presetRoster()
    if (presets !== undefined) {
      let roster: readonly PresetRow[] = []
      try {
        roster = await presets.list()
      } catch {
        roster = []
      }
      for (const preset of roster) {
        if (preset.broken !== undefined) continue
        let lease: PresetScopeLease
        try {
          lease = await presets.acquireScope(preset.id)
        } catch {
          continue
        }
        try {
          const view = await this.ctx.skills.snapshot({ cwd: this.workspaceRoot, scope: lease.key })
          for (const skill of view.skills) {
            const key = normalizeSkillKey(skill.name)
            if (merged.get(key)?.provider === MASK_PROVIDER) {
              unenforced.add(key)
              continue
            }
            merged.set(key, skill)
          }
        } catch {
          // A preset whose scope publishes no skill registry contributes nothing.
        } finally {
          await releaseLease(lease)
        }
      }
    }
    return { skills: [...merged.values()], unenforced }
  }

  /** Snapshot the registry for the page's working directory; a broken registry reads as empty. */
  private async snapshot(): Promise<SkillSummary[]> {
    try {
      return (await this.observe()).skills
    } catch {
      return []
    }
  }

  /** Build one card item for a skill summary or a stale manifest entry. */
  private itemFor(
    name: string,
    description: string,
    path: string | undefined,
    source: string,
    options: {
      disabled: boolean
      stale?: boolean
      /** A nearer preset still publishes this skill, so the model catalog keeps it. */
      unenforced?: boolean
      modelInvocable: boolean
      userInvocable: boolean
    },
  ): CapabilityItem {
    const key = capabilityKey('skill', name)
    // Decide removability from the *displayed* source/path. A disabled skill is
    // reported by the mask provider as `custom`, but the manifest kept its real
    // source, so folding it here is what keeps uninstall available.
    const removable = this.canRemovePath(path, source)
    const skill: SkillView = {
      ...(path === undefined ? {} : { path }),
      modelInvocable: options.modelInvocable,
      userInvocable: options.userInvocable,
      source,
      ...(options.unenforced === true ? { unenforced: true } : {}),
    }
    return {
      key,
      kind: 'skill',
      name,
      description: description.length > 0 ? description : '未提供描述',
      status: options.disabled ? 'disabled' : 'enabled',
      ...(options.stale === true ? { statusDetail: '停用记录已失效，可重新启用清理' } : {}),
      source,
      sourceLabel: skillSourceLabel(source),
      owner: 'dsh',
      target: path ?? skillSourceLabel(source),
      tools: [],
      toolCountKnown: false,
      redactedFields: [],
      needsCredential: false,
      installedScopes: ['dsh'],
      removableScopes: removable ? ['dsh'] : [],
      skill,
      managed: {
        canEdit: false,
        canToggle: path !== undefined,
        canRestart: path !== undefined,
        canRemove: removable,
      },
    }
  }

  /**
   * List DSH skills, folding the disabled manifest into the registry view.
   * @returns items plus stale-manifest warnings.
   */
  async list(): Promise<{ items: CapabilityItem[]; warnings: string[] }> {
    const warnings: string[] = []
    const loaded = await this.manifest.load()
    warnings.push(...loaded.warnings)
    const disabled = new Map(loaded.entries.map(entry => [normalizeSkillKey(entry.name), entry]))
    let observed: { skills: SkillSummary[], unenforced: Set<string> }
    try {
      observed = await this.observe()
    } catch (error) {
      warnings.push(`Skill 目录不可用：${errorText(error)}`)
      return { items: [], warnings }
    }
    const items: CapabilityItem[] = []
    const seen = new Set<string>()
    const ineffective: string[] = []
    for (const summary of observed.skills) {
      const key = normalizeSkillKey(summary.name)
      seen.add(key)
      const entry = disabled.get(key)
      const masked = summary.provider === MASK_PROVIDER
      if (entry !== undefined && !masked) ineffective.push(summary.name)
      const path = masked ? entry?.path ?? summary.path : summary.path
      const source = masked ? entry?.source ?? summary.source : summary.source
      items.push(this.itemFor(summary.name, masked ? entry?.description ?? summary.description : summary.description, path, source, {
        disabled: masked,
        ...(entry !== undefined && !masked ? { stale: true } : {}),
        unenforced: masked && observed.unenforced.has(key),
        modelInvocable: summary.invocation.modelInvocable,
        userInvocable: summary.invocation.userInvocable,
      }))
    }
    const missingSource: string[] = []
    for (const entry of disabled.values()) {
      if (seen.has(normalizeSkillKey(entry.name))) continue
      items.push(this.itemFor(entry.name, entry.description, entry.path, entry.source, {
        disabled: true,
        stale: true,
        modelInvocable: false,
        userInvocable: false,
      }))
      missingSource.push(entry.name)
    }
    warnOnce(warnings, ineffective, '的停用记录没有生效，可重新启用清理。')
    warnOnce(warnings, missingSource, '的停用记录指向不存在的来源。')
    return { items, warnings }
  }

  /**
   * Switch one skill off by masking it, or on by removing the mask.
   * @param name - skill name.
   * @param enabled - desired enablement.
   * @returns the mutation result with an undo token.
   */
  async setEnabled(name: string, enabled: boolean): Promise<MutationResult> {
    if (!isSkillName(name)) {
      throw hubError('capability-hub/invalid-input', 'Skill 名必须是 kebab-case', { field: 'name' })
    }
    return this.queue.run(async () => {
      await this.manifest.load()
      if (enabled) {
        const removed = await this.manifest.remove(name)
        this.invalidate()
        const undoToken = removed === undefined
          ? undefined
          : this.undo.register(async () => {
            await this.manifest.restore(removed)
            this.invalidate()
          })
        this.activity.append('toggle', `启用 Skill「${name}」`, removed !== undefined)
        return { ok: true, message: `已启用「${name}」`, ...(undoToken === undefined ? {} : { undoToken }) }
      }
      const summaries = await this.snapshot()
      const summary = summaries.find(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
      const existing = this.manifest.find(name)
      if (summary === undefined && existing === undefined) {
        throw hubError('capability-hub/not-found', `未找到 Skill「${name}」`, { key: capabilityKey('skill', name) })
      }
      const path = summary?.path ?? existing?.path
      if (path === undefined) {
        throw hubError('capability-hub/read-only', `Skill「${name}」没有可停用的指令文件`, {
          key: capabilityKey('skill', name),
          reason: 'runtime-skill',
        })
      }
      if (existing !== undefined) {
        return { ok: true, message: `「${name}」已经停用` }
      }
      const entry: DisabledEntry = {
        name,
        path,
        source: summary?.source ?? 'custom',
        description: summary?.description ?? '',
        disabledAt: Date.now(),
      }
      await this.manifest.add(entry)
      this.invalidate()
      const undoToken = this.undo.register(async () => {
        await this.manifest.remove(name)
        this.invalidate()
      })
      this.activity.append('toggle', `停用 Skill「${name}」`, true)
      return { ok: true, message: `已停用「${name}」`, undoToken }
    })
  }

  /**
   * Validate the frontmatter of one source document and settle the install
   * name: the frontmatter `name` wins, and a requested name must agree with it.
   */
  private validateDocument(text: string, requested: string | undefined, stage: string): string {
    const document = parseSkillDocument(text)
    const declared = document.name?.trim()
    if (declared === undefined || declared.length === 0) {
      throw hubError('capability-hub/install-failed', 'SKILL.md 的 frontmatter 缺少 name', {
        stage,
        message: 'frontmatter name missing',
      })
    }
    if (!isSkillName(declared)) {
      throw hubError('capability-hub/install-failed', `SKILL.md 的 frontmatter name「${declared}」必须是 kebab-case`, {
        stage,
        message: 'invalid skill name',
      })
    }
    if (requested !== undefined && requested !== declared) {
      throw hubError(
        'capability-hub/install-failed',
        `技能名称「${requested}」与 SKILL.md 中的 name「${declared}」不一致；清空技能名称即可按「${declared}」安装`,
        { stage, message: 'frontmatter name mismatch' },
      )
    }
    if ((document.description ?? '').trim().length === 0) {
      throw hubError('capability-hub/install-failed', 'frontmatter 必须包含 description', {
        stage,
        message: 'frontmatter description missing',
      })
    }
    return declared
  }

  /**
   * Refuse a name that already exists as `<name>/` or `<name>.md`, or that any
   * registry source (project, bundled, agents, a disabled mask) already publishes.
   */
  private async assertNameFree(name: string): Promise<void> {
    const key = capabilityKey('skill', name)
    if (await exists(join(this.root, name)) || await exists(join(this.root, `${name}.md`))) {
      throw hubError('capability-hub/conflict', `Skill「${name}」已存在，不会覆盖`, { key })
    }
    const existing = (await this.snapshot()).find(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
    if (existing !== undefined) {
      await this.manifest.load()
      const source = existing.provider === MASK_PROVIDER
        ? this.manifest.find(name)?.source ?? existing.source
        : existing.source
      throw hubError('capability-hub/conflict', `Skill「${name}」已存在于「${skillSourceLabel(source)}」，不会重复安装`, { key })
    }
  }

  /** Resolve a user-typed local path, expanding `~`. */
  private localPath(source: string): string {
    return resolve(expandHome(source.trim(), homedir()))
  }

  /** Copy one directory source into the user skills root. */
  private async installDirectory(source: string, requested: string | undefined): Promise<InstalledSkill> {
    const directory = this.localPath(source)
    if (!(await isDirectory(directory))) {
      throw hubError('capability-hub/install-failed', `目录不存在：${directory}`, { stage: 'read-source', message: 'directory missing' })
    }
    const documentPath = join(directory, 'SKILL.md')
    if (!(await exists(documentPath))) {
      throw hubError('capability-hub/install-failed', `目录中没有 SKILL.md：${directory}`, { stage: 'validate', message: 'SKILL.md missing' })
    }
    const body = await readFile(documentPath, 'utf8')
    const name = this.validateDocument(body, requested, 'validate')
    const state = { bytes: 0, files: 0 }
    await measure(directory, state)
    await this.assertNameFree(name)
    const target = join(this.root, name)
    await mkdir(this.root, { recursive: true })
    try {
      await cp(directory, target, {
        recursive: true,
        dereference: false,
        filter: (sourcePath) => {
          const relativePath = relative(directory, sourcePath)
          return !relativePath.split(sep).some(segment => segment === '.git' || segment === 'node_modules')
        },
      })
      await assertLinksInside(target)
    } catch (error) {
      await rm(target, { recursive: true, force: true }).catch(() => {})
      throw error
    }
    return { name, target }
  }

  /** Copy one flat `.md` source into the user skills root; a `SKILL.md` path installs its directory. */
  private async installFile(source: string, requested: string | undefined): Promise<InstalledSkill> {
    const file = this.localPath(source)
    if (basename(file) === 'SKILL.md') return this.installDirectory(dirname(file), requested)
    if (!file.endsWith('.md')) {
      throw hubError('capability-hub/install-failed', '单文件来源必须是 .md 文件', { stage: 'validate', message: 'not markdown' })
    }
    const info = await stat(file).catch(() => undefined)
    if (info === undefined || !info.isFile()) {
      throw hubError('capability-hub/install-failed', `文件不存在：${file}`, { stage: 'read-source', message: 'file missing' })
    }
    if (info.size > MAX_SKILL_TOTAL_BYTES) {
      throw hubError('capability-hub/install-failed', `Skill 文件超过 ${MAX_SKILL_TOTAL_BYTES / (1024 * 1024)}MB`, { stage: 'validate', message: 'too large' })
    }
    const text = await readFile(file, 'utf8')
    const name = this.validateDocument(text, requested, 'validate')
    await this.assertNameFree(name)
    const target = join(this.root, `${name}.md`)
    await mkdir(this.root, { recursive: true })
    await copyFile(file, target)
    return { name, target }
  }

  /** Clone a git source into a temporary directory and install it as a directory. */
  private async installGit(url: string, name: string | undefined): Promise<InstalledSkill> {
    const parsed = parseGitSource(url)
    const temporary = join(this.dshHome, 'capability-hub', 'tmp', `clone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)
    await mkdir(dirname(temporary), { recursive: true })
    try {
      await gitClone(parsed, temporary)
      return await this.installDirectory(temporary, name)
    } finally {
      await rm(temporary, { recursive: true, force: true }).catch(() => {})
    }
  }

  /** Move one path into the trash and return its new location. */
  private async moveToTrash(name: string, target: string): Promise<string> {
    return moveIntoTrash(this.trashRoot, name, target)
  }

  /** Wait for the filesystem watcher to publish a new skill, bounded. */
  private async waitForSkill(name: string): Promise<boolean> {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 300))
    for (let attempt = 0; attempt < 6; attempt++) {
      const found = (await this.snapshot()).some(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
      if (found) return true
      await new Promise(resolvePromise => setTimeout(resolvePromise, 200))
    }
    return false
  }

  /**
   * Finish an install that already produced `target`: clear any disabled record,
   * wait for the registry, then hand back a single undo token.
   */
  private async finishInstall({ name, target }: InstalledSkill): Promise<InstallResult> {
    await this.manifest.remove(name)
    this.invalidate()
    const pendingRefresh = !(await this.waitForSkill(name))
    const undoToken = this.undo.register(async () => {
      await rm(target, { recursive: true, force: true })
      await this.manifest.remove(name)
      this.invalidate()
    })
    this.activity.append('install', `安装 Skill「${name}」`, true)
    return {
      items: [{ key: capabilityKey('skill', name), name, ok: true }],
      undoToken,
      ...(pendingRefresh ? { pendingRefresh } : {}),
    }
  }

  /**
   * Install one skill from a directory, a flat markdown file or a Git URL.
   * @param value - install request from the Client.
   * @returns the per-item result and refresh hint.
   */
  async install(value: unknown): Promise<InstallResult> {
    const input: SkillInstallInput = parseSkillInstallInput(value)
    return this.queue.run(async () => {
      const source: SkillSourceInput = input.source
      const installed = source.kind === 'directory'
        ? await this.installDirectory(source.value, input.name)
        : source.kind === 'file'
          ? await this.installFile(source.value, input.name)
          : await this.installGit(source.value, input.name)
      return this.finishInstall(installed)
    })
  }

  /**
   * Install one skill from an uploaded zip / tar / tar.gz archive.
   * @param value - `{ name, fileName, data }` with base64 `data`.
   * @returns the per-item result and refresh hint.
   */
  async installArchive(value: unknown): Promise<InstallResult> {
    const input = parseSkillArchiveInput(value)
    return this.queue.run(async () => {
      const bytes = Buffer.from(input.data, 'base64')
      if (bytes.byteLength === 0) {
        throw hubError('capability-hub/invalid-input', '压缩包为空', { field: 'data' })
      }
      if (bytes.byteLength > MAX_SKILL_ARCHIVE_BYTES) {
        throw hubError('capability-hub/invalid-input', `压缩包超过 ${MAX_SKILL_ARCHIVE_BYTES / (1024 * 1024)}MB`, { field: 'data' })
      }
      const temporary = join(
        this.dshHome,
        'capability-hub',
        'tmp',
        `archive-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      )
      await mkdir(temporary, { recursive: true })
      try {
        let directory: string
        try {
          directory = (await extractSkillArchive({
            data: bytes,
            fileName: input.fileName,
            destination: temporary,
          })).directory
        } catch (error) {
          throw hubError('capability-hub/install-failed', `压缩包解压失败：${errorText(error)}`, {
            stage: 'extract',
            message: errorText(error),
          })
        }
        return await this.finishInstall(await this.installDirectory(directory, input.name))
      } finally {
        await rm(temporary, { recursive: true, force: true }).catch(() => {})
      }
    })
  }

  /**
   * Remove one user-installed skill by moving its files into the trash.
   * @param name - skill name.
   * @returns the mutation result with an undo token.
   */
  async remove(name: string): Promise<MutationResult> {
    if (!isSkillName(name)) {
      throw hubError('capability-hub/invalid-input', 'Skill 名必须是 kebab-case', { field: 'name' })
    }
    return this.queue.run(async () => {
      await this.manifest.load()
      const summary = (await this.snapshot()).find(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
      const manifestEntry = this.manifest.find(name)
      const masked = summary?.provider === MASK_PROVIDER
      const path = summary?.path ?? manifestEntry?.path
      const source = masked
        ? manifestEntry?.source ?? summary.source
        : summary?.source ?? manifestEntry?.source
      if (path === undefined) {
        throw hubError('capability-hub/not-found', `未找到 Skill「${name}」`, { key: capabilityKey('skill', name) })
      }
      if (!this.canRemovePath(path, source ?? 'custom')) {
        throw hubError(
          'capability-hub/read-only',
          bundledSource(source ?? '')
            ? `Skill「${name}」来自 DSH Bundled，不能卸载`
            : projectSource(source ?? '')
              ? `Skill「${name}」在项目目录中，不能卸载`
              : `Skill「${name}」不在可写目录内，只能停用`,
          {
            key: capabilityKey('skill', name),
            reason: source ?? 'external',
          },
        )
      }
      const target = skillPathOf(path)
      const destination = await this.moveToTrash(name, target)
      await this.manifest.remove(name)
      this.invalidate()
      const record = this.trash === undefined ? undefined : await this.trash.add({
        kind: 'skill',
        name,
        origin: skillSourceLabel(source ?? 'custom'),
        agent: 'dsh',
        source: source ?? 'custom',
        trashPath: destination,
        originalPath: target,
        ...(manifestEntry === undefined ? {} : { disabled: manifestEntry }),
      })
      const undoToken = this.undo.register(async () => {
        await this.queue.run(async () => {
          if (await exists(destination) && !(await exists(target))) {
            await mkdir(dirname(target), { recursive: true })
            await movePath(destination, target)
          }
          if (manifestEntry !== undefined) await this.manifest.restore(manifestEntry)
          if (record !== undefined) await this.trash?.drop(record.id)
          this.invalidate()
        })
      })
      this.activity.append('remove', `卸载 Skill「${name}」`, true)
      return { ok: true, message: `已卸载「${name}」，可在 5 秒内撤销，或从回收站恢复`, undoToken }
    })
  }

  /**
   * Move one trashed DSH skill back to the path it was removed from.
   * @param record - recycle-bin record.
   */
  async restoreTrash(record: TrashSkillRecord): Promise<void> {
    if (record.agent !== 'dsh') {
      throw hubError('capability-hub/invalid-input', '这不是 DSH 的 Skill', { field: 'agent' })
    }
    if (!this.canRemovePath(record.originalPath, record.source)) {
      throw hubError('capability-hub/read-only', `Skill「${record.name}」的原位置不可写，无法恢复`, {
        key: capabilityKey('skill', record.name),
        reason: record.source,
      })
    }
    try {
      await assertTrashEntry(this.trashRoot, record.trashPath)
    } catch (error) {
      throw hubError('capability-hub/read-only', `Skill「${record.name}」不在回收站目录内`, {
        key: capabilityKey('skill', record.name),
        reason: errorText(error),
      })
    }
    if (!(await exists(record.trashPath))) {
      throw hubError('capability-hub/not-found', `回收站里已经没有 Skill「${record.name}」的文件`, {
        key: capabilityKey('skill', record.name),
      })
    }
    if (await exists(record.originalPath)) {
      throw hubError('capability-hub/conflict', `Skill「${record.name}」的原位置已有文件，无法恢复`, {
        key: capabilityKey('skill', record.name),
      })
    }
    await mkdir(dirname(record.originalPath), { recursive: true })
    await movePath(record.trashPath, record.originalPath)
    if (record.disabled !== undefined) await this.manifest.restore(record.disabled)
    this.invalidate()
  }

  /**
   * Read one skill's definition for the drawer.
   * @param name - skill name.
   * @returns frontmatter plus a bounded body.
   */
  async content(name: string): Promise<SkillContentView> {
    if (!isSkillName(name)) {
      throw hubError('capability-hub/invalid-input', 'Skill 名必须是 kebab-case', { field: 'name' })
    }
    const summary = (await this.snapshot()).find(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
    if (summary === undefined || summary.path === undefined) {
      throw hubError('capability-hub/not-found', `未找到 Skill「${name}」`, { key: capabilityKey('skill', name) })
    }
    const text = await readFile(summary.path, 'utf8').catch(() => '')
    if (text.length === 0) {
      throw hubError('capability-hub/io-failed', `无法读取 Skill「${name}」的定义`, { path: summary.path, message: 'read failed' })
    }
    return formatSkillContent(name, summary.path, text)
  }

  /**
   * Every skill name the registry currently publishes.
   * @returns normalized names.
   */
  async names(): Promise<Set<string>> {
    return new Set((await this.snapshot()).map(item => normalizeSkillKey(item.name)))
  }

  /** Force a fresh registry observation after an install or external change. */
  async refresh(): Promise<void> {
    this.invalidate()
    try {
      await this.observe()
    } catch {
      // An unreadable registry surfaces on the next page build.
    }
  }

  /**
   * Re-read one skill from disk. Skills have no process to restart, so this is
   * a registry refresh bounded to one name.
   * @param name - skill name.
   * @returns the mutation result.
   */
  async restart(name: string): Promise<MutationResult> {
    if (!isSkillName(name)) {
      throw hubError('capability-hub/invalid-input', 'Skill 名必须是 kebab-case', { field: 'name' })
    }
    return this.queue.run(async () => {
      const summary = (await this.snapshot()).find(item => normalizeSkillKey(item.name) === normalizeSkillKey(name))
      if (summary === undefined && this.manifest.find(name) === undefined) {
        throw hubError('capability-hub/not-found', `未找到 Skill「${name}」`, { key: capabilityKey('skill', name) })
      }
      await this.refresh()
      this.activity.append('restart', `刷新 Skill「${name}」`, false)
      return { ok: true, message: `已刷新「${name}」` }
    })
  }

  /** Whether a path is a skill directory the adapter could copy from (for tests). */
  async sourceIsDirectory(path: string): Promise<boolean> {
    return isDirectory(path)
  }

  /** Write a markdown skill file directly; used by catalog installs that ship content. */
  async writeSkillFile(name: string, markdown: string): Promise<string> {
    if (!isSkillName(name)) throw new InputError('Skill 名必须是 kebab-case')
    const target = join(this.root, `${name}.md`)
    if (await exists(target) || await exists(join(this.root, name))) {
      throw hubError('capability-hub/conflict', `Skill「${name}」已存在，不会覆盖`, { key: capabilityKey('skill', name) })
    }
    await mkdir(this.root, { recursive: true })
    await writeFileAtomic(target, markdown)
    return target
  }
}
