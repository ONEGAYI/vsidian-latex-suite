export type SnippetTokenType =
  | 'comment'
  | 'key'
  | 'keyword'
  | 'literal'
  | 'number'
  | 'string'
  | 'escape'
  | 'placeholder'
  | 'regex'
  | 'punctuation'
  | 'operator'
  | 'identifier'
  | 'plain'

export type SnippetToken = {
  type: SnippetTokenType
  value: string
}

export type HighlightedEditorOptions = {
  wrap?: boolean
}

export type HighlightedEditor = {
  container: HTMLDivElement
  highlight: HTMLPreElement
  sync: () => void
  setErrorLine: (line: number | null) => void
  dispose: () => void
}

const KEYWORDS = new Set([
  'export', 'default', 'function', 'const', 'let', 'var', 'return',
  'if', 'else', 'for', 'of', 'in', 'while', 'do', 'switch', 'case',
  'break', 'continue', 'new', 'typeof', 'instanceof', 'void', 'delete',
  'try', 'catch', 'finally', 'throw', 'async', 'await', 'import', 'from',
  'as', 'class', 'extends', 'this', 'super', 'yield', 'with',
])

const EXPR_KEYWORDS = new Set([
  'return', 'throw', 'case', 'default', 'typeof', 'void', 'delete',
  'new', 'in', 'of', 'instanceof', 'yield', 'await', 'else', 'do', 'export',
])

const CONTROL_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with'])
const BLOCK_PREDECESSORS = new Set(['else', 'do', 'try', 'finally', '=>', ';', '}', ')'])
const LITERALS = new Set(['true', 'false', 'null', 'undefined'])
const PUNCTUATION = new Set(['{', '}', '[', ']', '(', ')', ':', ',', ';', '.'])

const MULTI_CHAR_OPERATORS = [
  '===', '!==', '>>>',
  '==', '!=', '<=', '>=', '=>', '&&', '||', '??', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '<<', '>>', '**', '?.',
]

const SINGLE_CHAR_OPERATORS = new Set(['+', '-', '*', '/', '%', '=', '!', '~', '&', '|', '^', '<', '>', '?'])

const TOKEN_CLASSES: Partial<Record<SnippetTokenType, string>> = {
  comment: 'ls-tok-comment',
  key: 'ls-tok-key',
  keyword: 'ls-tok-keyword',
  literal: 'ls-tok-literal',
  number: 'ls-tok-number',
  string: 'ls-tok-string',
  escape: 'ls-tok-escape',
  placeholder: 'ls-tok-placeholder',
  regex: 'ls-tok-regex',
  punctuation: 'ls-tok-punctuation',
  operator: 'ls-tok-operator',
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9'
}

function isHexDigit(ch: string): boolean {
  return isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$'
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch)
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\v'
}

function skipWhitespaceAndComments(source: string, index: number): number {
  const len = source.length
  let pos = index
  while (pos < len) {
    const ch = source[pos]
    if (isWhitespace(ch)) {
      pos++
      continue
    }
    if (ch === '/' && source[pos + 1] === '/') {
      pos += 2
      while (pos < len && source[pos] !== '\n' && source[pos] !== '\r') pos++
      continue
    }
    if (ch === '/' && source[pos + 1] === '*') {
      const end = source.indexOf('*/', pos + 2)
      pos = end === -1 ? len : end + 2
      continue
    }
    break
  }
  return pos
}

function readEscapeEnd(source: string, start: number): number {
  const len = source.length
  if (start + 1 >= len) return len
  const next = source[start + 1]
  if (next === '\r' && source[start + 2] === '\n') return start + 3
  if (next === 'x') {
    let end = start + 2
    while (end < len && end < start + 4 && isHexDigit(source[end])) end++
    return end === start + 4 ? end : start + 2
  }
  if (next === 'u') {
    if (source[start + 2] === '{') {
      let end = start + 3
      while (end < len && isHexDigit(source[end])) end++
      if (end > start + 3 && source[end] === '}') return end + 1
      return start + 2
    }
    let end = start + 2
    while (end < len && end < start + 6 && isHexDigit(source[end])) end++
    return end === start + 6 ? end : start + 2
  }
  return start + 2
}

function readDollarBraceEnd(source: string, start: number, quote: string): number {
  const len = source.length
  const isTemplate = quote === '`'
  const bodyStart = start + 2
  if (bodyStart >= len) return -1

  if (!isTemplate) {
    const first = source[bodyStart]
    const isTabstop = isDigit(first)
    const isIdent = isIdentStart(first)
    if (!isTabstop && !isIdent) return -1
    if (isIdent && !isTabstop) {
      let k = bodyStart
      while (k < len && isIdentPart(source[k])) k++
      if (source[k] !== '}') return -1
      return k + 1
    }
    let k = bodyStart
    while (k < len && isDigit(source[k])) k++
    if (source[k] === '}') return k + 1
    if (source[k] !== ':') return -1
    let depth = 1
    let pos = k + 1
    while (pos < len) {
      const ch = source[pos]
      if (ch === '\\') {
        pos = readEscapeEnd(source, pos)
        continue
      }
      if (ch === quote || ch === '\n' || ch === '\r') return -1
      if (ch === '{') depth++
      else if (ch === '}') {
        depth--
        if (depth === 0) return pos + 1
      }
      pos++
    }
    return -1
  }

  let depth = 1
  let pos = bodyStart
  while (pos < len) {
    const ch = source[pos]
    if (ch === '\\') {
      pos = readEscapeEnd(source, pos)
      continue
    }
    if (ch === '"' || ch === "'") {
      const innerQuote = ch
      pos++
      while (pos < len) {
        const ic = source[pos]
        if (ic === '\\') {
          pos = readEscapeEnd(source, pos)
          continue
        }
        if (ic === innerQuote || ic === '\n' || ic === '\r') {
          if (ic === innerQuote) pos++
          break
        }
        pos++
      }
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return pos + 1
    }
    pos++
  }
  return -1
}

function readCapturePlaceholderEnd(source: string, start: number): number {
  const len = source.length
  if (source[start] !== '[' || source[start + 1] !== '[') return -1
  let pos = start + 2
  if (pos >= len || !isDigit(source[pos])) return -1
  while (pos < len && isDigit(source[pos])) pos++
  if (source[pos] === ']' && source[pos + 1] === ']') return pos + 2
  return -1
}

function readStringLiteral(source: string, start: number): { end: number; tokens: SnippetToken[]; closed: boolean } {
  const len = source.length
  const quote = source[start]
  const isTemplate = quote === '`'
  const tokens: SnippetToken[] = []
  let plainStart = start
  let pos = start + 1
  let closed = false

  const flushPlain = (end: number) => {
    if (end > plainStart) {
      tokens.push({ type: 'string', value: source.slice(plainStart, end) })
    }
  }

  while (pos < len) {
    const ch = source[pos]
    if (ch === '\\') {
      flushPlain(pos)
      const escEnd = readEscapeEnd(source, pos)
      tokens.push({ type: 'escape', value: source.slice(pos, escEnd) })
      pos = escEnd
      plainStart = pos
      continue
    }
    if (ch === quote) {
      pos++
      closed = true
      break
    }
    if (!isTemplate && (ch === '\n' || ch === '\r')) {
      break
    }
    if (ch === '$') {
      if (source[pos + 1] === '{') {
        const placeholderEnd = readDollarBraceEnd(source, pos, quote)
        if (placeholderEnd !== -1) {
          flushPlain(pos)
          tokens.push({ type: 'placeholder', value: source.slice(pos, placeholderEnd) })
          pos = placeholderEnd
          plainStart = pos
          continue
        }
      } else if (pos + 1 < len && isDigit(source[pos + 1])) {
        let end = pos + 2
        while (end < len && isDigit(source[end])) end++
        flushPlain(pos)
        tokens.push({ type: 'placeholder', value: source.slice(pos, end) })
        pos = end
        plainStart = pos
        continue
      }
    }
    if (ch === '[') {
      const capEnd = readCapturePlaceholderEnd(source, pos)
      if (capEnd !== -1) {
        flushPlain(pos)
        tokens.push({ type: 'placeholder', value: source.slice(pos, capEnd) })
        pos = capEnd
        plainStart = pos
        continue
      }
    }
    pos++
  }

  flushPlain(pos)
  return { end: pos, tokens, closed }
}

function readNumberEnd(source: string, start: number): number {
  const len = source.length
  let pos = start
  if (source[pos] === '-') pos++
  if (source[pos] === '0' && pos + 1 < len) {
    const kind = source[pos + 1]
    if (kind === 'x' || kind === 'X') {
      pos += 2
      while (pos < len && (isHexDigit(source[pos]) || source[pos] === '_')) pos++
      return pos
    }
    if (kind === 'b' || kind === 'B') {
      pos += 2
      while (pos < len && (source[pos] === '0' || source[pos] === '1' || source[pos] === '_')) pos++
      return pos
    }
    if (kind === 'o' || kind === 'O') {
      pos += 2
      while (pos < len && ((source[pos] >= '0' && source[pos] <= '7') || source[pos] === '_')) pos++
      return pos
    }
  }
  while (pos < len && (isDigit(source[pos]) || source[pos] === '_')) pos++
  if (source[pos] === '.' && pos + 1 < len && isDigit(source[pos + 1])) {
    pos++
    while (pos < len && (isDigit(source[pos]) || source[pos] === '_')) pos++
  } else if (source[pos] === '.' && pos === start + (source[start] === '-' ? 1 : 0)) {
    pos++
    while (pos < len && (isDigit(source[pos]) || source[pos] === '_')) pos++
  }
  if (source[pos] === 'e' || source[pos] === 'E') {
    let exp = pos + 1
    if (source[exp] === '+' || source[exp] === '-') exp++
    if (exp < len && isDigit(source[exp])) {
      pos = exp + 1
      while (pos < len && (isDigit(source[pos]) || source[pos] === '_')) pos++
    }
  }
  return pos
}

function readRegexEnd(source: string, start: number): number {
  const len = source.length
  let pos = start + 1
  let inCharClass = false
  while (pos < len) {
    const ch = source[pos]
    if (ch === '\n' || ch === '\r') return pos
    if (ch === '\\') {
      pos = pos + 1 < len && source[pos + 1] !== '\n' && source[pos + 1] !== '\r' ? pos + 2 : pos + 1
      continue
    }
    if (ch === '[') {
      inCharClass = true
      pos++
      continue
    }
    if (ch === ']' && inCharClass) {
      inCharClass = false
      pos++
      continue
    }
    if (ch === '/' && !inCharClass) {
      pos++
      while (pos < len && ((source[pos] >= 'a' && source[pos] <= 'z') || (source[pos] >= 'A' && source[pos] <= 'Z'))) {
        pos++
      }
      return pos
    }
    pos++
  }
  return pos
}

export function tokenizeSnippetSource(source: string): SnippetToken[] {
  const len = source.length
  const tokens: SnippetToken[] = []
  const braceStack: ('object' | 'block')[] = []
  const parenStack: boolean[] = []

  let pos = 0
  let exprStart = true
  let prevSignificant: string | null = null
  let afterDot = false

  const isObjectKeyPosition = () =>
    braceStack.length > 0 &&
    braceStack[braceStack.length - 1] === 'object' &&
    (prevSignificant === '{' || prevSignificant === ',')

  while (pos < len) {
    const ch = source[pos]

    if (isWhitespace(ch)) {
      const start = pos
      while (pos < len && isWhitespace(source[pos])) pos++
      tokens.push({ type: 'plain', value: source.slice(start, pos) })
      continue
    }

    if (ch === '/' && source[pos + 1] === '/') {
      const start = pos
      pos += 2
      while (pos < len && source[pos] !== '\n' && source[pos] !== '\r') pos++
      tokens.push({ type: 'comment', value: source.slice(start, pos) })
      continue
    }

    if (ch === '/' && source[pos + 1] === '*') {
      const start = pos
      const end = source.indexOf('*/', pos + 2)
      pos = end === -1 ? len : end + 2
      tokens.push({ type: 'comment', value: source.slice(start, pos) })
      continue
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const start = pos
      const literal = readStringLiteral(source, pos)
      pos = literal.end
      if (literal.closed && ch !== '`' && isObjectKeyPosition()) {
        const nextPos = skipWhitespaceAndComments(source, pos)
        if (source[nextPos] === ':') {
          tokens.push({ type: 'key', value: source.slice(start, pos) })
          prevSignificant = 'key'
          exprStart = false
          afterDot = false
          continue
        }
      }
      tokens.push(...literal.tokens)
      prevSignificant = 'literal'
      exprStart = false
      afterDot = false
      continue
    }

    if (ch === '/' && exprStart) {
      const end = readRegexEnd(source, pos)
      tokens.push({ type: 'regex', value: source.slice(pos, end) })
      pos = end
      prevSignificant = 'regex'
      exprStart = false
      afterDot = false
      continue
    }

    if (isDigit(ch) || (ch === '.' && pos + 1 < len && isDigit(source[pos + 1]))
      || (ch === '-' && exprStart && pos + 1 < len && (isDigit(source[pos + 1]) || (source[pos + 1] === '.' && pos + 2 < len && isDigit(source[pos + 2]))))) {
      const end = readNumberEnd(source, pos)
      tokens.push({ type: 'number', value: source.slice(pos, end) })
      pos = end
      prevSignificant = 'number'
      exprStart = false
      afterDot = false
      continue
    }

    if (isIdentStart(ch)) {
      const start = pos
      pos++
      while (pos < len && isIdentPart(source[pos])) pos++
      const word = source.slice(start, pos)
      if (!afterDot && isObjectKeyPosition()) {
        const nextPos = skipWhitespaceAndComments(source, pos)
        if (source[nextPos] === ':') {
          tokens.push({ type: 'key', value: word })
          prevSignificant = 'key'
          exprStart = false
          afterDot = false
          continue
        }
      }
      if (!afterDot && KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word })
        prevSignificant = word
        exprStart = EXPR_KEYWORDS.has(word)
        afterDot = false
        continue
      }
      if (!afterDot && LITERALS.has(word)) {
        tokens.push({ type: 'literal', value: word })
        prevSignificant = word
        exprStart = false
        afterDot = false
        continue
      }
      tokens.push({ type: 'identifier', value: word })
      prevSignificant = 'identifier'
      exprStart = false
      afterDot = false
      continue
    }

    let matchedOp: string | undefined
    for (const op of MULTI_CHAR_OPERATORS) {
      if (source.startsWith(op, pos)) {
        matchedOp = op
        break
      }
    }
    if (matchedOp) {
      tokens.push({ type: 'operator', value: matchedOp })
      pos += matchedOp.length
      prevSignificant = matchedOp
      exprStart = matchedOp !== '++' && matchedOp !== '--'
      afterDot = matchedOp === '?.'
      continue
    }

    if (PUNCTUATION.has(ch)) {
      tokens.push({ type: 'punctuation', value: ch })
      pos++
      if (ch === '{') {
        const isBlock = prevSignificant !== null && BLOCK_PREDECESSORS.has(prevSignificant)
        braceStack.push(isBlock ? 'block' : 'object')
        exprStart = true
      } else if (ch === '}') {
        const kind = braceStack.pop()
        exprStart = kind === 'block'
      } else if (ch === '(') {
        parenStack.push(prevSignificant !== null && CONTROL_PAREN_KEYWORDS.has(prevSignificant))
        exprStart = true
      } else if (ch === ')') {
        const isControl = parenStack.pop() ?? false
        exprStart = isControl
      } else if (ch === ']') {
        exprStart = false
      } else {
        exprStart = true
      }
      prevSignificant = ch
      afterDot = ch === '.'
      continue
    }

    if (SINGLE_CHAR_OPERATORS.has(ch)) {
      tokens.push({ type: 'operator', value: ch })
      pos++
      prevSignificant = ch
      exprStart = true
      afterDot = false
      continue
    }

    tokens.push({ type: 'plain', value: ch })
    pos++
    prevSignificant = ch
    exprStart = false
    afterDot = false
  }

  return tokens
}

export function splitTokensByLine(tokens: readonly SnippetToken[]): SnippetToken[][] {
  const lines: SnippetToken[][] = [[]]
  let current = lines[0]
  for (const token of tokens) {
    const value = token.value
    let start = 0
    for (let i = 0; i < value.length; i++) {
      const ch = value[i]
      if (ch === '\n' || ch === '\r') {
        if (i > start) current.push({ type: token.type, value: value.slice(start, i) })
        if (ch === '\r' && value[i + 1] === '\n') i++
        current = []
        lines.push(current)
        start = i + 1
      }
    }
    if (start < value.length) {
      current.push({ type: token.type, value: start === 0 ? value : value.slice(start) })
    }
  }
  return lines
}

export function mountHighlightedEditor(
  textarea: HTMLTextAreaElement,
  options: HighlightedEditorOptions = {},
): HighlightedEditor {
  const wrap = options.wrap ?? textarea.wrap !== 'off'
  const container = document.createElement('div')
  container.className = 'ls-code-editor'
  container.dataset.wrap = wrap ? 'on' : 'off'

  const highlight = document.createElement('pre')
  highlight.className = 'ls-code-highlight'
  highlight.setAttribute('aria-hidden', 'true')

  const code = document.createElement('code')
  code.className = 'ls-code-content'
  highlight.append(code)

  const parent = textarea.parentNode
  if (parent) parent.insertBefore(container, textarea)
  container.append(highlight, textarea)
  textarea.classList.add('ls-code-input')

  let disposed = false
  let rafId = 0
  let renderedText: string | null = null
  let errorLine: number | null = null

  const applyErrorLine = (line: number | null) => {
    const current = code.querySelector('.ls-code-line-error')
    if (current) current.classList.remove('ls-code-line-error')
    if (line !== null && Number.isInteger(line) && line >= 1 && line <= code.children.length) {
      code.children[line - 1].classList.add('ls-code-line-error')
    }
  }

  const syncScroll = () => {
    if (disposed) return
    if (highlight.scrollTop !== textarea.scrollTop) highlight.scrollTop = textarea.scrollTop
    if (highlight.scrollLeft !== textarea.scrollLeft) highlight.scrollLeft = textarea.scrollLeft
  }

  const syncMetrics = () => {
    if (disposed) return
    const top = textarea.clientTop + 'px'
    const left = textarea.clientLeft + 'px'
    const width = textarea.clientWidth + 'px'
    const height = textarea.clientHeight + 'px'
    if (highlight.style.top !== top) highlight.style.top = top
    if (highlight.style.left !== left) highlight.style.left = left
    if (highlight.style.width !== width) highlight.style.width = width
    if (highlight.style.height !== height) highlight.style.height = height
  }

  const render = () => {
    if (disposed) return
    const text = textarea.value
    if (text === renderedText) {
      syncMetrics()
      syncScroll()
      return
    }
    renderedText = text
    const lines = splitTokensByLine(tokenizeSnippetSource(text))
    const fragment = document.createDocumentFragment()
    for (let i = 0; i < lines.length; i++) {
      const lineEl = document.createElement('span')
      lineEl.className = 'ls-code-line'
      const lineTokens = lines[i]
      if (!lineTokens.length) {
        lineEl.textContent = '\u200b'
      } else {
        let plainBuffer = ''
        const flushPlain = () => {
          if (!plainBuffer) return
          lineEl.append(document.createTextNode(plainBuffer))
          plainBuffer = ''
        }
        for (const token of lineTokens) {
          const cls = TOKEN_CLASSES[token.type]
          if (!cls) {
            plainBuffer += token.value
          } else {
            flushPlain()
            const span = document.createElement('span')
            span.className = cls
            span.textContent = token.value
            lineEl.append(span)
          }
        }
        flushPlain()
      }
      if (errorLine === i + 1) lineEl.classList.add('ls-code-line-error')
      fragment.append(lineEl)
    }
    code.replaceChildren(fragment)
    syncMetrics()
    syncScroll()
  }

  const cancelFrame = () => {
    if (rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId)
    }
    rafId = 0
  }

  const scheduleRender = () => {
    if (disposed) return
    if (typeof requestAnimationFrame !== 'function') {
      render()
      return
    }
    if (rafId) return
    rafId = requestAnimationFrame(() => {
      rafId = 0
      render()
    })
  }

  const onScroll = () => {
    syncMetrics()
    syncScroll()
  }

  textarea.addEventListener('input', scheduleRender)
  textarea.addEventListener('compositionend', scheduleRender)
  textarea.addEventListener('scroll', onScroll)

  let observer: ResizeObserver | undefined
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(() => {
      syncMetrics()
      syncScroll()
    })
    observer.observe(textarea)
  }

  render()

  return {
    container,
    highlight,
    sync() {
      cancelFrame()
      render()
    },
    setErrorLine(line: number | null) {
      if (disposed) return
      const normalized = line !== null && Number.isInteger(line) && line >= 1 ? line : null
      if (normalized === errorLine) {
        applyErrorLine(errorLine)
        return
      }
      errorLine = normalized
      applyErrorLine(errorLine)
    },
    dispose() {
      if (disposed) return
      disposed = true
      cancelFrame()
      observer?.disconnect()
      textarea.removeEventListener('input', scheduleRender)
      textarea.removeEventListener('compositionend', scheduleRender)
      textarea.removeEventListener('scroll', onScroll)
    },
  }
}
