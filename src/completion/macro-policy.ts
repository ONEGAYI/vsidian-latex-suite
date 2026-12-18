import { ALL_MACROS } from '../upstream/macros.js'
import { KaTeXKnownControlWords } from './katex-catalog.ts'

export class MacroPolicy {
  readonly protectionCatalog: ReadonlySet<string> = new Set([...ALL_MACROS, ...KaTeXKnownControlWords])
  private prefixes = new Set<string>()

  constructor() {
    for (const name of this.protectionCatalog) {
      for (let i = 2; i <= name.length; i++) this.prefixes.add(name.slice(0, i))
    }
  }

  protect = (match: RegExpExecArray) => this.prefixes.has(match[0]) ? match[0] : false as const

  separate = (match: RegExpExecArray) => {
    const word = match[0]
    const macro = word.slice(0, -1)
    return /[A-Za-z]$/.test(word) && !this.prefixes.has(word) && this.protectionCatalog.has(macro)
      ? macro + ' ' + word.slice(-1) : false as const
  }
}

export const macroPolicy = new MacroPolicy()
