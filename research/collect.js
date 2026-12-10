import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { localDate, safeLink, validDate } from '../src/fieldwork/model.js'

const titlePattern = /learn|educat|curricul|instruction|train|adoption|assess|implement|onboard|program|project|partnership|enablement|compliance|customer success|event|operat|professional develop|faculty|academic/i
const excludedTitle = /adjunct|\bintern\b|paraprofessional|classroom teacher|substitute teacher|nurse|physician|clinical|account executive|business development representative|sales development representative|software engineer/i
const excludedType = /part.time|temporary|contractor|internship|freelance/i
const localMarket = /frankfort|lexington,?\s+(?:ky|kentucky)|georgetown,?\s+(?:ky|kentucky)|versailles,?\s+(?:ky|kentucky)/i

export function track(title) {
  if (/curricul|instruction|learn|train|assessment|academic/i.test(title)) return 'Learning & curriculum'
  if (/partner|customer success|adoption|onboard|implementation/i.test(title)) return 'Partner enablement'
  if (/compliance|regulatory|licensing|event/i.test(title)) return 'Events & regulation'
  return 'Program operations'
}

function physicalLocation(value, remote = false) {
  if (localMarket.test(value)) return true
  if (!remote && !/\bremote\b|^united states$|^u\.?s\.?a?\.?$/i.test(value)) return false
  return !/\b(?:canada|uk|united kingdom|india|europe|emea|latam|australia)\b/i.test(value) || /\b(?:united states|usa|us)\b/i.test(value)
}

const fingerprint = value => typeof value === 'string' && value
  ? createHash('sha256').update(value).digest('hex') : ''

function cleanDate(value) {
  return typeof value === 'string' && validDate(value.slice(0, 10)) ? value.slice(0, 10) : ''
}

export function normalizeBoard(source, payload, today = localDate()) {
  const records = source.format === 'lever' ? payload : source.format === 'workday' ? payload.jobPostings : payload.jobs
  if (!Array.isArray(records)) throw new Error('Expected an employer job list.')
  return records.map(row => {
    const rawId = row.id || row.externalPath || row.jobUrl
    const title = String(row.title || row.text || '').trim()
    const location = String(row.location?.name || row.location || row.categories?.location || row.locationsText || '').trim()
    const rawLink = row.absolute_url || row.jobUrl || row.hostedUrl ||
      (source.format === 'workday' && row.externalPath ? source.publicRoot + row.externalPath : '')
    const url = safeLink(rawLink)
    if (!url || !rawId || !title) return null
    const leverDate = source.format === 'lever' && Number.isFinite(row.createdAt) && Math.abs(row.createdAt) <= 8640000000000000
      ? new Date(row.createdAt).toISOString() : ''
    return {
      id: source.key + ':' + String(rawId), company: source.company, title, location, url,
      posted: cleanDate(row.publishedAt || row.first_published || row.jobPostDate || leverDate),
      fingerprint: fingerprint(row.content || row.descriptionHtml || row.description),
      checked: today, status: 'open', review: 'unreviewed', track: track(title), source: source.key,
      relevant: titlePattern.test(title) && !excludedTitle.test(title) &&
        !excludedType.test(row.employmentType || row.categories?.commitment || '') &&
        physicalLocation(location, row.isRemote === true || row.workplaceType === 'remote'),
    }
  }).filter(Boolean)
}

export function reconcile(previous, results, today = localDate()) {
  const indexed = new Map(previous.map(job => [job.id, job]))
  for (const { source, items, complete, verified = [] } of results) {
    if (!items) continue
    const current = new Map(items.map(job => [job.id, job]))
    for (const job of verified) indexed.set(job.id, job)
    if (complete) {
      for (const job of indexed.values()) {
        if (job.source === source.key && job.status !== 'closed' && !current.has(job.id)) {
          indexed.set(job.id, { ...job, status: 'closed', checked: today })
        }
      }
    }
    for (const item of current.values()) {
      const old = indexed.get(item.id)
      if (!old && !item.relevant) continue
      const { relevant, ...job } = item
      const isChanged = old?.fingerprint && job.fingerprint && old.fingerprint !== job.fingerprint
      const preserve = old?.review && old.review !== 'unreviewed' && !isChanged
      indexed.set(item.id, {
        ...old, ...job, posted: old?.posted || job.posted,
        fingerprint: job.fingerprint || old?.fingerprint || '',
        ...(preserve ? {
          review: old.review, track: old.track, company: old.company, location: old.location || job.location,
          title: old.title, url: old.url,
        } : isChanged ? { rationale: '', gap: 'The employer changed the posting. Review the updated requirements.', requirement: '' } : {}),
      })
    }
  }
  return [...indexed.values()].sort((a, b) => a.id.localeCompare(b.id))
}

async function json(url, init = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Object.assign(new Error('Employer source unavailable.'), { status: response.status })
  return response.json()
}

async function collect(source, old, today) {
  try {
    if (source.format === 'direct') {
      const verified = []
      for (const job of old.filter(job => job.source === source.key && job.status === 'open')) {
        const response = await fetch(job.url, { signal: AbortSignal.timeout(12000) })
        if ([404, 410].includes(response.status) || (job.closing && job.closing < today)) {
          verified.push({ ...job, status: 'closed', checked: today })
          continue
        }
        if (!response.ok) throw new Error('Employer source unavailable.')
        const body = await response.text()
        if (!body.includes(new URL(job.url).pathname + '/pre_apply')) throw new Error('Application route could not be verified.')
        verified.push({ ...job, checked: today })
      }
      return { source, items: [], complete: false, count: verified.filter(job => job.status === 'open').length, verified }
    }
    if (source.format !== 'workday') {
      const body = await json(source.url)
      const items = normalizeBoard(source, body, today)
      return { source, items, complete: true, count: items.length }
    }
    const items = new Map()
    for (const searchText of source.queries) {
      const body = await json(source.url + '/jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 20, offset: 0, searchText, appliedFacets: {} }),
      })
      for (const row of normalizeBoard(source, body, today)) items.set(row.id, row)
    }
    const verified = []
    for (const job of new Map([...items.values(), ...old.filter(job => job.source === source.key && job.status === 'open')].map(job => [job.id, job])).values()) {
      if (job.review === 'unreviewed' && (job.posted || !job.relevant)) continue
      const path = job.id.slice(source.key.length + 1)
      if (!path.startsWith('/job/')) continue
      try {
        const response = await json(source.url + path)
        const record = response.jobPostingInfo
        if (record?.canApply === false || record?.posted === false) {
          items.delete(job.id)
          verified.push({ ...job, status: 'closed', checked: today })
        } else if (record?.title) {
          items.set(job.id, {
            ...job, ...items.get(job.id), id: job.id, relevant: job.relevant ?? true, checked: today,
            posted: cleanDate(record.startDate) || job.posted,
            fingerprint: fingerprint(record.jobDescription) || job.fingerprint || '',
          })
        }
      } catch (error) {
        if ([404, 410].includes(error.status)) {
          items.delete(job.id)
          verified.push({ ...job, status: 'closed', checked: today })
        } else if (job.review !== 'unreviewed') {
          // An unsuccessful detail check cannot extend application readiness.
          items.delete(job.id)
        }
      }
      await new Promise(resolve => setTimeout(resolve, 150))
    }
    return { source, items: [...items.values()], complete: false, count: items.size, verified }
  } catch {
    return { source, items: null }
  }
}

async function main() {
  const previous = JSON.parse(await readFile(new URL('./results.json', import.meta.url)))
  const sources = JSON.parse(await readFile(new URL('./sources.json', import.meta.url)))
  const jobs = []
  const today = localDate()
  // Separate platforms so an ATS receives at most one concurrent board request.
  const groups = Map.groupBy(sources, source => new URL(source.url).hostname)
  await Promise.all([...groups.values()].map(async group => {
    for (const source of group) {
      jobs.push(await collect(source, previous.jobs, today))
      await new Promise(resolve => setTimeout(resolve, 350))
    }
  }))
  const next = {
    checkedAt: new Date().toISOString(),
    jobs: reconcile(previous.jobs, jobs, today),
    coverage: jobs.map(({ source, items, count }) => ({
      company: source.company, status: items ? 'ok' : 'unavailable', ...(items ? { count } : {}),
    })).sort((a, b) => a.company.localeCompare(b.company)),
  }
  if (!jobs.some(job => job.items)) throw new Error('No employer feeds could be read. Existing jobs were preserved.')
  const changed = JSON.stringify(next.jobs) !== JSON.stringify(previous.jobs) || JSON.stringify(next.coverage) !== JSON.stringify(previous.coverage)
  console.log(`${jobs.filter(job => job.items).length}/${sources.length} employer boards read; ${next.jobs.filter(job => job.status === 'open').length} open relevant postings.`)
  if (changed || !previous.checkedAt) {
    const directory = resolve('research')
    await mkdir(directory, { recursive: true })
    await writeFile(resolve(directory, 'results.next.json'), JSON.stringify(next, null, 2) + '\n')
    await rename(resolve(directory, 'results.next.json'), resolve(directory, 'results.json'))
  }
}

if (process.argv[1] && import.meta.url === new URL('file:' + resolve(process.argv[1])).href) await main()
