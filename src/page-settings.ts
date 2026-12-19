import { defineAddonPage } from 'vsidian-addon-sdk'
import { snippetTopics, type SaveSettingsResult, type SaveSnippet, type SaveSnippetResult, type SnippetManagement,
  type SettingsSnippet, type SettingsSnippets, type DocumentFailure, type SaveDocumentResult, type ValidateDocumentResult } from './snippet-protocol.ts'
import { SnippetDraft } from './snippet-draft.ts'
import { SnippetSourceError } from './snippet-source.ts'
import type { DocumentDiff } from './snippet-document.ts'
import { snippetSettingsText } from './settings-text.ts'
import { mountSettingsDirectory } from './settings-directory.ts'
import { mountHighlightedEditor } from './snippet-highlight.ts'
import './settings.css'

const newSource = '{\n  trigger: "",\n  replacement: "",\n  options: "mA",\n}'

function element<K extends keyof HTMLElementTagNameMap>(tag: K, name?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (name) node.className = name
  return node
}

function actionButton(text: string, style = 'ls-secondary'): HTMLButtonElement {
  const button = element('button', style)
  button.type = 'button'
  button.textContent = text
  return button
}

defineAddonPage('ONEGAYI.vsidian-latex-suite', async sdk => {
  const root = sdk.mountRoot()
  if (!root) throw new Error('Missing Latex Suite settings mount root')
  const language = sdk.locale?.get() ?? 'en'
  const copy = snippetSettingsText(language)
  const { label } = copy
  const section = element('section', 'ls-snippets ls-snippet-panel')
  const header = element('header', 'ls-snippet-head')
  const modes = element('div', 'ls-modes')
  modes.setAttribute('role', 'group')
  modes.setAttribute('aria-label', label.title)
  const items = actionButton(label.items)
  const code = actionButton(label.code)
  modes.append(items, code)
  const tools = element('div', 'ls-snippet-actions')
  const add = actionButton(label.add, 'ls-primary')
  const globalRestore = actionButton(label.restoreAll)
  tools.append(add, globalRestore)
  header.append(modes, tools)
  const linked = element('details', 'ls-linked')
  const summary = element('summary')
  summary.textContent = label.linked
  const location = element('code')
  linked.append(summary, location)
  const filters = element('div', 'ls-filters')
  const categories = ['all','custom','builtin','modified','disabled','removed'] as const
  type Category = typeof categories[number]
  let category: Category = 'all'
  const chips = categories.map(key => {
    const chip = actionButton(label[key])
    chip.addEventListener('click', () => {
      category = key
      checked.clear()
      search.value = ''
      select(matchingRows()[0])
    })
    filters.append(chip)
    return chip
  })
  const status = element('p', 'ls-snippet-status')
  status.setAttribute('role', 'status')
  status.textContent = label.load

  const grid = element('div', 'ls-snippet-grid')
  grid.hidden = true
  const search = element('input', 'ls-snippet-search')
  search.type = 'search'
  search.placeholder = label.search
  search.setAttribute('aria-label', label.search)
  const list = element('div', 'ls-snippet-list')
  list.setAttribute('role', 'group')
  list.setAttribute('aria-label', label.list)
  const selection = element('div', 'ls-snippet-selection')
  const resultsLabel = element('label')
  const all = element('input')
  all.type = 'checkbox'
  resultsLabel.append(all, label.selectResults)
  const count = element('span', 'ls-snippet-count')
  count.setAttribute('aria-live', 'polite')
  const clear = actionButton(label.clearSelection, 'ls-snippet-quiet')
  selection.append(resultsLabel, count, clear)
  const bulk = element('div', 'ls-snippet-bulk')
  bulk.setAttribute('role', 'group')
  bulk.setAttribute('aria-label', label.batchActions)
  const enableSelected = actionButton(label.batchEnable)
  const disableSelected = actionButton(label.batchDisable)
  const removeSelected = actionButton(label.deleteSelected, 'ls-snippet-danger')
  const restoreSelected = actionButton(label.restoreSelected)
  bulk.append(enableSelected, disableSelected, removeSelected, restoreSelected)
  const toolbar = element('div', 'ls-snippet-toolbar')
  toolbar.append(search, selection, bulk)

  const form = element('form', 'ls-snippet-form')
  const heading = element('div', 'ls-snippet-detail-head')
  const selectedTitle = element('code')
  const origin = element('span', 'ls-snippet-tag')
  const enabledLabel = element('label', 'ls-snippet-enable')
  const enabled = element('input')
  enabled.type = 'checkbox'
  const enabledText = element('span')
  enabledText.textContent = label.enabled
  enabledLabel.append(enabled, enabledText)
  heading.append(selectedTitle, origin, enabledLabel)

  const source = element('textarea', 'ls-snippet-source')
  source.spellcheck = false
  source.setAttribute('aria-label', label.source)
  const hint = element('p', 'ls-snippet-hint')
  const actions = element('div', 'ls-snippet-actions')
  const save = element('button', 'ls-primary')
  save.type = 'submit'
  save.textContent = label.save
  const restore = element('button', 'ls-secondary')
  restore.type = 'button'
  restore.textContent = label.restore
  const removeOne = actionButton(label.deleteOne, 'ls-snippet-danger')
  const discard = actionButton(label.discard)
  actions.append(save, discard, restore, removeOne)
  form.append(heading, source, hint, actions)
  const sourceHighlight = mountHighlightedEditor(source, { wrap: true })
  grid.append(toolbar, list, form)
  const whole = element('div', 'ls-whole')
  const instructions = element('p', 'ls-snippet-hint')
  instructions.textContent = label.sourceHint
  const documentText = element('textarea', 'ls-snippet-source')
  documentText.spellcheck = false
  documentText.wrap = 'off'
  documentText.setAttribute('aria-label', label.document)
  const feedback = element('div', 'ls-feedback')
  const badge = element('span', 'ls-validation')
  const changes = element('span')
  feedback.setAttribute('aria-live', 'polite')
  feedback.append(badge, changes)
  const footer = element('div', 'ls-snippet-actions ls-footer')
  const saveDoc = actionButton(label.saveSource, 'ls-primary')
  const resetDoc = actionButton(label.resetSource)
  footer.append(saveDoc, resetDoc)
  whole.append(instructions, documentText)
  const docHighlight = mountHighlightedEditor(documentText, { wrap: false })
  sdk.onDispose(() => {
    sourceHighlight.dispose()
    docHighlight.dispose()
  })
  const dialog = element('dialog', 'ls-snippet-dialog')
  section.append(header, linked, filters, grid, whole, feedback, status, footer, dialog)
  root.append(section)

  const initial = await sdk.channel.request(snippetTopics.settings, null)
  if (!initial.ok) {
    if (initial.reason !== 'released') report(label.unavailable, true)
    return
  }
  let state = initial.result as SettingsSnippets
  const draft = SnippetDraft.fromSettings(state)
  const checked = new Set<string>()
  const checks = new Map<string, HTMLInputElement>()
  let rows = state.rows
  let removed = state.removed
  let selected: SettingsSnippet | null | undefined
  let saving = false
  let sourceMode = false
  let diff: DocumentDiff | undefined
  let checkpoint = draft.document
  let checkpointSource = draft.buffer.source
  let timer: ReturnType<typeof setTimeout> | undefined
  const staged = () => draft.buffer.status !== 'synced'
  const modified = (row: SettingsSnippet) => row.original !== null && row.original !== row.source
  const isRemoved = () => category === 'removed'

  function report(text: string, error = false) {
    status.textContent = text
    status.classList.toggle('ls-snippet-error', error)
  }

  function errorText(issue: DocumentFailure['issue']) {
    switch (issue.code) {
      case 'storage': return label.storage + ' ' + issue.detail
      case 'locked': return label.locked + ' ' + issue.path
      case 'file-timeout': return label.fileTimeout
      case 'preferences': return label.unavailable
      case 'conflict': return label.conflict
      default: return copy.issue[issue.code] + (issue.field ? ' ' + issue.field : '')
        + (issue.line ? ' (' + issue.line + ':' + issue.column + ')' : '')
    }
  }

  function matchingRows() {
    const query = search.value.trim().toLowerCase()
    return (isRemoved() ? removed : rows).filter(row => {
      if (category === 'custom' && row.original !== null || category === 'builtin' && !row.original ||
        category === 'modified' && !modified(row) || category === 'disabled' && row.enabled) return false
      return !query || (row.trigger + ' ' + row.description).toLowerCase().includes(query)
    })
  }

  function updateSelection() {
    let visibleCount = 0
    for (const [id, input] of checks) {
      input.checked = checked.has(id)
      input.disabled = saving
      if (input.checked) visibleCount++
    }
    all.checked = checks.size > 0 && visibleCount === checks.size
    all.indeterminate = visibleCount > 0 && !all.checked
    all.disabled = saving || checks.size === 0
    const text = copy.selectionCount(checked.size)
    if (count.textContent !== text) count.textContent = text
    clear.disabled = enableSelected.disabled = disableSelected.disabled = removeSelected.disabled =
      restoreSelected.disabled = saving || checked.size === 0
    removeSelected.hidden = enableSelected.hidden = disableSelected.hidden = isRemoved()
    restoreSelected.hidden = !isRemoved()
  }

  function drawList() {
    checks.clear()
    const rows = matchingRows()
    const items = rows.map(row => {
      const item = element('div', 'ls-snippet-row')
      const check = element('input', 'ls-snippet-check')
      check.type = 'checkbox'
      check.setAttribute('aria-label', copy.selectRule(row.trigger))
      checks.set(row.id, check)
      check.addEventListener('change', () => {
        if (check.checked) checked.add(row.id)
        else checked.delete(row.id)
        updateSelection()
      })
      const button = element('button', 'ls-snippet-rule')
      button.type = 'button'
      button.setAttribute('aria-pressed', row.id === selected?.id ? 'true' : 'false')
      const key = element('code')
      key.textContent = row.trigger
      const options = element('small')
      options.textContent = row.options
      button.append(key, options)
      if (!row.enabled && !isRemoved()) {
        const disabled = element('small')
        disabled.className = 'ls-snippet-disabled'
        disabled.textContent = label.disabled
        button.append(disabled)
      }
      button.disabled = saving
      button.addEventListener('click', () => select(row))
      item.append(check, button)
      return item
    })
    if (items.length) {
      list.replaceChildren(...items)
      const active = list.querySelector<HTMLButtonElement>('[aria-pressed=true]')
      if (active && !sourceMode) {
        const rect = active.getBoundingClientRect()
        const frame = list.getBoundingClientRect()
        if (rect.top < frame.top || rect.bottom > frame.bottom) {
          list.scrollTop += rect.top - frame.top - (frame.height - rect.height) / 2
        }
      }
    } else {
      const noResults = element('p', 'ls-snippet-empty')
      noResults.textContent = label.empty
      list.replaceChildren(noResults)
    }
    updateSelection()
  }

  function updateControls() {
    const tombstone = isRemoved()
    const unsaved = staged()
    const edit = draft.edits.get(selected?.id ?? null)
    const baseline = selected && state.rows.find(row => row.id === selected!.id)
    const changed = selected && (selected.source !== baseline?.source || selected.enabled !== baseline?.enabled)
    whole.hidden = !sourceMode
    grid.hidden = filters.hidden = sourceMode
    footer.hidden = !sourceMode && !unsaved
    saveDoc.textContent = sourceMode ? label.saveSource : label.saveAll
    feedback.hidden = !sourceMode
    items.setAttribute('aria-pressed', String(!sourceMode))
    code.setAttribute('aria-pressed', String(sourceMode))
    for (const button of [items, code, add, globalRestore, ...chips, restore, removeOne, discard]) button.disabled = saving
    chips.forEach((chip,i) => chip.setAttribute('aria-pressed',String(categories[i] === category)))
    chips.at(-1)!.textContent = label.removed + ' (' + removed.length + ')'
    linked.hidden = !state.linked.rules
    location.textContent = state.linked.rules ?? ''
    form.hidden = selected === undefined
    enabledLabel.hidden = tombstone
    enabled.disabled = saving
    source.readOnly = saving || tombstone
    documentText.readOnly = saving
    save.hidden = tombstone || unsaved
    save.disabled = saving || (selected !== null && !edit)
    removeOne.hidden = tombstone || !selected
    removeOne.textContent = selected?.original ? label.removePreset : label.deleteOne
    discard.hidden = tombstone || (!edit && !changed && selected !== null)
    restore.hidden = !selected?.original || (!tombstone && !modified(selected) && selected.enabled)
    restore.textContent = tombstone ? label.restorePreset : label.restore
    saveDoc.disabled = saving || (sourceMode && !draft.canSave)
    resetDoc.disabled = saving || !draft.dirty
    for (const button of list.querySelectorAll('button')) button.disabled = saving
    updateSelection()
  }

  function select(row: SettingsSnippet | null | undefined, message?: string) {
    selected = row
    const edit = draft.edits.get(row?.id ?? null)
    source.value = edit?.source ?? row?.source ?? newSource
    enabled.checked = edit?.enabled ?? row?.enabled ?? true
    selectedTitle.textContent = row?.trigger ?? label.newTitle
    origin.textContent = row?.original ? label.builtin : label.custom
    hint.textContent = isRemoved() ? [row?.description, label.removedHint].filter(Boolean).join(' · ')
      : row?.original && /\breplacement:\s*(?:function\b|\([^)]*\)\s*=>)/.test(row.original) ? label.functionHint : label.hint
    source.removeAttribute('aria-invalid')
    sourceHighlight.setErrorLine(null)
    sourceHighlight.sync()
    updateControls()
    drawList()
    report(message ?? (draft.dirty ? label.pending : ''))
  }

  function redraw(prefer = selected?.id, message?: string) {
    rows = draft.items(state)
    const present = new Set(rows.map(r => r.id))
    removed = [...state.rows,...state.removed].filter(r => r.original && !present.has(r.id))
      .map(row => ({ ...row, source: row.original!, enabled: false }))
    const visible = matchingRows()
    select(visible.find(row => row.id === prefer) ?? visible[0], message)
  }

  function editItem() {
    const id = selected?.id ?? null
    const value = draft.fromTextarea(source.value)
    const patch = {
      ...(value !== selected?.source ? { source: value } : {}),
      ...(enabled.checked !== selected?.enabled ? { enabled: enabled.checked } : {}),
    }
    if (Object.keys(patch).length) draft.edits.set(id, patch)
    else draft.edits.delete(id)
    source.removeAttribute('aria-invalid')
    sourceHighlight.setErrorLine(null)
    report(draft.dirty ? label.pending : '')
    updateControls()
  }

  function ask(title: string, body: string, yes: string, no = label.cancel, options?: HTMLElement) {
    const heading = element('h4')
    heading.textContent = title
    const note = element('p')
    note.textContent = body
    note.hidden = !body
    const buttons = element('div', 'ls-snippet-actions')
    const cancel = actionButton(no)
    const confirm = actionButton(yes, 'ls-snippet-danger')
    cancel.autofocus = true
    buttons.append(cancel, confirm)
    dialog.setAttribute('aria-label', title)
    dialog.replaceChildren(heading, ...(options ? [options] : []), note, buttons)
    dialog.returnValue = ''
    cancel.onclick = () => dialog.close()
    confirm.onclick = () => { report(''); dialog.close('accept') }
    const answer = new Promise<boolean>(resolve => dialog.addEventListener('close',
      () => resolve(dialog.returnValue === 'accept'), { once: true }))
    dialog.showModal()
    cancel.focus()
    return { answer, confirm }
  }

  async function change(topic: string, payload: unknown) {
    if (saving) return
    saving = true
    updateControls()
    report(label.saving)
    const outcome = await sdk.channel.request(topic, payload)
    saving = false
    updateControls()
    if (!outcome.ok) { report(label.unavailable,true); return }
    const result = outcome.result as SaveSnippetResult | SaveDocumentResult | SaveSettingsResult
    if (!result.ok) {
      report(errorText(result.issue), true)
      const line = 'line' in result.issue ? result.issue.line ?? null : null
      if (topic === snippetTopics.save) {
        source.setAttribute('aria-invalid','true')
        sourceHighlight.setErrorLine(line)
      } else if (topic === snippetTopics.saveDocument) {
        docHighlight.setErrorLine(line)
      }
      return
    }
    return result
  }

  function receive(next: SettingsSnippets) {
    if (next.revision < state.revision) return
    // An options-only save can advance the token, but never rebase over unseen peer edits.
    if (draft.dirty && next.source !== state.source) {
      report(label.conflict, true)
      state = { ...state, linked: next.linked, preferences: next.preferences }
    } else {
      state = next
      if (draft.dirty) {
        draft.baseRevision = next.revision
        draft.baseToken = next.storeVersion
      } else {
        draft.accept({ ok: true, state })
        checkpoint = draft.document
        checkpointSource = draft.buffer.source
        redraw()
        showBuffer()
      }
    }
    updateControls()
  }

  function adopt(next: SettingsSnippets, preserveEdits = false, prefer = selected?.id) {
    const keep = preserveEdits ? [...draft.edits] : []
    state = next
    draft.accept({ok:true,state})
    for (const [id, patch] of keep) if (!id || state.rows.some(row => row.id === id)) draft.edits.set(id,patch)
    diff = undefined
    showBuffer()
    redraw(prefer, label.saved)
  }

  async function manage(action: SnippetManagement['action'], ids: string[]) {
    if (staged()) {
      // A valid unsaved document remains one atomic change set until Save all.
      if (action === 'restore') draft.restore(ids)
      else draft.replace({ rows: draft.document.rows.flatMap(row => {
        if (!ids.includes(draft.key(row))) return [row]
        return action === 'delete' ? [] : [{ ...row, enabled: action === 'enable' }]
      }) })
    } else {
      const result = await change(snippetTopics.manage, {action, ids})
      if (!result) return
      state = result.state
    }
    for (const id of ids) {
      const edit = draft.edits.get(id)
      if (action === 'delete' || action === 'restore') checked.delete(id)
      else if (edit?.source !== undefined) { draft.edits.set(id,{source:edit.source}); continue }
      draft.edits.delete(id)
    }
    if (staged()) redraw()
    else adopt(state,true)
    if (action === 'delete') search.focus()
  }

  async function askDelete(targets: SettingsSnippet[]) {
    const builtin = targets.filter(r => r.original).length
    const custom = targets.length - builtin
    const names = targets.slice(0,3).map(r=>r.trigger).join(', ') + (targets.length > 3 ? '…' : '')
    const {answer} = ask(!builtin ? label.deleteTitle : custom ? label.mixed : label.presetTitle,
      copy.deletePrompt(builtin,custom) + '\n' + names, custom ? label.deleteConfirm : label.removePreset)
    if (await answer) await manage('delete', targets.map(r=>r.id))
  }

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (save.disabled || save.hidden) return
    const id = selected?.id ?? null
    const payload: SaveSnippet = id === null
      ? { id, source: source.value, enabled: enabled.checked } : { id, ...draft.edits.get(id) }
    const result = await change(snippetTopics.save,payload)
    if (!result || !('selected' in result) || typeof result.selected !== 'string') return
    draft.edits.delete(id)
    if (!id) { category = 'all'; search.value = '' }
    adopt(result.state,true,result.selected)
  })

  search.oninput = drawList
  source.oninput = enabled.onchange = editItem
  all.onchange = () => {
    for (const id of checks.keys()) {
      if (all.checked) checked.add(id)
      else checked.delete(id)
    }
    updateSelection()
  }
  clear.onclick = () => { checked.clear(); drawList(); all.focus() }
  enableSelected.onclick = () => void manage('enable',[...checked])
  disableSelected.onclick = () => void manage('disable',[...checked])
  restoreSelected.onclick = () => void manage('restore',[...checked])
  restore.onclick = () => void manage('restore',[selected!.id])
  removeSelected.onclick = () => void askDelete(rows.filter(row=>checked.has(row.id)))
  removeOne.onclick = () => void askDelete([selected!])
  discard.onclick = () => {
    const id = selected?.id ?? null
    draft.edits.delete(id)
    if (id && staged()) {
      const saved = state.rows.find(row => row.id === id)
      draft.replace({rows:draft.document.rows.flatMap(row=>draft.key(row) === id ? saved ? [saved] : [] : [row])})
    }
    redraw()
  }

  function showBuffer() {
    documentText.value = draft.buffer.source
    docHighlight.sync()
    showValidation()
  }

  function showValidation() {
    const {status} = draft.buffer
    documentText.setAttribute('aria-invalid',String(status === 'invalid'))
    docHighlight.setErrorLine(status === 'invalid' && 'line' in draft.buffer.issue ? draft.buffer.issue.line ?? null : null)
    badge.dataset.state = status
    badge.textContent = status === 'checking' ? label.checking : status === 'invalid' ? label.invalid : label.valid
    changes.textContent = diff && status === 'valid' ? copy.summary(diff) : ''
    updateControls()
  }

  async function validate(version: number) {
    const outcome = await sdk.channel.request(snippetTopics.validateDocument, {source:draft.buffer.source})
    if (version !== draft.buffer.version) return false
    if (!outcome.ok) {
      report(label.unavailable,true)
      return false
    }
    const result = outcome.result as ValidateDocumentResult
    if (!draft.checked(version,result)) return false
    diff = result.ok ? result.diff : undefined
    if (result.ok && draft.buffer.source === state.source) draft.reset()
    report(result.ok ? '' : errorText(result.issue), !result.ok)
    showValidation()
    return result.ok
  }

  documentText.oninput = () => {
    clearTimeout(timer)
    const version = draft.edit(draft.fromTextarea(documentText.value))
    showValidation()
    report('')
    timer = setTimeout(() => void validate(version),200)
  }

  async function project() {
    clearTimeout(timer)
    let text: string
    try {
      text = sourceMode ? draft.fromTextarea(documentText.value) : draft.project()
    } catch (error) {
      if (!(error instanceof SnippetSourceError)) throw error
      source.setAttribute('aria-invalid','true')
      sourceHighlight.setErrorLine(error.issue.line ?? null)
      report(errorText(error.issue),true)
      return false
    }
    saving = true
    updateControls()
    const checked = await sdk.channel.request(snippetTopics.validateDocument, {source:text})
    saving = false
    updateControls()
    if (!checked.ok) { report(label.unavailable,true); return false }
    const result = checked.result as ValidateDocumentResult
    if (!result.ok) {
      if (sourceMode) {
        draft.checked(draft.edit(text),result)
        showValidation()
      } else {
        source.setAttribute('aria-invalid','true')
        sourceHighlight.setErrorLine(null)
      }
      report(errorText(result.issue),true)
      return false
    }
    draft.edits.clear()
    if (text === state.source) draft.reset()
    else draft.checked(draft.edit(text),result)
    diff = result.diff
    showBuffer()
    return true
  }

  async function switchMode(next: boolean) {
    if (next === sourceMode) return true
    if (!await project()) {
      if (!sourceMode || draft.buffer.status !== 'invalid') return false
      const prompt = ask(label.invalidTitle, errorText(draft.buffer.issue),label.discardSource,label.keepEditing)
      if (!await prompt.answer) { documentText.focus(); return false }
      if (checkpointSource === state.source) draft.reset()
      else draft.checked(draft.edit(checkpointSource), { ok:true, document:checkpoint })
    }
    if (next) {
      checkpoint = draft.document
      checkpointSource = draft.buffer.source
    }
    sourceMode = next
    checked.clear()
    if (next) {
      report('')
      updateControls()
      docHighlight.sync()
    } else redraw()
    return true
  }

  items.onclick = () => void switchMode(false)
  code.onclick = () => void switchMode(true)
  add.onclick = async () => {
    if (!await switchMode(false)) return
    category = 'all'
    checked.clear()
    search.value = ''
    select(null)
    source.focus()
  }

  resetDoc.onclick = () => {
    clearTimeout(timer)
    draft.reset()
    checkpoint = draft.document
    checkpointSource = draft.buffer.source
    diff = undefined
    showBuffer()
    redraw()
  }

  saveDoc.onclick = async () => {
    if (!await project() || !diff) return
    if (!sourceMode) redraw()
    if (diff.removedBuiltins || diff.deletedCustom || !draft.document.rows.length) {
      const prompt = ask(label.confirmSource,copy.summary(diff) + '\n' +
        copy.deletePrompt(diff.removedBuiltins,diff.deletedCustom),label.saveSource)
      if (!await prompt.answer) return
    }
    const result = await change(snippetTopics.saveDocument,{source:draft.buffer.source,...draft.base})
    if (result) {
      checked.clear()
      adopt(result.state)
      checkpoint = draft.document
      checkpointSource = draft.buffer.source
    }
  }

  globalRestore.onclick = async () => {
    const options = element('div','ls-restore-options')
    function option(title:string, text:string, first:boolean) {
      const card = element('label')
      const radio = element('input')
      radio.type = 'radio'
      radio.name = 'restoreScope'
      radio.checked = first
      const body = element('span')
      const strong = element('strong')
      strong.textContent = title
      const note = element('span','ls-snippet-hint')
      note.textContent = text
      body.append(strong,note)
      card.append(radio,body)
      options.append(card)
      return radio
    }
    const presets = state.rows.filter(r=>r.original)
    option(label.presetsOnly,copy.presetCount(presets.filter(modified).length,
      presets.filter(r=>!r.enabled).length, state.removed.length) + ' ' + label.retain,true)
    const factory = option(label.factory,copy.factoryCount(state.rows.length-presets.length) + ' ' + label.factoryHint,false)
    const prompt = ask(label.restoreTitle,draft.dirty ? label.discardWarning : '',label.confirmRestore,label.cancel,options)
    prompt.confirm.className = 'ls-primary'
    options.onchange = () => {
      prompt.confirm.textContent = factory.checked ? label.factory : label.confirmRestore
      prompt.confirm.className = factory.checked ? 'ls-snippet-danger' : 'ls-primary'
    }
    if (!await prompt.answer) return
    const result = await change(snippetTopics.restore, {scope:factory.checked ? 'factory' : 'builtins',...draft.base})
    if (!result) return
    clearTimeout(timer)
    checked.clear()
    category = 'all'
    search.value = ''
    adopt(result.state)
    checkpoint = draft.document
    checkpointSource = draft.buffer.source
    if (factory.checked) refreshOptions()
  }

  select(state.rows[0])
  const refreshOptions = mountSettingsDirectory(root, section, sdk, language, () => state, receive)
})
