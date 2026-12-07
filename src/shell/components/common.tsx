/**
 * Small presentational pieces shared by the page, cards and drawer.
 */
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import type { AgentView, CapabilityItem } from '../../shared/types.js'
import { Icon } from '../icons.js'
import { colorFor, initialOf, READ_ONLY_HINT, statusLabel, statusTone } from '../view.js'
import type { HubStore } from '../store.js'

/** The deterministic square/tile avatar. */
export function Avatar({ name, skill }: { name: string; skill: boolean }): ReactNode {
  return (
    <div
      className={skill ? 'ch-avatar ch-skill' : 'ch-avatar'}
      style={{ '--ch-av': colorFor(name) } as CSSProperties}
      aria-hidden="true"
    >
      {initialOf(name)}
    </div>
  )
}

/** Status chip with the prototype's dot. */
export function StatusBadge({ item }: { item: CapabilityItem }): ReactNode {
  const tone = statusTone(item)
  return (
    <span className={tone.length > 0 ? `ch-badge ch-${tone}` : 'ch-badge'}>
      <b />
      {statusLabel(item)}
    </span>
  )
}

/** The DSH + third-party installation chips. */
export function ScopeChips({ item, agents, store, disabled }: {
  item: CapabilityItem
  agents: AgentView[]
  store: HubStore
  disabled?: boolean
}): ReactNode {
  const stop = (event: MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <div className="ch-scopeline" title="安装范围">
      {agents.map((agent) => {
        const installed = item.installedScopes.includes(agent.id)
        const writable = agent.id === 'dsh' && agent.writable && !(disabled ?? false)
        const tooltip = !agent.writable
          ? READ_ONLY_HINT
          : installed
            ? `从 ${agent.name} 卸载`
            : `安装到 ${agent.name}`
        return (
          <button
            key={agent.id}
            type="button"
            className={installed ? 'ch-chip on' : 'ch-chip add'}
            style={installed ? undefined : ({ '--ch-agent': agent.color } as CSSProperties)}
            disabled={!writable}
            title={tooltip}
            aria-label={tooltip}
            onClick={(event) => {
              stop(event)
              if (!writable) return
              if (installed) store.openUninstall(item.key)
              else void store.installKey(item.key)
            }}
          >
            {installed ? agent.short : '+'}
          </button>
        )
      })}
    </div>
  )
}

/** One titled block inside the drawer. */
export function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return (
    <div className="ch-section">
      <h4>{title}</h4>
      {children}
    </div>
  )
}

/** Copy-to-clipboard button used by the drawer. */
export function CopyButton({ text, label = '复制' }: { text: string; label?: string }): ReactNode {
  return (
    <button
      type="button"
      className="ch-btn ch-sm"
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => {})
      }}
    >
      <Icon name="copy" />
      {label}
    </button>
  )
}
