import type { EditorView } from '@codemirror/view'
import type { VsidianAddonPageSdk } from '../../types/vendor/shared/addonPage'
import type { AddonSuggestionContext, AddonSuggestionItem, AddonSuggestionRegistration } from '../../types/vendor/shared/addonSuggestions'
import type { Preferences } from '../preferences.ts'
import type { CompiledSnippet, Expansion } from '../snippets.ts'
import { completionCatalog, type CatalogItem } from './catalog.ts'
import { buildSnippetIndex, compareEmptyQuerySnippets, deriveSnippetIcon, type IndexedSnippet } from './snippet-index.ts'
import type { CompletionContext } from './context.ts'
import { rank } from './rank.ts'
import { expandTemplate, fillPreview, prepareExpansion, type ExpansionPlan, type Session } from './plan.ts'
import { environmentExpansion, environmentItems } from './environment-provider.ts'
import { browserItems, browserLayout, completionAction } from './browser-provider.ts'
import { cellRenderer, previewMount, type PreviewSession } from './preview.ts'

type Config = { preferences: Preferences; revision: number; variables: Readonly<Record<string, string>>; rules: CompiledSnippet[] }
type Bridge = {
  view(id: string): EditorView | null
  config(): Config
  context(view: EditorView): CompletionContext | null
  parent(view: EditorView): Session | null
  apply(view: EditorView, plan: ExpansionPlan): void
  owner: { claim(view: EditorView, signal: AbortSignal): void }
}
type Choice = { item: AddonSuggestionItem; template: string; shortcuts: readonly string[]
  expand(): { result: Expansion; to: number } }
type Panel = PreviewSession & {
  valid(context: AddonSuggestionContext): boolean
  plan(id: string): ExpansionPlan | undefined
  browser: boolean
}

const commands = completionCatalog.filter(item => item.kind === 'command')
const popular = ['alpha','beta','gamma','pi','frac','sqrt','sum','int','infty','times','leq','to']
function priority(item: CatalogItem) {
  const i = popular.indexOf(item.name)
  return i === -1 ? Infinity : i
}
function checked(result: { ok: boolean; reason?: string }) {
  if (!result.ok) throw new Error('Latex Suite registration: ' + result.reason)
}
function fallbackCatalogIcon(entry: CatalogItem): string {
  if (entry.kind === 'environment') return '⊞'
  if (/^[dtc]?frac$/.test(entry.name)) return '/'
  if (entry.category === 'operator') return 'ƒ'
  if (entry.category === 'spacing') return '␣'
  return '◇'
}
function simplifyTemplate(text: string): string {
  return text
    .replace(/\$\{\d+:([^}]*)\}/g, '$1')
    .replace(/\$\{VISUAL\}/g, '▢')
    .replace(/\$\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
function snippetSubtitle(entry: IndexedSnippet, template: string, zh: boolean): string {
  const desc = entry.description?.trim()
  const compact = template.replace(/\s+/g, ' ').trim()
  const readable = typeof entry.replacement === 'string' ? simplifyTemplate(compact) : ''
  if (desc) {
    if (readable && readable !== desc && !desc.includes(readable) && readable.length <= 36) {
      return `${desc} · ${readable}`
    }
    return desc
  }
  if (typeof entry.replacement !== 'string') return zh ? '动态片段' : 'Dynamic snippet'
  return (readable || compact).slice(0, 90) || (zh ? '空替换' : 'Empty replacement')
}

export function registerCompletions(sdk: VsidianAddonPageSdk, bridge: Bridge) {
  const { suggestionLayout, suggestionRender, suggestionCell } = sdk.experimental
  const { suggestions, commands: actions, cm6 } = sdk
  if (!suggestions || !actions || !cm6 || !suggestionLayout || !suggestionRender || !suggestionCell) {
    throw new Error('Latex Suite requires suggestion layout, render and cell capabilities')
  }
  const { ChangeSet } = cm6.state
  const zh = !!sdk.locale?.get().startsWith('zh')
  const t = (en: string, cn: string) => zh ? cn : en
  const sessions = new WeakMap<AbortSignal, Panel>()
  const active = new WeakMap<EditorView, Panel>()
  const filter = (id: string, en: string, cn: string) => ({ id, label: t(en, cn) })
  const snippets = filter('snippets', 'My snippets', '我的片段')
  const reasons = {
    'requires-selection': t('Select text first', '需要先选中文本'),
    'requires-match': t('Requires a matching trigger', '需要匹配触发模式'),
    'context-mismatch': t('Unavailable in this context', '不适用于当前位置'),
  }
  checked(actions.register({ id: 'applyCompletion', title: t('LaTeX: Apply completion', 'LaTeX：确认补全'),
    mode: 'live', writes: true }, (target, accepted) => {
    if (!target || !accepted || !target.info.editable) return
    const { context, item } = accepted
    if (context.instanceId !== target.info.instanceId || context.docUri !== target.info.targetDocUri) return
    const view = bridge.view(context.instanceId)
    const panel = view && active.get(view)
    if (!panel?.valid(context) || !view) return
    const current = target.editor.getSnapshot()
    if (!current.ok || current.snapshot.revision !== context.revision) return
    const plan = panel.plan(item.id)
    if (plan) bridge.apply(view, plan)
  }))

  for (const id of ['mathCommands','mathEnvironments','mathBrowser'] as const) {
    const browser = id === 'mathBrowser'
    const env = id === 'mathEnvironments'
    const name = browser ? t('LaTeX: Open math browser', 'LaTeX：打开公式浏览器')
      : env ? t('LaTeX environments', 'LaTeX 环境') : t('LaTeX commands', 'LaTeX 命令')
    const spec: AddonSuggestionRegistration = {
      id, name, purpose: browser ? 'latexBrowser' : env ? 'latexEnvironments' : 'latexCommands',
      on: browser ? [] : ['input','delete','commit','invoke'], initialSelection: 'first',
      ...(browser ? { shortcut: { id: 'openMathBrowser' }, allowSelection: true } : {}),
      controls: {
        search: browser ? { label: t('Search math', '搜索公式'), autoFocus: true, gridNavigation: 'afterVertical' } : undefined,
        filters: browser ? [filter('all','All','全部'), filter('greek','Greek','希腊字母'),
          filter('operators','Operators & calculus','算子与微积分'), filter('relations','Relations & arrows','关系与箭头'),
          filter('environments','Environments & matrices','环境与矩阵'), snippets]
          : env ? undefined : [filter('commands','Commands','命令'), snippets],
        preview: { label: t('Preview','预览') },
        hints: [...(env ? [] : [t('Alt+] / Alt+[ Switch','Alt+] / Alt+[ 切签')]),
          (browser ? '←↑↓→' : '↑↓') + t(' Select',' 选择'), t('Enter / Tab Insert','Enter / Tab 确认'), t('Esc Close','Esc 关闭')],
      },
      trigger(context) {
        const view = bridge.view(context.instanceId)
        const ctx = view && bridge.context(view)
        if (!ctx || context.containers.some(c=>['code','inline-code','frontmatter'].includes(c.kind))) return null
        if (browser) {
          const from = Math.min(context.anchor, context.head), to = Math.max(context.anchor, context.head)
          return from >= ctx.region.from && to <= ctx.region.to && ctx.kind !== 'begin' && ctx.kind !== 'end'
            ? { from, to, query: '' } : null
        }
        if (env ? ctx.kind !== 'begin' && ctx.kind !== 'end' : ctx.kind !== 'command') return null
        return { from: ctx.from, to: ctx.to, query: ctx.query }
      },
      query(context, request) {
        const signal = request.sessionSignal
        const view = bridge.view(context.instanceId)
        const ctx = view && bridge.context(view)
        if (!view || !ctx || !signal || signal.aborted) return []
        bridge.owner.claim(view, signal)
        const { state } = view
        const { region } = ctx
        const { variables, rules, revision, preferences: prefs } = bridge.config()
        const { from, to, query } = context
        const table = context.containers.some(c => c.kind === 'table')
        const index = buildSnippetIndex(rules, { mode: region.mode, groups: ctx.groups,
          before: state.sliceDoc(region.from, from), after: state.sliceDoc(to, region.to), selected: context.selectionText },
          revision, prefs, variables)
        const choices = new Map<string, Choice>()
        function catalogChoice(entry: CatalogItem): Choice {
          const shortcuts = index.shortcuts.get(entry.name) ?? []
          const label = entry.kind === 'command' ? '\\' + entry.name : entry.name
          const template = (table || region.mode === 'inline') && entry.inlineTemplate || entry.template
          const simple = template === label + '$0'
          return { template: simple ? label : template, shortcuts, item: { id: entry.id, label,
            icon: entry.icon?.trim() ? entry.icon : (!browser ? fallbackCatalogIcon(entry) : undefined),
            subtitle: entry.description[zh ? 'zh' : 'en'], preview: entry.example, insertText: simple ? label : template,
            badge: shortcuts.length ? shortcuts[0] + (shortcuts.length > 1 ? ' +' + (shortcuts.length - 1) : '') : undefined },
            expand: () => entry.kind === 'environment'
              ? environmentExpansion(state.doc, browser ? { ...ctx!, kind: 'math', from, to } : ctx!, entry.name, table)
              : { result: expandTemplate(simple ? label : template, from), to } }
        }
        function snippetChoice(entry: IndexedSnippet): Choice {
          const template = typeof entry.replacement === 'string' ? entry.replacement : entry.name
          const expansion = entry.expansion
          const reason = entry.availability !== 'insertable' ? reasons[entry.availability]
            : table && expansion?.insert.includes('\n') ? t('Multiline snippet','多行片段不适用于表格') : undefined
          return { template, shortcuts: [], item: { id: entry.id, label: entry.name.trim() || t('Empty trigger','空触发词'),
            icon: deriveSnippetIcon(entry),
            subtitle: snippetSubtitle(entry, template, zh),
            disabled: !!reason, disabledReason: reason, insertText: expansion?.insert.replaceAll('\r','') ?? '',
            badge: entry.origin === 'builtin' ? t('Built-in','内置') : entry.origin === 'linked' ? t('Linked','关联') : t('Custom','自定义'),
            preview: expansion ? fillPreview(expansion) : fillPreview(expandTemplate(template, 0)) },
            expand: () => ({ result: { ...expansion!, from: region.from + expansion!.from }, to }) }
        }
        if (request.filter === 'snippets') {
          const emptyQuery = !query.replace(/^\\/, '').trim()
          const list = emptyQuery
            ? [...index.items].sort(compareEmptyQuerySnippets)
            : rank([...index.items].sort((a, b) => Number(!!b.expansion) - Number(!!a.expansion)
              || Number(a.trigger instanceof RegExp) - Number(b.trigger instanceof RegExp)
              || a.name.length - b.name.length), query)
          for (const entry of list) choices.set(entry.id, snippetChoice(entry))
        } else {
          const source = browser ? browserItems(request.filter) : [...commands]
          const list = env ? environmentItems(ctx) : rank(source.sort((a,b)=>priority(a)-priority(b)), query)
          for (const entry of list) choices.set(entry.id, catalogChoice(entry))
        }
        const planFor = (choice: Choice, preview = false) => {
          const { result, to } = choice.expand()
          return prepareExpansion({ state, ChangeSet, base: 0, to, region, prefs, parent: bridge.parent(view),
            result: preview ? { ...result, insert: fillPreview(result), stops: [] } : result })
        }
        const panel: Panel = {
          browser, continuous: sessions.get(signal)?.continuous ?? false,
          valid(c) {
            if (signal.aborted || request.signal.aborted || c.revision !== context.revision || c.instanceId !== context.instanceId ||
              c.from !== from || c.to !== to || c.query !== query || view.state.doc !== state.doc || view.state.readOnly ||
              !view.state.selection.eq(state.selection) || c.anchor !== state.selection.main.anchor || c.head !== state.selection.main.head ||
              revision !== bridge.config().revision) return false
            const current = bridge.context(view)?.region
            return current?.from === region.from && current.to === region.to && current.mode === region.mode
          },
          plan(key) {
            const choice = choices.get(key)
            return choice && !choice.item.disabled ? planFor(choice) : undefined
          },
          detail(key) {
            const choice = choices.get(key)
            if (!choice) return
            const display = region.mode === 'display'
            let formula = ''
            if (!browser && !choice.item.disabled && prefs.preview && (!display || prefs.previewBlock)) {
              const { changes } = planFor(choice, true)
              formula = changes.apply(state.doc).sliceString(changes.mapPos(region.from,-1), changes.mapPos(region.to,1))
            }
            return { formula, display, template: choice.template, shortcuts: choice.shortcuts, example: choice.item.preview ?? '' }
          },
        }
        sessions.set(signal, panel)
        active.set(view, panel)
        request.signal.addEventListener('abort', () => {
          if (active.get(view) === panel) active.delete(view)
        }, { once: true })
        if (!prefs.snippetsEnabled && request.filter === 'snippets') {
          const label = t('Snippets are disabled','片段功能已关闭')
          return [{ id:'off', label, icon:'⊘', disabled:true, disabledReason:t('Enable snippets in settings','请在设置中启用片段'), insertText:'' }]
        }
        return [...choices.values()].map(choice => choice.item)
      },
      onAccept({ context, item }) {
        const view = bridge.view(context.instanceId)
        const panel = view && active.get(view)
        const plan = panel && panel.valid(context) && panel.plan(item.id)
        if (!plan) return { kind: 'close' }
        return completionAction(plan, item.insertText, panel.browser && panel.continuous && item.id.startsWith('command:'))
      },
    }
    checked(suggestions.register(spec))
    checked(suggestionLayout.register(id, browser ? browserLayout : { kind:'column', children:[
      {kind:'preview'}, ...(env ? [] : [{kind:'filters' as const}]), {kind:'list'}, {kind:'hints'},
    ] }))
    checked(suggestionRender.register(id, 'preview', previewMount(sessions, browser, zh)))
    if (browser) checked(suggestionCell.register(id, cellRenderer()))
  }
  return sessions
}
