/**
 * The session's operation log, shown by the activity modal. Bounded so a long
 * session cannot grow without limit.
 */
import type { ActivityEntry } from '../shared/types.js';
/** Append-only session log, newest first when read. */
export declare class ActivityLog {
    private readonly entries;
    private counter;
    /**
     * Record one operation.
     * @param action - machine-readable action, such as `install` or `toggle`.
     * @param text - Chinese one-line description.
     * @param undoable - whether the toast offered undo.
     * @returns the entry.
     */
    append(action: string, text: string, undoable: boolean): ActivityEntry;
    /**
     * Read the log newest-first.
     * @returns a copy of the entries.
     */
    list(): ActivityEntry[];
}
//# sourceMappingURL=activity.d.ts.map