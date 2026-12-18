import type { ChangeSet, Text } from '@codemirror/state'
import { mathRegion, type MathRegion } from '../math.ts'
import { activeGroups, isMath } from '../snippets.ts'
import { activeEnvironments } from '../math-features.ts'

export type FormulaSyntax = { formula?: boolean; block?: boolean; code?: boolean; frontmatter?: boolean }
export type PreviousInput = { doc: Text; pos: number; syntax: FormulaSyntax; changes: ChangeSet }
export type CompletionContext = {
  kind: 'begin' | 'end' | 'command' | 'math'
  from: number; to: number; query: string
  region: MathRegion; groups: string[]; environments: string[]; continued: boolean
}

function closed(doc: Text, pos: number, syntax: FormulaSyntax) {
  if (syntax.code || syntax.frontmatter) return null
  const region = mathRegion(doc, pos, !!syntax.formula, !!syntax.block)
  if (region?.mode === 'display') {
    const line = doc.lineAt(region.to)
    const slashes = /\\+$/.exec(doc.sliceString(line.from, region.to))?.[0].length ?? 0
    if (slashes % 2) return null
  }
  return region
}

// Revalidate the original document rather than chaining a provisional identity.
function continueInline(doc: Text, pos: number, previous: PreviousInput): MathRegion | null {
  const { doc: old, pos: at, syntax, changes } = previous
  if (pos !== at + 1 || changes.length !== old.length || changes.newLength !== doc.length ||
    doc.length !== old.length + 1 || doc.sliceString(at, pos + 1) !== '\\$') return null
  const region = closed(old, at, syntax)
  if (region?.mode !== 'inline' || region.to !== at || old.sliceString(at, region.end) !== '$') return null
  let count = 0
  let exact = false
  changes.iterChanges((from, to, _a, _b, insert) => {
    count++
    exact = from === at && to === at && insert.toString() === '\\'
  }, true)
  if (count !== 1 || !exact || !changes.apply(old).eq(doc)) return null
  return { ...region, to: pos, end: pos + 1 }
}

export function completionContextAt(doc: Text, pos: number, syntax: FormulaSyntax,
  previous?: PreviousInput): CompletionContext | null {
  if (syntax.code || syntax.frontmatter) return null
  const continued = previous && continueInline(doc, pos, previous)
  const region = continued ?? closed(doc, pos, syntax)
  if (!region) return null
  const tex = doc.sliceString(region.from, region.to)
  const offset = pos - region.from
  const before = tex.slice(0, offset)
  const groups = activeGroups(before)
  const common = { region, groups, environments: activeEnvironments(tex, offset), continued: !!continued }
  const group = groups.at(-1)
  if (group === 'begin' || group === 'end') {
    const match = /\\(begin|end)\s*\{([A-Za-z*]*)$/.exec(before)
    if (match?.[1] === group) return { ...common, kind: group, query: match[2],
      from: pos - match[2].length, to: pos + /^[A-Za-z*]*/.exec(tex.slice(offset))![0].length }
  }
  if (!isMath(groups)) return null
  const command = /(?:^|[^\\])(?:\\\\)*\\([A-Za-z]*)$/.exec(before)
  if (!command) return { ...common, kind: 'math', from: pos, to: pos, query: '' }
  return { ...common, kind: 'command', query: command[1], from: pos - command[1].length - 1,
    to: pos + /^[A-Za-z]*/.exec(tex.slice(offset))![0].length }
}
