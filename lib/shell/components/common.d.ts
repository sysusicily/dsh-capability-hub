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
/**
 * Badge and one-line reason for a skill the model catalog omits, or for a
 * disable that did not actually remove it from `<available_skills>`.
 */
export declare function CatalogMark({ item }: {
    item: CapabilityItem;
}): ReactNode;
/** Status chip with the prototype's dot. */
export declare function StatusBadge({ item }: {
    item: CapabilityItem;
}): ReactNode;
/**
 * Where this capability is installed.
 * Uninstalled third-party agents are omitted: a plus for each of them reads as
 * noise, and those rows are read-only anyway. A missing DSH install stays as
 * one `+ DSH` chip, the only write the page can offer.
 */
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