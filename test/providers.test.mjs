import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, ChangeSet } from '@codemirror/state'
import { createCoordinator } from '../src/completion/coordinator.ts'
import { registerCompletions } from '../src/completion/command-provider.ts'
import { environmentExpansion } from '../src/completion/environment-provider.ts'
import { previewMarkup, MathCache } from '../src/completion/preview.ts'
import { prepareExpansion, matrixBody } from '../src/completion/plan.ts'
import { defaultPreferences } from '../src/preferences.ts'
import { compileEffectiveSnippets } from '../src/snippets.ts'
import { completionContextAt } from '../src/completion/context.ts'

test('ownership is per-view; stale abort cannot reveal a tooltip between providers', () => {
  const frames = [], events = []
  const owner = createCoordinator(v=>events.push(v), f=>frames.push(f))
  const a = {}, b = {}, first = new AbortController(), second = new AbortController()
  owner.claim(a,first.signal)
  assert.equal(owner.active(b),false)
  first.abort()
  owner.claim(a,second.signal)
  frames.shift()()
  assert.ok(owner.active(a))
  second.abort()
  frames.shift()()
  assert.equal(owner.active(a),false)
  assert.deepEqual(events,[a,a,a])
})

function fixture(marked, prefs = defaultPreferences, zh = true, patches = []) {
  const pos = marked.indexOf('¦')
  const state = EditorState.create({doc:marked.replace('¦',''),selection:{anchor:pos}})
  const view = {state}
  const specs = {}, layouts = {}, renders = {}, handlers = {}
  const register = fn => ({register(...args){fn(...args);return {ok:true}}})
  const sdk = {cm6:{state:{ChangeSet}},locale:{get:()=>zh?'zh-cn':'en'},
    suggestions:register(s=>specs[s.id]=s),commands:register((s,fn)=>handlers[s.id]=fn),
    experimental:{suggestionLayout:register((id,l)=>layouts[id]=l),
      suggestionRender:register((id,slot,fn)=>renders[id]=fn),suggestionCell:register(()=>{})}}
  const target = {info:{instanceId:'v',targetDocUri:'doc',editable:true},editor:{getSnapshot:()=>({ok:true,snapshot:{revision:5}})}}
  const base = {head:pos,anchor:pos,instanceId:'v',revision:5,docUri:'doc',selectionText:'',containers:[],cause:'input'}
  const config = {preferences:prefs,variables:{},revision:2,rules:compileEffectiveSnippets(patches,prefs)}
  const applied = [], claims = []
  const sessions = registerCompletions(sdk,{view:id=>id==='v'?view:null,config:()=>config,context:()=>completionContextAt(state.doc,pos,{formula:true}),
    parent:()=>null,apply:(v,plan)=>applied.push(plan),owner:{claim:v=>claims.push(v)}})
  function query(id,filter,query) {
    const spec = specs[id]
    const context = {...base,...spec.trigger(base)}
    if(query!==undefined) context.query=query
    const sessionSignal = new AbortController().signal
    const items = spec.query(context,{sessionSignal,signal:new AbortController().signal,filter})
    const event = {context,item:items[0],filter,key:'Enter'}
    return {items,event,session:sessions.get(sessionSignal),accept:()=>spec.onAccept(event)}
  }
  return {specs,layouts,query,handlers,target,applied,claims,config,state,base}
}

test('commands register without claiming during probes; tabs, disabled reasons and stale acceptance', () => {
  const f = fixture('$x+\\alp¦$')
  const spec = f.specs.mathCommands
  assert.equal(spec.trigger(f.base).query,'alp')
  assert.equal(f.claims.length,0)
  assert.deepEqual(f.layouts.mathCommands.children.map(c=>c.kind),['preview','filters','list','hints'])
  const q = f.query('mathCommands','commands')
  assert.equal(q.items[0].label,'\\alpha')
  assert.match(q.items[0].badge,/@a/)
  assert.deepEqual(q.accept(),{kind:'command',id:'applyCompletion'})
  f.handlers.applyCompletion(f.target)
  f.handlers.applyCompletion({...f.target,info:{instanceId:'other'}},q.event)
  f.handlers.applyCompletion({...f.target,editor:{getSnapshot:()=>({ok:true,snapshot:{revision:6}})}},q.event)
  assert.equal(f.applied.length,0)
  f.handlers.applyCompletion(f.target,q.event)
  assert.equal(f.applied[0].changes.apply(f.state.doc).toString(),'$x+\\alpha$')
  const next = f.query('mathCommands','commands')
  next.accept()
  f.config.revision++
  f.handlers.applyCompletion(f.target,next.event)
  assert.equal(f.applied.length,1)
  const snippets = fixture('$\\¦+x$').query('mathCommands','snippets')
  assert.ok(snippets.items.every(x=>x.subtitle?.trim()))
  assert.equal(snippets.items.find(x=>x.label==='@a').subtitle,'\\alpha')
  assert.equal(f.query('mathCommands','commands','frac').items[0].preview,'\\frac{a}{b}')
  assert.ok(snippets.items.some(x=>x.disabled && x.disabledReason))
  const off = fixture('$\\¦+x$',{...defaultPreferences,snippetsEnabled:false},false)
  assert.match(off.query('mathCommands','snippets').items[0].label,/disabled/i)
  assert.ok(off.query('mathCommands','commands').items.length>700)
})

test('commands and snippets align icon slots, format subtitles and keep non-empty ranking intact', () => {
  const patches = [
    { id: 'user:pf', enabled: true, rule: { trigger: 'pf', replacement: '\\frac{\\partial ${0:y}}{\\partial ${1:x}}$2', options: 'm', description: '偏导分式' } },
    { id: 'user:dyn', enabled: true, rule: { trigger: 'myfn', replacement: () => 'x', options: 'm' } },
    { id: 'user:linked:0', enabled: true, rule: { trigger: 'lk', replacement: '\\lambda', options: 'm' } },
    { id: 'user:sub', enabled: true, rule: { trigger: 'xxdint', replacement: '\\int', options: 'm' } },
    { id: 'user:same', enabled: true, rule: { trigger: 'dint', replacement: '\\int_a^b', options: 'm' } },
    { id: 'user:linked:1', enabled: true, rule: { trigger: 'dint', replacement: '\\int_c^d', options: 'm' } },
  ]
  const f = fixture('$\\¦+x$', defaultPreferences, true, patches)
  const cmds = f.query('mathCommands', 'commands', '').items
  assert.ok(cmds.every(x => x.icon && Array.from(x.icon.trim()).length >= 1))
  assert.equal(cmds.find(x => x.label === '\\frac').icon, '/')

  const snippets = f.query('mathCommands', 'snippets', '').items
  assert.ok(snippets.every(x => x.icon && Array.from(x.icon.trim()).length >= 1 && Array.from(x.icon).length <= 2))
  assert.deepEqual(snippets.slice(0, 4).map(x => [x.badge, x.label]), [
    ['自定义', 'pf'],
    ['自定义', 'dint'],
    ['自定义', 'xxdint'],
    ['自定义', 'myfn'],
  ])
  assert.equal(snippets.find(x => x.label === 'myfn').disabled, true)
  assert.deepEqual(snippets.slice(4, 6).map(x => [x.badge, x.label]), [
    ['关联', 'lk'],
    ['关联', 'dint'],
  ])
  const builtinTop = snippets.slice(6, 12).map(x => x.label)
  assert.ok(!builtinTop.some(label => ['_', '(', '{', '[', '"'].includes(label)))
  assert.deepEqual(builtinTop.slice(0, 4), ['dint', 'par', '\\sum', '\\int'])
  assert.equal(snippets.find(x => x.label === 'pf').subtitle, '偏导分式 · \\frac{\\partial y}{\\partial x}')
  assert.equal(snippets.find(x => x.label === 'pf').icon, '∂')
  assert.equal(snippets.find(x => x.label === 'myfn').subtitle, '动态片段')
  assert.equal(snippets.find(x => x.label === 'myfn').icon, '.*')
  assert.equal(snippets.find(x => x.label === 'dint' && x.badge === '内置').subtitle, 'Definite integral · \\int_{0}^{1} \\, dx')
  assert.equal(snippets.find(x => x.label === 'pmod').subtitle, 'Parenthesized modulo (\\pmod{n})')
  assert.equal(snippets.find(x => x.label === 'tayl').subtitle, 'Taylor expansion')
  assert.equal(snippets.find(x => x.label === 'par').subtitle, '\\frac{ \\partial y }{ \\partial x }')
  assert.equal(snippets.find(x => x.label === '@a').subtitle, '\\alpha')

  // Non-empty query keeps match tier ahead of origin, breaking ties by custom > linked > builtin.
  const ranked = f.query('mathCommands', 'snippets', 'dint').items
  assert.deepEqual(ranked.slice(0, 4).map(x => [x.badge, x.label]), [
    ['自定义', 'dint'],
    ['关联', 'dint'],
    ['内置', 'dint'],
    ['自定义', 'xxdint'],
  ])
  // Prefix/exact builtin beats substring custom.
  const prefixRank = f.query('mathCommands', 'snippets', 'int').items
  assert.ok(prefixRank.findIndex(x => x.label === '\\int') < prefixRank.findIndex(x => x.label === 'xxdint'))
})

test('environment name, paired body, parameters, quoted indentation and existing end', () => {
  function insert(marked,name,table=false) {
    const pos=marked.indexOf('¦'), state=EditorState.create({doc:marked.replace('¦','')})
    const ctx=completionContextAt(state.doc,pos,{formula:true,block:true})
    const {result,to}=environmentExpansion(state.doc,ctx,name,table)
    return state.changes({from:result.from,to,insert:result.insert}).apply(state.doc).toString()
  }
  assert.equal(insert('$\\begin{pma¦}$','pmatrix'),'$\\begin{pmatrix}  \\end{pmatrix}$')
  assert.equal(insert('$\\begin{p¦}x\\end{pmatrix}$','pmatrix'),'$\\begin{pmatrix}x\\end{pmatrix}$')
  for (const suffix of ['}{}$', '}}{}$']) {
    assert.equal(insert('$\\frac{\\begin{pma¦'+suffix,'pmatrix'),'$\\frac{\\begin{pmatrix}  \\end{pmatrix}}{}$')
  }
  assert.equal(insert('$\\end{pm¦}$','pmatrix'),'$\\end{pmatrix}$')
  assert.match(insert('> $$\n>   \\begin{ar¦}\n> $$','array'),/\\begin\{array\}\{cc\}\n>   \n>   \\end\{array\}/)
  assert.ok(!insert('$$\\begin{ar¦}$$','array',true).includes('\n'))
  const f=fixture('$\\begin{cases}\\begin{pmatrix}\\end{¦}$')
  assert.equal(f.query('mathEnvironments').items[0].label,'pmatrix')
  const nested=fixture('$\\frac{\\begin{pma¦}{}$')
  const q=nested.query('mathEnvironments')
  const plan=q.session.plan(q.items[0].id)
  assert.ok(matrixBody(plan.session,plan.stops[0][0].from))
  assert.match(q.session.detail(q.items[0].id).formula,/\\begin\{pmatrix\} +\\square/)
})

test('browser keeps open only for simple symbols; templates and environments use plans', () => {
  const f=fixture('$x+¦$')
  assert.deepEqual(f.specs.mathBrowser.on,[])
  assert.equal(f.specs.mathBrowser.controls.search.gridNavigation,'afterVertical')
  const a=f.query('mathBrowser','all','alpha')
  assert.equal(a.session.detail(a.items[0].id).template,'\\alpha')
  assert.equal(a.accept().kind,'command')
  a.session.continuous=true
  assert.deepEqual(a.accept(),{kind:'insert',text:'\\alpha',keepOpen:true})
  for(const name of ['frac','pmatrix']) {
    const q=f.query('mathBrowser','all',name)
    q.session.continuous=true
    assert.equal(q.accept().kind,'command')
  }
})

test('simple alpha preserves parent stops; matrix editing takes priority only within body', () => {
  const state=EditorState.create({doc:'$\\frac{\\al}{}$'})
  const plan=prepareExpansion({state,ChangeSet,base:0,to:10,result:{from:7,insert:'\\alpha',stops:[]},
    prefs:defaultPreferences,parent:{index:0,stops:[[{from:7,to:10}],[{from:12,to:12}]]}})
  assert.equal(plan.stops[1][0].from,15)
  assert.equal(plan.anchor,13)
  assert.equal(matrixBody({index:0,matrices:[{from:8,to:15,index:0}]},12),true)
  assert.equal(matrixBody({index:0,matrices:[{from:8,to:15,index:0}]},16),false)
})

test('full previews simulate enlargement, respect inline and block switches and only allow current selection', () => {
  const f=fixture('$(\\fra¦)$')
  const q=f.query('mathCommands','commands')
  const detail=q.session.detail(q.items[0].id)
  assert.equal(detail.formula,'\\left( \\frac{\\square}{\\square} \\right)')
  f.handlers.applyCompletion(f.target,{...q.event,context:{...q.event.context,head:0}})
  assert.equal(f.applied.length,0)
  for (const marked of ['$\\fra¦$','$$\\fra¦$$']) {
    const off=fixture(marked,{...defaultPreferences,preview:marked.startsWith('$$'),previewBlock:false})
    const row=off.query('mathCommands','commands')
    assert.equal(row.session.detail(row.items[0].id).formula,'')
    assert.ok(row.session.detail(row.items[0].id).example)
  }
})

test('MathML fallback and bounded LRU', () => {
  const cache=new MathCache(2)
  assert.match(previewMarkup(cache,'\\bad{','\\alpha','α',false),/<math/)
  assert.equal(previewMarkup(cache,'','\\origof','⊶',false),null)
  assert.equal(previewMarkup(cache,'','\\unknown','text',false),null)
  for(const name of ['a','b','c']) previewMarkup(cache,'',name,name,false)
  assert.equal(cache.size,2)
})
