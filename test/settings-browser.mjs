import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bundledSnippetSources } from '../src/snippet-source.ts'
import { createSnippetStore } from '../src/snippet-store.ts'
import { createSnippetExpander } from '../src/snippets.ts'

const local = relative => fileURLToPath(new URL(relative, import.meta.url))
const defaults = bundledSnippetSources(await readFile(local('../src/upstream/default_snippets.js'), 'utf8'))
const browser = await chromium.launch()
const directory = await mkdtemp(join(tmpdir(), 'latex-settings-'))
const file = join(directory, 'snippets.json')
const store = createSnippetStore(directory, defaults)
let choose = { ok: false, reason: 'timeout' }
let linkCalls = 0
try {
  const page = await browser.newPage({ viewport: { width: 930, height: 740 } })
  page.setDefaultTimeout(4200)
  const errors = []
  page.on('pageerror', error => { errors.push(error.message); console.error(error) })
  await page.setContent(`<style>
    :root {
      --vscode-foreground: #d4d4d4; --vscode-editor-background: #1e1e1e;
      --vscode-descriptionForeground: #a8a8a8; --vscode-input-background: #282828;
      --vscode-input-foreground: #e0e0e0; --vscode-button-background: #0e639c;
      --vscode-button-foreground: white; --vscode-button-secondaryBackground: #3a3d41;
      --vscode-button-secondaryForeground: white; --vscode-button-border: #89929e;
      --vscode-list-hoverBackground: #292d31;
      --vscode-list-activeSelectionBackground: #094771; --vscode-list-activeSelectionForeground: white;
      --vscode-focusBorder: #62aeff; --vscode-errorForeground: #f48771;
      --vscode-editor-font-family: Consolas, monospace;
      font: 14px system-ui; color: var(--vscode-foreground); background: var(--vscode-editor-background);
    }
    main { margin: 20px auto; max-width: 840px; }
  </style><main></main>`)
  await page.exposeFunction('snippetRequest', async (topic, payload) => {
    if (topic === 'snippets.settings') return { ok: true, result: await store.settings() }
    if (topic === 'snippets.preferences') return { ok: true, result: await store.savePreferences(payload) }
    if (topic === 'snippets.save') return { ok: true, result: await store.save(payload) }
    if (topic === 'snippets.manage') return { ok: true, result: await store.manage(payload) }
    for (const method of ['validateDocument','saveDocument','restore']) {
      if (topic === 'snippets.' + method) return { ok: true, result: await store[method](payload) }
    }
    if (topic === 'snippets.choose') return choose
    if (topic === 'snippets.link') {
      linkCalls++
      assert.equal(payload.ticket, 'picked-fixture')
      return { ok: true, result: await store.setFile('rules', async () => ({ uri: 'file:///fixture.js', source: '[]' })) }
    }
    throw new Error(topic)
  })
  await page.addStyleTag({ path: local('../dist/settings.css') })
  await page.addScriptTag({ path: local('../dist/settings.js') })
  await page.evaluate(async () => {
    const [entry] = globalThis.__vsidianAddonPages
    await entry.factory({
      locale: { get: () => 'zh-cn' },
      mountRoot: () => document.querySelector('main'),
      channel: { request: globalThis.snippetRequest },
      onDispose() {},
    })
  })


  await page.getByRole('button', { name: /^自动分式/ }).click()
  const fractionPanel = page.locator('.ls-feature-options')
  const fractionToggle = page.getByRole('checkbox', { name: '启用自动分式' })
  const secondWindow = createSnippetStore(directory, defaults)
  assert.ok((await secondWindow.savePreferences({ fractionCommand: '\\dfrac' })).ok)
  await fractionToggle.uncheck()
  await fractionPanel.getByRole('button', { name: '保存选项' }).click()
  await fractionPanel.getByRole('status').getByText('已保存', { exact: false }).waitFor()
  assert.equal((await store.watch(-1)).preferences.autoFraction, false)
  assert.equal((await store.watch(-1)).preferences.fractionCommand, '\\dfrac')
  assert.equal(await page.getByRole('textbox', { name: /^分式命令/ }).inputValue(), '\\dfrac')
  await page.getByRole('button', { name: /返回功能目录/ }).click()
  assert.equal(await page.locator('.ls-feature-link:visible').count(), 10)
  await mkdir(local('../out/test'), { recursive: true })
  await page.screenshot({ path: local('../out/test/feature-directory.png') })
  await page.getByRole('button', { name: /^公式片段/ }).click()

  const linkPanel = page.locator('.ls-feature-options').first()
  const link = linkPanel.getByRole('button', { name: '关联文件…' })
  await link.click()
  await linkPanel.getByRole('status').getByText('片段服务未响应', { exact: false }).waitFor()
  assert.equal(linkCalls, 0)
  choose = { ok: true, result: { ok: true, ticket: 'picked-fixture' } }
  await link.click()
  await linkPanel.getByText('file:///fixture.js', { exact: true }).waitFor()
  assert.equal(linkCalls, 1)

  const button = name => page.getByRole('button',{name,exact:true})
  const items = button('条目')
  const code = button('源码')
  await items.waitFor()
  const search = page.getByRole('searchbox')
  const editor = page.getByRole('textbox', { name: '片段源码', exact: true })
  const save = page.getByRole('button', { name: '保存片段' })
  const status = page.locator('.ls-snippets:has(.ls-snippet-form)').getByRole('status')
  await search.fill('sr')
  await page.getByRole('button', { name: 'sr mA', exact: true }).click()
  const srDefault = await editor.inputValue()
  assert.match(srDefault, /replacement:\s*"\^\{2\}"/)
  const visible = await editor.boundingBox()
  assert.ok(visible && visible.width >= 370 && visible.height >= 190)
  const selected = page.locator('.ls-snippet-rule[aria-pressed="true"]')
  const selectedColor = await selected.evaluate(node => getComputedStyle(node).backgroundColor)
  assert.equal(selectedColor, 'rgb(9, 71, 113)')
  const highlightMetrics = async locator => locator.evaluate(textarea => {
    const editorBox = textarea.closest('.ls-code-editor')
    const highlight = editorBox?.querySelector('.ls-code-highlight')
    const content = highlight?.querySelector('.ls-code-content')
    if (!editorBox || !highlight || !content) return null
    const ta = getComputedStyle(textarea)
    const pre = getComputedStyle(highlight)
    const codeStyle = getComputedStyle(content)
    return {
      wrap: editorBox.dataset.wrap,
      ariaHidden: highlight.getAttribute('aria-hidden'),
      taColor: ta.color,
      taBg: ta.backgroundColor,
      caretColor: ta.caretColor,
      sameMetrics: ta.fontFamily === pre.fontFamily
        && ta.fontSize === pre.fontSize
        && ta.lineHeight === pre.lineHeight
        && ta.tabSize === pre.tabSize
        && ta.paddingTop === codeStyle.paddingTop
        && ta.paddingLeft === codeStyle.paddingLeft
        && ta.paddingRight === codeStyle.paddingRight
        && ta.paddingBottom === codeStyle.paddingBottom
        && ta.whiteSpace === pre.whiteSpace,
      scrollHeightDiff: Math.abs(highlight.scrollHeight - textarea.scrollHeight),
      clientWidthDiff: Math.abs(highlight.clientWidth - textarea.clientWidth),
      textMatch: highlight.textContent.replaceAll('\u200b', '') === textarea.value.replaceAll('\n', ''),
      tokens: [...content.querySelectorAll('[class^="ls-tok-"]')].map(node => node.className),
      errorLines: [...content.querySelectorAll('.ls-code-line')].flatMap((node, idx) =>
        node.classList.contains('ls-code-line-error') ? [idx + 1] : []),
      unsafeNodes: highlight.querySelectorAll('script, img, svg, iframe').length,
    }
  })
  const itemHighlight = await highlightMetrics(editor)
  assert.ok(itemHighlight)
  assert.equal(itemHighlight.wrap, 'on')
  assert.equal(itemHighlight.ariaHidden, 'true')
  assert.equal(itemHighlight.taColor, 'rgba(0, 0, 0, 0)')
  assert.equal(itemHighlight.taBg, 'rgba(0, 0, 0, 0)')
  assert.notEqual(itemHighlight.caretColor, 'rgba(0, 0, 0, 0)')
  assert.equal(itemHighlight.sameMetrics, true, 'item editor textarea and mirror must share exact typography and padding')
  assert.ok(itemHighlight.scrollHeightDiff <= 2, `item scrollHeight drift: ${itemHighlight.scrollHeightDiff}`)
  assert.ok(itemHighlight.clientWidthDiff <= 1, `item clientWidth drift: ${itemHighlight.clientWidthDiff}`)
  assert.equal(itemHighlight.textMatch, true, 'item mirror text must match textarea value')
  assert.ok(itemHighlight.tokens.includes('ls-tok-key'))
  assert.ok(itemHighlight.tokens.includes('ls-tok-string'))
  assert.deepEqual(itemHighlight.errorLines, [])

  const hot = store.watch((await store.settings()).revision)
  await editor.fill('{ trigger: "sr", replacement: "^{4}", options: "mA" }')
  await save.click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal(createSnippetExpander((await hot).patches)('$xsr', '$', 'inline', 'auto')?.insert, '^{4}')
  assert.match(await readFile(file, 'utf8'), /\^\{4\}/)

  const checkbox = page.getByRole('checkbox', { name: '启用此片段' })
  const square = (await secondWindow.settings()).rows.find(row => row.trigger === 'sr')
  assert.ok((await secondWindow.save({ id: square.id, source: '{ trigger: "sr", replacement: "^{6}", options: "mA" }' })).ok)
  await checkbox.uncheck()
  await save.click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal(createSnippetExpander((await store.watch(-1)).patches)('$xsr', '$', 'inline', 'auto'), null)

  assert.match(await editor.inputValue(), /\^\{6\}/)

  await page.getByRole('button', { name: '新建片段' }).click()
  await editor.fill('export default [{trigger: "qms", replacement: "^{7}", options: "mA"}, {trigger: "qmt", replacement: "_{5}", options: "mA"}]')
  await save.click()
  await status.getByText('已保存', { exact: false }).waitFor()
  const expander = createSnippetExpander((await store.watch(-1)).patches)
  assert.equal(expander('$xqms', '$', 'inline', 'auto')?.insert, '^{7}')
  assert.equal(expander('$xqmt', '$', 'inline', 'auto')?.insert, '_{5}')

  const lastSaved = await readFile(file, 'utf8')
  await editor.fill('{ trigger: "qms", replacement: () => "unsafe", options: "mA" }')
  await save.click()
  await status.getByText('JavaScript 函数', { exact: false }).waitFor()
  const itemErrorHighlight = await highlightMetrics(editor)
  assert.deepEqual(itemErrorHighlight.errorLines, [1], 'item editor must mark issue.line on validation failure')
  assert.equal(await readFile(file, 'utf8'), lastSaved)
  await code.click()
  await status.getByText('JavaScript 函数', { exact: false }).waitFor()
  await button('放弃未保存修改').click()
  assert.deepEqual((await highlightMetrics(editor)).errorLines, [], 'discarding invalid item must clear error line')

  await search.fill('sr')
  await page.getByRole('button', { name: /sr mA 已停用/, exact: true }).click()
  // Explicitly restoring defaults must reset both fields, even if only one looks changed here.
  await editor.fill(srDefault)
  await save.click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.ok((await secondWindow.save({ id: square.id, source: '{ trigger: "sr", replacement: "^{42}", options: "mA" }' })).ok)
  await button('复原本条预设').click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal(createSnippetExpander((await store.watch(-1)).patches)('$xsr', '$', 'inline', 'auto')?.insert, '^{2}')
  await mkdir(local('../out/test'), { recursive: true })

  const all = page.getByRole('checkbox', { name: '全选当前结果', exact: true })
  const clear = page.getByRole('button', { name: '清空', exact: true })
  const bulk = page.locator('.ls-snippet-bulk')
  const remove = bulk.getByRole('button', { name: '批量删除', exact: true })
  const paintDelete = () => remove.evaluate(button => {
    const { width, height } = button.getBoundingClientRect()
    const { opacity, visibility, color, backgroundColor, borderTopColor } = getComputedStyle(button)
    return { visible: width > 0 && height > 0 && Number(opacity) > 0 && visibility === 'visible',
      color, backgroundColor, borderTopColor }
  })
  await search.fill('sr')
  await page.keyboard.press('Tab')
  const searchTabFocusesSelectAll = await all.evaluate(input => input === document.activeElement)
  await page.getByText('已选 0 项', { exact: true }).evaluate(count => {
    globalThis.selectionAnnouncements = []
    new MutationObserver(() => globalThis.selectionAnnouncements.push(count.textContent)).observe(count, { childList: true })
  })
  const sourceBeforeEdit = await editor.inputValue()
  await editor.fill(sourceBeforeEdit + '\n')
  await editor.fill(sourceBeforeEdit)
  await editor.fill('{ trigger: "<script>alert(1)</script>", replacement: "\\\\frac{$0}{${1:x}}", options: "mA" }')
  await editor.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const xssHighlight = await highlightMetrics(editor)
  assert.equal(xssHighlight.unsafeNodes, 0, 'highlighter must never parse snippet HTML as DOM nodes')
  assert.equal(xssHighlight.textMatch, true, 'item mirror must match textarea after input rAF')
  assert.ok(xssHighlight.tokens.includes('ls-tok-placeholder'))
  assert.ok(xssHighlight.tokens.includes('ls-tok-escape'))
  await editor.fill(sourceBeforeEdit)
  await editor.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.deepEqual({
    searchTabFocusesSelectAll,
    announcementsWhileEditing: await page.evaluate(() => globalThis.selectionAnnouncements),
    idleDeletePaint: await paintDelete(),
  }, {
    searchTabFocusesSelectAll: true,
    announcementsWhileEditing: [],
    idleDeletePaint: {
      visible: true, color: 'rgb(255, 255, 255)', backgroundColor: 'rgb(58, 61, 65)', borderTopColor: 'rgb(137, 146, 158)',
    },
  }, 'keyboard order, selected-count announcements, and idle button paint')
  const layout = () => page.locator('.ls-snippet-grid').evaluate(grid => {
    const frame = grid.getBoundingClientRect()
    return [[frame.width, frame.height], ...[
      '.ls-snippet-selection', '.ls-snippet-quiet', '.ls-snippet-bulk',
      '.ls-snippet-search', '.ls-snippet-list', '.ls-snippet-source',
    ].map(selector => {
      const rect = grid.querySelector(selector).getBoundingClientRect()
      return [rect.left - frame.left, rect.top - frame.top, rect.width, rect.height]
    })]
  })
  await search.fill('')
  const resting = await layout()
  await all.check()
  assert.deepEqual(await layout(), resting, 'selecting all rules must not move the list, actions, or source editor')
  assert.ok(await page.evaluate(() => globalThis.selectionAnnouncements.some(text => text !== '已选 0 项')))
  await clear.click()
  assert.deepEqual(await layout(), resting, 'clearing selection must not change the layout')
  assert.equal(await clear.isDisabled(), true)
  assert.equal(await bulk.getByRole('button', { name: '启用', exact: true }).isDisabled(), true)
  assert.equal(await bulk.getByRole('button', { name: '停用', exact: true }).isDisabled(), true)
  await page.getByRole('checkbox', { name: '勾选 sr', exact: true }).check()
  assert.deepEqual(await layout(), resting)
  assert.equal(await remove.isDisabled(), false, 'presets may be removed')
  await clear.click()

  await search.fill('qm')
  await page.getByRole('button', { name: 'qms mA', exact: true }).click()
  const qmtMark = page.getByRole('checkbox', { name: '勾选 qmt', exact: true })
  await qmtMark.waitFor({ timeout: 2000 })
  await qmtMark.check()
  assert.match(await editor.inputValue(), /"qms"/, 'marking a row must not switch the source editor')
  assert.equal(await all.evaluate(input => input.indeterminate), true)
  await all.check()
  await page.getByText('已选 2 项', { exact: true }).waitFor()
  const dangerPaint = await paintDelete()
  assert.equal(dangerPaint.visible, true)
  assert.equal(dangerPaint.color, 'rgb(244, 135, 113)')
  assert.notEqual(dangerPaint.borderTopColor, 'rgb(137, 146, 158)')
  await page.screenshot({ path: local('../out/test/snippet-multiselect.png') })

  await bulk.getByRole('button', { name: '停用', exact: true }).click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal(await checkbox.isChecked(), false)
  assert.equal(createSnippetExpander((await store.watch(-1)).patches)('$xqmt', '$', 'inline', 'auto'), null)
  await bulk.getByRole('button', { name: '启用', exact: true }).click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal(await checkbox.isChecked(), true)

  const dialog = page.getByRole('dialog')
  await remove.click()
  await dialog.getByText(/qms.*qmt|qmt.*qms/).waitFor()
  await page.screenshot({ path: local('../out/test/snippet-delete-dialog.png') })
  await dialog.getByRole('button', { name: '取消' }).click()
  assert.equal((await store.settings()).rows.filter(row => row.trigger.startsWith('qm')).length, 2)
  await remove.click()
  await dialog.getByRole('button', { name: '删除', exact: true }).click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal((await store.settings()).rows.some(row => row.trigger.startsWith('qm')), false)
  await page.getByText('没有匹配的片段。', { exact: true }).waitFor()

  await page.getByRole('button', { name: '新建片段' }).click()
  await editor.fill('{trigger:"one-to-delete",replacement:"temporary",options:"mA"}')
  await save.click()
  await status.getByText('已保存', { exact: false }).waitFor()
  await page.getByRole('button', { name: '删除片段', exact: true }).click()
  await dialog.getByRole('button', { name: '删除', exact: true }).click()
  await status.getByText('已保存', { exact: false }).waitFor()
  assert.equal((await store.settings()).rows.some(row => row.trigger === 'one-to-delete'), false)
  await search.fill('sr')
  await page.getByRole('button', { name: 'sr mA', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: '删除片段', exact: true }).count(), 0)
  await page.screenshot({ path: local('../out/test/snippet-settings.png') })
  await page.setViewportSize({ width: 570, height: 850 })
  const grid = await page.locator('.ls-snippet-grid').evaluate(node => getComputedStyle(node).gridTemplateColumns)
  assert.match(grid, /^[\d.]+px$/)
  await search.fill('')
  const narrow = await layout()
  await all.check()
  assert.deepEqual(await layout(), narrow, 'narrow panels must not reflow when the selection changes')
  await clear.click()
  assert.deepEqual(await layout(), narrow)
  await page.screenshot({ path: local('../out/test/snippet-settings-narrow.png'), fullPage: true })
  await page.setViewportSize({width:960,height:960})
  const saved = async () => status.getByText('已保存',{exact:false}).waitFor()
  const shot = async name => page.locator('.ls-snippet-panel').screenshot({path:local('../out/test/'+name+'.jpg'),quality:84})
  const removed = page.getByRole('button',{name:/^已移除预设/})
  const restore = button('恢复预设…')
  const doc = page.getByRole('textbox',{name:'完整片段源码',exact:true})
  const saveDoc = button('保存源码')
  const resetDoc = button('复原未保存修改')
  const valid = async () => page.getByText('校验通过',{exact:true}).waitFor()
  const confirm = name => dialog.getByRole('button',{name,exact:true}).click()
  await button('移除预设').click()
  await confirm('移除预设')
  await saved()
  await removed.click()
  assert.equal(await editor.evaluate(el=>el.readOnly),true)
  assert.equal(await editor.inputValue(),srDefault)
  assert.equal(await checkbox.count(),0)
  await button('复原预设').click()
  await saved()
  assert.equal((await store.settings()).removed.length,0)
  await button('全部').click()
  for (const k of ['@a','@b']) await page.getByRole('checkbox',{name:'勾选 '+k,exact:true}).check()
  await remove.click()
  await confirm('移除预设')
  await saved()
  await removed.click()
  await all.check()
  await button('批量复原').click()
  await saved()
  assert.equal((await store.settings()).removed.length,0)
  await button('全部').click()
  await search.fill('sr')
  await button('sr mA').click()
  await search.fill('')
  const selectedVisible=()=>selected.evaluate(button=>{
    const list=button.closest('.ls-snippet-list').getBoundingClientRect()
    const item=button.getBoundingClientRect()
    return item.top>=list.top && item.bottom<=list.bottom
  })
  assert.ok(await selectedVisible(),'selected row stays visible after clearing search')
  await shot('items-dark')
  await editor.fill(srDefault.replace('^{2}','^{8}'))
  await code.click()
  await valid()
  const projection = await doc.inputValue()
  assert.ok(projection.includes('^{8}') && !projection.includes('fixture.js'))
  await doc.fill(projection.replace('^{8}','^{9}'))
  await items.click()
  assert.match(await editor.inputValue(),/\^\{9\}/)
  await code.click()
  await doc.fill('[')
  await items.click()
  await confirm('继续编辑')
  assert.equal(await doc.inputValue(),'[')
  await items.click()
  await confirm('放弃本次源码修改')
  assert.match(await editor.inputValue(),/\^\{9\}/)
  await code.click()
  await resetDoc.click()
  const initial = await doc.inputValue()
  assert.ok(initial.includes(srDefault))
  await doc.fill(initial.replace(srDefault,srDefault.replace('"mA"','"!"')))
  await page.locator('.ls-snippet-status.ls-snippet-error').filter({hasText:/\d+:\d+/}).waitFor()
  assert.ok(await saveDoc.isDisabled())
  const errLineMatch = (await status.textContent()).match(/\((\d+):(\d+)\)/)
  assert.ok(errLineMatch)
  const docErrorHighlight = await highlightMetrics(doc)
  assert.equal(docErrorHighlight.wrap, 'off')
  assert.equal(docErrorHighlight.sameMetrics, true, 'whole editor textarea and mirror must share exact typography and padding')
  assert.equal(docErrorHighlight.textMatch, true, 'whole mirror text must match document textarea value')
  assert.deepEqual(docErrorHighlight.errorLines, [Number(errLineMatch[1])], 'whole editor must mark issue.line on validation failure')
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-comment'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-key'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-literal'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-string'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-escape'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-placeholder'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-regex'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-keyword'))
  assert.ok(docErrorHighlight.tokens.includes('ls-tok-number'))
  assert.ok(docErrorHighlight.scrollHeightDiff <= 2, `whole scrollHeight drift: ${docErrorHighlight.scrollHeightDiff}`)
  const scrollSync = await doc.evaluate(async textarea => {
    const highlight = textarea.closest('.ls-code-editor').querySelector('.ls-code-highlight')
    const targetTop = Math.min(420, Math.max(0, textarea.scrollHeight - textarea.clientHeight))
    const targetLeft = Math.min(120, Math.max(0, textarea.scrollWidth - textarea.clientWidth))
    textarea.scrollTop = targetTop
    textarea.scrollLeft = targetLeft
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return {
      expectedTop: textarea.scrollTop,
      actualTop: highlight.scrollTop,
      expectedLeft: textarea.scrollLeft,
      actualLeft: highlight.scrollLeft,
    }
  })
  assert.ok(scrollSync.expectedTop > 0, 'document should be vertically scrollable for scroll sync check')
  assert.equal(scrollSync.actualTop, scrollSync.expectedTop, 'highlight scrollTop must match textarea scrollTop')
  assert.equal(scrollSync.actualLeft, scrollSync.expectedLeft, 'highlight scrollLeft must match textarea scrollLeft')
  const errLineTop = Number(errLineMatch[1])
  await doc.evaluate((textarea, line) => {
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 21
    textarea.scrollTop = Math.max(0, (line - 4) * lineHeight)
    textarea.scrollLeft = 0
  }, errLineTop)
  await doc.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await shot('source-error-dark')
  const bare = '{trigger:"mineB6",replacement:"x",options:"mA"}'
  const withBare = initial.replace(/\]\s*$/,bare+']')
  await doc.fill(withBare)
  await valid()
  assert.deepEqual((await highlightMetrics(doc)).errorLines, [], 'fixing invalid source must clear error line')
  await doc.evaluate(node=>{node.scrollTop=0;node.scrollLeft=0})
  await doc.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await shot('source-dark')
  await saveDoc.click()
  await saved()
  assert.match((await store.settings()).rows.find(row=>row.trigger==='mineB6').id,/^user:/)

  // PR5-001 回归：源码新增裸规则 → 条目编辑 replacement → 批量启停 → 切回源码与保存均保留编辑、启停态与勾选一致
  const unsavedBare = '{trigger:"draftBulk",replacement:"original",options:"mA"}'
  const docBeforeBulk = await doc.inputValue()
  await doc.fill(docBeforeBulk.replace(/\]\s*$/, '  ' + unsavedBare + ',\n]'))
  await valid()
  await items.click()
  await search.fill('draftBulk')
  await page.getByRole('button', { name: 'draftBulk mA', exact: true }).click()
  const editedBare = '{trigger:"draftBulk",replacement:"edited",options:"mA"}'
  await editor.fill(editedBare)
  const bulkCheck = page.getByRole('checkbox', { name: '勾选 draftBulk', exact: true })
  await bulkCheck.check()
  await page.getByText('已选 1 项', { exact: true }).waitFor()
  await bulk.getByRole('button', { name: '停用', exact: true }).click()
  assert.equal(await editor.inputValue(), editedBare, 'bulk disable must preserve pending replacement edit on unsaved bare rule')
  assert.equal(await checkbox.isChecked(), false, 'bulk disable must update enabled checkbox')
  assert.equal(await bulkCheck.isChecked(), true, 'bulk disable must keep unsaved bare rule checked')
  await page.getByText('已选 1 项', { exact: true }).waitFor()
  await page.getByRole('button', { name: /draftBulk mA 已停用/, exact: true }).waitFor()
  await bulk.getByRole('button', { name: '启用', exact: true }).click()
  assert.equal(await editor.inputValue(), editedBare, 'subsequent bulk enable must still preserve pending edit')
  assert.equal(await checkbox.isChecked(), true)
  assert.equal(await bulkCheck.isChecked(), true)
  await bulk.getByRole('button', { name: '停用', exact: true }).click()
  assert.equal(await checkbox.isChecked(), false)
  await code.click()
  await valid()
  const projectedBulkSource = await doc.inputValue()
  assert.match(projectedBulkSource, /id:\s*null,\s*enabled:\s*false,\s*rule:\s*\{trigger:"draftBulk",replacement:"edited",options:"mA"\}/)
  assert.equal(projectedBulkSource.includes('replacement:"original"'), false)
  await items.click()
  await search.fill('draftBulk')
  await button('保存全部修改').click()
  await saved()
  const persistedBulk = (await store.settings()).rows.find(row => row.trigger === 'draftBulk')
  assert.ok(persistedBulk && /^user:/.test(persistedBulk.id))
  assert.equal(persistedBulk.enabled, false)
  assert.match(persistedBulk.source, /"edited"/)
  const diskData = JSON.parse(await readFile(file, 'utf8'))
  const diskBulk = (diskData.entries ?? []).find(row => row.id === persistedBulk.id)
  assert.ok(diskBulk, 'persisted unsaved bare rule must exist in snippets.json entries')
  assert.equal(diskBulk.enabled, false)
  assert.match(diskBulk.source, /"edited"/)
  assert.equal(diskBulk.source.includes('"original"'), false)
  await search.fill('')
  await code.click()
  await valid()
  const omit = (await doc.inputValue()).split('\n').filter(line=>!line.includes(srDefault)).join('\n')
  await doc.fill(omit)
  await valid()
  await saveDoc.click()
  await confirm('保存源码')
  await saved()
  assert.equal((await store.settings()).removed[0].id,square.id)
  await doc.fill('[]')
  await valid()
  await saveDoc.click()
  await page.keyboard.press('Escape')
  await resetDoc.click()
  assert.match(await doc.inputValue(),/mineB6/)
  await items.click()
  await search.fill('')
  await page.getByRole('checkbox',{name:'勾选 @a',exact:true}).check()
  await page.getByRole('checkbox',{name:'勾选 mineB6',exact:true}).check()
  await remove.click()
  assert.match(await dialog.innerText(),/1 条内置预设.*1 条自定义片段/s)
  await confirm('取消')
  await clear.click()
  await page.addStyleTag({content:`:root {--vscode-foreground:#24292f;--vscode-editor-background:#fff;
    --vscode-descriptionForeground:#515963;--vscode-input-background:#fff;--vscode-input-foreground:#18212b;
    --vscode-button-secondaryBackground:#e3e8ee;--vscode-button-secondaryForeground:#21262d;
    --vscode-list-hoverBackground:#edf1f5;--vscode-list-activeSelectionBackground:#cee8ff;
    --vscode-list-activeSelectionForeground:#14253e;--vscode-errorForeground:#b82723;--vscode-focusBorder:#126ec0}`})
  assert.ok(await selectedVisible(),'selected row stays visible after switching modes')
  await shot('items-light')
  await code.click()
  await doc.fill((await doc.inputValue())+'\n// unfinished')
  await valid()
  await doc.evaluate(node=>{node.scrollTop=0;node.scrollLeft=0})
  await doc.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await doc.evaluate(node => node.closest('.ls-code-editor').querySelector('.ls-code-highlight').scrollTop), 0)
  await shot('source-light')
  await restore.click()
  assert.equal(await button('取消').evaluate(el=>document.activeElement===el),true)
  assert.match(await dialog.innerText(),/未保存.*丢弃/)
  assert.ok(await dialog.getByRole('radio').first().isChecked())
  await page.keyboard.press('Escape')
  assert.match(await doc.inputValue(),/unfinished/)
  await restore.click()
  await confirm('恢复预设')
  await saved()
  const restored=await store.settings()
  assert.equal(restored.removed.length,0)
  assert.equal(restored.linked.rules,'file:///fixture.js')
  assert.ok(restored.rows.some(r=>r.trigger==='mineB6'))
  assert.equal(restored.preferences.autoFraction,false)
  await restore.click()
  await dialog.getByRole('radio').last().check()
  await dialog.screenshot({path:local('../out/test/restore-light.jpg'),quality:84})
  await confirm('恢复出厂状态')
  await saved()
  const factory=await store.settings()
  assert.deepEqual(factory.linked,{})
  assert.equal(factory.rows.length,defaults.length)
  assert.equal(factory.preferences.autoFraction,true)
  assert.equal(await page.getByText('file:///fixture.js',{exact:true}).count(),0)
  const conflict=(await doc.inputValue())+'\n// my work'
  await doc.fill(conflict)
  await valid()
  await secondWindow.savePreferences({autoFraction:false})
  await saveDoc.click()
  await status.getByText('其他窗口',{exact:false}).waitFor()
  assert.equal(await doc.inputValue(),conflict)
  assert.equal((await store.settings()).preferences.autoFraction,false)
  assert.deepEqual(errors,[])
  console.log('PASS: B6 modes, guarded source, tombstones, restores, conflicts and theme screenshots')
  console.log('PASS: actual settings bundle renders, edits, disables, adds, validates, restores and updates live snippets')
} finally {
  store.releaseWatchers()
  await browser.close()
  await rm(directory, { recursive: true })
}
