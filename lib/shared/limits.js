/**
 * Upload bounds shared by the Web Client and the Host. The picker refuses an
 * oversized file before reading it; the Host re-checks the decoded bytes so a
 * hand-written Remote call cannot bypass the limit.
 */
/** Largest compressed skill archive accepted from one upload. */
export const MAX_SKILL_ARCHIVE_BYTES = 50 * 1024 * 1024;
/** Archive names the picker offers and the Host accepts. */
export const SKILL_ARCHIVE_EXTENSIONS = ['.zip', '.tar.gz', '.tgz', '.tar'];
/**
 * Whether a file name ends with a supported archive extension.
 * @param name - uploaded file name.
 * @returns true for zip / tar / tar.gz / tgz.
 */
export function isSkillArchiveName(name) {
    const lower = name.trim().toLowerCase();
    return SKILL_ARCHIVE_EXTENSIONS.some(extension => lower.endsWith(extension));
}
//# sourceMappingURL=limits.js.map