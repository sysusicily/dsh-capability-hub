/**
 * Presentation helpers shared by the cards, the sidebar and the drawer. None of
 * them invents data: an unknown tool count, update time or diagnostic is shown
 * as unknown rather than as a plausible-looking mock.
 */
import type { AgentId, AgentView, CapabilityItem, HubSnapshot } from '../shared/types.js'
import { STATUS_LABEL, STATUS_TONE } from '../shared/status.js'

/** Deterministic avatar colour from a display name, matching the prototype hash. */
export function colorFor(name: string): string {
  const colors = ['#3c6f8f', '#8a6a3d', '#5b6f9c', '#8a5377', '#467a63', '#a05a4e', '#6b6a92']
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0
  }
  return colors[hash % colors.length] ?? colors[0]!
}

/** First character shown by the avatar tile. */
export function initialOf(name: string): string {
  return (name.trim().charAt(0) || '?').toUpperCase()
}

/** Lookup map for the snapshot's agents. */
export function agentsById(snapshot: HubSnapshot | null): Map<AgentId, AgentView> {
  return new Map((snapshot?.agents ?? []).map(agent => [agent.id, agent]))
}

/** Short label for an agent chip. */
export function shortOf(agent: AgentView | undefined, id: AgentId): string {
  return agent?.short ?? id.slice(0, 3).toUpperCase()
}

/** Human status label. */
export function statusLabel(item: CapabilityItem): string {
  return STATUS_LABEL[item.status]
}

/** Badge tone class for a status. */
export function statusTone(item: CapabilityItem): string {
  return STATUS_TONE[item.status]
}

/** Whether the capability is present in DSH. */
export function inDsh(item: CapabilityItem): boolean {
  return item.installedScopes.includes('dsh')
}

/** The source line the meta row shows. */
export function sourceText(item: CapabilityItem): string {
  if (item.kind === 'skill') return item.sourceLabel || item.skill?.source || item.source
  return item.sourceLabel || item.source
}

/** The tool meta the card and overview show. */
export function toolText(item: CapabilityItem): string {
  if (item.kind !== 'mcp') return sourceText(item)
  if (!item.toolCountKnown) return '未探测'
  const count = item.toolCount ?? item.tools.length
  return `${count} 个工具`
}

/** The update time, or an em dash when a read-only source cannot report one. */
export function updatedText(item: CapabilityItem): string {
  if (item.updatedAt === undefined) return '—'
  const date = new Date(item.updatedAt)
  if (Number.isNaN(date.getTime())) return '—'
  const now = new Date()
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
  if (sameDay) return `今天 ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

/** The mono identifier under an MCP name. */
export function targetId(item: CapabilityItem): string {
  return item.managed.serverName ?? item.name
}

/** Whether an item has a real failure/pending diagnostic to show. */
export function diagnostic(item: CapabilityItem): string | undefined {
  return item.statusDetail ?? item.error?.message
}

/** Why a non-DSH chip is disabled. */
export const READ_ONLY_HINT = '只读，不会修改该 Agent 配置'

/** Why a non-DSH row cannot be toggled in the drawer. */
export const DSH_ONLY_HINT = 'capability-hub 只写入 DSH；其它 Agent 仅只读展示'
