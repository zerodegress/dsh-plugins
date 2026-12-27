import type { ReactNode } from 'react'

export type MarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'break' }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'del'; children: MarkdownInline[] }
  | { type: 'link'; href: string; children: MarkdownInline[] }

export type MarkdownAlign = 'left' | 'center' | 'right' | undefined

export interface MarkdownListItem {
  readonly blocks: MarkdownBlock[]
}

export type MarkdownBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; lang: string; text: string }
  | { type: 'blockquote'; blocks: MarkdownBlock[] }
  | { type: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { type: 'table'; align: MarkdownAlign[]; header: string[]; rows: string[][] }
  | { type: 'hr' }

interface DelimiterToken {
  type: 'delim'
  ch: '*' | '_' | '~'
  count: number
  canOpen: boolean
  canClose: boolean
}

type InlineToken = MarkdownInline | DelimiterToken

function countRun(text: string, index: number, char: string): number {
  let length = 0
  while (text[index + length] === char) length += 1
  return length
}

function isSpace(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || char === '\n'
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char)
}

function isEscapable(char: string | undefined): boolean {
  return char !== undefined && /["#$%&'()*+,./:;<=>?@[\\\]^_`{|}~!\-]/u.test(char)
}

function findCodeClose(text: string, from: number, run: number): number {
  let index = from
  while (index < text.length) {
    if (text[index] === '`') {
      const length = countRun(text, index, '`')
      if (length === run) return index
      index += length
      continue
    }
    index += 1
  }
  return -1
}

export function safeHref(dest: string): string | undefined {
  const value = dest.trim()
  if (value === '' || /[\u0000-\u0020\u007f\s]/u.test(value)) return undefined
  if (!/^(?:https?:\/\/|mailto:)/iu.test(value)) return undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.hostname === '' ? undefined : value
    if (url.protocol === 'mailto:') return value.length > 7 ? value : undefined
  } catch {
    return undefined
  }
  return undefined
}

interface LinkMatch {
  rawLabel: string
  dest: string
  end: number
}

function parseLinkAt(text: string, open: number): LinkMatch | null {
  if (text[open] !== '[') return null
  let depth = 1
  let index = open + 1
  while (index < text.length) {
    const char = text[index]
    if (char === '\\') {
      index += 2
      continue
    }
    if (char === '`') {
      const run = countRun(text, index, '`')
      const close = findCodeClose(text, index + run, run)
      index = close < 0 ? index + run : close + run
      continue
    }
    if (char === '[') {
      depth += 1
      index += 1
      continue
    }
    if (char === ']') {
      depth -= 1
      if (depth === 0) break
      index += 1
      continue
    }
    index += 1
  }
  if (index >= text.length || text[index] !== ']') return null
  const labelEnd = index
  let cursor = labelEnd + 1
  if (text[cursor] !== '(') return null
  cursor += 1
  while (cursor < text.length && isSpace(text[cursor])) cursor += 1
  let dest = ''
  if (text[cursor] === '<') {
    cursor += 1
    while (cursor < text.length && text[cursor] !== '>' && text[cursor] !== '\n') {
      if (text[cursor] === '\\' && cursor + 1 < text.length) {
        cursor += 1
        dest += text[cursor] ?? ''
        cursor += 1
        continue
      }
      dest += text[cursor] ?? ''
      cursor += 1
    }
    if (text[cursor] !== '>') return null
    cursor += 1
  } else {
    let parens = 0
    while (cursor < text.length) {
      const char = text[cursor]
      if (char === '\\' && cursor + 1 < text.length && isEscapable(text[cursor + 1])) {
        dest += text[cursor + 1] ?? ''
        cursor += 2
        continue
      }
      if (char === '(') {
        parens += 1
        dest += char
        cursor += 1
        continue
      }
      if (char === ')') {
        if (parens === 0) break
        parens -= 1
        dest += char
        cursor += 1
        continue
      }
      if (char === undefined || isSpace(char)) break
      dest += char
      cursor += 1
    }
    if (parens !== 0) return null
  }
  while (cursor < text.length && isSpace(text[cursor])) cursor += 1
  if (text[cursor] === '"' || text[cursor] === "'" || text[cursor] === '(') {
    const opener = text[cursor]
    const closer = opener === '(' ? ')' : opener
    cursor += 1
    let closed = false
    while (cursor < text.length) {
      if (text[cursor] === '\\') {
        cursor += 2
        continue
      }
      if (text[cursor] === closer) {
        cursor += 1
        closed = true
        break
      }
      cursor += 1
    }
    if (!closed) return null
    while (cursor < text.length && isSpace(text[cursor])) cursor += 1
  }
  if (text[cursor] !== ')') return null
  return { rawLabel: text.slice(open + 1, labelEnd), dest, end: cursor + 1 }
}

function wrapInline(ch: '*' | '_' | '~', count: number, children: MarkdownInline[]): MarkdownInline {
  if (ch === '~') return { type: 'del', children }
  if (count >= 3) return { type: 'strong', children: [{ type: 'em', children }] }
  if (count === 2) return { type: 'strong', children }
  return { type: 'em', children }
}

function finalize(tokens: InlineToken[]): MarkdownInline[] {
  const result: MarkdownInline[] = []
  for (const token of tokens) {
    if (token.type === 'delim') {
      const literal = token.ch.repeat(token.count)
      const last = result.at(-1)
      if (last !== undefined && last.type === 'text') last.value += literal
      else result.push({ type: 'text', value: literal })
      continue
    }
    if (token.type === 'text') {
      if (token.value === '') continue
      const last = result.at(-1)
      if (last !== undefined && last.type === 'text') last.value += token.value
      else result.push(token)
      continue
    }
    result.push(token)
  }
  return result
}

export function parseInline(text: string, allowLinks = true): MarkdownInline[] {
  const tokens: InlineToken[] = []
  const openers: number[] = []
  const pushText = (value: string) => {
    if (value === '') return
    const last = tokens.at(-1)
    if (last !== undefined && last.type === 'text') last.value += value
    else tokens.push({ type: 'text', value })
  }
  let index = 0
  while (index < text.length) {
    const char = text[index] ?? ''
    if (char === '\n') {
      const last = tokens.at(-1)
      if (last !== undefined && last.type === 'text') last.value = last.value.replace(/[ \t]+$/u, '')
      tokens.push({ type: 'break' })
      index += 1
      continue
    }
    if (char === '\\') {
      const next = text[index + 1]
      if (next === '\n') {
        tokens.push({ type: 'break' })
        index += 2
        continue
      }
      if (isEscapable(next)) {
        pushText(next ?? '')
        index += 2
        continue
      }
      pushText('\\')
      index += 1
      continue
    }
    if (char === '`') {
      const run = countRun(text, index, '`')
      const close = findCodeClose(text, index + run, run)
      if (close < 0) {
        pushText('`'.repeat(run))
        index += run
        continue
      }
      let value = text.slice(index + run, close).replace(/\n/gu, ' ')
      if (value.length >= 2 && value.startsWith(' ') && value.endsWith(' ') && value.trim() !== '') value = value.slice(1, -1)
      tokens.push({ type: 'code', value })
      index = close + run
      continue
    }
    if (char === '[' || (char === '!' && text[index + 1] === '[')) {
      if (!allowLinks) {
        pushText(char)
        index += 1
        continue
      }
      const image = char === '!'
      const open = image ? index + 1 : index
      const match = parseLinkAt(text, open)
      if (match === null) {
        pushText(char)
        index += 1
        continue
      }
      const label = parseInline(match.rawLabel, false)
      const href = safeHref(match.dest)
      if (href !== undefined) {
        const children = label.length > 0 ? label : [{ type: 'text' as const, value: href }]
        tokens.push({ type: 'link', href, children })
      } else {
        for (const node of label) tokens.push(node)
      }
      index = match.end
      continue
    }
    if (char === '*' || char === '_' || char === '~') {
      const run = countRun(text, index, char)
      if ((char === '~' && run !== 2) || (char !== '~' && run > 3)) {
        pushText(char.repeat(run))
        index += run
        continue
      }
      const prev = text[index - 1]
      const next = text[index + run]
      const prevSpace = prev === undefined || /\s/u.test(prev)
      const nextSpace = next === undefined || /\s/u.test(next)
      let canOpen = !nextSpace
      let canClose = !prevSpace
      if (char === '_') {
        if (isWordChar(prev)) canOpen = false
        if (isWordChar(next)) canClose = false
      }
      if (!canOpen && !canClose) {
        pushText(char.repeat(run))
        index += run
        continue
      }
      let remaining = run
      if (canClose) {
        while (remaining > 0) {
          let position = -1
          for (let stackIndex = openers.length - 1; stackIndex >= 0; stackIndex -= 1) {
            const openerIndex = openers[stackIndex]
            if (openerIndex === undefined) {
              openers.splice(stackIndex, 1)
              continue
            }
            const opener = tokens[openerIndex]
            if (opener === undefined || opener.type !== 'delim') {
              openers.splice(stackIndex, 1)
              continue
            }
            if (opener.ch !== char) continue
            if (opener.count > remaining) continue
            position = stackIndex
            break
          }
          if (position < 0) break
          const openerIndex = openers[position]
          if (openerIndex === undefined) break
          const opener = tokens[openerIndex]
          if (opener === undefined || opener.type !== 'delim') break
          openers.length = position
          const inner = finalize(tokens.splice(openerIndex + 1))
          remaining -= opener.count
          tokens[openerIndex] = wrapInline(char, opener.count, inner)
        }
      }
      if (remaining > 0) {
        if (canOpen) {
          tokens.push({ type: 'delim', ch: char, count: remaining, canOpen, canClose })
          openers.push(tokens.length - 1)
        } else {
          pushText(char.repeat(remaining))
        }
      }
      index += run
      continue
    }
    pushText(char)
    index += 1
  }
  return finalize(tokens)
}

function leadingSpaces(line: string): number {
  let length = 0
  while (line[length] === ' ') length += 1
  return length
}

function stripIndent(line: string, indent: number): string {
  let index = 0
  while (index < indent && line[index] === ' ') index += 1
  return line.slice(index)
}

interface FenceOpen {
  char: string
  length: number
  lang: string
}

function matchFenceOpen(line: string): FenceOpen | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line)
  if (match === null) return null
  const marker = match[1] ?? ''
  const info = (match[2] ?? '').trim()
  if (marker.startsWith('`') && info.includes('`')) return null
  const lang = info.split(/\s+/u)[0] ?? ''
  return { char: marker.charAt(0), length: marker.length, lang }
}

function isFenceClose(line: string, fence: FenceOpen): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(line)
  if (match === null) return false
  const marker = match[1] ?? ''
  return marker.charAt(0) === fence.char && marker.length >= fence.length
}

function matchHeading(line: string): { level: number; text: string } | null {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*?)|[ \t]*)$/u.exec(line)
  if (match === null) return null
  const text = (match[2] ?? '').replace(/[ \t]+#+[ \t]*$/u, '').trim()
  return { level: (match[1] ?? '').length, text }
}

function isHorizontalRule(line: string): boolean {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u.test(line)
}

function isBlockquote(line: string): boolean {
  return /^ {0,3}>/u.test(line)
}

interface ListMarker {
  indent: number
  ordered: boolean
  number: number
  marker: string
  content: string
  contentIndent: number
}

function matchListItem(line: string): ListMarker | null {
  const indent = leadingSpaces(line)
  if (indent > 3) return null
  const rest = line.slice(indent)
  let match = /^([-*+])([ \t]*)(.*)$/u.exec(rest)
  if (match !== null) {
    const marker = match[1] ?? ''
    const spacing = match[2] ?? ''
    const content = match[3] ?? ''
    if (spacing === '' && content !== '') return null
    return { indent, ordered: false, number: 1, marker, content, contentIndent: indent + marker.length + Math.max(spacing.length, 1) }
  }
  match = /^(\d{1,9})([.)])([ \t]*)(.*)$/u.exec(rest)
  if (match !== null) {
    const marker = `${match[1] ?? ''}${match[2] ?? ''}`
    const spacing = match[3] ?? ''
    const content = match[4] ?? ''
    if (spacing === '' && content !== '') return null
    return { indent, ordered: true, number: Number(match[1]), marker, content, contentIndent: indent + marker.length + Math.max(spacing.length, 1) }
  }
  return null
}

function isBlockStart(line: string): boolean {
  return matchFenceOpen(line) !== null || matchHeading(line) !== null || isHorizontalRule(line) || isBlockquote(line) || matchListItem(line) !== null
}

function splitTableRow(line: string): string[] {
  let source = line.trim()
  if (source.startsWith('|')) source = source.slice(1)
  const cells: string[] = []
  let cell = ''
  let index = 0
  let ended = false
  while (index < source.length) {
    const char = source[index] ?? ''
    if (char === '\\' && index + 1 < source.length) {
      const next = source[index + 1] ?? ''
      if (next === '|') {
        cell += '|'
        index += 2
        continue
      }
      cell += char + next
      index += 2
      continue
    }
    if (char === '`') {
      const run = countRun(source, index, '`')
      const close = findCodeClose(source, index + run, run)
      if (close >= 0) {
        cell += source.slice(index, close + run)
        index = close + run
        continue
      }
      cell += '`'.repeat(run)
      index += run
      continue
    }
    if (char === '|') {
      cells.push(cell.trim())
      cell = ''
      index += 1
      if (index === source.length) ended = true
      continue
    }
    cell += char
    index += 1
  }
  if (!ended) cells.push(cell.trim())
  return cells
}

function parseDelimiterRow(line: string): MarkdownAlign[] | null {
  if (!line.includes('-') || !line.includes('|')) return null
  const cells = splitTableRow(line)
  if (cells.length === 0) return null
  const align: MarkdownAlign[] = []
  for (const cell of cells) {
    if (!/^:?-+:?$/u.test(cell)) return null
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    align.push(left && right ? 'center' : left ? 'left' : right ? 'right' : undefined)
  }
  return align
}

function parseTableAt(lines: string[], start: number): { block: MarkdownBlock; next: number } | null {
  const headerLine = lines[start] ?? ''
  if (headerLine.trim() === '' || !headerLine.includes('|') || isBlockStart(headerLine)) return null
  const delimiterLine = lines[start + 1]
  if (delimiterLine === undefined) return null
  const align = parseDelimiterRow(delimiterLine)
  if (align === null) return null
  const header = splitTableRow(headerLine)
  if (header.length === 0 || header.length !== align.length) return null
  const rows: string[][] = []
  let index = start + 2
  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (line.trim() === '' || !line.includes('|') || isBlockStart(line)) break
    const cells = splitTableRow(line)
    if (cells.length === 0) break
    rows.push(align.map((_, column) => cells[column] ?? ''))
    index += 1
  }
  return { block: { type: 'table', align, header, rows }, next: index }
}

function parseListAt(lines: string[], start: number): { block: MarkdownBlock; next: number } | null {
  const first = matchListItem(lines[start] ?? '')
  if (first === null) return null
  const ordered = first.ordered
  const items: MarkdownListItem[] = []
  let index = start
  let done = false
  while (index < lines.length && !done) {
    const current = lines[index] ?? ''
    if (isHorizontalRule(current) || matchFenceOpen(current) !== null || matchHeading(current) !== null || isBlockquote(current)) break
    const marker = matchListItem(current)
    if (marker === null || marker.ordered !== ordered || marker.indent !== first.indent) break
    if (items.length > 0 && marker.indent !== first.indent) break
    const itemLines: string[] = [marker.content]
    const itemIndent = marker.contentIndent
    index += 1
    while (index < lines.length) {
      const line = lines[index] ?? ''
      if (line.trim() === '') {
        let nextIndex = index
        while (nextIndex < lines.length && (lines[nextIndex] ?? '').trim() === '') nextIndex += 1
        if (nextIndex >= lines.length) {
          index = nextIndex
          done = true
          break
        }
        const nextLine = lines[nextIndex] ?? ''
        const nextMarker = matchListItem(nextLine)
        if (nextMarker !== null && nextMarker.ordered === ordered && nextMarker.indent === first.indent) {
          index = nextIndex
          break
        }
        if (leadingSpaces(nextLine) >= itemIndent) {
          while (index < nextIndex) {
            itemLines.push('')
            index += 1
          }
          continue
        }
        index = nextIndex
        done = true
        break
      }
      const lineIndent = leadingSpaces(line)
      const nextMarker = matchListItem(line)
      if (nextMarker !== null && nextMarker.indent <= first.indent) break
      if (lineIndent >= itemIndent) {
        itemLines.push(stripIndent(line, itemIndent))
        index += 1
        continue
      }
      if (nextMarker !== null && lineIndent > first.indent) {
        itemLines.push(stripIndent(line, Math.min(lineIndent, itemIndent)))
        index += 1
        continue
      }
      if (isBlockStart(line)) {
        done = true
        break
      }
      itemLines.push(line.trimStart())
      index += 1
    }
    items.push({ blocks: parseBlocks(itemLines) })
    if (done) break
    if (index >= lines.length) break
    const nextMarker = matchListItem(lines[index] ?? '')
    if (nextMarker === null || nextMarker.ordered !== ordered || nextMarker.indent !== first.indent) break
  }
  return { block: { type: 'list', ordered, start: ordered ? first.number : 1, items }, next: index }
}

function parseBlocks(lines: string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (line.trim() === '') {
      index += 1
      continue
    }
    const fence = matchFenceOpen(line)
    if (fence !== null) {
      const codeLines: string[] = []
      index += 1
      while (index < lines.length) {
        const current = lines[index] ?? ''
        if (isFenceClose(current, fence)) {
          index += 1
          break
        }
        codeLines.push(current)
        index += 1
      }
      blocks.push({ type: 'code', lang: fence.lang, text: codeLines.join('\n') })
      continue
    }
    const heading = matchHeading(line)
    if (heading !== null) {
      blocks.push({ type: 'heading', level: heading.level, text: heading.text })
      index += 1
      continue
    }
    if (isHorizontalRule(line)) {
      blocks.push({ type: 'hr' })
      index += 1
      continue
    }
    if (isBlockquote(line)) {
      const inner: string[] = []
      while (index < lines.length) {
        const match = /^ {0,3}>[ \t]?(.*)$/u.exec(lines[index] ?? '')
        if (match === null) break
        inner.push(match[1] ?? '')
        index += 1
      }
      blocks.push({ type: 'blockquote', blocks: parseBlocks(inner) })
      continue
    }
    const table = parseTableAt(lines, index)
    if (table !== null) {
      blocks.push(table.block)
      index = table.next
      continue
    }
    const list = parseListAt(lines, index)
    if (list !== null) {
      blocks.push(list.block)
      index = list.next
      continue
    }
    const paragraphLines: string[] = []
    while (index < lines.length) {
      const current = lines[index] ?? ''
      if (current.trim() === '') break
      if (paragraphLines.length > 0 && (isBlockStart(current) || parseTableAt(lines, index) !== null)) break
      paragraphLines.push(current.trimStart())
      index += 1
    }
    const paragraph = paragraphLines.join('\n').trimEnd()
    if (paragraph !== '') blocks.push({ type: 'paragraph', text: paragraph })
    else index += 1
  }
  return blocks
}

export function parseMarkdown(text: string): MarkdownBlock[] {
  const source = typeof text === 'string' ? text : ''
  return parseBlocks(source.replace(/\r\n?/gu, '\n').split('\n'))
}

function renderInlines(nodes: MarkdownInline[], prefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`
    switch (node.type) {
      case 'text':
        return node.value
      case 'break':
        return <br key={key} />
      case 'code':
        return <code key={key} className="sectary-md-inline-code">{node.value}</code>
      case 'strong':
        return <strong key={key}>{renderInlines(node.children, key)}</strong>
      case 'em':
        return <em key={key}>{renderInlines(node.children, key)}</em>
      case 'del':
        return <del key={key}>{renderInlines(node.children, key)}</del>
      case 'link':
        return <a key={key} className="sectary-md-link" href={node.href} target="_blank" rel="noopener noreferrer">{renderInlines(node.children, key)}</a>
    }
  })
}

function renderInlineEntries(text: string, prefix: string, caretAtEnd: boolean): ReactNode[] {
  const content = renderInlines(parseInline(text), prefix)
  if (caretAtEnd) content.push(<span key={`${prefix}-caret`} className="sectary-md-caret" aria-hidden="true" />)
  return content
}

function alignmentStyle(align: MarkdownAlign): { textAlign: 'left' | 'center' | 'right' } | undefined {
  return align === undefined ? undefined : { textAlign: align }
}

function renderTable(block: Extract<MarkdownBlock, { type: 'table' }>, key: string, caretAtEnd: boolean): ReactNode {
  return (
    <div key={key} className="sectary-md-table-wrap">
      <table>
        <thead>
          <tr>
            {block.header.map((text, column) => (
              <th key={`${key}-h-${column}`} style={alignmentStyle(block.align[column])}>
                {renderInlineEntries(text, `${key}-h-${column}`, caretAtEnd && block.rows.length === 0 && column === block.header.length - 1)}
              </th>
            ))}
          </tr>
        </thead>
        {block.rows.length > 0 && (
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={`${key}-r-${rowIndex}`}>
                {row.map((text, column) => (
                  <td key={`${key}-r-${rowIndex}-c-${column}`} style={alignmentStyle(block.align[column])}>
                    {renderInlineEntries(text, `${key}-r-${rowIndex}-c-${column}`, caretAtEnd && rowIndex === block.rows.length - 1 && column === row.length - 1)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  )
}

function renderBlock(block: MarkdownBlock, key: string, caretAtEnd: boolean): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return <p key={key}>{renderInlineEntries(block.text, key, caretAtEnd)}</p>
    case 'heading': {
      const content = renderInlineEntries(block.text, key, caretAtEnd)
      if (block.level === 1) return <h1 key={key}>{content}</h1>
      if (block.level === 2) return <h2 key={key}>{content}</h2>
      if (block.level === 3) return <h3 key={key}>{content}</h3>
      if (block.level === 4) return <h4 key={key}>{content}</h4>
      if (block.level === 5) return <h5 key={key}>{content}</h5>
      return <h6 key={key}>{content}</h6>
    }
    case 'code':
      return (
        <div key={key} className="sectary-md-codeblock">
          {block.lang !== '' && <span className="sectary-md-lang">{block.lang}</span>}
          <pre><code>{block.text}{caretAtEnd && <span className="sectary-md-caret" aria-hidden="true" />}</code></pre>
        </div>
      )
    case 'blockquote':
      return <blockquote key={key}>{renderBlocks(block.blocks, `${key}-q`, caretAtEnd)}</blockquote>
    case 'list': {
      const items = block.items.map((item, itemIndex) => (
        <li key={`${key}-li-${itemIndex}`}>{renderBlocks(item.blocks, `${key}-li-${itemIndex}`, caretAtEnd && itemIndex === block.items.length - 1)}</li>
      ))
      return block.ordered
        ? <ol key={key} start={block.start === 1 ? undefined : block.start}>{items}</ol>
        : <ul key={key}>{items}</ul>
    }
    case 'table':
      return renderTable(block, key, caretAtEnd)
    case 'hr':
      return <hr key={key} />
  }
}

function renderBlocks(blocks: MarkdownBlock[], prefix: string, caretAtEnd = false): ReactNode[] {
  return blocks.map((block, index) => renderBlock(block, `${prefix}-b${index}`, caretAtEnd && index === blocks.length - 1))
}

export interface MarkdownProps {
  readonly text: string
  readonly className?: string
  readonly streaming?: boolean
}

export function Markdown({ text, className, streaming = false }: MarkdownProps) {
  const classes = className === undefined || className === '' ? 'sectary-md' : `sectary-md ${className}`
  return <div className={classes}>{renderBlocks(parseMarkdown(text), 'md', streaming)}</div>
}
