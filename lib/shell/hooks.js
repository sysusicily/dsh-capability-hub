/**
 * Small React helpers shared by the drawer and the dialogs: exit-presence so
 * the CSS transitions can finish, a focus trap, and focus restoration.
 */
import { useEffect, useRef, useState } from 'react';
/**
 * Keep an element mounted long enough to play its closing transition.
 * @param open - whether it should be visible.
 * @param durationMs - transition duration.
 * @returns whether the element should render.
 */
export function usePresence(open, durationMs) {
    const [mounted, setMounted] = useState(open);
    useEffect(() => {
        if (open) {
            setMounted(true);
            return;
        }
        const timer = setTimeout(() => setMounted(false), durationMs);
        return () => clearTimeout(timer);
    }, [open, durationMs]);
    return mounted;
}
/**
 * Focus the first control on open, trap Tab inside, and restore the previous
 * focus on close. `open` stays false while a closed dialog plays its exit.
 * @param open - whether the dialog is interactive.
 * @param ref - dialog root.
 */
export function useFocusTrap(open, ref) {
    useEffect(() => {
        if (!open)
            return;
        const previous = typeof document === 'undefined'
            ? null
            : document.activeElement;
        const timer = setTimeout(() => {
            const root = ref.current;
            if (root === null)
                return;
            const target = root.querySelector('[data-ch-autofocus], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])');
            target?.focus();
        }, 40);
        const onKeyDown = (event) => {
            if (event.key !== 'Tab')
                return;
            const root = ref.current;
            if (root === null)
                return;
            const nodes = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
            if (nodes.length === 0)
                return;
            const first = nodes[0];
            const last = nodes[nodes.length - 1];
            if (first === undefined || last === undefined)
                return;
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            }
            else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('keydown', onKeyDown);
            previous?.focus?.();
        };
    }, [open, ref]);
}
/** Copy text and report whether the clipboard path worked. */
export async function copyText(text) {
    try {
        if (navigator.clipboard === undefined)
            return false;
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch {
        return false;
    }
}
/** Reusable ref that always points at the latest value. */
export function useLatest(value) {
    const ref = useRef(value);
    ref.current = value;
    return ref;
}
//# sourceMappingURL=hooks.js.map