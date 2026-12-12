import type { Context } from '@deepseek-ai/cordis';
import type { CapabilityItem, InstallResult, MutationResult, SkillContentView } from '../shared/types.js';
import { type DisabledManifest } from './skills-state.js';
import type { ActivityLog } from './activity.js';
import type { SerialQueue } from './util.js';
import type { UndoRegistry } from './undo.js';
import { type TrashCatalog, type TrashSkillRecord } from './trash.js';
/** Name of the directory under `$DSH_HOME`. */
export declare const SKILLS_DIR = "skills";
interface AdapterDeps {
    ctx: Context;
    dshHome: string;
    workspaceRoot: string;
    /** Shared agents library, usually `~/.agents`. */
    agentsHome: string;
    queue: SerialQueue;
    undo: UndoRegistry;
    activity: ActivityLog;
    manifest: DisabledManifest;
    /** Recycle bin. Absent in tests that only exercise the 5-second undo. */
    trash?: TrashCatalog;
    /** Invalidate the mask provider's catalog cache after a manifest change. */
    invalidate: () => void;
}
/** Map a registry source to the label the page shows. */
export declare function skillSourceLabel(source: string): string;
/** DSH Skill adapter. */
export declare class DshSkillsAdapter {
    private readonly ctx;
    private readonly dshHome;
    private readonly workspaceRoot;
    private readonly agentsHome;
    private readonly queue;
    private readonly undo;
    private readonly activity;
    private readonly manifest;
    private readonly trash;
    private readonly invalidate;
    constructor(deps: AdapterDeps);
    private get root();
    private get trashRoot();
    /** Directories that hold the shared `user-agents` library. */
    private agentsSkillRoots;
    /**
     * Whether `target` sits inside `root` without being the root itself.
     * `direct` additionally requires a single path segment, so a skill removal
     * cannot take a parent that holds other skills.
     */
    private contained;
    /**
     * Whether a discovered skill can be removed. Bundled skills and anything in
     * the workspace stay. A skill is removable only from the user skills root
     * or the global agents library.
     */
    private canRemovePath;
    /** The Host's agent-preset roster, when this deployment mounts one. */
    private presetRoster;
    /**
     * Read the registry across the layers an Agent actually sees: the global
     * layer, then every agent preset's standing scope.
     *
     * Web and desktop profiles disable the Host `skill-filesystem` row and mount
     * local discovery inside each preset, so a global-only read publishes just the
     * deployment-registered skills and hides everything under `~/.dsh/skills`, the
     * project roots and the `AGENTS` roots. Each preset is read through a scope
     * lease and merged by normalized name with the nearest view winning, except
     * that a disabled mask keeps the card's disabled state.
     * @returns the merged summaries plus the names a preset still publishes while
     * a global mask hides them.
     */
    private observe;
    /** Snapshot the registry for the page's working directory; a broken registry reads as empty. */
    private snapshot;
    /** Build one card item for a skill summary or a stale manifest entry. */
    private itemFor;
    /**
     * List DSH skills, folding the disabled manifest into the registry view.
     * @returns items plus stale-manifest warnings.
     */
    list(): Promise<{
        items: CapabilityItem[];
        warnings: string[];
    }>;
    /**
     * Switch one skill off by masking it, or on by removing the mask.
     * @param name - skill name.
     * @param enabled - desired enablement.
     * @returns the mutation result with an undo token.
     */
    setEnabled(name: string, enabled: boolean): Promise<MutationResult>;
    /**
     * Validate the frontmatter of one source document and settle the install
     * name: the frontmatter `name` wins, and a requested name must agree with it.
     */
    private validateDocument;
    /**
     * Refuse a name that already exists as `<name>/` or `<name>.md`, or that any
     * registry source (project, bundled, agents, a disabled mask) already publishes.
     */
    private assertNameFree;
    /** Resolve a user-typed local path, expanding `~`. */
    private localPath;
    /** Copy one directory source into the user skills root. */
    private installDirectory;
    /** Copy one flat `.md` source into the user skills root; a `SKILL.md` path installs its directory. */
    private installFile;
    /** Clone a git source into a temporary directory and install it as a directory. */
    private installGit;
    /** Move one path into the trash and return its new location. */
    private moveToTrash;
    /** Wait for the filesystem watcher to publish a new skill, bounded. */
    private waitForSkill;
    /**
     * Finish an install that already produced `target`: clear any disabled record,
     * wait for the registry, then hand back a single undo token.
     */
    private finishInstall;
    /**
     * Install one skill from a directory, a flat markdown file or a Git URL.
     * @param value - install request from the Client.
     * @returns the per-item result and refresh hint.
     */
    install(value: unknown): Promise<InstallResult>;
    /**
     * Install one skill from an uploaded zip / tar / tar.gz archive.
     * @param value - `{ name, fileName, data }` with base64 `data`.
     * @returns the per-item result and refresh hint.
     */
    installArchive(value: unknown): Promise<InstallResult>;
    /**
     * Remove one user-installed skill by moving its files into the trash.
     * @param name - skill name.
     * @returns the mutation result with an undo token.
     */
    remove(name: string): Promise<MutationResult>;
    /**
     * Move one trashed DSH skill back to the path it was removed from.
     * @param record - recycle-bin record.
     */
    restoreTrash(record: TrashSkillRecord): Promise<void>;
    /**
     * Read one skill's definition for the drawer.
     * @param name - skill name.
     * @returns frontmatter plus a bounded body.
     */
    content(name: string): Promise<SkillContentView>;
    /**
     * Every skill name the registry currently publishes.
     * @returns normalized names.
     */
    names(): Promise<Set<string>>;
    /** Force a fresh registry observation after an install or external change. */
    refresh(): Promise<void>;
    /**
     * Re-read one skill from disk. Skills have no process to restart, so this is
     * a registry refresh bounded to one name.
     * @param name - skill name.
     * @returns the mutation result.
     */
    restart(name: string): Promise<MutationResult>;
    /** Whether a path is a skill directory the adapter could copy from (for tests). */
    sourceIsDirectory(path: string): Promise<boolean>;
    /** Write a markdown skill file directly; used by catalog installs that ship content. */
    writeSkillFile(name: string, markdown: string): Promise<string>;
}
export {};
//# sourceMappingURL=dsh-skills.d.ts.map