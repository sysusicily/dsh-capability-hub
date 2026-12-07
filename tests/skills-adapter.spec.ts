/**
 * DSH Skill adapter tests against a temporary `$DSH_HOME`: discovery, the
 * non-destructive disabled manifest, directory/file installs, conflicts,
 * symlink escapes, removal with trash/undo, content truncation and read-only
 * sources.
 */
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DshSkillsAdapter } from '../src/host/dsh-skills.js'
import { DisabledManifest, MASK_PROVIDER } from '../src/host/skills-state.js'
import { ActivityLog } from '../src/host/activity.js'
import { SerialQueue } from '../src/host/util.js'
import { UndoRegistry } from '../src/host/undo.js'
import { parseSkillDocument } from '../src/host/interop/skills.js'

interface ExtraSkill {
  name: string
  description: string
  path: string
  source: string
  invocation: { modelInvocable: boolean; userInvocable: boolean }
}

interface Harness {
  adapter: DshSkillsAdapter
  undo: UndoRegistry
  dshHome: string
  root: string
  disabled: Set<string>
  extras: ExtraSkill[]
  invalidated: number
}

async function dynamicSummaries(root: string, disabled: Set<string>, extras: ExtraSkill[]) {
  const summaries: Array<{
    name: string
    description: string
    path?: string
    source: string
    provider?: string
    invocation: { modelInvocable: boolean; userInvocable: boolean }
  }> = []
  let entries: Array<{ name: string; isDirectory(): boolean }> = []
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    entries = []
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    let file: string | undefined
    if (entry.isDirectory()) {
      try {
        await readFile(join(root, entry.name, 'SKILL.md'), 'utf8')
        file = join(root, entry.name, 'SKILL.md')
      } catch {
        file = undefined
      }
    } else if (entry.name.endsWith('.md')) {
      file = join(root, entry.name)
    }
    if (file === undefined) continue
    const document = parseSkillDocument(await readFile(file, 'utf8'))
    const name = document.name ?? entry.name.replace(/\.md$/, '')
    const masked = disabled.has(name)
    summaries.push({
      name,
      description: document.description ?? '',
      path: file,
      source: 'user-dsh',
      ...(masked ? { provider: MASK_PROVIDER } : {}),
      invocation: masked
        ? { modelInvocable: false, userInvocable: false }
        : { modelInvocable: document.modelInvocable, userInvocable: document.userInvocable },
    })
  }
  return [...summaries, ...extras.map(extra => ({ ...extra }))]
}

function harness(dshHome: string): Harness {
  const state: Harness = {
    adapter: undefined as never,
    undo: new UndoRegistry(),
    dshHome,
    root: join(dshHome, 'skills'),
    disabled: new Set(),
    extras: [],
    invalidated: 0,
  }
  const manifest = new DisabledManifest(join(dshHome, 'capability-hub'))
  const ctx = {
    skills: {
      snapshot: async () => ({ skills: await dynamicSummaries(state.root, state.disabled, state.extras) }),
      list: async () => [],
    },
  }
  state.adapter = new DshSkillsAdapter({
    ctx: ctx as never,
    dshHome,
    workspaceRoot: join(dshHome, 'workspace'),
    queue: new SerialQueue(),
    undo: state.undo,
    activity: new ActivityLog(),
    manifest,
    invalidate: () => { state.invalidated += 1 },
  })
  return state
}

async function write(path: string, text: string): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, text, 'utf8')
}

const skillMarkdown = (name: string, description = '') => `---\nname: ${name}\ndescription: ${description}\n---\n# ${name}\n\nBody for ${name}.`

describe('DshSkillsAdapter', () => {
  let workspace: string
  let dshHome: string

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'dsh-ch-skills-'))
    dshHome = join(workspace, 'dsh')
  })

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true })
  })

  it('lists user skills and read-only bundled skills with real status', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha', 'A'))
    await write(join(state.root, 'beta.md'), skillMarkdown('beta', 'B'))
    state.extras.push({
      name: 'gamma',
      description: 'G',
      path: join(workspace, 'bundled', 'gamma', 'SKILL.md'),
      source: 'bundled',
      invocation: { modelInvocable: true, userInvocable: true },
    })
    const result = await state.adapter.list()
    expect(result.warnings).toEqual([])
    expect(result.items.map(item => item.name).sort()).toEqual(['alpha', 'beta', 'gamma'])
    const alpha = result.items.find(item => item.name === 'alpha')
    expect(alpha).toMatchObject({
      status: 'enabled',
      owner: 'dsh',
      installedScopes: ['dsh'],
      source: 'user-dsh',
      sourceLabel: 'DSH · User',
      skill: { modelInvocable: true, userInvocable: true },
      managed: { canToggle: true, canRemove: true },
    })
    const gamma = result.items.find(item => item.name === 'gamma')
    expect(gamma?.managed).toMatchObject({ canToggle: true, canRemove: false })
    expect(gamma?.sourceLabel).toBe('DSH · Bundled')
  })

  it('disables by manifest and enables by clearing it, with undo', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha'))

    const disabled = await state.adapter.setEnabled('alpha', false)
    expect(disabled).toMatchObject({ ok: true, message: '已停用「alpha」' })
    expect(disabled.undoToken).toBeDefined()
    expect(state.invalidated).toBe(1)
    const manifest = JSON.parse(await readFile(join(dshHome, 'capability-hub', 'disabled.json'), 'utf8'))
    expect(manifest).toMatchObject({ version: 1, skills: [{ name: 'alpha', source: 'user-dsh' }] })

    state.disabled.add('alpha')
    const masked = await state.adapter.list()
    expect(masked.items[0]).toMatchObject({ status: 'disabled', description: '未提供描述' })

    await state.undo.undo(disabled.undoToken as string)
    expect(state.disabled.has('alpha')).toBe(true)
    const afterUndo = JSON.parse(await readFile(join(dshHome, 'capability-hub', 'disabled.json'), 'utf8'))
    expect(afterUndo.skills).toEqual([])

    state.disabled.delete('alpha')
    await state.adapter.setEnabled('alpha', false)
    state.disabled.add('alpha')
    const enabled = await state.adapter.setEnabled('alpha', true)
    expect(enabled.ok).toBe(true)
    expect(enabled.undoToken).toBeDefined()
    const cleared = JSON.parse(await readFile(join(dshHome, 'capability-hub', 'disabled.json'), 'utf8'))
    expect(cleared.skills).toEqual([])
    await state.undo.undo(enabled.undoToken as string)
    const restored = JSON.parse(await readFile(join(dshHome, 'capability-hub', 'disabled.json'), 'utf8'))
    expect(restored.skills).toHaveLength(1)
  })

  it('keeps uninstall available for a disabled user skill', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha', 'A'))
    await state.adapter.setEnabled('alpha', false)
    state.disabled.add('alpha')

    const listed = await state.adapter.list()
    expect(listed.items.find(item => item.name === 'alpha')?.managed).toMatchObject({
      canToggle: true, canRestart: true, canRemove: true,
    })
    const removed = await state.adapter.remove('alpha')
    expect(removed.ok).toBe(true)
    await expect(readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).rejects.toThrow()
  })

  it('refreshes one skill on restart', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha', 'A'))
    const result = await state.adapter.restart('alpha')
    expect(result).toMatchObject({ ok: true, message: '已刷新「alpha」' })
    expect(state.invalidated).toBeGreaterThan(0)
    await expect(state.adapter.restart('missing')).rejects.toThrow(/未找到/)
    await expect(state.adapter.restart('Bad Name')).rejects.toThrow(/kebab/)
  })

  it('rejects a source whose frontmatter has no description', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'source', 'nodesc')
    await write(join(source, 'SKILL.md'), '---\nname: nodesc\n---\n# no description\n')
    await expect(state.adapter.install({
      name: 'nodesc', source: { kind: 'directory', value: source },
    })).rejects.toThrow(/description/)
    await expect(readdir(join(state.root, 'nodesc'))).rejects.toThrow()
  })

  it('reports stale manifest entries and invalid names', async () => {
    const state = harness(dshHome)
    await mkdir(join(dshHome, 'capability-hub'), { recursive: true })
    await write(join(dshHome, 'capability-hub', 'disabled.json'), JSON.stringify({
      version: 1,
      skills: [{ name: 'gone', path: join(state.root, 'gone', 'SKILL.md'), source: 'user-dsh', description: 'x', disabledAt: 1 }],
    }))
    state.disabled.add('gone')
    const result = await state.adapter.list()
    expect(result.items[0]).toMatchObject({ name: 'gone', status: 'disabled', statusDetail: '停用记录已失效，可重新启用清理' })
    expect(result.warnings.some(warning => warning.includes('不存在'))).toBe(true)
    await expect(state.adapter.setEnabled('Bad Name', false)).rejects.toThrow(/kebab/)
    await expect(state.adapter.setEnabled('missing', false)).rejects.toThrow(/未找到/)
  })

  it('installs a directory skill and undoes by removing it', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'source', 'alpha')
    await write(join(source, 'SKILL.md'), skillMarkdown('alpha', 'A'))
    await write(join(source, 'extra.txt'), 'asset')

    const result = await state.adapter.install({
      name: 'alpha', source: { kind: 'directory', value: source },
    })
    expect(result.items[0]).toMatchObject({ name: 'alpha', ok: true })
    expect(result.undoToken).toBeDefined()
    expect(result.pendingRefresh).toBeUndefined()
    const installed = await readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')
    expect(installed).toContain('name: alpha')
    expect(await readFile(join(state.root, 'alpha', 'extra.txt'), 'utf8')).toBe('asset')

    await state.undo.undo(result.undoToken as string)
    await expect(readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).rejects.toThrow()
  })

  it('installs a flat markdown skill as <name>.md', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'flat.md')
    await write(source, skillMarkdown('flat-skill', 'F'))
    const result = await state.adapter.install({
      name: 'flat-skill', source: { kind: 'file', value: source },
    })
    expect(result.items[0]?.ok).toBe(true)
    expect(await readFile(join(state.root, 'flat-skill.md'), 'utf8')).toContain('name: flat-skill')
  })

  it('rejects conflicts, mismatched frontmatter, missing sources and non-markdown files', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha'))
    const source = join(workspace, 'source', 'alpha')
    await write(join(source, 'SKILL.md'), skillMarkdown('alpha', 'A'))
    await expect(state.adapter.install({
      name: 'alpha', source: { kind: 'directory', value: source },
    })).rejects.toThrow(/已存在/)

    const mismatch = join(workspace, 'source', 'mismatch')
    await write(join(mismatch, 'SKILL.md'), skillMarkdown('not-the-name'))
    await expect(state.adapter.install({
      name: 'expected', source: { kind: 'directory', value: mismatch },
    })).rejects.toThrow(/frontmatter/)

    await expect(state.adapter.install({
      name: 'missing', source: { kind: 'directory', value: join(workspace, 'nope') },
    })).rejects.toThrow(/目录不存在/)

    const text = join(workspace, 'x.txt')
    await write(text, 'x')
    await expect(state.adapter.install({
      name: 'text-file', source: { kind: 'file', value: text },
    })).rejects.toThrow(/\.md/)
  })

  it('refuses a directory whose SKILL.md is missing', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'source', 'empty')
    await mkdir(source, { recursive: true })
    await expect(state.adapter.install({
      name: 'empty', source: { kind: 'directory', value: source },
    })).rejects.toThrow(/SKILL\.md/)
  })

  it('rejects symlinks that escape the copied skill and leaves no partial target', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'source', 'linked')
    const outside = join(workspace, 'outside-secret.txt')
    await write(outside, 'secret')
    await write(join(source, 'SKILL.md'), skillMarkdown('linked', 'L'))
    await symlink(outside, join(source, 'leak.txt'))
    await expect(state.adapter.install({
      name: 'linked', source: { kind: 'directory', value: source },
    })).rejects.toThrow(/escapes/)
    await expect(readdir(join(state.root, 'linked'))).rejects.toThrow()
  })

  it('moves a removed skill to trash and restores it on undo', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha'))
    const result = await state.adapter.remove('alpha')
    expect(result).toMatchObject({ ok: true, message: '已卸载「alpha」，可在 5 秒内撤销' })
    await expect(readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).rejects.toThrow()
    const trashEntries = await readdir(join(dshHome, 'capability-hub', 'trash'))
    expect(trashEntries.some(entry => entry.endsWith('-alpha'))).toBe(true)

    await state.undo.undo(result.undoToken as string)
    expect(await readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')
  })

  it('refuses to remove read-only or out-of-root skills', async () => {
    const state = harness(dshHome)
    state.extras.push({
      name: 'bundled', description: '', path: join(workspace, 'bundled', 'SKILL.md'),
      source: 'bundled', invocation: { modelInvocable: true, userInvocable: true },
    })
    await expect(state.adapter.remove('bundled')).rejects.toThrow(/不在可写目录/)
    await expect(state.adapter.remove('Bad Name')).rejects.toThrow(/kebab/)
    await expect(state.adapter.remove('missing')).rejects.toThrow(/未找到/)
  })

  it('reads and truncates a skill definition', async () => {
    const state = harness(dshHome)
    const long = 'x'.repeat(9000)
    await write(join(state.root, 'long', 'SKILL.md'), `---\nname: long\ndescription: L\n---\n${long}`)
    const content = await state.adapter.content('long')
    expect(content).toMatchObject({ name: 'long', description: 'L', truncated: true })
    expect(content.markdown.length).toBeLessThan(9000)
    expect(content.markdown).toContain('name: long')
    await expect(state.adapter.content('missing')).rejects.toThrow(/未找到/)
    await expect(state.adapter.content('Bad Name')).rejects.toThrow(/kebab/)
  })

  it('exposes normalized names and writes a raw markdown skill for catalog installs', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha'))
    expect([...(await state.adapter.names())]).toEqual(['alpha'])
    await state.adapter.writeSkillFile('written', skillMarkdown('written'))
    expect(await readFile(join(state.root, 'written.md'), 'utf8')).toContain('name: written')
    await expect(state.adapter.writeSkillFile('written', 'x')).rejects.toThrow(/已存在/)
    await expect(state.adapter.writeSkillFile('Bad Name', 'x')).rejects.toThrow(/kebab/)
    await expect(state.adapter.sourceIsDirectory(state.root)).resolves.toBe(true)
  })

  it('recovers a damaged disabled manifest into a backup with a warning', async () => {
    const state = harness(dshHome)
    await mkdir(join(dshHome, 'capability-hub'), { recursive: true })
    await write(join(dshHome, 'capability-hub', 'disabled.json'), '{ broken')
    const result = await state.adapter.list()
    expect(result.warnings.some(warning => warning.includes('损坏'))).toBe(true)
    const backups = (await readdir(join(dshHome, 'capability-hub'))).filter(name => name.includes('.corrupt-'))
    expect(backups).toHaveLength(1)
  })

  it('rejects local paths masquerading as git sources', async () => {
    const state = harness(dshHome)
    await expect(state.adapter.install({
      name: 'git-skill', source: { kind: 'git', value: 'file:///tmp/repo' },
    })).rejects.toThrow(/本地路径/)
    await expect(state.adapter.install({
      name: 'git-skill', source: { kind: 'git', value: '/tmp/repo' },
    })).rejects.toThrow(/本地路径/)
  })
})

describe('DisabledManifest', () => {
  it('adds, replaces and removes entries by normalized name', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-ch-manifest-'))
    try {
      const manifest = new DisabledManifest(workspace)
      await manifest.add({ name: 'Alpha', path: '/a', source: 'user-dsh', description: 'a', disabledAt: 1 })
      await manifest.add({ name: 'alpha', path: '/b', source: 'user-dsh', description: 'b', disabledAt: 2 })
      expect(manifest.list()).toHaveLength(1)
      expect(manifest.find('ALPHA')?.path).toBe('/b')
      expect(manifest.find('missing')).toBeUndefined()
      expect(await manifest.remove('missing')).toBeUndefined()
      expect((await manifest.remove('alpha'))?.path).toBe('/b')
      expect(manifest.list()).toEqual([])
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('ignores malformed rows while keeping valid ones', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-ch-manifest-'))
    try {
      await writeFile(join(workspace, 'disabled.json'), JSON.stringify({
        version: 1,
        skills: [
          { name: 'ok', path: '/ok' },
          { name: 'no-path' },
          null,
          'x',
        ],
      }))
      const manifest = new DisabledManifest(workspace)
      const loaded = await manifest.load()
      expect(loaded.entries).toEqual([
        { name: 'ok', path: '/ok', source: 'user-dsh', description: '', disabledAt: expect.any(Number) },
      ])
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })
})
