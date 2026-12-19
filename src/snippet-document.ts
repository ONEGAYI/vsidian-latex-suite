import { fieldsOf, parseSnippetSource, readExpressions, SnippetSourceError, type BundledSource } from './snippet-source.ts'

export type DocumentRow = { id: string | null; enabled: boolean; source: string }
export type SnippetDocument = { rows: readonly DocumentRow[] }
type Originals = ReadonlyMap<string, BundledSource & { index: number }>

// Old single-row saves can include export default, a singleton array or a trailing semicolon.
function ruleSlice(source: string): string {
  const expression = readExpressions(source)
  const rule = expression.type === 'ArrayExpression' ? expression.elements[0] : expression
  if (rule?.type !== 'ObjectExpression') throw new SnippetSourceError('format', expression)
  return source.slice(rule.start, rule.end)
}

export function serializeSnippetDocument({ rows }: SnippetDocument): string {
  const lines = ['[']
  for (const builtin of [true, false]) {
    lines.push(builtin ? '  // 内置预设 · Built-in snippets' : '  // 本地自定义 · Local snippets')
    for (const { id, enabled, source } of rows) {
      if (id?.startsWith('user:linked:') || !!id?.startsWith('builtin:') !== builtin) continue
      lines.push('  { id: ' + JSON.stringify(id) + ', enabled: ' + enabled + ', rule: ' + ruleSlice(source) + ' },')
    }
  }
  return [...lines, ']'].join('\n')
}

export function parseSnippetDocument(source: string, originals: Originals,
  variables: Readonly<Record<string, string>> = {}): SnippetDocument {
  const root = readExpressions(source)
  const seen = new Set<string>()
  const items = root.type === 'ArrayExpression' ? root.elements : [root]
  const rows = items.map(item => {
    if (!item || item.type !== 'ObjectExpression') throw new SnippetSourceError('format', item ?? root)
    let id: string | null = null
    let enabled = true
    let rule = item
    const envelope = item.properties.some(p => p.type === 'Property' &&
      (p.key.type === 'Identifier' ? p.key.name === 'rule' : p.key.type === 'Literal' && p.key.value === 'rule'))
    if (envelope) {
      const fields = fieldsOf(item, ['id', 'enabled', 'rule'])
      const identity = fields.get('id')
      const flag = fields.get('enabled')
      const body = fields.get('rule')
      if (identity?.type !== 'Literal' || !(identity.value === null || typeof identity.value === 'string')) {
        throw new SnippetSourceError('field', identity ?? item, 'id')
      }
      id = identity.value
      if (id !== null) {
        if (seen.has(id) || (!originals.has(id) && (!/^user:.+/.test(id) || id.startsWith('user:linked:')))) {
          throw new SnippetSourceError('field', identity, 'id')
        }
        seen.add(id)
      }
      if (flag?.type !== 'Literal' || typeof flag.value !== 'boolean') throw new SnippetSourceError('field', flag ?? item, 'enabled')
      enabled = flag.value
      if (body?.type !== 'ObjectExpression') throw new SnippetSourceError('format', body ?? item)
      rule = body
    }
    const ruleSource = source.slice(rule.start, rule.end)
    try {
      parseSnippetSource(ruleSource, { preserve: id === null ? undefined : originals.get(id), single: true,
        variables: enabled ? variables : undefined })
    } catch (error) {
      if (error instanceof SnippetSourceError && rule.loc && error.issue.line) {
        const issue = error.issue
        if (issue.line === 1 && issue.column) issue.column += rule.loc.start.column
        issue.line = error.issue.line + rule.loc.start.line - 1
      }
      throw error
    }
    return { id, enabled, source: ruleSource }
  })
  return { rows }
}

export function diffSnippetDocument(before: SnippetDocument, after: SnippetDocument) {
  const remaining = new Map(before.rows.map(row => [row.id, row]))
  const diff = { added: 0, modified: 0, disabled: 0, removedBuiltins: 0, deletedCustom: 0 }
  for (const row of after.rows) {
    const old = row.id === null ? undefined : remaining.get(row.id)
    if (!old) diff.added++
    else if (ruleSlice(old.source) !== ruleSlice(row.source) || (!old.enabled && row.enabled)) diff.modified++
    if (!row.enabled && old?.enabled !== false) diff.disabled++
    remaining.delete(row.id)
  }
  for (const id of remaining.keys()) {
    if (id?.startsWith('builtin:')) diff.removedBuiltins++
    else diff.deletedCustom++
  }
  return diff
}

export type DocumentDiff = ReturnType<typeof diffSnippetDocument>
