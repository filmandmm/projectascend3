const DAY = 86400000

export const tracks = [
  'Higher education', 'EdTech & curriculum', 'Civic & workforce development',
  'Public sector', 'Sports & regulatory operations', 'Training & business operations',
]
export const excludedDomains = [
  'Healthcare & clinical', 'Banking & lending', 'Insurance', 'Aviation & defense',
  'Heavy industry', 'Legal practice', 'Classroom teaching', 'Quota-carrying sales',
]
export const defaultPriors = {
  'Work arrangement': .72,
  'Location': .83,
  'Employment': .8,
  'Base salary': .72,
}

export const factFields = {
  employer: 'Employer attribution', arrangement: 'Work arrangement', geography: 'Allowed locations',
  employment: 'Employment terms', pay: 'Base salary', date: 'Posting date',
  domain: 'Industry or hiring unit', credential: 'Required credential',
}

export function verifiedQuote(job, field) {
  const quote = job.quotes?.[field]
  return typeof quote === 'string' && quote.trim().length > 0 && job.description.includes(quote) ? quote : ''
}

export function freshness(job, now = Date.now()) {
  const stamp = job.postedOn && Date.parse(job.postedOn + 'T00:00:00Z')
  const today = Math.floor(now / DAY) * DAY
  if (!stamp || !verifiedQuote(job, 'date') || stamp > today) return { label: 'Date unknown', days: null, factor: .78 }
  const days = Math.round((today - stamp) / DAY)
  if (days <= 3) return { label: days === 0 ? 'Posted today' : `${days}d ago`, days, factor: 1 }
  if (days <= 7) return { label: `${days}d ago`, days, factor: .9 }
  if (days <= 30) return { label: `${days}d ago`, days, factor: .72 }
  return { label: `${days}d ago · ${days <= 60 ? 'Stale' : 'Old'}`, days, factor: days <= 60 ? .35 : .15 }
}

export function priority(job, checks, coverage, now = Date.now()) {
  const age = freshness(job, now)
  const failed = checks.some(check => check.status === 'Fail')
  const normalizeName = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const employer = normalizeName(job.company)
  const sourceEmployer = normalizeName(verifiedQuote(job, 'employer'))
  const words = new Set(job.description.toLowerCase().match(/[\p{L}\p{N}]+/gu))
  const trusted = Boolean((job.url || job.sample) && job.primary && employer &&
    ` ${sourceEmployer} `.includes(` ${employer} `) &&
    employer !== normalizeName(job.title) && job.description.trim().length >= 80 && words.size >= 10)
  const missing = checks.filter(check => check.status === 'Unknown')
  const uncertainty = missing.reduce((factor, check) => factor * (defaultPriors[check.label] ?? 1), 1)
  const supported = coverage.filter(requirement => requirement.claims.length).length
  const fit = coverage.length ? .35 + .65 * supported / coverage.length : .35
  const effort = job.effort === 'High' ? 1.65 : job.effort === 'Moderate' ? 1.25 : 1
  const score = failed || !trusted ? 0 : Math.round(100 * fit * age.factor * uncertainty / effort)
  const queue = failed ? 'Outside criteria' :
    !trusted ? 'Verify source' :
      (age.days !== null && age.days > 30) ? 'Stale' :
        score >= 45 ? 'Apply now' : 'Stretch'
  return { score, queue, age, fit, uncertainty, effort, missing, trusted }
}
