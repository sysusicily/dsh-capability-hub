/** A failed Remote call, preserving the Host error code. */
export class HubApiError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = 'HubApiError';
        this.code = code;
    }
}
/**
 * Turn one Remote result into its value or a thrown `HubApiError`.
 * @param result - carrier result.
 * @returns the business value.
 */
export function unwrap(result) {
    if (result.ok)
        return result.value;
    const failure = result.error;
    const code = typeof failure.code === 'string' ? failure.code : 'capability-hub/failed';
    const message = typeof failure.message === 'string' && failure.message.length > 0
        ? failure.message
        : '本地管理 API 调用失败';
    throw new HubApiError(code, message);
}
/**
 * Bind the mounted namespace to the page's API surface.
 * @param face - `ctx.remote.capabilityHub`.
 * @returns promise-based operations.
 */
export function createApi(face) {
    return {
        async snapshot() {
            return unwrap(await face.snapshot());
        },
        watch() {
            return face.watch();
        },
        async parseMcpConfig(text) {
            return unwrap(await face.parseMcpConfig(text));
        },
        async installParsed(token, indices) {
            return unwrap(await face.installParsed(token, indices));
        },
        async installMcp(input) {
            return unwrap(await face.installMcp(input));
        },
        async updateMcp(name, input) {
            return unwrap(await face.updateMcp(name, input));
        },
        async removeMcp(name) {
            return unwrap(await face.removeMcp(name));
        },
        async setMcpEnabled(name, enabled) {
            return unwrap(await face.setMcpEnabled(name, enabled));
        },
        async restartMcp(name) {
            return unwrap(await face.restartMcp(name));
        },
        async probeMcp(name) {
            return unwrap(await face.probeMcp(name));
        },
        async getMcpDraft(name) {
            return unwrap(await face.getMcpDraft(name));
        },
        async installSkill(input) {
            return unwrap(await face.installSkill(input));
        },
        async installSkillArchive(input) {
            return unwrap(await face.installSkillArchive(input));
        },
        async removeSkill(name, agent = 'dsh') {
            return unwrap(await face.removeSkill(name, agent));
        },
        async setSkillEnabled(name, enabled) {
            return unwrap(await face.setSkillEnabled(name, enabled));
        },
        async restartSkill(name) {
            return unwrap(await face.restartSkill(name));
        },
        async getSkillContent(name, agent = 'dsh') {
            return unwrap(await face.getSkillContent(name, agent));
        },
        async listCatalog() {
            return unwrap(await face.listCatalog());
        },
        async installCatalog(names) {
            return unwrap(await face.installCatalog(names));
        },
        async importCapabilities(keys, target) {
            return unwrap(await face.importCapabilities(keys, target));
        },
        async restoreTrash(id) {
            return unwrap(await face.restoreTrash(id));
        },
        async discardTrash(id) {
            return unwrap(await face.discardTrash(id));
        },
        async undo(token) {
            return unwrap(await face.undo(token));
        },
        async refresh() {
            return unwrap(await face.refresh());
        },
    };
}
//# sourceMappingURL=api.js.map