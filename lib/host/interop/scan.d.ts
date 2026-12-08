import type { AgentId } from '../../shared/types.js';
import { type AgentContext } from './agents.js';
import { type NormalizedServer } from './parse-config.js';
import { type ScannedSkill } from './skills.js';
/** One MCP server found in an external file. */
export interface ExternalMcp {
    agent: AgentId;
    file: string;
    server: NormalizedServer;
}
/** One skill found under an external root. */
export interface ExternalSkill {
    agent: AgentId;
    skill: ScannedSkill;
}
/** Everything the scanner found, plus what it could not read. */
export interface ExternalScan {
    mcp: ExternalMcp[];
    skills: ExternalSkill[];
    available: Partial<Record<AgentId, boolean>>;
    warnings: string[];
}
interface CachedFile {
    mtime: number;
    servers: NormalizedServer[];
    warnings: string[];
}
/** mtime-keyed cache so the 2s poll does not re-parse unchanged files. */
export declare class ScanCache {
    private readonly files;
    /**
     * Read one file through the cache.
     * @param file - path to read.
     * @param projectCwd - workspace used for Claude Code project selection.
     * @param expectServers - whether a missing server container is a warning.
     * @returns servers and warnings.
     */
    read(file: string, projectCwd: string, expectServers?: boolean): Promise<CachedFile>;
    /** Drop cache entries for a path, used after an import touches DSH only. */
    invalidate(file: string): void;
}
/** The scanner. */
export declare class ExternalScanner {
    private readonly context;
    private readonly cache;
    constructor(context: AgentContext);
    /**
     * Scan every external agent.
     * @returns servers, skills, availability and warnings.
     */
    scan(): Promise<ExternalScan>;
    /**
     * Find the source file that holds one server, for the Host-side import draft.
     * @param agent - owning agent.
     * @param name - normalized server name.
     * @returns the normalized server, or undefined.
     */
    findServer(agent: AgentId, name: string): Promise<NormalizedServer | undefined>;
    /**
     * Find one skill by normalized name under an agent's roots.
     * @param agent - owning agent.
     * @param name - normalized skill name.
     * @returns the scanned skill, or undefined.
     */
    findSkill(agent: AgentId, name: string): Promise<ScannedSkill | undefined>;
}
/** The path of a flat skill file inside a root, used by the installer. */
export declare function flatSkillPath(root: string, name: string): string;
export {};
//# sourceMappingURL=scan.d.ts.map