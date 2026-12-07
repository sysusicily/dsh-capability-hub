/**
 * In-memory undo registry. Every mutation returns a token the page may redeem
 * for five seconds; the Host holds the reverse operation, never the page.
 */
/** Default window offered by the UI, in milliseconds. */
export declare const UNDO_TTL_MS = 5000;
/** Outcome codes returned by {@link UndoRegistry.undo}. */
export type UndoStatus = 'undone' | 'expired' | 'unknown';
/** One-time, expiring reverse operations. */
export declare class UndoRegistry {
    private readonly entries;
    private counter;
    /**
     * Register one reverse operation.
     * @param run - the work performed on undo.
     * @param ttlMs - window length.
     * @returns the opaque token.
     */
    register(run: () => Promise<void>, ttlMs?: number): string;
    /**
     * Register one reverse operation that runs several steps in reverse order.
     * @param runs - steps in forward order.
     * @param ttlMs - window length.
     * @returns the opaque token.
     */
    registerComposite(runs: ReadonlyArray<() => Promise<void>>, ttlMs?: number): string | undefined;
    /**
     * Consume one token.
     * @param token - token from a mutation.
     * @returns whether the undo ran, had expired, or was never known.
     */
    undo(token: string): Promise<UndoStatus>;
    /** Drop every pending token; called when the plugin unloads. */
    clear(): void;
    private prune;
}
//# sourceMappingURL=undo.d.ts.map