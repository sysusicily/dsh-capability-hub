import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * The four dialogs: install (paste/discover/skill/catalog), uninstall
 * confirmation, activity log and integration notes. A closed dialog stays
 * mounted for its 180ms exit transition.
 */
import { useEffect, useMemo, useRef, useState, } from 'react';
import { capabilityReach } from '../../shared/filter.js';
import { isSkillArchiveName, MAX_SKILL_ARCHIVE_BYTES, SKILL_ARCHIVE_EXTENSIONS } from '../../shared/limits.js';
import { Icon } from '../icons.js';
import { useFocusTrap, usePresence } from '../hooks.js';
import { errorText, INSTALL_TABS } from '../store.js';
import { colorFor, DSH_ONLY_HINT, inDsh, initialOf, uninstallTarget } from '../view.js';
/** Copy hint per install tab. */
const HINTS = {
    paste: '仅本机写入，不会上传配置',
    discover: '只复制配置结构，凭据使用占位符',
    skill: '安装到 $DSH_HOME/skills/<name>，失败会清理临时目录',
    catalog: '内置索引随包发布，不访问网络',
};
const TAB_LABELS = {
    paste: '粘贴配置',
    skill: '本地 / 压缩包',
    discover: '本机发现',
    catalog: '内置索引',
};
/** Human-readable upload size. */
function formatBytes(bytes) {
    if (bytes >= 1024 * 1024)
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
/** Read one browser File as standard base64, in chunks to stay off the call stack. */
async function fileToBase64(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(binary);
}
/** The fixed target picker. */
function TargetPicker() {
    return (_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }, children: [_jsx("span", { className: "ch-muted", style: { fontSize: 12.5 }, children: "\u5B89\u88C5\u5230" }), _jsx("select", { className: "ch-select2", style: { width: 'auto', minWidth: 230 }, value: "dsh", disabled: true, "aria-label": "\u5B89\u88C5\u76EE\u6807\uFF08\u56FA\u5B9A\u4E3A DeepSeek Harness\uFF09", title: DSH_ONLY_HINT, children: _jsx("option", { value: "dsh", children: "DeepSeek Harness\uFF08\u552F\u4E00\u53EF\u5199\u76EE\u6807\uFF09" }) }), _jsx("span", { className: "ch-faint", style: { fontSize: 11.5 }, children: DSH_ONLY_HINT })] }));
}
/** Install dialog with all four sources. State stays inside the dialog. */
function InstallDialog({ state, store }) {
    const kind = state.installKind;
    const tab = state.installTab;
    const only = state.modal?.kind === 'install' ? state.modal.only : undefined;
    const [busy, setBusy] = useState(false);
    // Paste tab.
    const [text, setText] = useState('');
    const [preview, setPreview] = useState(null);
    const [checked, setChecked] = useState(new Set());
    const [parseError, setParseError] = useState(null);
    const [parsing, setParsing] = useState(false);
    // Skill tab.
    const [skillName, setSkillName] = useState('');
    const [skillPath, setSkillPath] = useState('');
    const [skillMode, setSkillMode] = useState('path');
    const [skillError, setSkillError] = useState(null);
    const [archive, setArchive] = useState(null);
    const [dragging, setDragging] = useState(false);
    const archiveInput = useRef(null);
    // Catalog tab.
    const [catalog, setCatalog] = useState(null);
    const [catalogError, setCatalogError] = useState(null);
    useEffect(() => {
        if (text.trim().length === 0) {
            setPreview(null);
            setParseError(null);
            setParsing(false);
            return;
        }
        let active = true;
        setParsing(true);
        const timer = setTimeout(() => {
            void store.parseMcpConfig(text).then((value) => {
                if (!active)
                    return;
                setPreview(value);
                setParseError(null);
                setChecked(new Set(value.items.map((_item, index) => index)));
                setParsing(false);
            }, (error) => {
                if (!active)
                    return;
                setPreview(null);
                setParseError(errorText(error));
                setParsing(false);
            });
        }, 300);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [text, store]);
    const discovered = useMemo(() => {
        const items = (state.snapshot?.items ?? []).filter(item => (!inDsh(item) && item.kind === kind && (only === undefined || item.key === only)));
        const agents = new Map((state.snapshot?.agents ?? []).map(agent => [agent.id, agent]));
        return { items, agents };
    }, [state.snapshot, only, kind]);
    const catalogItems = useMemo(() => catalog?.filter(entry => entry.kind === kind) ?? null, [catalog, kind]);
    const kindLabel = kind === 'mcp' ? 'MCP' : 'Skill';
    useEffect(() => {
        if (tab !== 'catalog' || catalog !== null)
            return;
        let active = true;
        void store.listCatalog().then((value) => { if (active)
            setCatalog(value); }, (error) => { if (active)
            setCatalogError(errorText(error)); });
        return () => { active = false; };
    }, [tab, catalog, store]);
    const sample = `{
  "mcpServers": {
    "browser-use": { "command": "npx", "args": ["-y", "@browser-use/mcp"] },
    "docs": { "url": "https://example.com/mcp" }
  }
}`;
    const submitPaste = () => {
        if (preview === null) {
            store.toast('请先粘贴并解析配置', 'error');
            return;
        }
        if (checked.size === 0) {
            store.toast('请先勾选至少一项配置', 'error');
            return;
        }
        setBusy(true);
        void store.installParsed(preview.token, [...checked].sort((a, b) => a - b)).finally(() => setBusy(false));
    };
    const chooseArchive = (file) => {
        if (!isSkillArchiveName(file.name)) {
            store.toast(`仅支持 ${SKILL_ARCHIVE_EXTENSIONS.join(' / ')} 压缩包`, 'error');
            return;
        }
        if (file.size > MAX_SKILL_ARCHIVE_BYTES) {
            store.toast(`压缩包超过 ${formatBytes(MAX_SKILL_ARCHIVE_BYTES)}`, 'error');
            return;
        }
        setArchive(file);
        setSkillError(null);
    };
    const submitSkill = () => {
        const name = skillName.trim();
        if (name.length > 0 && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
            store.toast('技能名称需为 kebab-case，例如 pdf-reader；也可以留空', 'error');
            return;
        }
        const named = name.length === 0 ? {} : { name };
        // The toast fades after a few seconds; keep the failure in the dialog until the input changes.
        const failed = (error) => { setSkillError(errorText(error)); };
        setSkillError(null);
        if (skillMode === 'archive') {
            if (archive === null) {
                store.toast('请先选择压缩包', 'error');
                return;
            }
            setBusy(true);
            void fileToBase64(archive)
                .then(data => store.installSkillArchive({ ...named, fileName: archive.name, data }), (error) => {
                store.toast(`读取压缩包失败：${errorText(error)}`, 'error');
                throw error;
            })
                .catch(failed)
                .finally(() => setBusy(false));
            return;
        }
        const value = skillPath.trim();
        if (value.length === 0) {
            store.toast('请填写目录、SKILL.md 或 Git 地址', 'error');
            return;
        }
        const kind = /^(https?:\/\/|ssh:\/\/|git@[^:]+:)/i.test(value)
            ? 'git'
            : value.endsWith('.md') ? 'file' : 'directory';
        setBusy(true);
        void store.installSkill({ ...named, source: { kind, value } }).catch(failed).finally(() => setBusy(false));
    };
    const submit = () => {
        if (tab === 'paste')
            submitPaste();
        else if (tab === 'discover') {
            if (discovered.items.length === 0) {
                store.toast(`没有可引入的 ${kindLabel}`, 'error');
                return;
            }
            setBusy(true);
            void store.installAll(discovered.items.map(item => item.key)).finally(() => setBusy(false));
        }
        else if (tab === 'skill')
            submitSkill();
        else
            store.closeModal();
    };
    const primaryDisabled = tab === 'paste'
        ? preview === null || checked.size === 0 || parsing || busy
        : tab === 'discover'
            ? discovered.items.length === 0 || busy
            : tab === 'catalog' ? busy : busy;
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-modal-head", children: [_jsx("h2", { children: "\u5B89\u88C5\u80FD\u529B" }), _jsx("p", { children: "\u53EA\u5199\u5165 DeepSeek Harness\uFF1B\u5176\u5B83 Agent \u4EC5\u53EA\u8BFB\u5C55\u793A\u3002" }), _jsxs("div", { className: "ch-seg", role: "group", "aria-label": "\u5B89\u88C5\u7C7B\u578B", style: { marginTop: 12 }, children: [_jsxs("button", { type: "button", "aria-pressed": kind === 'skill', className: kind === 'skill' ? 'active' : '', disabled: only !== undefined && kind !== 'skill', onClick: () => store.setInstallKind('skill'), children: [_jsx(Icon, { name: "spark" }), "Skill"] }), _jsxs("button", { type: "button", "aria-pressed": kind === 'mcp', className: kind === 'mcp' ? 'active' : '', disabled: only !== undefined && kind !== 'mcp', onClick: () => store.setInstallKind('mcp'), children: [_jsx(Icon, { name: "terminal" }), "MCP"] })] }), _jsx("div", { className: "ch-tabs", role: "tablist", children: INSTALL_TABS[kind].map(value => (_jsx("button", { type: "button", role: "tab", "aria-selected": tab === value, className: tab === value ? 'active' : '', onClick: () => store.setInstallTab(value), children: TAB_LABELS[value] }, value))) })] }), _jsxs("div", { className: "ch-modal-body", children: [_jsx(TargetPicker, {}), tab === 'paste' ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-format-note", children: ["\u652F\u6301 ", _jsx("code", { children: "mcpServers" }), "\u3001", _jsx("code", { children: "servers" }), "\u3001", _jsx("code", { children: "mcp" }), " / ", _jsx("code", { children: "mcp.servers" }), "\u3001 Codex / Grok \u7684 ", _jsx("code", { children: "mcp_servers" }), "\uFF08TOML\uFF09\uFF0C\u4EE5\u53CA ", _jsx("code", { children: "httpUrl" }), "\u3002\u51ED\u636E\u5B57\u6BB5\u81EA\u52A8\u63A9\u7801\u3002"] }), _jsxs("label", { className: "ch-field", children: [_jsx("span", { children: "\u7C98\u8D34 MCP \u914D\u7F6E" }), _jsx("textarea", { className: "ch-textarea", "data-ch-autofocus": true, value: text, placeholder: '{ "mcpServers": { "my-server": { "command": "npx", "args": ["-y", "pkg"] } } }', onChange: (event) => setText(event.target.value) })] }), _jsxs("div", { className: "ch-linkline", children: [_jsx("button", { type: "button", className: "ch-textbtn", onClick: () => setText(sample), children: "\u586B\u5165\u793A\u4F8B" }), _jsx("span", { children: "\u00B7 \u81EA\u52A8\u8BC6\u522B\u683C\u5F0F\u4E0E\u591A\u4E2A\u670D\u52A1\u5668" })] }), parseError !== null ? (_jsxs("div", { className: "ch-errorbar", children: [_jsx(Icon, { name: "alert" }), parseError] })) : null, _jsxs("div", { className: "ch-preview", children: [_jsxs("div", { className: "ch-ph", children: [_jsx("span", { children: "\u89E3\u6790\u9884\u89C8" }), _jsx("span", { children: parsing ? '解析中…' : `${preview?.items.length ?? 0} 项` })] }), preview === null ? (_jsx("div", { className: "ch-pick ch-faint", children: "\u7C98\u8D34\u914D\u7F6E\u540E\uFF0C\u8FD9\u91CC\u4F1A\u5217\u51FA\u8BC6\u522B\u5230\u7684\u670D\u52A1\u5668\u3002" })) : preview.items.length === 0 ? (_jsx("div", { className: "ch-pick ch-faint", children: "\u672A\u8BC6\u522B\u5230 MCP \u914D\u7F6E\u3002\u8BF7\u68C0\u67E5\u683C\u5F0F\u540E\u91CD\u65B0\u7C98\u8D34\u3002" })) : preview.items.map((item, index) => (_jsxs("label", { className: "ch-pick", children: [_jsx("input", { type: "checkbox", checked: checked.has(index), onChange: (event) => {
                                                    setChecked((current) => {
                                                        const next = new Set(current);
                                                        if (event.target.checked)
                                                            next.add(index);
                                                        else
                                                            next.delete(index);
                                                        return next;
                                                    });
                                                } }), _jsx("span", { className: "ch-pname", children: item.name }), item.exists ? _jsx("span", { className: "ch-badge ch-off", children: "\u5DF2\u5B58\u5728" }) : null, item.needsCredential ? _jsx("span", { className: "ch-badge ch-warn", children: "\u9700\u8981\u51ED\u636E" }) : null, _jsx("span", { className: "ch-badge", children: item.transport === 'stdio' ? 'stdio' : 'HTTP' }), _jsx("span", { className: "ch-pmeta ch-mono", children: item.target })] }, `${item.name}-${index}`)))] }), preview !== null && preview.warnings.length > 0 ? (_jsx("div", { className: "ch-format-note", style: { marginTop: 10 }, children: preview.warnings.map(warning => _jsx("div", { children: warning }, warning)) })) : null] })) : null, tab === 'discover' ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-format-note", children: [only !== undefined
                                        ? '仅搬运所选能力。'
                                        : kind === 'mcp'
                                            ? '扫描本机各 Agent 的 MCP 配置，列出 DSH 尚未安装的服务器。重复项已折叠。'
                                            : '扫描本机各 Agent 的 Skill 目录，列出 DSH 尚未安装的技能。重复项已折叠。', kind === 'mcp' ? '凭据使用占位符，不复制明文。' : ''] }), discovered.items.length === 0 ? (_jsxs("div", { className: "ch-empty", style: { padding: 30 }, children: [_jsx("div", { className: "ch-em-ico", children: _jsx(Icon, { name: "search" }) }), _jsxs("h3", { children: ["\u6CA1\u6709\u53EF\u5F15\u5165\u7684 ", kindLabel] }), _jsxs("p", { children: ["\u5176\u5B83 Agent \u4E2D\u7684 ", kindLabel, " \u90FD\u5DF2\u7ECF\u88C5\u5230 DSH \u4E86\u3002"] })] })) : discovered.items.map((item) => {
                                const agent = discovered.agents.get(item.owner);
                                return (_jsxs("div", { className: "ch-cand", children: [_jsx("i", { className: "ch-dot", style: { ['--ch-agent']: agent?.color ?? colorFor(item.name) } }), _jsxs("div", { className: "ch-grow", children: [_jsx("b", { children: item.name }), _jsxs("small", { children: [agent?.name ?? item.sourceLabel, " \u00B7", ' ', item.kind === 'mcp'
                                                            ? (item.transport === 'streamable-http' ? 'HTTP' : 'stdio')
                                                            : item.skill?.source ?? 'Skill'] })] }), _jsx("button", { type: "button", className: "ch-btn ch-sm", disabled: state.pending.has(item.key), onClick: () => { void store.installKey(item.key); }, children: "\u5F15\u5165" })] }, item.key));
                            })] })) : null, tab === 'skill' ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-format-note", children: ["Skill \u662F\u4E00\u4E2A\u5305\u542B ", _jsx("code", { children: "SKILL.md" }), " \u7684\u76EE\u5F55\u3001\u4E00\u4E2A ", _jsx("code", { children: ".md" }), " \u6587\u4EF6\uFF0C\u6216 zip / tar.gz / tgz / tar \u538B\u7F29\u5305\u3002 \u5B89\u88C5\u540D\u53D6\u81EA ", _jsx("code", { children: "SKILL.md" }), " frontmatter \u7684 ", _jsx("code", { children: "name" }), "\uFF1BGit \u5730\u5740\u53EA\u63A5\u53D7 ", _jsx("code", { children: "https://" }), "\u3001", _jsx("code", { children: "ssh://" }), " \u4E0E ", _jsx("code", { children: "git@host:path" }), "\u3002"] }), _jsxs("div", { className: "ch-seg", role: "group", "aria-label": "Skill \u6765\u6E90", style: { marginBottom: 14 }, children: [_jsxs("button", { type: "button", "aria-pressed": skillMode === 'path', className: skillMode === 'path' ? 'active' : '', onClick: () => {
                                            setSkillMode('path');
                                            setSkillError(null);
                                        }, children: [_jsx(Icon, { name: "folder" }), "\u76EE\u5F55 / Git"] }), _jsxs("button", { type: "button", "aria-pressed": skillMode === 'archive', className: skillMode === 'archive' ? 'active' : '', onClick: () => {
                                            setSkillMode('archive');
                                            setSkillError(null);
                                        }, children: [_jsx(Icon, { name: "clip" }), "\u4E0A\u4F20\u538B\u7F29\u5305"] })] }), _jsxs("label", { className: "ch-field", children: [_jsx("span", { children: "\u6280\u80FD\u540D\u79F0\uFF08\u53EF\u9009\uFF0C\u586B\u5199\u65F6\u9700\u4E0E SKILL.md \u4E2D\u7684 name \u4E00\u81F4\uFF09" }), _jsx("input", { className: "ch-input", "data-ch-autofocus": true, placeholder: "\u7559\u7A7A\u5219\u4F7F\u7528 SKILL.md \u4E2D\u7684 name", value: skillName, onChange: (event) => {
                                            setSkillName(event.target.value);
                                            setSkillError(null);
                                        } })] }), skillMode === 'path' ? (_jsxs("label", { className: "ch-field", children: [_jsx("span", { children: "\u672C\u5730\u76EE\u5F55 / Git \u5730\u5740 / SKILL.md \u8DEF\u5F84" }), _jsx("input", { className: "ch-input", placeholder: "~/.claude/skills/pdf-reader", value: skillPath, onChange: (event) => {
                                            setSkillPath(event.target.value);
                                            setSkillError(null);
                                        } })] })) : (_jsxs("div", { className: "ch-field", children: [_jsx("span", { children: "\u538B\u7F29\u5305" }), _jsxs("div", { className: dragging ? 'ch-drop over' : 'ch-drop', role: "button", tabIndex: 0, "aria-label": "\u9009\u62E9\u6216\u62D6\u5165 Skill \u538B\u7F29\u5305", onClick: () => archiveInput.current?.click(), onKeyDown: (event) => {
                                            if (event.target !== event.currentTarget)
                                                return;
                                            if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault();
                                                archiveInput.current?.click();
                                            }
                                        }, onDragOver: (event) => {
                                            event.preventDefault();
                                            setDragging(true);
                                        }, onDragLeave: () => setDragging(false), onDrop: (event) => {
                                            event.preventDefault();
                                            setDragging(false);
                                            const file = event.dataTransfer.files[0];
                                            if (file !== undefined)
                                                chooseArchive(file);
                                        }, children: [_jsx(Icon, { name: archive === null ? 'clip' : 'check', size: 19 }), _jsxs("div", { className: "ch-grow", children: [_jsx("b", { children: archive === null ? '点击选择或拖入压缩包' : archive.name }), _jsx("small", { children: archive === null
                                                            ? `支持 ${SKILL_ARCHIVE_EXTENSIONS.join(' / ')}，最大 ${formatBytes(MAX_SKILL_ARCHIVE_BYTES)}`
                                                            : `${formatBytes(archive.size)} · 解压后必须包含 SKILL.md，且只包含一个 Skill` })] }), archive === null ? null : (_jsx("button", { type: "button", className: "ch-textbtn", onClick: (event) => {
                                                    event.stopPropagation();
                                                    setArchive(null);
                                                    setSkillError(null);
                                                }, children: "\u79FB\u9664" }))] }), _jsx("input", { ref: archiveInput, type: "file", accept: SKILL_ARCHIVE_EXTENSIONS.join(','), style: { display: 'none' }, onChange: (event) => {
                                            const file = event.target.files?.[0];
                                            if (file !== undefined)
                                                chooseArchive(file);
                                            event.target.value = '';
                                        } })] })), skillError !== null ? (_jsxs("div", { className: "ch-errorbar", role: "alert", children: [_jsx(Icon, { name: "alert" }), "\u5B89\u88C5\u5931\u8D25\uFF1A", skillError] })) : null] })) : null, tab === 'catalog' ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "ch-format-note", children: "\u5185\u7F6E\u7D22\u5F15\u968F\u5305\u53D1\u5E03\uFF0C\u5B89\u88C5\u8D70\u672C\u673A\u5B89\u88C5\u7BA1\u7EBF\uFF0C\u4E0D\u8BBF\u95EE\u7F51\u7EDC\u3001\u4E0D\u6267\u884C\u7D22\u5F15\u4E2D\u7684\u811A\u672C\u3002" }), catalogError !== null ? _jsxs("div", { className: "ch-errorbar", children: [_jsx(Icon, { name: "alert" }), catalogError] }) : null, catalogItems === null ? (_jsxs("div", { className: "ch-loading", style: { padding: '30px 0' }, children: [_jsx("div", { className: "ch-spinner" }), "\u6B63\u5728\u8BFB\u53D6\u5185\u7F6E\u7D22\u5F15\u2026"] })) : catalogItems.length === 0 ? (_jsxs("div", { className: "ch-empty", style: { padding: 30 }, children: [_jsx("div", { className: "ch-em-ico", children: _jsx(Icon, { name: "folder" }) }), _jsxs("h3", { children: ["\u7D22\u5F15\u4E2D\u6CA1\u6709 ", kindLabel] }), _jsxs("p", { children: ["\u968F\u5305\u53D1\u5E03\u7684 catalog.json \u4E2D\u6CA1\u6709 ", kindLabel, " \u6761\u76EE\u3002"] })] })) : catalogItems.map(entry => (_jsxs("div", { className: "ch-cand", children: [_jsx("div", { className: entry.kind === 'skill' ? 'ch-avatar ch-skill' : 'ch-avatar', style: {
                                            ['--ch-av']: colorFor(entry.name),
                                            width: 32,
                                            height: 32,
                                            fontSize: 13,
                                            borderRadius: 8,
                                        }, "aria-hidden": "true", children: initialOf(entry.name) }), _jsxs("div", { className: "ch-grow", children: [_jsx("b", { children: entry.name }), _jsxs("small", { children: [entry.description, " \u00B7 ", entry.kind.toUpperCase(), entry.transport === undefined ? '' : ` · ${entry.transport === 'stdio' ? 'stdio' : 'HTTP'}`, entry.installs === undefined ? '' : ` · ${entry.installs} 次安装`] })] }), _jsx("button", { type: "button", className: "ch-btn ch-sm", disabled: busy, onClick: () => {
                                            setBusy(true);
                                            void store.installCatalog([entry.name]).finally(() => setBusy(false));
                                        }, children: "\u5B89\u88C5" })] }, `${entry.kind}:${entry.name}`)))] })) : null] }), _jsxs("div", { className: "ch-modal-foot", children: [_jsx("span", { className: "ch-hint", children: tab === 'discover' && kind === 'skill'
                            ? '复制到 $DSH_HOME/skills，不改动原目录'
                            : tab === 'skill' && skillMode === 'archive'
                                ? '压缩包在 Host 临时目录中解压，完成后自动清理'
                                : HINTS[tab] }), _jsx("button", { type: "button", className: "ch-btn", onClick: () => store.closeModal(), children: "\u53D6\u6D88" }), _jsxs("button", { type: "button", className: "ch-btn ch-primary", disabled: primaryDisabled, onClick: submit, children: [_jsx(Icon, { name: "plus" }), tab === 'discover' ? '引入全部' : tab === 'skill' ? '安装' : tab === 'catalog' ? '完成' : '安装所选'] })] })] }));
}
/** Join agent names the way a sentence would: A、B 和 C. */
function joinNames(names) {
    if (names.length <= 1)
        return names[0] ?? '';
    if (names.length === 2)
        return `${names[0]} 和 ${names[1]}`;
    return `${names.slice(0, -1).join('、')} 和 ${names[names.length - 1]}`;
}
/**
 * Yellow impact note. Name the other copies that stay, and mention tools only
 * when this server actually exposes some in DeepSeek Harness.
 */
function uninstallImpact(item, agents, external, agentName) {
    if (item.kind === 'skill' && capabilityReach(item) === 'global') {
        const readers = item.installedScopes
            .filter(id => id !== 'dsh')
            .map(id => agents.find(agent => agent.id === id)?.name ?? id);
        const shared = readers.length === 0
            ? '还在读取这个目录的 Agent 也会一起失去它。'
            : `${joinNames(readers)} 读取的是同一份文件，卸载后也会一起消失。`;
        return `不在 DeepSeek Harness 的技能目录中。文件在所有 Agent 共用的 ~/.agents/skills。${shared}`;
    }
    if (external) {
        return `会从 ${agentName} 的 Skill 目录移入回收站。MCP 配置和其它 Agent 的同名 Skill 不会改动。`;
    }
    const others = item.installedScopes
        .filter(id => id !== 'dsh')
        .map(id => agents.find(agent => agent.id === id)?.name ?? id);
    const noun = item.kind === 'skill' ? 'Skill' : '配置';
    const tools = item.kind === 'mcp' && item.toolCountKnown ? (item.toolCount ?? item.tools.length) : 0;
    const toolNote = tools > 0 ? `它在 DeepSeek Harness 里提供的 ${tools} 个工具会一起消失。` : '';
    if (others.length === 0) {
        return `目前只安装在 DeepSeek Harness。这次只移除这一份${noun}。${toolNote}`;
    }
    const kept = others.length === 1 ? `${others[0]} 的${noun}会保留` : `${joinNames(others)} 的${noun}都会保留`;
    return `同时还安装在 ${joinNames(others)}。这次只移除 DeepSeek Harness 的${noun}，${kept}。${toolNote}`;
}
/** Uninstall confirmation. */
function UninstallDialog({ state, store }) {
    const modal = state.modal;
    const key = modal?.kind === 'uninstall' ? modal.key : '';
    const requested = modal?.kind === 'uninstall' ? modal.agent : undefined;
    const item = state.snapshot?.items.find(candidate => candidate.key === key);
    const [busy, setBusy] = useState(false);
    const pending = item === undefined ? false : state.pending.has(item.key);
    const target = item === undefined ? 'dsh' : uninstallTarget(item, requested);
    const agentName = state.snapshot?.agents.find(agent => agent.id === target)?.name ?? target;
    const externalSkill = item?.kind === 'skill' && target !== 'dsh';
    const globalSkill = item?.kind === 'skill' && capabilityReach(item) === 'global';
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-modal-head", children: [_jsxs("h2", { children: ["\u5378\u8F7D ", item?.name ?? '能力'] }), _jsx("p", { children: globalSkill
                            ? '此操作移除所有 Agent 共用的这一份技能文件。'
                            : externalSkill
                                ? `此操作只移除 ${agentName} 中的这一份技能文件。`
                                : item?.kind === 'skill'
                                    ? '此操作只移除 DeepSeek Harness 中的这一份技能文件。'
                                    : '此操作只移除 DeepSeek Harness 中的这一份配置。' })] }), _jsxs("div", { className: "ch-modal-body", children: [_jsxs("div", { className: "ch-impact", children: [_jsx(Icon, { name: "alert" }), _jsx("div", { children: item === undefined
                                    ? '未找到这项能力，无法预览影响。'
                                    : uninstallImpact(item, state.snapshot?.agents ?? [], externalSkill, agentName) })] }), _jsx("div", { className: "ch-doc", children: _jsx("p", { children: item?.kind === 'skill'
                                ? '文件会移入回收站。可在 5 秒内点提示条「撤销」，之后仍可从回收站恢复。'
                                : '配置会记入回收站。可在 5 秒内点提示条「撤销」，之后仍可从回收站恢复。' }) })] }), _jsxs("div", { className: "ch-modal-foot", children: [_jsx("span", { className: "ch-hint", children: globalSkill
                            ? '移走的是共享目录里的文件，不是 DeepSeek Harness 的单独副本'
                            : externalSkill ? '只移除这一份 Skill，不改 MCP 配置' : DSH_ONLY_HINT }), _jsx("button", { type: "button", className: "ch-btn", onClick: () => store.closeModal(), children: "\u53D6\u6D88" }), _jsx("button", { type: "button", className: "ch-btn ch-danger", disabled: busy || pending || item === undefined, onClick: () => {
                            setBusy(true);
                            void store.confirmRemove().finally(() => setBusy(false));
                        }, children: "\u786E\u8BA4\u5378\u8F7D" })] })] }));
}
/** Recycle bin: restore or permanently delete an uninstalled skill or MCP server. */
function TrashDialog({ state, store }) {
    const items = [...(state.snapshot?.trash ?? [])].sort((left, right) => right.removedAt - left.removedAt);
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-modal-head", children: [_jsx("h2", { children: "\u56DE\u6536\u7AD9" }), _jsx("p", { children: "\u5378\u8F7D\u7684 Skill \u548C MCP \u4F1A\u7559\u5728\u8FD9\u91CC\uFF0C\u53EF\u4EE5\u6062\u590D\u5230\u539F\u6765\u7684\u4F4D\u7F6E\u3002" })] }), _jsx("div", { className: "ch-modal-body", children: items.length === 0 ? (_jsxs("div", { className: "ch-empty", style: { padding: 30 }, children: [_jsx("div", { className: "ch-em-ico", children: _jsx(Icon, { name: "trash" }) }), _jsx("h3", { children: "\u56DE\u6536\u7AD9\u662F\u7A7A\u7684" }), _jsx("p", { children: "\u5378\u8F7D Skill \u6216 MCP \u4E4B\u540E\uFF0C\u53EF\u4EE5\u4ECE\u8FD9\u91CC\u627E\u56DE\u3002" })] })) : items.map(item => {
                    const pending = state.pending.has(`trash:${item.id}`);
                    const when = new Date(item.removedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                    return (_jsxs("div", { className: "ch-tool-row", children: [_jsx("code", { children: item.kind === 'skill' ? 'Skill' : 'MCP' }), _jsxs("span", { style: { flex: 1 }, children: [_jsx("b", { style: { color: 'var(--ch-ink)', fontWeight: 600 }, children: item.name }), _jsx("br", {}), item.origin, " \u00B7 ", when] }), _jsxs("div", { className: "ch-trash-actions", children: [_jsx("button", { type: "button", className: "ch-btn ch-sm", disabled: pending, onClick: () => { void store.restoreTrash(item.id); }, children: "\u6062\u590D" }), _jsx("button", { type: "button", className: "ch-btn ch-sm ch-danger", disabled: pending, onClick: () => { void store.discardTrash(item.id); }, children: "\u5220\u9664" })] })] }, item.id));
                }) }), _jsxs("div", { className: "ch-modal-foot", children: [_jsx("span", { className: "ch-hint", children: "\u6062\u590D\u5230\u5378\u8F7D\u524D\u7684\u4F4D\u7F6E\uFF1B\u539F\u4F4D\u7F6E\u5DF2\u6709\u540C\u540D\u6587\u4EF6\u65F6\u4F1A\u62D2\u7EDD\u6062\u590D" }), _jsx("button", { type: "button", className: "ch-btn ch-primary", onClick: () => store.closeModal(), children: "\u5173\u95ED" })] })] }));
}
/** Activity log. */
function ActivityDialog({ state, store }) {
    const entries = [...(state.snapshot?.activity ?? [])].reverse();
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-modal-head", children: [_jsx("h2", { children: "\u64CD\u4F5C\u8BB0\u5F55" }), _jsx("p", { children: "\u672C\u4F1A\u8BDD\u5185\u7684\u53D8\u66F4\uFF0C\u53EF\u7528\u4E8E\u56DE\u6EAF\u4E0E\u5FEB\u901F\u64A4\u9500\u3002" })] }), _jsx("div", { className: "ch-modal-body", children: entries.length === 0 ? (_jsxs("div", { className: "ch-empty", style: { padding: 30 }, children: [_jsx("div", { className: "ch-em-ico", children: _jsx(Icon, { name: "clock" }) }), _jsx("h3", { children: "\u8FD8\u6CA1\u6709\u64CD\u4F5C" }), _jsx("p", { children: "\u5B89\u88C5\u3001\u542F\u505C\u3001\u5378\u8F7D\u90FD\u4F1A\u8BB0\u5F55\u5728\u8FD9\u91CC\u3002" })] })) : entries.map(entry => (_jsxs("div", { className: "ch-tool-row", children: [_jsx("code", { children: new Date(entry.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }), _jsx("span", { children: entry.text }), entry.undoable ? _jsx("span", { className: "ch-badge ch-info", children: "\u53EF\u64A4\u9500" }) : null] }, entry.id))) }), _jsxs("div", { className: "ch-modal-foot", children: [_jsx("span", { className: "ch-hint" }), _jsx("button", { type: "button", className: "ch-btn ch-primary", onClick: () => store.closeModal(), children: "\u5173\u95ED" })] })] }));
}
/** Integration notes for the real bundle mount. */
function IntegrationDialog({ state, store }) {
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ch-modal-head", children: [_jsx("h2", { children: "\u96C6\u6210\u8BF4\u660E" }), _jsx("p", { children: "\u8FD9\u662F dsh-skill-mcp-hub bundle \u7684\u6574\u9875\u9762\u677F\uFF0C\u914D\u7F6E\u8BFB\u5199\u7531 Host \u7AEF\u5B8C\u6210\u3002" })] }), _jsx("div", { className: "ch-modal-body", children: _jsxs("div", { className: "ch-doc", children: [_jsx("h3", { children: "\u6302\u8F7D\u70B9" }), _jsxs("p", { children: ["\u4F5C\u4E3A bundle \u63D2\u5165\u5F53\u524D profile\uFF0C\u5728\u5DE6\u4FA7\u680F\u6CE8\u518C\u56FE\u6807\uFF0C\u5E76\u5728 ", _jsx("code", { children: "main" }), " \u7684", ' ', _jsx("code", { children: "dsh-skill-mcp-hub" }), " key \u4E0B\u6E32\u67D3\u6574\u9875\uFF1B\u4E0D\u4F9D\u8D56\u5F53\u524D\u4F1A\u8BDD\u3002"] }), _jsx("pre", { className: "ch-code", children: `- insert:
    - id: dsh-skill-mcp-hub
      name: dsh-skill-mcp-hub` }), _jsx("h3", { children: "\u6570\u636E\u6D41" }), _jsxs("ul", { children: [_jsxs("li", { children: ["MCP\uFF1A\u8BFB\u5199 ", state.snapshot?.profilePatchPath ?? 'cordis.patch.yml', " \u7684\u8865\u4E01\u5C42\uFF0C\u901A\u8FC7", ' ', _jsx("code", { children: "ctx.mcpManager.watch()" }), " \u83B7\u53D6\u8FDE\u63A5\u72B6\u6001\u4E0E\u5DE5\u5177\u6570\u3002"] }), _jsxs("li", { children: ["Skill\uFF1A\u4ECE\u7528\u6237\u76EE\u5F55\u3001\u9879\u76EE\u76EE\u5F55\u4E0E\u968F\u5305\u76EE\u5F55\u5206\u5C42\u53D1\u73B0\uFF1B\u505C\u7528\u72B6\u6001\u8BB0\u5F55\u5728", ' ', _jsx("code", { children: "$DSH_HOME/capability-hub/disabled.json" }), "\uFF0C\u4E0D\u5220\u9664\u6587\u4EF6\u3002"] }), _jsx("li", { children: "\u5176\u5B83 Agent\uFF1AMCP \u914D\u7F6E\u53EA\u8BFB\u89E3\u6790\uFF0C\u4E0D\u542F\u52A8\u8FDB\u7A0B\u3001\u4E0D\u5199\u56DE\u3002Skill \u53EF\u4EE5\u5378\u8F7D\u5230\u56DE\u6536\u7AD9\uFF0CDSH Bundled \u9664\u5916\u3002" })] }), _jsx("h3", { children: "dsh-only \u8FB9\u754C" }), _jsxs("ul", { children: [_jsx("li", { children: "\u5B89\u88C5\u53EA\u5199\u5165 DeepSeek Harness\u3002\u300C\u5B89\u88C5\u5230\u5176\u5B83 Agent\u300D\u4ECD\u7136\u7981\u7528\u3002Skill \u53EF\u4EE5\u4ECE\u5DF2\u5B89\u88C5\u7684 Agent \u5378\u8F7D\uFF0CDSH Bundled \u4E0D\u80FD\u5378\u8F7D\u3002" }), _jsxs("li", { children: ["\u628A\u7B2C\u4E09\u65B9\u80FD\u529B\u5F15\u5165 DSH \u53EA\u590D\u5236\u914D\u7F6E\u7ED3\u6784\uFF0C\u51ED\u636E\u6539\u4E3A ", _jsx("code", { children: '${credential:REF}' }), " \u5360\u4F4D\u7B26\u3002"] }), _jsx("li", { children: "\u654F\u611F\u5B57\u6BB5\u8BFB\u53D6\u65F6\u63A9\u7801\uFF0C\u5BFC\u51FA\u4E0E Remote \u5FEB\u7167\u4E0D\u5305\u542B\u660E\u6587\u3002" })] }), _jsx("h3", { children: "\u5FEB\u6377\u952E" }), _jsxs("p", { children: [_jsx("code", { children: "\u2318/Ctrl + K" }), " \u805A\u7126\u641C\u7D22 \u00B7 ", _jsx("code", { children: "Esc" }), " \u5173\u95ED\u5F39\u7A97\u6216\u62BD\u5C49 \u00B7 \u5361\u7247 ", _jsx("code", { children: "Enter" }), " \u6253\u5F00\u8BE6\u60C5\u3002"] })] }) }), _jsxs("div", { className: "ch-modal-foot", children: [_jsx("span", { className: "ch-hint", children: "capability-hub v0.1.0" }), _jsx("button", { type: "button", className: "ch-btn ch-primary", onClick: () => store.closeModal(), children: "\u77E5\u9053\u4E86" })] })] }));
}
/** Which body one modal renders. */
function ModalBody({ modal, state, store }) {
    if (modal.kind === 'install')
        return _jsx(InstallDialog, { state: state, store: store });
    if (modal.kind === 'uninstall')
        return _jsx(UninstallDialog, { state: state, store: store });
    if (modal.kind === 'activity')
        return _jsx(ActivityDialog, { state: state, store: store });
    if (modal.kind === 'trash')
        return _jsx(TrashDialog, { state: state, store: store });
    return _jsx(IntegrationDialog, { state: state, store: store });
}
/**
 * Portal host for the dialogs. The last closed modal stays for its exit
 * transition.
 * @param props - live state and actions.
 * @returns the overlay DOM.
 */
export function DialogHost({ state, store }) {
    const modal = state.modal;
    const mounted = usePresence(modal !== null, 190);
    const last = useRef(null);
    if (modal !== null)
        last.current = modal;
    const shown = modal ?? last.current;
    const ref = useRef(null);
    useFocusTrap(modal !== null, ref);
    if (!mounted || shown === null)
        return null;
    const label = shown.kind === 'install'
        ? '安装能力'
        : shown.kind === 'uninstall' ? '卸载能力'
            : shown.kind === 'activity' ? '操作记录'
                : shown.kind === 'trash' ? '回收站' : '集成说明';
    return (_jsx("div", { className: modal !== null ? 'ch-modal-wrap show' : 'ch-modal-wrap', "aria-hidden": modal === null, children: _jsx("div", { ref: ref, className: shown.kind === 'uninstall' ? 'ch-modal ch-small' : 'ch-modal', role: "dialog", "aria-modal": modal !== null, "aria-label": label, children: _jsx(ModalBody, { modal: shown, state: state, store: store }) }) }));
}
/** Shared overlay scrim. */
export function Scrim({ state, store }) {
    const active = state.drawerOpen || state.modal !== null;
    const mounted = usePresence(active, 200);
    if (!mounted)
        return null;
    return (_jsx("div", { className: active ? 'ch-scrim show' : 'ch-scrim', onClick: () => store.escape(), "aria-hidden": "true" }));
}
/** Toast stack, including the 5-second undo action. */
export function Toasts({ state, store }) {
    return (_jsx("div", { className: "ch-toasts", "aria-live": "polite", children: state.toasts.map(toast => (_jsxs("div", { className: toast.tone === 'error' ? 'ch-toast ch-error' : 'ch-toast', children: [_jsx(Icon, { name: toast.tone === 'error' ? 'alert' : 'check' }), _jsx("span", { children: toast.text }), toast.undoToken !== undefined ? (_jsx("button", { type: "button", onClick: () => { void store.undo(toast.id); }, children: "\u64A4\u9500" })) : null] }, toast.id))) }));
}
//# sourceMappingURL=Dialogs.js.map