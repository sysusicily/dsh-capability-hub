/**
 * Configuration parsing and normalization. One normalizer serves the read-only
 * interop scanner and the paste importer, so a server looks the same whichever
 * door it came through.
 */
import { createRequire } from 'node:module'
import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'

// json5 is CJS (`module.exports = { parse }`). Node ESM does not expose that as a named export.
const { parse: parseJson5 } = createRequire(import.meta.url)('json5') as typeof import('json5')

/** One server, normalized to the fields the MCP manager accepts. */
export interface NormalizedServer {
  name: string
  description?: string
  transport: 'stdio' | 'streamable-http'
  command?: string
  args?: string[]
  env?: Record<string, string>
  cwd?: string
  url?: string
  headers?: Record<string, string>
  /** Read-only source said the server is switched off. */
  enabled?: boolean
}

/** One file's worth of servers. */
export interface ParsedConfig {
  servers: NormalizedServer[]
  warnings: string[]
}

/** Which file format is being read. */
export type ConfigFormat = 'json' | 'jsonc' | 'toml'

const HTTP_TYPES = new Set(['http', 'remote', 'streamable-http', 'streamable_http', 'sse'])
const STDIO_TYPES = new Set(['stdio', 'local', 'command'])

const CONTAINER_KEYS = ['mcpServers', 'servers', 'mcp_servers', 'mcp', 'connectors', 'amp.mcpServers'] as const

/** Warning text for a document that holds no recognizable server container. */
export const MISSING_CONTAINER_WARNING = '没有识别到 mcpServers / servers / mcp / mcp_servers 容器'

/** How strict the caller wants the container check to be. */
export interface ExtractOptions {
  /**
   * Report a document without any server container. Files that exist to hold
   * MCP servers pass `true`; general settings and state files pass `false`,
   * because finding no container in them is normal rather than a problem.
   * @default true
   */
  reportMissingContainer?: boolean
}

/**
 * Parse JSON or JSONC text, tolerating comments and trailing commas.
 * @param text - file contents.
 * @returns the parsed document.
 * @throws when the document cannot be parsed.
 */
export function parseJsonDocument(text: string): unknown {
  const errors: ParseError[] = []
  const value = parseJsonc(text, errors, { allowTrailingComma: true, disallowComments: false })
  if (errors.length === 0) return value
  try {
    // OpenClaw writes JSON5 (unquoted keys, comments). JSONC covers the rest.
    return parseJson5(text)
  } catch (error) {
    const first = errors[0]
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`JSON 解析失败（偏移 ${first?.offset ?? 0}）：${detail}`)
  }
}

/**
 * Parse TOML text.
 * @param text - file contents.
 * @returns the parsed document.
 * @throws when the document cannot be parsed.
 */
export function parseTomlDocument(text: string): unknown {
  try {
    return parseToml(text)
  } catch (error) {
    throw new Error(`TOML 解析失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const output: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') output[key] = entry
    else if (typeof entry === 'number' || typeof entry === 'boolean') output[key] = String(entry)
  }
  return Object.keys(output).length > 0 ? output : undefined
}

/** Result of normalizing one entry. */
type NormalizeOutcome = { server: NormalizedServer } | { warning: string }

/**
 * Normalize one server record.
 * @param name - container key or declared name.
 * @param raw - the record.
 * @returns a normalized server, or a warning.
 */
export function normalizeServer(name: string, raw: unknown): NormalizeOutcome {
  if (!isRecord(raw)) return { warning: `${name}：配置项不是对象，已跳过` }
  const declaredType = typeof raw.type === 'string' ? raw.type.toLowerCase() : ''
  const declaredTransport = typeof raw.transport === 'string' ? raw.transport.toLowerCase() : ''

  let command: string | undefined
  let commandArgs: string[] = []
  const rawCommand = raw.command
  if (typeof rawCommand === 'string' && rawCommand.trim().length > 0) {
    command = rawCommand.trim()
  } else if (Array.isArray(rawCommand)) {
    const parts = rawCommand.filter((part): part is string => typeof part === 'string')
    if (parts.length > 0) {
      command = parts[0]
      commandArgs = parts.slice(1)
    }
  }

  const httpUrl = typeof raw.httpUrl === 'string' && raw.httpUrl.trim().length > 0 ? raw.httpUrl.trim() : undefined
  const url = httpUrl
    ?? (typeof raw.url === 'string' && raw.url.trim().length > 0 ? raw.url.trim() : undefined)
    ?? (typeof raw.serverUrl === 'string' && raw.serverUrl.trim().length > 0 ? raw.serverUrl.trim() : undefined)
    ?? (typeof raw.endpoint === 'string' && raw.endpoint.trim().length > 0 ? raw.endpoint.trim() : undefined)

  const transport: 'stdio' | 'streamable-http' = HTTP_TYPES.has(declaredType) || HTTP_TYPES.has(declaredTransport) || httpUrl !== undefined || (url !== undefined && command === undefined)
    ? 'streamable-http'
    : STDIO_TYPES.has(declaredType)
      ? 'stdio'
      : url !== undefined && command === undefined
        ? 'streamable-http'
        : 'stdio'

  if (transport === 'stdio' && command === undefined) {
    return { warning: `${name}：缺少 command，已跳过` }
  }
  if (transport === 'streamable-http' && url === undefined) {
    return { warning: `${name}：缺少 url，已跳过` }
  }

  const declaredArgs = Array.isArray(raw.args)
    ? raw.args.filter((entry): entry is string => typeof entry === 'string')
    : []
  const args = [...commandArgs, ...declaredArgs]
  const env = stringRecord(raw.env) ?? stringRecord(raw.environment)
  const headers = stringRecord(raw.headers)
  const cwd = typeof raw.cwd === 'string' && raw.cwd.length > 0 ? raw.cwd : undefined
  const description = typeof raw.description === 'string' ? raw.description : undefined
  const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : raw.disabled === true ? false : undefined

  return {
    server: {
      name,
      transport,
      ...(description === undefined ? {} : { description }),
      ...(command === undefined ? {} : { command }),
      ...(args.length === 0 ? {} : { args }),
      ...(env === undefined ? {} : { env }),
      ...(cwd === undefined ? {} : { cwd }),
      ...(url === undefined ? {} : { url }),
      ...(headers === undefined ? {} : { headers }),
      ...(enabled === undefined ? {} : { enabled }),
    },
  }
}

function looksLikeServer(entry: unknown): boolean {
  if (!isRecord(entry)) return false
  return typeof entry.command === 'string'
    || Array.isArray(entry.command)
    || typeof entry.url === 'string'
    || typeof entry.serverUrl === 'string'
    || typeof entry.httpUrl === 'string'
    || typeof entry.endpoint === 'string'
    || typeof entry.type === 'string'
    || typeof entry.transport === 'string'
}

/**
 * Read an `mcp` object. OpenClaw and newer OpenCode nest servers under
 * `mcp.servers`; older OpenCode puts each server directly under `mcp`.
 * Sibling settings such as `timeout` are not servers.
 */
function collectMcpBox(box: unknown, warnings: string[]): NormalizedServer[] {
  if (!isRecord(box)) return collectContainer(box, warnings)
  const servers: NormalizedServer[] = []
  if (isRecord(box.servers) || Array.isArray(box.servers)) servers.push(...collectContainer(box.servers, warnings))
  for (const [name, entry] of Object.entries(box)) {
    if (name === 'servers') continue
    if (!looksLikeServer(entry)) continue
    const outcome = normalizeServer(name, entry)
    if ('server' in outcome) servers.push(outcome.server)
    else warnings.push(outcome.warning)
  }
  return servers
}

function collectContainer(box: unknown, warnings: string[], prefix = ''): NormalizedServer[] {
  const servers: NormalizedServer[] = []
  if (Array.isArray(box)) {
    for (const [index, entry] of box.entries()) {
      if (!isRecord(entry)) {
        warnings.push(`第 ${index + 1} 项不是对象，已跳过`)
        continue
      }
      const name = typeof entry.name === 'string'
        ? entry.name
        : typeof entry.serverName === 'string'
          ? entry.serverName
          : typeof entry.id === 'string'
            ? entry.id
            : undefined
      if (name === undefined) {
        warnings.push(`第 ${index + 1} 项缺少名称，已跳过`)
        continue
      }
      const outcome = normalizeServer(prefix + name, entry)
      if ('server' in outcome) servers.push(outcome.server)
      else warnings.push(outcome.warning)
    }
    return servers
  }
  if (!isRecord(box)) return servers
  for (const [name, entry] of Object.entries(box)) {
    const outcome = normalizeServer(prefix + name, entry)
    if ('server' in outcome) servers.push(outcome.server)
    else warnings.push(outcome.warning)
  }
  return servers
}

/**
 * Extract every server from a parsed document.
 * @param document - parsed JSON/JSONC/TOML value.
 * @param projectCwd - current workspace, used for Claude Code's `projects` map.
 * @param options - whether a missing container deserves a warning.
 * @returns normalized servers plus non-fatal warnings.
 */
export function extractServers(document: unknown, projectCwd?: string, options: ExtractOptions = {}): ParsedConfig {
  const warnings: string[] = []
  if (!isRecord(document)) {
    if (Array.isArray(document)) return { servers: collectContainer(document, warnings), warnings }
    return { servers: [], warnings: ['配置根不是对象或数组'] }
  }

  const servers: NormalizedServer[] = []
  let matched = false
  for (const key of CONTAINER_KEYS) {
    const box = document[key]
    if (box === undefined) continue
    const found = key === 'mcp' ? collectMcpBox(box, warnings) : collectContainer(box, warnings)
    if (found.length > 0 || isRecord(box) || Array.isArray(box)) {
      servers.push(...found)
      matched = true
    }
  }

  if (isRecord(document.projects)) {
    const project = pickProject(document.projects, projectCwd)
    if (project !== undefined) {
      const found = collectContainer(project.mcpServers, warnings)
      servers.push(...found)
      matched = matched || found.length > 0
    }
  }

  if (!matched) {
    const looksLikeServer = typeof document.command === 'string'
      || Array.isArray(document.command)
      || typeof document.url === 'string'
    if (looksLikeServer) {
      const name = typeof document.name === 'string' ? document.name : typeof document.serverName === 'string' ? document.serverName : 'server'
      const outcome = normalizeServer(name, document)
      if ('server' in outcome) servers.push(outcome.server)
      else warnings.push(outcome.warning)
    } else if (options.reportMissingContainer !== false) {
      warnings.push(MISSING_CONTAINER_WARNING)
    }
  }

  const unique: NormalizedServer[] = []
  const seen = new Set<string>()
  for (const server of servers) {
    const key = server.name.trim().toLowerCase()
    if (seen.has(key)) {
      warnings.push(`「${server.name}」在多个容器中重复出现，只保留第一项`)
      continue
    }
    seen.add(key)
    unique.push(server)
  }

  return { servers: unique, warnings }
}

function pickProject(projects: Record<string, unknown>, cwd: string | undefined): Record<string, unknown> | undefined {
  if (cwd === undefined) return undefined
  const keys = Object.keys(projects)
  if (keys.includes(cwd)) return isRecord(projects[cwd]) ? projects[cwd] : undefined
  const prefix = keys
    .filter(key => cwd === key || cwd.startsWith(key.endsWith('/') ? key : `${key}/`))
    .sort((a, b) => b.length - a.length)[0]
  if (prefix === undefined) return undefined
  return isRecord(projects[prefix]) ? projects[prefix] : undefined
}

/**
 * Read one configuration file's text as servers.
 * @param text - file contents.
 * @param format - declared or sniffed format.
 * @param projectCwd - workspace used for Claude Code project selection.
 * @param options - whether a missing container deserves a warning.
 * @returns normalized servers plus warnings.
 */
export function parseConfigText(text: string, format: ConfigFormat, projectCwd?: string, options: ExtractOptions = {}): ParsedConfig {
  if (text.trim().length === 0) return { servers: [], warnings: [] }
  const document = format === 'toml' ? parseTomlDocument(text) : parseJsonDocument(text)
  return extractServers(document, projectCwd, options)
}

/**
 * Sniff a format from a file name and its prefix.
 * @param file - path.
 * @param prefix - first bytes of the file.
 * @returns the format to use.
 */
export function sniffFormat(file: string, prefix: string): ConfigFormat {
  if (file.endsWith('.toml')) return 'toml'
  if (file.endsWith('.jsonc')) return 'jsonc'
  if (file.endsWith('.json')) return 'json'
  const trimmed = prefix.trimStart()
  if (trimmed.startsWith('[')) return 'toml'
  return 'json'
}

/**
 * Whether a pasted document is TOML by its first non-space character.
 * @param text - pasted text.
 * @returns the format.
 */
export function sniffPastedFormat(text: string): ConfigFormat {
  return text.trimStart().startsWith('[') ? 'toml' : 'jsonc'
}
