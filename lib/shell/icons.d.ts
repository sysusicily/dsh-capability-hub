/**
 * The prototype's inline icon sprite. Every glyph is a 24×24 stroke path so the
 * page ships no icon dependency and inherits `currentColor` exactly like the
 * HTML mock.
 */
import type { ReactNode } from 'react';
/** Prototype glyph names. */
export type IconName = 'hub' | 'terminal' | 'grid' | 'bridge' | 'search' | 'plus' | 'close' | 'down' | 'refresh' | 'trash' | 'power' | 'code' | 'copy' | 'bolt' | 'info' | 'alert' | 'clip' | 'folder' | 'check' | 'undo' | 'list' | 'card' | 'export' | 'clock' | 'shield' | 'spark';
/**
 * One prototype glyph.
 * @param props - glyph, edge length and extra class.
 * @returns an inline SVG.
 */
export declare function Icon({ name, size, className }: {
    name: IconName;
    size?: number;
    className?: string;
}): ReactNode;
/**
 * Sidebar entry glyph: the Hub mark the prototype uses in its brand block.
 * @param props - optional size and class from the rendered slot.
 * @returns the icon.
 */
export declare function CapabilityHubIcon({ size, className }: {
    size?: number;
    className?: string;
}): ReactNode;
//# sourceMappingURL=icons.d.ts.map