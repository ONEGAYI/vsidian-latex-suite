import type { ChangeSet, EditorState } from '@codemirror/state'
import type { Expansion, Stop } from '../snippets.ts'
import type { MathRegion } from '../math.ts'
import type { Preferences } from '../preferences.ts'
import { enlargement, scanEnvironmentPairs } from '../math-features.ts'

export function expandTemplate(template: string, from: number,
  { captures, selected, trim }: { captures?: readonly string[]; selected?: string; trim?: boolean } = {}): Expansion {
  const byIndex = new Map<number, Stop[]>()
  let insert = ''
  let offset = 0
  // Resolve captures and selection literally: their content must not become a tab stop.
  for (const token of template.matchAll(/\[\[(\d+)\]\]|\$\{VISUAL\}|\$(\d)|\$\{(\d+):([^}]*)\}/g)) {
    insert += template.slice(offset, token.index)
    if (token[1] !== undefined) {
      const group = Number(token[1]) + 1
      insert += captures && group <= captures.length ? captures[group - 1] ?? '' : token[0]
    } else if (token[0] === '${VISUAL}') {
      insert += selected ?? token[0]
    } else {
      const index = Number(token[2] ?? token[3])
      const start = insert.length
      insert += token[4] ?? ''
      const stop = { from: start, to: insert.length }
      const group = byIndex.get(index)
      if (group) group.push(stop)
      else byIndex.set(index, [stop])
    }
    offset = token.index + token[0].length
  }
  insert += template.slice(offset)
  if (trim) insert = insert.trimEnd()
  const stops = [...byIndex.entries()].sort(([a], [b]) => a - b).map(([, group]) => group.map(stop => ({
    from: Math.min(stop.from, insert.length), to: Math.min(stop.to, insert.length),
  })))
  return { from, insert, stops }
}

// Never parse the expanded text a second time: selection and capture contents are literal.
export function fillPreview({ insert, stops }: Expansion): string {
  const holes = stops.flatMap((group, index) => {
    const value = group.find(stop => stop.to > stop.from)
    const fill = value ? insert.slice(value.from, value.to) : '\\square'
    if (index > 0 && index === stops.length - 1 && group.length === 1 && group[0].from === insert.length) return []
    return group.filter(stop => stop.from === stop.to).map(stop => ({ at: stop.from, fill }))
  })
  let text = insert
  for (const { at, fill } of holes.sort((a, b) => b.at - a.at)) {
    const separator = /\\[A-Za-z]+$/.test(fill) && /[A-Za-z]/.test(text.charAt(at)) ? '{}' : ''
    text = text.slice(0, at) + fill + separator + text.slice(at)
  }
  return text
}

export type MatrixBoundary = Stop & { index: number; exit: number }
export type Session = { stops: Stop[][]; index: number; matrices?: MatrixBoundary[] }

export function matrixBody(session: Pick<Session, 'matrices' | 'index'> | null, pos: number) {
  return !!session?.matrices?.some(m => m.index === session.index && m.from <= pos && pos <= m.to)
}

export function mapMatrices(session: Session, changes: ChangeSet) {
  return session.matrices?.map(m => ({ ...m, from: changes.mapPos(m.from, -1),
    to: changes.mapPos(m.to, 1), exit: changes.mapPos(m.exit, 1) })) ?? []
}

export type ExpansionPlan = {
  session: Session | null
  selectFirst: boolean
  enlarged: boolean
  from: number
  to: number
  changes: ChangeSet
  stops: Stop[][]
  anchor: number
  preview: string
}

export function prepareExpansion({ state, ChangeSet: changesFactory, base, to, result, region, prefs, parent }: {
  state: EditorState; ChangeSet: typeof ChangeSet; base: number; to: number; result: Expansion
  region?: MathRegion | null; prefs: Preferences; parent?: Session | null
}): ExpansionPlan {
  const from = base + result.from
  const end = from + result.insert.length
  let changes = state.changes({ from, to, insert: result.insert })
  const expanded = region && prefs.enlarge && result.insert.includes('\\') ? changes.apply(state.doc) : null
  const nextFrom = region ? changes.mapPos(region.from, -1) : 0
  const enlarged = expanded && region ? enlargement(expanded.sliceString(nextFrom, changes.mapPos(region.to, 1)), prefs) : []
  const sizing = expanded && enlarged.length ? changesFactory.of(enlarged.map(edit => ({
    ...edit, from: edit.from + nextFrom, to: edit.to + nextFrom,
  })), expanded.length) : null
  if (sizing) changes = changes.compose(sizing)
  const afterSizing = (at: number) => sizing ? sizing.mapPos(at, 1) : at
  const retained = parent && result.stops.length ? parent.stops.slice(parent.index + 1).map(group =>
    group.map(stop => ({ from: changes.mapPos(stop.from, 1), to: changes.mapPos(stop.to, 1) })),
  ) : []
  const stops = result.stops.map(group => group.map(stop => ({ from: afterSizing(from + stop.from), to: afterSizing(from + stop.to) })))
  const selectFirst = stops.length > 0
  const matrices: MatrixBoundary[] = []
  if (selectFirst && prefs.matrix && result.insert.includes('\\begin')) {
    for (const pair of scanEnvironmentPairs(result.insert)) {
      if (!prefs.matrixEnvs.split(',').some(name => name.trim() === pair.name)) continue
      const index = result.stops.findIndex(group => group.some(s => s.from >= pair.from && s.to <= pair.close))
      if (index >= 0) matrices.push({ index, from: afterSizing(from + pair.from), to: afterSizing(from + pair.close),
        exit: afterSizing(from + pair.to) })
    }
  }
  if (parent) {
    if (!selectFirst) {
      stops.push(...parent.stops.map(group => group.map(stop => ({
        from: changes.mapPos(stop.from, -1), to: changes.mapPos(stop.to, 1),
      }))))
    }
    for (const m of mapMatrices(parent, changes)) {
      if (!selectFirst) matrices.push(m)
      else if (m.index >= parent.index) matrices.push({ ...m, index: result.stops.length - 1 + m.index - parent.index })
    }
  }
  stops.push(...retained)
  const session = stops.length ? { stops, matrices, index: selectFirst ? 0 : parent!.index } : null
  return { from, to, changes, stops, session, selectFirst, enlarged: !!sizing, anchor: afterSizing(end), preview: fillPreview(result) }
}
