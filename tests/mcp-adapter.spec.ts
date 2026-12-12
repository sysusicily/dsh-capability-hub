/**
 * DSH MCP adapter tests. A small in-memory loader/config-editor/manager triple
 * stands in for Cordis so ownership, CRUD, credential placeholders, toggling,
 * restart, probing and read-only refusals are exercised without a profile.
 */
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { TrashBin, TrashCatalog } from '../src/host/trash.js'
import { DshMcpAdapter, MCP_ROW_MODULE, valueAtPath } from '../src/host/dsh-mcp.js'
import { ActivityLog } from '../src/host/activity.js'
import { SerialQueue } from '../src/host/util.js'
import { UndoRegistry } from '../src/host/undo.js'
import { SECRET_MASK } from '../src/shared/redact.js'

interface FakeEntry {
  options: { id: string; name: string; config: Record<string, unknown>; disabled?: boolean }
}

interface Fake {
  ctx: never
  entries: FakeEntry[]
  inserted: Set<string>
  managerServers: Record<string, Record<string, unknown>>
  views: Array<{ name: string; configured: boolean; status: unknown }>
  plugins: Array<{ patchId: string; entryId: string; enabled: boolean; fiberPhase?: string; diagnostic?: string }>
  tools: Array<{ name: string; description: string }>
  credentials: Set<string>
  credentialCalls: Array<[string, string]>
  restarts: string[]
  probes: Array<{ ok: boolean; toolNames?: string[]; durationMs: number; stage?: string; message?: string }>
  setEnabledCalls: Array<[string, boolean]>
  enabledResult: { application?: string; changed?: boolean; restartReason?: string; error?: { diagnostic: string } }
}

function make(trash?: TrashCatalog): { adapter: DshMcpAdapter; fake: Fake } {
  const fake: Fake = {
    ctx: undefined as never,
    entries: [],
    inserted: new Set(),
    managerServers: {},
    views: [],
    plugins: [],
    tools: [],
    credentials: new Set(),
    credentialCalls: [],
    restarts: [],
    probes: [],
    setEnabledCalls: [],
    enabledResult: { application: 'applied', changed: true },
  }
  const entryById = (id: string) => fake.entries.find(entry => entry.options.id === id)
  const ctx = {
    loader: { entries: () => fake.entries },
    configEditor: {
      entries: () => fake.entries,
      configuration: () => fake.entries
        .filter(entry => fake.inserted.has(entry.options.id))
        .map(entry => ({ inserted: true, entry })),
      insert: async ({ id, name, config }: { id: string; name: string; config: Record<string, unknown> }) => {
        fake.entries.push({ options: { id, name, config } })
        fake.inserted.add(id)
        fake.plugins.push({ patchId: id, entryId: `entry-${id}`, enabled: true, fiberPhase: 'active' })
      },
      editRow: async (entry: FakeEntry, update: () => Record<string, unknown>) => {
        entry.options.config = update()
      },
      remove: async (entry: FakeEntry) => {
        fake.entries = fake.entries.filter(candidate => candidate !== entry)
        fake.inserted.delete(entry.options.id)
        fake.plugins = fake.plugins.filter(plugin => plugin.patchId !== entry.options.id)
      },
    },
    pluginManager: {
      listPlugins: async () => fake.plugins.map(plugin => ({
        patchId: plugin.patchId,
        entryId: plugin.entryId,
        enabled: plugin.enabled,
        fiberPhase: plugin.fiberPhase,
        ...(plugin.diagnostic === undefined ? {} : { diagnostic: plugin.diagnostic }),
      })),
      setPluginEnabled: async (entryId: string, enabled: boolean) => {
        fake.setEnabledCalls.push([entryId, enabled])
        const plugin = fake.plugins.find(candidate => candidate.entryId === entryId)
        if (plugin !== undefined) plugin.enabled = enabled
        return fake.enabledResult
      },
    },
    mcpManager: {
      config: { servers: { get: () => fake.managerServers } },
      list: () => fake.views,
      restart: async (name: string) => { fake.restarts.push(name) },
      probe: async () => {
        const next = fake.probes.shift()
        if (next === undefined) throw new Error('no probe queued')
        return next
      },
    },
    tools: { getAll: () => fake.tools },
    credentials: {
      describe: async (ref: string) => ({ configured: fake.credentials.has(ref), writable: true }),
      set: async (ref: string, value: string) => {
        fake.credentials.add(ref)
        fake.credentialCalls.push([ref, value])
      },
    },
    get: (name: string) => (name === 'credentials' ? ctx.credentials : undefined),
  }
  fake.ctx = ctx as never
  const adapter = new DshMcpAdapter({
    ctx: ctx as never,
    queue: new SerialQueue(),
    undo: new UndoRegistry(),
    activity: new ActivityLog(),
    ...(trash === undefined ? {} : { trash }),
  })
  return { adapter, fake }
}

function addRow(fake: Fake, id: string, config: Record<string, unknown>, inserted = true): FakeEntry {
  const entry: FakeEntry = { options: { id, name: MCP_ROW_MODULE, config } }
  fake.entries.push(entry)
  if (inserted) {
    fake.inserted.add(id)
    fake.plugins.push({ patchId: id, entryId: `entry-${id}`, enabled: true, fiberPhase: 'active' })
  }
  return entry
}

const connected = (toolCount = 0) => ({ name: 'x', configured: true, status: { state: 'connected', toolCount } })

describe('DshMcpAdapter listing', () => {
  let adapter: DshMcpAdapter
  let fake: Fake

  beforeEach(() => {
    ({ adapter, fake } = make())
  })

  it('merges inserted rows, profile rows and inherited manager entries', async () => {
    addRow(fake, 'ch-mcp-github', {
      serverName: 'github', transport: 'stdio', command: 'npx', args: ['-y', 'server'],
      env: { GITHUB_TOKEN: 'ghp_plain' },
    })
    addRow(fake, 'bundle-row', { serverName: 'bundle', transport: 'streamable-http', url: 'https://b/mcp' }, false)
    fake.plugins.push({ patchId: 'bundle-row', entryId: 'entry-bundle', enabled: true, fiberPhase: 'active' })
    fake.managerServers = { inherited: { serverName: 'inherited', transport: 'stdio', command: 'mgr' } }
    fake.views = [
      { name: 'github', configured: true, status: { state: 'connected', toolCount: 2 } },
      { name: 'bundle', configured: true, status: { state: 'failed', lastError: 'boom' } },
      { name: 'orphan', configured: false, status: { state: 'disabled' } },
    ]
    fake.tools = [
      { name: 'mcp__github__search', description: 'search code' },
      { name: 'mcp__github__issues', description: 'list issues' },
      { name: 'mcp__other__x', description: 'other' },
    ]

    const result = await adapter.list()
    expect(result.items.map(item => item.name)).toEqual(['github', 'bundle', 'inherited'])
    const github = result.items[0]
    expect(github).toMatchObject({
      key: 'mcp:github',
      status: 'connected',
      toolCount: 2,
      toolCountKnown: true,
      source: 'user-dsh',
      sourceLabel: 'DSH · Profile Patch',
      managed: { canEdit: true, canToggle: true, canRestart: true, canRemove: true, serverName: 'github' },
    })
    expect(github?.tools.map(tool => tool.name)).toEqual(['search', 'issues'])
    expect(github?.redactedFields).toContain('env.GITHUB_TOKEN')
    expect(github?.config).toMatchObject({ env: { GITHUB_TOKEN: SECRET_MASK } })
    expect(github?.needsCredential).toBe(false)

    const bundle = result.items[1]
    expect(bundle).toMatchObject({
      status: 'failed',
      statusDetail: 'boom',
      source: 'profile-dsh',
      sourceLabel: 'DSH · Bundle',
      managed: { canEdit: false, canToggle: true, canRestart: true, canRemove: false, readOnlyReason: 'bundle-or-inherited' },
    })

    const inherited = result.items[2]
    expect(inherited).toMatchObject({
      source: 'dsh-config',
      sourceLabel: 'DSH · mcpManager.servers',
      managed: { canEdit: false, canToggle: false, canRestart: false, canRemove: false, readOnlyReason: 'manager-config' },
    })
    expect(result.warnings).toEqual(['MCP 服务「orphan」有未完成的清理记录，未生成能力项。'])
  })

  it('reports loader failures and stale placeholders without secrets', async () => {
    addRow(fake, 'ch-mcp-a', { serverName: 'a', transport: 'stdio', command: 'x', env: { TOKEN: '${credential:CH_A_TOKEN}' } })
    fake.plugins[0]!.fiberPhase = 'failed'
    fake.plugins[0]!.diagnostic = 'row crashed'
    const result = await adapter.list()
    expect(result.items[0]).toMatchObject({
      status: 'failed',
      statusDetail: 'row crashed',
      needsCredential: true,
      redactedFields: ['env.TOKEN'],
    })
  })

  it('returns names from rows, inherited config and runtime', async () => {
    addRow(fake, 'ch-mcp-a', { serverName: 'a', transport: 'stdio', command: 'x' })
    fake.managerServers = { b: { command: 'y' } }
    fake.views = [{ name: 'c', configured: true, status: { state: 'disabled' } }]
    expect([...(await adapter.names())].sort()).toEqual(['a', 'b', 'c'])
  })

  it('reports credential availability', () => {
    expect(adapter.credentialsAvailable).toBe(true)
  })
})

describe('DshMcpAdapter writes', () => {
  let adapter: DshMcpAdapter
  let fake: Fake

  beforeEach(() => {
    ({ adapter, fake } = make())
  })

  it('installs an inserted row and moves secrets into the credential store', async () => {
    const result = await adapter.install({
      name: 'github', transport: 'stdio', command: 'npx', args: ['-y', 'server'],
      env: { GITHUB_TOKEN: 'ghp_plain', PATH: '/usr/bin' },
    })
    expect(result.items[0]).toMatchObject({ name: 'github', ok: true })
    expect(result.undoToken).toBeDefined()
    const row = fake.entries[0]
    expect(row?.options.id).toBe('ch-mcp-github')
    expect(row?.options.config).toMatchObject({
      serverName: 'github',
      transport: 'stdio',
      env: { GITHUB_TOKEN: '${credential:CH_GITHUB_ENV_GITHUB_TOKEN}', PATH: '/usr/bin' },
    })
    expect(fake.credentialCalls).toEqual([['CH_GITHUB_ENV_GITHUB_TOKEN', 'ghp_plain']])
    expect(JSON.stringify(row?.options.config)).not.toContain('ghp_plain')

    const undo = await adapter.install({ name: 'second', transport: 'streamable-http', url: 'https://x/mcp' })
    expect(fake.entries).toHaveLength(2)
    const registry = new UndoRegistry()
    const fresh = new DshMcpAdapter({ ctx: fake.ctx, queue: new SerialQueue(), undo: registry, activity: new ActivityLog() })
    const installed = await fresh.install({ name: 'third', transport: 'stdio', command: 'x' })
    await expect(registry.undo(installed.undoToken as string)).resolves.toBe('undone')
    expect(fake.entries.some(entry => entry.options.config.serverName === 'third')).toBe(false)
    expect(undo.items[0]?.ok).toBe(true)
  })

  it('refuses duplicate names and malformed drafts', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x' })
    await expect(adapter.install({ name: 'GitHub', transport: 'stdio', command: 'y' })).rejects.toThrow(/已存在/)
    await expect(adapter.install({ name: 'bad name', transport: 'stdio', command: 'x' })).rejects.toThrow(/字母/)
    await expect(adapter.install({ name: 'x', transport: 'stdio' })).rejects.toThrow(/command/)
  })

  it('refuses secret writes when the credentials service is absent', async () => {
    const { adapter: noCreds, fake: bare } = make()
    const ctx = bare.ctx as unknown as { credentials?: unknown; get: (name: string) => unknown }
    delete ctx.credentials
    ctx.get = () => undefined
    await expect(noCreds.install({
      name: 'github', transport: 'stdio', command: 'x', env: { TOKEN: 'plain' },
    })).rejects.toThrow(/凭据服务/)
    expect(bare.entries).toEqual([])
  })

  it('builds a masked draft and updates a row without leaking plaintext', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x', env: { TOKEN: 'plain' } })
    const draft = await adapter.draft('github')
    expect(draft).toMatchObject({
      name: 'github',
      transport: 'stdio',
      credentialFields: ['env.TOKEN'],
      hasStoredSecrets: false,
    })
    expect(draft.config).toMatchObject({ env: { TOKEN: '${credential:CH_GITHUB_ENV_TOKEN}' } })
    expect(JSON.stringify(draft)).not.toContain('plain')

    const update = await adapter.update('github', {
      name: 'github', transport: 'stdio', command: 'y', env: { TOKEN: SECRET_MASK },
    })
    expect(update.ok).toBe(true)
    expect(fake.entries[0]?.options.config).toMatchObject({
      command: 'y', env: { TOKEN: '${credential:CH_GITHUB_ENV_TOKEN}' },
    })
    await expect(adapter.update('github', { name: 'other', transport: 'stdio', command: 'x' })).rejects.toThrow(/不可修改/)
  })

  it('removes only inserted rows and offers undo', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x' })
    const result = await adapter.remove('github')
    expect(result.ok).toBe(true)
    expect(fake.entries).toHaveLength(0)

    addRow(fake, 'bundle-row', { serverName: 'bundle', transport: 'stdio', command: 'x' }, false)
    await expect(adapter.remove('bundle')).rejects.toThrow(/只能启停或重启/)
    await expect(adapter.remove('missing')).rejects.toThrow(/未找到/)

    const registry = new UndoRegistry()
    const fresh = new DshMcpAdapter({ ctx: fake.ctx, queue: new SerialQueue(), undo: registry, activity: new ActivityLog() })
    await fresh.install({ name: 'third', transport: 'stdio', command: 'x' })
    const removed = await fresh.remove('third')
    await registry.undo(removed.undoToken as string)
    expect(fake.entries.some(entry => entry.options.config.serverName === 'third')).toBe(true)
  })

  it('restores a removed MCP server from the recycle bin', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'hub-mcp-trash-'))
    const trash = new TrashCatalog(directory)
    const { adapter: local, fake: localFake } = make(trash)
    await local.install({ name: 'github', transport: 'stdio', command: 'npx' })
    await local.remove('github')
    expect(localFake.entries.some(entry => entry.options.config.serverName === 'github')).toBe(false)
    const listed = await trash.list()
    expect(listed.map(item => item.name)).toEqual(['github'])
    const bin = new TrashBin({
      catalog: trash,
      skills: { restoreTrash: async () => { throw new Error('skill') } } as never,
      external: { restoreTrash: async () => { throw new Error('external') } } as never,
      mcp: local,
      queue: new SerialQueue(),
      activity: new ActivityLog(),
    })
    await bin.restore(listed[0]!.id)
    expect(localFake.entries.some(entry => entry.options.config.serverName === 'github')).toBe(true)
    expect(await trash.list()).toEqual([])
  })

  it('refuses edits to rows owned by the profile', async () => {
    addRow(fake, 'bundle-row', { serverName: 'bundle', transport: 'stdio', command: 'x' }, false)
    await expect(adapter.remove('bundle')).rejects.toThrow(/read-only|只能启停/)
    await expect(adapter.update('bundle', { name: 'bundle', transport: 'stdio', command: 'y' })).rejects.toThrow(/只能启停/)
    await expect(adapter.draft('bundle')).rejects.toThrow(/只能启停/)
  })

  it('toggles through the plugin manager and reports the application outcome', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x' })
    fake.enabledResult = { application: 'restart-required', changed: true, restartReason: 'loader restart' }
    const result = await adapter.setEnabled('github', false)
    expect(fake.setEnabledCalls).toEqual([['entry-ch-mcp-github', false]])
    expect(result).toMatchObject({
      ok: true,
      application: 'restart-required',
      restartReason: 'loader restart',
    })
    expect(result.undoToken).toBeDefined()

    fake.enabledResult = { application: 'failed', changed: false, error: { diagnostic: 'nope' } }
    await expect(adapter.setEnabled('github', true)).rejects.toThrow(/nope/)
  })

  it('refuses toggles for unaddressable rows', async () => {
    addRow(fake, 'orphan', { serverName: 'orphan', transport: 'stdio', command: 'x' })
    fake.plugins = []
    await expect(adapter.setEnabled('orphan', false)).rejects.toThrow(/不可寻址/)
    await expect(adapter.setEnabled('missing', false)).rejects.toThrow(/未找到/)
  })

  it('restarts through the manager and surfaces failures', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x' })
    const result = await adapter.restart('github')
    expect(result.ok).toBe(true)
    expect(fake.restarts).toEqual(['github'])
    await expect(adapter.restart('missing')).rejects.toThrow(/未找到/)

    addRow(fake, 'orphan', { serverName: 'orphan', transport: 'stdio', command: 'x' })
    fake.plugins = []
    await expect(adapter.restart('orphan')).rejects.toThrow(/不可寻址/)
  })

  it('keeps an auth-scheme prefix and stores only the token', async () => {
    await adapter.install({
      name: 'remote', transport: 'streamable-http', url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer sk-abc123' },
    })
    expect(fake.credentialCalls).toEqual([['CH_REMOTE_HEADERS_AUTHORIZATION', 'sk-abc123']])
    expect(fake.entries[0]?.options.config).toMatchObject({
      headers: { Authorization: 'Bearer ${credential:CH_REMOTE_HEADERS_AUTHORIZATION}' },
    })
    const draft = await adapter.draft('remote')
    expect(draft.config).toMatchObject({
      headers: { Authorization: 'Bearer ${credential:CH_REMOTE_HEADERS_AUTHORIZATION}' },
    })
    expect(JSON.stringify(draft)).not.toContain('sk-abc123')
  })

  it('probes with real tool names and classifies failures', async () => {
    await adapter.install({ name: 'github', transport: 'stdio', command: 'x' })
    fake.tools = [{ name: 'mcp__github__search', description: 'search' }]
    fake.probes.push({ ok: true, toolNames: ['search', 'unknown'], durationMs: 12 })
    const success = await adapter.probe('github')
    expect(success).toMatchObject({ ok: true, toolCount: 2, durationMs: 12 })
    expect(success.tools).toEqual([
      { name: 'search', description: 'search' },
      { name: 'unknown', description: '' },
    ])

    fake.probes.push({ ok: false, durationMs: 30, stage: 'handshake', message: 'refused' })
    const failure = await adapter.probe('github')
    expect(failure).toMatchObject({
      ok: false,
      toolCount: 0,
      durationMs: 30,
      error: { stage: 'handshake', message: 'refused' },
    })

    fake.probes.push(Promise.reject(new Error('network')) as never)
    const thrown = await adapter.probe('github')
    expect(thrown.ok).toBe(false)
    expect(thrown.error?.message).toContain('network')
  })
})

describe('DshMcpAdapter on DSH 0.2.2 dictionary hosts', () => {
  interface LegacyEntry {
    options: { id: string; name: string; config: Record<string, unknown> }
  }

  function makeLegacy(): { adapter: DshMcpAdapter; fake: Fake; entry: LegacyEntry } {
    const entry: LegacyEntry = {
      options: { id: 'mcp-manager', name: '@deepseek-ai/dsh-mcp-manager', config: { servers: {} } },
    }
    const { adapter, fake } = make()
    const editor = (fake.ctx as unknown as { configEditor: Record<string, unknown> }).configEditor
    delete editor.insert
    delete editor.editRow
    delete editor.remove
    editor.entries = () => [entry]
    editor.configuration = () => [{
      entry,
      inherited: {},
      override: entry.options.config,
      inserted: false,
    }]
    editor.edit = async (
      target: LegacyEntry,
      change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      target.options.config = change(target.options.config, {})
      const written = target.options.config.servers
      fake.managerServers = written !== null && typeof written === 'object' && !Array.isArray(written)
        ? { ...fake.managerServers, ...(written as Record<string, Record<string, unknown>>) }
        : {}
    }
    ;(fake.ctx as unknown as { loader: { entries: () => LegacyEntry[] } }).loader = { entries: () => [entry] }
    return { adapter, fake, entry }
  }

  it('lists profile servers as editable and inherited servers as read-only', async () => {
    const { adapter, fake, entry } = makeLegacy()
    entry.options.config = {
      servers: {
        github: { transport: 'stdio', command: 'npx', env: { TOKEN: 'plain' } },
      },
    }
    fake.managerServers = {
      github: { transport: 'stdio', command: 'npx', env: { TOKEN: 'plain' } },
      inherited: { transport: 'stdio', command: 'mgr' },
    }
    fake.views = [{ name: 'github', configured: true, status: { state: 'connected', toolCount: 1 } }]
    const result = await adapter.list()
    expect(result.items.map(item => item.name)).toEqual(['github', 'inherited'])
    expect(result.items[0]).toMatchObject({
      source: 'user-dsh',
      managed: { canEdit: true, canToggle: true, canRestart: true, canRemove: true },
    })
    expect(result.items[0]?.config).toMatchObject({ env: { TOKEN: SECRET_MASK } })
    expect(result.items[1]).toMatchObject({
      source: 'dsh-config',
      managed: { canEdit: false, canRemove: false, readOnlyReason: 'manager-config' },
    })
  })

  it('installs, updates, toggles and removes a dictionary entry without server rows', async () => {
    const { adapter, fake, entry } = makeLegacy()
    const installed = await adapter.install({
      name: 'github', transport: 'stdio', command: 'npx', env: { TOKEN: 'plain' },
    })
    const servers = () => entry.options.config.servers as Record<string, Record<string, unknown>>
    expect(servers().github).toMatchObject({
      transport: 'stdio',
      command: 'npx',
      env: { TOKEN: '${credential:CH_GITHUB_ENV_TOKEN}' },
    })
    expect(servers().github).not.toHaveProperty('serverName')
    expect(fake.entries).toEqual([])
    expect(fake.setEnabledCalls).toEqual([])
    expect(fake.credentialCalls).toEqual([['CH_GITHUB_ENV_TOKEN', 'plain']])

    const updated = await adapter.update('github', {
      name: 'github', transport: 'stdio', command: 'node', env: { TOKEN: SECRET_MASK },
    })
    expect(updated.ok).toBe(true)
    expect(servers().github).toMatchObject({ command: 'node', env: { TOKEN: '${credential:CH_GITHUB_ENV_TOKEN}' } })

    const toggled = await adapter.setEnabled('github', false)
    expect(toggled).toMatchObject({ ok: true, application: 'applied' })
    expect(servers().github?.enabled).toBe(false)
    expect(fake.setEnabledCalls).toEqual([])

    const restarted = await adapter.restart('github')
    expect(restarted.ok).toBe(true)
    expect(fake.restarts).toEqual(['github'])

    const removed = await adapter.remove('github')
    expect(removed.ok).toBe(true)
    expect(servers().github).toBeUndefined()
    expect(installed.undoToken).toBeDefined()
  })

  it('refuses inherited dictionary servers and a missing manager row', async () => {
    const { adapter, fake } = makeLegacy()
    fake.managerServers = { inherited: { transport: 'stdio', command: 'mgr' } }
    await expect(adapter.remove('inherited')).rejects.toThrow(/mcpManager\.servers/)
    await expect(adapter.install({ name: 'inherited', transport: 'stdio', command: 'x' })).rejects.toThrow(/已存在/)

    const bare = makeLegacy()
    ;(bare.fake.ctx as unknown as { configEditor: { entries: () => never[] } }).configEditor.entries = () => []
    ;(bare.fake.ctx as unknown as { loader: { entries: () => never[] } }).loader.entries = () => []
    await expect(bare.adapter.install({ name: 'github', transport: 'stdio', command: 'x' })).rejects.toThrow(/未找到 MCP 管理器/)
  })
})

describe('helpers', () => {
  it('reads nested config paths', () => {
    const config = { env: { TOKEN: 'x' }, args: ['a', 'b'] }
    expect(valueAtPath(config, 'env.TOKEN')).toBe('x')
    expect(valueAtPath(config, 'args[1]')).toBe('b')
    expect(valueAtPath(config, 'env.MISSING')).toBeUndefined()
    expect(valueAtPath(config, 'env.MISSING.deep')).toBeUndefined()
  })
})
