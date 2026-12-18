import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { reviewDiscovery } from './discovery.js'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { extractEvidence } from './evidence.js'
import { evaluateTaste } from '../src/fieldwork/taste.js'
import { localDate, safeLink, validDate } from '../src/fieldwork/model.js'

const titlePattern = /learn|educat|curricul|instruction|train|adoption|assess|implement|onboard|program|project|partnership|enablement|compliance|customer success|event|operat|professional develop|faculty|academic/i
const excludedTitle = /adjunct|\bintern(?:ship)?\b|paraprofessional|classroom teacher|substitute teacher|nursing|\bnurse\b|physician|clinical|medical assistant|virtual teacher|account executive|sales representative|business development representative|sales development representative|software engineer|resume drop.off/i
const excludedType = /part.time|temporary|\bcontract(?:or)?\b|internship|freelance/i
const localMarket = /frankfort|lexington,?\s+(?:ky|kentucky)|georgetown,?\s+(?:ky|kentucky)|versailles,?\s+(?:ky|kentucky)/i

function physicalLocation(value, remote = false) {
  if (localMarket.test(value)) return true
  if (!remote && !/\bremote\b|^united states$|^u\.?s\.?a?\.?$/i.test(value)) return false
  return !/\b(?:somalia|pakistan|honduras|canada|u\.?k\.?|united kingdom|india|europe|emea|latam|australia|philippines|germany|france|japan|singapore|mexico|brazil|argentina|mena|ksa|sub.saharan africa|belgrade)\b/i.test(value) || /\b(?:united states|usa|us)\b/i.test(value)
}

const fingerprint = value => typeof value === 'string' && value
  ? createHash('sha256').update(value).digest('hex') : ''

function cleanDate(value) {
  return typeof value === 'string' && validDate(value.slice(0, 10)) ? value.slice(0, 10) : ''
}

export function normalizeBoard(source, payload, today = localDate()) {
  const records = source.format === 'lever' ? payload : source.format === 'workday' ? payload.jobPostings : payload.jobs
  if (!Array.isArray(records)) throw new Error('Expected an employer job list.')
  const focus = source.focus && new RegExp(source.focus, 'i')
  return records.map(row => {
    if (row.isListed === false) return null
    if (focus && !focus.test(row.title)) return null
    const rawId = row.shortcode || row.id || row.externalPath || row.jobUrl
    const title = String(row.title || row.text || '').trim()
    const location = String(row.location?.name || row.location || row.categories?.location || row.locationsText || [row.city, row.region, row.country].filter(Boolean).join(', ') || '').trim()
    const rawLink = row.absolute_url || row.jobUrl || row.hostedUrl || row.url ||
      (source.format === 'workday' && row.externalPath ? source.publicRoot + row.externalPath : '')
    const url = safeLink(rawLink)
    if (!url || !rawId || !title) return null
    const rawDescription = source.format === 'lever'
      ? [row.description || row.descriptionPlain, ...(row.lists || []).map(list => list.content), row.additional || row.additionalPlain].filter(Boolean).join('\n')
      : row.content || row.descriptionHtml || row.description || ''
    const { lines, salary: quotedSalary, requirements } = extractEvidence(rawDescription)
    const annual = row.compensation?.summaryComponents?.find(component =>
      component.compensationType === 'Salary' && component.currencyCode === 'USD' && component.interval === '1 YEAR' &&
      component.minValue > 0 && component.maxValue >= component.minValue)
    const salary = annual ? { min: annual.minValue, max: annual.maxValue, quote: row.compensation.scrapeableCompensationSalarySummary } : quotedSalary
    const postingBody = lines.join(' ')
    const explicitRemote = /\b(?:(?:this (?:position|role|job)|it) is (?:a |fully )?remote|remote position with occasional travel)\b/i.test(postingBody)
    const geography = location || lines.find(line => /\b(?:united states|kentucky|remote)\b/i.test(line)) || ''
    const label = item => [item,item?.name,item?.label].find(v=>typeof v==='string' && v.trim())?.trim() || ''
    const kind = label(row.employmentType) || label(row.categories?.commitment) || label(source.employment)
    const context = {
      domain:label(source.domain)||label(row.domain), sector:label(source.sector)||label(row.sector),
      unit:label(row.department)||label(row.departments?.[0])||label(source.unit), employment:kind,
    }
    const taste = evaluateTaste({ title, body: postingBody, location: geography, ...context, maxBase: salary?.max ?? null })
    const futureInterest = /as soon as we have a similar opening|adding .{1,50} to our expert network, in anticipation of projects|future (?:coach|employment) opportunities only/i.test(postingBody)
    const unsuitable = futureInterest || taste.reasons.length || excludedTitle.test(title) || excludedType.test(title + ' ' + kind)
    const relevant = !unsuitable && (titlePattern.test(title) || taste.dutyScore >= 5) &&
      physicalLocation(geography, explicitRemote || row.isRemote === true || row.workplaceType === 'remote' || row.telecommuting === true || row.remote === true)
    const leverDate = source.format === 'lever' && Number.isFinite(row.createdAt) && Math.abs(row.createdAt) <= 8640000000000000
      ? new Date(row.createdAt).toISOString() : ''
    return {
      id: source.key + ':' + String(rawId), company: source.company, title, location: geography, url, ...context,
      posted: cleanDate(row.publishedAt || row.first_published || row.jobPostDate || leverDate),
      ...(cleanDate(row.closingAt) ? { closing: cleanDate(row.closingAt) } : {}),
      contextKey: fingerprint(JSON.stringify([context,geography,title])),
      fingerprint: fingerprint(annual ? JSON.stringify([rawDescription, annual, location, kind]) : rawDescription),
      ...(salary ? { pay: [salary.min, salary.max].map(value => '$' + value.toLocaleString('en-US')).join('–'), salaryQuote: salary.quote } : {}),
      ...(requirements.length ? { requirements } : {}),
      checked: today, status: unsuitable ? 'excluded' : 'open', review: 'unreviewed',
      track: taste.track, fit: taste.fit, gap: taste.questions.join(' '), source: source.key,
      checks: taste.questions,
      maxBase:salary?.max ?? null,
      dutyEvidence: lines.filter(line => /coach|train|teach|district|implement|adopt|troubleshoot|platform|rollout|debug|educat|course|curricul|design|develop|learning|eligib|reside|remote|states|kentucky|hourly|per hour|\/hr|quota|sales|required|mandatory|credential|operations|leadership|project|program|manage|partner|support/i.test(line)).join(' ').slice(0,3000),
      hourlyQuote:taste.hourlyQuote,
      stateQuote:taste.stateQuote,
      relevant,
    }
  }).filter(Boolean)
}

export function reconcile(previous, results, today = localDate()) {
  const indexed = new Map(previous.map(job => [job.id, job]))
  for (const { source, items, complete, verified = [] } of results) {
    if (!items) continue
    const current = new Map(items.map(job => [job.id, job]))
    for (const job of verified) indexed.set(job.id, job)
    const before = [...indexed.values()].filter(j=>j.source===source.key && j.status==='open')
    const retained = before.filter(j=>current.has(j.id) || verified.some(v=>v.id===j.id))
    const drop = complete && before.length >= 3 && retained.length < before.length * .3
    if (drop) {
      const report = results.find(r=>r.source===source)
      report.partial = true
      report.error = 'Large drop in listings. Missing jobs retained pending verification.'
    }
    if (complete && !drop) {
      for (const job of indexed.values()) {
        if (job.source === source.key && job.status === 'open' && !current.has(job.id) && !verified.some(record => record.id === job.id)) {
          indexed.set(job.id, { ...job, status: 'closed', checked: today })
        }
      }
    }
    for (const item of current.values()) {
      const old = indexed.get(item.id)
      if (!old && !item.relevant) continue
      if (old?.excludedAfterReview && old.fingerprint && old.fingerprint === item.fingerprint) {
        indexed.set(item.id, { ...old, checked: today })
        continue
      }
      const { relevant, ...job } = item
      if (job.status === 'excluded' || (old?.review === 'unreviewed' && !relevant)) {
        if (old) indexed.set(job.id, { ...old, ...job, status: 'excluded', review: 'unreviewed', rationale: '', requirement: '' })
        continue
      }
      const isChanged = (old?.contextKey && old.contextKey !== job.contextKey) || old?.fingerprint && job.fingerprint && old.fingerprint !== job.fingerprint
      const preserve = old?.review && old.review !== 'unreviewed' && !isChanged
      indexed.set(item.id, {
        ...old, ...job, posted: old?.posted || job.posted,
        ...(old?.excludedAfterReview ? { excludedAfterReview: false } : {}),
        fingerprint: job.fingerprint || old?.fingerprint || '',
        ...(job.fingerprint && old?.salaryQuote && !job.salaryQuote ? { pay: '', salaryQuote: '' } : {}),
        ...(preserve ? {
          review: old.review, track: old.track, company: old.company, location: old.location || job.location,
          title: old.title, url: old.url, gap: old.gap ?? job.gap,
        } : isChanged ? { rationale: '', gap: 'The employer changed the posting. Review the updated requirements.', requirement: '' } : {}),
      })
    }
  }
  return [...indexed.values()].sort((a, b) => a.id.localeCompare(b.id))
}

async function json(url, init = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Object.assign(new Error('Employer source unavailable.'), { status: response.status, retryAfter: response.headers.get('retry-after') })
  return response.json()
}

const tenantClock = new Map()
async function workday(url, init) {
  const host = new URL(url).hostname
  await new Promise(resolve => setTimeout(resolve, Math.max(0, (tenantClock.get(host)||0) - Date.now())))
  tenantClock.set(host,Date.now()+1100)
  try {
    return await json(url, init)
  } catch (error) {
    if (error.status === 429) {
      const seconds = Number(error.retryAfter)
      const date = Date.parse(error.retryAfter)
      const wait = error.retryAfter && Number.isFinite(seconds) ? seconds * 1000 : date - Date.now()
      tenantClock.set(host, Date.now() + Math.max(2500, Number.isFinite(wait) ? wait : 4000))
    }
    throw error
  }
}

async function oracle(source, old, today) {
  const records = new Map()
  const verified = []
  const init = { headers: { 'REST-Framework-Version': '4' } }
  const request = (endpoint, finder, extra = {}) => json(source.url + endpoint + '?' + new URLSearchParams({ finder, onlyData: 'true', ...extra }), init)
  for (const query of source.queries) {
    const payload = await request('recruitingCEJobRequisitions', `findReqs;siteNumber=${source.site},keyword=${query},limit=25,offset=0`, { expand: 'requisitionList' })
    const list = payload.items?.[0]?.requisitionList?.items ?? []
    for (const row of list) {
      if (/^\d+$/.test(row.Id) && row.PrimaryLocationCountry === 'US' &&
          (row.WorkplaceType === 'Remote' || localMarket.test(row.PrimaryLocation)) && !excludedType.test(row.JobSchedule || '')) records.set(row.Id, row)
    }
  }
  for (const job of old.filter(job => job.source === source.key && job.status === 'open')) {
    const id = job.id.slice(source.key.length + 1)
    if (/^\d+$/.test(id) && !records.has(id)) records.set(id, {})
  }
  const rows = []
  for (const [id, fallback] of records) {
    const response = await request('recruitingCEJobRequisitionDetails', `ById;Id=${id},siteNumber=${source.site}`)
    const details = response.items?.find(row => row.Id === id)
    const previous = old.find(job => job.id === `${source.key}:${id}`)
    const closing = cleanDate(details?.ExternalPostedEndDate || fallback.PostingEndDate)
    if (!details || (closing && closing < today)) {
      if (previous) verified.push({ ...previous, status: 'closed', checked: today })
      continue
    }
    rows.push({
      id, title: details.Title, jobUrl: source.publicRoot + id,
      location: [details.WorkplaceType, details.PrimaryLocation].filter(Boolean).join(' · '),
      isRemote: details.WorkplaceType === 'Remote', employmentType: details.JobSchedule,
      jobPostDate: details.ExternalPostedStartDate || fallback.PostedDate, closingAt: closing,
      content: [details.ExternalDescriptionStr, details.ExternalResponsibilitiesStr, details.ExternalQualificationsStr].filter(Boolean).join('\n'),
    })
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return { source, items: normalizeBoard(source, { jobs: rows }, today), complete: false, count: rows.length, verified }
}

export function pinpointRows(payload) {
  return payload.data.map(row => {
    const annual = row.compensation_visible && row.compensation_frequency === 'year' &&
      row.compensation_currency === 'USD' && Number.isFinite(row.compensation_minimum) && Number.isFinite(row.compensation_maximum)
    const salary = annual ? 'Annual salary: $' + row.compensation_minimum + '–$' + row.compensation_maximum : ''
    return { id: row.id, title: row.title, jobUrl: row.url, location: row.location?.name,
      isRemote: row.workplace_type === 'remote', employmentType: row.employment_type_text, closingAt: row.deadline_at,
      content: [row.description, row.key_responsibilities, row.skills_knowledge_expertise, salary].filter(Boolean).join('\n') }
  })
}

export function smartRecruitersRow(row) {
  if (!row.active || !row.applyUrl) return []
  return [{ id: row.id, title: row.name, jobUrl: row.postingUrl, location: row.location.fullLocation,
    isRemote: row.location.remote, publishedAt: row.releasedDate, employmentType: row.typeOfEmployment?.label,
    content: Object.values(row.jobAd.sections).map(section => section.text).join('\n') }]
}

export function icimsRows(source, html) {
  const script = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)
  if (!script) throw new Error('Missing job metadata')
  const posting = JSON.parse(script[1])
  if (posting['@type'] !== 'JobPosting' || !posting.title || !posting.description) throw new Error('Invalid job metadata')
  if (!html.includes('iCIMS_ApplyOnlineButton')) {
    if (/job is no longer available|position has been filled/i.test(html)) return []
    throw new Error('Application could not be verified')
  }
  return [{ id: new URL(source.url).pathname.split('/')[2], title: posting.title, content: posting.description,
    location: posting.jobLocation[0].address.addressCountry, jobUrl: source.publicRoot,
    publishedAt: posting.datePosted }]
}

export function applicationRows(source, html) {
  const path = new URL(source.url).pathname
  if (source.format === 'jazzhr') {
    const scripts = html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)
    const job = Array.from(scripts, match => JSON.parse(match[1])).find(row => row['@type'] === 'JobPosting')
    if (!job && /position (?:has been filled|is no longer available)/i.test(html)) return []
    if (!job?.description || job.url !== source.url || !/<form[^>]+id="form_submit_new_resume"/i.test(html)) {
      throw new Error('Cannot verify application form')
    }
    if (job.jobLocationType !== 'TELECOMMUTE' || job.applicantLocationRequirements?.name !== 'US' ||
      job.employmentType !== 'FULL_TIME') return []
    return [{ id: path.split('/')[2], title: job.title, content: job.description,
      jobUrl: source.url, location: 'Remote – US', publishedAt: job.datePosted, closingAt: job.validThrough }]
  }
  const data = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
  const job = data && JSON.parse(data[1]).props?.pageProps?.apiData?.jobPost
  if (!job?.uuid || !path.endsWith('/' + job.uuid)) throw new Error('Unexpected posting')
  if (job.unlistedFromSearch || job.activeJobApplication === null) return []
  if (!job.activeJobApplication || !job.description?.role || !/<button[^>]*data-disabled="false"[^>]*data-testid="Apply now"/.test(html)) {
    throw new Error('Cannot verify application button')
  }
  if (job.employmentType?.label !== 'SALARIED_FT' || !job.workLocations?.includes('Remote (United States)')) return []
  return [{ id: job.uuid, title: job.name, content: job.description.role,
    jobUrl: source.url, location: 'Remote (United States)' }]
}

async function collect(source, old, today) {
  try {
    if (['icims', 'jazzhr', 'rippling'].includes(source.format)) {
      const response = await fetch(source.url, { signal: AbortSignal.timeout(12000) })
      if ([404, 410].includes(response.status)) return { source, items: [], complete: true, count: 0 }
      if (!response.ok) throw new Error('Job unavailable')
      const parse = source.format === 'icims' ? icimsRows : applicationRows
      const rows = parse(source, await response.text()).filter(row => !row.closingAt || row.closingAt.slice(0, 10) >= today)
      return { source, items: normalizeBoard(source, { jobs: rows }, today), complete: true, count: rows.length }
    }
    if (source.format === 'smartrecruiters-detail') {
      let rows
      try { rows = smartRecruitersRow(await json(source.url)) }
      catch (error) { if (![404, 410].includes(error.status)) throw error; rows = [] }
      return { source, items: normalizeBoard(source, { jobs: rows }, today), complete: true, count: rows.length }
    }
    if (source.format === 'oracle') return await oracle(source, old, today)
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
        verified.push({ ...job, sector:source.sector||job.sector||'', domain:source.domain||job.domain||'',
          unit:job.unit||'', employment:job.employment||'', checked: today })
      }
      return { source, items: [], complete: false, count: verified.filter(job => job.status === 'open').length, verified }
    }
    if (source.format !== 'workday') {
      const body = await json(source.url)
      const payload = source.format === 'pinpoint' ? { jobs: pinpointRows(body) } : body
      const items = new Map(normalizeBoard(source, payload, today).map(item => [item.id, item]))
      const verified = []
      if (source.format === 'workable' && source.detailsUrl) {
        for (const row of body.jobs) {
          const job = items.get(`${source.key}:${row.shortcode}`)
          if (!job?.relevant || !/^[A-Z\d]+$/.test(row.shortcode)) continue
          try {
            const details = await json(source.detailsUrl + row.shortcode)
            if (details.state && details.state !== 'published') {
              items.delete(job.id)
              continue
            }
            const [enriched] = normalizeBoard(source, { jobs: [{
              ...row, publishedAt: details.published, isRemote: details.remote || details.workplace === 'remote',
              content: [details.description, details.requirements, details.benefits].filter(Boolean).join('\n'),
              employmentType: { full: 'Full time', part: 'Part time', contract: 'Contract' }[details.type],
            }] }, today)
            if (enriched) items.set(job.id, enriched)
          } catch (error) {
            if ([404, 410].includes(error.status)) items.delete(job.id)
          }
        }
      }
      // A role can be accepting applications through its own posting while absent on a board listing.
      if (source.format === 'greenhouse') {
        for (const job of old.filter(job => job.status === 'open' && job.review !== 'unreviewed' && job.source === source.key && !items.has(job.id))) {
          const id = job.id.slice(source.key.length + 1)
          if (!/^\d+$/.test(id)) continue
          try {
            const record = await json(new URL(id + '?questions=true', source.url.split('?')[0] + '/'))
            if (Array.isArray(record.questions) && record.questions.length) {
              const [normalized] = normalizeBoard(source, { jobs: [record] }, today)
              if (normalized) items.set(job.id, normalized)
              else verified.push({ ...job })
            } else verified.push({ ...job })
          } catch (error) {
            if (![404, 410].includes(error.status)) verified.push({ ...job })
          }
        }
      }
      return { source, items: [...items.values()], complete: true, count: items.size, verified }
    }
    const items = new Map()
    let queriesRead = 0
    let detailReads = 0
    let rateLimited = false
    for (const searchText of source.queries) {
      if (rateLimited) break
      for (const offset of [0, 20]) {
        let body
        try {
          body = await workday(source.url + '/jobs', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ limit: 20, offset, searchText, appliedFacets: {} }),
          })
        } catch (error) {
          console.warn(`${source.company} discovery unavailable (${error.status || error.cause?.code || error.name}).`)
          rateLimited = error.status === 429
          break
        }
        if (!offset) queriesRead++
        for (const row of normalizeBoard(source, body, today)) items.set(row.id, row)
        if (body.jobPostings.length < 20 || offset + 20 >= body.total) break
      }
    }
    const verified = []
    const candidates = new Map([...items.values(), ...old.filter(job => job.source === source.key && job.status === 'open')].map(job => [job.id, job]))
    const ordered = [...candidates.values()].sort((a, b) => Number(b.review === 'ready') - Number(a.review === 'ready'))
    for (const job of ordered) {
      if (rateLimited && job.review === 'unreviewed') continue
      const candidate = items.get(job.id)
      if (job.review === 'unreviewed' && !(candidate?.relevant ?? true) && !job.posted) continue
      const path = job.id.slice(source.key.length + 1)
      if (!path.startsWith('/job/')) continue
      try {
        const response = await workday(source.url + path)
        detailReads++
        const record = response.jobPostingInfo
        if (record?.canApply === false || record?.posted === false) {
          items.delete(job.id)
          verified.push({ ...job, status: 'closed', checked: today })
        } else if (record?.title) {
          const sourceJob = items.get(job.id) || job
          const [details] = normalizeBoard(source, { jobPostings: [{
            title: record.title, externalPath: path, locationsText: [record.location, ...(record.additionalLocations || [])].filter(Boolean).join('; ') || sourceJob.location,
            jobPostDate: record.startDate, description: record.jobDescription, employmentType: record.timeType,
          }] }, today)
          items.set(job.id, {
            ...job, ...sourceJob, ...details, id: job.id, url: sourceJob.url,
            relevant: details?.relevant || sourceJob.relevant || job.review !== 'unreviewed',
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
        if (error.status === 429) rateLimited = true
      }
    }
    return { source, items: queriesRead || detailReads || verified.length ? [...items.values()] : null,
      complete: false, count: items.size, verified, partial: queriesRead < source.queries.length }
  } catch (error) {
    console.warn(`${source.company} feed unavailable (${error.status || error.cause?.code || error.name}).`)
    return { source, items: null }
  }
}

export const quorum = rows => rows.filter(r=>r.items && !r.partial).length > rows.length/2

export async function collectGroups(sources, read) {
  const groups = new Map(), output = []
  for (const source of sources) {
    try {
      const url = new URL(source.url)
      if (!safeLink(url.href)) throw Error()
      if (!groups.has(url.hostname)) groups.set(url.hostname,[])
      groups.get(url.hostname).push(source)
    } catch {
      output.push({source:source || {company:'Invalid source'}, items:null, error:'Invalid provider URL'})
    }
  }
  await Promise.all([...groups.values()].map(async group=>{
    const limit = group.some(s=>s.format==='workday') ? 1 : 3
    const worker = async()=>{
      while (group.length) {
        const source = group.shift()
        try { output.push(await read(source)) }
        catch { output.push({source,items:null,error:'Provider failed'}) }
        if (group.length) await new Promise(r=>setTimeout(r,350))
      }
    }
    await Promise.all(Array.from({length:Math.min(group.length,limit)},worker))
  }))
  return output
}

export function collectInputs(employers, boards, discovery) {
  return Promise.all([employers(), boards(), discovery()])
}

async function main() {
  const previous = JSON.parse(await readFile(new URL('./results.json', import.meta.url)))
  const sources = JSON.parse(await readFile(new URL('./sources.json', import.meta.url)))
  const unavailable = company => ({company, rows:[], read:0, expected:1})
  const readBoards = () => promisify(execFile)('python3', [fileURLToPath(new URL('./boards.py', import.meta.url))],
    { timeout: 240000, maxBuffer: 16000000 }).then(({stdout}) => JSON.parse(stdout)).catch(error => {
      console.warn('Specialist board scan unavailable', error.code)
      return previous.coverage.filter(s => s.http).map(s => ({
        ...unavailable(s.company), http:[], error:'Board scanner unavailable'
      }))
    })
  const today = localDate()
  const readEmployers = () => collectGroups(sources,source=>collect(source,previous.jobs,today))
  const readFeeds = () => promisify(execFile)('python3', [fileURLToPath(new URL('./discovery.py', import.meta.url))],
    { timeout:180000, maxBuffer: 100 * 1024 * 1024 }).then(({stdout}) => JSON.parse(stdout))
    .catch(() => ['Remote OK','We Work Remotely'].map(unavailable))
  const [jobs, boards, feeds] = await collectInputs(readEmployers, readBoards, readFeeds)
  const reconciled = reconcile(previous.jobs, jobs, today)
  const discovery = reviewDiscovery([...feeds, ...boards], reconciled, today, previous.discoveryLeads)
  const next = {
    checkedAt: new Date().toISOString(),
    jobs: reconciled,
    discoveryLeads: discovery.leads,
    coverage: jobs.map(({ source, items, count, partial, error }) => ({
      error,
      company: source.company, status: items ? (partial ? 'partial' : 'ok') : 'unavailable', ...(items ? { count } : {}),
    })).concat(discovery.coverage).sort((a, b) => a.company.localeCompare(b.company)),
  }
  if (!quorum(jobs)) throw new Error('Insufficient healthy employer sources. Existing jobs were preserved.')
  console.log(`${jobs.filter(job => job.items).length}/${sources.length} employer boards read; ${next.jobs.filter(job => job.status === 'open').length} open relevant postings.`)
  const directory = fileURLToPath(new URL('.',import.meta.url))
  const temporary = resolve(directory,crypto.randomUUID()+'.next.json')
  await mkdir(directory, { recursive: true })
  await writeFile(temporary, JSON.stringify(next, null, 2) + '\n')
  await rename(temporary, resolve(directory, 'results.json'))
}

if (process.argv[1] && import.meta.url === new URL('file:' + resolve(process.argv[1])).href) await main()
