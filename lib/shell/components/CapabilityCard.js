import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DEFAULT_FILTER } from '../../shared/filter.js';
import { Icon } from '../icons.js';
import { Avatar, CatalogMark, ScopeChips, StatusBadge } from './common.js';
import { canUninstall, DSH_ONLY_HINT, inDsh, skillPathsFor, targetId, toolText, uninstallBlockedReason, viewSourceText } from '../view.js';
/** Stop a nested control from opening the drawer. */
function isolate(action) {
    return (event) => {
        event.preventDefault();
        event.stopPropagation();
        action();
    };
}
/**
 * One item.
 * @param props - item, agent views and actions.
 * @returns the card.
 */
export function CapabilityCard({ item, agents, store, bridgeMissing, compact = false, pending = false, filter = DEFAULT_FILTER }) {
    const byId = new Map(agents.map(agent => [agent.id, agent]));
    const owner = byId.get(item.owner);
    const skill = item.kind === 'skill';
    const installed = inDsh(item);
    const sourceLine = skill ? viewSourceText(item, filter) : toolText(item);
    const showCatalog = skill && skillPathsFor(item, filter).every(place => place.agent === 'dsh');
    const on = item.status !== 'disabled';
    const canToggle = installed && item.managed.canToggle;
    const canRestart = item.kind === 'mcp' && item.managed.canRestart;
    const canRemove = canUninstall(item);
    const open = () => store.openItem(item.key);
    const readonlyReason = item.managed.readOnlyReason ?? DSH_ONLY_HINT;
    const description = item.description.length > 0 ? item.description : '暂无描述';
    const showDescription = !compact || (item.description.length > 0 && item.description !== '未提供描述');
    return (_jsxs("article", { className: compact ? 'ch-card ch-compact' : 'ch-card', role: "button", tabIndex: 0, "aria-label": `查看 ${item.name} 详情`, onClick: open, onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                open();
            }
        }, children: [_jsx(Avatar, { name: item.name, skill: skill }), _jsxs("div", { className: "ch-card-body", children: [_jsxs("div", { className: "ch-card-title", children: [_jsx("h3", { children: item.name }), _jsx(StatusBadge, { item: item }), compact ? _jsx("span", { className: "ch-badge", children: skill ? sourceLine : item.sourceLabel }) : skill ? (_jsx("span", { className: "ch-badge ch-brand", children: "Skill" })) : (_jsx("span", { className: "ch-badge", children: item.transport === 'streamable-http' ? 'HTTP' : 'stdio' })), owner !== undefined && item.owner !== 'dsh' ? (_jsxs("span", { className: "ch-origin", children: [_jsx("i", { className: "ch-dot", style: { '--ch-agent': owner.color } }), owner.short] })) : null] }), showDescription ? _jsx("p", { className: "ch-card-desc", children: description }) : null, showCatalog ? _jsx(CatalogMark, { item: item }) : null, compact ? null : (_jsxs("div", { className: "ch-meta", children: [_jsxs("span", { children: [_jsx(Icon, { name: skill ? 'folder' : 'bolt' }), sourceLine] }), skill ? null : _jsx("span", { className: "ch-mono", children: targetId(item) })] }))] }), _jsxs("div", { className: "ch-card-right", children: [compact ? null : _jsx(ScopeChips, { item: item, agents: agents, store: store, busy: pending }), bridgeMissing ? (installed
                        ? _jsx("span", { className: "ch-badge ch-ok", children: "\u5DF2\u540C\u6B65\u5230 DSH" })
                        : (_jsx("button", { type: "button", className: "ch-btn ch-sm ch-primary", disabled: pending, "aria-busy": pending, onClick: isolate(() => { void store.installKey(item.key); }), children: pending ? '引入中…' : '引入' }))) : (_jsxs("div", { className: "ch-card-actions", children: [_jsx("button", { type: "button", role: "switch", "aria-checked": on && installed, "aria-label": `${on && installed ? '停用' : '启用'} ${item.name}`, className: on && installed ? 'ch-switch on' : 'ch-switch', disabled: !canToggle, title: !installed ? DSH_ONLY_HINT : canToggle ? undefined : `来源只读：${readonlyReason}`, onClick: isolate(() => { void store.toggle(item.key); }) }), skill ? null : (_jsx("button", { type: "button", className: "ch-mini", title: canRestart ? '重启连接' : `只读：${readonlyReason}`, "aria-label": `重启 ${item.name}`, disabled: !canRestart, onClick: isolate(() => { void store.restart(item); }), children: _jsx(Icon, { name: "refresh" }) })), _jsx("button", { type: "button", className: "ch-mini ch-danger", title: canRemove ? '卸载' : uninstallBlockedReason(item), "aria-label": `卸载 ${item.name}`, disabled: !canRemove, onClick: isolate(() => store.openUninstall(item.key)), children: _jsx(Icon, { name: "trash" }) })] }))] })] }));
}
//# sourceMappingURL=CapabilityCard.js.map