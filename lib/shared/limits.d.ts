/**
 * Upload bounds shared by the Web Client and the Host. The picker refuses an
 * oversized file before reading it; the Host re-checks the decoded bytes so a
 * hand-written Remote call cannot bypass the limit.
 */
/** Largest compressed skill archive accepted from one upload. */
export declare const MAX_SKILL_ARCHIVE_BYTES: number;
/** Archive names the picker offers and the Host accepts. */
export declare const SKILL_ARCHIVE_EXTENSIONS: readonly [".zip", ".tar.gz", ".tgz", ".tar"];
/**
 * Whether a file name ends with a supported archive extension.
 * @param name - uploaded file name.
 * @returns true for zip / tar / tar.gz / tgz.
 */
export declare function isSkillArchiveName(name: string): boolean;
//# sourceMappingURL=limits.d.ts.map