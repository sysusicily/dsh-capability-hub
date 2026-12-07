import type { SkillCandidate, SkillDefinition, SkillLookupOptions, SkillProvider, SkillProviderControl } from '@deepseek-ai/dsh-skill';
/** Provider name shown in diagnostics. */
export declare const MASK_PROVIDER = "capability-hub-disabled";
/** One disabled skill. */
export interface DisabledEntry {
    name: string;
    path: string;
    /** Original discovery source, so the card still shows `user-dsh` etc. */
    source: string;
    description: string;
    disabledAt: number;
}
/** The on-disk disabled manifest. */
export declare class DisabledManifest {
    private readonly directory;
    private readonly logger?;
    private document;
    private warnings;
    private loaded;
    private lastMtime;
    constructor(directory: string, logger?: {
        warn(message: string, ...rest: unknown[]): void;
    } | undefined);
    /** Manifest path. */
    get path(): string;
    /**
     * Read the manifest, repairing a damaged file into a backup.
     * @returns current entries and any warning produced while reading.
     */
    load(): Promise<{
        entries: DisabledEntry[];
        warnings: string[];
    }>;
    /**
     * Reload when another process changed the file.
     * @returns true when the in-memory copy changed.
     */
    reloadIfChanged(): Promise<boolean>;
    /**
     * Current entries.
     * @returns a copy.
     */
    list(): DisabledEntry[];
    /**
     * Find one entry by normalized name.
     * @param name - skill name.
     * @returns the entry, or undefined.
     */
    find(name: string): DisabledEntry | undefined;
    /**
     * Add or replace one entry and persist.
     * @param entry - disabled skill.
     */
    add(entry: DisabledEntry): Promise<void>;
    /**
     * Remove one entry and persist; absent names are a no-op.
     * @param name - skill name.
     * @returns the removed entry, or undefined.
     */
    remove(name: string): Promise<DisabledEntry | undefined>;
    /**
     * Put one entry back without duplicating an existing name.
     * @param entry - entry recovered by undo.
     */
    restore(entry: DisabledEntry): Promise<void>;
    private persist;
}
/**
 * Provider that masks every disabled skill with a non-invocable definition.
 * Rank 0 beats every filesystem and bundled provider.
 */
export declare class DisabledSkillProvider implements SkillProvider {
    private readonly manifest;
    private readonly control;
    readonly name = "capability-hub-disabled";
    constructor(manifest: DisabledManifest, control: SkillProviderControl);
    list(_options: SkillLookupOptions): Promise<readonly SkillCandidate[]>;
    get(candidate: SkillCandidate, _options: SkillLookupOptions): Promise<SkillDefinition | undefined>;
}
/** Remove a stale manifest file when the plugin is uninstalled without cleanup. */
export declare function clearManifestFile(directory: string): Promise<void>;
//# sourceMappingURL=skills-state.d.ts.map