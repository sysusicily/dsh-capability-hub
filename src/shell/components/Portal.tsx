/**
 * Overlay portal. Drawer, dialogs and toasts live on `document.body` so a host
 * pane's overflow or transform cannot clip them; the wrapper still carries
 * `.dsh-capability-hub` so the scoped variables and prefix rules apply.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Container-width bucket shared with the page root. */
export type ChSize = 'wide' | 'medium' | 'narrow' | 'small'

/**
 * Render children into a body-level scoped wrapper.
 * @param props - bucket and content.
 * @returns the portal.
 */
export function Portal({ size, children }: { size: ChSize; children: ReactNode }): ReactNode {
  const [target] = useState<HTMLDivElement | null>(() => {
    if (typeof document === 'undefined') return null
    const element = document.createElement('div')
    element.className = 'dsh-capability-hub ch-layer'
    element.dataset.chSize = 'wide'
    return element
  })

  useEffect(() => {
    if (target === null) return
    document.body.appendChild(target)
    return () => {
      target.remove()
    }
  }, [target])

  useEffect(() => {
    if (target !== null) target.dataset.chSize = size
  }, [target, size])

  if (target === null) return null
  return createPortal(children, target)
}
