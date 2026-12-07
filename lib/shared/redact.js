/**
 * Secret detection and masking for MCP configuration. Everything that crosses
 * the Remote boundary goes through here first: the page only ever sees masks or
 * `${credential:REF}` placeholders, never a plaintext secret.
 */
/** The mask shown in the UI in place of a secret. */
export const SECRET_MASK = '••••••••';
/** Field names whose values are secrets. */
const SENSITIVE_NAME = /(api[-_]?key|token|secret|password|passwd|authorization|cookie|credential|private[-_]?key)/i;
/** Command-line flags that introduce a secret value. */
const SECRET_FLAG = /^--?.*(token|key|secret|password|passwd|auth)/i;
/** Values that look like well-known tokens even without a telling field name. */
const SECRET_VALUE = /^(ghp_|gho_|github_pat_|sk-[A-Za-z0-9]|xox[baprs]-|Bearer\s+\S|Basic\s+\S|token\s+\S)/i;
/** Placeholder grammar accepted by the MCP manager. */
const CREDENTIAL_PLACEHOLDER = /^\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}$/;
/**
 * Auth-scheme prefixes that must survive credential substitution, because the
 * server expects `Bearer <token>` and not a bare token.
 */
const AUTH_PREFIX = /^(Bearer|Basic|Token)(\s+)(\S[\s\S]*)$/i;
/**
 * Whether a field name designates a secret.
 * @param name - object key.
 * @returns true for keys such as `GITHUB_TOKEN`, `apiKey`, `Authorization`.
 */
export function isSensitiveName(name) {
    return SENSITIVE_NAME.test(name);
}
/**
 * Whether a bare value looks like a token.
 * @param value - candidate string.
 * @returns true for provider prefixes and auth schemes.
 */
export function looksSecret(value) {
    return SECRET_VALUE.test(value.trim());
}
/**
 * Split an auth-scheme prefix from the secret that follows it.
 * @param value - header or environment value.
 * @returns the literal prefix (including its whitespace) and the secret.
 */
export function splitAuthPrefix(value) {
    const match = AUTH_PREFIX.exec(value);
    return match === null ? undefined : { prefix: `${match[1]}${match[2]}`, value: match[3] };
}
function isPlaceholder(value) {
    return placeholderRef(value) !== undefined;
}
/**
 * Whether a string names a credential placeholder, either bare or behind an
 * auth-scheme prefix (`Bearer ${credential:REF}`).
 * @param value - candidate value.
 * @returns the referenced name, or undefined.
 */
export function placeholderRef(value) {
    const trimmed = value.trim();
    const direct = CREDENTIAL_PLACEHOLDER.exec(trimmed)?.[1];
    if (direct !== undefined)
        return direct;
    const split = splitAuthPrefix(trimmed);
    return split === undefined ? undefined : CREDENTIAL_PLACEHOLDER.exec(split.value.trim())?.[1];
}
/**
 * Mask a URL's userinfo password without touching query parameters.
 * @param value - URL string.
 * @returns the URL with credentials removed, or the input when it is not a URL.
 */
export function maskUrlCredentials(value) {
    return value.replace(/^(https?:\/\/)([^/@\s]+)@/i, (_match, scheme) => `${scheme}${SECRET_MASK}@`);
}
/**
 * Mask sensitive query parameters in a URL or path.
 * @param value - URL string.
 * @returns the URL with secret query values masked.
 */
export function maskUrlQuery(value) {
    return value.replace(/([?&])([^=&#\s]+)=([^&#\s]*)/g, (match, sep, name) => {
        return SENSITIVE_NAME.test(name) ? `${sep}${name}=${SECRET_MASK}` : match;
    });
}
function walk(value, path, parentKey, depth, visit) {
    if (depth > 16)
        return;
    if (typeof value === 'string') {
        visit(path, value, parentKey);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((entry, index) => walk(entry, `${path}[${index}]`, parentKey, depth + 1, visit));
        return;
    }
    if (value !== null && typeof value === 'object') {
        for (const [key, entry] of Object.entries(value)) {
            walk(entry, path === '' ? key : `${path}.${key}`, key, depth + 1, visit);
        }
    }
}
/** Decide how one string should be treated. */
function classify(path, value, parentKey, args) {
    if (isPlaceholder(value))
        return 'placeholder';
    if (parentKey !== undefined && isSensitiveName(parentKey))
        return 'secret';
    if (looksSecret(value))
        return 'secret';
    if (parentKey === 'url' || parentKey === 'headers' || /:\/\//.test(value)) {
        if (/^(https?:\/\/)[^/@\s]+@/i.test(value))
            return 'secret';
        const query = value.includes('?') ? value.slice(value.indexOf('?') + 1) : '';
        if (query.split('&').some((pair) => isSensitiveName(pair.split('=')[0] ?? '')))
            return 'secret';
    }
    const index = /^args\[(\d+)\]$/.exec(path);
    if (index !== null) {
        const at = Number(index[1]);
        const flag = args[at - 1];
        if (typeof flag === 'string' && SECRET_FLAG.test(flag) && !flag.includes('='))
            return 'secret';
    }
    return 'plain';
}
function transform(input, options) {
    const masked = [];
    const args = Array.isArray(input.args) ? input.args : [];
    const rewrite = (value, path, parentKey, depth) => {
        if (depth > 16)
            return value;
        if (typeof value === 'string') {
            const kind = classify(path, value, parentKey, args);
            if (kind === 'plain')
                return value;
            if (kind === 'placeholder') {
                const ref = placeholderRef(value);
                if (ref !== undefined)
                    masked.push({ path, ref });
                return value;
            }
            if (options.ref === undefined) {
                masked.push({ path, value });
                const maskedValue = maskUrlCredentials(maskUrlQuery(value));
                return maskedValue === value ? SECRET_MASK : maskedValue;
            }
            const name = options.ref(path);
            const split = splitAuthPrefix(value);
            // Store only the secret; the auth scheme stays in the row so the server
            // receives `Bearer ${credential:REF}` rather than a bare token.
            masked.push({ path, value: split === undefined ? value : split.value, ref: name });
            return split === undefined ? `\${credential:${name}}` : `${split.prefix}\${credential:${name}}`;
        }
        if (Array.isArray(value)) {
            return value.map((entry, index) => rewrite(entry, `${path}[${index}]`, parentKey, depth + 1));
        }
        if (value !== null && typeof value === 'object') {
            const output = {};
            for (const [key, entry] of Object.entries(value)) {
                output[key] = rewrite(entry, path === '' ? key : `${path}.${key}`, key, depth + 1);
            }
            return output;
        }
        return value;
    };
    const output = {};
    for (const [key, entry] of Object.entries(input)) {
        output[key] = rewrite(entry, key, key, 0);
    }
    return {
        value: output,
        masked,
        hasPlaceholders: masked.some(field => field.ref !== undefined),
    };
}
/**
 * Replace every secret with the display mask. Placeholders stay verbatim,
 * because they are not secret.
 * @param config - raw configuration.
 * @returns the masked configuration and the paths that were masked.
 */
export function redactConfig(config) {
    return transform(config, {});
}
/**
 * Replace every plaintext secret with a `${credential:REF}` placeholder.
 * @param config - raw configuration.
 * @param ref - builds the credential name for one masked path.
 * @returns the placeholder configuration and the plaintext secrets it removed.
 */
export function placeholderConfig(config, ref) {
    return transform(config, { ref });
}
/**
 * Whether a value carries a credential placeholder anywhere.
 * @param value - configuration or arbitrary value.
 * @returns true when at least one placeholder exists.
 */
export function configNeedsCredential(value) {
    let found = false;
    walk(value, '', undefined, 0, (_path, entry) => {
        if (isPlaceholder(entry))
            found = true;
    });
    return found;
}
//# sourceMappingURL=redact.js.map