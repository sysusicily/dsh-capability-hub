/**
 * Install pipelines that sit above the two adapters: pasted MCP configuration,
 * cross-agent import, and the package's local catalog. Every path produces the
 * same per-item result shape and a composite undo token.
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { capabilityKey, normalizeMcpKey, normalizeSkillKey, sanitizeServerName, uniqueServerName } from '../shared/keys.js';
import { configNeedsCredential, redactConfig } from '../shared/redact.js';
import { hubError, errorText } from '../shared/errors.js';
import { extractServers, parseJsonDocument, parseTomlDocument, sniffPastedFormat } from './interop/parse-config.js';
import { assertInside, exists, readFileIfPresent } from './util.js';
/** Pasted-text tokens expire after ten minutes. */
const TOKEN_TTL_MS = 10 * 60 * 1000;
/** Largest pasted document accepted. */
const MAX_PASTE_BYTES = 1024 * 1024;
/** Most preview drafts the Host keeps at once; the oldest are evicted. */
const MAX_DRAFTS = 8;
/** Build the config a preview masks. */
function previewConfig(server) {
    if (server.transport === 'stdio') {
        return {
            transport: 'stdio',
            command: server.command ?? '',
            args: server.args ?? [],
            env: server.env ?? {},
            ...(server.cwd === undefined ? {} : { cwd: server.cwd }),
        };
    }
    return {
        transport: 'streamable-http',
        url: server.url ?? '',
        headers: server.headers ?? {},
    };
}
/** Build the draft an install sends to the adapter. */
function draftOf(server, name) {
    return {
        name,
        transport: server.transport,
        ...(server.description === undefined ? {} : { description: server.description }),
        ...(server.command === undefined ? {} : { command: server.command }),
        ...(server.args === undefined ? {} : { args: server.args }),
        ...(server.env === undefined ? {} : { env: server.env }),
        ...(server.cwd === undefined ? {} : { cwd: server.cwd }),
        ...(server.url === undefined ? {} : { url: server.url }),
        ...(server.headers === undefined ? {} : { headers: server.headers }),
    };
}
/** Convert a catalog record into a draft. */
function draftOfCatalog(entry, name) {
    return {
        name,
        transport: entry.transport ?? (entry.url === undefined ? 'stdio' : 'streamable-http'),
        ...(entry.description.length === 0 ? {} : { description: entry.description }),
        ...(entry.command === undefined ? {} : { command: entry.command }),
        ...(entry.args === undefined ? {} : { args: entry.args }),
        ...(entry.env === undefined ? {} : { env: entry.env }),
        ...(entry.cwd === undefined ? {} : { cwd: entry.cwd }),
        ...(entry.url === undefined ? {} : { url: entry.url }),
        ...(entry.headers === undefined ? {} : { headers: entry.headers }),
    };
}
/** Install pipelines shared by the Remote service. */
export class InstallCoordinator {
    queue;
    undo;
    mcp;
    skills;
    scanner;
    tokens = new Map();
    constructor(deps) {
        this.queue = deps.queue;
        this.undo = deps.undo;
        this.mcp = deps.mcp;
        this.skills = deps.skills;
        this.scanner = deps.scanner;
    }
    get catalogDirectory() {
        return fileURLToPath(new URL('../../catalog/', import.meta.url));
    }
    /**
     * Parse pasted MCP configuration into a masked, one-shot preview.
     * @param text - pasted JSON/JSONC/TOML.
     * @returns the preview token and items.
     */
    async parseMcpConfig(text) {
        if (typeof text !== 'string')
            throw hubError('capability-hub/invalid-input', '粘贴内容必须是字符串', { field: 'text' });
        if (Buffer.byteLength(text, 'utf8') > MAX_PASTE_BYTES) {
            throw hubError('capability-hub/invalid-input', '粘贴内容超过 1MB', { field: 'text' });
        }
        if (text.trim().length === 0)
            throw hubError('capability-hub/invalid-input', '粘贴内容为空', { field: 'text' });
        let parsed;
        try {
            const document = sniffPastedFormat(text) === 'toml' ? parseTomlDocument(text) : parseJsonDocument(text);
            parsed = extractServers(document);
        }
        catch (error) {
            throw hubError('capability-hub/invalid-input', errorText(error), { field: 'text' });
        }
        const existing = await this.mcp.names();
        const existingKeys = new Set([...existing].map(normalizeMcpKey));
        const taken = new Set(existing);
        const warnings = [...parsed.warnings];
        const entries = [];
        const seen = new Set();
        for (const server of parsed.servers) {
            const key = normalizeMcpKey(server.name);
            if (seen.has(key)) {
                warnings.push(`「${server.name}」重复出现，只保留第一项`);
                continue;
            }
            seen.add(key);
            const existsAlready = existingKeys.has(key);
            const installName = existsAlready ? sanitizeServerName(server.name) : uniqueServerName(server.name, taken);
            taken.add(installName);
            if (installName !== sanitizeServerName(server.name)) {
                warnings.push(`「${server.name}」含有不可用字符，将以「${installName}」安装`);
            }
            const redacted = redactConfig(previewConfig(server));
            const masked = redacted.masked.filter(field => field.value !== undefined).map(field => field.path);
            entries.push({
                installName,
                server,
                preview: {
                    name: installName,
                    description: server.description ?? '',
                    transport: server.transport,
                    target: server.transport === 'streamable-http'
                        ? String(redacted.value.url ?? '')
                        : [String(redacted.value.command ?? ''), ...(Array.isArray(redacted.value.args) ? redacted.value.args : [])]
                            .filter(part => part.length > 0)
                            .join(' '),
                    exists: existsAlready,
                    needsCredential: masked.length > 0 || configNeedsCredential(server),
                    redactedFields: masked,
                },
            });
        }
        if (entries.length === 0) {
            // The spec is explicit: unrecognized text is an empty preview plus a
            // warning, not a thrown error. Nothing installable was produced, so no
            // token is issued.
            return { token: '', items: [], warnings: warnings.length > 0 ? warnings : ['没有识别到 MCP 服务'] };
        }
        const token = `paste-${randomUUID()}`;
        this.pruneTokens();
        this.tokens.set(token, { entries, warnings, expiresAt: Date.now() + TOKEN_TTL_MS });
        while (this.tokens.size > MAX_DRAFTS) {
            const oldest = this.tokens.keys().next().value;
            if (oldest === undefined)
                break;
            this.tokens.delete(oldest);
        }
        return { token, items: entries.map(entry => entry.preview), warnings };
    }
    pruneTokens() {
        const now = Date.now();
        for (const [token, entry] of this.tokens) {
            if (entry.expiresAt < now)
                this.tokens.delete(token);
        }
    }
    /** Read and consume a paste token. */
    takeToken(token) {
        this.pruneTokens();
        const entry = this.tokens.get(token);
        if (entry === undefined) {
            throw hubError('capability-hub/expired', '粘贴预览已过期，请重新解析', { token });
        }
        this.tokens.delete(token);
        return entry;
    }
    /**
     * Install selected items from a paste preview.
     * @param token - preview token.
     * @param indices - zero-based item indices.
     * @returns per-item results and a composite undo token.
     */
    async installParsed(token, indices) {
        if (typeof token !== 'string')
            throw hubError('capability-hub/invalid-input', 'token 必须是字符串', { field: 'token' });
        if (!Array.isArray(indices))
            throw hubError('capability-hub/invalid-input', 'indices 必须是数组', { field: 'indices' });
        const selected = [...new Set(indices.filter((index) => typeof index === 'number' && Number.isInteger(index) && index >= 0))].sort((a, b) => a - b);
        if (selected.length === 0)
            throw hubError('capability-hub/invalid-input', '请至少选择一项', { field: 'indices' });
        const entry = this.takeToken(token);
        return this.queue.run(async () => {
            const items = [];
            const tokens = [];
            for (const index of selected) {
                const candidate = entry.entries[index];
                if (candidate === undefined) {
                    items.push({ key: '', name: '', ok: false, error: '索引超出范围' });
                    continue;
                }
                const key = capabilityKey('mcp', candidate.installName);
                if (candidate.preview.exists || (await this.mcp.names()).has(candidate.installName)) {
                    items.push({ key, name: candidate.installName, ok: false, skipped: true, error: '同名服务已存在，已跳过' });
                    continue;
                }
                try {
                    const result = await this.mcp.install(draftOf(candidate.server, candidate.installName));
                    if (result.undoToken !== undefined)
                        tokens.push(result.undoToken);
                    items.push({ key, name: candidate.installName, ok: true });
                }
                catch (error) {
                    items.push({ key, name: candidate.installName, ok: false, error: errorText(error) });
                }
            }
            const undoToken = this.composite(tokens);
            return { items, ...(undoToken === undefined ? {} : { undoToken }) };
        });
    }
    /** Register one undo that reverts several completed operations in reverse. */
    composite(tokens) {
        return this.undo.registerComposite(tokens.map(token => async () => { await this.undo.undo(token); }));
    }
    /**
     * Import capabilities from other agents by capability key.
     * @param keys - `mcp:`/`skill:` keys from the Client.
     * @param target - the only writable target.
     * @returns per-item results and a composite undo token.
     */
    async importCapabilities(keys, target) {
        if (target !== 'dsh')
            throw hubError('capability-hub/invalid-input', '只有 DSH 可写', { field: 'target' });
        if (keys.length === 0)
            throw hubError('capability-hub/invalid-input', '请至少选择一项', { field: 'keys' });
        return this.queue.run(async () => {
            const scan = await this.scanner.scan();
            const dshNames = await this.mcp.names();
            const dshSkills = await this.skills.names();
            const items = [];
            const tokens = [];
            for (const key of keys) {
                const separator = key.indexOf(':');
                if (separator < 0) {
                    items.push({ key, name: key, ok: false, error: '无效的能力 key' });
                    continue;
                }
                const kind = key.slice(0, separator);
                const name = key.slice(separator + 1);
                if (kind === 'mcp') {
                    const match = scan.mcp.find(entry => normalizeMcpKey(entry.server.name) === normalizeMcpKey(name));
                    if (match === undefined) {
                        items.push({ key, name, ok: false, error: '未找到来源配置' });
                        continue;
                    }
                    if ([...dshNames].some(existing => normalizeMcpKey(existing) === normalizeMcpKey(match.server.name))) {
                        items.push({ key, name: match.server.name, ok: false, skipped: true, error: 'DSH 已安装同名服务，已跳过' });
                        continue;
                    }
                    const installName = uniqueServerName(match.server.name, [...dshNames]);
                    try {
                        const result = await this.mcp.install(draftOf(match.server, installName));
                        if (result.undoToken !== undefined)
                            tokens.push(result.undoToken);
                        dshNames.add(installName);
                        items.push({ key, name: installName, ok: true });
                    }
                    catch (error) {
                        items.push({ key, name: installName, ok: false, error: errorText(error) });
                    }
                    continue;
                }
                if (kind === 'skill') {
                    const normalized = normalizeSkillKey(name);
                    if (dshSkills.has(normalized)) {
                        items.push({ key, name, ok: false, skipped: true, error: 'DSH 已安装同名 Skill，已跳过' });
                        continue;
                    }
                    const match = scan.skills.find(entry => normalizeSkillKey(entry.skill.name) === normalized);
                    if (match === undefined) {
                        items.push({ key, name, ok: false, error: '未找到来源 Skill' });
                        continue;
                    }
                    try {
                        // Directory skills are discovered at `<dir>/SKILL.md`; the adapter
                        // copies a directory, so strip the file name first.
                        const sourcePath = match.skill.source === 'directory' ? dirname(match.skill.path) : match.skill.path;
                        const result = await this.skills.install({
                            name: match.skill.name,
                            description: match.skill.description,
                            source: { kind: match.skill.source === 'directory' ? 'directory' : 'file', value: sourcePath },
                        });
                        if (result.undoToken !== undefined)
                            tokens.push(result.undoToken);
                        dshSkills.add(normalized);
                        items.push({ key, name: match.skill.name, ok: true });
                    }
                    catch (error) {
                        items.push({ key, name: match.skill.name, ok: false, error: errorText(error) });
                    }
                    continue;
                }
                items.push({ key, name, ok: false, error: '未知的能力类型' });
            }
            const failed = items.filter(item => !item.ok && item.skipped !== true).length;
            const skipped = items.filter(item => item.skipped === true).length;
            const installed = items.filter(item => item.ok).length;
            const undoToken = this.composite(tokens);
            return {
                items,
                ...(undoToken === undefined ? {} : { undoToken }),
                requested: keys.length,
                installed,
                skipped,
                failed,
            };
        });
    }
    /** Read the package catalog. */
    async readCatalog() {
        const file = join(this.catalogDirectory, 'catalog.json');
        const text = await readFileIfPresent(file, 2 * 1024 * 1024);
        if (text === undefined)
            return [];
        try {
            const parsed = JSON.parse(text);
            if (!Array.isArray(parsed))
                return [];
            return parsed.filter((entry) => {
                if (entry === null || typeof entry !== 'object')
                    return false;
                const row = entry;
                return typeof row.name === 'string' && (row.kind === 'mcp' || row.kind === 'skill') && typeof row.description === 'string';
            });
        }
        catch {
            return [];
        }
    }
    /**
     * List the local catalog.
     * @returns entries without internal installation fields.
     */
    async listCatalog() {
        return (await this.readCatalog()).map(({ name, kind, description, transport, tags, installs, source }) => ({
            name,
            kind,
            description,
            ...(transport === undefined ? {} : { transport }),
            ...(tags === undefined ? {} : { tags }),
            ...(installs === undefined ? {} : { installs }),
            ...(source === undefined ? {} : { source }),
        }));
    }
    /**
     * Install catalog entries by name.
     * @param names - catalog entry names.
     * @returns per-item results and a composite undo token.
     */
    async installCatalog(names) {
        if (names.length === 0)
            throw hubError('capability-hub/invalid-input', '请至少选择一项', { field: 'names' });
        return this.queue.run(async () => {
            const catalog = await this.readCatalog();
            const items = [];
            const tokens = [];
            const mcpNames = await this.mcp.names();
            const skillNames = await this.skills.names();
            for (const name of names) {
                const entry = catalog.find(item => item.name === name);
                if (entry === undefined) {
                    items.push({ key: '', name, ok: false, error: '索引中没有该条目' });
                    continue;
                }
                const key = capabilityKey(entry.kind, entry.name);
                if (entry.kind === 'mcp') {
                    if ([...mcpNames].some(existing => normalizeMcpKey(existing) === normalizeMcpKey(entry.name))) {
                        items.push({ key, name, ok: false, skipped: true, error: 'DSH 已安装同名服务，已跳过' });
                        continue;
                    }
                    try {
                        const result = await this.mcp.install(draftOfCatalog(entry, entry.name));
                        if (result.undoToken !== undefined)
                            tokens.push(result.undoToken);
                        mcpNames.add(entry.name);
                        items.push({ key, name, ok: true });
                    }
                    catch (error) {
                        items.push({ key, name, ok: false, error: errorText(error) });
                    }
                    continue;
                }
                if (skillNames.has(normalizeSkillKey(entry.name))) {
                    items.push({ key, name, ok: false, skipped: true, error: 'DSH 已安装同名 Skill，已跳过' });
                    continue;
                }
                if (entry.source === undefined) {
                    items.push({ key, name, ok: false, error: '索引条目缺少本地来源' });
                    continue;
                }
                let sourcePath;
                try {
                    sourcePath = assertInside(this.catalogDirectory, resolve(this.catalogDirectory, entry.source));
                }
                catch {
                    items.push({ key, name, ok: false, error: '索引来源越界' });
                    continue;
                }
                if (!(await exists(sourcePath))) {
                    items.push({ key, name, ok: false, error: '索引来源文件缺失' });
                    continue;
                }
                try {
                    const kind = sourcePath.endsWith('.md') ? 'file' : 'directory';
                    const result = await this.skills.install({
                        name: entry.name,
                        description: entry.description,
                        source: { kind, value: sourcePath },
                    });
                    if (result.undoToken !== undefined)
                        tokens.push(result.undoToken);
                    skillNames.add(normalizeSkillKey(entry.name));
                    items.push({ key, name, ok: true });
                }
                catch (error) {
                    items.push({ key, name, ok: false, error: errorText(error) });
                }
            }
            const undoToken = this.composite(tokens);
            return {
                items,
                ...(undoToken === undefined ? {} : { undoToken }),
                requested: names.length,
                installed: items.filter(item => item.ok).length,
                skipped: items.filter(item => item.skipped === true).length,
                failed: items.filter(item => !item.ok && item.skipped !== true).length,
            };
        });
    }
    /** Drop every outstanding paste token. */
    dispose() {
        this.tokens.clear();
    }
}
//# sourceMappingURL=install.js.map