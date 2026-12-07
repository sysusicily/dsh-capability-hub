/**
 * In-memory undo registry. Every mutation returns a token the page may redeem
 * for five seconds; the Host holds the reverse operation, never the page.
 */
/** Default window offered by the UI, in milliseconds. */
export const UNDO_TTL_MS = 5_000;
/** One-time, expiring reverse operations. */
export class UndoRegistry {
    entries = new Map();
    counter = 0;
    /**
     * Register one reverse operation.
     * @param run - the work performed on undo.
     * @param ttlMs - window length.
     * @returns the opaque token.
     */
    register(run, ttlMs = UNDO_TTL_MS) {
        this.prune();
        const token = `undo-${Date.now().toString(36)}-${(this.counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        this.entries.set(token, { expiresAt: Date.now() + ttlMs, run });
        return token;
    }
    /**
     * Register one reverse operation that runs several steps in reverse order.
     * @param runs - steps in forward order.
     * @param ttlMs - window length.
     * @returns the opaque token.
     */
    registerComposite(runs, ttlMs = UNDO_TTL_MS) {
        if (runs.length === 0)
            return undefined;
        return this.register(async () => {
            for (const run of [...runs].reverse())
                await run();
        }, ttlMs);
    }
    /**
     * Consume one token.
     * @param token - token from a mutation.
     * @returns whether the undo ran, had expired, or was never known.
     */
    async undo(token) {
        this.prune();
        const entry = this.entries.get(token);
        if (entry === undefined)
            return 'unknown';
        this.entries.delete(token);
        if (Date.now() > entry.expiresAt)
            return 'expired';
        await entry.run();
        return 'undone';
    }
    /** Drop every pending token; called when the plugin unloads. */
    clear() {
        this.entries.clear();
    }
    prune() {
        const now = Date.now();
        for (const [token, entry] of this.entries) {
            if (now > entry.expiresAt)
                this.entries.delete(token);
        }
    }
}
//# sourceMappingURL=undo.js.map