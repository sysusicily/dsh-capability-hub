/**
 * The session's operation log, shown by the activity modal. Bounded so a long
 * session cannot grow without limit.
 */
import type { ActivityEntry } from '../shared/types.js'

/** Largest number of operations retained. */
const MAX_ENTRIES = 200

/** Append-only session log, newest first when read. */
export class ActivityLog {
  private readonly entries: ActivityEntry[] = []
  private counter = 0

  /**
   * Record one operation.
   * @param action - machine-readable action, such as `install` or `toggle`.
   * @param text - Chinese one-line description.
   * @param undoable - whether the toast offered undo.
   * @returns the entry.
   */
  append(action: string, text: string, undoable: boolean): ActivityEntry {
    const entry: ActivityEntry = {
      id: `activity-${Date.now().toString(36)}-${(this.counter++).toString(36)}`,
      at: Date.now(),
      action,
      text,
      undoable,
    }
    this.entries.unshift(entry)
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES
    return entry
  }

  /**
   * Read the log newest-first.
   * @returns a copy of the entries.
   */
  list(): ActivityEntry[] {
    return [...this.entries]
  }
}
