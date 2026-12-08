/** One server, normalized to the fields the MCP manager accepts. */
export interface NormalizedServer {
    name: string;
    description?: string;
    transport: 'stdio' | 'streamable-http';
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    cwd?: string;
    url?: string;
    headers?: Record<string, string>;
    /** Read-only source said the server is switched off. */
    enabled?: boolean;
}
/** One file's worth of servers. */
export interface ParsedConfig {
    servers: NormalizedServer[];
    warnings: string[];
}
/** Which file format is being read. */
export type ConfigFormat = 'json' | 'jsonc' | 'toml';
/** Warning text for a document that holds no recognizable server container. */
export declare const MISSING_CONTAINER_WARNING = "\u6CA1\u6709\u8BC6\u522B\u5230 mcpServers / servers / mcp / mcp_servers \u5BB9\u5668";
/** How strict the caller wants the container check to be. */
export interface ExtractOptions {
    /**
     * Report a document without any server container. Files that exist to hold
     * MCP servers pass `true`; general settings and state files pass `false`,
     * because finding no container in them is normal rather than a problem.
     * @default true
     */
    reportMissingContainer?: boolean;
}
/**
 * Parse JSON or JSONC text, tolerating comments and trailing commas.
 * @param text - file contents.
 * @returns the parsed document.
 * @throws when the document cannot be parsed.
 */
export declare function parseJsonDocument(text: string): unknown;
/**
 * Parse TOML text.
 * @param text - file contents.
 * @returns the parsed document.
 * @throws when the document cannot be parsed.
 */
export declare function parseTomlDocument(text: string): unknown;
/** Result of normalizing one entry. */
type NormalizeOutcome = {
    server: NormalizedServer;
} | {
    warning: string;
};
/**
 * Normalize one server record.
 * @param name - container key or declared name.
 * @param raw - the record.
 * @returns a normalized server, or a warning.
 */
export declare function normalizeServer(name: string, raw: unknown): NormalizeOutcome;
/**
 * Extract every server from a parsed document.
 * @param document - parsed JSON/JSONC/TOML value.
 * @param projectCwd - current workspace, used for Claude Code's `projects` map.
 * @param options - whether a missing container deserves a warning.
 * @returns normalized servers plus non-fatal warnings.
 */
export declare function extractServers(document: unknown, projectCwd?: string, options?: ExtractOptions): ParsedConfig;
/**
 * Read one configuration file's text as servers.
 * @param text - file contents.
 * @param format - declared or sniffed format.
 * @param projectCwd - workspace used for Claude Code project selection.
 * @param options - whether a missing container deserves a warning.
 * @returns normalized servers plus warnings.
 */
export declare function parseConfigText(text: string, format: ConfigFormat, projectCwd?: string, options?: ExtractOptions): ParsedConfig;
/**
 * Sniff a format from a file name and its prefix.
 * @param file - path.
 * @param prefix - first bytes of the file.
 * @returns the format to use.
 */
export declare function sniffFormat(file: string, prefix: string): ConfigFormat;
/**
 * Whether a pasted document is TOML by its first non-space character.
 * @param text - pasted text.
 * @returns the format.
 */
export declare function sniffPastedFormat(text: string): ConfigFormat;
export {};
//# sourceMappingURL=parse-config.d.ts.map