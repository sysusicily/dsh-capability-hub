/**
 * DSH Skill adapter tests against a temporary `$DSH_HOME`: discovery, the
 * non-destructive disabled manifest, directory/file installs, conflicts,
 * symlink escapes, removal with trash/undo, content truncation and read-only
 * sources.
 */
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DshSkillsAdapter } from '../src/host/dsh-skills.js'
import { TrashBin, TrashCatalog } from '../src/host/trash.js'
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
  /** Agent presets the fake registry publishes, keyed by the scope lease they hand out. */
  presets: Array<{ id: string; broken?: string; skills: ExtraSkill[] }>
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

function harness(dshHome: string, trash?: TrashCatalog): Harness {
  const state: Harness = {
    adapter: undefined as never,
    undo: new UndoRegistry(),
    dshHome,
    root: join(dshHome, 'skills'),
    disabled: new Set(),
    extras: [],
    invalidated: 0,
    presets: [],
  }
  const manifest = new DisabledManifest(join(dshHome, 'capability-hub'))
  /** Scope keys are opaque objects; each fake preset is its own key. */
  const ctx = {
    get: (name: string) => name === 'agentPresets'
      ? {
        list: async () => state.presets.map(preset => ({
          id: preset.id,
          ...(preset.broken === undefined ? {} : { broken: preset.broken }),
        })),
        acquireScope: async (id?: string) => {
          const preset = state.presets.find(row => row.id === id)
          if (preset === undefined) throw new Error(`Unknown agent preset: ${id ?? '(default)'}`)
          if (preset.broken !== undefined) throw new Error(preset.broken)
          return { key: preset as object, [Symbol.asyncDispose]: async () => {} }
        },
      }
      : undefined,
    skills: {
      snapshot: async (options?: { scope?: object }) => {
        if (options?.scope !== undefined) {
          const preset = options.scope as Harness['presets'][number]
          return { skills: preset.skills.map(skill => ({ ...skill })) }
        }
        return { skills: await dynamicSummaries(state.root, state.disabled, state.extras) }
      },
      list: async () => [],
    },
  }
  state.adapter = new DshSkillsAdapter({
    ctx: ctx as never,
    dshHome,
    workspaceRoot: join(dshHome, 'workspace'),
    agentsHome: join(dshHome, 'agents'),
    queue: new SerialQueue(),
    undo: state.undo,
    activity: new ActivityLog(),
    manifest,
    ...(trash === undefined ? {} : { trash }),
    invalidate: () => { state.invalidated += 1 },
  })
  return state
}

async function write(path: string, text: string): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, text, 'utf8')
}

const skillMarkdown = (name: string, description = '') => `---\nname: ${name}\ndescription: ${description}\n---\n# ${name}\n\nBody for ${name}.`

const encoder = new TextEncoder()

/** One tar header block. The parser does not verify checksums, but write them anyway. */
function tarHeader(name: string, size: number, type = '0'): Uint8Array {
  const header = new Uint8Array(512)
  const put = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) header[offset + index] = text.charCodeAt(index)
  }
  put(0, name)
  put(100, '0000644\0')
  put(108, '0000000\0')
  put(116, '0000000\0')
  put(124, `${size.toString(8).padStart(11, '0')}\0`)
  put(136, '00000000000\0')
  put(148, '        ')
  header[156] = type.charCodeAt(0)
  put(257, 'ustar\0')
  put(263, '00')
  let checksum = 0
  for (const byte of header) checksum += byte
  put(148, `${checksum.toString(8).padStart(6, '0')}\0 `)
  return header
}

/** Build an uncompressed tar with regular files and optional links. */
function tar(entries: Array<{ name: string; text?: string; type?: string }>): Uint8Array {
  const chunks: Uint8Array[] = []
  for (const entry of entries) {
    const bytes = encoder.encode(entry.text ?? '')
    chunks.push(tarHeader(entry.name, bytes.length, entry.type))
    if (bytes.length > 0) chunks.push(bytes)
    const padding = (512 - (bytes.length % 512)) % 512
    if (padding > 0) chunks.push(new Uint8Array(padding))
  }
  chunks.push(new Uint8Array(1024))
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.length
  }
  return output
}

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

  it('lists skills that only an agent preset publishes', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha', 'A'))
    state.presets.push({
      id: 'standard',
      skills: [{
        name: 'docline-skill',
        description: 'D',
        path: join(state.root, 'docline-skill', 'SKILL.md'),
        source: 'user-dsh',
        invocation: { modelInvocable: true, userInvocable: true },
      }],
    })

    const result = await state.adapter.list()
    expect(result.warnings).toEqual([])
    expect(result.items.map(item => item.name).sort()).toEqual(['alpha', 'docline-skill'])
    expect(result.items.find(item => item.name === 'docline-skill')).toMatchObject({
      status: 'enabled',
      source: 'user-dsh',
      sourceLabel: 'DSH · User',
      managed: { canToggle: true, canRestart: true, canRemove: true },
    })
  })

  it('skips a broken preset and still merges the usable ones', async () => {
    const state = harness(dshHome)
    state.presets.push({ id: 'broken', broken: 'mount failed', skills: [] })
    state.presets.push({
      id: 'ptc',
      skills: [{
        name: 'preset-only',
        description: 'P',
        path: join(state.dshHome, 'agent-preset', 'preset-only', 'SKILL.md'),
        source: 'bundled',
        invocation: { modelInvocable: true, userInvocable: true },
      }],
    })

    const result = await state.adapter.list()
    expect(result.items.map(item => item.name)).toEqual(['preset-only'])
    expect(result.items[0]?.managed).toMatchObject({ canToggle: true, canRemove: false })
  })

  it('marks a masked skill unenforced when a preset still publishes it', async () => {
    const state = harness(dshHome)
    state.extras.push({
      name: 'docline-skill',
      description: 'D',
      path: join(state.root, 'docline-skill', 'SKILL.md'),
      source: 'user-dsh',
      invocation: { modelInvocable: true, userInvocable: true },
    })
    await state.adapter.setEnabled('docline-skill', false)
    state.extras[0] = { ...state.extras[0]!, source: 'custom', provider: MASK_PROVIDER } as ExtraSkill
    state.presets.push({
      id: 'standard',
      skills: [{
        name: 'docline-skill',
        description: 'D',
        path: join(state.root, 'docline-skill', 'SKILL.md'),
        source: 'user-dsh',
        invocation: { modelInvocable: true, userInvocable: true },
      }],
    })

    const listed = await state.adapter.list()
    expect(listed.items.find(item => item.name === 'docline-skill')).toMatchObject({
      status: 'disabled',
      skill: { unenforced: true },
    })
    expect(listed.warnings.some(warning => warning.includes('Agent preset'))).toBe(false)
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

  it('installs a skill whose description is longer than 512 characters', async () => {
    const state = harness(dshHome)
    const description = '用于把其它 Agent 的技能引入 DSH。'.repeat(40)
    const source = join(workspace, 'source', 'long-desc')
    await write(join(source, 'SKILL.md'), skillMarkdown('long-desc', description))
    const result = await state.adapter.install({
      name: 'long-desc',
      description,
      source: { kind: 'directory', value: source },
    })
    expect(description.length).toBeGreaterThan(512)
    expect(result.items[0]).toMatchObject({ name: 'long-desc', ok: true })
    expect(await readFile(join(state.root, 'long-desc', 'SKILL.md'), 'utf8')).toContain(description)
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

  it('installs a zip archive from a nested skill directory with its assets', async () => {
    const state = harness(dshHome)
    const archive = zipSync({
      'my-skill/SKILL.md': encoder.encode(skillMarkdown('zip-skill', 'Z')),
      'my-skill/references/notes.txt': encoder.encode('asset'),
      'my-skill/scripts/run.sh': [
        encoder.encode('#!/bin/sh\necho ok\n'),
        { attrs: (0o100755 << 16) >>> 0, os: 3 },
      ],
      '__MACOSX/my-skill/._SKILL.md': encoder.encode('junk'),
    })
    const result = await state.adapter.installArchive({
      name: 'zip-skill',
      fileName: 'zip-skill.zip',
      data: Buffer.from(archive).toString('base64'),
    })
    expect(result.items[0]).toMatchObject({ name: 'zip-skill', ok: true })
    expect(result.undoToken).toBeDefined()
    expect(await readFile(join(state.root, 'zip-skill', 'SKILL.md'), 'utf8')).toContain('name: zip-skill')
    expect(await readFile(join(state.root, 'zip-skill', 'references', 'notes.txt'), 'utf8')).toBe('asset')
    expect(((await stat(join(state.root, 'zip-skill', 'scripts', 'run.sh'))).mode & 0o111)).not.toBe(0)

    await state.undo.undo(result.undoToken as string)
    await expect(readFile(join(state.root, 'zip-skill', 'SKILL.md'), 'utf8')).rejects.toThrow()
  })

  it('installs a tar.gz archive whose SKILL.md is at the root', async () => {
    const state = harness(dshHome)
    const archive = gzipSync(tar([
      { name: 'SKILL.md', text: skillMarkdown('tar-skill', 'T') },
      { name: 'assets/data.json', text: '{"ok":true}' },
      // A nested example must not make the root document ambiguous.
      { name: 'examples/demo/SKILL.md', text: skillMarkdown('demo') },
    ]))
    const result = await state.adapter.installArchive({
      name: 'tar-skill',
      fileName: 'tar-skill.tar.gz',
      data: Buffer.from(archive).toString('base64'),
    })
    expect(result.items[0]).toMatchObject({ name: 'tar-skill', ok: true })
    expect(await readFile(join(state.root, 'tar-skill', 'SKILL.md'), 'utf8')).toContain('name: tar-skill')
    expect(await readFile(join(state.root, 'tar-skill', 'assets', 'data.json'), 'utf8')).toBe('{"ok":true}')
    expect(await readFile(join(state.root, 'tar-skill', 'examples', 'demo', 'SKILL.md'), 'utf8')).toContain('name: demo')
  })

  it('accepts an archive whose extracted payload exceeds the old 10MB ceiling', async () => {
    const state = harness(dshHome)
    const archive = zipSync({
      'big-skill/SKILL.md': encoder.encode(skillMarkdown('big-skill', 'B')),
      'big-skill/assets/blob.bin': new Uint8Array(12 * 1024 * 1024),
    })
    const result = await state.adapter.installArchive({
      name: 'big-skill',
      fileName: 'big-skill.zip',
      data: Buffer.from(archive).toString('base64'),
    })
    expect(result.items[0]).toMatchObject({ name: 'big-skill', ok: true })
    expect((await stat(join(state.root, 'big-skill', 'assets', 'blob.bin'))).size).toBe(12 * 1024 * 1024)
  })

  it('rejects an archive whose extracted payload exceeds the 50MB ceiling', async () => {
    const state = harness(dshHome)
    const archive = zipSync({
      'huge-skill/SKILL.md': encoder.encode(skillMarkdown('huge-skill', 'H')),
      'huge-skill/assets/blob.bin': new Uint8Array(51 * 1024 * 1024),
    })
    await expect(state.adapter.installArchive({
      name: 'huge-skill',
      fileName: 'huge-skill.zip',
      data: Buffer.from(archive).toString('base64'),
    })).rejects.toThrow(/50MB/)
    await expect(readFile(join(state.root, 'huge-skill', 'SKILL.md'), 'utf8')).rejects.toThrow()
  })

  it('rejects archive traversal, links and multiple skills without leaving a target', async () => {
    const state = harness(dshHome)
    const traversal = zipSync({ '../escape/SKILL.md': encoder.encode(skillMarkdown('escape')) })
    await expect(state.adapter.installArchive({
      name: 'escape',
      fileName: 'escape.zip',
      data: Buffer.from(traversal).toString('base64'),
    })).rejects.toThrow(/路径穿越/)

    const linked = tar([{ name: 'link-skill/SKILL.md', type: '2' }])
    await expect(state.adapter.installArchive({
      name: 'link-skill',
      fileName: 'link-skill.tar',
      data: Buffer.from(linked).toString('base64'),
    })).rejects.toThrow(/链接/)

    const multiple = zipSync({
      'one/SKILL.md': encoder.encode(skillMarkdown('one')),
      'two/SKILL.md': encoder.encode(skillMarkdown('two')),
    })
    await expect(state.adapter.installArchive({
      name: 'one',
      fileName: 'bundle.zip',
      data: Buffer.from(multiple).toString('base64'),
    })).rejects.toThrow(/多个同层级/)

    for (const name of ['escape', 'link-skill', 'one']) {
      await expect(readdir(join(state.root, name))).rejects.toThrow()
    }
  })

  it('rejects a mismatched archive skill name and an archive without SKILL.md', async () => {
    const state = harness(dshHome)
    const mismatched = zipSync({ 'x/SKILL.md': encoder.encode(skillMarkdown('other')) })
    await expect(state.adapter.installArchive({
      name: 'expected',
      fileName: 'x.zip',
      data: Buffer.from(mismatched).toString('base64'),
    })).rejects.toThrow(/不一致/)

    const empty = zipSync({ 'x/readme.md': encoder.encode('no skill') })
    await expect(state.adapter.installArchive({
      name: 'empty',
      fileName: 'empty.zip',
      data: Buffer.from(empty).toString('base64'),
    })).rejects.toThrow(/未找到 SKILL\.md（只包含 x\/readme\.md），它不是 Skill 包/)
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
    })).rejects.toThrow(/不一致/)

    await expect(state.adapter.install({
      name: 'missing', source: { kind: 'directory', value: join(workspace, 'nope') },
    })).rejects.toThrow(/目录不存在/)

    const text = join(workspace, 'x.txt')
    await write(text, 'x')
    await expect(state.adapter.install({
      name: 'text-file', source: { kind: 'file', value: text },
    })).rejects.toThrow(/\.md/)
  })

  it('installs an unnamed archive under its frontmatter name, not its file name', async () => {
    const state = harness(dshHome)
    const archive = zipSync({
      'docline-skill/SKILL.md': encoder.encode(skillMarkdown('docline-skill', 'D')),
    })
    const result = await state.adapter.installArchive({
      fileName: 'docline-skill-0.1.0-darwin-arm64.zip',
      data: Buffer.from(archive).toString('base64'),
    })
    expect(result.items[0]).toMatchObject({ name: 'docline-skill', ok: true })
    expect(await readFile(join(state.root, 'docline-skill', 'SKILL.md'), 'utf8')).toContain('name: docline-skill')
  })

  it('installs the whole directory when given a SKILL.md path, keeping .github and similar names', async () => {
    const state = harness(dshHome)
    const source = join(workspace, 'source', 'beta')
    await write(join(source, 'SKILL.md'), skillMarkdown('beta', 'B'))
    await write(join(source, 'scripts', 'run.sh'), 'echo ok')
    await write(join(source, '.github', 'notes.md'), 'kept')
    await write(join(source, 'my_node_modules_notes.md'), 'kept')
    await write(join(source, '.git', 'HEAD'), 'ref')
    await write(join(source, 'node_modules', 'x', 'index.js'), 'x')
    const result = await state.adapter.install({ source: { kind: 'file', value: join(source, 'SKILL.md') } })
    expect(result.items[0]).toMatchObject({ name: 'beta', ok: true })
    expect(await readFile(join(state.root, 'beta', 'scripts', 'run.sh'), 'utf8')).toBe('echo ok')
    expect(await readFile(join(state.root, 'beta', '.github', 'notes.md'), 'utf8')).toBe('kept')
    expect(await readFile(join(state.root, 'beta', 'my_node_modules_notes.md'), 'utf8')).toBe('kept')
    await expect(readdir(join(state.root, 'beta', '.git'))).rejects.toThrow()
    await expect(readdir(join(state.root, 'beta', 'node_modules'))).rejects.toThrow()
  })

  it('refuses a directory install that would shadow an existing flat skill', async () => {
    const state = harness(dshHome)
    await write(join(state.root, 'gamma.md'), skillMarkdown('gamma'))
    const source = join(workspace, 'source', 'gamma')
    await write(join(source, 'SKILL.md'), skillMarkdown('gamma', 'G'))
    await expect(state.adapter.install({ source: { kind: 'directory', value: source } })).rejects.toThrow(/已存在/)
  })

  it('refuses a name another registry source already publishes, even when disabled', async () => {
    const state = harness(dshHome)
    state.extras.push({
      name: 'shared',
      description: 'project copy',
      path: join(workspace, '.dsh', 'skills', 'shared', 'SKILL.md'),
      source: 'project-dsh',
      invocation: { modelInvocable: true, userInvocable: true },
    })
    const source = join(workspace, 'source', 'shared')
    await write(join(source, 'SKILL.md'), skillMarkdown('shared', 'S'))
    await expect(state.adapter.install({ source: { kind: 'directory', value: source } }))
      .rejects.toThrow(/已存在于「DSH · Project」/)

    state.extras.length = 0
    state.extras.push({
      name: 'shared',
      description: 'bundled copy',
      path: '/bundled/shared/SKILL.md',
      source: 'bundled',
      invocation: { modelInvocable: true, userInvocable: true },
    })
    await state.adapter.setEnabled('shared', false)
    state.extras[0] = { ...state.extras[0]!, source: 'custom', provider: MASK_PROVIDER } as ExtraSkill
    const archive = zipSync({ 'shared/SKILL.md': encoder.encode(skillMarkdown('shared', 'S')) })
    await expect(state.adapter.installArchive({
      fileName: 'shared.zip',
      data: Buffer.from(archive).toString('base64'),
    })).rejects.toThrow(/已存在于「DSH · Bundled」/)
    await expect(readdir(join(state.root, 'shared'))).rejects.toThrow()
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
    expect(result).toMatchObject({ ok: true, message: '已卸载「alpha」，可在 5 秒内撤销，或从回收站恢复' })
    await expect(readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).rejects.toThrow()
    const trashEntries = await readdir(join(dshHome, 'capability-hub', 'trash'))
    expect(trashEntries.some(entry => entry.endsWith('-alpha'))).toBe(true)

    await state.undo.undo(result.undoToken as string)
    expect(await readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')
  })

  it('restores a removed skill from the recycle bin and clears the bin on undo', async () => {
    const trash = new TrashCatalog(join(dshHome, 'capability-hub', 'trash'))
    const state = harness(dshHome, trash)
    await write(join(state.root, 'alpha', 'SKILL.md'), skillMarkdown('alpha'))
    await write(join(state.root, 'beta', 'SKILL.md'), skillMarkdown('beta'))

    await state.adapter.remove('alpha')
    const listed = await trash.list()
    expect(listed.map(item => item.name)).toEqual(['alpha'])
    const bin = new TrashBin({
      catalog: trash,
      skills: state.adapter,
      external: { restoreTrash: async () => { throw new Error('external') } } as never,
      mcp: { restoreTrash: async () => { throw new Error('mcp') } } as never,
      queue: new SerialQueue(),
      activity: new ActivityLog(),
    })
    await bin.restore(listed[0]!.id)
    expect(await readFile(join(state.root, 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')
    expect(await trash.list()).toEqual([])

    const removed = await state.adapter.remove('beta')
    expect((await trash.list()).map(item => item.name)).toEqual(['beta'])
    await state.undo.undo(removed.undoToken as string)
    expect(await trash.list()).toEqual([])
    expect(await readFile(join(state.root, 'beta', 'SKILL.md'), 'utf8')).toContain('name: beta')
  })

  it('refuses to remove read-only or out-of-root skills', async () => {
    const state = harness(dshHome)
    state.extras.push({
      name: 'bundled', description: '', path: join(workspace, 'bundled', 'SKILL.md'),
      source: 'bundled', invocation: { modelInvocable: true, userInvocable: true },
    })
    await expect(state.adapter.remove('bundled')).rejects.toThrow(/DSH Bundled/)
    await expect(state.adapter.remove('Bad Name')).rejects.toThrow(/kebab/)
    await expect(state.adapter.remove('missing')).rejects.toThrow(/未找到/)
  })

  it('removes user-agents skills and keeps project skills in the workspace', async () => {
    const state = harness(dshHome)
    const shared = join(dshHome, 'agents', 'skills', 'shared', 'SKILL.md')
    const local = join(dshHome, 'workspace', '.agents', 'skills', 'local', 'SKILL.md')
    await write(shared, skillMarkdown('shared', 'S'))
    await write(local, skillMarkdown('local', 'L'))
    state.extras.push(
      {
        name: 'shared', description: 'S', path: shared, source: 'user-agents',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'local', description: 'L', path: local, source: 'project-agents',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'outside', description: 'O', path: join(workspace, 'outside', 'SKILL.md'), source: 'user-agents',
        invocation: { modelInvocable: true, userInvocable: true },
      },
    )

    const listed = await state.adapter.list()
    expect(listed.items.find(item => item.name === 'shared')?.managed.canRemove).toBe(true)
    expect(listed.items.find(item => item.name === 'local')?.managed.canRemove).toBe(false)
    expect(listed.items.find(item => item.name === 'outside')?.managed.canRemove).toBe(false)

    const removed = await state.adapter.remove('shared')
    expect(removed.ok).toBe(true)
    await expect(readFile(shared, 'utf8')).rejects.toThrow()
    await state.undo.undo(removed.undoToken as string)
    expect(await readFile(shared, 'utf8')).toContain('name: shared')

    await expect(state.adapter.remove('local')).rejects.toThrow(/项目目录/)
    expect(await readFile(local, 'utf8')).toContain('name: local')
    await expect(state.adapter.remove('outside')).rejects.toThrow(/不在可写目录/)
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
