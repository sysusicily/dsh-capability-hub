/**
 * Overlay portal. Drawer, dialogs and toasts live on `document.body` so a host
 * pane's overflow or transform cannot clip them; the wrapper still carries
 * `.dsh-capability-hub` so the scoped variables and prefix rules apply.
 */
import { type ReactNode } from 'react';
/** Container-width bucket shared with the page root. */
export type ChSize = 'wide' | 'medium' | 'narrow' | 'small';
/**
 * Render children into a body-level scoped wrapper.
 * @param props - bucket and content.
 * @returns the portal.
 */
export declare function Portal({ size, children }: {
    size: ChSize;
    children: ReactNode;
}): ReactNode;
//# sourceMappingURL=Portal.d.ts.map