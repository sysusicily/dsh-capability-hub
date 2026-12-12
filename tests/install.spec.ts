/**
 * Install pipelines: pasted previews are masked and one-shot, bulk results keep
 * partial failures, duplicate names are skipped, catalog entries resolve inside
 * the package, and every batch exposes a reverse-order undo.
 */
import { describe, expect, it, vi } from 'vitest'
import { InstallCoordinator } from '../src/host/install.js'
import { SerialQueue } from '../src/host/util.js'
import { UndoRegistry } from '../src/host/undo.js'
import type { DshMcpAdapter } from '../src/host/dsh-mcp.js'
import type { DshSkillsAdapter } from '../src/host/dsh-skills.js'
import type { ExternalScanner } from '../src/host/interop/scan.js'
import type { ExternalScan } from '../src/host/interop/scan.js'
import type { McpDraftInput, SkillInstallInput } from '../src/shared/types.js'

interface Harness {
  coordinator: InstallCoordinator
  undo: UndoRegistry
  installed: McpDraftInput[]
  skills: SkillInstallInput[]
  names: Set<string>
  skillNames: Set<string>
  scan: ExternalScan
  failMcp?: (draft: McpDraftInput) => string | undefined
}

function harness(): Harness {
  const state: Harness = {
    coordinator: undefined as never,
    undo: new UndoRegistry(),
    installed: [],
    skills: [],
    names: new Set(),
    skillNames: new Set(),
    scan: { mcp: [], skills: [], available: {}, warnings: [] },
  }
  const mcp = {
    names: async () => new Set(state.names),
    install: async (input: McpDraftInput) => {
      const failure = state.failMcp?.(input)
      if (failure !== undefined) throw new Error(failure)
      if (state.names.has(input.name)) throw new Error('duplicate')
      state.names.add(input.name)
      state.installed.push(input)
      const undoToken = state.undo.register(async () => { state.names.delete(input.name) })
      return { items: [{ key: `mcp:${input.name}`, name: input.name, ok: true }], undoToken }
    },
  }
  const skills = {
    names: async () => new Set(state.skillNames),
    install: async (input: SkillInstallInput) => {
      const name = input.name ?? ''
      state.skillNames.add(name)
      state.skills.push(input)
      const undoToken = state.undo.register(async () => { state.skillNames.delete(name) })
      return { items: [{ key: `skill:${name}`, name, ok: true }], undoToken }
    },
  }
  const scanner = { scan: async () => state.scan }
  state.coordinator = new InstallCoordinator({
    queue: new SerialQueue(),
    undo: state.undo,
    mcp: mcp as unknown as DshMcpAdapter,
    skills: skills as unknown as DshSkillsAdapter,
    scanner: scanner as unknown as ExternalScanner,
  })
  return state
}

describe('pasted MCP configuration', () => {
  it('returns a masked one-shot preview', async () => {
    const state = harness()
    const preview = await state.coordinator.parseMcpConfig(JSON.stringify({
      mcpServers: {
        github: {
          command: 'npx',
          args: ['-y', 'server'],
          env: { GITHUB_TOKEN: 'ghp_plain' },
        },
        remote: { url: 'https://user:pass@example.com/mcp?token=abc' },
      },
    }))
    expect(preview.items).toHaveLength(2)
    expect(preview.token).toMatch(/^paste-/)
    expect(preview.items[0]).toMatchObject({
      name: 'github', transport: 'stdio', exists: false, needsCredential: true,
    })
    expect(preview.items[0]?.redactedFields).toContain('env.GITHUB_TOKEN')
    expect(JSON.stringify(preview)).not.toContain('ghp_plain')
    expect(JSON.stringify(preview)).not.toContain('pass')
    expect(JSON.stringify(preview)).not.toContain('token=abc')
  })

  it('accepts TOML and warns about duplicate entries', async () => {
    const state = harness()
    const preview = await state.coordinator.parseMcpConfig(`
[mcp_servers.fetch]
command = "uvx"

[mcp_servers.Fetch]
command = "uvx"
`)
    expect(preview.items).toHaveLength(1)
    expect(preview.warnings.some(warning => warning.includes('重复'))).toBe(true)
  })

  it('rejects empty, non-string and oversized input, and previews serverless text as empty', async () => {
    const state = harness()
    await expect(state.coordinator.parseMcpConfig('')).rejects.toThrow(/为空/)
    await expect(state.coordinator.parseMcpConfig(1)).rejects.toThrow(/字符串/)
    await expect(state.coordinator.parseMcpConfig('x'.repeat(1024 * 1024 + 1))).rejects.toThrow(/1MB/)
    const empty = await state.coordinator.parseMcpConfig('{"other":1}')
    expect(empty.items).toEqual([])
    expect(empty.token).toBe('')
    expect(empty.warnings[0]).toMatch(/没有识别到/)
    await expect(state.coordinator.parseMcpConfig('{ broken')).rejects.toThrow(/JSON/)
  })

  it('installs selected items and consumes the token once', async () => {
    const state = harness()
    const preview = await state.coordinator.parseMcpConfig(JSON.stringify({
      mcpServers: { one: { command: 'x' }, two: { command: 'y' } },
    }))
    const result = await state.coordinator.installParsed(preview.token, [1, 0, 1, 99])
    expect(result.items.map(item => item.name)).toEqual(['one', 'two', ''])
    expect(result.items.slice(0, 2).every(item => item.ok)).toBe(true)
    expect(result.items[2]?.error).toMatch(/索引/)
    expect(state.installed.map(draft => draft.name)).toEqual(['one', 'two'])
    expect(result.undoToken).toBeDefined()
    await expect(state.coordinator.installParsed(preview.token, [0])).rejects.toThrow(/过期/)
  })

  it('expires tokens after ten minutes', async () => {
    const state = harness()
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
      const preview = await state.coordinator.parseMcpConfig('{"mcpServers":{"one":{"command":"x"}}}')
      vi.setSystemTime(new Date('2026-01-01T00:11:00Z'))
      await expect(state.coordinator.installParsed(preview.token, [0])).rejects.toThrow(/过期/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('skips existing names and keeps partial failures', async () => {
    const state = harness()
    state.names.add('already')
    state.failMcp = draft => (draft.name === 'broken' ? 'boom' : undefined)
    const preview = await state.coordinator.parseMcpConfig(JSON.stringify({
      mcpServers: { already: { command: 'x' }, broken: { command: 'y' }, good: { command: 'z' } },
    }))
    const result = await state.coordinator.installParsed(preview.token, [0, 1, 2])
    expect(result.items.map(item => [item.name, item.ok, item.skipped === true])).toEqual([
      ['already', false, true],
      ['broken', false, false],
      ['good', true, false],
    ])
    expect(result.undoToken).toBeDefined()
  })

  it('does not install when every selected item is skipped', async () => {
    const state = harness()
    state.names.add('one')
    const preview = await state.coordinator.parseMcpConfig('{"mcpServers":{"one":{"command":"x"}}}')
    const result = await state.coordinator.installParsed(preview.token, [0])
    expect(result.items[0]).toMatchObject({ ok: false, skipped: true })
    expect(result.undoToken).toBeUndefined()
  })

  it('rejects malformed token and indices', async () => {
    const state = harness()
    await expect(state.coordinator.installParsed(1, [0])).rejects.toThrow(/token/)
    await expect(state.coordinator.installParsed('t', '0')).rejects.toThrow(/indices/)
    await expect(state.coordinator.installParsed('t', [])).rejects.toThrow(/至少选择/)
    await expect(state.coordinator.installParsed('missing', [0])).rejects.toThrow(/过期/)
  })

  it('undoes a composite in reverse order', async () => {
    const state = harness()
    const order: string[] = []
    const undoTokens: string[] = []
    state.names = new Set()
    const coordinator = new InstallCoordinator({
      queue: new SerialQueue(),
      undo: state.undo,
      mcp: {
        names: async () => new Set(state.names),
        install: async (input: McpDraftInput) => {
          state.names.add(input.name)
          const token = state.undo.register(async () => {
            order.push(input.name)
            state.names.delete(input.name)
          })
          undoTokens.push(token)
          return { items: [{ key: `mcp:${input.name}`, name: input.name, ok: true }], undoToken: token }
        },
      } as unknown as DshMcpAdapter,
      skills: { names: async () => new Set(), install: async () => ({ items: [] }) } as unknown as DshSkillsAdapter,
      scanner: { scan: async () => state.scan } as unknown as ExternalScanner,
    })
    const preview = await coordinator.parseMcpConfig('{"mcpServers":{"a":{"command":"x"},"b":{"command":"y"}}}')
    const result = await coordinator.installParsed(preview.token, [0, 1])
    expect(result.undoToken).toBeDefined()
    await expect(state.undo.undo(result.undoToken as string)).resolves.toBe('undone')
    expect(order).toEqual(['b', 'a'])
    await expect(state.undo.undo(undoTokens[0] as string)).resolves.toBe('unknown')
  })
})

describe('SerialQueue', () => {
  it('runs a nested task before the outer one finishes, then the next caller', async () => {
    const queue = new SerialQueue()
    const order: string[] = []
    const first = queue.run(async () => {
      order.push('outer-start')
      await queue.run(async () => {
        order.push('nested')
      })
      order.push('outer-end')
    })
    const second = queue.run(async () => {
      order.push('next')
    })
    await Promise.race([
      Promise.all([first, second]),
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error('queue hung')), 1000)
      }),
    ])
    expect(order).toEqual(['outer-start', 'nested', 'outer-end', 'next'])
  })
})

describe('cross-agent import', () => {
  it('imports MCP and skill sources by key', async () => {
    const state = harness()
    state.scan = {
      mcp: [{
        agent: 'claude',
        file: '/claude.json',
        server: { name: 'github', transport: 'stdio', command: 'npx', env: { TOKEN: 'plain' } },
      }],
      skills: [{
        agent: 'cursor',
        skill: {
          // The scanner reports the instruction file; the installer copies its directory.
          name: 'review', description: 'd', path: '/skills/review/SKILL.md', source: 'directory',
          modelInvocable: true, userInvocable: false, bodyExcerpt: '', mtime: 1, root: '/skills',
        },
      }],
      available: { claude: true, cursor: true },
      warnings: [],
    }
    const result = await state.coordinator.importCapabilities(['mcp:github', 'skill:review'], 'dsh')
    expect(result).toMatchObject({ requested: 2, installed: 2, skipped: 0, failed: 0 })
    expect(state.installed[0]).toMatchObject({ name: 'github', command: 'npx' })
    expect(state.skills[0]).toMatchObject({
      name: 'review', source: { kind: 'directory', value: '/skills/review' },
    })
    expect(result.undoToken).toBeDefined()
  })

  it('reports skipped duplicates, missing sources and invalid keys', async () => {
    const state = harness()
    state.names.add('github')
    state.scan = {
      mcp: [{ agent: 'claude', file: '/c', server: { name: 'github', transport: 'stdio', command: 'x' } }],
      skills: [],
      available: {},
      warnings: [],
    }
    const result = await state.coordinator.importCapabilities(
      ['mcp:github', 'mcp:missing', 'skill:none', 'bad-key', 'other:x'],
      'dsh',
    )
    expect(result.items.map(item => [item.key, item.ok, item.skipped === true])).toEqual([
      ['mcp:github', false, true],
      ['mcp:missing', false, false],
      ['skill:none', false, false],
      ['bad-key', false, false],
      ['other:x', false, false],
    ])
  })

  it('refuses a non-DSH target and an empty list', async () => {
    const state = harness()
    await expect(state.coordinator.importCapabilities(['mcp:a'], 'claude')).rejects.toThrow(/DSH/)
    await expect(state.coordinator.importCapabilities([], 'dsh')).rejects.toThrow(/至少选择/)
  })

  it('finishes an import when install takes the same queue', async () => {
    const queue = new SerialQueue()
    const undo = new UndoRegistry()
    const installed: string[] = []
    const coordinator = new InstallCoordinator({
      queue,
      undo,
      mcp: {
        names: async () => new Set<string>(),
        install: (input: McpDraftInput) => queue.run(async () => {
          installed.push(input.name)
          return { items: [{ key: `mcp:${input.name}`, name: input.name, ok: true }] }
        }),
      } as unknown as DshMcpAdapter,
      skills: {
        names: async () => new Set<string>(),
        install: (input: SkillInstallInput) => queue.run(async () => {
          installed.push(input.name ?? '')
          return { items: [{ key: `skill:${input.name ?? ''}`, name: input.name ?? '', ok: true }] }
        }),
      } as unknown as DshSkillsAdapter,
      scanner: {
        scan: async () => ({
          mcp: [{ agent: 'cursor', file: '/c', server: { name: 'linear', transport: 'stdio', command: 'npx' } }],
          skills: [{
            agent: 'cursor',
            skill: {
              name: 'review', description: 'd', path: '/skills/review/SKILL.md', source: 'directory',
              modelInvocable: true, userInvocable: true, bodyExcerpt: '', mtime: 1, root: '/skills',
            },
          }],
          available: { cursor: true },
          warnings: [],
        }),
      } as unknown as ExternalScanner,
    })
    const result = await Promise.race([
      coordinator.importCapabilities(['mcp:linear', 'skill:review'], 'dsh'),
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error('import hung on the shared queue')), 1000)
      }),
    ])
    expect(result).toMatchObject({ requested: 2, installed: 2, failed: 0 })
    expect(installed).toEqual(['linear', 'review'])
  })
})

describe('local catalog', () => {
  it('lists bundled MCP servers and skills without internal fields', async () => {
    const state = harness()
    const catalog = await state.coordinator.listCatalog()
    expect(catalog.length).toBeGreaterThanOrEqual(7)
    expect(catalog.find(entry => entry.name === 'github')).toBeUndefined()
    expect(catalog.find(entry => entry.name === 'sequential-thinking')).toMatchObject({
      kind: 'mcp', transport: 'stdio',
    })
    expect(catalog.find(entry => entry.name === 'skill-authoring')).toMatchObject({ kind: 'skill' })
    expect(Object.keys(catalog[0] ?? {})).not.toContain('command')
    expect(Object.keys(catalog[0] ?? {})).not.toContain('args')
  })

  it('installs selected catalog entries', async () => {
    const state = harness()
    const result = await state.coordinator.installCatalog(['memory', 'skill-authoring'])
    expect(result).toMatchObject({ requested: 2, installed: 2, skipped: 0, failed: 0 })
    expect(state.installed[0]).toMatchObject({ name: 'memory', command: 'npx' })
    expect(state.skills[0]?.name).toBe('skill-authoring')
    expect(state.skills[0]?.source.kind).toBe('directory')
  })

  it('skips installed entries, unknown names and missing sources', async () => {
    const state = harness()
    state.names.add('memory')
    state.skillNames.add('skill-authoring')
    const result = await state.coordinator.installCatalog(['memory', 'skill-authoring', 'ghost', 'context7'])
    expect(result.items[0]).toMatchObject({ ok: false, skipped: true })
    expect(result.items[1]).toMatchObject({ ok: false, skipped: true })
    expect(result.items[2]).toMatchObject({ ok: false })
    expect(result.items[3]).toMatchObject({ ok: true })
  })

  it('refuses an empty catalog selection', async () => {
    const state = harness()
    await expect(state.coordinator.installCatalog([])).rejects.toThrow(/至少选择/)
  })

  it('drops tokens on dispose', async () => {
    const state = harness()
    const preview = await state.coordinator.parseMcpConfig('{"mcpServers":{"one":{"command":"x"}}}')
    state.coordinator.dispose()
    await expect(state.coordinator.installParsed(preview.token, [0])).rejects.toThrow(/过期/)
  })
})
