import type { Text } from '@codemirror/state'
import { scanEnvironmentPairs } from '../math-features.ts'
import { completionCatalog, type CatalogItem } from './catalog.ts'
import type { CompletionContext } from './context.ts'
import { expandTemplate } from './plan.ts'
import { rank } from './rank.ts'

export const environments = completionCatalog.filter(item => item.kind === 'environment')

export function environmentItems(ctx: CompletionContext) {
  const items = rank(environments, ctx.query)
  if (ctx.kind !== 'end') return items
  const stack = [...ctx.environments].reverse()
  const position = (item: CatalogItem) => stack.includes(item.name) ? stack.indexOf(item.name) : Infinity
  return items.sort((a, b) => position(a) - position(b))
}

export function environmentExpansion(doc: Text, ctx: CompletionContext, name: string, table: boolean) {
  const item = environments.find(item => item.name === name)!
  const partial = ctx.kind === 'begin' || ctx.kind === 'end'
  // A following } may belong to the numerator, not the unfinished environment name.
  let to = ctx.to
  if (partial && doc.sliceString(to, to + 1) === '}') {
    let depth = ctx.groups.length
    for (const [token] of doc.sliceString(to, ctx.region.to).matchAll(/\\.|%[^\n]*|[{}]/g)) {
      if (token === '{') depth++
      if (token === '}' && --depth === 0) { to++; break }
    }
  }
  const head = name + '}'
  const before = doc.sliceString(ctx.region.from, ctx.from)
  const tail = doc.sliceString(to, ctx.region.to)
  if (ctx.kind === 'end') return { result: expandTemplate(head, ctx.from), to }
  const single = table || ctx.region.mode === 'inline'
  const indent = /^[ \t]*(?:>[ \t]*)*/.exec(doc.lineAt(ctx.from).text)![0]
  let template = single ? item.inlineTemplate! : item.template.replaceAll('\n', '\n' + indent)
  if (partial) {
    template = template.slice('\\begin{'.length)
    const start = before.length + head.length
    if (scanEnvironmentPairs(before + head + tail).some(pair => pair.from === start && pair.name === name)) {
      const args = /^\{\$\{0:[^}]+\}\}/.exec(template.slice(head.length))
      template = head + (args && !tail.startsWith('{') ? args[0] + '$1' : '')
    }
  }
  const prefix = partial ? /\\begin\s*\{$/.exec(before)![0] : ''
  return { result: expandTemplate(prefix + template, ctx.from - prefix.length), to }
}
