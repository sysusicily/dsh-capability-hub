/**
 * Fold DSH rows and read-only third-party discovery into the one immutable
 * snapshot the page renders. DSH wins every duplicate key; the other agents'
 * copies only contribute `installedScopes`.
 */
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { AgentId, AgentView, CapabilityItem, HubSnapshot } from '../shared/types.js'
import { capabilityKey } from '../shared/keys.js'
import { redactConfig } from '../shared/redact.js'
import { bridgeMissingCount } from '../shared/filter.js'
import { agentViews } from './interop/agents.js'
import type { AgentContext } from './interop/agents.js'
import type { ExternalScanner } from './interop/scan.js'
import type { NormalizedServer } from './interop/parse-config.js'
import type { ScannedSkill } from './interop/skills.js'
import type { DshMcpAdapter } from './dsh-mcp.js'
import type { DshSkillsAdapter } from './dsh-skills.js'
import type { ActivityLog } from './activity.js'

interface BuilderDeps {
  ctx: Context
  mcp: DshMcpAdapter
  skills: DshSkillsAdapter
  scanner: ExternalScanner
  agentContext: AgentContext
  activity: ActivityLog
  profilePatchPath: string
}

/** Read-only config of one external server, ready for masking. */
function externalConfig(server: NormalizedServer): Record<string, unknown> {
  if (server.transport === 'streamable-http') {
    return { transport: server.transport, url: server.url ?? '', headers: server.headers ?? {} }
  }
  return {
    transport: server.transport,
    command: server.command ?? '',
    args: server.args ?? [],
    env: server.env ?? {},
    ...(server.cwd === undefined ? {} : { cwd: server.cwd }),
  }
}

/** Display target of one external server after masking. */
function maskedTarget(config: Record<string, unknown>): string {
  if (config.transport === 'streamable-http') return String(config.url ?? '')
  const command = typeof config.command === 'string' ? config.command : ''
  const args = Array.isArray(config.args) ? config.args.filter((part): part is string => typeof part === 'string') : []
  return [command, ...args].filter(part => part.length > 0).join(' ')
}

/** Build the read-only card for one external MCP server. */
function externalMcpItem(agent: AgentView, file: string, server: NormalizedServer): CapabilityItem {
  const redacted = redactConfig(externalConfig(server))
  const target = maskedTarget(redacted.value)
  return {
    key: capabilityKey('mcp', server.name),
    kind: 'mcp',
    name: server.name,
    description: server.description ?? `${server.transport === 'streamable-http' ? '远程 Streamable HTTP' : '本地 stdio'} · ${target}`,
    status: 'configured',
    source: file,
    sourceLabel: agent.name,
    owner: agent.id,
    target,
    transport: server.transport,
    tools: [],
    toolCountKnown: false,
    config: redacted.value,
    redactedFields: redacted.masked.map(field => field.path),
    needsCredential: false,
    installedScopes: [agent.id],
    managed: {
      canEdit: false,
      canToggle: false,
      canRestart: false,
      canRemove: false,
      readOnlyReason: 'external',
    },
  }
}

/** Build the read-only card for one external skill. */
function externalSkillItem(agent: AgentView, skill: ScannedSkill): CapabilityItem {
  return {
    key: capabilityKey('skill', skill.name),
    kind: 'skill',
    name: skill.name,
    description: skill.description.length > 0 ? skill.description : '未提供描述',
    status: 'configured',
    source: skill.path,
    sourceLabel: agent.name,
    owner: agent.id,
    target: skill.path,
    tools: [],
    toolCountKnown: false,
    redactedFields: [],
    needsCredential: false,
    installedScopes: [agent.id],
    skill: {
      path: skill.path,
      modelInvocable: skill.modelInvocable,
      userInvocable: skill.userInvocable,
      source: 'external',
      bodyExcerpt: skill.bodyExcerpt,
    },
    managed: {
      canEdit: false,
      canToggle: false,
      canRestart: false,
      canRemove: false,
      readOnlyReason: 'external',
    },
  }
}

/** Fold a duplicate into the DSH-owned item, preserving DSH as owner. */
function fold(existing: CapabilityItem, incoming: CapabilityItem): void {
  existing.installedScopes = [...new Set([...existing.installedScopes, ...incoming.installedScopes])]
}

/** Snapshot rebuild with a stable revision hash. */
export class SnapshotBuilder {
  private readonly deps: BuilderDeps

  constructor(deps: BuilderDeps) {
    this.deps = deps
  }

  /**
   * Build the current page state.
   * @returns the snapshot, with a content hash that changes only with content.
   */
  async build(): Promise<HubSnapshot> {
    const warnings: string[] = []
    const scan = await this.deps.scanner.scan()
    warnings.push(...scan.warnings)
    const mcp = await this.deps.mcp.list()
    warnings.push(...mcp.warnings)
    const skills = await this.deps.skills.list()
    warnings.push(...skills.warnings)

    const items = [...mcp.items, ...skills.items]
    const byKey = new Map(items.map(item => [item.key, item]))

    const views = new Map<AgentId, AgentView>()
    for (const view of agentViews(this.deps.agentContext, scan.available, this.deps.profilePatchPath)) views.set(view.id, view)

    for (const entry of scan.mcp) {
      const agent = views.get(entry.agent)
      if (agent === undefined) continue
      const item = externalMcpItem(agent, entry.file, entry.server)
      const existing = byKey.get(item.key)
      if (existing !== undefined) {
        fold(existing, item)
        continue
      }
      byKey.set(item.key, item)
      items.push(item)
    }
    for (const entry of scan.skills) {
      const agent = views.get(entry.agent)
      if (agent === undefined) continue
      const item = externalSkillItem(agent, entry.skill)
      const existing = byKey.get(item.key)
      if (existing !== undefined) {
        fold(existing, item)
        continue
      }
      byKey.set(item.key, item)
      items.push(item)
    }

    // Guard against two external agents presenting the same key twice.
    const deduped: CapabilityItem[] = []
    const seen = new Set<string>()
    for (const item of items) {
      if (seen.has(item.key)) {
        const first = deduped.find(candidate => candidate.key === item.key)
        if (first !== undefined) fold(first, item)
        continue
      }
      seen.add(item.key)
      deduped.push(item)
    }

    const orderedViews = [...views.values()]
    const content = {
      agents: orderedViews,
      items: deduped,
      activity: this.deps.activity.list(),
      bridgeMissingCount: bridgeMissingCount(deduped),
      warnings: [...new Set(warnings)],
      credentialsAvailable: this.deps.mcp.credentialsAvailable,
      profilePatchPath: this.deps.profilePatchPath,
    }
    const revision = createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16)
    return {
      revision,
      generatedAt: Date.now(),
      ...content,
    }
  }
}
