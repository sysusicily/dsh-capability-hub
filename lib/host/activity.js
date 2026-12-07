/** Largest number of operations retained. */
const MAX_ENTRIES = 200;
/** Append-only session log, newest first when read. */
export class ActivityLog {
    entries = [];
    counter = 0;
    /**
     * Record one operation.
     * @param action - machine-readable action, such as `install` or `toggle`.
     * @param text - Chinese one-line description.
     * @param undoable - whether the toast offered undo.
     * @returns the entry.
     */
    append(action, text, undoable) {
        const entry = {
            id: `activity-${Date.now().toString(36)}-${(this.counter++).toString(36)}`,
            at: Date.now(),
            action,
            text,
            undoable,
        };
        this.entries.unshift(entry);
        if (this.entries.length > MAX_ENTRIES)
            this.entries.length = MAX_ENTRIES;
        return entry;
    }
    /**
     * Read the log newest-first.
     * @returns a copy of the entries.
     */
    list() {
        return [...this.entries];
    }
}
//# sourceMappingURL=activity.js.map