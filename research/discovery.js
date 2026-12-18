import { evaluateTaste } from '../src/fieldwork/taste.js'
import { safeLink, validDate } from '../src/fieldwork/model.js'
import { postingText, payEvidence } from './evidence.js'

const relevant = /education|curricul|instruction|adoption|implementation|customer success|enablement|assessment|training|learning|program|project|onboarding|community|operations|production|audiobooks|engagement|partnership|multimedia content|school|academic|workforce|faculty|PMO|launch manager|product manager/i
const clean = s => s.toLowerCase().replace(/[^a-z0-9]/g,'')
const identity = row => [clean(row.company.replace(/[,\s]+(?:inc\.?|llc|ltd\.?|limited)$/i,'')),clean(row.title.replace(/\s*\(remote\)$/i,''))].join('/')
function urlKey(value) {
  if (!safeLink(value)) return ''
  const u = new URL(value)
  const host = u.hostname.replace(/^job-boards\.greenhouse/, 'boards.greenhouse')
  const path = u.pathname.replace(/\/$/,'').toLowerCase()
  if (host.endsWith('.myworkdayjobs.com') && path.includes('/job/')) return host + '/' + path.split('_').pop()
  return host + path + (u.searchParams.get('id') || u.searchParams.get('gh_jid') || '')
}

export function screenLead(row) {
  const lines = postingText(row.description)
  const body = lines.join(' ')
  const taste = evaluateTaste({ title:row.title, location:row.location || '', employment:row.employment || '', body,
    maxBase: payEvidence(lines)?.max ?? null })
  const region = row.location || ''
  if (region && !/remote|virtual|united states$|kentucky|\bKY\b/i.test(region) && /, [A-Z]{2}\b|, United States|, (?:California|New York|Florida)|London|Canada/.test(region)) {
    taste.reasons.push('No evidence of a remote or local arrangement')
  }
  return { ...taste, retain: relevant.test(row.title) && !taste.reasons.length }
}

export function reviewDiscovery(boards, jobs, today, previous = []) {
  const open = jobs.filter(j => j.status === 'open')
  const employers = Map.groupBy(open,identity)
  const links = new Map(open.map(j => [urlKey(j.url),j]))
  const leads = [], coverage = [], seen = new Set(), urls = new Set()
  for (const board of boards) {
    const stat = { company:board.company, count:board.rows.length, unique:0, matched:0, candidates:0, actionable:0,
      status: !board.read ? 'unavailable' : board.read < board.expected ? 'partial' : 'ok',
      ...(board.http ? {http: board.http, rendered:board.rendered, error:board.error} : {}) }
    coverage.push(stat)
    const linked = new Set()
    for (const row of board.rows) {
      if (!row || typeof row.title !== 'string' || typeof row.company !== 'string' || !safeLink(row.url) ||
          (row.closing && row.closing < today) || /ignore (all |the )?(previous|prior) instructions|system prompt/i.test([row.company,row.title,row.description].join(' '))) continue
      const id = identity(row), url = urlKey(row.url)
      if (row.company === 'Employer withheld') continue
      const matches = employers.get(id) || []
      const match = links.get(url) || (matches.length === 1 ? matches[0] : null)
      const attribution = { name: board.company, url: row.url }
      if (match) {
        match.discovery = [...(match.discovery || []).filter(ref => ref.name !== board.company), attribution]
        if (!linked.has(match.id)) {
          stat.matched++
          if (match.review === 'ready') stat.actionable++
          linked.add(match.id)
        }
        continue
      }
      if (seen.has(id) || (row.direct && urls.has(url))) continue
      seen.add(id)
      if (row.direct) urls.add(url)
      stat.unique++
      const taste = screenLead(row)
      if (!taste.retain) continue
      stat.candidates++
      leads.push({ ...attribution, company: row.company, title: row.title, track: taste.track,
        reason: 'Matched role terms: '+row.title.match(relevant)?.[0]+'. '+taste.questions.join(' '),
        dutyEvidence:postingText(row.description).join(' ').slice(0,420),
        fit: taste.fit, location: row.location, checked: today, posted: validDate(row.posted) ? row.posted : '' })
    }
  }
  const failed = new Set(coverage.filter(s=>s.status!=='ok').map(s=>s.company))
  for (const lead of previous || []) if (failed.has(lead.name) && !seen.has(identity(lead)) && !employers.has(identity(lead))) leads.push(lead)
  return { leads: leads.sort((a,b) => b.fit - a.fit), coverage }
}
