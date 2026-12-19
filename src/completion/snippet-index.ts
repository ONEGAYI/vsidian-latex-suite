import { matchSnippet, snippetApplies, type CompiledSnippet, type Expansion, type MathMode } from '../snippets.ts'
import { defaultPreferences, type Preferences } from '../preferences.ts'
import { cmd_symbols, greek, map_super, not_remap } from '../upstream/conceal_maps.ts'
import { expandTemplate } from './plan.ts'

export type Availability = 'insertable' | 'requires-selection' | 'requires-match' | 'context-mismatch'
export type ShortcutIndex = ReadonlyMap<string, readonly string[]>
export type SnippetContext = {
  mode: MathMode | 'text' | 'codeMath'
  groups: readonly string[]
  selected: string
  before: string
  after: string
}
export type IndexedSnippet = CompiledSnippet & { name: string; availability: Availability; expansion?: Expansion }

function resolve(rule: CompiledSnippet, ctx: SnippetContext, prefs: Preferences,
  variables: Readonly<Record<string, string>>): Pick<IndexedSnippet, 'availability' | 'expansion'> {
  if (!snippetApplies(rule, ctx.mode, ctx.groups)) return { availability: 'context-mismatch' }
  const { before, after, mode, groups, selected } = ctx
  if (rule.visual && !selected) return { availability: 'requires-selection' }
  if (rule.trigger instanceof RegExp || typeof rule.replacement === 'function') {
    const expansion = matchSnippet([rule], prefs, variables, before, after, mode, rule.options.includes('A') ? 'auto' : 'tab', groups)
    return expansion ? { availability: 'insertable', expansion } : { availability: 'requires-match' }
  }
  if (rule.options.includes('w')) {
    const delimiters = prefs.wordDelimiters.replace('\\n', '\n')
    if (!delimiters.includes(before.slice(-1)) || !delimiters.includes(after.charAt(0))) return { availability: 'context-mismatch' }
  }
  const expansion = expandTemplate(rule.replacement, before.length, { selected, trim: mode === 'inline' && prefs.trimInline })
  return { availability: 'insertable', expansion }
}

function primaryCommand(text: string, trigger: string) {
  const env = /^\\begin\{([A-Za-z]+\*?)\}/.exec(text)
  if (env && text.endsWith('\\end{' + env[1] + '}')) return env[1]
  const main = /^\\([A-Za-z]+)(?=$|[{\s_^$])/.exec(text)
  if (!main || main[1] === 'begin' || main[1] === 'end' || main[0] === trigger) return
  let depth = 0
  for (const [token] of text.slice(main[0].length).matchAll(/\\(?:[a-z]+|.)|[{}]/gi)) {
    if (token === '{') depth++
    else if (token === '}') depth--
    else if (!depth) return
  }
  if (!depth) return main[1]
}

// Only enumerate finite, unambiguous triggers like ([pbBvV]mat) or (matrix|cases).
function shortcutTriggers(item: IndexedSnippet): string[] {
  if (item.visual || item.options.includes('U') || typeof item.replacement !== 'string' ||
    item.availability === 'context-mismatch') return []
  if (typeof item.trigger === 'string') return /^\S+$/.test(item.trigger) ? [item.trigger] : []
  if (item.trigger.flags || item.options.includes('w')) return []
  const pattern = item.trigger.source.slice(3, -2)
  const choices = /^\(([a-z]+(?:\|[a-z]+)*)\)$/i.exec(pattern)
  if (choices) return choices[1].split('|')
  const prefix = /^\(\[([a-z]+)\]([a-z]+)\)$/i.exec(pattern)
  return prefix ? [...prefix[1]].map(letter => letter + prefix[2]) : []
}

export function buildSnippetIndex(rules: readonly CompiledSnippet[], context: SnippetContext, revision: number,
  prefs: Preferences = defaultPreferences, variables: Readonly<Record<string, string>> = {}):
  { revision: number; items: IndexedSnippet[]; shortcuts: ShortcutIndex } {
  const shortcuts = new Map<string, string[]>()
  const items = rules.map(rule => {
    const item = { ...rule, name: rule.trigger.toString(), ...resolve(rule, context, prefs, variables) }
    for (const trigger of shortcutTriggers(item)) {
      const text = typeof rule.replacement === 'string' ? rule.replacement.trim() : ''
      const key = primaryCommand(rule.trigger instanceof RegExp ? text.replaceAll('[[0]]', trigger) : text, trigger)
      if (!key) continue
      const triggers = shortcuts.get(key) ?? []
      if (!triggers.includes(trigger)) triggers.push(trigger)
      shortcuts.set(key, triggers)
    }
    return item
  })
  return { revision, items, shortcuts }
}

const blackboardGlyphs: Readonly<Record<string, string>> = {
  C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ',
}
const calligraphicGlyphs: Readonly<Record<string, string>> = {
  B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ',
}

function singleGlyph(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed || Array.from(trimmed).length !== 1) return undefined
  return trimmed
}

export function deriveSnippetIcon(entry: Pick<IndexedSnippet, 'trigger' | 'replacement' | 'visual'>): string {
  if (entry.visual) return '⬚'
  if (entry.trigger instanceof RegExp || typeof entry.replacement !== 'string') return '.*'
  const text = entry.replacement.trim()
  if (!text) return '◇'

  const exactCmd = /^\\([A-Za-z]+)$/.exec(text)
  if (exactCmd) {
    return singleGlyph(greek[exactCmd[1]] ?? cmd_symbols[exactCmd[1]]) ?? 'ƒ'
  }
  const notCmd = /^\\not\s*\\([A-Za-z]+)$/.exec(text)
  if (notCmd) {
    return singleGlyph(not_remap[notCmd[1]]) ?? '≠'
  }
  const fontMatch = /^\\(mathbb|mathcal)\{([A-Z])\}$/.exec(text)
  if (fontMatch) {
    const table = fontMatch[1] === 'mathbb' ? blackboardGlyphs : calligraphicGlyphs
    if (table[fontMatch[2]]) return table[fontMatch[2]]
  }
  if (/^\\begin\{/.test(text)) return '⊞'
  const superMatch = /^\^\{?([^{}\s$])\}?$/.exec(text)
  if (superMatch && map_super[superMatch[1]]) return map_super[superMatch[1]]
  const superCmd = /^\^\{?\\([A-Za-z]+)\}?$/.exec(text)
  if (superCmd) {
    const mapped = singleGlyph(greek[superCmd[1]] ?? cmd_symbols[superCmd[1]])
    if (mapped) return mapped
  }
  if (text === '^{-1}') return '⁻¹'
  if (/^\\frac\b/.test(text)) return text.includes('\\partial') ? '∂' : '/'

  const leadCmd = /^\\([A-Za-z]+)(?=$|[\s{_^$])/.exec(text)
  if (leadCmd) {
    const mapped = singleGlyph(greek[leadCmd[1]] ?? cmd_symbols[leadCmd[1]])
    if (mapped) return mapped
  }
  const pairLead = /^([({[|])(?:\$\d|\$\{\d+:|[^a-zA-Z0-9\\])/.exec(text)
  if (pairLead) return pairLead[1]
  if (/\$(?:\d|\{\d+:|VISUAL\})/.test(text)) return '◇'
  if (Array.from(text).length <= 2 && !text.includes('\\')) return text
  return 'ƒ'
}

const originOrder: Readonly<Record<IndexedSnippet['origin'], number>> = { custom: 0, linked: 1, builtin: 2 }
const featuredTriggers = [
  'dint', 'par', '\\sum', '\\int', '@a', 'sq', 'lim', '\\prod', 'prod', 'sum',
  'ddt', 'tayl', 'pmod', 'sr', 'cb', 'rd', 'oinf', 'infi', 'iint', 'oint',
]

function emptyQueryBucket(item: IndexedSnippet): number {
  if (item.trigger instanceof RegExp) return 5
  const name = item.name.trim()
  if (name.length === 1 && !/[A-Za-z0-9]/.test(name)) return 4
  const hasDesc = Boolean(item.description?.trim())
  if (!/[A-Za-z0-9]/.test(name) && !hasDesc && name.length <= 3) return 3
  if (item.origin === 'builtin' && featuredTriggers.includes(name)) return 0
  if (hasDesc) return 1
  return 2
}

export function compareEmptyQuerySnippets(a: IndexedSnippet, b: IndexedSnippet): number {
  const originDiff = originOrder[a.origin] - originOrder[b.origin]
  if (originDiff) return originDiff
  const availDiff = Number(!!b.expansion) - Number(!!a.expansion)
  if (availDiff) return availDiff
  const bucketA = emptyQueryBucket(a)
  const bucketB = emptyQueryBucket(b)
  if (bucketA !== bucketB) return bucketA - bucketB
  if (bucketA === 0) {
    return featuredTriggers.indexOf(a.name.trim()) - featuredTriggers.indexOf(b.name.trim())
  }
  if (a.trigger instanceof RegExp && b.trigger instanceof RegExp) {
    const descDiff = Number(Boolean(b.description?.trim())) - Number(Boolean(a.description?.trim()))
    if (descDiff) return descDiff
  }
  return a.name.length - b.name.length || a.name.localeCompare(b.name)
}
