/**
 * One capability card in list or grid view. Read-only agents keep their
 * controls in place but disabled, so the layout matches the prototype while the
 * write boundary stays DSH-only.
 */
import type { ReactNode } from 'react';
import type { AgentView, CapabilityItem } from '../../shared/types.js';
import type { HubStore } from '../store.js';
/**
 * One item.
 * @param props - item, agent views and actions.
 * @returns the card.
 */
export declare function CapabilityCard({ item, agents, store, bridgeMissing }: {
    item: CapabilityItem;
    agents: AgentView[];
    store: HubStore;
    bridgeMissing: boolean;
}): ReactNode;
//# sourceMappingURL=CapabilityCard.d.ts.map