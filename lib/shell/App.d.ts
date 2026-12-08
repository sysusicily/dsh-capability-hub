/**
 * The centre page. It owns the store's lifetime, measures the container for the
 * three prototype breakpoints, and composes the sidebar, header, stats, cards
 * and the portalled overlays.
 */
import { type ReactNode } from 'react';
import type { HubApi } from './api.js';
/**
 * Drawer width that absorbs the empty band to the right of the main column.
 * Below the floor the drawer stays put and overlays the column, as on a normal window.
 * @param contentRight - main column's right edge, in viewport pixels.
 * @param viewportWidth - layout viewport width.
 * @returns the drawer width in pixels.
 */
export declare function fittedDrawerWidth(contentRight: number, viewportWidth: number): number;
/**
 * Mount the page against one API.
 * @param props - the Host Remote face.
 * @returns the page.
 */
export declare function CapabilityHubPage({ api }: {
    api: HubApi;
}): ReactNode;
//# sourceMappingURL=App.d.ts.map