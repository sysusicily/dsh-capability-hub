/**
 * Key normalization shared by the Host and the Client. The same input name must
 * produce the same key on both sides, because the Client folds cards by key and
 * the Host resolves operations by it.
 */
/** Kebab-case skill names, matching `@deepseek-ai/dsh-skill` `isSkillName`. */
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Server rows accept this name grammar; the MCP manager uses it as a tool namespace. */
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
/** Patch row ids: keep them readable and YAML-safe. */
const ROW_ID = /^[A-Za-z0-9_.-]{1,80}$/;
/**
 * Normalize an MCP server name into a comparison key.
 * @param name - original server name.
 * @returns lowercase name with whitespace and underscores folded to `-`.
 */
export function normalizeMcpKey(name) {
    return name
        .trim()
        .toLowerCase()
        .replaceAll(/[\s_]+/g, '-')
        .replaceAll(/-+/g, '-')
        .replaceAll(/^-|-$/g, '');
}
/**
 * Normalize a skill name into a comparison key. Invalid names keep their
 * lowercase form so two copies of the same bad name still fold together.
 * @param name - frontmatter or directory name.
 * @returns the comparison key.
 */
export function normalizeSkillKey(name) {
    const trimmed = name.trim().toLowerCase();
    return SKILL_NAME.test(trimmed) ? trimmed : trimmed.replaceAll(/[^a-z0-9-]+/g, '-').replaceAll(/^-|-$/g, '');
}
/**
 * Build the page key for a capability.
 * @param kind - capability family.
 * @param name - display name.
 * @returns `mcp:<key>` or `skill:<key>`.
 */
export function capabilityKey(kind, name) {
    return `${kind}:${kind === 'mcp' ? normalizeMcpKey(name) : normalizeSkillKey(name)}`;
}
/**
 * Whether a name is a valid kebab-case skill name.
 * @param name - candidate.
 * @returns true for names accepted by the skill registry.
 */
export function isSkillName(name) {
    return SKILL_NAME.test(name);
}
/**
 * Elide every character a server name cannot carry.
 * @param name - requested name.
 * @returns a non-empty name within the row grammar.
 */
export function sanitizeServerName(name) {
    const cleaned = name
        .trim()
        .replaceAll(/[^A-Za-z0-9_-]+/g, '-')
        .replaceAll(/-+/g, '-')
        .replaceAll(/^-|-$/g, '');
    return (cleaned.length > 0 ? cleaned : 'server').slice(0, 32);
}
/**
 * Pick a unique server name by appending `-2`, `-3`, ... when taken.
 * @param name - requested name.
 * @param taken - names already used by the manager or by rows.
 * @returns the first free name.
 */
export function uniqueServerName(name, taken) {
    const used = new Set(taken);
    const base = sanitizeServerName(name);
    if (!used.has(base))
        return base;
    for (let index = 2; index < 1000; index++) {
        const suffix = `-${index}`;
        const candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
        if (!used.has(candidate))
            return candidate;
    }
    return `${base.slice(0, 26)}-${Date.now().toString(36).slice(-5)}`;
}
/**
 * Derive a patch row id from a capability name.
 * @param name - server name.
 * @param taken - ids already present in the profile.
 * @returns `ch-mcp-<slug>` with a numeric suffix when taken.
 */
export function rowIdFor(name, taken) {
    const slug = normalizeMcpKey(name)
        .replaceAll(/[^a-z0-9-]+/g, '-')
        .replaceAll(/-+/g, '-')
        .replaceAll(/^-|-$/g, '')
        .slice(0, 60);
    const base = `ch-mcp-${slug}`.replaceAll(/-+$/g, '');
    const used = new Set(taken);
    const safe = ROW_ID.test(base) && base !== 'ch-mcp' ? base : 'ch-mcp-server';
    if (!used.has(safe))
        return safe;
    for (let index = 2; index < 1000; index++) {
        const candidate = `${safe}-${index}`;
        if (!used.has(candidate))
            return candidate;
    }
    return `${safe}-${Date.now().toString(36).slice(-5)}`;
}
/**
 * Build a credential reference for one server field.
 * @param serverName - server name.
 * @param field - field path, such as `GITHUB_TOKEN` or `args[1]`.
 * @param taken - references already handed out in this draft.
 * @returns `CH_<SERVER>_<FIELD>` matching `^[A-Za-z_][A-Za-z0-9_]*$`.
 */
export function credentialRefFor(serverName, field, taken = []) {
    const fold = (value) => value
        .toUpperCase()
        .replaceAll(/[^A-Z0-9]+/g, '_')
        .replaceAll(/^_+|_+$/g, '');
    const server = fold(serverName) || 'SERVER';
    const fieldPart = fold(field) || 'SECRET';
    let base = `CH_${server}_${fieldPart}`;
    if (!/^[A-Za-z_]/.test(base))
        base = `_${base}`;
    const used = new Set(taken);
    if (!used.has(base))
        return base;
    for (let index = 2; index < 1000; index++) {
        const candidate = `${base}_${index}`;
        if (!used.has(candidate))
            return candidate;
    }
    return `${base}_${Date.now().toString(36).toUpperCase()}`;
}
/** Bare placeholder grammar. */
const PLACEHOLDER = /^\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
/**
 * Whether a string is a `${credential:REF}` placeholder.
 * @param value - candidate value.
 * @returns the referenced name, or undefined.
 */
export function credentialPlaceholder(value) {
    const trimmed = value.trim();
    const direct = PLACEHOLDER.exec(trimmed)?.[1];
    if (direct !== undefined)
        return direct;
    const split = /^(Bearer|Basic|Token)\s+(\S[\s\S]*)$/i.exec(trimmed);
    return split === null ? undefined : PLACEHOLDER.exec(split[2].trim())?.[1];
}
/**
 * Replace every `${credential:REF}` in a value with a stable placeholder,
 * keeping any auth-scheme prefix intact.
 * @param value - configured value.
 * @returns the value unchanged, with placeholders kept verbatim.
 */
export function keepPlaceholder(value) {
    const trimmed = value.trim();
    const ref = credentialPlaceholder(trimmed);
    if (ref === undefined)
        return value;
    const prefix = /^(Bearer|Basic|Token)\s+/i.exec(trimmed)?.[0] ?? '';
    return `${prefix}\${credential:${ref}}`;
}
//# sourceMappingURL=keys.js.map