/**
 * Type/bridge segments, status and sort selects, result count and the
 * list/grid toggle.
 */
import type { ReactNode } from 'react';
import type { CapabilityItem } from '../../shared/types.js';
import type { HubState, HubStore } from '../store.js';
/**
 * The toolbar above the list.
 * @param props - current filter, visible result and actions.
 * @returns the toolbar.
 */
export declare function Toolbar({ state, store, visible }: {
    state: HubState;
    store: HubStore;
    visible: CapabilityItem[];
}): ReactNode;
//# sourceMappingURL=Toolbar.d.ts.map