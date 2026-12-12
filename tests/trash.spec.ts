/**
 * Recycle-bin catalog: persistence, a damaged index, and permanent delete.
 */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ActivityLog } from '../src/host/activity.js'
import { TrashBin, TrashCatalog } from '../src/host/trash.js'
import { exists, SerialQueue } from '../src/host/util.js'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

function bin(catalog: TrashCatalog): TrashBin {
  return new TrashBin({
    catalog,
    skills: { restoreTrash: async () => {} } as never,
    external: { restoreTrash: async () => {} } as never,
    mcp: { restoreTrash: async () => {} } as never,
    queue: new SerialQueue(),
    activity: new ActivityLog(),
  })
}

describe('TrashCatalog', () => {
  it('keeps records across a reload and permanently deletes a skill directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hub-trash-'))
    roots.push(root)
    const directory = join(root, 'trash')
    const catalog = new TrashCatalog(directory)
    const skillDir = join(directory, 'alpha-1')
    await mkdir(skillDir, { recursive: true })
    await writeFile(join(skillDir, 'SKILL.md'), 'name: alpha\n')
    const skill = await catalog.add({
      kind: 'skill',
      name: 'alpha',
      origin: 'DSH · User',
      agent: 'dsh',
      source: 'user-dsh',
      trashPath: skillDir,
      originalPath: join(root, 'skills', 'alpha'),
    })
    const mcp = await catalog.add({
      kind: 'mcp',
      name: 'github',
      origin: 'DeepSeek Harness',
      mode: 'row',
      rowId: 'ch-mcp-github',
      config: { command: 'npx' },
    })
    const reloaded = new TrashCatalog(directory)
    expect((await reloaded.list()).map(item => item.name).sort()).toEqual(['alpha', 'github'])

    await bin(reloaded).discard(skill.id)
    expect(await exists(skillDir)).toBe(false)
    expect((await reloaded.list()).map(item => item.id)).toEqual([mcp.id])
    expect(reloaded.problems()).toEqual([])
  })

  it('backs up a damaged index and starts empty', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hub-trash-'))
    roots.push(root)
    const directory = join(root, 'trash')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'index.json'), '{')
    const catalog = new TrashCatalog(directory)
    expect(await catalog.list()).toEqual([])
    expect(catalog.problems()[0]).toContain('回收站记录损坏')
    const backup = (await readdir(directory)).find(name => name.startsWith('index.json.corrupt-'))
    expect(backup).toBeTruthy()
    expect(await readFile(join(directory, backup as string), 'utf8')).toBe('{')
  })

  it('refuses to delete a path outside the recycle bin', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hub-trash-'))
    roots.push(root)
    const catalog = new TrashCatalog(join(root, 'trash'))
    const outside = join(root, 'keep')
    await mkdir(outside, { recursive: true })
    const record = await catalog.add({
      kind: 'skill',
      name: 'alpha',
      origin: 'DSH · User',
      agent: 'dsh',
      source: 'user-dsh',
      trashPath: outside,
      originalPath: join(root, 'skills', 'alpha'),
    })
    await expect(bin(catalog).discard(record.id)).rejects.toThrow(/不在回收站目录内/)
    expect(await exists(outside)).toBe(true)
    expect((await catalog.list()).map(item => item.id)).toEqual([record.id])
  })
})
