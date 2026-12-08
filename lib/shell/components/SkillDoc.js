import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Readable view of a SKILL.md. Frontmatter becomes a short summary; the body
 * is rendered as text. The raw file stays one toggle away.
 */
import { useState } from 'react';
import { Icon } from '../icons.js';
const FIELD_LABEL = {
    license: '许可证',
    compatibility: '兼容性',
    metadata: '元数据',
    'allowed-tools': '允许的工具',
};
const HIDDEN_FIELDS = new Set(['name', 'description', 'disable-model-invocation', 'user-invocable']);
/** Split a `---` header from the markdown body. A missing header leaves the whole text as body. */
export function splitSkillMarkdown(markdown) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
    if (match === null)
        return { entries: [], body: markdown.trim() };
    const entries = [];
    for (const line of (match[1] ?? '').split(/\r?\n/)) {
        const row = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
        if (row === null || row[1] === undefined)
            continue;
        entries.push({ key: row[1], value: (row[2] ?? '').trim() });
    }
    return { entries, body: markdown.slice(match[0].length).trim() };
}
/** Drop one layer of matching quotes. Values the Host already flattened stay as written. */
function plain(value) {
    const trimmed = value.trim();
    const quoted = (trimmed.startsWith('"') && trimmed.endsWith('"'))
        || (trimmed.startsWith("'") && trimmed.endsWith("'"));
    return quoted && trimmed.length >= 2 ? trimmed.slice(1, -1) : trimmed;
}
function isBlockStart(line) {
    return /^(#{1,3})\s+/.test(line)
        || line.startsWith('```')
        || /^[-*]\s+/.test(line)
        || /^\d+\.\s+/.test(line)
        || /^>\s?/.test(line)
        || /^---\s*$/.test(line);
}
/** Inline code, bold, and http(s) links. Everything else stays text, never HTML. */
function renderInline(text, keyPrefix) {
    const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    const nodes = [];
    let last = 0;
    let index = 0;
    for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0;
        if (start > last)
            nodes.push(text.slice(last, start));
        const id = `${keyPrefix}-${index}`;
        if (match[1] !== undefined)
            nodes.push(_jsx("code", { children: match[1] }, id));
        else if (match[2] !== undefined)
            nodes.push(_jsx("strong", { children: match[2] }, id));
        else {
            nodes.push(_jsx("a", { href: match[4], target: "_blank", rel: "noreferrer", children: match[3] }, id));
        }
        last = start + match[0].length;
        index += 1;
    }
    if (last < text.length)
        nodes.push(text.slice(last));
    if (nodes.length === 0)
        nodes.push(text);
    return nodes;
}
/** A small, safe subset of markdown: headings, lists, quotes, fences, paragraphs. */
function renderMarkdown(body) {
    const lines = body.replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let index = 0;
    let serial = 0;
    const nextKey = () => `b${serial++}`;
    while (index < lines.length) {
        const line = lines[index] ?? '';
        if (line.trim().length === 0) {
            index += 1;
            continue;
        }
        if (line.startsWith('```')) {
            const code = [];
            index += 1;
            while (index < lines.length && !(lines[index] ?? '').startsWith('```')) {
                code.push(lines[index] ?? '');
                index += 1;
            }
            if (index < lines.length)
                index += 1;
            blocks.push(_jsx("pre", { className: "ch-skill-code", children: _jsx("code", { children: code.join('\n') }) }, nextKey()));
            continue;
        }
        const heading = /^(#{1,3})\s+(.*)$/.exec(line);
        if (heading !== null) {
            const level = heading[1]?.length ?? 1;
            const id = nextKey();
            blocks.push(_jsx("h3", { className: `ch-skill-h ch-skill-h${level}`, children: renderInline(heading[2] ?? '', id) }, id));
            index += 1;
            continue;
        }
        if (/^---\s*$/.test(line)) {
            blocks.push(_jsx("hr", { className: "ch-skill-hr" }, nextKey()));
            index += 1;
            continue;
        }
        if (/^[-*]\s+/.test(line)) {
            const items = [];
            while (index < lines.length && /^[-*]\s+/.test(lines[index] ?? '')) {
                items.push((lines[index] ?? '').replace(/^[-*]\s+/, ''));
                index += 1;
            }
            const id = nextKey();
            blocks.push(_jsx("ul", { children: items.map((item, itemIndex) => (_jsx("li", { children: renderInline(item, `${id}-${itemIndex}`) }, `${id}-${itemIndex}`))) }, id));
            continue;
        }
        if (/^\d+\.\s+/.test(line)) {
            const items = [];
            while (index < lines.length && /^\d+\.\s+/.test(lines[index] ?? '')) {
                items.push((lines[index] ?? '').replace(/^\d+\.\s+/, ''));
                index += 1;
            }
            const id = nextKey();
            blocks.push(_jsx("ol", { children: items.map((item, itemIndex) => (_jsx("li", { children: renderInline(item, `${id}-${itemIndex}`) }, `${id}-${itemIndex}`))) }, id));
            continue;
        }
        if (/^>\s?/.test(line)) {
            const parts = [];
            while (index < lines.length && /^>\s?/.test(lines[index] ?? '')) {
                parts.push((lines[index] ?? '').replace(/^>\s?/, ''));
                index += 1;
            }
            const id = nextKey();
            blocks.push(_jsx("blockquote", { className: "ch-skill-quote", children: renderInline(parts.join(' '), id) }, id));
            continue;
        }
        const paragraph = [];
        while (index < lines.length && (lines[index] ?? '').trim().length > 0 && !isBlockStart(lines[index] ?? '')) {
            paragraph.push((lines[index] ?? '').trim());
            index += 1;
        }
        const id = nextKey();
        blocks.push(_jsx("p", { children: renderInline(paragraph.join(' '), id) }, id));
    }
    return blocks;
}
/** File location: the name stays visible, the directory truncates. */
export function PathLine({ path, onCopy }) {
    const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    const dir = slash >= 0 ? path.slice(0, slash) : '';
    const base = slash >= 0 ? path.slice(slash + 1) : path;
    return (_jsxs("div", { className: "ch-path", children: [_jsx(Icon, { name: "folder" }), _jsxs("div", { className: "ch-path-text", title: path, children: [_jsx("b", { children: base.length > 0 ? base : path }), dir.length > 0 ? _jsx("span", { children: dir }) : null] }), _jsx("button", { type: "button", className: "ch-mini", "aria-label": "\u590D\u5236\u8DEF\u5F84", title: "\u590D\u5236\u8DEF\u5F84", onClick: onCopy, children: _jsx(Icon, { name: "copy" }) })] }));
}
function FlagPills({ entries }) {
    const disable = entries.find(entry => entry.key === 'disable-model-invocation');
    const user = entries.find(entry => entry.key === 'user-invocable');
    if (disable === undefined && user === undefined)
        return null;
    const modelOff = disable !== undefined && plain(disable.value) === 'true';
    const userOff = user !== undefined && plain(user.value) === 'false';
    return (_jsxs("div", { className: "ch-pillrow", "aria-label": "\u6587\u4EF6\u91CC\u7684\u8C03\u7528\u8BBE\u7F6E", children: [disable !== undefined ? (_jsx("span", { className: modelOff ? 'ch-badge ch-warn' : 'ch-badge ch-ok', children: modelOff ? '模型不可调用' : '模型可调用' })) : null, user !== undefined ? (_jsx("span", { className: userOff ? 'ch-badge' : 'ch-badge ch-info', children: userOff ? '用户不可调用' : '用户可调用' })) : null] }));
}
/** The definition tab: read the skill as prose, or switch to the original file. */
export function SkillDoc({ markdown, path, truncated, onCopy }) {
    const [mode, setMode] = useState('read');
    const { entries, body } = splitSkillMarkdown(markdown);
    const description = entries.find(entry => entry.key === 'description');
    const fields = entries.filter(entry => !HIDDEN_FIELDS.has(entry.key));
    const lead = description === undefined ? undefined : plain(description.value);
    const hasLead = lead !== undefined && lead.length > 0;
    const hasFlags = entries.some(entry => entry.key === 'disable-model-invocation' || entry.key === 'user-invocable');
    const hasBody = body.length > 0;
    const preface = hasLead || hasFlags || fields.length > 0;
    return (_jsxs("div", { className: "ch-def", children: [_jsxs("div", { className: "ch-docbar", children: [_jsxs("div", { className: "ch-seg", role: "group", "aria-label": "\u5B9A\u4E49\u89C6\u56FE", children: [_jsx("button", { type: "button", "aria-pressed": mode === 'read', className: mode === 'read' ? 'active' : '', onClick: () => setMode('read'), children: "\u9605\u8BFB" }), _jsx("button", { type: "button", "aria-pressed": mode === 'source', className: mode === 'source' ? 'active' : '', onClick: () => setMode('source'), children: "\u539F\u6587" })] }), _jsxs("button", { type: "button", className: "ch-btn ch-sm", onClick: () => onCopy(markdown), children: [_jsx(Icon, { name: "copy" }), "\u590D\u5236"] })] }), mode === 'source' ? (_jsx("pre", { className: "ch-skill-src", children: markdown })) : (_jsxs("div", { className: "ch-read", children: [hasLead ? _jsx("p", { className: "ch-skill-lead", children: lead }) : null, _jsx(FlagPills, { entries: entries }), fields.length > 0 ? (_jsx("div", { className: "ch-fm", children: fields.map(entry => (_jsxs("div", { className: "ch-fm-row", children: [_jsx("span", { children: FIELD_LABEL[entry.key] ?? entry.key }), _jsx("b", { children: plain(entry.value) })] }, entry.key))) })) : null, hasBody ? _jsx("div", { className: preface ? 'ch-skill-doc ch-split' : 'ch-skill-doc', children: renderMarkdown(body) }) : null, !preface && !hasBody ? _jsx("p", { className: "ch-skill-lead", children: "\u8FD9\u4EFD\u5B9A\u4E49\u662F\u7A7A\u7684\u3002" }) : null] })), path !== undefined ? _jsx(PathLine, { path: path, onCopy: () => onCopy(path) }) : null, truncated ? _jsx("p", { className: "ch-trunc", children: "\u6587\u4EF6\u6BD4\u8F83\u957F\uFF0C\u8FD9\u91CC\u53EA\u663E\u793A\u524D\u9762\u4E00\u90E8\u5206\u3002" }) : null] }));
}
//# sourceMappingURL=SkillDoc.js.map