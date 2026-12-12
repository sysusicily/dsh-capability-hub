/** Strict boundary codec. The gateway checks the mode; parsing stays local. */
function codec(typeSymbol, parse) {
    return {
        mode: 'strict',
        typeSymbol,
        create: () => ({ parse }),
        jsonSchema: { description: typeSymbol },
    };
}
const stringCodec = codec('string', (value) => {
    if (typeof value !== 'string')
        throw new Error('dsh-skill-mcp-hub: remote argument must be a string');
    return value;
});
const booleanCodec = codec('boolean', (value) => {
    if (typeof value !== 'boolean')
        throw new Error('dsh-skill-mcp-hub: remote argument must be a boolean');
    return value;
});
const numberListCodec = codec('number[]', (value) => {
    if (!Array.isArray(value) || value.some(entry => typeof entry !== 'number')) {
        throw new Error('dsh-skill-mcp-hub: remote argument must be a number array');
    }
    return value;
});
const stringListCodec = codec('string[]', (value) => {
    if (!Array.isArray(value) || value.some(entry => typeof entry !== 'string')) {
        throw new Error('dsh-skill-mcp-hub: remote argument must be a string array');
    }
    return value;
});
const jsonCodec = codec('json', value => value);
const snapshotCodec = codec('dsh-skill-mcp-hub#HubSnapshot', value => value);
const parsedPreviewCodec = codec('dsh-skill-mcp-hub#ParsedMcpPreview', value => value);
const installResultCodec = codec('dsh-skill-mcp-hub#InstallResult', value => value);
const mutationResultCodec = codec('dsh-skill-mcp-hub#MutationResult', value => value);
const probeViewCodec = codec('dsh-skill-mcp-hub#ProbeView', value => value);
const mcpDraftCodec = codec('dsh-skill-mcp-hub#McpEditDraft', value => value);
const skillContentCodec = codec('dsh-skill-mcp-hub#SkillContentView', value => value);
const catalogCodec = codec('dsh-skill-mcp-hub#CatalogItem[]', value => value);
const bulkResultCodec = codec('dsh-skill-mcp-hub#BulkImportResult', value => value);
const undoResultCodec = codec('dsh-skill-mcp-hub#UndoResult', value => value);
const voidCodec = codec('void', value => value);
function endpoint(method, parameters, result, mode) {
    return {
        id: `dsh-skill-mcp-hub#capabilityHub/${method}`,
        service: 'capabilityHub',
        namespace: 'capabilityHub',
        method,
        ...(mode === undefined ? {} : { mode }),
        invocation: { kind: 'direct' },
        parameters: parameters.map(parameter => ({ ...parameter, wire: parameter.wire ?? parameter.name })),
        cancellation: { parameter: 'signal' },
        result,
    };
}
/** Mount this before reading `ctx.remote.capabilityHub`. Nothing else publishes the namespace. */
export const capabilityHubRemote = {
    package: 'dsh-skill-mcp-hub',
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
        endpoint('removeSkill', [
            { name: 'name', source: 'json', codec: stringCodec },
            { name: 'agentScope', source: 'json', codec: stringCodec },
        ], mutationResultCodec),
        endpoint('setSkillEnabled', [
            { name: 'name', source: 'json', codec: stringCodec },
            { name: 'enabled', source: 'json', codec: booleanCodec },
        ], mutationResultCodec),
        endpoint('restartSkill', [{ name: 'name', source: 'json', codec: stringCodec }], mutationResultCodec),
        endpoint('getSkillContent', [
            { name: 'name', source: 'json', codec: stringCodec },
            { name: 'agent', source: 'json', codec: stringCodec },
        ], skillContentCodec),
        endpoint('listCatalog', [], catalogCodec),
        endpoint('installCatalog', [{ name: 'names', source: 'json', codec: stringListCodec }], bulkResultCodec),
        endpoint('importCapabilities', [
            { name: 'keys', source: 'json', codec: stringListCodec },
            { name: 'target', source: 'json', codec: stringCodec },
        ], bulkResultCodec),
        endpoint('restoreTrash', [{ name: 'id', source: 'json', codec: stringCodec }], mutationResultCodec),
        endpoint('discardTrash', [{ name: 'id', source: 'json', codec: stringCodec }], mutationResultCodec),
        endpoint('undo', [{ name: 'token', source: 'json', codec: stringCodec }], undoResultCodec),
        endpoint('refresh', [], voidCodec),
    ],
};
//# sourceMappingURL=remote.js.map