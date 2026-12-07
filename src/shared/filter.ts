/**
 * View filtering, sorting and statistics. The Client calls these pure functions
 * so every rule is testable without a browser.
 */
import { needsAttention, STATUS_LABEL } from './status.js'
import type { AgentId, CapabilityItem, CapabilityKind, CapabilityStatus } from './types.js'

/** Which of the three sidebar views is open. */
export type ScopeView = 'dsh' | 'other' | 'bridge'

/** The bridge sub-filter; only meaningful in the `bridge` view. */
export type BridgeMode = 'missing' | 'both' | 'dshonly'

/** Everything that narrows the visible list. */
export interface ViewFilter {
  scope: ScopeView
  agent: AgentId | 'all'
  bridge: BridgeMode
  type: CapabilityKind | 'all'
  status: CapabilityStatus | 'all'
  query: string
  sort: 'default' | 'name' | 'status'
}

/** One statistics card. */
export interface StatCard {
  label: string
  value: number | string
  sub: string
  tone: '' | 'good' | 'warn'
}

/** Default filter state used by the page. */
export const DEFAULT_FILTER: ViewFilter = {
  scope: 'dsh',
  agent: 'all',
  bridge: 'missing',
  type: 'all',
  status: 'all',
  query: '',
  sort: 'default',
}

/**
 * Whether an item is installed outside DSH.
 * @param item - capability.
 * @returns true when at least one non-DSH agent installs it.
 */
export function installedExternally(item: CapabilityItem): boolean {
  return item.installedScopes.some(scope => scope !== 'dsh')
}

/**
 * Whether an item belongs to the open view.
 * @param item - capability.
 * @param view - scope and sub-filter.
 * @returns true when the item belongs.
 */
export function inScope(item: CapabilityItem, view: Pick<ViewFilter, 'scope' | 'agent' | 'bridge'>): boolean {
  const inDsh = item.installedScopes.includes('dsh')
  const external = installedExternally(item)
  if (view.scope === 'dsh') return inDsh
  if (view.scope === 'other') {
    if (!external) return false
    return view.agent === 'all' || item.installedScopes.includes(view.agent)
  }
  if (view.bridge === 'missing') return !inDsh && external
  if (view.bridge === 'both') return inDsh && external
  return inDsh && !external
}

/**
 * Count external capabilities DSH does not have.
 * @param items - every capability.
 * @returns the "待引入" count.
 */
export function bridgeMissingCount(items: CapabilityItem[]): number {
  return items.filter(item => !item.installedScopes.includes('dsh') && installedExternally(item)).length
}

function haystack(item: CapabilityItem): string {
  return [
    item.name,
    item.key,
    item.description,
    item.source,
    item.sourceLabel,
    item.target,
    ...item.tools.map(tool => `${tool.name} ${tool.description}`),
  ].join(' ').toLowerCase()
}

/**
 * Apply the type, status and keyword filters, then sort.
 * @param items - every capability.
 * @param filter - current view state.
 * @returns the items the list should render.
 */
export function visibleItems(items: CapabilityItem[], filter: ViewFilter): CapabilityItem[] {
  const query = filter.query.trim().toLowerCase()
  const found = items.filter((item) => {
    if (!inScope(item, filter)) return false
    if (filter.type !== 'all' && item.kind !== filter.type) return false
    if (filter.status !== 'all' && item.status !== filter.status) return false
    if (query.length > 0 && !haystack(item).includes(query)) return false
    return true
  })
  if (filter.sort === 'name') {
    found.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  } else if (filter.sort === 'status') {
    found.sort((a, b) => STATUS_LABEL[a.status].localeCompare(STATUS_LABEL[b.status], 'zh-CN'))
  }
  return found
}

/**
 * The status options offered for a type filter.
 * @param type - current type filter.
 * @returns status values and their labels, starting with "all".
 */
export function statusOptions(type: CapabilityKind | 'all'): Array<{ value: CapabilityStatus | 'all'; label: string }> {
  if (type === 'skill') {
    return [
      { value: 'all', label: '全部状态' },
      { value: 'enabled', label: '已启用' },
      { value: 'disabled', label: '已停用' },
    ]
  }
  if (type === 'mcp') {
    return [
      { value: 'all', label: '全部状态' },
      { value: 'connected', label: '已连接' },
      { value: 'waiting-auth', label: '待授权' },
      { value: 'failed', label: '连接失败' },
      { value: 'disabled', label: '已停用' },
    ]
  }
  return [
    { value: 'all', label: '全部状态' },
    { value: 'connected', label: '已连接' },
    { value: 'waiting-auth', label: '待授权' },
    { value: 'failed', label: '连接失败' },
    { value: 'disabled', label: '已停用' },
    { value: 'enabled', label: '已启用' },
  ]
}

/**
 * Build the four statistics cards for the open view.
 * @param items - every capability.
 * @param view - scope and sub-filter.
 * @returns four cards in prototype order.
 */
export function statsFor(items: CapabilityItem[], view: Pick<ViewFilter, 'scope' | 'agent' | 'bridge'>): StatCard[] {
  const scoped = items.filter(item => inScope(item, view))
  const mcp = scoped.filter(item => item.kind === 'mcp')
  const skills = scoped.filter(item => item.kind === 'skill')
  const tools = mcp.reduce((total, item) => total + (item.toolCount ?? item.tools.length), 0)
  const connected = mcp.filter(item => item.status === 'connected').length
  const enabled = skills.filter(item => item.status === 'enabled').length
  const attention = scoped.filter(item => needsAttention(item.status)).length

  if (view.scope === 'dsh') {
    return [
      { label: 'MCP 服务器', value: mcp.length, sub: `共 ${tools} 个工具可用`, tone: '' },
      {
        label: '连接正常',
        value: connected,
        sub: `${mcp.length === 0 ? 0 : Math.round(connected / mcp.length * 100)}% 的 MCP 已握手`,
        tone: connected === mcp.length ? 'good' : 'warn',
      },
      { label: 'Skill', value: skills.length, sub: `${enabled} 个已启用`, tone: '' },
      {
        label: '需要处理',
        value: attention,
        sub: attention === 0 ? '全部正常' : attention === 1 ? '1 项待处理' : '多项待处理',
        tone: attention === 0 ? 'good' : 'warn',
      },
    ]
  }

  const external = scoped.filter(item => item.status === 'configured').length
  const missing = scoped.filter(item => !item.installedScopes.includes('dsh')).length
  return [
    { label: 'MCP 服务器', value: mcp.length, sub: `共 ${tools} 个工具已配置`, tone: '' },
    { label: '已配置', value: external, sub: '只读来源，不探测进程', tone: 'good' },
    { label: 'Skill', value: skills.length, sub: `${enabled} 个可调用`, tone: '' },
    {
      label: '待引入',
      value: missing,
      sub: missing === 0 ? '没有待引入的项' : missing === 1 ? '1 项可引入' : '多项可引入',
      tone: missing === 0 ? 'good' : 'warn',
    },
  ]
}
