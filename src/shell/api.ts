/**
 * Thin Client wrapper over the generated `capabilityHub` Remote. It unwraps the
 * `RemoteResult` branch into ordinary promises so the page never sees the
 * carrier's discriminated union, and it folds every failure into one readable
 * message the toast layer can show.
 */
import type { RemoteResult, TypertRemoteNamespace } from '@deepseek-ai/dsh-typert-protocol'
import type {
  AgentId, BulkImportResult, CatalogItem, HubSnapshot, InstallResult, McpEditDraft,
  MutationResult, ParsedMcpPreview, ProbeView, SkillArchiveInstallInput, SkillContentView, SkillInstallInput,
  UndoResult,
} from '../shared/types.js'

/** One Remote face as the mounted namespace exposes it. */
export type CapabilityHubFace = TypertRemoteNamespace<'capabilityHub'>

/** A failed Remote call, preserving the Host error code. */
export class HubApiError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'HubApiError'
    this.code = code
  }
}

/**
 * Turn one Remote result into its value or a thrown `HubApiError`.
 * @param result - carrier result.
 * @returns the business value.
 */
export function unwrap<T>(result: RemoteResult<T>): T {
  if (result.ok) return result.value
  const failure = result.error as { code?: unknown; message?: unknown }
  const code = typeof failure.code === 'string' ? failure.code : 'capability-hub/failed'
  const message = typeof failure.message === 'string' && failure.message.length > 0
    ? failure.message
    : '本地管理 API 调用失败'
  throw new HubApiError(code, message)
}

/** The operations the page performs. */
export interface HubApi {
  snapshot(): Promise<HubSnapshot>
  watch(): AsyncIterable<HubSnapshot> & { dispose(): void }
  parseMcpConfig(text: string): Promise<ParsedMcpPreview>
  installParsed(token: string, indices: number[]): Promise<InstallResult>
  installMcp(input: unknown): Promise<InstallResult>
  updateMcp(name: string, input: unknown): Promise<MutationResult>
  removeMcp(name: string): Promise<MutationResult>
  setMcpEnabled(name: string, enabled: boolean): Promise<MutationResult>
  restartMcp(name: string): Promise<MutationResult>
  probeMcp(name: string): Promise<ProbeView>
  getMcpDraft(name: string): Promise<McpEditDraft>
  installSkill(input: SkillInstallInput): Promise<InstallResult>
  installSkillArchive(input: SkillArchiveInstallInput): Promise<InstallResult>
  removeSkill(name: string, agent?: AgentId): Promise<MutationResult>
  setSkillEnabled(name: string, enabled: boolean): Promise<MutationResult>
  restartSkill(name: string): Promise<MutationResult>
  getSkillContent(name: string, agent?: AgentId): Promise<SkillContentView>
  listCatalog(): Promise<CatalogItem[]>
  installCatalog(names: string[]): Promise<BulkImportResult>
  importCapabilities(keys: string[], target: 'dsh'): Promise<BulkImportResult>
  restoreTrash(id: string): Promise<MutationResult>
  discardTrash(id: string): Promise<MutationResult>
  undo(token: string): Promise<UndoResult>
  refresh(): Promise<void>
}

/**
 * Bind the mounted namespace to the page's API surface.
 * @param face - `ctx.remote.capabilityHub`.
 * @returns promise-based operations.
 */
export function createApi(face: CapabilityHubFace): HubApi {
  return {
    async snapshot() {
      return unwrap(await face.snapshot())
    },
    watch() {
      return face.watch()
    },
    async parseMcpConfig(text) {
      return unwrap(await face.parseMcpConfig(text))
    },
    async installParsed(token, indices) {
      return unwrap(await face.installParsed(token, indices))
    },
    async installMcp(input) {
      return unwrap(await face.installMcp(input))
    },
    async updateMcp(name, input) {
      return unwrap(await face.updateMcp(name, input))
    },
    async removeMcp(name) {
      return unwrap(await face.removeMcp(name))
    },
    async setMcpEnabled(name, enabled) {
      return unwrap(await face.setMcpEnabled(name, enabled))
    },
    async restartMcp(name) {
      return unwrap(await face.restartMcp(name))
    },
    async probeMcp(name) {
      return unwrap(await face.probeMcp(name))
    },
    async getMcpDraft(name) {
      return unwrap(await face.getMcpDraft(name))
    },
    async installSkill(input) {
      return unwrap(await face.installSkill(input))
    },
    async installSkillArchive(input) {
      return unwrap(await face.installSkillArchive(input))
    },
    async removeSkill(name, agent = 'dsh') {
      return unwrap(await face.removeSkill(name, agent))
    },
    async setSkillEnabled(name, enabled) {
      return unwrap(await face.setSkillEnabled(name, enabled))
    },
    async restartSkill(name) {
      return unwrap(await face.restartSkill(name))
    },
    async getSkillContent(name, agent = 'dsh') {
      return unwrap(await face.getSkillContent(name, agent))
    },
    async listCatalog() {
      return unwrap(await face.listCatalog())
    },
    async installCatalog(names) {
      return unwrap(await face.installCatalog(names))
    },
    async importCapabilities(keys, target) {
      return unwrap(await face.importCapabilities(keys, target))
    },
    async restoreTrash(id) {
      return unwrap(await face.restoreTrash(id))
    },
    async discardTrash(id) {
      return unwrap(await face.discardTrash(id))
    },
    async undo(token) {
      return unwrap(await face.undo(token))
    },
    async refresh() {
      return unwrap(await face.refresh())
    },
  }
}
