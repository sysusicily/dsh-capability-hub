/**
 * DSH MCP adapter: merges rows this plugin inserted, rows other profile layers
 * contribute, and `mcpManager.config.servers` entries into one view, and owns
 * every write to them.
 *
 * DSH 0.2.3 writes one Loader row per server (`insert` / `editRow` / `remove`).
 * Official 0.2.2-rc.5 has none of those methods: a server is a key of the
 * `mcp-manager` row's `servers` dictionary, edited through `configEditor.edit`.
 * The adapter picks the path the running host actually implements.
 *
 * The adapter never lets a plaintext secret reach the Client. Reading masks or
 * replaces secrets with `${credential:REF}` placeholders; writing stores new
 * plaintext in `ctx.credentials` when it is mounted and refuses the write when
 * it is not.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { CapabilityItem, InstallResult, McpEditDraft, MutationResult, ProbeView } from '../shared/types.js';
import { InputError } from '../shared/parse.js';
import type { ActivityLog } from './activity.js';
import type { SerialQueue } from './util.js';
import type { UndoRegistry } from './undo.js';
import type { TrashCatalog, TrashMcpRecord } from './trash.js';
/** The module a server row instantiates. Present from DSH 0.2.3. */
export declare const MCP_ROW_MODULE = "@deepseek-ai/dsh-mcp-manager/server";
interface AdapterDeps {
    ctx: Context;
    queue: SerialQueue;
    undo: UndoRegistry;
    activity: ActivityLog;
    /** Recycle bin. Absent in tests that only exercise the 5-second undo. */
    trash?: TrashCatalog;
}
/** Read a value at a redaction path (`env.TOKEN`, `args[1]`). */
declare function valueAtPath(config: Record<string, unknown>, path: string): unknown;
/** DSH MCP adapter. */
export declare class DshMcpAdapter {
    private readonly ctx;
    private readonly queue;
    private readonly undo;
    private readonly trash;
    private readonly activity;
    /** Plaintext secrets lifted out of a config for a draft, keyed by reference. */
    private readonly credentialDrafts;
    constructor(deps: AdapterDeps);
    private get manager();
    private get credentials();
    /** Whether the credentials service (writable secret store) is mounted. */
    get credentialsAvailable(): boolean;
    /** The manager's inherited `servers` entries. */
    private managerServers;
    /**
     * Whether this host can persist one Loader row per server.
     * Official 0.2.2-rc.5 only has `edit` on the manager row.
     */
    private usesServerRows;
    /** The mcp-manager Loader row, preferring the bundle id `mcp-manager`. */
    private managerEntry;
    /**
     * Servers the profile patch writes onto the manager row.
     * Keys here are the ones this page may edit on a 0.2.2 host.
     */
    private overrideServers;
    /**
     * Replace the manager row's `servers` map and reconcile it.
     * @param change - derive the next map from the current one.
     */
    private editServers;
    /** One profile-owned dictionary server, shaped like a row record. */
    private dictionaryRow;
    /** Loader entries whose module is the MCP server row, one per row id. */
    private rowEntries;
    /** Plugin inventory, used to find entry ids and effective enablement. */
    private pluginList;
    /** Build row records with ownership decided by the profile patch. */
    private rows;
    /** Whether the credentials service reports every placeholder in the config as configured. */
    private needsCredentialValue;
    /** Tools the live registry advertises for one server namespace. */
    private toolsFor;
    /** Build one capability item from a row record. */
    private itemForRow;
    /** Build one capability item from a manager `servers` entry. */
    private itemForManager;
    /** Shared item construction for every ownership. */
    private buildItem;
    /** Decide what the page may do with one item. */
    private managedInfo;
    /** One-line description for a server card. */
    private describe;
    /**
     * The rows, inherited entries and warnings for one snapshot.
     * @returns items in profile order, followed by inherited manager entries.
     */
    list(): Promise<{
        items: CapabilityItem[];
        warnings: string[];
    }>;
    /** All server names known to the rows, the manager config and the runtime. */
    private knownNames;
    /**
     * Every server name DSH knows, including inherited manager entries.
     * @returns the names.
     */
    names(): Promise<Set<string>>;
    /** Row ids already used by any Loader entry. */
    private takenRowIds;
    /** Find the row record for one server name. */
    private rowFor;
    /** Find one row by server name or throw. */
    private requireRow;
    /** Refuse an operation that needs an inserted row. */
    private requireInserted;
    /** Build the row config a draft describes. */
    private configFromDraft;
    /** Persist one server as its own Loader row. */
    private insertRow;
    /** Persist one server as a key of the manager `servers` map. */
    private insertDictionary;
    /** Replace one server row's config. */
    private updateRow;
    /** Replace one dictionary entry, keeping its previous `enabled` flag. */
    private updateDictionary;
    /** Delete one server row. */
    private removeRow;
    /** Delete one dictionary entry. */
    private removeDictionary;
    /** Flip `enabled` on one dictionary entry. The manager restarts that server on its own. */
    private setDictionaryEnabled;
    /**
     * Move plaintext secrets into the credentials store and leave placeholders.
     * A placeholder copied from a draft is written from the Host-side plaintext
     * stash, so saving an untouched draft keeps the secret working.
     * @param serverName - server the references belong to.
     * @param config - raw config that may hold plaintext secrets.
     * @returns the config with secrets replaced.
     */
    private secretize;
    /**
     * Install one server row.
     * @param value - draft from the Client.
     * @returns the install result with an undo token.
     */
    install(value: unknown): Promise<InstallResult>;
    /**
     * Update one inserted row. The server name never changes.
     * @param name - current server name.
     * @param value - new draft.
     * @returns the mutation result.
     */
    update(name: string, value: unknown): Promise<MutationResult>;
    /**
     * Remove one inserted row.
     * @param name - server name.
     * @returns the mutation result.
     */
    remove(name: string): Promise<MutationResult>;
    /**
     * Insert one trashed MCP server again.
     * @param record - recycle-bin record.
     */
    restoreTrash(record: TrashMcpRecord): Promise<void>;
    /**
     * Switch one row on or off through the plugin manager.
     * @param name - server name.
     * @param enabled - desired enablement.
     * @returns the mutation result with the manager's application outcome.
     */
    setEnabled(name: string, enabled: boolean): Promise<MutationResult>;
    /**
     * Restart one configured or registered server.
     * @param name - server name.
     * @returns the mutation result.
     */
    restart(name: string): Promise<MutationResult>;
    /**
     * Probe one server without touching its live instance.
     * @param name - server name.
     * @returns tool names and any stage-classified failure.
     */
    probe(name: string): Promise<ProbeView>;
    /**
     * Build the edit draft for one inserted row: plaintext secrets become
     * `${credential:REF}` placeholders (or masks without a credentials service),
     * and the plaintext stays on the Host in `credentialDrafts`.
     * @param name - server name.
     * @returns the draft.
     */
    draft(name: string): Promise<McpEditDraft>;
    /** Drop per-draft plaintext when the plugin unloads. */
    dispose(): void;
}
/** Export for tests: the value at a redaction path. */
export { valueAtPath };
/** Export for tests: the input validation error thrown by the parsers. */
export { InputError };
//# sourceMappingURL=dsh-mcp.d.ts.map