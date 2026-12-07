/**
 * Secret detection and masking for MCP configuration. Everything that crosses
 * the Remote boundary goes through here first: the page only ever sees masks or
 * `${credential:REF}` placeholders, never a plaintext secret.
 */
/** The mask shown in the UI in place of a secret. */
export declare const SECRET_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
/** One already-masked field path. */
export interface MaskedField {
    path: string;
    /** For a plaintext secret: its raw value. Absent for an existing placeholder. */
    value?: string;
    /** For an existing placeholder: the referenced credential name. */
    ref?: string;
}
/** A config transformed for display or editing. */
export interface RedactedConfig {
    value: Record<string, unknown>;
    masked: MaskedField[];
    /** True when at least one field is still a credential placeholder. */
    hasPlaceholders: boolean;
}
/**
 * Whether a field name designates a secret.
 * @param name - object key.
 * @returns true for keys such as `GITHUB_TOKEN`, `apiKey`, `Authorization`.
 */
export declare function isSensitiveName(name: string): boolean;
/**
 * Whether a bare value looks like a token.
 * @param value - candidate string.
 * @returns true for provider prefixes and auth schemes.
 */
export declare function looksSecret(value: string): boolean;
/**
 * Split an auth-scheme prefix from the secret that follows it.
 * @param value - header or environment value.
 * @returns the literal prefix (including its whitespace) and the secret.
 */
export declare function splitAuthPrefix(value: string): {
    prefix: string;
    value: string;
} | undefined;
/**
 * Whether a string names a credential placeholder, either bare or behind an
 * auth-scheme prefix (`Bearer ${credential:REF}`).
 * @param value - candidate value.
 * @returns the referenced name, or undefined.
 */
export declare function placeholderRef(value: string): string | undefined;
/**
 * Mask a URL's userinfo password without touching query parameters.
 * @param value - URL string.
 * @returns the URL with credentials removed, or the input when it is not a URL.
 */
export declare function maskUrlCredentials(value: string): string;
/**
 * Mask sensitive query parameters in a URL or path.
 * @param value - URL string.
 * @returns the URL with secret query values masked.
 */
export declare function maskUrlQuery(value: string): string;
/**
 * Replace every secret with the display mask. Placeholders stay verbatim,
 * because they are not secret.
 * @param config - raw configuration.
 * @returns the masked configuration and the paths that were masked.
 */
export declare function redactConfig(config: Record<string, unknown>): RedactedConfig;
/**
 * Replace every plaintext secret with a `${credential:REF}` placeholder.
 * @param config - raw configuration.
 * @param ref - builds the credential name for one masked path.
 * @returns the placeholder configuration and the plaintext secrets it removed.
 */
export declare function placeholderConfig(config: Record<string, unknown>, ref: (path: string) => string): RedactedConfig;
/**
 * Whether a value carries a credential placeholder anywhere.
 * @param value - configuration or arbitrary value.
 * @returns true when at least one placeholder exists.
 */
export declare function configNeedsCredential(value: unknown): boolean;
//# sourceMappingURL=redact.d.ts.map