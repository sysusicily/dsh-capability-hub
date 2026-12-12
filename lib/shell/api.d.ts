/**
 * Thin Client wrapper over the generated `capabilityHub` Remote. It unwraps the
 * `RemoteResult` branch into ordinary promises so the page never sees the
 * carrier's discriminated union, and it folds every failure into one readable
 * message the toast layer can show.
 */
import type { RemoteResult, TypertRemoteNamespace } from '@deepseek-ai/dsh-typert-protocol';
import type { AgentId, BulkImportResult, CatalogItem, HubSnapshot, InstallResult, McpEditDraft, MutationResult, ParsedMcpPreview, ProbeView, SkillArchiveInstallInput, SkillContentView, SkillInstallInput, UndoResult } from '../shared/types.js';
/** One Remote face as the mounted namespace exposes it. */
export type CapabilityHubFace = TypertRemoteNamespace<'capabilityHub'>;
/** A failed Remote call, preserving the Host error code. */
export declare class HubApiError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/**
 * Turn one Remote result into its value or a thrown `HubApiError`.
 * @param result - carrier result.
 * @returns the business value.
 */
export declare function unwrap<T>(result: RemoteResult<T>): T;
/** The operations the page performs. */
export interface HubApi {
    snapshot(): Promise<HubSnapshot>;
    watch(): AsyncIterable<HubSnapshot> & {
        dispose(): void;
    };
    parseMcpConfig(text: string): Promise<ParsedMcpPreview>;
    installParsed(token: string, indices: number[]): Promise<InstallResult>;
    installMcp(input: unknown): Promise<InstallResult>;
    updateMcp(name: string, input: unknown): Promise<MutationResult>;
    removeMcp(name: string): Promise<MutationResult>;
    setMcpEnabled(name: string, enabled: boolean): Promise<MutationResult>;
    restartMcp(name: string): Promise<MutationResult>;
    probeMcp(name: string): Promise<ProbeView>;
    getMcpDraft(name: string): Promise<McpEditDraft>;
    installSkill(input: SkillInstallInput): Promise<InstallResult>;
    installSkillArchive(input: SkillArchiveInstallInput): Promise<InstallResult>;
    removeSkill(name: string, agent?: AgentId): Promise<MutationResult>;
    setSkillEnabled(name: string, enabled: boolean): Promise<MutationResult>;
    restartSkill(name: string): Promise<MutationResult>;
    getSkillContent(name: string, agent?: AgentId): Promise<SkillContentView>;
    listCatalog(): Promise<CatalogItem[]>;
    installCatalog(names: string[]): Promise<BulkImportResult>;
    importCapabilities(keys: string[], target: 'dsh'): Promise<BulkImportResult>;
    restoreTrash(id: string): Promise<MutationResult>;
    discardTrash(id: string): Promise<MutationResult>;
    undo(token: string): Promise<UndoResult>;
    refresh(): Promise<void>;
}
/**
 * Bind the mounted namespace to the page's API surface.
 * @param face - `ctx.remote.capabilityHub`.
 * @returns promise-based operations.
 */
export declare function createApi(face: CapabilityHubFace): HubApi;
//# sourceMappingURL=api.d.ts.map