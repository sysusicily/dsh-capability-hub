// @vitest-environment happy-dom
/**
 * Page-level client tests: the mounted page renders the snapshot, the
 * ⌘/Ctrl+K shortcut focuses search, Escape closes the drawer, the export
 * button writes a masked JSON blob, and the install dialog opens.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapabilityHubPage, fittedDrawerWidth } from '../src/shell/App.js'
import type { HubApi } from '../src/shell/api.js'
import type { AgentView, CapabilityItem, HubSnapshot } from '../src/shared/types.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const dsh: AgentView = {
  id: 'dsh', name: 'DeepSeek Harness', short: 'DSH', color: '#0e6b60', sub: '当前 profile',
  root: 'cordis.patch.yml', writable: true, available: true,
}

function item(): CapabilityItem {
  return {
    key: 'mcp:github',
    kind: 'mcp',
    name: 'GitHub',
    description: 'GitHub MCP server',
    status: 'connected',
    source: 'user-dsh',
    sourceLabel: 'DSH · Profile Patch',
    owner: 'dsh',
    target: 'npx server',
    transport: 'stdio',
    tools: [],
    toolCount: 0,
    toolCountKnown: true,
    redactedFields: [],
    needsCredential: false,
    installedScopes: ['dsh'],
    managed: { canEdit: true, canToggle: true, canRestart: true, canRemove: true },
  }
}

function snapshot(items: CapabilityItem[]): HubSnapshot {
  return {
    revision: 'r1',
    generatedAt: 1,
    agents: [dsh],
    items,
    activity: [],
    trash: [],
    bridgeMissingCount: 0,
    warnings: [],
    credentialsAvailable: true,
  }
}

/** A HubApi whose watch stream stays open, like the real Remote. */
function fakeApi(value: HubSnapshot): HubApi {
  return {
    snapshot: async () => value,
    watch() {
      const iterator = (async function* stream() {
        yield value
        await new Promise<void>(() => {})
      })()
      return Object.assign(iterator, { dispose: () => {} })
    },
    refresh: async () => {},
  } as unknown as HubApi
}

describe('fittedDrawerWidth', () => {
  it('grows the panel up to the main column and keeps the 468px floor', () => {
    expect(fittedDrawerWidth(1736, 2800)).toBe(1040)
    expect(fittedDrawerWidth(1956, 2800)).toBe(820)
    expect(fittedDrawerWidth(1736, 1920)).toBe(468)
    expect(fittedDrawerWidth(0, 2800)).toBe(468)
  })
})

describe('CapabilityHubPage', () => {
  /** Mount the page and switch to the MCP tab, since Skill is the default tab. */
  async function renderMcpPage(value: HubSnapshot) {
    const view = render(<CapabilityHubPage api={fakeApi(value)} />)
    fireEvent.click(await screen.findByRole('button', { name: 'MCP' }))
    return view
  }

  it('renders the snapshot, stats and cards', async () => {
    await renderMcpPage(snapshot([item()]))
    expect((await screen.findAllByText('GitHub')).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'DSH 能力' })).toBeTruthy()
    expect(screen.getByText('MCP 服务器')).toBeTruthy()
    expect(screen.getByRole('button', { name: /导出 JSON/ })).toBeTruthy()
  })

  it('shows the empty state when no item matches', async () => {
    render(<CapabilityHubPage api={fakeApi(snapshot([]))} />)
    expect(await screen.findByText('没有匹配的能力')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }))
    expect(await screen.findByText('没有匹配的能力')).toBeTruthy()
  })

  it('focuses search on ⌘/Ctrl+K and closes the drawer on Escape', async () => {
    await renderMcpPage(snapshot([item()]))
    fireEvent.click(await screen.findByRole('button', { name: '查看 GitHub 详情' }))
    expect((await screen.findByRole('dialog', { name: '能力详情' })).getAttribute('aria-hidden')).toBe('false')

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      // A hidden element has no accessible name, so query the drawer node itself.
      expect(document.querySelector('.ch-drawer')?.getAttribute('aria-hidden')).toBe('true')
    })

    fireEvent.keyDown(document, { key: 'k', metaKey: true })
    expect(document.activeElement).toBe(screen.getByLabelText('搜索'))
  })

  it('exports the visible items as a masked JSON blob', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock')
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await renderMcpPage(snapshot([item()]))
    fireEvent.click(await screen.findByRole('button', { name: /导出 JSON/ }))
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalled()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock')
    expect(await screen.findByText(/已导出 1 项配置/)).toBeTruthy()
  })

  it('previews three skills per category and expands that category alone', async () => {
    const skill = (name: string, source = 'user-dsh'): CapabilityItem => ({
      ...item(),
      key: `skill:${name}`,
      kind: 'skill',
      name,
      description: `${name} skill`,
      status: 'enabled',
      source,
      sourceLabel: source === 'user-agents' ? 'AGENTS · User' : 'DSH · User',
      skill: { modelInvocable: true, userInvocable: true, source },
      ...(source === 'user-agents' ? { target: `/Users/soso/.agents/skills/${name}/SKILL.md` } : {}),
    })
    const quiet: CapabilityItem = {
      ...skill('quiet'),
      description: 'user only',
      skill: { modelInvocable: false, userInvocable: true, source: 'user-dsh' },
    }
    const agent = ['review', 'pdf', 'notes', 'lint'].map(name => skill(name))
    const global = ['shared', 'alpha', 'beta', 'gamma'].map(name => skill(name, 'user-agents'))
    render(<CapabilityHubPage api={fakeApi(snapshot([...agent, quiet, ...global]))} />)

    const catalog = await screen.findByRole('region', { name: '有效技能' })
    const own = screen.getByRole('region', { name: '本 Agent 的 Skill' })
    const library = screen.getByRole('region', { name: '全局 Skill' })
    const cards = (region: HTMLElement): HTMLElement[] => within(region).getAllByRole('button', { name: /查看 .+ 详情/ })

    expect(cards(catalog)).toHaveLength(3)
    expect(cards(own)).toHaveLength(3)
    expect(cards(library)).toHaveLength(3)
    expect(within(catalog).queryByRole('button', { name: '查看 gamma 详情' })).toBeNull()
    expect(within(own).queryByText('模型不可调用')).toBeNull()

    fireEvent.click(within(catalog).getByRole('button', { name: /更多/ }))
    expect(cards(catalog).length).toBeGreaterThan(3)
    expect(within(catalog).getAllByRole('button', { name: '收起' })).toHaveLength(2)
    expect(within(catalog).getByRole('button', { name: '查看 gamma 详情' })).toBeTruthy()
    expect(cards(own)).toHaveLength(3)
    expect(cards(library)).toHaveLength(3)

    fireEvent.click(within(catalog).getAllByRole('button', { name: '收起' })[0]!)
    expect(cards(catalog)).toHaveLength(3)

    fireEvent.click(within(own).getByRole('button', { name: /更多/ }))
    expect(within(own).getByText('模型不可调用')).toBeTruthy()
    expect(within(own).getByText(/disable-model-invocation/)).toBeTruthy()
    expect(cards(library)).toHaveLength(3)

    fireEvent.change(screen.getByLabelText('搜索'), { target: { value: 'gamma' } })
    await waitFor(() => {
      expect(within(library).getByRole('button', { name: '查看 gamma 详情' })).toBeTruthy()
    })
  })

  it('opens the install dialog from the page header', async () => {
    render(<CapabilityHubPage api={fakeApi(snapshot([item()]))} />)
    fireEvent.click(await screen.findByRole('button', { name: '安装能力' }))
    expect(await screen.findByRole('dialog', { name: '安装能力' })).toBeTruthy()
  })
})
