import type { AddonSuggestionAction } from '../../types/vendor/shared/addonSuggestions'
import type { AddonSuggestionLayout } from '../../types/vendor/shared/addonSuggestionLayout'
import type { ExpansionPlan } from './plan.ts'
import { completionCatalog } from './catalog.ts'

export const browserLayout: AddonSuggestionLayout = { kind: 'column', children: [
  { kind: 'search' }, { kind: 'row', children: [
    { kind: 'column', scroll: true, children: [{ kind: 'filters' }] }, { kind: 'grid', columns: 6 },
  ] }, { kind: 'preview' }, { kind: 'hints' },
] }

export function browserItems(filter?: string) {
  return completionCatalog.filter(item => {
    switch (filter) {
      case 'greek': return item.category === 'greek'
      case 'operators': return ['operator', 'bin', 'fraction'].includes(item.category)
      case 'relations': return ['rel', 'arrow'].includes(item.category)
      case 'environments': return item.kind === 'environment'
      default: return true
    }
  })
}

export function completionAction(plan: ExpansionPlan, text: string, continuous: boolean): AddonSuggestionAction {
  return continuous && !plan.session && !plan.enlarged && /^\\[A-Za-z]+$/.test(text)
    ? { kind: 'insert', text, keepOpen: true } : { kind: 'command', id: 'applyCompletion' }
}
