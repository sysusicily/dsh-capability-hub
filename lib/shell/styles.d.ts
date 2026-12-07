/**
 * The prototype's stylesheet, mechanically scoped to `.dsh-capability-hub` and
 * prefixed with `ch-` / `--ch-`. Keeping it as one injected string means the
 * page looks identical in the browser host and the Desktop Electron shell, and
 * the host theme cannot leak into it.
 */
export declare const STYLES: string;
/**
 * Inject the scoped sheet once per document.
 * @param doc - document that will host the page.
 */
export declare function ensureStyles(doc?: Document): void;
//# sourceMappingURL=styles.d.ts.map