/**
 * Validators for every value that arrives from the Remote boundary. The Typert
 * types are compile-time only; these functions are the runtime guard the Host
 * applies before touching configuration or the filesystem.
 */
import type { AgentId, McpDraftInput, SkillArchiveInstallInput, SkillInstallInput } from './types.js';
/** Failure of one boundary validation. */
export declare class InputError extends Error {
    constructor(message: string);
}
/**
 * Read a required string.
 * @param value - candidate.
 * @param what - field name for the error.
 * @param max - maximum accepted length.
 * @returns the string.
 */
export declare function readString(value: unknown, what: string, max?: number): string;
/**
 * Read an optional string.
 * @param value - candidate.
 * @param what - field name.
 * @param max - maximum accepted length.
 * @returns the string, or undefined.
 */
export declare function readOptionalString(value: unknown, what: string, max?: number): string | undefined;
/**
 * Read a string array; every entry must be a string.
 * @param value - candidate.
 * @param what - field name.
 * @param max - maximum entries.
 * @returns the array, or undefined.
 */
export declare function readStringArray(value: unknown, what: string, max?: number): string[] | undefined;
/**
 * Read a string dictionary.
 * @param value - candidate.
 * @param what - field name.
 * @returns the dictionary, or undefined.
 */
export declare function readStringRecord(value: unknown, what: string): Record<string, string> | undefined;
/**
 * Read a non-negative number.
 * @param value - candidate.
 * @param what - field name.
 * @returns the number, or undefined.
 */
export declare function readNumber(value: unknown, what: string): number | undefined;
/**
 * Validate one MCP draft.
 * @param value - candidate from the Client.
 * @returns a normalized draft.
 */
export declare function parseMcpDraftInput(value: unknown): McpDraftInput;
/**
 * Longest skill `description` accepted on an install request.
 *
 * MCP blurbs stay short. Skill frontmatter follows the Agent Skills spec (up to
 * 1024 characters) and real skills often sit near that ceiling, so a 512 cap
 * rejects an import before any file is copied. The copied `SKILL.md` is the
 * source of truth; this only bounds the echoed request field.
 */
export declare const MAX_SKILL_DESCRIPTION = 4096;
/**
 * Validate a skill install request.
 * @param value - candidate from the Client.
 * @returns a normalized request.
 */
export declare function parseSkillInstallInput(value: unknown): SkillInstallInput;
/**
 * Validate an uploaded skill archive.
 * @param value - candidate from the Client.
 * @returns a normalized request; `data` is still base64.
 */
export declare function parseSkillArchiveInput(value: unknown): SkillArchiveInstallInput;
/**
 * Validate an array of install indices.
 * @param value - candidate.
 * @returns non-negative integers, de-duplicated and sorted.
 */
export declare function parseIndices(value: unknown): number[];
/**
 * Validate the only accepted import target.
 * @param value - candidate.
 * @returns `dsh`.
 */
export declare function parseTarget(value: unknown): 'dsh';
/**
 * Validate a capability key list.
 * @param value - candidate.
 * @returns the keys, without duplicates.
 */
export declare function parseKeys(value: unknown): string[];
/**
 * Whether a value is a known agent id.
 * @param value - candidate.
 * @returns true for a known id.
 */
export declare function isAgentId(value: unknown): value is AgentId;
//# sourceMappingURL=parse.d.ts.map