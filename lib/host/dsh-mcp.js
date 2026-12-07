import { capabilityKey, credentialRefFor, normalizeMcpKey, rowIdFor } from '../shared/keys.js';
import { placeholderConfig, placeholderRef, redactConfig, SECRET_MASK } from '../shared/redact.js';
import { mapMcpStatus, toolCountOf } from '../shared/status.js';
import { hubError, errorText } from '../shared/errors.js';
import { InputError, parseMcpDraftInput } from '../shared/parse.js';
/** The module a server row instantiates. */
export const MCP_ROW_MODULE = '@deepseek-ai/dsh-mcp-manager/server';
/** Row ids this plugin creates carry this prefix; used to keep a switched-off row editable. */
const OWN_ROW_PREFIX = 'ch-mcp-';
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
/** Read one row's raw config as a plain record. */
function configOf(entry) {
    const raw = entry.options.config;
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
}
/** Read a string field from a row config. */
function stringField(config, key) {
    const value = config[key];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}
/** Build the display target of one server. */
function targetOf(config) {
    if (config.transport === 'streamable-http')
        return stringField(config, 'url') ?? '';
    const command = stringField(config, 'command') ?? '';
    const args = Array.isArray(config.args) ? config.args.filter((entry) => typeof entry === 'string') : [];
    return [command, ...args].filter(part => part.length > 0).join(' ');
}
/** Collect every `${credential:REF}` reference in an arbitrary value. */
function collectRefs(value, output, depth = 0) {
    if (depth > 16)
        return;
    if (typeof value === 'string') {
        const ref = placeholderRef(value);
        if (ref !== undefined)
            output.add(ref);
        return;
    }
    if (Array.isArray(value)) {
        for (const entry of value)
            collectRefs(entry, output, depth + 1);
        return;
    }
    if (value !== null && typeof value === 'object') {
        for (const entry of Object.values(value))
            collectRefs(entry, output, depth + 1);
    }
}
/** Read a value at a redaction path (`env.TOKEN`, `args[1]`). */
function valueAtPath(config, path) {
    const parts = path.replaceAll(/\[(\d+)\]/g, '.$1').split('.').filter(part => part.length > 0);
    let current = config;
    for (const part of parts) {
        if (current === null || typeof current !== 'object')
            return undefined;
        current = current[part];
    }
    return current;
}
/**
 * Replace every exact mask sentinel in a draft config with the matching value
 * from the previously stored config. The page never receives a plaintext
 * secret, so a mask means "leave this field alone".
 */
function restoreMasks(next, previous, path = '') {
    const output = {};
    for (const [key, value] of Object.entries(next)) {
        const child = path.length === 0 ? key : `${path}.${key}`;
        if (typeof value === 'string' && value === SECRET_MASK) {
            const previousValue = valueAtPath(previous, child);
            if (typeof previousValue === 'string')
                output[key] = previousValue;
            continue;
        }
        if (Array.isArray(value)) {
            output[key] = value.map((entry, index) => {
                const itemPath = `${child}[${index}]`;
                if (typeof entry === 'string' && entry === SECRET_MASK) {
                    const previousValue = valueAtPath(previous, itemPath);
                    return typeof previousValue === 'string' ? previousValue : entry;
                }
                return entry !== null && typeof entry === 'object' && !Array.isArray(entry)
                    ? restoreMasks(entry, previous, itemPath)
                    : entry;
            });
            continue;
        }
        if (value !== null && typeof value === 'object') {
            output[key] = restoreMasks(value, previous, child);
            continue;
        }
        output[key] = value;
    }
    return output;
}
/** DSH MCP adapter. */
export class DshMcpAdapter {
    ctx;
    queue;
    undo;
    activity;
    /** Plaintext secrets lifted out of a config for a draft, keyed by reference. */
    credentialDrafts = new Map();
    constructor(deps) {
        this.ctx = deps.ctx;
        this.queue = deps.queue;
        this.undo = deps.undo;
        this.activity = deps.activity;
    }
    get manager() {
        return this.ctx.mcpManager;
    }
    get credentials() {
        return this.ctx.get('credentials');
    }
    /** Whether the credentials service (writable secret store) is mounted. */
    get credentialsAvailable() {
        return this.credentials !== undefined;
    }
    /** The manager's inherited `servers` entries. */
    managerServers() {
        try {
            return this.manager.config.servers.get();
        }
        catch {
            return {};
        }
    }
    /** Loader entries whose module is the MCP server row, one per row id. */
    rowEntries() {
        const seen = new Set();
        return [...this.ctx.loader.entries()].filter((entry) => {
            if (entry.options.name !== MCP_ROW_MODULE)
                return false;
            if (seen.has(entry.options.id))
                return false;
            seen.add(entry.options.id);
            return true;
        });
    }
    /** Plugin inventory, used to find entry ids and effective enablement. */
    async pluginList() {
        try {
            return await this.ctx.pluginManager.listPlugins();
        }
        catch {
            return [];
        }
    }
    /** Build row records with ownership decided by the profile patch. */
    async rows() {
        let inserted = new Set();
        try {
            inserted = new Set(this.ctx.configEditor.configuration().filter(row => row.inserted).map(row => row.entry.options.id));
        }
        catch {
            inserted = new Set();
        }
        const plugins = await this.pluginList();
        const byPatchId = new Map(plugins.flatMap(plugin => plugin.patchId === undefined ? [] : [[plugin.patchId, plugin]]));
        const records = [];
        for (const entry of this.rowEntries()) {
            const config = configOf(entry);
            const serverName = stringField(config, 'serverName');
            if (serverName === undefined)
                continue;
            const id = entry.options.id;
            const plugin = byPatchId.get(id);
            // `configuration()` only lists active entries; a switched-off row of ours
            // is still an inserted row and must stay editable.
            const isInserted = inserted.has(id) || (plugin === undefined && id.startsWith(OWN_ROW_PREFIX));
            const failed = plugin?.fiberPhase === 'failed';
            records.push({
                entry,
                id,
                config,
                serverName,
                inserted: isInserted,
                enabled: plugin?.enabled ?? entry.options.disabled !== true,
                failed,
                ...(failed && plugin?.diagnostic !== undefined ? { diagnostic: plugin.diagnostic } : {}),
                ...(plugin === undefined ? {} : { entryId: plugin.entryId }),
            });
        }
        return records;
    }
    /** Whether the credentials service reports every placeholder in the config as configured. */
    async needsCredentialValue(config) {
        const refs = new Set();
        collectRefs(config, refs);
        if (refs.size === 0)
            return false;
        const credentials = this.credentials;
        if (credentials === undefined)
            return true;
        for (const ref of refs) {
            if (this.credentialDrafts.has(ref))
                continue;
            try {
                if (!(await credentials.describe(ref)).configured)
                    return true;
            }
            catch {
                return true;
            }
        }
        return false;
    }
    /** Tools the live registry advertises for one server namespace. */
    toolsFor(serverName) {
        const prefix = `mcp__${serverName}__`;
        return this.ctx.tools.getAll()
            .filter(definition => definition.name.startsWith(prefix))
            .map(definition => ({
            name: definition.name.slice(prefix.length),
            description: definition.description,
        }));
    }
    /** Build one capability item from a row record. */
    async itemForRow(record, views) {
        const ownership = record.inserted ? 'inserted' : 'profile';
        return this.buildItem({
            record,
            ownership,
            view: views.get(record.serverName),
            disabled: !record.enabled,
        });
    }
    /** Build one capability item from a manager `servers` entry. */
    async itemForManager(name, config, views) {
        return this.buildItem({
            record: { serverName: name, config, failed: false, id: '' },
            ownership: 'manager',
            view: views.get(name),
            disabled: config.enabled === false,
        });
    }
    /** Shared item construction for every ownership. */
    async buildItem(options) {
        const { record, view, disabled } = options;
        const raw = record.config;
        const mapped = record.failed
            ? { status: 'failed', detail: record.diagnostic ?? '插件启动失败' }
            : disabled
                ? { status: 'disabled', detail: undefined }
                : mapMcpStatus(view?.status);
        const redacted = redactConfig(raw);
        const tools = view?.status.state === 'connected' ? this.toolsFor(record.serverName) : [];
        const needsCredential = await this.needsCredentialValue(raw);
        const count = toolCountOf(view?.status);
        return {
            key: capabilityKey('mcp', record.serverName),
            kind: 'mcp',
            name: record.serverName,
            description: this.describe(record.config),
            status: mapped.status,
            ...(mapped.detail === undefined ? {} : { statusDetail: mapped.detail }),
            source: options.ownership === 'inserted' ? 'user-dsh' : options.ownership === 'profile' ? 'profile-dsh' : 'dsh-config',
            sourceLabel: options.ownership === 'inserted'
                ? 'DSH · Profile Patch'
                : options.ownership === 'profile'
                    ? 'DSH · Bundle'
                    : 'DSH · mcpManager.servers',
            owner: 'dsh',
            target: raw.transport === 'streamable-http'
                ? String(redacted.value.url ?? '')
                : targetOf(raw),
            transport: raw.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
            tools,
            ...(count === undefined ? {} : { toolCount: count }),
            toolCountKnown: view?.status.state === 'connected',
            config: redacted.value,
            redactedFields: redacted.masked.map(field => field.path),
            needsCredential,
            installedScopes: ['dsh'],
            managed: this.managedInfo(record, options.ownership),
        };
    }
    /** Decide what the page may do with one item. */
    managedInfo(record, ownership) {
        if (ownership === 'inserted') {
            return {
                ...(record.id.length === 0 ? {} : { rowId: record.id }),
                ...(record.entryId === undefined ? {} : { entryId: record.entryId }),
                serverName: record.serverName,
                canEdit: true,
                canToggle: record.entryId !== undefined,
                canRestart: record.entryId !== undefined,
                canRemove: true,
            };
        }
        if (ownership === 'profile') {
            return {
                ...(record.id.length === 0 ? {} : { rowId: record.id }),
                ...(record.entryId === undefined ? {} : { entryId: record.entryId }),
                serverName: record.serverName,
                canEdit: false,
                canToggle: record.entryId !== undefined,
                canRestart: record.entryId !== undefined,
                canRemove: false,
                readOnlyReason: 'bundle-or-inherited',
            };
        }
        return {
            serverName: record.serverName,
            canEdit: false,
            canToggle: false,
            // Manager entries have no Loader row, so neither toggle nor restart is
            // addressable from here; the spec requires disabling both.
            canRestart: false,
            canRemove: false,
            readOnlyReason: 'manager-config',
        };
    }
    /** One-line description for a server card. */
    describe(config) {
        const transport = config.transport === 'streamable-http' ? '远程 Streamable HTTP' : '本地 stdio';
        const target = targetOf(config);
        return target.length === 0 ? `${transport} MCP 服务` : `${transport} · ${target}`;
    }
    /**
     * The rows, inherited entries and warnings for one snapshot.
     * @returns items in profile order, followed by inherited manager entries.
     */
    async list() {
        const warnings = [];
        const views = new Map();
        try {
            for (const view of this.manager.list())
                views.set(view.name, view);
        }
        catch (error) {
            warnings.push(`MCP 管理器不可用：${errorText(error)}`);
        }
        const items = [];
        const seen = new Set();
        for (const record of await this.rows()) {
            seen.add(record.serverName);
            items.push(await this.itemForRow(record, views));
        }
        for (const [name, config] of Object.entries(this.managerServers())) {
            if (seen.has(name))
                continue;
            items.push(await this.itemForManager(name, config, views));
        }
        for (const view of views.values()) {
            if (view.configured || seen.has(view.name))
                continue;
            warnings.push(`MCP 服务「${view.name}」有未完成的清理记录，未生成能力项。`);
        }
        return { items, warnings };
    }
    /** All server names known to the rows, the manager config and the runtime. */
    async knownNames() {
        const names = new Set();
        for (const record of await this.rows())
            names.add(record.serverName);
        for (const name of Object.keys(this.managerServers()))
            names.add(name);
        for (const view of this.manager.list())
            names.add(view.name);
        return names;
    }
    /**
     * Every server name DSH knows, including inherited manager entries.
     * @returns the names.
     */
    async names() {
        return this.knownNames();
    }
    /** Row ids already used by any Loader entry. */
    takenRowIds() {
        return new Set([...this.ctx.loader.entries()].map(entry => entry.options.id));
    }
    /** Find the row record for one server name. */
    async rowFor(name) {
        const records = await this.rows();
        return records.find(record => record.serverName === name);
    }
    /** Find one row by server name or throw. */
    async requireRow(name) {
        const row = await this.rowFor(name);
        if (row === undefined) {
            if (this.managerServers()[name] !== undefined) {
                throw hubError('capability-hub/read-only', `MCP 服务「${name}」来自 mcpManager.servers 配置`, {
                    key: capabilityKey('mcp', name),
                    reason: 'manager-config',
                });
            }
            throw hubError('capability-hub/not-found', `未找到 MCP 服务「${name}」`, { key: capabilityKey('mcp', name) });
        }
        return row;
    }
    /** Refuse an operation that needs an inserted row. */
    requireInserted(row) {
        if (row.inserted)
            return;
        throw hubError('capability-hub/read-only', `MCP 服务「${row.serverName}」由 profile 或 bundle 提供，只能启停或重启`, {
            key: capabilityKey('mcp', row.serverName),
            reason: 'bundle-or-inherited',
        });
    }
    /** Build the row config a draft describes. */
    configFromDraft(draft, serverName) {
        const config = { serverName, transport: draft.transport };
        if (draft.transport === 'stdio') {
            config.command = draft.command ?? '';
            config.args = draft.args ?? [];
            config.env = draft.env ?? {};
            config.cwd = draft.cwd ?? '';
        }
        else {
            config.url = draft.url ?? '';
            config.headers = draft.headers ?? {};
        }
        if (draft.toolCallTimeoutMs !== undefined)
            config.toolCallTimeoutMs = draft.toolCallTimeoutMs;
        if (draft.startupTimeoutMs !== undefined)
            config.startupTimeoutMs = draft.startupTimeoutMs;
        return config;
    }
    /**
     * Move plaintext secrets into the credentials store and leave placeholders.
     * A placeholder copied from a draft is written from the Host-side plaintext
     * stash, so saving an untouched draft keeps the secret working.
     * @param serverName - server the references belong to.
     * @param config - raw config that may hold plaintext secrets.
     * @returns the config with secrets replaced.
     */
    async secretize(serverName, config) {
        const taken = new Set();
        collectRefs(config, taken);
        const transformed = placeholderConfig(config, (path) => {
            const ref = credentialRefFor(serverName, path, taken);
            taken.add(ref);
            return ref;
        });
        const plaintext = transformed.masked.filter(field => field.value !== undefined && field.ref !== undefined);
        const stashed = [...new Set(transformed.masked.flatMap(field => field.ref === undefined ? [] : [field.ref]))]
            .filter(ref => this.credentialDrafts.has(ref));
        if (plaintext.length > 0 || stashed.length > 0) {
            const credentials = this.credentials;
            if (credentials === undefined) {
                throw hubError('capability-hub/credentials-unavailable', '凭据服务未挂载，无法安全保存密钥字段', {
                    refs: plaintext.map(field => field.ref ?? ''),
                });
            }
            for (const field of plaintext) {
                if (field.ref === undefined || field.value === undefined)
                    continue;
                await credentials.set(field.ref, field.value);
                this.credentialDrafts.delete(field.ref);
            }
            for (const ref of stashed) {
                const value = this.credentialDrafts.get(ref);
                if (value === undefined)
                    continue;
                await credentials.set(ref, value);
            }
        }
        return transformed.value;
    }
    /**
     * Install one server row.
     * @param value - draft from the Client.
     * @returns the install result with an undo token.
     */
    async install(value) {
        const draft = parseMcpDraftInput(value);
        return this.queue.run(async () => {
            if (!SERVER_NAME.test(draft.name)) {
                throw hubError('capability-hub/invalid-input', 'MCP 服务名只能包含字母、数字、下划线或连字符，且不超过 32 个字符', { field: 'name' });
            }
            const taken = await this.knownNames();
            if ([...taken].some(name => normalizeMcpKey(name) === normalizeMcpKey(draft.name))) {
                throw hubError('capability-hub/conflict', `MCP 服务「${draft.name}」已存在`, { key: capabilityKey('mcp', draft.name) });
            }
            const config = await this.secretize(draft.name, this.configFromDraft(draft, draft.name));
            const patchId = rowIdFor(draft.name, this.takenRowIds());
            await this.ctx.configEditor.insert({ id: patchId, name: MCP_ROW_MODULE, config });
            const undoToken = this.undo.register(async () => {
                const row = await this.rowFor(draft.name);
                if (row !== undefined)
                    await this.ctx.configEditor.remove(row.entry);
            });
            this.activity.append('install', `安装 MCP 服务「${draft.name}」`, true);
            return { items: [{ key: capabilityKey('mcp', draft.name), name: draft.name, ok: true }], undoToken };
        });
    }
    /**
     * Update one inserted row. The server name never changes.
     * @param name - current server name.
     * @param value - new draft.
     * @returns the mutation result.
     */
    async update(name, value) {
        const draft = parseMcpDraftInput(value);
        return this.queue.run(async () => {
            const row = await this.requireRow(name);
            this.requireInserted(row);
            if (draft.name !== name) {
                throw hubError('capability-hub/invalid-input', 'MCP 服务名创建后不可修改，请卸载后重新安装', { field: 'name' });
            }
            const previous = row.config;
            const restored = restoreMasks(this.configFromDraft(draft, name), previous);
            const config = await this.secretize(name, restored);
            await this.ctx.configEditor.editRow(row.entry, () => config);
            const undoToken = this.undo.register(async () => {
                const current = await this.rowFor(name);
                if (current === undefined)
                    return;
                await this.ctx.configEditor.editRow(current.entry, () => previous);
            });
            this.activity.append('update', `更新 MCP 服务「${name}」`, true);
            return { ok: true, message: `已保存「${name}」`, undoToken };
        });
    }
    /**
     * Remove one inserted row.
     * @param name - server name.
     * @returns the mutation result.
     */
    async remove(name) {
        return this.queue.run(async () => {
            const row = await this.requireRow(name);
            this.requireInserted(row);
            const config = row.config;
            const id = row.id;
            await this.ctx.configEditor.remove(row.entry);
            const undoToken = this.undo.register(async () => {
                await this.ctx.configEditor.insert({ id, name: MCP_ROW_MODULE, config });
            });
            this.activity.append('remove', `移除 MCP 服务「${name}」`, true);
            return { ok: true, message: `已移除「${name}」，可在 5 秒内撤销`, undoToken };
        });
    }
    /**
     * Switch one row on or off through the plugin manager.
     * @param name - server name.
     * @param enabled - desired enablement.
     * @returns the mutation result with the manager's application outcome.
     */
    async setEnabled(name, enabled) {
        return this.queue.run(async () => {
            const row = await this.requireRow(name);
            if (row.entryId === undefined) {
                throw hubError('capability-hub/read-only', `MCP 服务「${name}」的插件行不可寻址，无法切换启停`, {
                    key: capabilityKey('mcp', name),
                    reason: 'unaddressable',
                });
            }
            const result = await this.ctx.pluginManager.setPluginEnabled(row.entryId, enabled);
            if (result.application === 'failed') {
                throw hubError('capability-hub/io-failed', result.error?.diagnostic ?? '切换失败', {
                    path: 'pluginManager.setPluginEnabled',
                    message: result.error?.diagnostic ?? '切换失败',
                });
            }
            const undoToken = this.undo.register(async () => {
                const current = await this.rowFor(name);
                if (current?.entryId !== undefined) {
                    await this.ctx.pluginManager.setPluginEnabled(current.entryId, !enabled);
                }
            });
            this.activity.append('toggle', `${enabled ? '启用' : '停用'} MCP 服务「${name}」`, true);
            return {
                ok: true,
                ...(result.changed === false ? { message: '配置已是最新状态' } : {}),
                ...(result.application === undefined || result.application === 'cancelled'
                    ? {}
                    : { application: result.application }),
                ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
                undoToken,
            };
        });
    }
    /**
     * Restart one configured or registered server.
     * @param name - server name.
     * @returns the mutation result.
     */
    async restart(name) {
        return this.queue.run(async () => {
            const row = await this.requireRow(name);
            if (row.entryId === undefined) {
                throw hubError('capability-hub/read-only', `MCP 服务「${name}」的插件行不可寻址，无法重启`, {
                    key: capabilityKey('mcp', name),
                    reason: 'unaddressable',
                });
            }
            try {
                await this.manager.restart(name);
            }
            catch (error) {
                throw hubError('capability-hub/io-failed', `重启「${name}」失败：${errorText(error)}`, {
                    path: 'mcpManager.restart',
                    message: errorText(error),
                });
            }
            this.activity.append('restart', `重启 MCP 服务「${name}」`, false);
            return { ok: true, message: `已重启「${name}」` };
        });
    }
    /**
     * Probe one server without touching its live instance.
     * @param name - server name.
     * @returns tool names and any stage-classified failure.
     */
    async probe(name) {
        await this.requireRow(name);
        const controller = new AbortController();
        const timer = setTimeout(() => { controller.abort(); }, 15_000);
        timer.unref?.();
        try {
            const result = await this.manager.probe(name, { signal: controller.signal, timeoutMs: 12_000 });
            const names = result.toolNames ?? [];
            const prefix = `mcp__${name}__`;
            const definitions = new Map(this.ctx.tools.getAll().map(definition => [definition.name, definition]));
            const tools = names.map((raw) => {
                const definition = definitions.get(`${prefix}${raw}`);
                return { name: raw, description: definition?.description ?? '' };
            });
            if (!result.ok) {
                return {
                    ok: false,
                    tools: [],
                    toolCount: 0,
                    durationMs: result.durationMs,
                    error: { message: result.message ?? '探测失败', ...(result.stage === undefined ? {} : { stage: result.stage }) },
                };
            }
            return { ok: true, tools, toolCount: tools.length, durationMs: result.durationMs };
        }
        catch (error) {
            return {
                ok: false,
                tools: [],
                toolCount: 0,
                durationMs: 0,
                error: { message: errorText(error) },
            };
        }
        finally {
            clearTimeout(timer);
        }
    }
    /**
     * Build the edit draft for one inserted row: plaintext secrets become
     * `${credential:REF}` placeholders (or masks without a credentials service),
     * and the plaintext stays on the Host in `credentialDrafts`.
     * @param name - server name.
     * @returns the draft.
     */
    async draft(name) {
        const row = await this.requireRow(name);
        this.requireInserted(row);
        const raw = row.config;
        const credentials = this.credentials;
        if (credentials === undefined) {
            const redacted = redactConfig(raw);
            return {
                name,
                transport: raw.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
                config: redacted.value,
                credentialFields: redacted.masked.map(field => field.path),
                hasStoredSecrets: redacted.masked.some(field => field.value !== undefined),
            };
        }
        const taken = new Set();
        collectRefs(raw, taken);
        const transformed = placeholderConfig(raw, (path) => {
            const ref = credentialRefFor(name, path, taken);
            taken.add(ref);
            return ref;
        });
        for (const field of transformed.masked) {
            if (field.ref !== undefined && field.value !== undefined)
                this.credentialDrafts.set(field.ref, field.value);
        }
        return {
            name,
            transport: raw.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
            config: transformed.value,
            credentialFields: transformed.masked.map(field => field.path),
            hasStoredSecrets: transformed.masked.some(field => field.value !== undefined),
        };
    }
    /** Drop per-draft plaintext when the plugin unloads. */
    dispose() {
        this.credentialDrafts.clear();
    }
}
/** Export for tests: the value at a redaction path. */
export { valueAtPath };
/** Export for tests: the input validation error thrown by the parsers. */
export { InputError };
//# sourceMappingURL=dsh-mcp.js.map