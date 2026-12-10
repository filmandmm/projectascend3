import '@fontsource-variable/manrope'
import '@fontsource-variable/dm-sans'
import './style.css'
import result from '../../research/results.json'
import { hosted, request } from '../hosted.js'
import { applicationRecord, emptyDesk, localDate, readyFor, safeLink, sortJobs } from './model.js'
import { action, applicationForm, applicationsPage, dashboard, esc, frame, icon, jobDetails, jobsList, jobsPage, settingsPage, signIn } from './ui.js'

const app = document.querySelector('#app')
const dialog = document.querySelector('#dialog')
const toast = document.querySelector('#toast')
const key = 'fieldwork.workspace.v1'
const filters = { search: '', track: '', review: '' }
const jobById = new Map(result.jobs.map(job => [job.id, job]))
let state = { fieldwork: emptyDesk() }
let revision = 0
let authorized = !hosted
let loaded = !hosted
let saving = false
let queue = 'ready'
let toastTimer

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
      (!filters.review || (filters.review === 'ready' ? readyFor(job) : filters.review === job.review)) &&
      terms.every(term => haystack.includes(term))
  })
}

function render() {
  if (hosted && !authorized) {
    app.innerHTML = loaded ? signIn() : '<main class="auth"><p role="status">Opening Fieldwork…</p></main>'
    return
  }
  const desk = state.fieldwork
  const all = sortJobs(result.jobs.filter(job => job.status === 'open'))
  const hidden = new Set([...desk.dismissed, ...desk.applications.flatMap(row => row.jobId ? [row.jobId] : [])])
  const queueJobs = all.filter(job => !hidden.has(job.id))
  const ready = queueJobs.filter(job => readyFor(job)).sort((a, b) => (a.rank ?? 1000) - (b.rank ?? 1000))
  const briefs = queueJobs.filter(job => job.review === 'followup')
  const saved = queueJobs.filter(job => desk.saved.includes(job.id))
  const active = view()
  const content = ({
    dashboard: () => dashboard({ ready, saved, desk, result, selection: queue, briefs }),
    jobs: () => jobsPage(updateJobs(all), all, filters, result),
    applications: () => applicationsPage(desk.applications),
    settings: () => settingsPage(desk, result),
  })[active]()
  app.innerHTML = frame(active, content, hosted)
  document.title = `${active[0].toUpperCase() + active.slice(1)} · Fieldwork`
}

function setRecord(record) {
  state = { ...record, fieldwork: { ...emptyDesk(), ...record.fieldwork } }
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
    const remote = await request('workspace')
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

function openJob(id) {
  const job = jobById.get(id)
  if (job) open(job.title, job.company, jobDetails(job, state.fieldwork.saved.includes(id)))
}

function openApplication(id, edit = false) {
  const job = jobById.get(id)
  const row = state.fieldwork.applications.find(entry => edit ? entry.id === id : job && entry.jobId === job.id)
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
  queue(id) {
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
    await save(desk => { desk.saved = previous ? desk.saved.filter(item => item !== id) : [...desk.saved, id] })
    openJob(id)
    notify(previous ? 'Removed from saved jobs.' : 'Saved to your dashboard.')
  },
  dismiss: async id => {
    await save(desk => { desk.dismissed = [...new Set([...desk.dismissed, id])] })
    dialog.close()
    notify('Passed. You can restore it in Settings.')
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
    const row = applicationRecord({ ...Object.fromEntries(data), id: form.dataset.id || crypto.randomUUID(), jobId: form.dataset.job })
    await save(desk => {
      const previous = desk.applications.findIndex(entry => entry.id === row.id)
      if (previous === -1) desk.applications = [...desk.applications, row]
      else desk.applications[previous] = row
    })
    dialog.close()
    notify('Application saved.')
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
    const values = Array.isArray(stored) ? stored : stored?.fieldwork?.applications
    if (!Array.isArray(values) || values.length > 1000) throw new Error('Choose an exported Fieldwork application log.')
    const unique = row => [row.company.toLowerCase(), row.title.toLowerCase(), row.appliedAt].join(' | ')
    const entries = values.map(value => applicationRecord({ ...value, id: crypto.randomUUID() }))
    let added = 0
    await save(desk => {
      const combined = new Map(desk.applications.map(row => [unique(row), row]))
      for (const row of entries) {
        if (combined.has(unique(row))) continue
        combined.set(unique(row), row)
        added++
      }
      desk.applications = [...combined.values()]
    })
    dialog.close()
    notify(`${added} application records imported.`)
  },
}

document.addEventListener('click', async event => {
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
  document.querySelector('#job-results').innerHTML = jobsList(updateJobs(sortJobs(result.jobs.filter(job => job.status === 'open'))))
})
document.addEventListener('change', event => {
  const { name, value } = event.target
  if (name === 'filter-track') filters.track = value
  else if (name === 'filter-review') filters.review = value
  else return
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
window.addEventListener('focus', async () => {
  if (!hosted || !authorized || saving || dialog.open || document.activeElement?.closest('form')) return
  try {
    const current = await request('workspace')
    if (!authorized || saving || dialog.open || current.revision === revision) return
    revision = current.revision
    setRecord(current.state)
    render()
  } catch (error) { if (error.status === 401) resetSignIn('Your session ended. Sign in again.') }
})

render()
load().catch(() => {
  loaded = true
  resetSignIn('Could not reach the workspace. Try signing in again.')
})
