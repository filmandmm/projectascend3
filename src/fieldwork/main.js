import '@fontsource-variable/manrope'
import '@fontsource-variable/dm-sans'
import './style.css'
import bundledCatalog from '../../research/results.json'
import { caseOutput, demo } from './demo.js'
import { learnedAffinities, searchHistory, directionFor } from './taste.js'
import { hosted, request } from '../hosted.js'
import { canonicalApplications, sameVacancy, applicationRecord, daysBetween, emptyDesk, localDate, openFor, readyFor, safeLink, sortJobs } from './model.js'
import { action, applicationForm, applicationsPage, dashboard, esc, frame, icon, jobDetails, jobsList, jobsPage, settingsPage, signIn } from './ui.js'

const app = document.querySelector('#app')
const dialog = document.querySelector('#dialog')
const toast = document.querySelector('#toast')
const key = 'fieldwork.workspace.v1'
const portfolio = new URLSearchParams(location.search).get('demo') === '1'
const filters = { search: '', track: '', review: '' }
let result = hosted ? { checkedAt: null, coverage: [], jobs: [] } : bundledCatalog
let jobById = new Map(result.jobs.map(job => [job.id, job]))
function setCatalog(next) {
  result = next
  jobById = new Map(result.jobs.map(job => [job.id, job]))
}
let state = { fieldwork: emptyDesk() }
let revision = 0
let authorized = !hosted
let loaded = !hosted
let saving = false
let queue = ''
let visibleRows = 25
let toastTimer
let searchTimer
let searchVersion = 0
let jobsPageNumber = 1
let refreshing = false

function view() {
  const page = location.hash.slice(1)
  return ['jobs', 'applications', 'settings'].includes(page) ? page : 'dashboard'
}

function notify(text) {
  toast.textContent = text
  toast.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500)
}

function updateJobs(all) {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return all.filter(job => {
    const haystack = [job.title, job.company, job.track, job.location].join(' ').toLowerCase()
    return (!filters.track || filters.track === job.track) &&
      (!filters.review || (filters.review === 'ready' ? readyFor(job) && !state.fieldwork.dismissed.includes(job.id) && !state.fieldwork.applications.some(row => samePosting(row, job)) : filters.review === job.review)) &&
      terms.every(term => haystack.includes(term))
  })
}

function samePosting(record, job) {
  return sameVacancy(record, { ...job, jobId: job.id })
}

function render() {
  if (portfolio) {
    app.innerHTML = demo()
    document.title = 'Fieldwork · Interactive portfolio demo'
    return
  }
  if (hosted && !authorized) {
    app.innerHTML = loaded ? signIn() : '<main class="auth"><p role="status">Opening Fieldwork…</p></main>'
    return
  }
  const desk = state.fieldwork
  const all = sortJobs(result.jobs.filter(job => openFor(job)))
  const hidden = new Set(desk.dismissed)
  const queueJobs = all.filter(job => !hidden.has(job.id) && !desk.applications.some(record => samePosting(record, job)))
  const history = searchHistory(desk.applications)
  const applied = new Set(desk.applications.map(row => row.jobId).filter(Boolean))
  const affinity = learnedAffinities([
    ...history.filter(row => !/unknown|unlisted/i.test(row.title)).map(row => ({ jobId: row.key, track: row.direction.track, action: 'applied' })),
    ...desk.signals.filter(item => item.track).map(item => ({
      jobId: item.jobId || `${item.company} · ${item.note}`, track: item.track, action: 'applied',
    })), ...desk.feedback.filter(event => !applied.has(event.jobId)),
  ])
  const weight = job => (job.fit || 0) + (affinity.get(directionFor(job)?.track || job.track)?.score || 0)
  const today = localDate()
  const ready = queueJobs.filter(job => readyFor(job, today))
  const recent = queueJobs.filter(job => {
    const age = daysBetween(job.posted, today)
    return age !== null && age >= 0 && age < 7
  })
  const explore = queueJobs.filter(job => job.review === 'unreviewed').sort((a, b) => (b.posted || '').localeCompare(a.posted || '') || weight(b) - weight(a))
  const briefs = queueJobs.filter(job => job.review === 'followup')
  const saved = queueJobs.filter(job => desk.saved.includes(job.id))
  const active = view()
  const content = ({
    dashboard: () => dashboard({ ready, recent, visibleRows, saved, desk, result, selection: queue || (ready.length ? 'ready' : briefs.length ? 'confirm' : 'explore'), briefs, explore }),
    jobs: () => jobsPage(updateJobs(all), all, filters, result),
    applications: () => applicationsPage(desk.applications),
    settings: () => settingsPage(desk, result, affinity),
  })[active]()
  app.innerHTML = frame(active, content, hosted)
  document.title = `${active[0].toUpperCase() + active.slice(1)} · Fieldwork`
  if (active === 'jobs' && hosted) void indexedSearch()
}

async function indexedSearch() {
  const version = ++searchVersion
  // The ready queue is personal. Apply history before pagination, never send it to the catalog.
  if (filters.review === 'ready') {
    const matches = updateJobs(sortJobs(result.jobs.filter(job => openFor(job))))
    document.querySelector('#job-results').innerHTML = jobsList(matches)
    document.querySelector('#job-count').textContent = matches.length + ' ready to apply'
    document.querySelector('#job-pages').innerHTML = ''
    return
  }
  const params = new URLSearchParams({ q: filters.search, review: filters.review, track: filters.track, page: String(jobsPageNumber) })
  try {
    const response = await request('catalog/search?' + params)
    if (view() !== 'jobs' || version !== searchVersion || !authorized) return
    document.querySelector('#job-results').innerHTML = jobsList(response.jobs)
    document.querySelector('#job-count').textContent = response.total + (response.total === 1 ? ' open job' : ' open jobs')
    const end = Math.min(response.total, jobsPageNumber * 50)
    const begin = end ? (jobsPageNumber - 1) * 50 + 1 : 0
    document.querySelector('#job-pages').innerHTML = response.total > 50
      ? `<span>${begin}–${end} of ${response.total}</span>
        ${jobsPageNumber > 1 ? action('jobs-page', 'Previous', 'chevron-left', String(jobsPageNumber - 1)) : ''}
        ${end < response.total ? action('jobs-page', 'Next', 'chevron-right', String(jobsPageNumber + 1)) : ''}` : ''
  } catch (error) {
    if (version === searchVersion && view() === 'jobs' && error.status === 401) resetSignIn('Your session ended. Sign in again.')
  }
}

function setRecord(record) {
  state = { ...record, fieldwork: { ...emptyDesk(), ...record.fieldwork, applications: canonicalApplications(record.fieldwork?.applications || []) } }
}

async function load() {
  loaded = true
  if (!hosted) {
    try { setRecord(JSON.parse(localStorage.getItem(key)) || {}) } catch { setRecord({}) }
    return render()
  }
  const session = await request('session')
  authorized = session.authenticated
  if (authorized) {
    const [remote, catalog] = await Promise.all([request('workspace'), request('catalog')])
    setCatalog(catalog)
    setRecord(remote.state)
    revision = remote.revision
  }
  render()
}

function resetSignIn(message) {
  authorized = false
  if (dialog.open) dialog.close()
  dialog.replaceChildren()
  setRecord({})
  app.innerHTML = signIn(message)
}

async function save(change) {
  if (saving) throw new Error('A change is already saving.')
  const next = structuredClone(state)
  change(next.fieldwork)
  next.fieldwork.applications = canonicalApplications(next.fieldwork.applications)
  saving = true
  try {
    if (hosted) {
      const uploaded = await request('workspace', 'PUT', { revision, state: next })
      revision = uploaded.revision
    } else localStorage.setItem(key, JSON.stringify(next))
    setRecord(next)
    render()
  } catch (error) {
    if (error.status === 409) {
      await load()
      throw new Error('Another device saved a newer version. Check your changes and submit again.')
    }
    if (error.status === 401) resetSignIn('Your session ended. Sign in again.')
    throw error
  } finally {
    saving = false
  }
}

function open(title, subtitle, body) {
  dialog.innerHTML = `<header class="dialog-heading"><div><span>${esc(subtitle)}</span><h2 id="dialog-title">${esc(title)}</h2></div>
  <button type="button" class="close" data-action="close" aria-label="Close dialog">${icon('x')}</button></header><div class="dialog-body">${body}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('form input, .close')?.focus({ preventScroll: true })
}

function trackAction(desk, jobId, action, reason = '') {
  const job = jobById.get(jobId)
  if (!job) return
  desk.feedback = [...desk.feedback, { jobId, track: job.track, action, reason, at: new Date().toISOString() }].slice(-15000)
}

function openJob(id) {
  const job = jobById.get(id)
  if (job) open(job.title, job.company, jobDetails(job, state.fieldwork.saved.includes(id)))
}

function openApplication(id, edit = false) {
  const job = jobById.get(id)
  const row = state.fieldwork.applications.find(entry => edit ? entry.id === id : job && samePosting(entry, job))
  const values = row || (job ? {
    jobId: job.id, title: job.title, company: job.company, url: safeLink(job.url), rationale: job.rationale || '',
  } : {})
  open(row ? 'Application record' : 'Log an application', row?.company || job?.company || 'Application log', applicationForm(values, localDate()))
}

function report(form, error) {
  const field = form.querySelector('.error')
  if (field) {
    field.hidden = false
    field.textContent = error.message || 'The request could not be completed.'
  }
}

function exportWorkspace() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'fieldwork-workspace.json' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const actions = {
  'jobs-page': id => {
    jobsPageNumber = Number(id)
    void indexedSearch()
    document.querySelector('#job-count')?.scrollIntoView({ block: 'nearest' })
  },
  more() {
    visibleRows += 25
    render()
  },
  queue(id) {
    visibleRows = 25
    queue = id
    render()
    app.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
  },
  job: openJob,
  log: id => openApplication(id),
  edit: id => openApplication(id, true),
  close: () => dialog.close(),
  'save-job': async id => {
    const previous = state.fieldwork.saved.includes(id)
    await save(desk => {
      desk.saved = previous ? desk.saved.filter(item => item !== id) : [...desk.saved, id]
      if (!previous) trackAction(desk, id, 'saved')
      else desk.feedback = desk.feedback.filter(item => item.jobId !== id || item.action !== 'saved')
    })
    openJob(id)
    notify(previous ? 'Removed from saved jobs.' : 'Saved to your dashboard.')
  },
  dismiss: id => {
    const job = jobById.get(id)
    if (!job) return
    open('Pass on this job', job.title, `<form data-form="pass" data-id="${esc(id)}">
      <label class="field"><span>Reason (optional)</span><input name="reason" maxlength="600"></label>
      <label class="field"><span>How strongly?</span><select name="kind"><option value="passed">Pass for now</option><option value="rejected">Poor fit</option></select></label>
      <p class="error" role="alert" hidden></p><button class="control primary" type="submit">Hide from dashboard</button></form>`)
  },
  'restore-dismissed': async () => {
    await save(desk => { desk.dismissed = [] })
    notify('Passed jobs restored.')
  },
  export: exportWorkspace,
  'import-apps': () => open('Import application log', 'Settings',
    '<form data-form="import"><label class="field"><span>Fieldwork JSON file</span><input type="file" name="records" accept=".json,application/json" required></label><p class="error" role="alert" hidden></p><button class="control primary">Import records</button></form>'),
  async logout() {
    if (saving) throw new Error('Wait for your changes to finish saving.')
    await request('session', 'DELETE')
    resetSignIn()
  },
}

const forms = {
  async signin(data) {
    await request('session', 'POST', { password: String(data.get('password')) })
    await load()
  },
  async application(data, form) {
    const row = applicationRecord({ ...state.fieldwork.applications.find(r => r.id === form.dataset.id), ...Object.fromEntries(data), replyVerified: Boolean(data.get('responseAt')), id: form.dataset.id || crypto.randomUUID(), jobId: form.dataset.job })
    await save(desk => {
      const previous = desk.applications.findIndex(entry => entry.id === row.id)
      if (previous === -1) {
        desk.applications = [...desk.applications, row]
        trackAction(desk, row.jobId, 'applied')
      } else desk.applications[previous] = row
    })
    dialog.close()
    notify('Application saved.')
  },
  async pass(data, form) {
    const id = form.dataset.id
    await save(desk => {
      desk.dismissed = [...new Set([...desk.dismissed, id])]
      trackAction(desk, id, data.get('kind') === 'rejected' ? 'rejected' : 'passed', String(data.get('reason') || ''))
    })
    dialog.close()
    notify('Passed. You can restore it in Settings.')
  },
  async settings(data) {
    const target = Number(data.get('target'))
    if (!Number.isSafeInteger(target) || target < 1 || target > 100) throw new Error('Set a target from 1 to 100.')
    await save(desk => {
      desk.dailyTarget = target
      desk.privateGuidance = String(data.get('guidance') || '').slice(0, 5000)
    })
    notify('Settings saved.')
  },
  async import(data) {
    const file = data.get('records')
    if (!file || file.size > 4 * 1024 * 1024) throw new Error('Choose a JSON file under 4 MB.')
    const stored = JSON.parse(await file.text())
    const values = Array.isArray(stored) ? stored : stored?.fieldwork?.applications ?? stored?.state?.fieldwork?.applications
    if (!Array.isArray(values) || values.length > 1000) throw new Error('Choose an exported Fieldwork application log.')
    const entries = values.map(value => applicationRecord({ ...value, id: crypto.randomUUID() }))
    const signals = Array.isArray(stored?.fieldwork?.signals) ? stored.fieldwork.signals.filter(row =>
      typeof row?.company === 'string' && row.company.length <= 200 && typeof row.note === 'string' && row.note.length <= 800 &&
      (row.track === undefined || (typeof row.track === 'string' && row.track.length <= 100)) &&
      (row.jobId === undefined || (typeof row.jobId === 'string' && row.jobId.length <= 300))) : []
    let added = 0
    await save(desk => {
      const merged = canonicalApplications([...desk.applications, ...entries])
      for (const row of merged.slice(desk.applications.length)) trackAction(desk, row.jobId, 'applied')
      added = merged.length - desk.applications.length
      desk.applications = merged
      desk.signals = [...new Map([...desk.signals, ...signals].map(item => [item.company + ' | ' + item.note, item])).values()]
    })
    dialog.close()
    notify(`${added} application records imported.`)
  },
}

document.addEventListener('click', async event => {
  const scenario = event.target.closest('[data-case]')
  if (scenario && portfolio) {
    for (const option of app.querySelectorAll('[data-case]')) option.setAttribute('aria-pressed', String(option === scenario))
    document.querySelector('#demo-output').innerHTML = caseOutput(scenario.dataset.case)
    return
  }
  const button = event.target.closest('[data-action]')
  const callback = actions[button?.dataset.action]
  if (!callback) return
  try { await callback(button.dataset.id) } catch (error) { notify(error.message) }
})

document.addEventListener('submit', async event => {
  const form = event.target
  const handler = forms[form.dataset.form]
  if (!handler) return
  event.preventDefault()
  const button = event.submitter
  if (button) button.disabled = true
  try { await handler(new FormData(form), form) } catch (error) { report(form, error) }
  finally { if (button) button.disabled = false }
})

document.addEventListener('input', event => {
  if (event.target.name !== 'search' || view() !== 'jobs') return
  filters.search = event.target.value
  jobsPageNumber = 1
  clearTimeout(searchTimer)
  if (hosted) {
    searchVersion++
    searchTimer = setTimeout(indexedSearch, 150)
  } else {
    const matches = updateJobs(sortJobs(result.jobs.filter(job => openFor(job))))
    document.querySelector('#job-results').innerHTML = jobsList(matches)
    document.querySelector('#job-count').textContent = matches.length + (matches.length === 1 ? ' open job' : ' open jobs')
  }
})
document.addEventListener('change', event => {
  const { name, value } = event.target
  if (name === 'filter-track') filters.track = value
  else if (name === 'filter-review') filters.review = value
  else return
  jobsPageNumber = 1
  render()
  app.querySelector(`[name="${name}"]`)?.focus()
})
window.addEventListener('hashchange', () => {
  if (location.hash === '#main') return
  if (dialog.open) dialog.close()
  render()
  if (authorized) app.querySelector('main')?.focus({ preventScroll: true })
  window.scrollTo(0, 0)
})
function mayRefresh() {
  const editing = document.activeElement?.closest('form, input, select, textarea, [contenteditable]')
  return hosted && authorized && !saving && !dialog.open && !document.hidden && !editing
}

async function syncFromHost(includeWorkspace = false) {
  if (!mayRefresh() || refreshing) return
  refreshing = true
  try {
    const [catalog, current] = await Promise.all([request('catalog'), includeWorkspace ? request('workspace') : null])
    if (!mayRefresh()) return
    const newCatalog = catalog.checkedAt !== result.checkedAt
    const newWorkspace = current && current.revision > revision
    if (newCatalog) setCatalog(catalog)
    if (newWorkspace) {
      revision = current.revision
      setRecord(current.state)
    }
    if (newCatalog || newWorkspace) render()
  } catch (error) {
    if (error.status === 401 && mayRefresh()) resetSignIn('Your session ended. Sign in again.')
  } finally {
    refreshing = false
  }
}

if (hosted && !portfolio) {
  window.addEventListener('focus', () => void syncFromHost(true))
  setInterval(() => void syncFromHost(), 5 * 60 * 1000)
}

render()
if (!portfolio) load().catch(() => {
  loaded = true
  resetSignIn('Could not reach the workspace. Try signing in again.')
})
