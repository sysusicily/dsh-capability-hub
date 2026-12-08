import type { AgentId, CapabilityItem, CapabilityKind, CapabilityStatus } from './types.js';
/** Which of the three sidebar views is open. */
export type ScopeView = 'dsh' | 'other' | 'bridge';
/** The bridge sub-filter; only meaningful in the `bridge` view. */
export type BridgeMode = 'missing' | 'both' | 'dshonly';
/** Everything that narrows the visible list. */
export interface ViewFilter {
    scope: ScopeView;
    agent: AgentId | 'all';
    bridge: BridgeMode;
    type: CapabilityKind;
    status: CapabilityStatus | 'all';
    query: string;
    sort: 'default' | 'name' | 'status';
}
/** One statistics card. */
export interface StatCard {
    label: string;
    value: number | string;
    sub: string;
    tone: '' | 'good' | 'warn';
}
/** Default filter state used by the page. */
export declare const DEFAULT_FILTER: ViewFilter;
/**
 * Whether an item is installed outside DSH.
 * @param item - capability.
 * @returns true when at least one non-DSH agent installs it.
 */
export declare function installedExternally(item: CapabilityItem): boolean;
/**
 * Whether an item belongs to the open view.
 * @param item - capability.
 * @param view - scope and sub-filter.
 * @returns true when the item belongs.
 */
export declare function inScope(item: CapabilityItem, view: Pick<ViewFilter, 'scope' | 'agent' | 'bridge'>): boolean;
/**
 * Count external capabilities DSH does not have.
 * @param items - every capability.
 * @returns the "待引入" count.
 */
export declare function bridgeMissingCount(items: CapabilityItem[]): number;
/**
 * Apply the type, status and keyword filters, then sort.
 * @param items - every capability.
 * @param filter - current view state.
 * @returns the items the list should render.
 */
export declare function visibleItems(items: CapabilityItem[], filter: ViewFilter): CapabilityItem[];
/**
 * The status options offered for the selected type tab.
 * @param type - current type tab; there is no combined "all" tab.
 * @returns status values and their labels, starting with "all".
 */
export declare function statusOptions(type: CapabilityKind): Array<{
    value: CapabilityStatus | 'all';
    label: string;
}>;
/**
 * Build the four statistics cards for the open view.
 * @param items - every capability.
 * @param view - scope and sub-filter.
 * @returns four cards in prototype order.
 */
export declare function statsFor(items: CapabilityItem[], view: Pick<ViewFilter, 'scope' | 'agent' | 'bridge'>): StatCard[];
//# sourceMappingURL=filter.d.ts.map