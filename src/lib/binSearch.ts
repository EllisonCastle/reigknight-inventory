/** "Bin 36", "bin #36", "#36" and "36" are all the same bin to a person typing — compare on what's left. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/#/g, ' ')
    .replace(/\bbin(?![a-z])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Does `bin` match what was typed? The typed text has to start a "word" in the bin and end on a
 * boundary, so 36 finds "36", "Bin 36", "36-A" and "36.1" but not "136" or "360".
 */
export function binMatches(bin: string, query: string): boolean {
  const b = normalize(bin)
  const q = normalize(query)
  if (!q || !b) return false
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tail = /\d$/.test(q) ? '(?![0-9])' : /[a-z]$/.test(q) ? '(?![a-z])' : ''
  return new RegExp(`(^|[^a-z0-9])${escaped}${tail}`).test(b)
}

/** "bin 36" or "#36" says outright it's a bin, so don't also hunt for it in names and descriptions. */
export function looksLikeBinQuery(query: string): boolean {
  return /^\s*(bin(?![a-z])|#)/i.test(query)
}

/** Natural order, so bin 2 comes before bin 10. */
export function compareBins(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}
