import type { BulkImportResult, CatalogItem, InstallResult, ParsedMcpPreview } from '../shared/types.js';
import type { ExternalScanner } from './interop/scan.js';
import type { DshMcpAdapter } from './dsh-mcp.js';
import type { DshSkillsAdapter } from './dsh-skills.js';
import type { SerialQueue } from './util.js';
import type { UndoRegistry } from './undo.js';
interface InstallDeps {
    queue: SerialQueue;
    undo: UndoRegistry;
    mcp: DshMcpAdapter;
    skills: DshSkillsAdapter;
    scanner: ExternalScanner;
}
/** Install pipelines shared by the Remote service. */
export declare class InstallCoordinator {
    private readonly queue;
    private readonly undo;
    private readonly mcp;
    private readonly skills;
    private readonly scanner;
    private readonly tokens;
    constructor(deps: InstallDeps);
    private get catalogDirectory();
    /**
     * Parse pasted MCP configuration into a masked, one-shot preview.
     * @param text - pasted JSON/JSONC/TOML.
     * @returns the preview token and items.
     */
    parseMcpConfig(text: unknown): Promise<ParsedMcpPreview>;
    private pruneTokens;
    /** Read and consume a paste token. */
    private takeToken;
    /**
     * Install selected items from a paste preview.
     * @param token - preview token.
     * @param indices - zero-based item indices.
     * @returns per-item results and a composite undo token.
     */
    installParsed(token: unknown, indices: unknown): Promise<InstallResult>;
    /** Register one undo that reverts several completed operations in reverse. */
    private composite;
    /**
     * Import capabilities from other agents by capability key.
     * @param keys - `mcp:`/`skill:` keys from the Client.
     * @param target - the only writable target.
     * @returns per-item results and a composite undo token.
     */
    importCapabilities(keys: readonly string[], target: string): Promise<BulkImportResult>;
    /** Read the package catalog. */
    private readCatalog;
    /**
     * List the local catalog.
     * @returns entries without internal installation fields.
     */
    listCatalog(): Promise<CatalogItem[]>;
    /**
     * Install catalog entries by name.
     * @param names - catalog entry names.
     * @returns per-item results and a composite undo token.
     */
    installCatalog(names: readonly string[]): Promise<BulkImportResult>;
    /** Drop every outstanding paste token. */
    dispose(): void;
}
export {};
//# sourceMappingURL=install.d.ts.map