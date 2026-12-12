/**
 * Shared capability model. The Host builds these values, the Web Client renders
 * them, and the Remote wire carries them verbatim. Nothing secret crosses this
 * boundary: secrets are replaced by masks or `${credential:REF}` placeholders.
 */
/** One agent whose capabilities the Hub can show. `dsh` is the only writable one. */
export type AgentId = 'dsh' | 'claude' | 'cursor' | 'codebuddy' | 'workbuddy' | 'codex' | 'opencode' | 'antigravity' | 'gemini' | 'openclaw' | 'copilot' | 'kiro' | 'droid' | 'cline' | 'crush' | 'amp' | 'junie' | 'grok' | 'vibe' | 'kilo' | 'qwen' | 'kimi' | 'trae' | 'qoder';
/** The two capability families this page manages. */
export type CapabilityKind = 'mcp' | 'skill';
/**
 * Runtime or configuration state shown on a card. `configured` is the only
 * status a read-only third-party source can claim: the Hub never probes their
 * processes.
 */
export type CapabilityStatus = 'connected' | 'connecting' | 'reconnecting' | 'waiting-auth' | 'waiting-credential' | 'failed' | 'disabled' | 'enabled' | 'configured';
/** One agent identity as the sidebar and cards present it. */
export interface AgentView {
    id: AgentId;
    name: string;
    /** Two-letter chip label used by scope chips. */
    short: string;
    /** Brand color used by dots, avatars and origin chips. */
    color: string;
    /** Root path or short descriptor shown under the name. */
    sub: string;
    /** Configuration file the agent's MCP servers come from. */
    root: string;
    /** Only DSH is writable. */
    writable: boolean;
    /** Whether any configured path for this agent exists on this machine. */
    available: boolean;
}
/** One tool an MCP server advertises. */
export interface ToolView {
    name: string;
    description: string;
}
/** What the page may do with an item, decided by the Host. */
export interface ManagedInfo {
    /** Patch row id for a server inserted by this plugin. */
    rowId?: string;
    /** Loader entry id used by `pluginManager.setPluginEnabled`. */
    entryId?: string;
    /** Manager server name / tool namespace. */
    serverName?: string;
    canEdit: boolean;
    canToggle: boolean;
    canRestart: boolean;
    canRemove: boolean;
    /** Why the item is read-only: `bundle-or-inherited`, `manager-config`, `external`, ... */
    readOnlyReason?: string;
}
/** One agent's own copy of a skill. Folding keeps these so each view shows its path. */
export interface SkillPlace {
    agent: AgentId;
    source: string;
    sourceLabel: string;
    /** Instruction file for this copy. */
    target: string;
    skill?: SkillView;
}
/** Extra facts only skills carry. */
export interface SkillView {
    /** `SKILL.md` path, or the flat `.md` file. */
    path?: string;
    modelInvocable: boolean;
    userInvocable: boolean;
    /** `project-dsh` / `user-dsh` / `bundled` / ... */
    source: string;
    bodyExcerpt?: string;
    /**
     * The disabled mask lost to a nearer agent-preset layer, so the model
     * catalog still publishes this skill.
     */
    unenforced?: boolean;
}
/** One MCP server or Skill, merged across every agent that installs it. */
export interface CapabilityItem {
    /** `mcp:<normalized>` or `skill:<normalized>`. */
    key: string;
    kind: CapabilityKind;
    /** Display name; MCP uses the original server name, Skill the frontmatter name. */
    name: string;
    description: string;
    status: CapabilityStatus;
    /** Real diagnostic behind a failed / waiting status. */
    statusDetail?: string;
    /** `user-dsh` / `~/.claude/settings.json` / ... */
    source: string;
    sourceLabel: string;
    /** Agent that owns the copy this item currently presents. */
    owner: AgentId;
    /** Command line, URL, or instruction file path. */
    target: string;
    transport?: 'stdio' | 'streamable-http';
    tools: ToolView[];
    toolCount?: number;
    /** False for read-only sources the Host cannot probe, and while disconnected. */
    toolCountKnown: boolean;
    /** Redacted configuration for display. Never contains a raw secret. */
    config?: Record<string, unknown>;
    /** Paths of masked fields, such as `env.GITHUB_TOKEN` or `args[1]`. */
    redactedFields: string[];
    /** Whether the configuration still needs a credential value. */
    needsCredential: boolean;
    /** Every agent known to install this capability. */
    installedScopes: AgentId[];
    /**
     * Agents whose copy may be uninstalled. User-level skills and the global
     * `~/.agents` library are listed; project copies are omitted. Absent on
     * older snapshots, where `managed.canRemove` still decides.
     */
    removableScopes?: AgentId[];
    updatedAt?: number;
    skill?: SkillView;
    /**
     * Per-agent copies of a skill. Present when the same skill exists in more
     * than one agent. `source` and `target` stay with the owner (DSH wins); the
     * drawer uses the place that matches the agent currently in view.
     */
    skillPlaces?: SkillPlace[];
    managed: ManagedInfo;
    error?: {
        message: string;
        stage?: string;
    };
}
/** One recorded operation in this Host session. */
export interface ActivityEntry {
    id: string;
    /** Milliseconds since epoch. */
    at: number;
    /** Machine-readable action, such as `install` / `remove` / `toggle`. */
    action: string;
    /** Chinese one-line description shown by the activity modal. */
    text: string;
    /** Whether an undo was offered for this operation. */
    undoable: boolean;
}
/** One uninstalled skill or MCP the recycle bin can restore. Payloads stay on the Host. */
export interface TrashItem {
    id: string;
    kind: CapabilityKind;
    name: string;
    /** Milliseconds since epoch. */
    removedAt: number;
    /** Where it was removed from, such as `DSH · User` or `Claude Code`. */
    origin: string;
}
/** The whole page state in one immutable value. */
export interface HubSnapshot {
    /** Stable content hash; the watch stream yields only when it changes. */
    revision: string;
    generatedAt: number;
    agents: AgentView[];
    items: CapabilityItem[];
    activity: ActivityEntry[];
    /** Uninstalled skills and MCP servers that can still be restored. */
    trash: TrashItem[];
    /** How many external capabilities DSH does not have. */
    bridgeMissingCount: number;
    /** Parse / read problems that did not stop the snapshot. */
    warnings: string[];
    /** Whether the credentials service (writable secret store) is mounted. */
    credentialsAvailable: boolean;
    /** The active profile's patch file, shown by the install dialog. */
    profilePatchPath?: string;
}
/** A raw MCP server draft as the Host stores it (plaintext present only on the Host). */
export interface McpDraftInput {
    name: string;
    description?: string;
    transport: 'stdio' | 'streamable-http';
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    cwd?: string;
    url?: string;
    headers?: Record<string, string>;
    toolCallTimeoutMs?: number;
    startupTimeoutMs?: number;
}
/** One item of a parsed paste preview. Secrets are already masked. */
export interface ParsedMcpItem {
    name: string;
    description: string;
    transport: 'stdio' | 'streamable-http';
    target: string;
    /** Already installed under this name in DSH. */
    exists: boolean;
    needsCredential: boolean;
    redactedFields: string[];
}
/** Host-side result of parsing pasted configuration. */
export interface ParsedMcpPreview {
    /** One-shot token consumed by `installParsed`; secrets stay on the Host. */
    token: string;
    items: ParsedMcpItem[];
    warnings: string[];
}
/** Per-item outcome of a bulk install. */
export interface InstallItemResult {
    key: string;
    name: string;
    ok: boolean;
    skipped?: boolean;
    error?: string;
}
/** Outcome of one install or bulk import. */
export interface InstallResult {
    items: InstallItemResult[];
    /** Token for the 5-second undo window. */
    undoToken?: string;
    /** Skill installation is waiting for the filesystem watcher. */
    pendingRefresh?: boolean;
}
/** Outcome of one mutation. */
export interface MutationResult {
    ok: boolean;
    message?: string;
    undoToken?: string;
    /** Present when enablement is deferred or overridden. */
    application?: 'applied' | 'restart-required' | 'overridden';
    restartReason?: string;
}
/** Result of probing one MCP server. */
export interface ProbeView {
    ok: boolean;
    tools: ToolView[];
    toolCount: number;
    /** Stage that failed, plus the diagnostic. */
    error?: {
        stage?: string;
        message: string;
    };
    durationMs: number;
}
/** The edit draft for one MCP server. Secret values are placeholders. */
export interface McpEditDraft {
    name: string;
    transport: 'stdio' | 'streamable-http';
    /** Raw config with secrets replaced by `${credential:REF}`. */
    config: Record<string, unknown>;
    /** Fields whose value is a credential placeholder. */
    credentialFields: string[];
    /** Existing plaintext secrets the Host still holds untouched. */
    hasStoredSecrets: boolean;
}
/** Where a skill comes from when installing. */
export type SkillSourceInput = {
    kind: 'directory';
    value: string;
} | {
    kind: 'file';
    value: string;
} | {
    kind: 'git';
    value: string;
};
/**
 * Install one skill from a directory, a `.md` file, or a Git URL. Without
 * `name` the Host installs under the `SKILL.md` frontmatter name; with it the
 * two must agree.
 */
export interface SkillInstallInput {
    name?: string;
    source: SkillSourceInput;
    description?: string;
}
/**
 * Install one skill from an uploaded archive. `data` is standard base64; the
 * Host decodes it in memory and never writes the original upload to disk.
 */
export interface SkillArchiveInstallInput {
    /** Optional; defaults to the `SKILL.md` frontmatter name. */
    name?: string;
    /** Original file name, used to read the extension and for diagnostics. */
    fileName: string;
    /** Base64 of the compressed archive. */
    data: string;
}
/** The definition drawer's content. */
export interface SkillContentView {
    name: string;
    description: string;
    /** `SKILL.md` with frontmatter, body truncated by the Host. */
    markdown: string;
    truncated: boolean;
    path?: string;
}
/** One bundled index entry. */
export interface CatalogItem {
    name: string;
    kind: CapabilityKind;
    description: string;
    transport?: 'stdio' | 'streamable-http';
    tags?: string[];
    installs?: number;
    /** Present for an entry whose files ship with this package. */
    source?: string;
}
/** Outcome of a bulk import / catalog install. */
export interface BulkImportResult {
    items: InstallItemResult[];
    undoToken?: string;
    requested: number;
    installed: number;
    skipped: number;
    failed: number;
}
/** Outcome of an undo attempt. */
export interface UndoResult {
    status: 'undone' | 'expired' | 'unknown';
    message?: string;
}
//# sourceMappingURL=types.d.ts.map