/**
 * Host entry: wire the two DSH adapters, the third-party scanner, the install
 * pipelines and the Remote service into one plugin. Nothing is written outside
 * DSH; every third-party path is read-only.
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-config-editor'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-mcp-manager'
import type {} from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-tools'
import type { AgentId } from '../shared/types.js'
import { expandHome } from './util.js'
import { SerialQueue } from './util.js'
import { UndoRegistry } from './undo.js'
import { ActivityLog } from './activity.js'
import { DisabledManifest, DisabledSkillProvider } from './skills-state.js'
import { DshMcpAdapter } from './dsh-mcp.js'
import { DshSkillsAdapter } from './dsh-skills.js'
import { ExternalScanner } from './interop/scan.js'
import { defaultAgentContext, type AgentContext } from './interop/agents.js'
import { InstallCoordinator } from './install.js'
import { SnapshotBuilder } from './snapshot.js'
import { CapabilityHubRemote } from './remote.js'

/** Extra MCP files and Skill roots per third-party agent. */
export type AgentOverrides = Partial<Record<AgentId, { mcp?: string[]; skills?: string[] }>>

/** Plugin configuration. */
export interface Config {
  /** Explicit `$DSH_HOME`; defaults to `DSH_HOME`, then `~/.dsh`. */
  dshHome?: string
  /** Explicit shared agents root; defaults to `DSH_AGENTS_HOME`, then `~/.agents`. */
  agentsHome?: string
  /** Workspace used for project-scoped files; defaults to the sandbox policy root or `process.cwd()`. */
  workspaceRoot?: string
  /** Additional read-only paths by agent. */
  agents?: AgentOverrides
}

/** Services this plugin needs before it can activate. */
export const inject = ['configEditor', 'pluginManager', 'mcpManager', 'tools', 'skills'] as const

/** Resolve a configured or ambient path. */
function resolvePath(configured: string | undefined, envName: string, fallback: string): string {
  const fromEnv = process.env[envName]
  const selected = configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback)
  return resolve(expandHome(selected, homedir()))
}

/** The plugin instance. */
export default class CapabilityHubPlugin {
  static inject = inject

  constructor(ctx: Context, config: Config = {}) {
    const dshHome = resolvePath(config.dshHome, 'DSH_HOME', join(homedir(), '.dsh'))
    const agentsHome = resolvePath(config.agentsHome, 'DSH_AGENTS_HOME', join(homedir(), '.agents'))
    const policy = (ctx as unknown as { sandboxPolicy?: { workspaceRoot?: string } }).sandboxPolicy
    const workspaceRoot = resolvePath(config.workspaceRoot ?? policy?.workspaceRoot, 'DSH_WORKSPACE', process.cwd())

    const queue = new SerialQueue()
    const undo = new UndoRegistry()
    const activity = new ActivityLog()
    const manifest = new DisabledManifest(join(dshHome, 'capability-hub'), {
      warn: (message: string) => { ctx.logger.warn(message) },
    })

    let invalidate = (): void => {}
    ctx.skills.registerProvider((control) => {
      invalidate = control.invalidate
      return new DisabledSkillProvider(manifest, control)
    })

    const mcp = new DshMcpAdapter({ ctx, queue, undo, activity })
    const skills = new DshSkillsAdapter({
      ctx,
      dshHome,
      workspaceRoot,
      queue,
      undo,
      activity,
      manifest,
      invalidate: () => { invalidate() },
    })

    const agentContext: AgentContext = {
      ...defaultAgentContext(config.agents ?? {}),
      home: homedir(),
      agentsHome,
      cwd: workspaceRoot,
    }
    const scanner = new ExternalScanner(agentContext)
    const installs = new InstallCoordinator({ queue, undo, mcp, skills, scanner })
    const builder = new SnapshotBuilder({
      ctx,
      mcp,
      skills,
      scanner,
      agentContext,
      activity,
      profilePatchPath: ctx.configEditor.documentPath,
    })
    const remote = new CapabilityHubRemote(ctx, { ctx, builder, mcp, skills, installs, undo })

    ctx.effect(() => () => {
      remote.dispose()
      mcp.dispose()
      installs.dispose()
      undo.clear()
    }, 'capability-hub disposal')
  }
}

/** Functional form for tests and callers that mount the plugin explicitly. */
export function apply(ctx: Context, config: Config = {}): void {
  new CapabilityHubPlugin(ctx, config)
}
