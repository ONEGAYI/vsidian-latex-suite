import { bundledSnippetSources, parseSnippetSource } from './snippet-source.ts'
import type { SnippetDraft as RowEdit, SettingsSnippet } from './snippet-protocol.ts'
import { serializeSnippetDocument, type DocumentRow, type SnippetDocument } from './snippet-document.ts'
import type { DocumentFailure, RestoreScope, SettingsSaveFailure, SettingsSnippets, SnippetManagement } from './snippet-protocol.ts'

export type SourceBuffer = { source: string; version: number } & (
  { status: 'synced' | 'checking' | 'valid' } | { status: 'invalid'; issue: SettingsSaveFailure['issue'] }
)

export class SnippetDraft {
  // Incomplete row text stays here until the same declarative parser accepts it.
  readonly edits = new Map<string | null, RowEdit>()
  private temporary = new WeakMap<DocumentRow, string>()
  private sequence = 0
  private crlf = new Map<string, string>()
  private baseline: SnippetDocument
  private defaults: SnippetDocument
  document: SnippetDocument
  buffer: SourceBuffer
  baseRevision: number
  baseToken: number

  static fromSettings(state: SettingsSnippets) {
    const rows = [...state.rows, ...state.removed].flatMap(row => row.original === null ? [] :
      [{ id: row.id, source: row.original, enabled: true }])
    rows.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
    return new SnippetDraft({ rows: state.rows }, { rows }, state.revision, state.storeVersion)
  }

  constructor(document: SnippetDocument, defaults: SnippetDocument, revision: number, token: number) {
    this.baseline = this.document = document
    this.defaults = defaults
    // Browsers expose LF even for pasted Windows source. Match intact slices only;
    // parseSnippetDocument still checks every function under the trusted ID.
    for (const { source } of defaults.rows) {
      if (!source.includes('\r\n')) continue
      const { replacementCode } = bundledSnippetSources('export default [' + source + ']')[0]
      this.crlf.set(source.replaceAll('\r\n','\n'),source)
      if (replacementCode?.includes('\r\n')) this.crlf.set(replacementCode.replaceAll('\r\n','\n'),replacementCode)
    }
    this.baseRevision = revision
    this.baseToken = token
    this.buffer = { source: serializeSnippetDocument(document), version: 0, status: 'synced' }
  }

  fromTextarea(text: string) {
    for (const [lf, original] of this.crlf) text = text.replaceAll(lf, () => original)
    return text
  }

  get dirty() { return this.edits.size > 0 || this.buffer.status !== 'synced' }

  key(row: DocumentRow): string {
    if (row.id !== null) return row.id
    if (!this.temporary.has(row)) this.temporary.set(row, 'draft:' + ++this.sequence)
    return this.temporary.get(row)!
  }

  private parse(row: DocumentRow) {
    const index = this.defaults.rows.findIndex(original => row.id === original.id)
    const original = this.defaults.rows[index]
    const preserve = original ? { index, ...bundledSnippetSources('export default [' + original.source + ']')[0] } : undefined
    return parseSnippetSource(row.source, { single: true, preserve })[0].rule
  }

  // Display metadata is derived, never used as an identity or as executable code.
  items(state: SettingsSnippets): SettingsSnippet[] {
    const saved = new Map(state.rows.map(row => [row.id, row]))
    return this.document.rows.map(row => {
      const id = this.key(row)
      const known = saved.get(id)
      if (known?.source === row.source) return { ...known, enabled: row.enabled }
      const rule = this.parse(row)
      const trigger = typeof rule.trigger === 'string' ? rule.trigger : '/' + rule.trigger.pattern + '/' + rule.trigger.flags
      return { ...row, id, trigger, options: rule.options, description: rule.description ?? '',
        original: this.defaults.rows.find(original => original.id === id)?.source ?? null }
    })
  }

  project() {
    if (!this.edits.size) return this.buffer.source
    const rows = this.document.rows.map(row => {
      const patch = this.edits.get(this.key(row))
      if (!patch) return row
      const edited = { ...row, ...patch }
      if (patch.source !== undefined) this.parse(edited)
      return edited
    })
    const added = this.edits.get(null)
    if (added) {
      for (const parsed of parseSnippetSource(added.source ?? '')) {
        rows.push({ id: null, source: parsed.source, enabled: added.enabled ?? true })
      }
    }
    return serializeSnippetDocument({ rows })
  }

  get canSave() { return this.buffer.status === 'valid' }
  get base() { return { baseRevision: this.baseRevision, baseToken: this.baseToken } }

  edit(source: string) {
    this.buffer = { source, version: this.buffer.version + 1, status: 'checking' }
    return this.buffer.version
  }

  checked(version: number, result: { ok: true; document: SnippetDocument } | SettingsSaveFailure) {
    if (version !== this.buffer.version || this.buffer.status !== 'checking') return false
    if (result.ok) {
      this.document = result.document
      this.buffer = { ...this.buffer, status: 'valid' }
    } else this.buffer = { ...this.buffer, status: 'invalid', issue: result.issue }
    return true
  }

  replace(document: SnippetDocument) {
    this.buffer = { source: serializeSnippetDocument(document), version: this.buffer.version + 1,
      status: document === this.baseline ? 'synced' : 'valid' }
    this.document = document
  }

  manage(action: SnippetManagement['action'], ids: readonly string[]) {
    if (action === 'restore') return this.restore(ids)
    const targets = new Set(ids)
    this.replace({
      rows: this.document.rows.flatMap(row => {
        const id = this.key(row)
        if (!targets.has(id)) return [row]
        if (action === 'delete') return []
        const next: DocumentRow = { ...row, enabled: action === 'enable' }
        if (row.id === null) this.temporary.set(next, id)
        return [next]
      }),
    })
  }

  reset() {
    this.edits.clear()
    this.replace(this.baseline)
  }

  restore(scope: RestoreScope | readonly string[]) {
    if (scope === 'factory') return this.replace(this.defaults)
    const current = new Map(this.document.rows.map(row => [row.id, row]))
    const rows = this.defaults.rows.flatMap(row => {
      const value = scope === 'builtins' || scope.includes(row.id!) ? row : current.get(row.id)
      return value ? [value] : []
    })
    this.replace({ rows: rows.concat(this.document.rows.filter(row => !row.id || row.id.startsWith('user:'))) })
  }

  accept(result: { ok: true; state: SettingsSnippets } | DocumentFailure, version = this.buffer.version) {
    if (!result.ok || version !== this.buffer.version) return false
    this.baseRevision = result.state.revision
    this.baseToken = result.state.storeVersion
    this.baseline = { rows: result.state.rows }
    this.reset()
    return true
  }
}
