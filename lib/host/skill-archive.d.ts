/** What one archive produced. */
export interface ExtractedSkillArchive {
    /** Directory below `destination` that contains `SKILL.md`. */
    directory: string;
    /** Number of regular files written. */
    files: number;
}
/**
 * Unpack one uploaded skill archive into `destination`.
 * @param options - archive bytes, original name and a temporary destination.
 * @returns the directory to hand to `installDirectory`.
 * @throws with a Chinese diagnostic when the archive is malformed or unsafe.
 */
export declare function extractSkillArchive(options: {
    data: Uint8Array;
    fileName: string;
    destination: string;
}): Promise<ExtractedSkillArchive>;
//# sourceMappingURL=skill-archive.d.ts.map