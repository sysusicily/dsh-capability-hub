/**
 * Read-only skill discovery for other agents. Only `SKILL.md` bundles and flat
 * `.md` files directly under a known root are read; nothing recurses further.
 */
import { readdir } from 'node:fs/promises';
import type { SkillContentView } from '../../shared/types.js';
/** One skill found on disk. */
export interface ScannedSkill {
    name: string;
    description: string;
    path: string;
    source: 'directory' | 'file';
    modelInvocable: boolean;
    userInvocable: boolean;
    bodyExcerpt: string;
    mtime: number;
    /** Root the skill was found under. */
    root: string;
}
/** A skill root's scan outcome. */
export interface SkillRootScan {
    root: string;
    skills: ScannedSkill[];
    warnings: string[];
    available: boolean;
}
/** Parsed frontmatter plus body. */
export interface SkillDocument {
    name?: string;
    description?: string;
    modelInvocable: boolean;
    userInvocable: boolean;
    body: string;
    frontmatter: Record<string, unknown>;
}
/**
 * Split and parse a `SKILL.md` frontmatter header.
 * @param text - file contents.
 * @returns parsed metadata and the body.
 */
export declare function parseSkillDocument(text: string): SkillDocument;
/**
 * Turn a skill file into the bounded definition the drawer shows.
 * @param name - skill name.
 * @param path - file that was read.
 * @param text - file contents.
 * @returns frontmatter plus a truncated body.
 */
export declare function formatSkillContent(name: string, path: string, text: string): SkillContentView;
/**
 * Summarize the first non-empty body lines for a card.
 * @param body - markdown body.
 * @param limit - maximum characters.
 * @returns the excerpt.
 */
export declare function bodyExcerpt(body: string, limit?: number): string;
/**
 * Scan one skill root for bundles and flat files.
 * @param root - directory to scan (one level).
 * @param skillName - optional single skill filter.
 * @returns the skills found, warnings, and whether the root exists.
 */
export declare function scanSkillRoot(root: string, skillName?: string): Promise<SkillRootScan>;
/**
 * Scan several roots, folding duplicates by normalized name with earlier roots winning.
 * @param roots - directories in precedence order.
 * @returns a map keyed by normalized skill name.
 */
export declare function scanSkillRoots(roots: readonly string[]): Promise<{
    skills: Map<string, ScannedSkill>;
    warnings: string[];
    available: Map<string, boolean>;
}>;
/**
 * Read a directory listing only to confirm a path is not a symlink escape.
 * @param path - candidate path.
 * @returns whether it is a directory.
 */
export declare function isDirectory(path: string): Promise<boolean>;
/** Re-export for callers that only need the entry list. */
export { readdir as readdirRaw };
//# sourceMappingURL=skills.d.ts.map