/**
 * Validators for every value that arrives from the Remote boundary. The Typert
 * types are compile-time only; these functions are the runtime guard the Host
 * applies before touching configuration or the filesystem.
 */
import type { AgentId, McpDraftInput, SkillInstallInput } from './types.js'
import { isSkillName } from './keys.js'

/** Failure of one boundary validation. */
export class InputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InputError'
  }
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new InputError(`${what} must be an object`)
  }
  return value as Record<string, unknown>
}

/**
 * Read a required string.
 * @param value - candidate.
 * @param what - field name for the error.
 * @param max - maximum accepted length.
 * @returns the string.
 */
export function readString(value: unknown, what: string, max = 4096): string {
  if (typeof value !== 'string') throw new InputError(`${what} must be a string`)
  if (value.length > max) throw new InputError(`${what} is too long`)
  return value
}

/**
 * Read an optional string.
 * @param value - candidate.
 * @param what - field name.
 * @param max - maximum accepted length.
 * @returns the string, or undefined.
 */
export function readOptionalString(value: unknown, what: string, max = 4096): string | undefined {
  if (value === undefined || value === null) return undefined
  return readString(value, what, max)
}

/**
 * Read a string array; every entry must be a string.
 * @param value - candidate.
 * @param what - field name.
 * @param max - maximum entries.
 * @returns the array, or undefined.
 */
export function readStringArray(value: unknown, what: string, max = 256): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) throw new InputError(`${what} must be an array`)
  if (value.length > max) throw new InputError(`${what} has too many entries`)
  return value.map((entry, index) => readString(entry, `${what}[${index}]`, 8192))
}

/**
 * Read a string dictionary.
 * @param value - candidate.
 * @param what - field name.
 * @returns the dictionary, or undefined.
 */
export function readStringRecord(value: unknown, what: string): Record<string, string> | undefined {
  if (value === undefined || value === null) return undefined
  const record = asRecord(value, what)
  const entries = Object.entries(record)
  if (entries.length > 128) throw new InputError(`${what} has too many entries`)
  const output: Record<string, string> = {}
  for (const [key, entry] of entries) {
    if (typeof entry !== 'string') throw new InputError(`${what}.${key} must be a string`)
    output[key] = entry
  }
  return output
}

/**
 * Read a non-negative number.
 * @param value - candidate.
 * @param what - field name.
 * @returns the number, or undefined.
 */
export function readNumber(value: unknown, what: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new InputError(`${what} must be a positive number`)
  }
  return value
}

/**
 * Validate one MCP draft.
 * @param value - candidate from the Client.
 * @returns a normalized draft.
 */
export function parseMcpDraftInput(value: unknown): McpDraftInput {
  const raw = asRecord(value, 'mcp draft')
  const name = readString(raw.name, 'name', 64).trim()
  if (name.length === 0) throw new InputError('name is required')
  const transport = raw.transport
  if (transport !== 'stdio' && transport !== 'streamable-http') {
    throw new InputError('transport must be stdio or streamable-http')
  }
  const command = readOptionalString(raw.command, 'command', 512)
  const url = readOptionalString(raw.url, 'url', 4096)
  if (transport === 'stdio' && (command ?? '').trim().length === 0) {
    throw new InputError('stdio servers need a command')
  }
  if (transport === 'streamable-http' && (url ?? '').trim().length === 0) {
    throw new InputError('HTTP servers need a url')
  }
  if (url !== undefined && !/^https?:\/\//i.test(url.trim())) {
    throw new InputError('url must start with http:// or https://')
  }
  const args = readStringArray(raw.args, 'args')
  const env = readStringRecord(raw.env, 'env')
  const headers = readStringRecord(raw.headers, 'headers')
  const cwd = readOptionalString(raw.cwd, 'cwd', 4096)
  const description = readOptionalString(raw.description, 'description', 512)
  return {
    name,
    transport,
    ...(description === undefined ? {} : { description }),
    ...(command === undefined ? {} : { command }),
    ...(args === undefined ? {} : { args }),
    ...(env === undefined ? {} : { env }),
    ...(cwd === undefined ? {} : { cwd }),
    ...(url === undefined ? {} : { url }),
    ...(headers === undefined ? {} : { headers }),
    ...(readNumber(raw.toolCallTimeoutMs, 'toolCallTimeoutMs') === undefined
      ? {}
      : { toolCallTimeoutMs: readNumber(raw.toolCallTimeoutMs, 'toolCallTimeoutMs') }),
    ...(readNumber(raw.startupTimeoutMs, 'startupTimeoutMs') === undefined
      ? {}
      : { startupTimeoutMs: readNumber(raw.startupTimeoutMs, 'startupTimeoutMs') }),
  }
}

/**
 * Validate a skill install request.
 * @param value - candidate from the Client.
 * @returns a normalized request.
 */
export function parseSkillInstallInput(value: unknown): SkillInstallInput {
  const raw = asRecord(value, 'skill install')
  const name = readString(raw.name, 'name', 64).trim()
  if (!isSkillName(name)) throw new InputError('skill name must be kebab-case')
  const source = asRecord(raw.source, 'source')
  const kind = source.kind
  if (kind !== 'directory' && kind !== 'file' && kind !== 'git') {
    throw new InputError('source.kind must be directory, file or git')
  }
  const path = readString(source.value, 'source.value', 4096).trim()
  if (path.length === 0) throw new InputError('source.value is required')
  const description = readOptionalString(raw.description, 'description', 512)
  return { name, source: { kind, value: path }, ...(description === undefined ? {} : { description }) }
}

/**
 * Validate an array of install indices.
 * @param value - candidate.
 * @returns non-negative integers, de-duplicated and sorted.
 */
export function parseIndices(value: unknown): number[] {
  if (!Array.isArray(value)) throw new InputError('indices must be an array')
  const seen = new Set<number>()
  for (const entry of value) {
    if (typeof entry !== 'number' || !Number.isInteger(entry) || entry < 0 || entry > 1024) {
      throw new InputError('indices must be small non-negative integers')
    }
    seen.add(entry)
  }
  return [...seen].sort((a, b) => a - b)
}

/**
 * Validate the only accepted import target.
 * @param value - candidate.
 * @returns `dsh`.
 */
export function parseTarget(value: unknown): 'dsh' {
  if (value !== 'dsh') throw new InputError('only the dsh target is writable')
  return 'dsh'
}

/**
 * Validate a capability key list.
 * @param value - candidate.
 * @returns the keys, without duplicates.
 */
export function parseKeys(value: unknown): string[] {
  const keys = readStringArray(value, 'keys', 512)
  if (keys === undefined) throw new InputError('keys are required')
  return [...new Set(keys.map(key => key.trim()).filter(key => key.length > 0))]
}

/** The agent ids accepted on the wire. */
const AGENT_IDS: readonly AgentId[] = [
  'dsh', 'claude', 'cursor', 'codebuddy', 'workbuddy', 'codex', 'opencode', 'vscode', 'windsurf',
]

/**
 * Whether a value is a known agent id.
 * @param value - candidate.
 * @returns true for a known id.
 */
export function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && (AGENT_IDS as readonly string[]).includes(value)
}
