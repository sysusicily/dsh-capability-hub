/**
 * One capability card in list or grid view. Scope chips name the agents that
 * actually have this capability; the switch, restart and uninstall stay in
 * place and disable when the write is not allowed.
 */
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import type { AgentView, CapabilityItem } from '../../shared/types.js'
import { Icon } from '../icons.js'
import type { HubStore } from '../store.js'
import { Avatar, CatalogMark, ScopeChips, StatusBadge } from './common.js'
import { agentsById, DSH_ONLY_HINT, inDsh, sourceText, targetId, toolText } from '../view.js'

/** Stop a nested control from opening the drawer. */
function isolate(action: () => void): (event: MouseEvent) => void {
  return (event) => {
    event.preventDefault()
    event.stopPropagation()
    action()
  }
}

/**
 * One item.
 * @param props - item, agent views and actions.
 * @returns the card.
 */
export function CapabilityCard({ item, agents, store, bridgeMissing, compact = false }: {
  item: CapabilityItem
  agents: AgentView[]
  store: HubStore
  bridgeMissing: boolean
  /** Tight row used by the global band, where the job is scanning rather than managing. */
  compact?: boolean
}): ReactNode {
  const byId = new Map(agents.map(agent => [agent.id, agent]))
  const owner = byId.get(item.owner)
  const skill = item.kind === 'skill'
  const installed = inDsh(item)
  const on = item.status !== 'disabled'
  const canToggle = installed && item.managed.canToggle
  const canRestart = item.kind === 'mcp' && item.managed.canRestart
  const canRemove = installed && item.managed.canRemove

  const open = (): void => store.openItem(item.key)
  const readonlyReason = item.managed.readOnlyReason ?? DSH_ONLY_HINT
  const description = item.description.length > 0 ? item.description : '暂无描述'
  const showDescription = !compact || (item.description.length > 0 && item.description !== '未提供描述')

  return (
    <article
      className={compact ? 'ch-card ch-compact' : 'ch-card'}
      role="button"
      tabIndex={0}
      aria-label={`查看 ${item.name} 详情`}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          open()
        }
      }}
    >
      <Avatar name={item.name} skill={skill} />
      <div className="ch-card-body">
        <div className="ch-card-title">
          <h3>{item.name}</h3>
          <StatusBadge item={item} />
          {compact ? <span className="ch-badge">{item.sourceLabel}</span> : skill ? (
            <span className="ch-badge ch-brand">Skill</span>
          ) : (
            <span className="ch-badge">{item.transport === 'streamable-http' ? 'HTTP' : 'stdio'}</span>
          )}
          {owner !== undefined && item.owner !== 'dsh' ? (
            <span className="ch-origin">
              <i className="ch-dot" style={{ '--ch-agent': owner.color } as CSSProperties} />
              {owner.short}
            </span>
          ) : null}
        </div>
        {showDescription ? <p className="ch-card-desc">{description}</p> : null}
        {skill ? <CatalogMark item={item} /> : null}
        {compact ? null : (
          <div className="ch-meta">
            <span>
              <Icon name={skill ? 'folder' : 'bolt'} />
              {toolText(item)}
            </span>
            {skill ? null : <span className="ch-mono">{targetId(item)}</span>}
          </div>
        )}
      </div>
      <div className="ch-card-right">
        {compact ? null : <ScopeChips item={item} agents={agents} store={store} />}
        {bridgeMissing ? (
          installed
            ? <span className="ch-badge ch-ok">已同步到 DSH</span>
            : (
              <button
                type="button"
                className="ch-btn ch-sm ch-primary"
                onClick={isolate(() => { void store.installKey(item.key) })}
              >
                引入
              </button>
            )
        ) : (
          <div className="ch-card-actions">
            <button
              type="button"
              role="switch"
              aria-checked={on && installed}
              aria-label={`${on && installed ? '停用' : '启用'} ${item.name}`}
              className={on && installed ? 'ch-switch on' : 'ch-switch'}
              disabled={!canToggle}
              title={!installed ? DSH_ONLY_HINT : canToggle ? undefined : `来源只读：${readonlyReason}`}
              onClick={isolate(() => { void store.toggle(item.key) })}
            />
            {skill ? null : (
              <button
                type="button"
                className="ch-mini"
                title={canRestart ? '重启连接' : `只读：${readonlyReason}`}
                aria-label={`重启 ${item.name}`}
                disabled={!canRestart}
                onClick={isolate(() => { void store.restart(item) })}
              >
                <Icon name="refresh" />
              </button>
            )}
            <button
              type="button"
              className="ch-mini ch-danger"
              title={canRemove ? '卸载' : `只读：${readonlyReason}`}
              aria-label={`卸载 ${item.name}`}
              disabled={!canRemove}
              onClick={isolate(() => store.openUninstall(item.key))}
            >
              <Icon name="trash" />
            </button>
          </div>
        )}
      </div>
    </article>
  )
}
