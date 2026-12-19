import assert from 'node:assert/strict'
import { test } from 'node:test'
import katex from 'katex'
import { completionCatalog } from '../src/completion/catalog.ts'
import { macroPolicy } from '../src/completion/macro-policy.ts'
import { compileEffectiveSnippets, createSnippetExpander } from '../src/snippets.ts'
import { defaultId } from '../src/snippet-rules.ts'
import { buildSnippetIndex, compareEmptyQuerySnippets, deriveSnippetIcon } from '../src/completion/snippet-index.ts'
import { rank, matchTier } from '../src/completion/rank.ts'
import { defaultPreferences } from '../src/preferences.ts'

test('KaTeX 0.16.47: every entry has a standalone renderable example and a unique identity', t => {
  assert.equal(katex.version,'0.16.47')
  assert.equal(new Set(completionCatalog.map(x => x.id)).size,completionCatalog.length)
  assert.ok(completionCatalog.length > 700)
  const errors = []
  for (const item of completionCatalog) {
    assert.ok(item.description.zh && item.description.en && item.category && item.aliases.length, item.name)
    assert.match(item.template, /\$0|\$\{0:/, item.name)
    if (item.kind === 'environment') {
      assert.ok(item.inlineTemplate && !item.inlineTemplate.includes('\n'))
      assert.ok(item.example.includes('\\begin{' + item.name + '}'))
    } else assert.ok(item.example.includes('\\' + item.name), item.name)
    try { katex.renderToString(item.example, { throwOnError:true, strict:false, displayMode:item.displayMode }) }
    catch (err) { errors.push([item.name,err.message]) }
  }
  assert.deepEqual(errors,[])
  t.diagnostic(completionCatalog.length + ' examples rendered')
  for (const name of 'pmatrix bmatrix Bmatrix vmatrix Vmatrix matrix smallmatrix cases dcases rcases aligned align align* alignedat gathered gather gather* array equation equation* split subarray CD'.split(' ')) {
    assert.ok(completionCatalog.some(x=>x.kind === 'environment' && x.name === name),name)
  }
  for (const name of 'Gamma gamma frac sqrt int sum leq to rightarrow hat mathbb langle widecheck'.split(' ')) {
    assert.ok(completionCatalog.some(x=>x.kind === 'command' && x.name === name),name)
  }
  assert.match(completionCatalog.find(x=>x.name==='array').template,/\\begin\{array\}\{/)
})

test('macro policy protects both sets and separates only known complete words', () => {
  assert.ok(!completionCatalog.some(x=>x.name==='Aboxed'))
  assert.ok(macroPolicy.protectionCatalog.has('\\Aboxed'))
  const expand = (name, patches=[]) => createSnippetExpander(patches)('$\\' + name,'$', 'inline','auto')?.insert
  for (const word of ['to','top','unknowncustom','widechec','widecheck','Aboxe','oiiint']) assert.equal(expand(word),undefined,word)
  assert.equal(expand('tox'),'\\to x')
  assert.equal(expand('widecheckz'),'\\widecheck z')
  assert.equal(expand('tox',[{id:defaultId(195),enabled:false}]),undefined)
  assert.equal(expand('tox',[{id:defaultId(195),enabled:true,deleted:true}]),undefined)
  assert.equal(expand('tox',[{id:defaultId(195),enabled:true,rule:{trigger:'tox',replacement:'ok',options:'mA'}}]),'ok')
  assert.equal(expand('sum'),undefined)
  assert.equal(expand('sum',[{id:defaultId(194),enabled:false}]),'\\sum')
})

test('rank uses case-sensitive tiers, aliases and stable source ordering', () => {
  const data = ['g','ga','Ga','ζ','description','again','gxa'].map(name=>({name}))
  data[3].aliases=['ga']
  data[4].description={zh:'ga',en:'letter'}
  assert.deepEqual(rank(data,'ga').map(x=>x.name),['ga','Ga','ζ','description','again','gxa'])
  const greek = completionCatalog.filter(x=>/^gamma$/i.test(x.name))
  for (const q of ['\\Gamma','\\gamma']) assert.equal(rank(greek,q)[0].name,q.slice(1))
  assert.equal(rank(greek,'Γ')[0].name,'Gamma')
  assert.equal(rank(completionCatalog,'分数')[0].name,'frac')
  assert.ok(matchTier({name:'gamma'},'gam') < matchTier({name:'Gamma'},'gam'))
  assert.deepEqual(rank(['builtin','linked','custom'].map(origin=>({name:'a',origin})),'a').map(x=>x.origin),['custom','linked','builtin'])
})

test('effective snippets and shortcut badges share revision, context and overrides', () => {
  const patches = ['user:a','user:linked:0','user:b','user:c','user:d','user:e','user:f'].map((id,i)=>({
    id,enabled:true,rule:{trigger:['qq','zz','ww','vv','q','blocked','helper'][i],options:['mA','m','M','rm','mv','mA','mAU'][i],
      replacement:i===4?'\\sqrt{'+'$'+'{VISUAL}}':'\\alpha',excludedMacros:i===5?['frac']:[]}
  }))
  const index = (p, revision, selected='') => buildSnippetIndex(compileEffectiveSnippets(p,defaultPreferences,{}),
    {mode:'inline',groups:['frac'],selected,before:'',after:''},revision)
  const a = index(patches,1)
  const get = id => a.items.find(x=>x.id===id)
  assert.equal(get('user:a').availability,'insertable')
  assert.equal(get('user:linked:0').origin,'linked')
  assert.equal(get('user:b').availability,'context-mismatch')
  assert.equal(get('user:c').availability,'requires-match')
  assert.equal(get('user:d').availability,'requires-selection')
  assert.equal(get('user:e').availability,'context-mismatch')
  assert.equal(index(patches,1,'x').items.find(x=>x.id==='user:d').availability,'insertable')
  assert.deepEqual(a.shortcuts.get('alpha').sort(),['@a','qq','zz'])
  const b = index([{id:defaultId(6),enabled:true,deleted:true},{...patches[0],enabled:false}],2)
  assert.equal(b.shortcuts.get('alpha'),undefined)
  assert.equal(b.revision,2)
  assert.ok(!b.items.some(x=>x.id==='user:a'||x.id===defaultId(6)))
})

test('ambiguous compounds and auxiliary patterns never advertise a shortcut', () => {
  const patches = ['\\alpha + \\beta','\\alpha{}\\beta','\\alpha','\\alpha'].map((replacement,i)=>({
    id:'user:'+i,enabled:true,rule:{trigger:['multi','pair','silent','no'][i],replacement,options:['mA','m','mAU','t'][i]},
  }))
  const context = {mode:'inline',groups:[],selected:'',before:'',after:''}
  const index = buildSnippetIndex(compileEffectiveSnippets(patches),context,3)
  assert.deepEqual(index.shortcuts.get('alpha'),['@a'])
  assert.ok(index.shortcuts.get('frac').includes('//'))
  assert.ok(index.shortcuts.get('pmatrix').includes('pmat'))
})

test('regex candidates materialize captures only after a real match and preserve literal dollars', () => {
  const rules = compileEffectiveSnippets([{id:'user:x',enabled:true,rule:{
    trigger:'(.*)zz',replacement:'[[0]]^{$0}',options:'rm'}}])
  const ctx = {mode:'inline',groups:[],selected:'',before:'$1zz',after:''}
  const item = buildSnippetIndex(rules,ctx,9).items.find(x=>x.id==='user:x')
  assert.equal(item.expansion.insert,'$1^{}')
  assert.equal(item.expansion.stops.length,1)
})

test('ranking separates all seven tiers including an actual subsequence', () => {
  const items = [{name:'ab'},{name:'abc'},{name:'Abc'},{name:'c',aliases:['ab']},
    {name:'d',description:'about'},{name:'eab'},{name:'faxb'}]
  assert.deepEqual(items.map(x=>matchTier(x,'ab')),[0,1,2,3,4,5,6])
})

test('Chinese search distinguishes common operators, Greek names and environments', () => {
  for (const [query, expected] of [['左箭头','leftarrow'],['二重积分','iint'],['大写伽马','Gamma'],
    ['向量','vec'],['上划线','overline'],['方程组','aligned'],['小矩阵','smallmatrix'],['左尖括号','langle']]) {
    assert.equal(rank(completionCatalog,query)[0]?.name,expected)
  }
})

test('both environment templates include required arguments and render after filling the body', async () => {
  const { expandTemplate } = await import('../src/completion/plan.ts')
  for (const item of completionCatalog.filter(x=>x.kind==='environment')) {
    for (const template of [item.template,item.inlineTemplate]) {
      const {insert,stops} = expandTemplate(template,0)
      const body = stops.at(-2)[0].from
      assert.equal(stops.at(-1)[0].to,insert.length)
      katex.renderToString(insert.slice(0,body) + 'x' + insert.slice(body),{throwOnError:true,strict:false,displayMode:true})
    }
  }
})

test('deriveSnippetIcon maps symbols, templates, visual, regex and fallbacks concisely', () => {
  const cases = [
    [{ trigger: '@a', replacement: '\\alpha', visual: false }, 'α'],
    [{ trigger: 'sq', replacement: '\\sqrt{ $0 }$1', visual: false }, '√'],
    [{ trigger: '\\sum', replacement: '\\sum_{${0:i}=${1:1}}^{${2:N}} $3', visual: false }, '∑'],
    [{ trigger: 'notin', replacement: '\\not\\in', visual: false }, '∉'],
    [{ trigger: 'RR', replacement: '\\mathbb{R}', visual: false }, 'ℝ'],
    [{ trigger: 'LL', replacement: '\\mathcal{L}', visual: false }, 'ℒ'],
    [{ trigger: 'sr', replacement: '^{2}', visual: false }, '²'],
    [{ trigger: 'invs', replacement: '^{-1}', visual: false }, '⁻¹'],
    [{ trigger: 'dag', replacement: '^{\\dagger}', visual: false }, '†'],
    [{ trigger: 'par', replacement: '\\frac{ \\partial ${0:y} }{ \\partial ${1:x} } $2', visual: false }, '∂'],
    [{ trigger: '//', replacement: '\\frac{$0}{$1}$2', visual: false }, '/'],
    [{ trigger: 'mat', replacement: '\\begin{pmatrix}\n$0\n\\end{pmatrix}', visual: false }, '⊞'],
    [{ trigger: 'U', replacement: '\\underbrace{ ${VISUAL} }_{ $0 }', visual: true }, '⬚'],
    [{ trigger: /(\d)rt/, replacement: '\\sqrt[[[0]]]{ $0 }$1', visual: false }, '.*'],
    [{ trigger: /iden(\d)/, replacement: () => 'x', visual: false }, '.*'],
    [{ trigger: 'lim', replacement: '\\lim_{ ${0:n} \\to ${1:\\infty} } $2', visual: false }, '◇'],
    [{ trigger: 'Re', replacement: '\\mathrm{Re}', visual: false }, 'ƒ'],
    [{ trigger: '(', replacement: '($0)$1', visual: false }, '('],
    [{ trigger: 'empty', replacement: '   ', visual: false }, '◇'],
  ]
  for (const [entry, expected] of cases) {
    assert.equal(deriveSnippetIcon(entry), expected, String(entry.trigger))
  }
})

test('compareEmptyQuerySnippets prioritizes custom > linked > readable builtins before punctuation and regex', () => {
  const patches = [
    { id: 'user:punct', enabled: true, rule: { trigger: '!', replacement: '!=', options: 'm' } },
    { id: 'user:linked:0', enabled: true, rule: { trigger: 'lnk', replacement: '\\kappa', options: 'm' } },
    { id: 'user:vis', enabled: true, rule: { trigger: 'V', replacement: '\\vec{${VISUAL}}', options: 'mv' } },
  ]
  const index = buildSnippetIndex(
    compileEffectiveSnippets(patches, defaultPreferences, {}),
    { mode: 'inline', groups: [], selected: '', before: 'x', after: '' },
    1,
  )
  const ordered = [...index.items].sort(compareEmptyQuerySnippets)
  assert.deepEqual(ordered.slice(0, 3).map(x => [x.origin, x.name]), [
    ['custom', '!'],
    ['custom', 'V'],
    ['linked', 'lnk'],
  ])
  const builtins = ordered.filter(x => x.origin === 'builtin' && x.expansion)
  const pos = name => builtins.findIndex(x => x.name === name)
  for (const top of ['dint', 'par', '\\sum', '\\int', '@a', 'sq']) {
    assert.ok(pos(top) >= 0 && pos(top) < 6, top)
  }
  const arrowPos = pos('->')
  const underPos = pos('_')
  const parenPos = pos('(')
  const firstRegexPos = builtins.findIndex(x => x.trigger instanceof RegExp)
  assert.ok(pos('sq') < arrowPos)
  assert.ok(arrowPos < underPos)
  assert.ok(arrowPos < parenPos)
  assert.ok(firstRegexPos === -1 || parenPos < firstRegexPos)
})
