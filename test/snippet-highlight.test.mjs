import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { bundledSnippetSources } from '../src/snippet-source.ts'
import { serializeSnippetDocument } from '../src/snippet-document.ts'
import {
  mountHighlightedEditor,
  splitTokensByLine,
  tokenizeSnippetSource,
} from '../src/snippet-highlight.ts'

const rawDefaults = await readFile(new URL('../src/upstream/default_snippets.js', import.meta.url), 'utf8')
const defaults = bundledSnippetSources(rawDefaults)
const fullDocument = serializeSnippetDocument({
  rows: defaults.map((entry, index) => ({
    id: `builtin:${index}`,
    enabled: index % 5 !== 0,
    source: entry.source,
  })),
})

const roundTrip = source => tokenizeSnippetSource(source).map(token => token.value).join('')
const byType = (source, type) => tokenizeSnippetSource(source).filter(token => token.type === type).map(token => token.value)

function createMockElement(tagName) {
  const classes = new Set()
  const listeners = new Map()
  const attrs = new Map()
  const children = []
  let text = ''
  const el = {
    tagName: tagName.toUpperCase(),
    nodeType: 1,
    get className() {
      return [...classes].join(' ')
    },
    set className(next) {
      classes.clear()
      for (const name of String(next).split(/\s+/).filter(Boolean)) classes.add(name)
    },
    dataset: {},
    style: {},
    parentNode: null,
    scrollTop: 0,
    scrollLeft: 0,
    clientTop: 1,
    clientLeft: 1,
    clientWidth: 400,
    clientHeight: 200,
    wrap: 'soft',
    value: '',
    get children() {
      return children.filter(child => child.nodeType === 1)
    },
    get textContent() {
      if (!children.length) return text
      return children.map(child => child.textContent).join('')
    },
    set textContent(next) {
      children.length = 0
      text = String(next)
    },
    classList: {
      add(...names) {
        for (const name of names) classes.add(name)
      },
      remove(...names) {
        for (const name of names) classes.delete(name)
      },
      contains(name) {
        return classes.has(name)
      },
    },
    setAttribute(name, value) {
      attrs.set(name, String(value))
    },
    getAttribute(name) {
      return attrs.get(name) ?? null
    },
    insertBefore(node, ref) {
      const idx = children.indexOf(ref)
      if (node.parentNode && node.parentNode !== el) {
        const oldIdx = node.parentNode.childNodes.indexOf(node)
        if (oldIdx !== -1) node.parentNode.childNodes.splice(oldIdx, 1)
      }
      node.parentNode = el
      if (idx === -1) children.push(node)
      else children.splice(idx, 0, node)
      return node
    },
    append(...nodes) {
      for (const node of nodes) {
        const child = typeof node === 'string'
          ? { nodeType: 3, textContent: node, parentNode: el }
          : node
        if (child.nodeType === 11) {
          el.append(...child.childNodes)
          child.childNodes.length = 0
          continue
        }
        if (child.parentNode && child.parentNode !== el && child.parentNode.childNodes) {
          const oldIdx = child.parentNode.childNodes.indexOf(child)
          if (oldIdx !== -1) child.parentNode.childNodes.splice(oldIdx, 1)
        }
        child.parentNode = el
        children.push(child)
      }
    },
    replaceChildren(...nodes) {
      children.length = 0
      text = ''
      el.append(...nodes)
    },
    querySelector(selector) {
      if (!selector.startsWith('.')) return null
      const name = selector.slice(1)
      for (const child of children) {
        if (child.nodeType !== 1) continue
        if (child.classList.contains(name)) return child
        const nested = child.querySelector(selector)
        if (nested) return nested
      }
      return null
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? []
      list.push(fn)
      listeners.set(type, list)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx !== -1) list.splice(idx, 1)
    },
    dispatch(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ type })
    },
    get childNodes() {
      return children
    },
    set innerHTML(_value) {
      throw new Error('innerHTML assignment is forbidden in snippet highlighter')
    },
    get innerHTML() {
      throw new Error('innerHTML access is forbidden in snippet highlighter')
    },
  }
  return el
}

function withMockDom(fn) {
  const previousDocument = globalThis.document
  const previousRaf = globalThis.requestAnimationFrame
  const previousCaf = globalThis.cancelAnimationFrame
  const previousResizeObserver = globalThis.ResizeObserver
  const frames = new Map()
  let nextFrameId = 1

  globalThis.document = {
    createElement: tag => createMockElement(tag),
    createTextNode: value => ({ nodeType: 3, textContent: String(value), parentNode: null }),
    createDocumentFragment: () => ({
      nodeType: 11,
      childNodes: [],
      append(...nodes) {
        for (const node of nodes) {
          this.childNodes.push(typeof node === 'string' ? { nodeType: 3, textContent: node, parentNode: null } : node)
        }
      },
    }),
  }
  globalThis.requestAnimationFrame = callback => {
    const id = nextFrameId++
    frames.set(id, callback)
    return id
  }
  globalThis.cancelAnimationFrame = id => {
    frames.delete(id)
  }
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }

  const flushFrames = () => {
    const pending = [...frames.entries()]
    frames.clear()
    for (const [, callback] of pending) callback(0)
  }

  try {
    return fn({ flushFrames, frameCount: () => frames.size })
  } finally {
    globalThis.document = previousDocument
    globalThis.requestAnimationFrame = previousRaf
    globalThis.cancelAnimationFrame = previousCaf
    globalThis.ResizeObserver = previousResizeObserver
  }
}

test('tokenizes comments including section and multiline comments', () => {
  const source = [
    '// 内置预设 · Built-in snippets',
    '/* block',
    ' * comment */',
    '/** @type {string} */',
    '{ trigger: "mk", replacement: "$$0$", options: "tA" }',
  ].join('\n')

  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'comment'), [
    '// 内置预设 · Built-in snippets',
    '/* block\n * comment */',
    '/** @type {string} */',
  ])
})

test('recognizes envelope and rule property keys accurately without misclassifying ternaries', () => {
  const source = `{
    id: "builtin:0",
    enabled: true,
    rule: {
      trigger: "sr",
      replacement: "^{2}",
      options: "mA",
      priority: -1,
      description: "Square",
      excludedMacros: ["pu", "ce"],
      "flags": "i",
      default: false,
    }
  }`
  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'key'), [
    'id', 'enabled', 'rule',
    'trigger', 'replacement', 'options', 'priority',
    'description', 'excludedMacros', '"flags"', 'default',
  ])
  assert.deepEqual(byType(source, 'literal'), ['true', 'false'])
  assert.deepEqual(byType(source, 'number'), ['-1'])

  const ternary = 'const out = ok ? "yes" : "no"; const other = ok ? foo : bar;'
  assert.equal(roundTrip(ternary), ternary)
  assert.deepEqual(byType(ternary, 'key'), [])
  assert.deepEqual(byType(ternary, 'string'), ['"yes"', '"no"'])
})

test('highlights keywords and literals without treating property accesses as keywords', () => {
  const source = 'export default function run(obj) { const a = obj.default; let b = obj.return; var c = null; if (a && !b) { for (const x of new Array(1)) return x; } else { return undefined; } }'
  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'keyword'), [
    'export', 'default', 'function', 'const', 'let', 'var', 'if', 'for', 'const', 'of', 'new', 'return', 'else', 'return',
  ])
  assert.deepEqual(byType(source, 'literal'), ['null', 'undefined'])
})

test('highlights negative numbers, decimals, hex, and subtraction accurately', () => {
  const source = '{ priority: -1, n: 3.14e-2, h: 0xff, diff: a - 1, idx: arr[0]-2, dbl: x - -5 }'
  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'number'), ['-1', '3.14e-2', '0xff', '1', '0', '2', '-5'])
  assert.deepEqual(byType(source, 'operator'), ['-', '-', '-'])
})

test('sub-tokenizes LaTeX placeholders and escape sequences inside strings and templates', () => {
  const source = [
    '{ trigger: "mk", replacement: "$$0$", options: "tA" }',
    '{ trigger: "dm", replacement: "$$\\n$0\\n$$", options: "tAw" }',
    '{ trigger: "lim", replacement: "\\\\lim_{ ${0:n} \\\\to ${1:\\\\infty} } $2", options: "mA" }',
    '{ trigger: "U", replacement: "\\\\underbrace{ ${VISUAL} }_{ $0 }", options: "mv" }',
    '{ trigger: /(\\d)rt/, replacement: "\\\\sqrt[[[0]]]{ $0 }$1", options: "mA" }',
    '{ trigger: "esc", replacement: "\\$0 \\\\$1 \\\\\\ \\u0041 \\u{1F600} \\x20", options: "mA" }',
    '{ trigger: "var", replacement: "\\\\(${GREEK}),\\\\.", options: "rmA" }',
  ].join('\n')

  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'placeholder'), [
    '$0',
    '$0',
    '${0:n}', '${1:\\\\infty}', '$2',
    '${VISUAL}', '$0',
    '[[0]]', '$0', '$1',
    '$1',
    '${GREEK}',
  ])
  const escLine = '{ trigger: "esc", replacement: "\\$0 \\\\$1 \\\\\\ \\u0041 \\u{1F600} \\x20", options: "mA" }'
  assert.deepEqual(byType(escLine, 'escape'), ['\\$', '\\\\', '\\\\', '\\ ', '\\u0041', '\\u{1F600}', '\\x20'])
  assert.deepEqual(byType(escLine, 'placeholder'), ['$1'])

  assert.deepEqual(byType(source, 'escape'), [
    '\\n', '\\n',
    '\\\\', '\\\\',
    '\\\\',
    '\\\\',
    '\\$', '\\\\', '\\\\', '\\ ', '\\u0041', '\\u{1F600}', '\\x20',
    '\\\\', '\\\\',
  ])

  const template = '`${positive_lookbehind}${x || "}"}\\n${indent}$0`'
  assert.equal(roundTrip(template), template)
  assert.deepEqual(byType(template, 'placeholder'), ['${positive_lookbehind}', '${x || "}"}', '${indent}', '$0'])
  assert.deepEqual(byType(template, 'escape'), ['\\n'])
})

test('distinguishes regex literals from division operators by preceding context', () => {
  const source = [
    '{ trigger: /a\\/b[c/d]+/gim, options: "rmA" }',
    'const ratio = total / count;',
    'const avg = (a + b) / 2;',
    'const half = arr[0] / 2;',
    'const objDiv = { a: 1 } / 2;',
    'if (ok) /foo/.test(bar);',
    'const nested = a / /2/.source.length;',
    'function f() { return /bar/i; }',
    'const str = "// not a comment";',
  ].join('\n')

  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'regex'), ['/a\\/b[c/d]+/gim', '/foo/', '/2/', '/bar/i'])
  assert.deepEqual(byType(source, 'operator').filter(op => op === '/'), ['/', '/', '/', '/', '/'])
  assert.deepEqual(byType(source, 'comment'), [])
})

test('terminates unclosed single/double strings and regexes at line breaks', () => {
  const source = 'const a = "unclosed\nconst b = /unclosed\n{ trigger: "ok" }'
  assert.equal(roundTrip(source), source)
  assert.deepEqual(byType(source, 'key'), ['trigger'])
  assert.deepEqual(byType(source, 'string'), ['"unclosed', '"ok"'])
  assert.deepEqual(byType(source, 'regex'), ['/unclosed'])
})

test('handles all bundled multiline built-in functions and round-trips full default library', () => {
  assert.ok(defaults.length > 100)
  for (const entry of defaults) {
    assert.equal(roundTrip(entry.source), entry.source)
  }
  assert.equal(roundTrip(fullDocument), fullDocument)
  const keywords = byType(fullDocument, 'keyword')
  assert.ok(keywords.includes('function'))
  assert.ok(keywords.includes('const'))
  assert.ok(keywords.includes('let'))
  assert.ok(keywords.includes('for'))
  assert.ok(keywords.includes('return'))
  assert.ok(keywords.includes('new'))
  assert.ok(byType(fullDocument, 'comment').includes('// 内置预设 · Built-in snippets'))
  assert.ok(byType(fullDocument, 'comment').includes('// 本地自定义 · Local snippets'))
})

test('splits CRLF, CR, and LF tokens into lines without losing empty trailing lines', () => {
  const tokens = tokenizeSnippetSource('/* a\r\nb */\n{ trigger: "x" }\r\n')
  const lines = splitTokensByLine(tokens)
  assert.equal(lines.length, 4)
  assert.equal(lines[0].map(t => t.value).join(''), '/* a')
  assert.equal(lines[1].map(t => t.value).join(''), 'b */')
  assert.equal(lines[2].map(t => t.value).join(''), '{ trigger: "x" }')
  assert.deepEqual(lines[3], [])
})

test('mounts safely with text nodes (no XSS / no innerHTML) and handles error lines and sync()', () => {
  withMockDom(({ flushFrames, frameCount }) => {
    const parent = createMockElement('div')
    const textarea = createMockElement('textarea')
    const payload = '{\n  trigger: "<script>alert(1)</script>",\n  replacement: "<img src=x onerror=alert(1)>",\n  options: "mA",\n}\n'
    textarea.value = payload
    textarea.wrap = 'off'
    parent.append(textarea)

    const editor = mountHighlightedEditor(textarea)
    assert.equal(editor.container.className, 'ls-code-editor')
    assert.equal(editor.container.dataset.wrap, 'off')
    assert.equal(editor.highlight.getAttribute('aria-hidden'), 'true')
    assert.equal(editor.highlight.textContent.replaceAll('\u200b', ''), payload.replaceAll('\n', ''))

    const code = editor.highlight.children[0]
    assert.equal(code.children.length, 6)
    assert.equal(code.children[5].textContent, '\u200b')
    assert.equal(editor.highlight.querySelector('.ls-tok-key').textContent, 'trigger')

    // Error line boundaries
    editor.setErrorLine(3)
    assert.equal(code.children[2].classList.contains('ls-code-line-error'), true)
    editor.setErrorLine(0)
    assert.equal(code.querySelector('.ls-code-line-error'), null)
    editor.setErrorLine(-2)
    assert.equal(code.querySelector('.ls-code-line-error'), null)
    editor.setErrorLine(1.5)
    assert.equal(code.querySelector('.ls-code-line-error'), null)
    editor.setErrorLine(999)
    assert.equal(code.querySelector('.ls-code-line-error'), null)
    editor.setErrorLine(1)
    assert.equal(code.children[0].classList.contains('ls-code-line-error'), true)

    // Input coalesces via rAF
    textarea.value = '{ trigger: "a", replacement: "$0", options: "mA" }'
    textarea.dispatch('input')
    textarea.value = '{ trigger: "b", replacement: "$1", options: "mA" }'
    textarea.dispatch('input')
    assert.equal(frameCount(), 1)
    flushFrames()
    assert.match(editor.highlight.textContent, /"b"/)
    assert.equal(code.children[0].classList.contains('ls-code-line-error'), true)

    // Programmatic sync() updates immediately without waiting for rAF
    textarea.value = '{ trigger: "c", replacement: "$2", options: "mA" }'
    editor.sync()
    assert.match(editor.highlight.textContent, /"c"/)
    editor.setErrorLine(null)
    assert.equal(code.querySelector('.ls-code-line-error'), null)

    // Scroll sync
    textarea.scrollTop = 120
    textarea.scrollLeft = 45
    textarea.dispatch('scroll')
    assert.equal(editor.highlight.scrollTop, 120)
    assert.equal(editor.highlight.scrollLeft, 45)

    editor.dispose()
  })
})

test('tokenizes 200+ full default snippet rules in a few milliseconds', () => {
  const repeatedRows = []
  while (repeatedRows.length < 220) {
    for (let i = 0; i < defaults.length && repeatedRows.length < 220; i++) {
      repeatedRows.push({
        id: `builtin:${repeatedRows.length}`,
        enabled: true,
        source: defaults[i].source,
      })
    }
  }
  const bigDocument = serializeSnippetDocument({ rows: repeatedRows })
  const start = performance.now()
  const tokens = tokenizeSnippetSource(bigDocument)
  const elapsed = performance.now() - start

  assert.equal(tokens.map(token => token.value).join(''), bigDocument)
  assert.ok(elapsed < 100, `Expected <100ms for ${repeatedRows.length} rules (${bigDocument.length} chars), got ${elapsed.toFixed(2)}ms`)
  console.log(`PERF: tokenized ${repeatedRows.length} rules (${bigDocument.length} chars, ${tokens.length} tokens) in ${elapsed.toFixed(2)}ms`)
})
