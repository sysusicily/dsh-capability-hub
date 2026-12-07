/**
 * Status mapping from the MCP manager's runtime vocabulary to the page's
 * smaller one, plus the labels and badge classes the Client renders.
 */
import type { CapabilityStatus } from './types.js';
/** The shape `mcpManager.list()` reports; declared structurally to avoid a hard dependency. */
export type McpStatusLike = {
    state: 'closed';
    result?: unknown;
} | {
    state: 'waiting-credentials';
    lastError?: string;
} | {
    state: 'waiting-authorization';
    reason?: string;
    lastError?: string;
} | {
    state: 'connecting';
    attempt?: number;
} | {
    state: 'connected';
    toolCount: number;
} | {
    state: 'reconnecting';
    attempt?: number;
    nextRetryAtMs?: number;
    lastError?: string;
} | {
    state: 'disabled';
} | {
    state: 'failed';
    reason?: string;
    lastError?: string;
    result?: unknown;
};
/** The mapped status plus a real diagnostic. */
export interface MappedStatus {
    status: CapabilityStatus;
    detail?: string;
}
/**
 * Map one manager status.
 * @param status - manager status.
 * @returns the page status and, for failures, the manager's own diagnostic.
 */
export declare function mapMcpStatus(status: McpStatusLike | undefined): MappedStatus;
/**
 * The tool count a connected server reports.
 * @param status - manager status.
 * @returns the count, or undefined when unknown.
 */
export declare function toolCountOf(status: McpStatusLike | undefined): number | undefined;
/** Chinese label for a status, matching the prototype's vocabulary. */
export declare const STATUS_LABEL: Record<CapabilityStatus, string>;
/** Badge class for a status (`ok` / `warn` / `bad` / `off` / `info`). */
export declare const STATUS_TONE: Record<CapabilityStatus, 'ok' | 'warn' | 'bad' | 'off' | 'info' | ''>;
/**
 * Whether a status counts as a problem for the "需要处理" card.
 * @param status - capability status.
 * @returns true for failures and pending credentials/authorization.
 */
export declare function needsAttention(status: CapabilityStatus): boolean;
//# sourceMappingURL=status.d.ts.map