import type { Context } from '@deepseek-ai/cordis';
import type { AgentId } from '../shared/types.js';
/** Extra MCP files and Skill roots per third-party agent. */
export type AgentOverrides = Partial<Record<AgentId, {
    mcp?: string[];
    skills?: string[];
}>>;
/** Plugin configuration. */
export interface Config {
    /** Explicit `$DSH_HOME`; defaults to `DSH_HOME`, then `~/.dsh`. */
    dshHome?: string;
    /** Explicit shared agents root; defaults to `DSH_AGENTS_HOME`, then `~/.agents`. */
    agentsHome?: string;
    /** Workspace used for project-scoped files; defaults to the sandbox policy root or `process.cwd()`. */
    workspaceRoot?: string;
    /** Additional read-only paths by agent. */
    agents?: AgentOverrides;
}
/** Services this plugin needs before it can activate. */
export declare const inject: readonly ["configEditor", "pluginManager", "mcpManager", "tools", "skills"];
/** The plugin instance. */
export default class CapabilityHubPlugin {
    static inject: readonly ["configEditor", "pluginManager", "mcpManager", "tools", "skills"];
    constructor(ctx: Context, config?: Config);
}
/** Functional form for tests and callers that mount the plugin explicitly. */
export declare function apply(ctx: Context, config?: Config): void;
//# sourceMappingURL=index.d.ts.map