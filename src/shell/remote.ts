/**
 * Client face of the Host `capabilityHub` Remote. The browser profile does not
 * pre-mount third-party namespaces, so this contribution is what creates
 * `remote.capabilityHub`; the types below are the generated-contract shape the
 * page consumes. Every wire argument is re-validated on the Host.
 */
import type {
  InvocationDescriptor, InvocationParameterDescriptor,
  RemoteStreamHandle, RemoteResult, TypertCodec,
  TypertRemoteContribution, TypertRemoteNamespace,
} from '@deepseek-ai/dsh-typert-protocol'
import type {
  BulkImportResult, CatalogItem, HubSnapshot, InstallResult, McpEditDraft,
  MutationResult, ParsedMcpPreview, ProbeView, SkillContentView, UndoResult,
} from '../shared/types.js'

/** Strict boundary codec. The gateway checks the mode; parsing stays local. */
function codec(typeSymbol: string, parse: (value: unknown) => unknown): TypertCodec {
  return {
    mode: 'strict',
    typeSymbol,
    create: () => ({ parse }),
    jsonSchema: { description: typeSymbol },
  }
}

const stringCodec = codec('string', (value) => {
  if (typeof value !== 'string') throw new Error('dsh-capability-hub: remote argument must be a string')
  return value
})

const booleanCodec = codec('boolean', (value) => {
  if (typeof value !== 'boolean') throw new Error('dsh-capability-hub: remote argument must be a boolean')
  return value
})

const numberListCodec = codec('number[]', (value) => {
  if (!Array.isArray(value) || value.some(entry => typeof entry !== 'number')) {
    throw new Error('dsh-capability-hub: remote argument must be a number array')
  }
  return value
})

const stringListCodec = codec('string[]', (value) => {
  if (!Array.isArray(value) || value.some(entry => typeof entry !== 'string')) {
    throw new Error('dsh-capability-hub: remote argument must be a string array')
  }
  return value
})

const jsonCodec = codec('json', value => value)

const snapshotCodec = codec('dsh-capability-hub#HubSnapshot', value => value)
const parsedPreviewCodec = codec('dsh-capability-hub#ParsedMcpPreview', value => value)
const installResultCodec = codec('dsh-capability-hub#InstallResult', value => value)
const mutationResultCodec = codec('dsh-capability-hub#MutationResult', value => value)
const probeViewCodec = codec('dsh-capability-hub#ProbeView', value => value)
const mcpDraftCodec = codec('dsh-capability-hub#McpEditDraft', value => value)
const skillContentCodec = codec('dsh-capability-hub#SkillContentView', value => value)
const catalogCodec = codec('dsh-capability-hub#CatalogItem[]', value => value)
const bulkResultCodec = codec('dsh-capability-hub#BulkImportResult', value => value)
const undoResultCodec = codec('dsh-capability-hub#UndoResult', value => value)
const voidCodec = codec('void', value => value)

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteMap {
    /** Read the current page state. */
    'capabilityHub/snapshot'(): Promise<RemoteResult<HubSnapshot>>
    /** Stream snapshots while their revision changes. */
    'capabilityHub/watch'(): RemoteStreamHandle<HubSnapshot, never>
    'capabilityHub/parseMcpConfig'(text: string): Promise<RemoteResult<ParsedMcpPreview>>
    'capabilityHub/installParsed'(token: string, indices: number[]): Promise<RemoteResult<InstallResult>>
    'capabilityHub/installMcp'(input: unknown): Promise<RemoteResult<InstallResult>>
    'capabilityHub/updateMcp'(name: string, input: unknown): Promise<RemoteResult<MutationResult>>
    'capabilityHub/removeMcp'(name: string): Promise<RemoteResult<MutationResult>>
    'capabilityHub/setMcpEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>
    'capabilityHub/restartMcp'(name: string): Promise<RemoteResult<MutationResult>>
    'capabilityHub/probeMcp'(name: string): Promise<RemoteResult<ProbeView>>
    'capabilityHub/getMcpDraft'(name: string): Promise<RemoteResult<McpEditDraft>>
    'capabilityHub/installSkill'(input: unknown): Promise<RemoteResult<InstallResult>>
    'capabilityHub/installSkillArchive'(input: unknown): Promise<RemoteResult<InstallResult>>
    'capabilityHub/removeSkill'(name: string): Promise<RemoteResult<MutationResult>>
    'capabilityHub/setSkillEnabled'(name: string, enabled: boolean): Promise<RemoteResult<MutationResult>>
    'capabilityHub/restartSkill'(name: string): Promise<RemoteResult<MutationResult>>
    'capabilityHub/getSkillContent'(name: string): Promise<RemoteResult<SkillContentView>>
    'capabilityHub/listCatalog'(): Promise<RemoteResult<CatalogItem[]>>
    'capabilityHub/installCatalog'(names: string[]): Promise<RemoteResult<BulkImportResult>>
    'capabilityHub/importCapabilities'(keys: string[], target: string): Promise<RemoteResult<BulkImportResult>>
    'capabilityHub/undo'(token: string): Promise<RemoteResult<UndoResult>>
    'capabilityHub/refresh'(): Promise<RemoteResult<void>>
  }

  interface TypertRemoteNamespaceMap {
    capabilityHub: TypertRemoteNamespace<'capabilityHub'>
  }
}

type Parameter = Omit<InvocationParameterDescriptor, 'wire'> & { wire?: string }

function endpoint(
  method: string,
  parameters: readonly Parameter[],
  result: TypertCodec,
  mode?: 'stream',
): InvocationDescriptor {
  return {
    id: `dsh-capability-hub#capabilityHub/${method}`,
    service: 'capabilityHub',
    namespace: 'capabilityHub',
    method,
    ...(mode === undefined ? {} : { mode }),
    invocation: { kind: 'direct' },
    parameters: parameters.map(parameter => ({ ...parameter, wire: parameter.wire ?? parameter.name })),
    cancellation: { parameter: 'signal' },
    result,
  }
}

/** Mount this before reading `ctx.remote.capabilityHub`. Nothing else publishes the namespace. */
export const capabilityHubRemote: TypertRemoteContribution = {
  package: 'dsh-capability-hub',
  descriptors: [
    endpoint('snapshot', [], snapshotCodec),
    endpoint('watch', [], snapshotCodec, 'stream'),
    endpoint('parseMcpConfig', [{ name: 'text', source: 'json', codec: stringCodec }], parsedPreviewCodec),
    endpoint('installParsed', [
      { name: 'token', source: 'json', codec: stringCodec },
      { name: 'indices', source: 'json', codec: numberListCodec },
    ], installResultCodec),
    endpoint('installMcp', [{ name: 'input', source: 'json', codec: jsonCodec }], installResultCodec),
    endpoint('updateMcp', [
      { name: 'name', source: 'json', codec: stringCodec },
      { name: 'input', source: 'json', codec: jsonCodec },
    ], mutationResultCodec),
    endpoint('removeMcp', [{ name: 'name', source: 'json', codec: stringCodec }], mutationResultCodec),
    endpoint('setMcpEnabled', [
      { name: 'name', source: 'json', codec: stringCodec },
      { name: 'enabled', source: 'json', codec: booleanCodec },
    ], mutationResultCodec),
    endpoint('restartMcp', [{ name: 'name', source: 'json', codec: stringCodec }], mutationResultCodec),
    endpoint('probeMcp', [{ name: 'name', source: 'json', codec: stringCodec }], probeViewCodec),
    endpoint('getMcpDraft', [{ name: 'name', source: 'json', codec: stringCodec }], mcpDraftCodec),
    endpoint('installSkill', [{ name: 'input', source: 'json', codec: jsonCodec }], installResultCodec),
    endpoint('installSkillArchive', [{ name: 'input', source: 'json', codec: jsonCodec }], installResultCodec),
    endpoint('removeSkill', [{ name: 'name', source: 'json', codec: stringCodec }], mutationResultCodec),
    endpoint('setSkillEnabled', [
      { name: 'name', source: 'json', codec: stringCodec },
      { name: 'enabled', source: 'json', codec: booleanCodec },
    ], mutationResultCodec),
    endpoint('restartSkill', [{ name: 'name', source: 'json', codec: stringCodec }], mutationResultCodec),
    endpoint('getSkillContent', [{ name: 'name', source: 'json', codec: stringCodec }], skillContentCodec),
    endpoint('listCatalog', [], catalogCodec),
    endpoint('installCatalog', [{ name: 'names', source: 'json', codec: stringListCodec }], bulkResultCodec),
    endpoint('importCapabilities', [
      { name: 'keys', source: 'json', codec: stringListCodec },
      { name: 'target', source: 'json', codec: stringCodec },
    ], bulkResultCodec),
    endpoint('undo', [{ name: 'token', source: 'json', codec: stringCodec }], undoResultCodec),
    endpoint('refresh', [], voidCodec),
  ],
}
