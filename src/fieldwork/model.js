import { evaluateTaste } from './taste.js'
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
  if (job.review !== 'ready' || !openFor(job, today)) return false
  const body = [job.body, job.dutyEvidence, job.requirement, ...(job.requirements || [])].filter(Boolean).join(' ')
  return evaluateTaste({ ...job, body }).reasons.length === 0
}

export function applicationStats(records, today = localDate()) {
  // Both views receive the same canonical list at the read and write boundaries.
  const replied = records.filter(row => row.responseAt && (row.replyVerified || row.responseAt !== row.unverifiedReply))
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
    ...(values.replyVerified === true ? {replyVerified:true} : {}),
    id: trimmed('id'), jobId: trimmed('jobId'), title, company, appliedAt, responseAt, rationale,
    url: safeLink(link), stage, notes: trimmed('notes'),
    ...Object.fromEntries(['confirmations','loggedDates','calibrationTrack','unverifiedReply'].filter(k => values[k]).map(k => [k,values[k]])),
  }
}

const fold = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
function reference(row) {
  const url = safeLink(row.url)
  if (!url) return ''
  const parsed = new URL(url)
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^(utm_|source$|ref$|gh_src$)/i.test(key)) parsed.searchParams.delete(key)
  }
  parsed.hash = ''
  parsed.searchParams.sort()
  return parsed.href.replace(/\/$/, '')
}

export function sameVacancy(a, b) {
  if (a.jobId && a.jobId === b.jobId) return true
  if (a.url && reference(a) && reference(a) === reference(b)) return true
  if ((a.jobId && b.jobId) || (a.url && b.url)) return false
  return fold(a.company) === fold(b.company) && fold(a.title) === fold(b.title)
}

// The application date is evidence, never part of vacancy identity.
export function canonicalApplications(records) {
  const rows = []
  for (const input of records) {
    const row = { ...input }
    if (row.confirmations?.length) {
      const confirmed = [...row.confirmations].sort()[0].slice(0, 10)
      if (row.appliedAt && confirmed !== row.appliedAt) row.loggedDates = [...new Set([...(row.loggedDates || []), row.appliedAt, confirmed])].sort()
      row.appliedAt = confirmed
    }
    if (row.responseAt && row.responseAt === row.unverifiedReply && row.replyVerified !== true) row.responseAt = ''
    const target = rows.find(other => sameVacancy(other, row))
    if (!target) { rows.push(row); continue }
    const dates = new Set([target.appliedAt, row.appliedAt, ...(target.loggedDates || []), ...(row.loggedDates || [])].filter(Boolean))
    const confirmations = [...new Set([...(target.confirmations || []), ...(row.confirmations || [])])].sort()
    if (confirmations.length) target.confirmations = confirmations
    if (dates.size > 1) target.loggedDates = [...dates].sort()
    target.appliedAt = confirmations[0]?.slice(0, 10) || [...dates].sort()[0] || ''
    target.jobId ||= row.jobId
    target.url ||= row.url
    if (row.calibrationTrack) target.calibrationTrack ||= row.calibrationTrack
    if (row.unverifiedReply) target.unverifiedReply ||= row.unverifiedReply
    if (row.replyVerified) target.replyVerified = true
    target.responseAt = [target.responseAt, row.responseAt].filter(d => d && (target.replyVerified || target.unverifiedReply !== d)).sort()[0] || ''
    if (target.stage === 'Submitted') target.stage = row.stage
    if (row.notes && !target.notes.includes(row.notes)) target.notes = [target.notes, row.notes].filter(Boolean).join('\n')
    if (target.notes.length > 3000) throw new Error('Combined notes exceed 3,000 characters. Shorten them before importing.')
  }
  return rows
}
