/**
 * Non-destructive skill disabling. A small manifest records which skills the
 * user switched off; a rank-0 provider then masks each one with a definition
 * whose invocation policy is false. No user or bundled skill file is edited,
 * and removing this plugin restores every skill.
 */
import { mkdir, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  SkillCandidate,
  SkillDefinition,
  SkillLookupOptions,
  SkillProvider,
  SkillProviderControl,
} from '@deepseek-ai/dsh-skill'
import { normalizeSkillKey } from '../shared/keys.js'
import { errorText } from '../shared/errors.js'
import { exists, MAX_SKILL_BYTES, mtimeOf, readFileIfPresent, writeFileAtomic } from './util.js'
import { bodyExcerpt, parseSkillDocument } from './interop/skills.js'

/** Provider name shown in diagnostics. */
export const MASK_PROVIDER = 'capability-hub-disabled'

/** One disabled skill. */
export interface DisabledEntry {
  name: string
  path: string
  /** Original discovery source, so the card still shows `user-dsh` etc. */
  source: string
  description: string
  disabledAt: number
}

interface ManifestDocument {
  version: 1
  skills: DisabledEntry[]
}

/** A fresh empty manifest document. Never share one: `add` mutates it. */
function emptyDocument(): ManifestDocument {
  return { version: 1, skills: [] }
}

/** The on-disk disabled manifest. */
export class DisabledManifest {
  private document: ManifestDocument = emptyDocument()
  private warnings: string[] = []
  private loaded = false
  private lastMtime: number | undefined

  constructor(private readonly directory: string, private readonly logger?: { warn(message: string, ...rest: unknown[]): void }) {}

  /** Manifest path. */
  get path(): string {
    return join(this.directory, 'disabled.json')
  }

  /**
   * Read the manifest, repairing a damaged file into a backup.
   * @returns current entries and any warning produced while reading.
   */
  async load(): Promise<{ entries: DisabledEntry[]; warnings: string[] }> {
    if (this.loaded) return { entries: this.document.skills, warnings: this.warnings }
    this.loaded = true
    const mtime = await mtimeOf(this.path)
    this.lastMtime = mtime
    if (mtime === undefined) return { entries: [], warnings: [] }
    const text = await readFileIfPresent(this.path, 1024 * 1024)
    if (text === undefined) return { entries: [], warnings: [] }
    try {
      const parsed = JSON.parse(text) as unknown
      this.document = validateManifest(parsed)
      this.warnings = []
    } catch (error) {
      const backup = `${this.path}.corrupt-${Date.now()}`
      await rename(this.path, backup).catch(() => {})
      this.document = emptyDocument()
      this.warnings = [`停用记录损坏，已备份到 ${backup}：${errorText(error)}`]
      this.logger?.warn(`capability-hub: disabled manifest is damaged: ${errorText(error)}`)
    }
    return { entries: this.document.skills, warnings: this.warnings }
  }

  /**
   * Reload when another process changed the file.
   * @returns true when the in-memory copy changed.
   */
  async reloadIfChanged(): Promise<boolean> {
    const mtime = await mtimeOf(this.path)
    if (mtime === this.lastMtime) return false
    const before = JSON.stringify(this.document)
    this.loaded = false
    this.lastMtime = mtime
    await this.load()
    return before !== JSON.stringify(this.document)
  }

  /**
   * Current entries.
   * @returns a copy.
   */
  list(): DisabledEntry[] {
    return this.document.skills.map(entry => ({ ...entry }))
  }

  /**
   * Find one entry by normalized name.
   * @param name - skill name.
   * @returns the entry, or undefined.
   */
  find(name: string): DisabledEntry | undefined {
    const key = normalizeSkillKey(name)
    return this.document.skills.find(entry => normalizeSkillKey(entry.name) === key)
  }

  /**
   * Add or replace one entry and persist.
   * @param entry - disabled skill.
   */
  async add(entry: DisabledEntry): Promise<void> {
    await this.load()
    const key = normalizeSkillKey(entry.name)
    this.document.skills = this.document.skills.filter(row => normalizeSkillKey(row.name) !== key)
    this.document.skills.push(entry)
    await this.persist()
  }

  /**
   * Remove one entry and persist; absent names are a no-op.
   * @param name - skill name.
   * @returns the removed entry, or undefined.
   */
  async remove(name: string): Promise<DisabledEntry | undefined> {
    await this.load()
    const key = normalizeSkillKey(name)
    const removed = this.document.skills.find(row => normalizeSkillKey(row.name) === key)
    if (removed === undefined) return undefined
    this.document.skills = this.document.skills.filter(row => normalizeSkillKey(row.name) !== key)
    await this.persist()
    return removed
  }

  /**
   * Put one entry back without duplicating an existing name.
   * @param entry - entry recovered by undo.
   */
  async restore(entry: DisabledEntry): Promise<void> {
    await this.add(entry)
  }

  private async persist(): Promise<void> {
    await mkdir(this.directory, { recursive: true })
    this.warnings = []
    await writeFileAtomic(this.path, `${JSON.stringify(this.document, null, 2)}\n`)
    this.lastMtime = await mtimeOf(this.path)
  }
}

/** Manifests may only point at markdown skill documents. */
function isMarkdownPath(path: string): boolean {
  return path.endsWith('.md')
}

function validateManifest(value: unknown): ManifestDocument {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return emptyDocument()
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.skills)) return emptyDocument()
  const skills: DisabledEntry[] = []
  for (const entry of raw.skills) {
    if (entry === null || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    if (typeof row.name !== 'string' || typeof row.path !== 'string') continue
    skills.push({
      name: row.name,
      path: row.path,
      source: typeof row.source === 'string' ? row.source : 'user-dsh',
      description: typeof row.description === 'string' ? row.description : '',
      disabledAt: typeof row.disabledAt === 'number' ? row.disabledAt : Date.now(),
    })
  }
  return { version: 1, skills }
}

/**
 * Provider that masks every disabled skill with a non-invocable definition.
 * Rank 0 beats every filesystem and bundled provider.
 */
export class DisabledSkillProvider implements SkillProvider {
  readonly name = MASK_PROVIDER

  constructor(
    private readonly manifest: DisabledManifest,
    private readonly control: SkillProviderControl,
  ) {}

  async list(_options: SkillLookupOptions): Promise<readonly SkillCandidate[]> {
    await this.manifest.load()
    const candidates: SkillCandidate[] = []
    for (const entry of this.manifest.list()) {
      // Only markdown skill documents are ever read back; a hand-edited
      // manifest entry cannot turn this provider into an arbitrary file reader.
      if (!isMarkdownPath(entry.path)) continue
      if (!(await exists(entry.path))) continue
      candidates.push({
        name: entry.name,
        description: entry.description,
        path: entry.path,
        invocation: { modelInvocable: false, userInvocable: false },
        source: 'custom',
        provider: this.name,
        rank: 0,
        locator: entry.path,
        resourceBase: { kind: 'directory', path: dirname(entry.path) },
        metadata: { maskedBy: MASK_PROVIDER, originalSource: entry.source },
      })
    }
    return candidates
  }

  async get(candidate: SkillCandidate, _options: SkillLookupOptions): Promise<SkillDefinition | undefined> {
    if (!isMarkdownPath(candidate.path ?? '') || !(await exists(candidate.path ?? ''))) return undefined
    let content = ''
    try {
      const text = await readFile(candidate.path ?? '', 'utf8')
      content = parseSkillDocument(text.slice(0, MAX_SKILL_BYTES)).body
    } catch {
      content = ''
    }
    return {
      name: candidate.name,
      description: candidate.description,
      ...(candidate.path === undefined ? {} : { path: candidate.path }),
      invocation: { modelInvocable: false, userInvocable: false },
      source: 'custom',
      provider: this.name,
      content: content.length > 0 ? content : bodyExcerpt(candidate.description),
      resourceBase: { kind: 'directory', path: dirname(candidate.path ?? '.') },
      metadata: { maskedBy: MASK_PROVIDER },
    }
  }
}

/** Remove a stale manifest file when the plugin is uninstalled without cleanup. */
export async function clearManifestFile(directory: string): Promise<void> {
  await rm(join(directory, 'disabled.json'), { force: true }).catch(() => {})
}
