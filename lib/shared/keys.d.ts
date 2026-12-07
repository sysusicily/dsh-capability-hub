/**
 * Key normalization shared by the Host and the Client. The same input name must
 * produce the same key on both sides, because the Client folds cards by key and
 * the Host resolves operations by it.
 */
/**
 * Normalize an MCP server name into a comparison key.
 * @param name - original server name.
 * @returns lowercase name with whitespace and underscores folded to `-`.
 */
export declare function normalizeMcpKey(name: string): string;
/**
 * Normalize a skill name into a comparison key. Invalid names keep their
 * lowercase form so two copies of the same bad name still fold together.
 * @param name - frontmatter or directory name.
 * @returns the comparison key.
 */
export declare function normalizeSkillKey(name: string): string;
/**
 * Build the page key for a capability.
 * @param kind - capability family.
 * @param name - display name.
 * @returns `mcp:<key>` or `skill:<key>`.
 */
export declare function capabilityKey(kind: 'mcp' | 'skill', name: string): string;
/**
 * Whether a name is a valid kebab-case skill name.
 * @param name - candidate.
 * @returns true for names accepted by the skill registry.
 */
export declare function isSkillName(name: string): boolean;
/**
 * Elide every character a server name cannot carry.
 * @param name - requested name.
 * @returns a non-empty name within the row grammar.
 */
export declare function sanitizeServerName(name: string): string;
/**
 * Pick a unique server name by appending `-2`, `-3`, ... when taken.
 * @param name - requested name.
 * @param taken - names already used by the manager or by rows.
 * @returns the first free name.
 */
export declare function uniqueServerName(name: string, taken: Iterable<string>): string;
/**
 * Derive a patch row id from a capability name.
 * @param name - server name.
 * @param taken - ids already present in the profile.
 * @returns `ch-mcp-<slug>` with a numeric suffix when taken.
 */
export declare function rowIdFor(name: string, taken: Iterable<string>): string;
/**
 * Build a credential reference for one server field.
 * @param serverName - server name.
 * @param field - field path, such as `GITHUB_TOKEN` or `args[1]`.
 * @param taken - references already handed out in this draft.
 * @returns `CH_<SERVER>_<FIELD>` matching `^[A-Za-z_][A-Za-z0-9_]*$`.
 */
export declare function credentialRefFor(serverName: string, field: string, taken?: Iterable<string>): string;
/**
 * Whether a string is a `${credential:REF}` placeholder.
 * @param value - candidate value.
 * @returns the referenced name, or undefined.
 */
export declare function credentialPlaceholder(value: string): string | undefined;
/**
 * Replace every `${credential:REF}` in a value with a stable placeholder,
 * keeping any auth-scheme prefix intact.
 * @param value - configured value.
 * @returns the value unchanged, with placeholders kept verbatim.
 */
export declare function keepPlaceholder(value: string): string;
//# sourceMappingURL=keys.d.ts.map