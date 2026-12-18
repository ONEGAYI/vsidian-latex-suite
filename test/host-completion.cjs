const assert = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const vscode = require('vscode')
const { chromium } = require('playwright')

// The stock test key hook has no Alt modifier or search-box target. Inspect only
// this throwaway VS Code profile, using its ephemeral loopback endpoint.
module.exports = async ({ open, waitFor, command }) => {
  const session = process.env.LS_HOST_SESSION
  const port = (await readFile(join(session,'user','DevToolsActivePort'),'utf8')).split('\n')[0].trim()
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port,{noDefaults:true})
  let frame, active
  const type = text => active.post({kind:'table.test.domType',text})
  const panel = () => active.state().then(s=>s?.paint?.suggestions)
  const expect = async label => waitFor('suggestion ' + label,async ()=>(await panel())?.activeLabel===label)
  const key = (key, extra={}) => frame.evaluate(({key,extra})=>{
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}))
  },{key,extra})
  const capture = async name => {
    const path = join(session,name+'.jpg')
    await frame.locator('.vsidian-suggestion').screenshot({path,quality:78,timeout:3500})
  }
  const locate = async needle => {
    await waitFor('Live webview ' + needle,async ()=>{
      for (const page of browser.contexts()[0].pages()) {
        for (const candidate of page.frames()) {
          if (await candidate.evaluate(text=>document.querySelector('.cm-content')?.textContent.includes(text),needle).catch(()=>false)) {
            frame=candidate
            return true
          }
        }
      }
    })
  }
  try {
    active=await open('completion.md','$x$',2)
    await locate('$x$')
    await frame.evaluate(()=>document.querySelector('.cm-content').focus())
    const popup=frame.locator('.ls-math-preview math')
    await popup.waitFor({timeout:3000})
    await frame.evaluate(()=>{
      window.overlaps=0
      window.checkFrame=()=>{
        if(document.querySelector('.ls-math-preview') && document.querySelector('.vsidian-suggestion')) window.overlaps++
        window.monitor=requestAnimationFrame(window.checkFrame)
      }
      window.checkFrame()
    })
    await type('\\')
    await expect('\\alpha')
    const preview=frame.locator('[data-suggestion-slot="preview"] math')
    await preview.waitFor({timeout:3000})
    assert.match(await preview.locator('annotation').textContent(),/x\\alpha/)
    await capture('commands')
    await key(']',{altKey:true,code:'BracketRight'})
    await waitFor('Alt+] My snippets',async()=> (await panel())?.itemCount===199)
    const alpha=frame.locator('.vsidian-suggestion-item').filter({hasText:'@a'}).first()
    assert.ok((await alpha.locator('.vsidian-suggestion-subtitle').allTextContents()).includes('\\alpha'))
    await capture('snippets')
    await key('[',{altKey:true,code:'BracketLeft'})
    await expect('\\alpha')
    await type('frac')
    await expect('\\frac')
    await key('Enter')
    await waitFor('completion enters numerator',async()=>active.doc.getText()==='$x\\frac{}{}$' && (await active.state()).selectionHead===8)
    await popup.waitFor({timeout:3000})
    assert.equal(await frame.evaluate(()=>window.overlaps),0)
    console.log('PASS: end slash, MathML try-on, Alt+] / Alt+[, Tabstop and zero overlap')
    await type('\\beg')
    await expect('\\begin')
    await frame.evaluate(()=>{window.flashes=0
      const sample=()=>{
        if(document.querySelector('.ls-math-preview')) window.flashes++
        window.switchMonitor=requestAnimationFrame(sample)
      }
      sample()
    })
    await type('in{')
    await waitFor('environment takeover',async()=> (await panel())?.itemCount===33)
    assert.equal(await frame.evaluate(()=>{cancelAnimationFrame(window.switchMonitor);return window.flashes}),0)
    await type('pma')
    await expect('pmatrix')
    await capture('environments')
    await key('Enter')
    await waitFor('paired matrix',()=>active.doc.getText().includes('\\begin{pmatrix}  \\end{pmatrix}'))
    await key('Tab')
    await waitFor('nested matrix Tab',()=>active.doc.getText().includes(' & '))
    await key('Enter',{shiftKey:true})
    await waitFor('exit nested matrix',async()=> (await active.state()).selectionHead===active.doc.getText().indexOf('}{}$'))
    await key('Tab')
    await waitFor('resume denominator',async()=> (await active.state()).selectionHead===active.doc.getText().length-2)
    assert.equal(await frame.evaluate(()=>{cancelAnimationFrame(window.monitor);return window.overlaps}),0)
    console.log('PASS: command-to-environment handoff, nested matrix cell, Shift+Enter and parent denominator')
    await type('\\alp')
    await expect('\\alpha')
    await key('Enter')
    await waitFor('alpha inside denominator',()=>active.doc.getText().endsWith('{\\alpha}$'))
    await key('Tab')
    await waitFor('outer fraction exit',async()=> (await active.state()).selectionHead===active.doc.getText().length-1)
    console.log('PASS: simple command preserves outer stop')

    active=await open('completion-undo.md','$z+1$',3)
    await locate('$z+1$')
    await type('\\alp')
    await expect('\\alpha')
    await key('Tab')
    await waitFor('alpha insertion',()=>active.doc.getText()==='$z+\\alpha1$')
    await active.post({kind:'table.test.history',op:'undo'})
    await waitFor('completion undo',()=>active.doc.getText()==='$z+\\alp1$')
    console.log('PASS: one undo restores command query')

    active=await open('math-browser.md','$b+2$',3)
    await locate('$b+2$')
    const catalog=(await command('addonCommands')).catalog
    const direct=catalog.find(item=>item.localId==='openMathBrowser')
    assert.deepEqual(direct.defaults,[])
    await active.post({kind:'keybindings.changed',overrides:{[direct.commandId]:['ctrl+alt+m']}})
    await frame.evaluate(()=>document.querySelector('.cm-content').focus())
    await key('m',{ctrlKey:true,altKey:true})
    await waitFor('browser shortcut, grid and focus',async()=>{
      const p=await panel()
      return p?.searchFocused && p.gridColumns===6 && p.cellPainted
    })
    await frame.locator('.vsidian-suggestion-cell math').first().waitFor({timeout:3000})
    await capture('browser')
    await frame.locator('[data-suggestion-slot] input[type=checkbox]').evaluate(box=>box.click())
    assert.equal(active.doc.getText(),'$b+2$')
    await key('Enter')
    await waitFor('continuous symbol keeps search open',async()=>active.doc.getText()==='$b+\\alpha2$' && (await panel())?.searchFocused)
    await key('ArrowDown')
    await key('ArrowRight')
    await expect('\\int')
    await key('Enter')
    await waitFor('grid insertion',async()=>active.doc.getText()==='$b+\\alpha\\int2$' && (await panel())?.searchFocused)
    await frame.locator('.vsidian-suggestion-search').fill('frac')
    await expect('\\frac')
    await key('Enter')
    await waitFor('parameter template closes continuous session',async()=>active.doc.getText()==='$b+\\alpha\\int\\frac{}{}2$' &&
      !(await panel()) && (await active.state()).selectionHead===active.doc.getText().indexOf('{}')+1)
    console.log('PASS: continuous insert checkbox, requery and template exit')
    console.log('PASS: browser shortcut, native six-column navigation and insertion')

    active=await open('settings-live.md','$bSix$',5)
    await vscode.commands.executeCommand('onegayi.vsidian.openSettings')
    await vscode.commands.executeCommand('workbench.action.moveEditorToNextGroup')
    await waitFor('settings alongside editor', async ()=>(await command('settingsPageInfo'))?.ready)
    let settings
    await waitFor('Latex Suite entry in settings sidebar',async()=>{
      for (const page of browser.contexts()[0].pages()) {
        for (const candidate of page.frames()) {
          if (await candidate.locator('.vsidian-settings-nav-item').filter({hasText:/latex suite/i}).first().isVisible().catch(()=>false)) {
            settings=candidate
            return true
          }
        }
      }
    })
    const click=async locator=>locator.click({timeout:4000})
    await click(settings.locator('.vsidian-settings-nav-item').filter({hasText:/latex suite/i}).first())
    await click(settings.locator('.ls-feature-link').first())
    await click(settings.locator('.ls-modes button').last())
    const source=settings.locator('.ls-whole textarea')
    await source.waitFor({timeout:4000})
    await source.fill((await source.inputValue()).replace(/\]\s*$/, '{trigger:"bSixX",replacement:"^{6}",options:"mA"}]'))
    await click(settings.locator('.ls-footer .ls-primary'))
    await settings.locator('.ls-snippet-panel .ls-snippet-status').filter({hasText:/Saved|已保存/}).waitFor({timeout:5000})
    await command('closeSettingsPage')
    await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup')
    await active.post({kind:'table.test.key',key:'X'})
    await waitFor('source save reaches existing editor',()=>active.doc.getText()==='$^{6}$')
    console.log('PASS: settings webview source save hot-loads a community rule in the same open editor')
  } catch(error) {
    console.error('Completion fixture:',active?.doc.getText(),await panel(),(await active?.state())?.selectionHead)
    if(frame) console.error('Focus:',await frame.evaluate(()=>document.activeElement.className).catch(()=>null))
    throw error
  } finally { await browser.close() }
}
