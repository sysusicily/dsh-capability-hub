/**
 * One capability card in list or grid view. Scope chips name the agents that
 * actually have this capability; the switch, restart and uninstall stay in
 * place and disable when the write is not allowed.
 */
import type { ReactNode } from 'react';
import type { AgentView, CapabilityItem } from '../../shared/types.js';
import type { HubStore } from '../store.js';
/**
 * One item.
 * @param props - item, agent views and actions.
 * @returns the card.
 */
export declare function CapabilityCard({ item, agents, store, bridgeMissing, compact }: {
    item: CapabilityItem;
    agents: AgentView[];
    store: HubStore;
    bridgeMissing: boolean;
    /** Tight row used by the global band, where the job is scanning rather than managing. */
    compact?: boolean;
}): ReactNode;
//# sourceMappingURL=CapabilityCard.d.ts.map