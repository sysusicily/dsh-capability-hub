/**
 * Read-only agent definitions. Each entry names the MCP configuration files and
 * Skill roots this Hub reads for one third-party agent. Nothing here is ever
 * written: the `writable` flag exists so a future UI can keep the distinction
 * explicit.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentId, AgentView } from '../../shared/types.js'
import { expandHome } from '../util.js'

/** Roots and overrides used when resolving an agent's files. */
export interface AgentContext {
  home: string
  agentsHome: string
  /** Workspace root used for project-scoped files. */
  cwd: string
  /** Extra paths from the plugin config, merged after the defaults. */
  extra: Partial<Record<AgentId, { mcp?: string[]; skills?: string[] }>>
}

/** One file the scanner reads for MCP servers. */
export interface McpSource {
  path: string
  /**
   * Whether the file exists to hold MCP servers. General settings and state
   * files are `false`: finding no server container there only means nothing is
   * configured, so the scanner must not report it as a problem.
   */
  expectServers: boolean
}

/** One agent's file table. */
export interface AgentDefinition {
  id: AgentId
  name: string
  short: string
  color: string
  /** Path text shown in the UI, relative to home where possible. */
  sub: string
  /** Files that may hold MCP servers, in precedence order. */
  mcpFiles: (ctx: AgentContext) => McpSource[]
  /** Directories scanned for skills. */
  skillRoots: (ctx: AgentContext) => string[]
  /** The config path the UI names as this agent's root. */
  rootLabel: (ctx: AgentContext) => string
  /** Format of the first MCP file; later files are sniffed. */
  format: 'json' | 'jsonc' | 'toml'
}

/** Default workspace when the sandbox service publishes none. */
export function defaultAgentContext(extra: AgentContext['extra'] = {}): AgentContext {
  return {
    home: homedir(),
    agentsHome: process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents'),
    cwd: process.cwd(),
    extra,
  }
}

/** A file whose only job is holding MCP servers. */
const mcpFile = (path: string): McpSource => ({ path, expectServers: true })

/** A general settings or state file that may also carry an MCP section. */
const sharedFile = (path: string): McpSource => ({ path, expectServers: false })

/** Configured extra paths are explicit, so they count as MCP files. */
function mergeExtra(ctx: AgentContext, id: AgentId, kind: 'mcp' | 'skills'): string[] {
  const configured = ctx.extra[id]?.[kind] ?? []
  return configured.map(value => expandHome(value, ctx.home))
}

/** Extra MCP paths, treated as dedicated MCP files because the user named them. */
function extraMcpFiles(ctx: AgentContext, id: AgentId): McpSource[] {
  return mergeExtra(ctx, id, 'mcp').map(mcpFile)
}

const platform = process.platform

const vscodeUserConfig = (home: string): string => {
  if (platform === 'darwin') return join(home, 'Library/Application Support/Code/User/mcp.json')
  if (platform === 'win32') return join(process.env.APPDATA ?? join(home, 'AppData/Roaming'), 'Code/User/mcp.json')
  return join(home, '.config/Code/User/mcp.json')
}

const claude: AgentDefinition = {
  id: 'claude',
  name: 'Claude Code',
  short: 'CC',
  color: '#b2623c',
  sub: '~/.claude',
  format: 'json',
  mcpFiles: (ctx) => [
    // Claude Code writes this state file on first run, so an MCP-free copy is normal.
    sharedFile(join(ctx.home, '.claude.json')),
    sharedFile(join(ctx.home, '.claude/settings.json')),
    mcpFile(join(ctx.cwd, '.mcp.json')),
    ...extraMcpFiles(ctx, 'claude'),
  ],
  skillRoots: (ctx) => [join(ctx.home, '.claude/skills'), join(ctx.cwd, '.claude/skills'), ...mergeExtra(ctx, 'claude', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.claude/settings.json'),
}

const cursor: AgentDefinition = {
  id: 'cursor',
  name: 'Cursor',
  short: 'CU',
  color: '#3a5d94',
  sub: '~/.cursor',
  format: 'json',
  mcpFiles: (ctx) => [mcpFile(join(ctx.home, '.cursor/mcp.json')), mcpFile(join(ctx.cwd, '.cursor/mcp.json')), ...extraMcpFiles(ctx, 'cursor')],
  skillRoots: (ctx) => [
    join(ctx.home, '.cursor/skills'),
    join(ctx.home, '.cursor/skills-cursor'),
    join(ctx.agentsHome, 'skills'),
    ...mergeExtra(ctx, 'cursor', 'skills'),
  ],
  rootLabel: (ctx) => join(ctx.home, '.cursor/mcp.json'),
}

const codebuddy: AgentDefinition = {
  id: 'codebuddy',
  name: 'CodeBuddy CLI',
  short: 'CB',
  color: '#7a5195',
  sub: '~/.codebuddy',
  format: 'json',
  mcpFiles: (ctx) => [mcpFile(join(ctx.home, '.codebuddy/mcp.json')), mcpFile(join(ctx.cwd, '.codebuddy/mcp.json')), ...extraMcpFiles(ctx, 'codebuddy')],
  skillRoots: (ctx) => [join(ctx.home, '.codebuddy/skills'), ...mergeExtra(ctx, 'codebuddy', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.codebuddy/mcp.json'),
}

const workbuddy: AgentDefinition = {
  id: 'workbuddy',
  name: 'WorkBuddy',
  short: 'WB',
  color: '#a06b24',
  sub: '~/.workbuddy',
  format: 'json',
  mcpFiles: (ctx) => [
    mcpFile(join(ctx.home, '.workbuddy/mcp.json')),
    mcpFile(join(ctx.home, '.workbuddy/connectors.json')),
    ...extraMcpFiles(ctx, 'workbuddy'),
  ],
  skillRoots: (ctx) => [join(ctx.home, '.workbuddy/skills'), ...mergeExtra(ctx, 'workbuddy', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.workbuddy/mcp.json'),
}

const codex: AgentDefinition = {
  id: 'codex',
  name: 'Codex CLI',
  short: 'CX',
  color: '#4f6b52',
  sub: '~/.codex',
  format: 'toml',
  mcpFiles: (ctx) => [
    // Codex keeps MCP servers beside models and TUI settings in one config file.
    sharedFile(join(ctx.home, '.codex/config.toml')),
    sharedFile(join(ctx.home, '.config/codex/config.toml')),
    ...extraMcpFiles(ctx, 'codex'),
  ],
  skillRoots: (ctx) => [join(ctx.home, '.codex/skills'), ...mergeExtra(ctx, 'codex', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.codex/config.toml'),
}

const opencode: AgentDefinition = {
  id: 'opencode',
  name: 'OpenCode',
  short: 'OC',
  color: '#6a5d8c',
  sub: '~/.config/opencode',
  format: 'json',
  mcpFiles: (ctx) => [
    // OpenCode's config carries plugins too, so MCP is only one of its sections.
    sharedFile(join(ctx.home, '.config/opencode/opencode.json')),
    sharedFile(join(ctx.cwd, 'opencode.json')),
    ...extraMcpFiles(ctx, 'opencode'),
  ],
  skillRoots: (ctx) => [join(ctx.home, '.config/opencode/skills'), ...mergeExtra(ctx, 'opencode', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.config/opencode/opencode.json'),
}

const vscode: AgentDefinition = {
  id: 'vscode',
  name: 'VS Code',
  short: 'VS',
  color: '#3f6f9c',
  sub: 'User/mcp.json',
  format: 'json',
  mcpFiles: (ctx) => [mcpFile(vscodeUserConfig(ctx.home)), mcpFile(join(ctx.cwd, '.vscode/mcp.json')), ...extraMcpFiles(ctx, 'vscode')],
  skillRoots: (ctx) => [...mergeExtra(ctx, 'vscode', 'skills')],
  rootLabel: (ctx) => vscodeUserConfig(ctx.home),
}

const windsurf: AgentDefinition = {
  id: 'windsurf',
  name: 'Windsurf',
  short: 'WS',
  color: '#2f7d78',
  sub: '~/.codeium/windsurf',
  format: 'json',
  mcpFiles: (ctx) => [mcpFile(join(ctx.home, '.codeium/windsurf/mcp_config.json')), ...extraMcpFiles(ctx, 'windsurf')],
  skillRoots: (ctx) => [...mergeExtra(ctx, 'windsurf', 'skills')],
  rootLabel: (ctx) => join(ctx.home, '.codeium/windsurf/mcp_config.json'),
}

/** Every external agent, in sidebar order; DSH is presented by the Host itself. */
export const EXTERNAL_AGENTS: readonly AgentDefinition[] = [
  claude, cursor, codebuddy, workbuddy, codex, opencode, vscode, windsurf,
]

/** DSH's own presentation. */
export const DSH_VIEW: AgentView = {
  id: 'dsh',
  name: 'DeepSeek Harness',
  short: 'DSH',
  color: '#0e6b60',
  sub: '当前 profile',
  root: 'cordis.patch.yml',
  writable: true,
  available: true,
}

/**
 * Build the agent rows the page shows.
 * @param ctx - resolved roots.
 * @param available - per-agent availability from the scanner.
 * @param dshRoot - the profile patch path.
 * @returns DSH first, external agents after it.
 */
export function agentViews(ctx: AgentContext, available: Partial<Record<AgentId, boolean>>, dshRoot: string): AgentView[] {
  const dsh: AgentView = { ...DSH_VIEW, root: dshRoot }
  const external = EXTERNAL_AGENTS.map((definition): AgentView => ({
    id: definition.id,
    name: definition.name,
    short: definition.short,
    color: definition.color,
    sub: definition.sub,
    root: definition.rootLabel(ctx),
    writable: false,
    available: available[definition.id] === true,
  }))
  return [dsh, ...external]
}
