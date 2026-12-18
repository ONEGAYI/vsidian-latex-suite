type Candidate = {
  name: string
  aliases?: readonly string[]
  description?: { en: string; zh: string } | string
  origin?: 'custom' | 'linked' | 'builtin'
}

const priority = { custom: 0, linked: 1, builtin: 2 }
export function matchTier(item: Candidate, input: string): number {
  const query = input.replace(/^\\/, '')
  const name = item.name.replace(/^\\/, '')
  if (!query || name === query) return 0
  if (name.startsWith(query)) return 1
  const lower = query.toLowerCase()
  const key = name.toLowerCase()
  if (key.startsWith(lower)) return 2
  const aliases = item.aliases ?? []
  if (aliases.some(alias => alias === query || (/^[a-z]+$/i.test(alias) && alias.toLowerCase() === lower))) return 3
  const desc = item.description
  const descriptions = typeof desc === 'string' ? [desc] : desc ? [desc.en, desc.zh] : []
  if (descriptions.some(text => text.toLowerCase().includes(lower))) return 4
  if (key.includes(lower) || aliases.some(alias => alias.toLowerCase().includes(lower))) return 5
  let at = 0
  for (const char of lower) {
    const next = key.indexOf(char, at)
    if (next === -1) return Infinity
    at = next + char.length
  }
  return 6
}

export function rank<T extends Candidate>(items: readonly T[], query: string): T[] {
  return items.map(item => ({ item, tier: matchTier(item, query), source: item.origin ? priority[item.origin] : 0 }))
    .filter(hit => Number.isFinite(hit.tier))
    .sort((a, b) => a.tier - b.tier || a.source - b.source)
    .map(hit => hit.item)
}
