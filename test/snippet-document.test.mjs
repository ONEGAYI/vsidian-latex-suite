import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { bundledSnippetSources } from '../src/snippet-source.ts'
import { defaultId } from '../src/snippet-rules.ts'
import { serializeSnippetDocument, parseSnippetDocument, diffSnippetDocument } from '../src/snippet-document.ts'
import { SnippetDraft } from '../src/snippet-draft.ts'

const sources = bundledSnippetSources(await readFile(new URL('../src/upstream/default_snippets.js', import.meta.url), 'utf8'))
const originals = new Map(sources.map((s, index) => [defaultId(index), { ...s, index }]))
const rows = sources.map(({ source }, i) => ({ id: defaultId(i), enabled: true, source }))
const bare = '{trigger:"qq",replacement:"x",options:"m"}'
const parse = source => parseSnippetDocument(source, originals, {})
const full = { rows }

test('whole document round trips arbitrary subsets, disabled rules and exact protected source', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const subset = rows.filter((_, i) => (i + seed) % 7).map((r, i) => ({ ...r, enabled: !!((i + seed) % 3) }))
    subset.push({ id: 'user:local', enabled: true, source: bare })
    const doc = { rows: subset }
    const text = serializeSnippetDocument(doc)
    assert.deepEqual(parse(text), doc)
    assert.equal(diffSnippetDocument(doc, parse(text)).modified, 0)
  }
  assert.deepEqual(parse(serializeSnippetDocument(full)), full)
  assert.equal(parse(serializeSnippetDocument({ rows: [{ ...rows[0], source: 'export default [' + bare + '];' }] })).rows[0].source, bare)
})

test('bare community rules can coexist with envelopes, without claiming an identity', () => {
  const doc = parse('[' + bare + ', { id:"user:abc", enabled:false, rule:' + bare + '}]')
  assert.deepEqual(doc.rows[0], { source: bare, id: null, enabled: true })
  assert.deepEqual(parse(bare).rows, [doc.rows[0]])
  assert.deepEqual(diffSnippetDocument({ rows: [rows[0], { ...rows[1], id:'user:old' }] }, doc),
    { added: 2, modified: 0, disabled: 1, removedBuiltins: 1, deletedCustom: 1 })
})

test('rejects duplicate, linked or forged ids, executable code and transplanted functions', () => {
  const fn = [...originals.values()].find(s => s.replacementCode)
  const envelope = (id, rule = bare) => '{id:"' + id + '", enabled:true, rule:' + rule + '}'
  for (const source of ['[' + envelope('user:a') + ',' + envelope('user:a') + ']', envelope('builtin:fake'),
    envelope('user:linked:0'), envelope('user:a', fn.source), envelope(defaultId(0), fn.source),
    envelope(defaultId(fn.index), fn.source.replace(fn.replacementCode, '() => 42')),
    fn.source, bare.replace('"x"', 'run()'), envelope('user:a').replace('true', 'run()'), '[...run()]']) {
    assert.throws(() => parse(source), err => !!err.issue)
  }
})

test('diagnostics use full document coordinates for same-line and multiline errors', () => {
  for (const gap of [' ', '\n     ']) {
    const text = '[\n  {id:"user:a",enabled:true,rule: {' + gap + 'trigger:"q",replacement:"x",options:"!"}}]'
    const lines = text.split('\n')
    assert.throws(() => parse(text), ({ issue }) => issue.code === 'options' && issue.line === lines.length
      && issue.column === lines.at(-1).indexOf('"!"') + 1)
  }
})

test('draft guards late validation, dirty conflicts, individual and global resets', () => {
  const base = { rows: [rows[0], { id: 'user:x', source: bare, enabled: true }] }
  const draft = new SnippetDraft(base, full, 7, 2)
  assert.equal(draft.buffer.status, 'synced')
  const v = draft.edit('broken')
  assert.equal(draft.buffer.status, 'checking')
  const next = draft.edit('[]')
  assert.equal(draft.checked(v, { ok:false, issue:{code:'syntax'} }), false)
  draft.checked(next, { ok:true, document:{ rows:[] } })
  assert.equal(draft.buffer.status, 'valid')
  assert.equal(draft.document.rows.length, 0)
  draft.restore([rows[1].id])
  assert.deepEqual(draft.document.rows, [rows[1]])
  draft.reset()
  draft.restore('builtins')
  assert.equal(draft.document.rows.length, rows.length + 1)
  draft.restore('factory')
  assert.deepEqual(draft.document, full)
  const bad = draft.edit('[')
  draft.checked(bad, {ok:false, issue:{code:'syntax'}})
  assert.equal(draft.buffer.status, 'invalid')
  assert.equal(draft.canSave, false)
  assert.equal(draft.accept({ok:false, issue:{code:'conflict'}}), false)
  assert.equal(draft.buffer.source, '[')
  draft.reset()
  assert.deepEqual(draft.document, base)
  assert.equal(draft.baseToken, 2)
})

test('late save responses do not replace edits made while the request was in flight', () => {
  const state = {rows: [{...rows[0], original:rows[0].source}], removed: [{...rows[1],original:rows[1].source}],revision:3,storeVersion:6}
  const draft = SnippetDraft.fromSettings(state)
  draft.restore([rows[1].id])
  const saving = draft.buffer.version
  draft.edit('newer')
  assert.equal(draft.accept({ok:true,state},saving),false)
  assert.equal(draft.buffer.source,'newer')
  assert.deepEqual(draft.base,{baseRevision:3,baseToken:6})
  draft.reset()
  assert.equal(draft.accept({ok:true,state:{...state,revision:4,storeVersion:7}},draft.buffer.version),true)
  assert.equal(draft.baseToken,7)
  assert.equal(draft.canSave,false)
})

test('item projection preserves protected snippets and assigns no persistent IDs to pending community rules', () => {
  const model = new SnippetDraft(full, full, 1, 2)
  model.edits.set(rows[0].id, {enabled:false})
  model.edits.set(null, {source:'[' + bare + ',' + bare + ']'})
  const doc = parse(model.project())
  assert.equal(doc.rows[0].enabled,false)
  assert.deepEqual(doc.rows.slice(-2).map(row=>row.id),[null,null])
  assert.equal(model.document.rows.length,rows.length)
  model.edits.set(null,{source:'[]'})
  assert.throws(()=>model.project())
  model.edits.set(rows[1].id,{source:'['+bare+','+bare+']'})
  model.edits.delete(null)
  assert.throws(()=>model.project(),err=>err.issue.code==='single')
  model.reset()
  assert.equal(model.edits.size,0)
})

test('textarea LF normalization preserves original CRLF functions without authorizing code edits', () => {
  const original = [...originals.values()].find(o=>o.replacementCode)
  const source = original.source.replace(/\r?\n/g,'\r\n')
  const id = defaultId(original.index)
  const doc = {rows:[{id, enabled:true, source}]}
  const draft = new SnippetDraft(doc,doc,1,1)
  const lf = draft.buffer.source.replaceAll('\r\n','\n')
  assert.equal(draft.fromTextarea(lf),draft.buffer.source)
  const changed = lf.replace('enabled: true','enabled: false')
  const trusted = new Map([[id,{...original,source,replacementCode:original.replacementCode.replace(/\r?\n/g,'\r\n')}]])
  assert.equal(parseSnippetDocument(draft.fromTextarea(changed),trusted).rows[0].source,source)
  const modified = changed.replace(original.replacementCode.replaceAll('\r\n','\n'),'()=>true')
  assert.throws(()=>parseSnippetDocument(draft.fromTextarea(modified),trusted),err=>err.issue.code==='function')
})

test('staged bulk enable/disable preserves temporary identity and pending edits for unsaved bare rules', () => {
  const draft = new SnippetDraft(full, full, 1, 2)
  const originalBare = '{trigger:"draftBulk",replacement:"original",options:"mA"}'
  const editedBare = '{trigger:"draftBulk",replacement:"edited",options:"mA"}'
  const docWithBare = parse(draft.buffer.source.replace(/\]\s*$/, '  ' + originalBare + ',\n]'))
  const v = draft.edit(draft.buffer.source.replace(/\]\s*$/, '  ' + originalBare + ',\n]'))
  assert.equal(draft.checked(v, { ok: true, document: docWithBare }), true)
  const unsavedRow = draft.document.rows.at(-1)
  assert.equal(unsavedRow.id, null)
  const tempId = draft.key(unsavedRow)
  draft.edits.set(tempId, { source: editedBare })

  draft.manage('disable', [tempId])
  const afterDisable = draft.document.rows.at(-1)
  assert.equal(afterDisable.id, null)
  assert.equal(afterDisable.enabled, false)
  assert.equal(draft.key(afterDisable), tempId)
  const projectedDisabled = parse(draft.project()).rows.at(-1)
  assert.equal(projectedDisabled.enabled, false)
  assert.match(projectedDisabled.source, /"edited"/)

  draft.manage('enable', [tempId])
  const afterEnable = draft.document.rows.at(-1)
  assert.equal(afterEnable.enabled, true)
  assert.equal(draft.key(afterEnable), tempId)
  const projectedEnabled = parse(draft.project()).rows.at(-1)
  assert.equal(projectedEnabled.enabled, true)
  assert.match(projectedEnabled.source, /"edited"/)
})
