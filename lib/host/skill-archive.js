/**
 * Uploaded skill archives. A browser only ever hands the Host a byte string, so
 * this module turns zip / tar / tar.gz into a temporary directory the adapter
 * can copy from. Nothing is written outside the caller's temp root: absolute
 * paths, `..` segments, symlinks and decompression bombs are rejected before the
 * first file reaches the filesystem.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Gunzip, unzipSync } from 'fflate';
import { assertInside, MAX_SKILL_FILES, MAX_SKILL_TOTAL_BYTES } from './util.js';
/** Human-readable form of the extracted-size ceiling used in error messages. */
const MAX_SKILL_TOTAL_LABEL = `${Math.round(MAX_SKILL_TOTAL_BYTES / (1024 * 1024))}MB`;
/** One tar header block. */
const TAR_BLOCK = 512;
/** Deepest relative path an archive may carry. */
const MAX_ARCHIVE_DEPTH = 16;
/** Longest normalized relative path an archive may carry. */
const MAX_ARCHIVE_PATH = 1024;
/** UTF-8 decoder reused by tar headers and pax records. */
const decoder = new TextDecoder();
/**
 * Unpack one uploaded skill archive into `destination`.
 * @param options - archive bytes, original name and a temporary destination.
 * @returns the directory to hand to `installDirectory`.
 * @throws with a Chinese diagnostic when the archive is malformed or unsafe.
 */
export async function extractSkillArchive(options) {
    const format = detectArchiveFormat(options.data, options.fileName);
    const entries = format === 'zip'
        ? readZip(options.data)
        : readTar(format === 'tar.gz' ? gunzipLimited(options.data) : options.data);
    const root = skillRoot(entries);
    const payloadRoot = join(options.destination, 'payload');
    await mkdir(payloadRoot, { recursive: true });
    for (const entry of entries) {
        const target = assertInside(payloadRoot, join(payloadRoot, ...entry.path.split('/')));
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, entry.bytes, { mode: entry.mode });
    }
    const directory = root.length === 0
        ? payloadRoot
        : join(payloadRoot, ...root.split('/'));
    return { directory, files: entries.length };
}
/** Detect the container from magic bytes, falling back to the file extension. */
function detectArchiveFormat(data, fileName) {
    if (data.length >= 2 && data[0] === 0x50 && data[1] === 0x4b)
        return 'zip';
    if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b)
        return 'tar.gz';
    if (data.length >= TAR_BLOCK && readRawString(data, 257, 262) === 'ustar')
        return 'tar';
    const lower = fileName.trim().toLowerCase();
    if (lower.endsWith('.zip'))
        return 'zip';
    if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz'))
        return 'tar.gz';
    if (lower.endsWith('.tar'))
        return 'tar';
    throw new Error('无法识别的压缩包格式，支持 zip、tar.gz、tgz 与 tar');
}
/** Inflate a gzip stream without letting it exceed the skill size budget. */
function gunzipLimited(data) {
    const chunks = [];
    let total = 0;
    const stream = new Gunzip((chunk) => {
        total += chunk.byteLength;
        if (total > MAX_SKILL_TOTAL_BYTES)
            throw new Error(`压缩包解压后超过 ${MAX_SKILL_TOTAL_LABEL} 限制`);
        chunks.push(chunk);
    });
    stream.push(data, true);
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        output.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return output;
}
/** Extract zip entries, filtering directories, junk and unsafe sizes. */
function readZip(data) {
    let files = 0;
    let total = 0;
    const modes = new Map();
    const extracted = unzipSync(data, {
        filter: (file) => {
            if (zipIsDirectory(file))
                return false;
            const path = normalizeArchivePath(file.name);
            if (path === undefined || isIgnored(path))
                return false;
            if (zipIsSymlink(file))
                throw new Error(`压缩包包含符号链接：${path}`);
            files += 1;
            total += file.originalSize;
            if (files > MAX_SKILL_FILES)
                throw new Error(`压缩包文件数超过 ${MAX_SKILL_FILES}`);
            if (total > MAX_SKILL_TOTAL_BYTES)
                throw new Error(`压缩包解压后超过 ${MAX_SKILL_TOTAL_LABEL} 限制`);
            modes.set(file.name, zipFileMode(file));
            return true;
        },
    });
    const entries = [];
    for (const [name, bytes] of Object.entries(extracted)) {
        const path = normalizeArchivePath(name);
        if (path === undefined || isIgnored(path))
            continue;
        entries.push({ path, bytes, mode: modes.get(name) ?? 0o644 });
    }
    return uniqueEntries(entries);
}
/** Preserve the executable bit while always allowing the owner to rewrite. */
function zipFileMode(file) {
    const mode = (file.attrs >>> 16) & 0o777;
    return mode === 0 ? 0o644 : mode | 0o600;
}
/** Whether a zip entry is a directory. */
function zipIsDirectory(file) {
    if (file.name.endsWith('/'))
        return true;
    return ((file.attrs >>> 16) & 0o170000) === 0o040000;
}
/** Whether a zip entry carries a Unix symlink mode. */
function zipIsSymlink(file) {
    return ((file.attrs >>> 16) & 0o170000) === 0o120000;
}
/** Extract regular tar entries; pax and GNU long names are folded in. */
function readTar(data) {
    const entries = [];
    let offset = 0;
    let longName;
    let paxPath;
    let files = 0;
    let total = 0;
    let zeroBlocks = 0;
    while (offset + TAR_BLOCK <= data.length) {
        const header = data.subarray(offset, offset + TAR_BLOCK);
        if (isZeroBlock(header)) {
            zeroBlocks += 1;
            offset += TAR_BLOCK;
            if (zeroBlocks >= 2)
                break;
            continue;
        }
        zeroBlocks = 0;
        const type = String.fromCharCode(header[156] ?? 0);
        const size = readTarNumber(header, 124, 136);
        const payloadStart = offset + TAR_BLOCK;
        const payloadEnd = payloadStart + size;
        if (!Number.isFinite(size) || size < 0)
            throw new Error('tar 头损坏');
        if (payloadEnd > data.length)
            throw new Error('压缩包已截断');
        const payload = data.subarray(payloadStart, payloadEnd);
        const next = payloadEnd + tarPadding(size);
        if (type === 'x' || type === 'g') {
            const pax = parsePax(payload);
            if (type === 'x' && pax.path !== undefined)
                paxPath = pax.path;
            offset = next;
            continue;
        }
        if (type === 'L') {
            longName = decoder.decode(payload);
            offset = next;
            continue;
        }
        if (type === 'K') {
            offset = next;
            continue;
        }
        const rawName = longName ?? paxPath ?? tarEntryName(header);
        longName = undefined;
        paxPath = undefined;
        const path = normalizeArchivePath(rawName);
        if (type === '1' || type === '2') {
            throw new Error(`压缩包包含链接：${path ?? rawName}`);
        }
        if (type === '5') {
            offset = next;
            continue;
        }
        if (type === '0' || type === '\u0000' || type === '7') {
            if (path === undefined || isIgnored(path)) {
                offset = next;
                continue;
            }
            if (size > MAX_SKILL_TOTAL_BYTES)
                throw new Error(`压缩包解压后超过 ${MAX_SKILL_TOTAL_LABEL} 限制`);
            files += 1;
            total += size;
            if (files > MAX_SKILL_FILES)
                throw new Error(`压缩包文件数超过 ${MAX_SKILL_FILES}`);
            if (total > MAX_SKILL_TOTAL_BYTES)
                throw new Error(`压缩包解压后超过 ${MAX_SKILL_TOTAL_LABEL} 限制`);
            const mode = readTarNumber(header, 100, 108) & 0o777;
            entries.push({ path, bytes: payload, mode: mode === 0 ? 0o644 : mode | 0o600 });
        }
        offset = next;
    }
    return uniqueEntries(entries);
}
/** Read the name field plus the ustar prefix field. */
function tarEntryName(header) {
    const name = readTarString(header, 0, 100);
    const prefix = readTarString(header, 345, 500);
    return prefix.length === 0 ? name : `${prefix}/${name}`;
}
/** Padding that follows one tar payload. */
function tarPadding(size) {
    return (TAR_BLOCK - (size % TAR_BLOCK)) % TAR_BLOCK;
}
/** Whether a whole block is zero-filled (end-of-archive marker). */
function isZeroBlock(block) {
    for (const byte of block)
        if (byte !== 0)
            return false;
    return true;
}
/** Read a NUL-terminated tar header string. */
function readTarString(header, start, end) {
    let stop = start;
    while (stop < end && header[stop] !== 0)
        stop += 1;
    return decoder.decode(header.subarray(start, stop)).replace(/\s+$/u, '');
}
/** Read a bare byte-range as ASCII, without trimming. */
function readRawString(header, start, end) {
    return decoder.decode(header.subarray(start, end));
}
/** Parse an octal or base-256 tar number. */
function readTarNumber(header, start, end) {
    const first = header[start] ?? 0;
    if ((first & 0x80) !== 0) {
        let value = first & 0x7f;
        for (let index = start + 1; index < end; index += 1) {
            value = value * 256 + (header[index] ?? 0);
        }
        return value;
    }
    const text = readTarString(header, start, end).trim();
    if (text.length === 0)
        return 0;
    if (!/^[0-7]+$/u.test(text))
        throw new Error('tar 头中的数字非法');
    return Number.parseInt(text, 8);
}
/** Read the `path` record from a pax extended header. */
function parsePax(payload) {
    const text = decoder.decode(payload);
    const result = {};
    let offset = 0;
    while (offset < text.length) {
        const space = text.indexOf(' ', offset);
        if (space < 0)
            break;
        const length = Number.parseInt(text.slice(offset, space), 10);
        if (!Number.isInteger(length) || length <= 0)
            break;
        const record = text.slice(space + 1, offset + length - 1);
        const equals = record.indexOf('=');
        if (equals > 0 && record.slice(0, equals) === 'path')
            result.path = record.slice(equals + 1);
        offset += length;
    }
    return result;
}
/**
 * Normalize one archive path and refuse anything that could escape the temp
 * root. Absolute paths and `..` segments throw; empty and `.` segments drop.
 */
function normalizeArchivePath(raw) {
    const cleaned = raw.replaceAll('\\', '/');
    if (cleaned.includes('\u0000'))
        throw new Error('压缩包包含非法路径');
    if (cleaned.startsWith('/') || /^[A-Za-z]:/u.test(cleaned)) {
        throw new Error(`压缩包包含绝对路径：${cleaned}`);
    }
    const segments = [];
    for (const segment of cleaned.split('/')) {
        if (segment === '' || segment === '.')
            continue;
        if (segment === '..')
            throw new Error(`压缩包包含路径穿越：${cleaned}`);
        segments.push(segment);
    }
    if (segments.length === 0)
        return undefined;
    if (segments.length > MAX_ARCHIVE_DEPTH)
        throw new Error('压缩包目录层级过深');
    const path = segments.join('/');
    if (path.length > MAX_ARCHIVE_PATH)
        throw new Error('压缩包路径过长');
    return path;
}
/** Package-manager and Finder noise that should not become skill assets. */
function isIgnored(path) {
    const segments = path.split('/');
    if (segments[0] === '__MACOSX')
        return true;
    if (segments.some(segment => segment === '.git' || segment === 'node_modules'))
        return true;
    const name = segments[segments.length - 1] ?? '';
    return name === '.DS_Store' || name === 'Thumbs.db' || name.startsWith('._');
}
/** Reject duplicate normalized paths so no entry silently overwrites another. */
function uniqueEntries(entries) {
    const seen = new Set();
    for (const entry of entries) {
        if (seen.has(entry.path))
            throw new Error(`压缩包包含重复路径：${entry.path}`);
        seen.add(entry.path);
    }
    return entries;
}
/** Locate the single `SKILL.md` and return its directory. */
function skillRoot(entries) {
    const documents = entries.filter(entry => entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md'));
    if (documents.length === 0) {
        const listed = entries.slice(0, 5).map(entry => entry.path).join('、');
        const more = entries.length > 5 ? ` 等 ${entries.length} 个文件` : '';
        throw new Error(entries.length === 0
            ? '压缩包中未找到 SKILL.md（压缩包是空的）'
            : `压缩包中未找到 SKILL.md（只包含 ${listed}${more}），它不是 Skill 包`);
    }
    // Prefer the shallowest document so a root SKILL.md wins over example
    // sub-skills; two documents at the same depth are an ambiguous bundle.
    let best = documents[0];
    let bestDepth = best.path.split('/').length;
    let ties = 1;
    for (const document of documents.slice(1)) {
        const depth = document.path.split('/').length;
        if (depth < bestDepth) {
            best = document;
            bestDepth = depth;
            ties = 1;
        }
        else if (depth === bestDepth) {
            ties += 1;
        }
    }
    if (ties > 1) {
        throw new Error(`压缩包包含多个同层级的 SKILL.md（${ties} 个），请一次只打包一个 Skill`);
    }
    const path = best.path;
    if (path === 'SKILL.md')
        return '';
    return path.slice(0, path.length - '/SKILL.md'.length);
}
//# sourceMappingURL=skill-archive.js.map