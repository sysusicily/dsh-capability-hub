/**
 * Small presentational pieces shared by the page, cards and drawer.
 */
import type { ReactNode } from 'react';
import type { AgentView, CapabilityItem } from '../../shared/types.js';
import type { HubStore } from '../store.js';
/** The deterministic square/tile avatar. */
export declare function Avatar({ name, skill }: {
    name: string;
    skill: boolean;
}): ReactNode;
/** Status chip with the prototype's dot. */
export declare function StatusBadge({ item }: {
    item: CapabilityItem;
}): ReactNode;
/** The DSH + third-party installation chips. */
export declare function ScopeChips({ item, agents, store, disabled }: {
    item: CapabilityItem;
    agents: AgentView[];
    store: HubStore;
    disabled?: boolean;
}): ReactNode;
/** One titled block inside the drawer. */
export declare function Section({ title, children }: {
    title: string;
    children: ReactNode;
}): ReactNode;
/** Copy-to-clipboard button used by the drawer. */
export declare function CopyButton({ text, label }: {
    text: string;
    label?: string;
}): ReactNode;
//# sourceMappingURL=common.d.ts.map