const areas = [
  ['Learning & curriculum', /curricul|instructional design|faculty develop|professional learning|assessment development|digital learning|training design/gi],
  ['Partner enablement', /implement|onboard|adoption|partner success|customer success|district partn|educator coaching/gi],
  ['Workforce development', /workforce develop|career readiness|talent develop|staff development|coach educators|employee learning/gi],
  ['Learning technology', /learning analy|educational data|solutions? architect|learning technolog|data enablement|learning platform/gi],
  ['Events & regulation', /event operation|regulat|licens|compliance|case management/gi],
  ['Program operations', /program management|project management|project delivery|cross.functional|operations|stakeholder|process improvement/gi],
]
const deniedSectors = new Set(['Clinical healthcare', 'Banking & lending', 'Insurance', 'Aviation & defense', 'Heavy industry', 'Legal practice'])
const tags = { applied: 2, saved: 1, passed: -.6, rejected: -1.5 }
const office = /\b(?:frankfort|lexington|georgetown|versailles)\s*,?\s*(?:ky|kentucky)\b/i

export function evaluateTaste({ title = '', body = '', unit = '', domain = '', location = '', maxBase = null, sector = '', employment = '' }) {
  const text = `${title} ${title} ${body}`
  const matches = areas.map(([track, pattern]) => [track, Math.min(4, [...text.matchAll(pattern)].length)])
    .filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])
  const reasons = []
  if (/Somali speaking|South Korea|regional sales director|enterprise sales engineer/i.test(title)) reasons.push('Language, territory or sales requirements outside the search')
  if (deniedSectors.has(domain)) reasons.push('Excluded employer industry')
  if (/\bschool of (?:medicine|nursing|pharmacy|dentistry)|clinical sciences\b/i.test(unit)) reasons.push('Excluded hiring unit')
  if (/\b(?:human resources|hr business partner|hr manager|head of hr|talent acquisition|talent operations|ta operations|recruiting operations|people partner|people operations|people business partner|employee relations|payroll administrator)\b/i.test(title)) reasons.push('Human-resources role')
  if (/\b(?:classroom teacher|substitute teacher|paraprofessional|kindergarten teacher|(?:high|middle|elementary) school teacher)\b/i.test(title)) reasons.push('K–12 teaching or supervision')
  if (/\b(?:account executive|sales development representative|business development representative|cold outbound sales|inside sales|specialist, sales|specialist seller)\b/i.test(title)) reasons.push('Cold or quota-driven sales role')
  if (/\b(?:(?:software|backend|data|security|infrastructure|cloud) engineer|staff accountant|junior administrative assistant|data entry clerk)\b/i.test(title)) reasons.push('Engineering, accounting, or entry clerical role')
  if (/\b(?:legal counsel|employment counsel|attorney|paralegal)\b/i.test(title)) reasons.push('Legal practice role')
  if (/\b(?:part.time|contractor|temporary|internship|freelance)\b/i.test(employment)) reasons.push('Employment terms conflict with a permanent full-time search')
  if (Number.isFinite(maxBase) && maxBase < (sector === 'Kentucky public' ? 75000 : 72000)) reasons.push('Published base-pay ceiling below the floor')
  const restrictedStates = body.match(/(?:approved remote work states|fully remote options if you reside in one of the following states|must reside in one of the following states|only able to employ in the following states|currently hire full.time employees in the following states)[\s:–-]+([^.?!]{18,550})/i)
  if (restrictedStates) {
    const listing = restrictedStates[1]
    const hasStates = /\b(?:Alabama|California|New York|Texas|Florida)\b/i.test(listing) && listing.split(',').length >= 3
    if (hasStates && !/\b(?:Kentucky|KY)\b/i.test(listing)) reasons.push('Kentucky is absent from the employer’s required state list')
  }
  if (/\b(?:kentucky|ky)\b/i.test(body) && /(?:not eligible|not hire|excludes?|unable to employ).{0,60}\b(?:kentucky|ky)\b/i.test(body)) reasons.push('Kentucky explicitly excluded')
  const locationOptions = location.split(';').map(item => item.trim())
  const remoteMarkets = /^Remote\s*[-–]\s*(?:(?!US\b|KY\b)[A-Z]{2}|Atlanta|Austin|Boston|Chicago|Dallas|Denver|Houston|Los Angeles|Miami|NYC|San Francisco|Seattle|SF Bay Area)$/i
  if (locationOptions.every(item => /^U\.?S\.?A?\.?\s*[-–]\s*(?!KY\b)[A-Z]{2}\s*[-–]\s*Remote\b/i.test(item) || remoteMarkets.test(item))) {
    reasons.push('Employer location restricts remote work to another state')
  }
  if (!office.test(location) && /remote\s*(?:type)?\s*[:–-]\s*(?:not eligible|no)\b|\b100%\s*(?:on-site|onsite)\b/i.test(body)) reasons.push('Non-remote outside the commute')
  const questions = []
  if (!reasons.length) {
    if (maxBase === null) questions.push('Confirm base pay.')
    if (!office.test(location) && !/\b(?:all 50 states|anywhere in the (?:u\.?s\.?|united states)|kentucky|nationwide)\b/i.test(location + ' ' + body)) {
      questions.push(/territory|regional|district partnership|professional learning/i.test(title + ' ' + location)
        ? 'Confirm whether the location is a travel territory or a residency requirement.' : 'Confirm remote eligibility from Kentucky.')
    }
  }
  return { reasons, questions, affinities: matches.map(([name]) => name), track: matches[0]?.[0] || 'Other', fit: matches.reduce((sum, [, count]) => sum + count, 0) }
}

export function learnedAffinities(feedback) {
  const byTrack = new Map()
  const unique = new Map(feedback.map(event => [event.jobId, event]))
  for (const { track, action } of unique.values()) {
    if (!Object.hasOwn(tags, action) || !track) continue
    const previous = byTrack.get(track) || { score: 0, count: 0 }
    byTrack.set(track, { score: previous.score + tags[action], count: previous.count + 1 })
  }
  return new Map([...byTrack].map(([key, item]) => [key, { count: item.count, score: Math.max(-3, Math.min(3, item.score / (item.count + 1))) }]))
}
