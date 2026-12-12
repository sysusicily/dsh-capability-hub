/**
 * Client face of the Host `capabilityHub` Remote. The browser profile does not
 * pre-mount third-party namespaces, so this contribution is what creates
 * `remote.capabilityHub`; the types below are the generated-contract shape the
 * page consumes. Every wire argument is re-validated on the Host.
 */
import type { RemoteStreamHandle, RemoteResult, TypertRemoteContribution, TypertRemoteNamespace } from '@deepseek-ai/dsh-typert-protocol';
import type { BulkImportResult, CatalogItem, HubSnapshot, InstallResult, McpEditDraft, MutationResult, ParsedMcpPreview, ProbeView, SkillContentView, UndoResult } from '../shared/types.js';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteMap {
        /** Read the current page state. */
        'capabilityHub/snapshot'(): Promise<RemoteResult<HubSnapshot>>;
        /** Stream snapshots while their revision changes. */
        'capabilityHub/watch'(): RemoteStreamHandle<HubSnapshot, never>;
        'capabilityHub/parseMcpConfig'(text: string): Promise<RemoteResult<ParsedMcpPreview>>;
        'capabilityHub/installParsed'(token: string, indices: number[]): Promise<RemoteResult<InstallResult>>;
        'capabilityHub/installMcp'(input: unknown): Promise<RemoteResult<InstallResult>>;
        'capabilityHub/updateMcp'(name: string, input: unknown): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/removeMcp'(name: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/setMcpEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/restartMcp'(name: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/probeMcp'(name: string): Promise<RemoteResult<ProbeView>>;
        'capabilityHub/getMcpDraft'(name: string): Promise<RemoteResult<McpEditDraft>>;
        'capabilityHub/installSkill'(input: unknown): Promise<RemoteResult<InstallResult>>;
        'capabilityHub/installSkillArchive'(input: unknown): Promise<RemoteResult<InstallResult>>;
        'capabilityHub/removeSkill'(name: string, agentScope: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/setSkillEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/restartSkill'(name: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/getSkillContent'(name: string, agent: string): Promise<RemoteResult<SkillContentView>>;
        'capabilityHub/listCatalog'(): Promise<RemoteResult<CatalogItem[]>>;
        'capabilityHub/installCatalog'(names: string[]): Promise<RemoteResult<BulkImportResult>>;
        'capabilityHub/importCapabilities'(keys: string[], target: string): Promise<RemoteResult<BulkImportResult>>;
        'capabilityHub/restoreTrash'(id: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/discardTrash'(id: string): Promise<RemoteResult<MutationResult>>;
        'capabilityHub/undo'(token: string): Promise<RemoteResult<UndoResult>>;
        'capabilityHub/refresh'(): Promise<RemoteResult<void>>;
    }
    interface TypertRemoteNamespaceMap {
        capabilityHub: TypertRemoteNamespace<'capabilityHub'>;
    }
}
/** Mount this before reading `ctx.remote.capabilityHub`. Nothing else publishes the namespace. */
export declare const capabilityHubRemote: TypertRemoteContribution;
//# sourceMappingURL=remote.d.ts.map