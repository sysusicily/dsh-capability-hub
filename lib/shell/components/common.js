import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Icon } from '../icons.js';
import { colorFor, initialOf, READ_ONLY_HINT, statusLabel, statusTone } from '../view.js';
/** The deterministic square/tile avatar. */
export function Avatar({ name, skill }) {
    return (_jsx("div", { className: skill ? 'ch-avatar ch-skill' : 'ch-avatar', style: { '--ch-av': colorFor(name) }, "aria-hidden": "true", children: initialOf(name) }));
}
/** Status chip with the prototype's dot. */
export function StatusBadge({ item }) {
    const tone = statusTone(item);
    return (_jsxs("span", { className: tone.length > 0 ? `ch-badge ch-${tone}` : 'ch-badge', children: [_jsx("b", {}), statusLabel(item)] }));
}
/** The DSH + third-party installation chips. */
export function ScopeChips({ item, agents, store, disabled }) {
    const stop = (event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    return (_jsx("div", { className: "ch-scopeline", title: "\u5B89\u88C5\u8303\u56F4", children: agents.map((agent) => {
            const installed = item.installedScopes.includes(agent.id);
            const writable = agent.id === 'dsh' && agent.writable && !(disabled ?? false);
            const tooltip = !agent.writable
                ? READ_ONLY_HINT
                : installed
                    ? `从 ${agent.name} 卸载`
                    : `安装到 ${agent.name}`;
            return (_jsx("button", { type: "button", className: installed ? 'ch-chip on' : 'ch-chip add', style: installed ? undefined : { '--ch-agent': agent.color }, disabled: !writable, title: tooltip, "aria-label": tooltip, onClick: (event) => {
                    stop(event);
                    if (!writable)
                        return;
                    if (installed)
                        store.openUninstall(item.key);
                    else
                        void store.installKey(item.key);
                }, children: installed ? agent.short : '+' }, agent.id));
        }) }));
}
/** One titled block inside the drawer. */
export function Section({ title, children }) {
    return (_jsxs("div", { className: "ch-section", children: [_jsx("h4", { children: title }), children] }));
}
/** Copy-to-clipboard button used by the drawer. */
export function CopyButton({ text, label = '复制' }) {
    return (_jsxs("button", { type: "button", className: "ch-btn ch-sm", onClick: () => {
            void navigator.clipboard?.writeText(text).catch(() => { });
        }, children: [_jsx(Icon, { name: "copy" }), label] }));
}
//# sourceMappingURL=common.js.map