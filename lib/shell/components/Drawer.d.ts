/**
 * The right-hand detail drawer. MCP shows overview/config/scope/tools; Skill
 * shows overview/definition/scope. Status text and diagnostics come straight
 * from the Host snapshot.
 */
import { type ReactNode } from 'react';
import type { HubState, HubStore } from '../store.js';
/** The drawer for one selected capability. */
export declare function Drawer({ state, store, width }: {
    state: HubState;
    store: HubStore;
    /** Pixel width. Wide panes pass a larger value so the panel meets the main column. */
    width?: number;
}): ReactNode;
//# sourceMappingURL=Drawer.d.ts.map