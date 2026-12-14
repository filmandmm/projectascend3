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
  const excluded = outsideSearch(title, body)
  if (excluded) reasons.push(excluded)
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

// Historical choices explain interests. They never override eligibility or create a ready review.
export function outsideSearch(title = '', body = '') {
  if (/\b(?:(?:customer|client) success|CSM|customer (?:service|support)|(?:technical|product|help desk|user) support|support (?:agent|representative|specialist)|help desk)\b/i.test(title) ||
      /(?:manage|resolve|triage|handle) (?:a |the |inbound |customer |high.volume |support ){0,4}(?:ticket queue|support tickets|inbound support calls)/i.test(body)) return 'Customer success or frontline support'
  if (/\b(?:revops|bizops|(?:revenue|business|sales|commercial|go.to.market|GTM) operations|(?:sales|GTM|revenue) enablement|quota.carrying|sales manager|sales director)\b/i.test(title) ||
      /\b(?:cold call(?:ing)?|carry (?:a |an )?(?:sales |revenue )?quota|cold outbound prospecting)\b/i.test(body)) return 'Commercial operations or sales'
  if (/\b(?:people (?:and|&) culture|human resources|HR business partner|people operations|talent acquisition)\b/i.test(title)) return 'Human resources'
  if (/\b(?:teacher|school principal|assistant principal|school counselor|school administrator|campus monitor)\b/i.test(title) && !/teacher (?:development|training|learning|education|engagement|support|coach)/i.test(title)) return 'School-based role'
  const degree = /\b(?:ph\.?d\.?|j\.?d\.?|juris doctor|doctorate|doctoral degree|degree in computer science|computer science degree)\b/i
  for (const line of body.split(/[!?;\n]|\.\s+(?=[A-Z])/)) {
    if (degree.test(line) && /\b(?:must (?:hold|have|possess)|required|requires? (?:a |an ))\b/i.test(line) &&
        !/\b(?:prefer\w*|optional|or|equivalent|not required|a plus)\b/i.test(line)) return 'Mandatory specialist degree'
  }
  return ''
}

export const directions = [
  { name: 'Education products & implementation', track: 'Learning technology',
    pattern: /product management|implementation|solution architect|learning analytics|platform|AI launch|outcomes technology/i,
    why: 'Look for responsibility from identifying a school problem through testing a solution and measuring adoption.',
    proof: 'Show how assessment results changed a digital prototype. Explain what a district would need to roll it out.',
    check: 'Verify who owns integrations, whether prior SaaS launches are mandatory and how success is measured.' },
  { name: 'Curriculum & professional learning', track: 'Learning & curriculum',
    pattern: /curricul|instructional|learning (?:design|lead|specialist)|professional (?:development|learning)|training program|customer education|educational developer|coaching specialist|academy/i,
    why: 'Favor work that lets other educators or teams reuse a course, assessment or training program.',
    proof: 'Trace a lesson from standard to assessment, then show how colleagues adopted and revised it.',
    check: 'Separate peer mentoring from formal adult training. Check for required LMS tools, credentials and school-site duties.' },
  { name: 'Institutional programs & delivery', track: 'Program operations',
    pattern: /program|project|PMO|extra.curricular|operations|credit mobility|event planner|student activation/i,
    why: 'Prioritize responsibility for a rollout across teams, from planning and staffing to resolving exceptions.',
    proof: 'Walk through a time-sensitive event, who made each decision and how you documented the result.',
    check: 'Distinguish expense tracking from budget authority. Check staffing scope, travel and required years of leadership.' },
  { name: 'District & nonprofit partnerships', track: 'Partner enablement',
    pattern: /district partner|partner success|partnership|community engagement|partner enablement/i,
    why: 'Look for advising institutions on adoption, with impact measured by results for learners and partner teams.',
    proof: 'Explain how you would agree on pilot goals, coach a partner and adjust the plan using participation data.',
    check: 'Ask whether the team owns implementation or a renewal quota, sales pipeline or ticket queue.' },
]

export function directionFor(record) {
  if (outsideSearch(record.title)) return undefined
  return directions.find(group => group.pattern.test(record.title))
}

export function searchHistory(records) {
  const unique = new Map()
  for (const item of records) {
    const direction = directionFor(item)
    const key = item.jobId || (item.company + '|' + item.title).toLowerCase()
    if (direction) unique.set(key, { ...item, key, direction })
  }
  return [...unique.values()]
}
