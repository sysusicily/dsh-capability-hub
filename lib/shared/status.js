/**
 * Map one manager status.
 * @param status - manager status.
 * @returns the page status and, for failures, the manager's own diagnostic.
 */
export function mapMcpStatus(status) {
    if (status === undefined)
        return { status: 'disabled' };
    switch (status.state) {
        case 'connected':
            return { status: 'connected' };
        case 'connecting':
            return { status: 'connecting' };
        case 'reconnecting':
            return { status: 'reconnecting', ...(status.lastError === undefined ? {} : { detail: status.lastError }) };
        case 'waiting-credentials':
            return { status: 'waiting-credential', ...(status.lastError === undefined ? {} : { detail: status.lastError }) };
        case 'waiting-authorization':
            return { status: 'waiting-auth', ...(status.lastError === undefined ? {} : { detail: status.lastError }) };
        case 'disabled':
            return { status: 'disabled' };
        case 'closed':
            return { status: 'failed', detail: '连接已关闭' };
        case 'failed':
            return { status: 'failed', ...(status.lastError === undefined ? {} : { detail: status.lastError }) };
        default:
            return { status: 'disabled' };
    }
}
/**
 * The tool count a connected server reports.
 * @param status - manager status.
 * @returns the count, or undefined when unknown.
 */
export function toolCountOf(status) {
    return status?.state === 'connected' ? status.toolCount : undefined;
}
/** Chinese label for a status, matching the prototype's vocabulary. */
export const STATUS_LABEL = {
    connected: '已连接',
    connecting: '连接中',
    reconnecting: '重连中',
    'waiting-auth': '待授权',
    'waiting-credential': '待凭据',
    failed: '连接失败',
    disabled: '已停用',
    enabled: '已启用',
    configured: '已配置',
};
/** Badge class for a status (`ok` / `warn` / `bad` / `off` / `info`). */
export const STATUS_TONE = {
    connected: 'ok',
    connecting: 'info',
    reconnecting: 'warn',
    'waiting-auth': 'warn',
    'waiting-credential': 'warn',
    failed: 'bad',
    disabled: 'off',
    enabled: 'ok',
    configured: 'info',
};
/**
 * Whether a status counts as a problem for the "需要处理" card.
 * @param status - capability status.
 * @returns true for failures and pending credentials/authorization.
 */
export function needsAttention(status) {
    return status === 'failed' || status === 'waiting-auth' || status === 'waiting-credential';
}
//# sourceMappingURL=status.js.map