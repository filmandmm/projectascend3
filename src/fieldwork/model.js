const datePattern = /^\d{4}-\d{2}-\d{2}$/
export const stages = ['Submitted', 'Interview', 'Offer', 'Declined', 'Withdrawn']
export const localDate = date => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date || new Date())

export function validDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false
  const parsed = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value
}

export function safeLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

export function emptyDesk() {
  return { applications: [], saved: [], dismissed: [], dailyTarget: 25, privateGuidance: '', feedback: [], signals: [] }
}

export function sortJobs(jobs) {
  return [...jobs].sort((a, b) => (b.posted || '').localeCompare(a.posted || '') || a.company.localeCompare(b.company) || a.title.localeCompare(b.title))
}

export function daysBetween(start, finish) {
  return validDate(start) && validDate(finish) ? Math.round((Date.parse(finish) - Date.parse(start)) / 86400000) : null
}

export function openFor(job, today = localDate()) {
  const age = daysBetween(job.checked, today)
  return job.status === 'open' && Boolean(safeLink(job.url)) &&
    age !== null && age >= 0 && age <= 1 && (!job.closing || job.closing >= today)
}

export function readyFor(job, today = localDate()) {
  return job.review === 'ready' && openFor(job, today)
}

export function applicationStats(records, today = localDate()) {
  const replied = records.filter(row => row.responseAt)
  const waits = replied.map(row => daysBetween(row.appliedAt, row.responseAt)).filter(days => days !== null).sort((a, b) => a - b)
  const middle = Math.floor(waits.length / 2)
  return {
    today: records.filter(row => row.appliedAt === today).length,
    waiting: records.filter(row => row.stage === 'Submitted' && !row.responseAt).length,
    responseRate: records.length ? Math.round(100 * replied.length / records.length) : 0,
    median: waits.length ? (waits[middle] + waits[Math.floor((waits.length - 1) / 2)]) / 2 : null,
  }
}

export function applicationRecord(values, today = localDate()) {
  const trimmed = name => typeof values[name] === 'string' ? values[name].trim() : ''
  const title = trimmed('title')
  const company = trimmed('company')
  const appliedAt = trimmed('appliedAt')
  const responseAt = trimmed('responseAt')
  const rationale = trimmed('rationale')
  const link = trimmed('url')
  if (!title || !company || !rationale || (appliedAt && (!validDate(appliedAt) || appliedAt > today))) {
    throw new Error('Enter the employer, role, an application date on or before today if known, and your reason for applying.')
  }
  if (responseAt && (!validDate(responseAt) || (appliedAt && responseAt < appliedAt) || responseAt > today)) {
    throw new Error('The first response must be between the application date and today.')
  }
  if (link && !safeLink(link)) throw new Error('Use an HTTPS employer link.')
  const stage = trimmed('stage')
  if (!stages.includes(stage)) throw new Error('Choose an application stage.')
  return {
    id: trimmed('id'), jobId: trimmed('jobId'), title, company, appliedAt, responseAt, rationale,
    url: safeLink(link), stage, notes: trimmed('notes'),
  }
}
