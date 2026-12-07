/**
 * Status mapping from the MCP manager's runtime vocabulary to the page's
 * smaller one, plus the labels and badge classes the Client renders.
 */
import type { CapabilityStatus } from './types.js'

/** The shape `mcpManager.list()` reports; declared structurally to avoid a hard dependency. */
export type McpStatusLike =
  | { state: 'closed'; result?: unknown }
  | { state: 'waiting-credentials'; lastError?: string }
  | { state: 'waiting-authorization'; reason?: string; lastError?: string }
  | { state: 'connecting'; attempt?: number }
  | { state: 'connected'; toolCount: number }
  | { state: 'reconnecting'; attempt?: number; nextRetryAtMs?: number; lastError?: string }
  | { state: 'disabled' }
  | { state: 'failed'; reason?: string; lastError?: string; result?: unknown }

/** The mapped status plus a real diagnostic. */
export interface MappedStatus {
  status: CapabilityStatus
  detail?: string
}

/**
 * Map one manager status.
 * @param status - manager status.
 * @returns the page status and, for failures, the manager's own diagnostic.
 */
export function mapMcpStatus(status: McpStatusLike | undefined): MappedStatus {
  if (status === undefined) return { status: 'disabled' }
  switch (status.state) {
    case 'connected':
      return { status: 'connected' }
    case 'connecting':
      return { status: 'connecting' }
    case 'reconnecting':
      return { status: 'reconnecting', ...(status.lastError === undefined ? {} : { detail: status.lastError }) }
    case 'waiting-credentials':
      return { status: 'waiting-credential', ...(status.lastError === undefined ? {} : { detail: status.lastError }) }
    case 'waiting-authorization':
      return { status: 'waiting-auth', ...(status.lastError === undefined ? {} : { detail: status.lastError }) }
    case 'disabled':
      return { status: 'disabled' }
    case 'closed':
      return { status: 'failed', detail: '连接已关闭' }
    case 'failed':
      return { status: 'failed', ...(status.lastError === undefined ? {} : { detail: status.lastError }) }
    default:
      return { status: 'disabled' }
  }
}

/**
 * The tool count a connected server reports.
 * @param status - manager status.
 * @returns the count, or undefined when unknown.
 */
export function toolCountOf(status: McpStatusLike | undefined): number | undefined {
  return status?.state === 'connected' ? status.toolCount : undefined
}

/** Chinese label for a status, matching the prototype's vocabulary. */
export const STATUS_LABEL: Record<CapabilityStatus, string> = {
  connected: '已连接',
  connecting: '连接中',
  reconnecting: '重连中',
  'waiting-auth': '待授权',
  'waiting-credential': '待凭据',
  failed: '连接失败',
  disabled: '已停用',
  enabled: '已启用',
  configured: '已配置',
}

/** Badge class for a status (`ok` / `warn` / `bad` / `off` / `info`). */
export const STATUS_TONE: Record<CapabilityStatus, 'ok' | 'warn' | 'bad' | 'off' | 'info' | ''> = {
  connected: 'ok',
  connecting: 'info',
  reconnecting: 'warn',
  'waiting-auth': 'warn',
  'waiting-credential': 'warn',
  failed: 'bad',
  disabled: 'off',
  enabled: 'ok',
  configured: 'info',
}

/**
 * Whether a status counts as a problem for the "需要处理" card.
 * @param status - capability status.
 * @returns true for failures and pending credentials/authorization.
 */
export function needsAttention(status: CapabilityStatus): boolean {
  return status === 'failed' || status === 'waiting-auth' || status === 'waiting-credential'
}
