/**
 * The four dialogs: install (paste/discover/skill/catalog), uninstall
 * confirmation, activity log and integration notes. A closed dialog stays
 * mounted for its 180ms exit transition.
 */
import { type ReactNode } from 'react';
import type { HubState, HubStore } from '../store.js';
/**
 * Portal host for the dialogs. The last closed modal stays for its exit
 * transition.
 * @param props - live state and actions.
 * @returns the overlay DOM.
 */
export declare function DialogHost({ state, store }: {
    state: HubState;
    store: HubStore;
}): ReactNode;
/** Shared overlay scrim. */
export declare function Scrim({ state, store }: {
    state: HubState;
    store: HubStore;
}): ReactNode;
/** Toast stack, including the 5-second undo action. */
export declare function Toasts({ state, store }: {
    state: HubState;
    store: HubStore;
}): ReactNode;
//# sourceMappingURL=Dialogs.d.ts.map