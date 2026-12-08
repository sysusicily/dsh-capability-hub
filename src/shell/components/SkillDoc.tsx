/**
 * Readable view of a SKILL.md. Frontmatter becomes a short summary; the body
 * is rendered as text. The raw file stays one toggle away.
 */
import { useState, type ReactNode } from 'react'
import { Icon } from '../icons.js'

/** One frontmatter field, already flattened to a single line by the Host. */
interface FrontmatterEntry {
  key: string
  value: string
}

const FIELD_LABEL: Record<string, string> = {
  license: '许可证',
  compatibility: '兼容性',
  metadata: '元数据',
  'allowed-tools': '允许的工具',
}

const HIDDEN_FIELDS = new Set(['name', 'description', 'disable-model-invocation', 'user-invocable'])

/** Split a `---` header from the markdown body. A missing header leaves the whole text as body. */
export function splitSkillMarkdown(markdown: string): { entries: FrontmatterEntry[]; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)
  if (match === null) return { entries: [], body: markdown.trim() }
  const entries: FrontmatterEntry[] = []
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const row = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (row === null || row[1] === undefined) continue
    entries.push({ key: row[1], value: (row[2] ?? '').trim() })
  }
  return { entries, body: markdown.slice(match[0].length).trim() }
}

/** Drop one layer of matching quotes. Values the Host already flattened stay as written. */
function plain(value: string): string {
  const trimmed = value.trim()
  const quoted = (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  return quoted && trimmed.length >= 2 ? trimmed.slice(1, -1) : trimmed
}

function isBlockStart(line: string): boolean {
  return /^(#{1,3})\s+/.test(line)
    || line.startsWith('```')
    || /^[-*]\s+/.test(line)
    || /^\d+\.\s+/.test(line)
    || /^>\s?/.test(line)
    || /^---\s*$/.test(line)
}

/** Inline code, bold, and http(s) links. Everything else stays text, never HTML. */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g
  const nodes: ReactNode[] = []
  let last = 0
  let index = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0
    if (start > last) nodes.push(text.slice(last, start))
    const id = `${keyPrefix}-${index}`
    if (match[1] !== undefined) nodes.push(<code key={id}>{match[1]}</code>)
    else if (match[2] !== undefined) nodes.push(<strong key={id}>{match[2]}</strong>)
    else {
      nodes.push(
        <a key={id} href={match[4]} target="_blank" rel="noreferrer">{match[3]}</a>,
      )
    }
    last = start + match[0].length
    index += 1
  }
  if (last < text.length) nodes.push(text.slice(last))
  if (nodes.length === 0) nodes.push(text)
  return nodes
}

/** A small, safe subset of markdown: headings, lists, quotes, fences, paragraphs. */
function renderMarkdown(body: string): ReactNode[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0
  let serial = 0
  const nextKey = (): string => `b${serial++}`

  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (line.trim().length === 0) {
      index += 1
      continue
    }
    if (line.startsWith('```')) {
      const code: string[] = []
      index += 1
      while (index < lines.length && !(lines[index] ?? '').startsWith('```')) {
        code.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push(
        <pre key={nextKey()} className="ch-skill-code"><code>{code.join('\n')}</code></pre>,
      )
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading !== null) {
      const level = heading[1]?.length ?? 1
      const id = nextKey()
      blocks.push(
        <h3 key={id} className={`ch-skill-h ch-skill-h${level}`}>
          {renderInline(heading[2] ?? '', id)}
        </h3>,
      )
      index += 1
      continue
    }
    if (/^---\s*$/.test(line)) {
      blocks.push(<hr key={nextKey()} className="ch-skill-hr" />)
      index += 1
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^[-*]\s+/.test(lines[index] ?? '')) {
        items.push((lines[index] ?? '').replace(/^[-*]\s+/, ''))
        index += 1
      }
      const id = nextKey()
      blocks.push(
        <ul key={id}>
          {items.map((item, itemIndex) => (
            <li key={`${id}-${itemIndex}`}>{renderInline(item, `${id}-${itemIndex}`)}</li>
          ))}
        </ul>,
      )
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\d+\.\s+/.test(lines[index] ?? '')) {
        items.push((lines[index] ?? '').replace(/^\d+\.\s+/, ''))
        index += 1
      }
      const id = nextKey()
      blocks.push(
        <ol key={id}>
          {items.map((item, itemIndex) => (
            <li key={`${id}-${itemIndex}`}>{renderInline(item, `${id}-${itemIndex}`)}</li>
          ))}
        </ol>,
      )
      continue
    }
    if (/^>\s?/.test(line)) {
      const parts: string[] = []
      while (index < lines.length && /^>\s?/.test(lines[index] ?? '')) {
        parts.push((lines[index] ?? '').replace(/^>\s?/, ''))
        index += 1
      }
      const id = nextKey()
      blocks.push(
        <blockquote key={id} className="ch-skill-quote">{renderInline(parts.join(' '), id)}</blockquote>,
      )
      continue
    }
    const paragraph: string[] = []
    while (index < lines.length && (lines[index] ?? '').trim().length > 0 && !isBlockStart(lines[index] ?? '')) {
      paragraph.push((lines[index] ?? '').trim())
      index += 1
    }
    const id = nextKey()
    blocks.push(<p key={id}>{renderInline(paragraph.join(' '), id)}</p>)
  }
  return blocks
}

/** File location: the name stays visible, the directory truncates. */
export function PathLine({ path, onCopy }: { path: string; onCopy: () => void }): ReactNode {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const dir = slash >= 0 ? path.slice(0, slash) : ''
  const base = slash >= 0 ? path.slice(slash + 1) : path
  return (
    <div className="ch-path">
      <Icon name="folder" />
      <div className="ch-path-text" title={path}>
        <b>{base.length > 0 ? base : path}</b>
        {dir.length > 0 ? <span>{dir}</span> : null}
      </div>
      <button type="button" className="ch-mini" aria-label="复制路径" title="复制路径" onClick={onCopy}>
        <Icon name="copy" />
      </button>
    </div>
  )
}

function FlagPills({ entries }: { entries: FrontmatterEntry[] }): ReactNode {
  const disable = entries.find(entry => entry.key === 'disable-model-invocation')
  const user = entries.find(entry => entry.key === 'user-invocable')
  if (disable === undefined && user === undefined) return null
  const modelOff = disable !== undefined && plain(disable.value) === 'true'
  const userOff = user !== undefined && plain(user.value) === 'false'
  return (
    <div className="ch-pillrow" aria-label="文件里的调用设置">
      {disable !== undefined ? (
        <span className={modelOff ? 'ch-badge ch-warn' : 'ch-badge ch-ok'}>
          {modelOff ? '模型不可调用' : '模型可调用'}
        </span>
      ) : null}
      {user !== undefined ? (
        <span className={userOff ? 'ch-badge' : 'ch-badge ch-info'}>
          {userOff ? '用户不可调用' : '用户可调用'}
        </span>
      ) : null}
    </div>
  )
}

/** The definition tab: read the skill as prose, or switch to the original file. */
export function SkillDoc({ markdown, path, truncated, onCopy }: {
  markdown: string
  path?: string
  truncated: boolean
  onCopy: (text: string) => void
}): ReactNode {
  const [mode, setMode] = useState<'read' | 'source'>('read')
  const { entries, body } = splitSkillMarkdown(markdown)
  const description = entries.find(entry => entry.key === 'description')
  const fields = entries.filter(entry => !HIDDEN_FIELDS.has(entry.key))
  const lead = description === undefined ? undefined : plain(description.value)
  const hasLead = lead !== undefined && lead.length > 0
  const hasFlags = entries.some(entry => entry.key === 'disable-model-invocation' || entry.key === 'user-invocable')
  const hasBody = body.length > 0
  const preface = hasLead || hasFlags || fields.length > 0

  return (
    <div className="ch-def">
      <div className="ch-docbar">
        <div className="ch-seg" role="group" aria-label="定义视图">
          <button type="button" aria-pressed={mode === 'read'} className={mode === 'read' ? 'active' : ''} onClick={() => setMode('read')}>
            阅读
          </button>
          <button type="button" aria-pressed={mode === 'source'} className={mode === 'source' ? 'active' : ''} onClick={() => setMode('source')}>
            原文
          </button>
        </div>
        <button type="button" className="ch-btn ch-sm" onClick={() => onCopy(markdown)}>
          <Icon name="copy" />
          复制
        </button>
      </div>
      {mode === 'source' ? (
        <pre className="ch-skill-src">{markdown}</pre>
      ) : (
        <div className="ch-read">
          {hasLead ? <p className="ch-skill-lead">{lead}</p> : null}
          <FlagPills entries={entries} />
          {fields.length > 0 ? (
            <div className="ch-fm">
              {fields.map(entry => (
                <div key={entry.key} className="ch-fm-row">
                  <span>{FIELD_LABEL[entry.key] ?? entry.key}</span>
                  <b>{plain(entry.value)}</b>
                </div>
              ))}
            </div>
          ) : null}
          {hasBody ? <div className={preface ? 'ch-skill-doc ch-split' : 'ch-skill-doc'}>{renderMarkdown(body)}</div> : null}
          {!preface && !hasBody ? <p className="ch-skill-lead">这份定义是空的。</p> : null}
        </div>
      )}
      {path !== undefined ? <PathLine path={path} onCopy={() => onCopy(path)} /> : null}
      {truncated ? <p className="ch-trunc">文件比较长，这里只显示前面一部分。</p> : null}
    </div>
  )
}
