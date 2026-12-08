/**
 * The capability list. On the DSH page the agent's own skills and MCP servers
 * stay in front; capabilities every agent inherits sit in a disclosure and
 * open as compact rows. Other views keep a single flat list.
 */
import { type ReactNode } from 'react';
import type { AgentView, CapabilityItem } from '../../shared/types.js';
import type { HubState, HubStore } from '../store.js';
/**
 * One list for the open view.
 * @param props - live state, the filtered items and the agents used by scope chips.
 * @returns the list, or the empty state when nothing matches.
 */
export declare function CapabilityList({ state, store, visible, agents }: {
    state: HubState;
    store: HubStore;
    visible: CapabilityItem[];
    agents: AgentView[];
}): ReactNode;
//# sourceMappingURL=CapabilityList.d.ts.map