import { evaluateTaste } from '../src/fieldwork/taste.js'
import { postingText } from './evidence.js'

const relevant = /education|curricul|instruction|adoption|implementation|customer success|enablement|assessment|training|learning|program|project|onboarding|community|operations|production|audiobooks|engagement/i
const identity = (company, title) => [company.replace(/[,\s]+(?:inc\.?|llc|ltd\.?)$/i, ''), title].map(text => text.toLowerCase().replace(/[^a-z0-9]/g, '')).join('/')

export function reviewDiscovery(boards, jobs, today) {
  const employers = Map.groupBy(jobs.filter(job => job.status === 'open'), job => identity(job.company, job.title))
  const leads = []
  const coverage = []
  for (const board of boards) {
    coverage.push({ company: board.company, count: board.rows.length,
      status: !board.read ? 'unavailable' : board.read < board.expected ? 'partial' : 'ok' })
    for (const row of board.rows) {
      if (row.closing && row.closing < today) continue
      const matches = employers.get(identity(row.company, row.title)) || []
      const attribution = { name: board.company, url: row.url }
      for (const match of matches) {
        match.discovery = [...(match.discovery || []).filter(ref => ref.name !== board.company), attribution]
      }
      if (matches.length || !relevant.test(row.title)) continue
      const body = postingText(row.description).join(' ')
      const taste = evaluateTaste({ title: row.title, body, location: row.location || '', employment: row.employment || '' })
      if (!taste.reasons.length) leads.push({ ...attribution, company: row.company, title: row.title, track: taste.track,
        fit: taste.fit, location: row.location, checked: today })
    }
  }
  return { leads: leads.sort((a, b) => b.fit - a.fit), coverage }
}
