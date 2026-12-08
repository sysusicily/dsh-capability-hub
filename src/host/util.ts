/**
 * Host-side filesystem helpers: bounded reads, atomic writes, path containment
 * and a serial queue. Every mutating operation in this plugin goes through the
 * same queue so two clicks cannot interleave a manifest and a directory move.
 */
import { constants } from 'node:fs'
import { access, mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'

/** Largest external configuration file the scanner reads. */
export const MAX_CONFIG_BYTES = 2 * 1024 * 1024

/** Largest `SKILL.md` body the page loads for the definition drawer. */
export const MAX_SKILL_BYTES = 256 * 1024

/** Body bytes returned by `getSkillContent`. */
export const SKILL_CONTENT_LIMIT = 8 * 1024

/** Largest single skill directory this plugin copies. */
export const MAX_SKILL_TOTAL_BYTES = 50 * 1024 * 1024

/** Largest file count in one skill directory. */
export const MAX_SKILL_FILES = 500

/**
 * Resolve a path that must stay under a root.
 * @param root - allowed root.
 * @param target - path to check.
 * @returns the resolved path.
 * @throws when the path escapes the root.
 */
export function assertInside(root: string, target: string): string {
  const resolvedRoot = resolve(root)
  const resolved = resolve(target)
  if (resolved === resolvedRoot) return resolved
  if (!resolved.startsWith(resolvedRoot + sep)) {
    throw new Error(`path escapes ${resolvedRoot}`)
  }
  return resolved
}

/**
 * Resolve a real path and confirm it stays under a root.
 * @param root - allowed root.
 * @param target - path to check.
 * @returns the real path.
 * @throws when the path is missing or escapes the root.
 */
export async function assertRealInside(root: string, target: string): Promise<string> {
  const real = await realpath(target)
  return assertInside(root, real)
}

/**
 * Read a file, refusing anything above a size bound.
 * @param file - path to read.
 * @param limit - maximum bytes.
 * @returns the UTF-8 text.
 * @throws when the file is larger than the limit.
 */
export async function readFileLimited(file: string, limit: number): Promise<string> {
  const info = await stat(file)
  if (info.size > limit) throw new Error(`${file} is larger than ${limit} bytes`)
  return readFile(file, 'utf8')
}

/**
 * Read a file only when it exists; returns undefined for ENOENT and for oversize files.
 * @param file - path to read.
 * @param limit - maximum bytes.
 * @returns the text, or undefined.
 */
export async function readFileIfPresent(file: string, limit: number): Promise<string | undefined> {
  try {
    return await readFileLimited(file, limit)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined
    throw error
  }
}

/**
 * Write a file through a temporary sibling and an atomic rename.
 * @param file - destination.
 * @param data - text payload.
 */
export async function writeFileAtomic(file: string, data: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`
  try {
    await writeFile(temporary, data, { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

/**
 * Whether a path exists.
 * @param file - candidate.
 * @returns true when accessible.
 */
export async function exists(file: string): Promise<boolean> {
  try {
    await access(file, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/**
 * List one directory, returning an empty list when it does not exist.
 * @param directory - path to list.
 * @returns entries with their types.
 */
export async function listDirectory(directory: string): Promise<Array<{ name: string; directory: boolean }>> {
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    return entries.map(entry => ({ name: entry.name, directory: entry.isDirectory() }))
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return []
    throw error
  }
}

/**
 * Expand a leading `~` against the user's home.
 * @param value - path that may start with `~`.
 * @param home - home directory.
 * @returns an absolute path.
 */
export function expandHome(value: string, home: string): string {
  if (value === '~') return home
  if (value.startsWith('~/')) return join(home, value.slice(2))
  return isAbsolute(value) ? value : resolve(value)
}

/** Serial executor for filesystem mutations. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve()

  /**
   * Run one task after every previously queued task settled.
   * @param task - work to run.
   * @returns the task's result.
   */
  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.then(task, task)
    this.tail = next.then(() => undefined, () => undefined)
    return next
  }
}

/**
 * Read a file's modification time.
 * @param file - candidate.
 * @returns milliseconds, or undefined when absent.
 */
export async function mtimeOf(file: string): Promise<number | undefined> {
  try {
    return (await stat(file)).mtimeMs
  } catch {
    return undefined
  }
}

/**
 * Open a file and read its first bytes, used to sniff a format without loading it whole.
 * @param file - candidate.
 * @param bytes - prefix size.
 * @returns the prefix text.
 */
export async function readPrefix(file: string, bytes = 256): Promise<string> {
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(bytes)
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}
