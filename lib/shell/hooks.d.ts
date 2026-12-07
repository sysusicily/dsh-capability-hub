/**
 * Small React helpers shared by the drawer and the dialogs: exit-presence so
 * the CSS transitions can finish, a focus trap, and focus restoration.
 */
import { type RefObject } from 'react';
/**
 * Keep an element mounted long enough to play its closing transition.
 * @param open - whether it should be visible.
 * @param durationMs - transition duration.
 * @returns whether the element should render.
 */
export declare function usePresence(open: boolean, durationMs: number): boolean;
/**
 * Focus the first control on open, trap Tab inside, and restore the previous
 * focus on close. `open` stays false while a closed dialog plays its exit.
 * @param open - whether the dialog is interactive.
 * @param ref - dialog root.
 */
export declare function useFocusTrap(open: boolean, ref: RefObject<HTMLElement | null>): void;
/** Copy text and report whether the clipboard path worked. */
export declare function copyText(text: string): Promise<boolean>;
/** Reusable ref that always points at the latest value. */
export declare function useLatest<T>(value: T): RefObject<T>;
//# sourceMappingURL=hooks.d.ts.map