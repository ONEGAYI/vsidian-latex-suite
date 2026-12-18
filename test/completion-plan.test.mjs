import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text, ChangeSet } from '@codemirror/state'
import { completionContextAt } from '../src/completion/context.ts'
import { scanEnvironmentPairs, activeEnvironments } from '../src/math-features.ts'
import { prepareExpansion, fillPreview, expandTemplate } from '../src/completion/plan.ts'
import { defaultPreferences } from '../src/preferences.ts'

const at = (text, syntax={formula:true}, previous) => {
  const pos = text.indexOf('¦')
  const doc = Text.of(text.replace('¦','').split('\n'))
  return completionContextAt(doc,pos,syntax,previous)
}
test('only closed formulas allow completion; innermost begin/end overrides suppressed groups', () => {
  assert.equal(at('text¦'),null)
  assert.equal(at('$x¦'),null)
  assert.equal(at('$$\nx¦\n',{block:true}),null)
  assert.equal(at('$$\nx¦\n$$',{block:true}).region.mode,'display')
  assert.equal(at('~~~math\n$x¦$\n~~~',{formula:true,code:true}),null)
  assert.equal(at('$\\text{x¦}$'),null)
  assert.equal(at('$\\tag{a¦}$'),null)
  assert.equal(at('$\\begin{x{a¦}}$'),null)
  const ctx = at('$\\tag{\\begin{pm¦at}}$')
  assert.equal(ctx.kind,'begin')
  assert.equal(ctx.query,'pm')
  assert.equal(ctx.to-ctx.from,4)
  assert.equal(at('$\\begin{matrix}x\\end{ma¦}$').kind,'end')
  const cmd = at('Hi $x\\alp¦ha$')
  assert.equal(cmd.query,'alp')
  assert.equal(cmd.from,5)
  assert.equal(cmd.to,11)
})

test('single slash continues a previously verified inline end only for one exact insertion', () => {
  const old = Text.of(['$x$'])
  const previous = {doc:old,pos:2,syntax:{formula:true},changes:ChangeSet.of({from:2,insert:'\\'},3)}
  assert.equal(at('$x\\¦$',{}),null)
  assert.equal(at('$x\\¦$',{},previous).continued,true)
  for (const bad of [{...previous,syntax:{}},{...previous,pos:1},{...previous,changes:ChangeSet.of({from:0,insert:'\\'},3)}]) {
    assert.equal(at('$x\\¦$',{},bad),null)
  }
  for (const text of ['$x\\¦','$y\\¦$','$x\\a¦$','$x\\¦$extra']) assert.equal(at(text,{},previous),null)
  assert.equal(at('$x\\a¦$',{formula:true}).continued,false)
})

test('environment scan tracks nested openers, ignores comments and escaped begin', () => {
  const prefix = '\\begin{align*}% \\end{align*}\n\\\\begin{fake}\\begin{matrix}'
  const tex = prefix + 'x\\end{matrix}\\end{align*}'
  assert.deepEqual(scanEnvironmentPairs(tex).map(x=>x.name),['matrix','align*'])
  assert.deepEqual(activeEnvironments(tex,prefix.length),['align*','matrix'])
  assert.deepEqual(activeEnvironments(prefix,prefix.length),['align*','matrix'])
  assert.deepEqual(activeEnvironments(tex,tex.length),[])
})

test('plans map full-document ranges, sized delimiters, child and parent stops', () => {
  const state = EditorState.create({doc:'ab $(qq)+z$'})
  const result = expandTemplate('\\frac{$0}{$1}$2',1)
  const plan = prepareExpansion({state,ChangeSet,base:4,to:7,result,region:{from:4,to:10,end:11,mode:'inline'},
    prefs:defaultPreferences,parent:{index:0,stops:[[{from:5,to:7}],[{from:9,to:10}]]}})
  const text = plan.changes.apply(state.doc).toString()
  assert.equal(text,'ab $\\left( \\frac{}{} \\right)+z$')
  assert.equal(plan.from,5)
  assert.equal(plan.to,7)
  assert.equal(plan.stops[0][0].from,text.indexOf('{}')+1)
  assert.equal(plan.stops.at(-1)[0].from,text.indexOf('z'))
  assert.equal(plan.stops.length,4)
  assert.equal(plan.preview,'\\frac{\\square}{\\square}')
})

test('preview fills real holes only, keeping defaults, repeated groups, captures and visual literal', () => {
  const dollar = '$'
  const result = expandTemplate('[[0]]+' + dollar + '{VISUAL}+' + dollar + '{0:abc}+$0+$1$2',0,
    {captures:['$0'],selected:'$1'})
  assert.equal(result.insert,'$0+$1+abc++')
  assert.equal(fillPreview(result),'$0+$1+abc+abc+\\square')
  assert.equal(fillPreview(expandTemplate('$0',0)),'\\square')
  assert.equal(fillPreview(expandTemplate('\\sqrt{$0}$1',0)),'\\sqrt{\\square}')
})

test('escaped display dollars are not closers; a later equation cannot swallow an inline transition', () => {
  assert.equal(at('$$\na¦\n\\$$',{block:true}),null)
  const previous = {doc:Text.of(['$x$ and $y$']),pos:2,syntax:{formula:true},changes:ChangeSet.of({from:2,insert:'\\'},11)}
  const ctx = at('$x\\¦$ and $y$',{formula:true},previous)
  assert.equal(ctx.region.to,3)
  assert.equal(ctx.continued,true)
})

test('empty preview boxes do not fuse with following control-word letters', () => {
  assert.equal(fillPreview(expandTemplate('$0x+$0y$1',0)),'\\square{}x+\\square{}y')
})
