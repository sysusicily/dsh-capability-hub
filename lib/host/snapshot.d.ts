import type { Context } from '@deepseek-ai/cordis';
import type { HubSnapshot } from '../shared/types.js';
import { type AgentContext } from './interop/agents.js';
import type { ExternalScanner } from './interop/scan.js';
import type { DshMcpAdapter } from './dsh-mcp.js';
import type { DshSkillsAdapter } from './dsh-skills.js';
import type { ActivityLog } from './activity.js';
import type { TrashCatalog } from './trash.js';
interface BuilderDeps {
    ctx: Context;
    mcp: DshMcpAdapter;
    skills: DshSkillsAdapter;
    scanner: ExternalScanner;
    agentContext: AgentContext;
    activity: ActivityLog;
    trash: TrashCatalog;
    profilePatchPath: string;
}
/** Snapshot rebuild with a stable revision hash. */
export declare class SnapshotBuilder {
    private readonly deps;
    constructor(deps: BuilderDeps);
    /**
     * Build the current page state.
     * @returns the snapshot, with a content hash that changes only with content.
     */
    build(): Promise<HubSnapshot>;
}
export {};
//# sourceMappingURL=snapshot.d.ts.map