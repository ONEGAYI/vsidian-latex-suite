import { matchSnippet, snippetApplies, type CompiledSnippet, type Expansion, type MathMode } from '../snippets.ts'
import { defaultPreferences, type Preferences } from '../preferences.ts'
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
