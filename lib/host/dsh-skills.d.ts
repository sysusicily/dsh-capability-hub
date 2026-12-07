import type { Context } from '@deepseek-ai/cordis';
import type { CapabilityItem, InstallResult, MutationResult, SkillContentView } from '../shared/types.js';
import { type DisabledManifest } from './skills-state.js';
import type { ActivityLog } from './activity.js';
import type { SerialQueue } from './util.js';
import type { UndoRegistry } from './undo.js';
/** Name of the directory under `$DSH_HOME`. */
export declare const SKILLS_DIR = "skills";
interface AdapterDeps {
    ctx: Context;
    dshHome: string;
    workspaceRoot: string;
    queue: SerialQueue;
    undo: UndoRegistry;
    activity: ActivityLog;
    manifest: DisabledManifest;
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
    private readonly queue;
    private readonly undo;
    private readonly activity;
    private readonly manifest;
    private readonly invalidate;
    constructor(deps: AdapterDeps);
    private get root();
    private get trashRoot();
    /** Directories under `$DSH_HOME/skills` this plugin may write. */
    private insideSkillsRoot;
    /** Whether a discovered skill can be removed (its files are ours to move). */
    private canRemovePath;
    /** Snapshot the registry for the page's working directory. */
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
    /** Read and validate the frontmatter of one source document. */
    private validateDocument;
    /** Copy one directory source into the user skills root. */
    private installDirectory;
    /** Copy one flat `.md` source into the user skills root. */
    private installFile;
    /** Clone a git source into a temporary directory and install it as a directory. */
    private installGit;
    /** Move one path into the trash and return its new location. */
    private moveToTrash;
    /** Wait for the filesystem watcher to publish a new skill, bounded. */
    private waitForSkill;
    /**
     * Install one skill from a directory, a flat markdown file or a Git URL.
     * @param value - install request from the Client.
     * @returns the per-item result and refresh hint.
     */
    install(value: unknown): Promise<InstallResult>;
    /**
     * Remove one user-installed skill by moving its files into the trash.
     * @param name - skill name.
     * @returns the mutation result with an undo token.
     */
    remove(name: string): Promise<MutationResult>;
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