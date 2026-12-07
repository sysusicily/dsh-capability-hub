/**
 * The prototype's inline icon sprite. Every glyph is a 24×24 stroke path so the
 * page ships no icon dependency and inherits `currentColor` exactly like the
 * HTML mock.
 */
import type { ReactNode } from 'react'

/** Prototype glyph names. */
export type IconName =
  | 'hub' | 'terminal' | 'grid' | 'bridge' | 'search' | 'plus' | 'close'
  | 'down' | 'refresh' | 'trash' | 'power' | 'code' | 'copy' | 'bolt'
  | 'info' | 'alert' | 'clip' | 'folder' | 'check' | 'undo' | 'list'
  | 'card' | 'export' | 'clock' | 'shield' | 'spark'

const PATHS: Record<IconName, ReactNode> = {
  hub: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v7M12 15v7M2 12h7M15 12h7M4.9 4.9l5 5M14.1 14.1l5 5M19.1 4.9l-5 5M9.9 14.1l-5 5" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 9 3 3-3 3M13 15h4" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  bridge: (
    <>
      <path d="M4 7h9a4 4 0 0 1 0 8h-2M20 17h-9a4 4 0 0 1 0-8h2" />
      <path d="m7 4-3 3 3 3M17 20l3-3-3-3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  down: <path d="m9 18 6-6-6-6" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  power: <path d="M12 3v9M6.2 6.2a8 8 0 1 0 11.6 0" />,
  code: <path d="m9 8-4 4 4 4M15 8l4 4-4 4" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>
  ),
  bolt: <path d="m13 2-9 11h7l-1 9 9-11h-7l1-9Z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  clip: (
    <>
      <path d="M9 4h9a3 3 0 0 1 3 3v13H6V7a3 3 0 0 1 3-3Z" />
      <path d="M9 4v5a3 3 0 0 0 6 0V4" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10H3V7Z" />,
  check: <path d="m5 13 4 4L19 7" />,
  undo: <path d="M4 8h10a6 6 0 0 1 0 12h-3M4 8l4-4M4 8l4 4" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  card: (
    <>
      <rect x="3" y="4" width="8" height="7" rx="1" />
      <rect x="13" y="4" width="8" height="7" rx="1" />
      <rect x="3" y="13" width="8" height="7" rx="1" />
      <rect x="13" y="13" width="8" height="7" rx="1" />
    </>
  ),
  export: <path d="M12 3v12m0-12-4 4m4-4 4 4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
      <path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />
    </>
  ),
}

/**
 * One prototype glyph.
 * @param props - glyph, edge length and extra class.
 * @returns an inline SVG.
 */
export function Icon({ name, size = 16, className }: {
  name: IconName
  size?: number
  className?: string
}): ReactNode {
  return (
    <svg
      className={className === undefined ? 'ch-i' : `ch-i ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}

/**
 * Sidebar entry glyph: the Hub mark the prototype uses in its brand block.
 * @param props - optional size and class from the rendered slot.
 * @returns the icon.
 */
export function CapabilityHubIcon({ size = 16, className }: { size?: number; className?: string }): ReactNode {
  return <Icon name="hub" size={size} {...(className === undefined ? {} : { className })} />
}
