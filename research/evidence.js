const entity = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>', ndash: '–', mdash: '—' }

export function postingText(value) {
  const decode = (_, code) => {
    if (code[0] !== '#') return entity[code.toLowerCase()] || ' '
    const n = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
    return Number.isInteger(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '
  }
  const encoded = /&(#x[0-9a-f]+|#\d+|amp|quot|apos|nbsp|lt|gt|ndash|mdash);/giu
  return String(value || '').replace(encoded, decode).replace(encoded, decode)
    .replace(/<\/?(?:br|p|li|h[1-6]|div)(?:\s[^>]*)?\s*\/?>/giu, '\n')
    .replace(/<[^>]*>/g, ' ').split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

export function payEvidence(lines) {
  const qualified = /\b(?:base (?:pay|salary|compensation)|salary(?=\s*:)|salary range|pay range for this role|starting salary|hiring range|compensation range|annual salary|annual pay|salary grade)\b/i
  const unqualified = /total (?:compensation|cash|pay|target(?:ed)? earnings)|on[- ](?:target|track)|\bote\b|combined with variable pay|including (?:commission|bonus)|variable|bonus|commissions?|hourly|per hour|\/hr/i
  const pattern = /\$\s*(\d(?:[\d,.]*\d)?)\s*([kK])?\s*(?:USD\s*)?(?:to|[-–—])\s*\$?\s*(\d(?:[\d,.]*\d)?)\s*([kK])?/i
  const bare = /\b(\d{1,3}(?:,\d{3})+|\d{5,7})\s*(k)?\s*(?:to|[-–—])\s*(\d{1,3}(?:,\d{3})+|\d{5,7})(k)?/i
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (!qualified.test(line)) continue
    const matchHere = line.match(pattern) || line.match(bare)
    const next = lines[index + 1] || ''
    const match = matchHere || (/^\s*\$/.test(next) ? next.match(pattern) : null)
    if (!match) {
      const quote = (line + (/^\s*\$/.test(next) ? ' ' + next : '')).trim()
      if (unqualified.test(quote) || /starting|minimum|from |at least|range|upwards|\+|[$][^$]*[$]/i.test(quote)) continue
      const single = quote.match(/(?:\$\s*|\bUSD\s+|\b(?=\d{2,3}(?:,\d{3}|\d{3}|k)))(\d[\d,]*(?:\.\d+)?)\s*(k)?(?=\s|[.,;)]|$)/i)
      if (!single || /[-–—]|\bto\b/.test(quote.slice(single.index + single[0].length).trim().slice(0,3))) continue
      const value = Number(single[1].replaceAll(',', '')) * (single[2] ? 1000 : 1)
      if (value >= 15000 && value <= 2000000) return {min:value,max:value,quote:quote.slice(0,320)}
      continue
    }
    const text = matchHere ? line : next
    const before = text.slice(0, match.index).split(/[.!?]\s+/).at(-1)
    const after = text.slice(match.index + match[0].length).split(/[.!?](?:\s+|$)/)[0]
    const quote = (matchHere ? '' : line + ' ') + before + match[0] + after
    if (!qualified.test(quote) || unqualified.test(quote)) continue
    const amount = (value, k) => Number(value.replace(/,/g, '')) * (k ? 1000 : 1)
    const min = amount(match[1], match[2])
    const max = amount(match[3], match[4])
    if (min < 15000 || max < min || max > 2000000) continue
    return { min, max, quote: quote.slice(0, 320) }
  }
  return null
}

export function extractEvidence(body) {
  const lines = postingText(body)
  const requirements = lines.filter(line => /\b(?:years?\b.{0,38}\bexperience|experience\b.{0,45}\b(?:required|with|in)|degree|qualifications)\b/i.test(line))
    .filter(line => line.length >= 40 && line.length <= 350)
    .slice(0, 5)
  return { lines, requirements, salary: payEvidence(lines) }
}
