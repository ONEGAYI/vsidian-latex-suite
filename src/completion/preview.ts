import { renderToString } from 'katex'
import type { AddonSuggestionCellRenderer, AddonSuggestionMount } from '../../types/vendor/shared/addonSuggestionLayout'
import type { AddonSuggestionItem } from '../../types/vendor/shared/addonSuggestions'

export class MathCache {
  private values = new Map<string, string | null>()
  private limit: number
  constructor(limit = 256) { this.limit = limit }
  get size() { return this.values.size }
  render(tex: string, displayMode: boolean) {
    if (!tex || /\\(?:origof|imageof)\b/.test(tex)) return null
    const key = Number(displayMode) + tex
    let value = this.values.get(key)
    if (value !== undefined) this.values.delete(key)
    else {
      try {
        value = renderToString(tex, { output: 'mathml', throwOnError: true, strict: false, trust: false, displayMode })
      } catch { value = null }
    }
    this.values.set(key, value)
    if (this.size > this.limit) this.values.delete(this.values.keys().next().value!)
    return value
  }
}

export function previewMarkup(cache: MathCache, formula: string, example: string, fallback: string, display: boolean) {
  if (/\\(?:origof|imageof)\b/.test(example || fallback)) return null
  return cache.render(formula, display) ?? cache.render(example, true)
}

type Detail = { formula: string; example: string; display: boolean; template: string; shortcuts: readonly string[] }
export type PreviewSession = { continuous: boolean; detail(id: string): Detail | undefined }

function paint(node: HTMLElement, markup: string | null, fallback: string) {
  // Only KaTeX-generated MathML enters the HTML sink. Labels and user source stay text.
  if (markup) node.innerHTML = markup
  else node.textContent = fallback
}

const previewStyle = ':host{display:block;min-width:0;color:inherit}' +
  '.formula{display:flex;align-items:center;min-height:62px;max-height:124px;overflow:auto;padding:4px 10px;' +
  'background:color-mix(in srgb,var(--vscode-editor-foreground,currentColor) 5%,transparent);' +
  'border-radius:5px;font-size:21px;overscroll-behavior:contain}' +
  '.formula>*{margin:auto;flex:none} math{color:inherit} .browser{font-size:25px}' +
  '.meta{display:flex;align-items:center;gap:10px;margin:7px 2px 0}code{flex:1;overflow:auto;white-space:pre;' +
  'font:12px var(--vscode-editor-font-family,monospace);max-height:52px}' +
  'label{display:flex;align-items:center;gap:4px;cursor:pointer}input{accent-color:var(--vscode-focusBorder)}' +
  '.keys{color:var(--vscode-descriptionForeground,inherit);overflow-wrap:anywhere;max-height:48px;overflow:auto}'

export function previewMount(sessions: WeakMap<AbortSignal, PreviewSession>, browser: boolean, zh: boolean): AddonSuggestionMount {
  return (root, signal) => {
    const style = document.createElement('style')
    style.textContent = previewStyle
    const formula = document.createElement('div')
    formula.className = browser ? 'formula browser' : 'formula'
    const source = document.createElement('code')
    const keys = document.createElement('div')
    keys.className = 'keys'
    root.replaceChildren(style, formula)
    if (browser) {
      const meta = document.createElement('div')
      meta.className = 'meta'
      const label = document.createElement('label')
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.addEventListener('change', () => {
        const session = sessions.get(signal)
        if (session) session.continuous = box.checked
      }, { signal })
      label.append(box, zh ? '连续插入' : 'Keep inserting')
      meta.append(source, label)
      root.append(meta, keys)
    }
    const cache = new MathCache(24)
    let pending = 0
    signal.addEventListener('abort', () => cancelAnimationFrame(pending), { once: true })
    return frame => {
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(() => {
        if (signal.aborted) return
        const item = frame.items.find(row => row.id === frame.activeId) ?? frame.items[0]
        const detail = item && sessions.get(signal)?.detail(item.id)
        const markup = detail && previewMarkup(cache, detail.formula, detail.example, item.label, detail.display)
        paint(formula, markup ?? null, item?.icon || item?.label || (zh ? '没有匹配项' : 'No matches'))
        source.textContent = detail?.template ?? ''
        keys.textContent = detail?.shortcuts.length ? (zh ? '快捷词：' : 'Shortcuts: ') + detail.shortcuts.join('  ·  ') : ''
      })
    }
  }
}

export function cellRenderer(): AddonSuggestionCellRenderer {
  const cache = new MathCache()
  const pending = new WeakMap<Element, AddonSuggestionItem>()
  let observer: IntersectionObserver
  const observe: IntersectionObserverCallback = entries => {
    for (const entry of entries) {
      const node = entry.target as HTMLElement
      const item = pending.get(node)
      if (!entry.isIntersecting || !item) continue
      observer.unobserve(node)
      paint(node, cache.render(item.preview ?? '', true), item.icon || item.label)
      const math = node.querySelector('math')
      if (math) {
        const box = math.getBoundingClientRect()
        const scale = Math.min(1, node.clientWidth / Math.max(1, box.width), 30 / Math.max(1, box.height))
        if (scale < 1) math.style.fontSize = scale + 'em'
      }
    }
  }
  return (root, item, signal) => {
    observer ??= new IntersectionObserver(observe)
    const style = document.createElement('style')
    style.textContent = ':host{display:block;max-width:100%;color:inherit}div{font-size:17px;line-height:30px;' +
      'height:34px;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap}' +
      '.katex{flex:none;width:max-content}math{font-size:1em;white-space:nowrap}'
    const node = document.createElement('div')
    node.textContent = item.icon || item.label
    root.replaceChildren(style, node)
    pending.set(node, item)
    observer.observe(node)
    signal.addEventListener('abort', () => { observer.unobserve(node); pending.delete(node) }, { once: true })
  }
}
