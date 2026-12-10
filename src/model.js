import { excludedDomains, priority, verifiedQuote } from './policy.js'

export const stages = ['Saved', 'Drafting', 'Applied', 'Interview', 'Offer', 'Closed']
export const workModes = ['Remote', 'Hybrid', 'On-site']
export const employmentTypes = ['Permanent', 'Fixed-term', 'Contract', 'Part-time']
export const defaultPreferences = { floor: 72000, publicFloor: 75000, region: 'Kentucky', remoteOnly: true, permanentOnly: true }
export const blankWorkspace = () => ({
  preferences: { ...defaultPreferences }, jobs: [], sources: [], claims: [], activity: [], labels: {}, boards: {},
})

export function safeUrl(value) {
  try {
    const url = new URL(value)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    // Blank and malformed links have no destination.
  }
  return ''
}

export function confirmedClaims(state, requirement) {
  return state.claims.filter(claim => claim.status === 'Confirmed' &&
    requirement.claimIds.includes(claim.id) &&
    state.sources.some(source => source.id === claim.sourceId && claim.quote && source.text.includes(claim.quote)))
}

export function evaluate(job, state) {
  const preferences = state.preferences
  const checks = []
  const add = (label, status, detail, field) => {
    const quote = verifiedQuote(job, field)
    checks.push({ label, status: quote ? status : 'Unknown', detail: quote || status === 'Unknown' ? detail : 'Exact source quote needed', quote })
  }
  if (preferences.remoteOnly) {
    add('Work arrangement', job.mode === 'Remote' ? 'Pass' : job.mode ? 'Fail' : 'Unknown', job.mode || 'Work arrangement missing', 'arrangement')
  }
  if (preferences.region) {
    const preferred = preferences.region.trim().toLowerCase()
    const allowed = job.regions.split(',').map(item => item.trim().toLowerCase()).filter(Boolean)
    const excluded = (job.excludedRegions || '').split(',').map(item => item.trim().toLowerCase())
    const status = excluded.includes(preferred) ? 'Fail' :
      allowed.includes(preferred) || allowed.includes('anywhere') ? 'Pass' :
        allowed.length && job.exhaustiveRegions ? 'Fail' : 'Unknown'
    add('Location', status, status === 'Fail' && excluded.includes(preferred) ? `${preferences.region} explicitly excluded` : job.regions || 'Allowed locations missing', 'geography')
  }
  if (preferences.permanentOnly) {
    add('Employment', job.type === 'Permanent' ? 'Pass' : job.type ? 'Fail' : 'Unknown', job.type || 'Employment type missing', 'employment')
  }
  const floor = job.track === 'Public sector' ? (preferences.publicFloor ?? preferences.floor) : preferences.floor
  if (floor > 0) {
    const { min, max } = annualSalary(job)
    const status = max !== null && max < floor ? 'Fail' :
      min !== null && min >= floor ? 'Pass' : 'Unknown'
    const detail = min === null && max === null ? 'Base salary missing' :
      status === 'Unknown' ? 'Guaranteed base is unresolved' : salary(job)
    add('Base salary', status, detail, 'pay')
  }
  if (excludedDomains.includes(job.domain)) {
    add('Industry or hiring unit', 'Fail', job.domain, 'domain')
  }
  if (job.requiredCredential) {
    add('Required credential', 'Fail', job.requiredCredential, 'credential')
  }
  const coverage = job.requirements.map(requirement => ({
    ...requirement, claims: confirmedClaims(state, requirement),
  }))
  const eligible = checks.some(check => check.status === 'Fail') ? 'Outside criteria' :
    checks.every(check => check.status === 'Pass') ? 'Meets criteria' : 'Needs review'
  const supported = coverage.filter(requirement => requirement.claims.length).length
  return { checks, coverage, eligible, supported, ...priority(job, checks, coverage) }
}

export const money = value => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
}).format(value)

export function annualSalary({ min, max, payPeriod }) {
  if (payPeriod !== 'Hourly') return { min, max }
  return { min: min === null ? null : min * 2080, max: max === null ? null : max * 2080 }
}

export function salary(job) {
  const { min, max } = annualSalary(job)
  if (min !== null && max !== null) return min === max ? money(min) : `${money(min)}–${money(max)}`
  if (min !== null) return `From ${money(min)}`
  if (max !== null) return `Up to ${money(max)}`
  return 'Salary unlisted'
}

export function draftApplication(job, state) {
  const read = evaluate(job, state)
  const supported = [...new Map(read.coverage.flatMap(item => item.claims).map(claim => [claim.id, claim])).values()]
  if (!supported.length || read.eligible === 'Outside criteria' || !read.trusted || !read.coverage.length) {
    return { error: 'Verify the posting source, resolve confirmed dealbreakers, and link at least one requirement to confirmed evidence.' }
  }
  const paragraphs = supported.map(claim => `• ${claim.title}\n  ${claim.quote.replace(/\s+/g, ' ')}`)
  return { text: [
    `Hello ${job.company} hiring team,`,
    `I’m interested in the ${job.title} role. The following examples from my experience are relevant to the responsibilities listed:`,
    paragraphs.join('\n\n'),
    'I’d welcome a conversation about how this experience could support your team.',
    'Thank you for your consideration,',
  ].join('\n\n') }
}

export function logActivity(state, title, detail, icon = 'history') {
  state.activity.unshift({ title, detail, icon, at: new Date().toISOString() })
  state.activity = state.activity.slice(0, 80)
}

export function boardOpportunities(data, board) {
  if (!Array.isArray(data?.jobs)) throw new Error('Choose a Greenhouse board JSON file with a jobs list.')
  const name = board.trim()
  if (!/^[a-z0-9_-]+$/i.test(name)) throw new Error('Enter the Greenhouse board slug.')
  return data.jobs.filter(item => typeof item?.title === 'string' &&
    Number.isSafeInteger(item.id) && item.id > 0 && safeUrl(item.absolute_url)).map(item => ({
    title: item.title.slice(0, 180), url: safeUrl(item.absolute_url), boardId: `greenhouse:${name.toLowerCase()}:${item.id}`,
    company: name, mode: '', regions: '', type: '', min: null, max: null, requirements: [],
    description: typeof item.content === 'string' ? item.content.slice(0, 40000) : '',
    locationNote: typeof item.location?.name === 'string' ? item.location.name : '',
  }))
}
