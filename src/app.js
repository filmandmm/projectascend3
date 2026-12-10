import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './style.css'
import { blankWorkspace, boardOpportunities, draftApplication, evaluate, employmentTypes, logActivity, safeUrl, stages, workModes } from './model.js'
import { demoWorkspace } from './demo.js'
import {
  applications, badge, button, calibration, escape, evidence, icon, input, jobDetails, opportunities,
  orderedOpportunities, overview, pages, preferences, select, shell, textarea,
} from './views.js'

import { hosted, request } from './hosted.js'
import { restoreWorkspace } from '../server/validation.js'
import { excludedDomains, factFields, priority, tracks } from './policy.js'

const storagePrefix = 'workprint.v1.'
const app = document.querySelector('#app')
const dialog = document.querySelector('#dialog')
const toast = document.querySelector('#toast')

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(storagePrefix + key)) ?? fallback
  } catch {
    return fallback
  }
}
let workspace = read('mode', hosted ? 'personal' : 'demo') === 'personal' ? 'personal' : 'demo'
const load = mode => read(mode, mode === 'demo' ? demoWorkspace() : blankWorkspace())
let remoteState = blankWorkspace()
let revision = 0
let online = !hosted
let saving = false
let state = load(hosted ? 'demo' : workspace)
let filter = 'Apply now'
let age = ''
let trackFilter = ''
let activeJob = ''
let applicationLayout = read('application-layout', 'board') === 'list' ? 'list' : 'board'
let draggedJob = ''
let reviewing = []
let lastActivity = Date.now()
let applicationEdits = null
let toastTimer
const jobById = id => state.jobs.find(job => job.id === id)
const sourceById = id => state.sources.find(source => source.id === id)
const view = () => {
  const value = location.hash.slice(1)
  return Object.hasOwn(pages, value) ? value : 'overview'
}

function render() {
  if (!online) return
  app.classList.remove('mobile-nav-open')
  const page = view()
  const content = {
    overview: () => overview(state, workspace === 'demo'),
    opportunities: () => opportunities(state, filter, age, trackFilter),
    evidence: () => evidence(state),
    applications: () => applications(state, applicationLayout),
    calibration: () => calibration(state),
    preferences: () => preferences(state, hosted && workspace === 'personal'),
  }
  document.title = `${pages[page].label} · Workprint`
  app.innerHTML = shell(page, content[page](), workspace === 'demo', state, hosted)
}

function notify(message) {
  toast.textContent = message
  toast.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3900)
}

async function save(mutate) {
  if (saving) {
    notify('Wait for the current change to finish saving.')
    return false
  }
  const mode = workspace
  const next = structuredClone(state)
  mutate(next)
  saving = true
  try {
    if (hosted && mode === 'personal') {
      const result = await request('workspace', 'PUT', { revision, state: next })
      revision = result.revision
      remoteState = next
    } else {
      localStorage.setItem(storagePrefix + mode, JSON.stringify(next))
    }
    if (workspace === mode) state = next
    render()
    return true
  } catch (error) {
    notify(hosted && mode === 'personal'
      ? (error.status ? error.message : 'Could not reach the server. Your changes are still in this form.')
      : 'Could not save. Browser storage may be full or unavailable.')
    if (error.status === 409) await syncWorkspace(true)
    return false
  } finally {
    saving = false
  }
}

async function syncWorkspace(force = false) {
  if (!online || !hosted || (!force && (saving || dialog.open || document.activeElement?.closest('form')))) return
  try {
    const result = await request('workspace')
    if (!online || result.revision === revision) return
    if (!force && (saving || dialog.open || document.activeElement?.closest('form'))) return
    revision = result.revision
    remoteState = result.state
    if (workspace === 'personal') {
      state = remoteState
      if (dialog.open) {
        notify('Workspace refreshed. Review the latest changes before submitting this form again.')
      } else render()
    }
  } catch (error) {
    if (error.status === 401) showLogin('Your session expired. Sign in to continue.')
    else if (force) notify('Unable to refresh your workspace.')
  }
}

function showLogin(message = '', retry = false) {
  online = false
  remoteState = blankWorkspace()
  state = blankWorkspace()
  applicationEdits = null
  activeJob = ''
  if (dialog.open) dialog.close()
  dialog.replaceChildren()
  app.classList.remove('mobile-nav-open')
  app.innerHTML = `<main class="login-screen"><div class="login-card">
    <div class="brand"><span class="brand-mark">${icon('fingerprint')}</span><span>workprint<span class="brand-stop">.</span></span></div>
    <h1>Open your workspace</h1><p>Sign in to access your career records from this device.</p>
    ${retry ? button('Retry connection', 'connect', 'refresh-cw', 'primary') : `<form data-form="login">
      ${input('Workspace passphrase', 'password', '', 'type="password" autocomplete="current-password" required maxlength="256"')}
      <p class="form-error" role="alert" ${message ? '' : 'hidden'}>${escape(message)}</p>
      <button class="button primary" type="submit">Sign in</button></form>`}
    ${retry && message ? `<p role="alert">${escape(message)}</p>` : ''}
  </div></main>`
}

async function connect() {
  try {
    const session = await request('session')
    if (!session.authenticated) return showLogin()
    const result = await request('workspace')
    revision = result.revision
    remoteState = result.state
    state = workspace === 'personal' ? remoteState : load('demo')
    online = true
    render()
  } catch {
    showLogin('The service could not connect. Try again shortly.', true)
  }
}

function open(title, subtitle, content, form = '', id = '') {
  dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div><button type="button" class="icon-button" data-action="close" aria-label="Close dialog">${icon('x')}</button></div>
    ${form ? `<form class="dialog-body" data-form="${form}" data-id="${escape(id)}">${content}<p class="form-error" role="alert" hidden></p></form>` : `<div class="dialog-body">${content}</div>`}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  const focus = dialog.querySelector('[autofocus], input:not([type="hidden"]):not([type="file"]), textarea, select') || dialog.querySelector('button')
  focus?.focus({ preventScroll: true })
}

const footer = (label, cancel = 'Close') => `<div class="dialog-actions">${button(cancel, 'close', null)}<button type="submit" class="button primary">${label}</button></div>`
function formError(form, message) {
  const error = form.querySelector('.form-error')
  if (!error) return
  error.textContent = message
  error.hidden = false
  error.scrollIntoView({ block: 'nearest' })
}

function jobForm(job) {
  open(job ? 'Edit opportunity' : 'Add opportunity', 'Use the details stated in the posting. Leave unresolved fields blank.', `
    <div class="form-grid">${input('Role title', 'title', job?.title, 'required maxlength="180"')}${input('Employer', 'company', job?.company, 'required maxlength="120"')}</div>
    ${input('Posting URL', 'url', job?.url, 'type="url" maxlength="1500" placeholder="https://"')}
    <div class="form-grid">${select('Work arrangement', 'mode', job?.mode || '', [['', 'Unknown'], ...workModes])}
    ${select('Employment type', 'type', job?.type || '', [['', 'Unknown'], ...employmentTypes])}</div>
    <div class="form-grid">${input('Allowed locations', 'regions', job?.regions, 'maxlength="350" placeholder="e.g. Kentucky, Ohio"')}
    ${input('Locations explicitly excluded', 'excludedRegions', job?.excludedRegions, 'maxlength="350"')}</div>
    <label class="check-field"><input type="checkbox" name="exhaustiveRegions" ${job?.exhaustiveRegions ? 'checked' : ''}> The allowed-location list is exhaustive</label>
    <p class="field-hint">Separate locations with commas. Use “Anywhere” only if the employer confirms it.</p>
    <div class="form-grid">${input('Minimum base salary (USD)', 'min', job?.min, 'type="number" min="0" max="100000000" step="0.01"')}
    ${input('Maximum base salary (USD)', 'max', job?.max, 'type="number" min="0" max="100000000" step="0.01"')}</div>
    <div class="form-grid">${select('Pay period', 'payPeriod', job?.payPeriod || 'Annual', ['Annual', 'Hourly'])}${input('Employer posting date', 'postedOn', job?.postedOn, 'type="date"')}</div>
    <div class="form-grid">${select('Career track', 'track', job?.track || '', [['', 'Unassigned'], ...tracks])}${select('Application effort', 'effort', job?.effort || 'Low', ['Low', 'Moderate', 'High'])}</div>
    ${textarea('Requirements, one per line', 'requirements', job?.requirements.map(item => item.text).join('\n'), 'maxlength="12000" rows="3"')}
    ${textarea('Posting source text', 'description', job?.description, 'maxlength="40000" rows="4"')}
    <details class="verification-form" ${job ? 'open' : ''}><summary>Source verification and dealbreakers</summary>
      <label class="check-field"><input type="checkbox" name="primary" ${job?.primary ? 'checked' : ''}> I checked this posting on the employer’s own site or ATS</label>
      <div class="form-grid">${input('Hiring unit', 'hiringUnit', job?.hiringUnit, 'maxlength="180"')}
      ${select('Excluded sector or hiring unit', 'domain', job?.domain || '', [['', 'None confirmed'], ...excludedDomains])}</div>
      ${input('Mandatory credential you do not hold', 'requiredCredential', job?.requiredCredential, 'maxlength="150"')}
      <p class="field-hint">Paste exact excerpts from the source above. A field without a matching quote remains unverified.</p>
      ${Object.entries(factFields).map(([field, label]) => textarea(label + ' quote', 'quote-' + field, job?.quotes?.[field], 'maxlength="700" rows="2"')).join('')}
    </details>
    ${footer('Save opportunity')}`, 'job', job?.id)
}

function showJob(job) {
  if (!job) return
  activeJob = job.id
  const position = reviewing.indexOf(job.id)
  const controls = position < 0 ? '' : `<div class="review-nav" aria-label="Sequential opportunity review">
    <span><strong>Role ${position + 1}</strong> of ${reviewing.length}</span>
    <div>${position > 0 ? button('Previous', 'review-role', 'arrow-left', 'secondary', reviewing[position - 1]) : ''}
    ${position < reviewing.length - 1 ? button('Next role', 'review-role', 'arrow-right', 'primary', reviewing[position + 1]) : button('Finish review', 'close', 'check')}</div>
  </div>`
  open(job.title, job.company, controls + jobDetails(job, state))
}

function sourceForm() {
  open('Add a source', 'Import a text-based PDF or text file, or paste a source directly.', `
    ${input('Source title', 'title', '', 'maxlength="180" placeholder="Defaults to the uploaded filename"')}
    <label class="field"><span>File</span><input type="file" name="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"></label>
    ${textarea('Source text', 'text', '', 'maxlength="100000" rows="6" placeholder="Paste career notes or an employment record"')}
    ${footer('Save source')}`, 'source')
}

function showSource(source) {
  if (!source) return
  open(source.title, source.type, `<pre class="source-preview full">${escape(source.text)}</pre>
    <div class="dialog-actions">${button('Add claim from source', 'new-claim', 'plus', 'primary', source.id)}</div>`)
}

function claimForm(claim, sourceId) {
  if (!state.sources.length) return sourceForm()
  const selected = claim?.sourceId || sourceId || state.sources[0].id
  open(claim ? 'Review evidence claim' : 'Add evidence claim', 'Link the claim to an exact excerpt you can verify.', `
    ${input('Claim', 'title', claim?.title, 'required maxlength="220" placeholder="e.g. Led a cross-functional rollout"')}
    <div class="form-grid">${input('Role and employer', 'role', claim?.role, 'maxlength="150"')}${input('Dates', 'dates', claim?.dates, 'maxlength="80" placeholder="e.g. 2021–2024"')}</div>
    ${select('Source', 'sourceId', selected, state.sources.map(source => [source.id, source.title]))}
    <details class="source-excerpt"><summary>Read selected source</summary><pre class="source-preview" id="claim-source-preview">${escape(sourceById(selected)?.text)}</pre></details>
    ${textarea('Exact excerpt', 'quote', claim?.quote, 'required maxlength="3000" rows="4"')}
    ${select('Review status', 'status', claim?.status || 'Needs review', ['Needs review', 'Confirmed'])}
    ${footer('Save claim')}`, 'claim', claim?.id)
}

function linkForm(requirementId) {
  const job = jobById(activeJob)
  const requirement = job?.requirements.find(item => item.id === requirementId)
  if (!requirement) return
  const choices = state.claims.filter(claim => claim.status === 'Confirmed' || requirement.claimIds.includes(claim.id))
  if (!choices.length) {
    open('Link evidence', requirement.text, '<p>Confirm an evidence claim before linking it to this job requirement.</p><div class="dialog-actions"><a class="button primary" href="#evidence">Open career evidence</a></div>')
    return
  }
  open('Link evidence', requirement.text, `
    <div class="claim-choices">${choices.map(claim => `<label><input type="checkbox" name="claimId" value="${escape(claim.id)}" ${requirement.claimIds.includes(claim.id) ? 'checked' : ''}><span><strong>${escape(claim.title)}</strong><small>${escape(claim.quote)}</small></span>${badge(claim.status)}</label>`).join('')}</div>
    <div class="dialog-actions">${button('Back', 'view-job', 'arrow-left', 'secondary', job.id)}<button type="submit" class="button primary">Save links</button></div>`, 'link', requirement.id)
}

function manageJob(job) {
  if (!job) return
  const values = applicationEdits?.id === job.id ? applicationEdits : job
  open('Application workspace', `${job.title} · ${job.company}`, `
    <div class="form-grid">${select('Stage', 'stage', values.stage, stages)}${input('Follow-up date', 'followup', values.followup, 'type="date"')}</div>
    ${textarea('Application message', 'draft', values.draft, 'rows="9" maxlength="20000" placeholder="Write a message or generate a draft from linked evidence."')}
    <div class="inline-actions">${button('Generate evidence draft', 'generate', 'sparkles', 'secondary', job.id)}${button('Download message', 'export-draft', 'download')}</div>
    <div class="inline-actions">${button('First-contact questions', 'clarify', 'message-circle-question-mark', 'secondary', job.id)}${button('Tailored résumé', 'tailored', 'file-text', 'secondary', job.id)}</div>
    <p class="field-hint">Review the job and evidence, then complete submission on the employer’s site.</p>
    <div class="dialog-actions">${button('Back to opportunity', 'view-job', 'arrow-left', 'secondary', job.id)}<button type="submit" class="button primary">Save application</button></div>`, 'application', job.id)
}

function searchResults(query = '') {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = value => terms.every(term => value.toLowerCase().includes(term))
  const jobs = state.jobs.filter(job => matches(`${job.title} ${job.company}`))
  const claims = state.claims.filter(claim => matches(`${claim.title} ${claim.role} ${claim.quote}`))
  const row = (title, sub, action, id, glyph) => `<button class="search-row" type="button" data-action="${action}" data-id="${escape(id)}">${icon(glyph)}<span><strong>${escape(title)}</strong><small>${escape(sub)}</small></span>${icon('arrow-up-right')}</button>`
  return [...jobs.map(job => row(job.title, job.company, 'view-job', job.id, 'briefcase-business')),
    ...claims.map(claim => row(claim.title, claim.role || 'Career evidence', 'edit-claim', claim.id, 'layers-3'))].slice(0, 15).join('') || '<p class="muted">No matching opportunities or evidence.</p>'
}

function importBoard() {
  open('Import a Greenhouse board', 'Use a JSON export from a public Greenhouse Job Board API endpoint.', `
    ${input('Board slug', 'board', '', 'required maxlength="100" placeholder="e.g. your-employer"')}
    ${input('Employer display name', 'company', '', 'maxlength="120" placeholder="Defaults to the board slug"')}
    <label class="field"><span>Board JSON file</span><input type="file" name="file" accept=".json,application/json" required></label>
    <p class="field-hint">Imported roles require a review of location, salary, employment type, and requirements.</p>
    ${footer('Import opportunities')}`, 'board')
}

function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportRecord() {
  const claims = state.claims.filter(claim => claim.status === 'Confirmed')
  const lines = ['# Career record']
  for (const claim of claims) {
    lines.push('', `## ${claim.title}`, [claim.role, claim.dates].filter(Boolean).join(' · '),
      ...claim.quote.split('\n').map(line => `> ${line}`), `Source: ${sourceById(claim.sourceId)?.title || 'Unavailable'}`)
  }
  if (!claims.length) lines.push('', 'No confirmed evidence has been recorded.')
  download('workprint-career-record.md', lines.join('\n'))
}

function tailoredResume(job) {
  const read = evaluate(job, state)
  const matched = [...new Map(read.coverage.flatMap(requirement => requirement.claims).map(claim => [claim.id, claim])).values()]
  if (!matched.length) return notify('Link confirmed evidence to a requirement to build a tailored résumé.')
  const groups = Map.groupBy(matched, claim => [claim.role, claim.dates].filter(Boolean).join(' · ') || 'Additional experience')
  open('Tailored résumé', 'Review the included roles and exact excerpts before exporting.', `
    ${input('Name to display', 'candidate', '', 'maxlength="120" autocomplete="name"')}
    ${input('Contact line', 'contact', '', 'maxlength="180" placeholder="Email or professional website"')}
    <div class="resume-preview">${[...groups].map(([role, claims]) => `<section><h3>${escape(role)}</h3><ul>${claims.map(claim => '<li>' + escape(claim.quote) + '</li>').join('')}</ul></section>`).join('')}</div>
    <div class="dialog-actions">${button('Back', 'manage-job', 'arrow-left', 'secondary', job.id)}${button('Text', 'resume-text', 'download', 'secondary', job.id)}${button('Word', 'resume-docx', 'download', 'secondary', job.id)}${button('Print / PDF', 'resume-print', 'printer', 'primary', job.id)}</div>`)
}

async function exportResume(id, format) {
  const job = jobById(id)
  const name = dialog.querySelector('[name="candidate"]').value.trim()
  const contact = dialog.querySelector('[name="contact"]').value.trim()
  const matches = [...new Map(evaluate(job, state).coverage.flatMap(item => item.claims).map(claim => [claim.id, claim])).values()]
  const groups = Map.groupBy(matches, claim => [claim.role, claim.dates].filter(Boolean).join(' · ') || 'Additional experience')
  if (format === 'text') {
    const lines = [name || 'Résumé', contact, '', 'EXPERIENCE']
    for (const [role, claims] of groups) lines.push('', role, ...claims.map(claim => '- ' + claim.quote.replace(/\s+/g, ' ')))
    return download('workprint-resume.txt', lines.join('\n'))
  }
  if (format === 'print') {
    const sheet = document.createElement('article')
    sheet.id = 'print-sheet'
    sheet.innerHTML = `<h1>${escape(name || 'Résumé')}</h1><p>${escape(contact)}</p><h2>Experience</h2>${dialog.querySelector('.resume-preview').innerHTML}`
    document.body.append(sheet)
    try { window.print() } finally { sheet.remove() }
    return
  }
  try {
    const { Document, HeadingLevel, Packer, Paragraph } = await import('docx')
    const content = [new Paragraph({ text: name || 'Résumé', heading: HeadingLevel.TITLE })]
    if (contact) content.push(new Paragraph({ text: contact }))
    content.push(new Paragraph({ text: 'Experience', heading: HeadingLevel.HEADING_1 }))
    for (const [role, claims] of groups) {
      content.push(new Paragraph({ text: role, heading: HeadingLevel.HEADING_2 }))
      content.push(...claims.map(claim => new Paragraph({ text: claim.quote.replace(/\s+/g, ' '), bullet: { level: 0 } })))
    }
    const doc = new Document({ sections: [{ children: content }] })
    download('workprint-resume.docx', await Packer.toBlob(doc))
  } catch {
    notify('Could not create the Word document.')
  }
}

function clarify(job) {
  const { missing, trusted, eligible } = evaluate(job, state)
  if (!trusted || eligible === 'Outside criteria') return notify('Review the source and eligibility before drafting a first-contact message.')
  const questions = {
    'Work arrangement': 'Is this role fully remote, hybrid, or on-site?',
    Location: `Is the role open to applicants working from ${state.preferences.region}?`,
    Employment: 'Is this a permanent position?',
    'Base salary': 'What is the annual base salary range for this role?',
  }
  const lines = missing.map(item => questions[item.label]).filter(Boolean)
  if (!lines.length) return notify('The posting answers the configured first-contact questions.')
  open('First-contact questions', `${job.title} · ${job.company}`, `
    ${textarea('Message', 'clarifyingDraft', `Hello ${job.company} hiring team,\n\nI’m interested in the ${job.title} opportunity. Could you clarify the following?\n\n${lines.map(line => '• ' + line).join('\n')}\n\nThank you for your time.`, 'rows="9"')}
    <div class="dialog-actions">${button('Back', 'manage-job', 'arrow-left', 'secondary', job.id)}${button('Download message', 'export-clarify', 'download', 'primary')}</div>`)
}

const preferencesFrom = data => ({
  floor: Number(data.get('floor')), publicFloor: Number(data.get('publicFloor')), region: asText(data, 'region'),
  remoteOnly: data.has('remote'), permanentOnly: data.has('permanent'),
})

function comparePolicy() {
  const form = app.querySelector('[data-form="preferences"]')
  if (!form.reportValidity()) return
  const candidate = { ...state, preferences: preferencesFrom(new FormData(form)) }
  const flips = state.jobs.map(job => [job, evaluate(job, state).queue, evaluate(job, candidate).queue])
    .filter(([, before, after]) => before !== after)
  open('Compare proposed criteria', `${flips.length} of ${state.jobs.length} saved opportunities would change queues.`, `
    ${flips.map(([job, before, after]) => `<div class="check-row"><strong>${escape(job.title)}</strong><span>${escape(before)} → ${escape(after)}</span></div>`).join('')}
    <div class="dialog-actions">${button('Return to preferences', 'close', 'arrow-left')}</div>`)
}

async function moveApplication(id, stage, restoreFocus = false) {
  const job = jobById(id)
  if (!job || !stages.slice(1).includes(stage) || job.stage === stage) return
  const changed = await save(next => {
    next.jobs.find(item => item.id === id).stage = stage
    logActivity(next, `Application moved to ${stage.toLowerCase()}`, job.title, 'send')
  })
  if (!changed) {
    if (view() === 'applications') render()
    return
  }
  const control = app.querySelector(`[name="pipeline-stage"][data-id="${CSS.escape(id)}"]`)
  if (restoreFocus && control) {
    control.focus({ preventScroll: true })
    control.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  notify(`${job.title} moved to ${stage}.`)
}

function scenario(id) {
  const job = jobById(id)
  if (!job) return
  const read = evaluate(job, state)
  open('What-if priority', `${job.title} · ${job.company}`, `
    <div class="scenario-intro"><span class="tile lavender">${icon('sliders-horizontal')}</span><p>Explore how a confirmed answer or a change in application effort would affect this role. Your saved record stays as it is.</p></div>
    <div class="scenario-controls" id="scenario-controls" data-id="${escape(id)}">
      ${select('Application effort', 'scenario-effort', job.effort || 'Low', ['Low', 'Moderate', 'High'])}
      ${read.missing.map((check, index) => select(check.label, 'scenario-' + index, 'Unknown', [
        ['Unknown', 'Keep unknown'], ['Pass', 'Assume it meets criteria'], ['Fail', 'Assume it fails criteria'],
      ])).join('')}
    </div>
    <div id="scenario-result" aria-live="polite"></div>
    <div class="dialog-actions">${button('Back to opportunity', 'view-job', 'arrow-left', 'secondary', job.id)}</div>`)
  updateScenario()
}

function updateScenario() {
  const controls = dialog.querySelector('#scenario-controls')
  if (!controls) return
  const job = jobById(controls.dataset.id)
  if (!job) return
  const read = evaluate(job, state)
  const assumed = new Map(read.missing.map((check, index) => [
    check.label, controls.querySelector(`[name="scenario-${index}"]`).value,
  ]))
  const checks = read.checks.map(check => ({ ...check, status: assumed.get(check.label) || check.status }))
  const effort = controls.querySelector('[name="scenario-effort"]').value
  const estimated = priority({ ...job, effort }, checks, read.coverage)
  const delta = estimated.score - read.score
  const signed = delta > 0 ? '+' + delta : String(delta)
  const copy = delta ? `${signed} points compared with the saved priority` : 'Same score as the saved priority'
  const measure = (label, value) => `<div class="scenario-measure"><span>${label}</span><meter value="${value}" max="100" aria-label="${label}"></meter><strong>${value}</strong></div>`
  dialog.querySelector('#scenario-result').innerHTML = `<section class="scenario-output">
    <header><div><span>ESTIMATED PRIORITY</span><strong>${estimated.score}<small> / 100</small></strong></div>${badge(estimated.queue)}</header>
    ${measure('Saved priority', read.score)}${measure('What-if priority', estimated.score)}<p>${copy}</p>
  </section>`
}

const actions = {
  close: () => dialog.close(),
  scenario,
  'start-review': () => {
    reviewing = orderedOpportunities(state, filter, age, trackFilter).map(({ job }) => job.id)
    showJob(jobById(reviewing[0]))
  },
  'review-role': id => showJob(jobById(id)),
  'application-layout': layout => {
    applicationLayout = layout === 'list' ? 'list' : 'board'
    try { localStorage.setItem(storagePrefix + 'application-layout', JSON.stringify(applicationLayout)) } catch {
      // View selection remains usable without browser storage.
    }
    render()
    app.querySelector('[data-action="application-layout"][aria-pressed="true"]')?.focus()
  },
  menu: () => {
    const shown = app.classList.toggle('mobile-nav-open')
    app.querySelector('.mobile-menu').setAttribute('aria-expanded', shown)
  },
  workspace: () => open('Switch workspace', 'Demo and personal records are stored separately.', `
    <div class="workspace-options">
      ${button('Open demo workspace', 'use-demo', 'flask-conical')}
      ${button('Open personal workspace', 'use-personal', 'user-round', 'primary')}
    </div>`),
  'use-demo': () => switchWorkspace('demo'),
  'use-personal': () => switchWorkspace('personal'),
  'new-job': () => jobForm(),
  'edit-job': id => jobForm(jobById(id)),
  'view-job': id => showJob(jobById(id)),
  'manage-job': id => manageJob(jobById(id)),
  'new-source': sourceForm,
  'view-source': id => showSource(sourceById(id)),
  'new-claim': id => claimForm(null, id),
  'edit-claim': id => claimForm(state.claims.find(claim => claim.id === id)),
  'link-claim': linkForm,
  'import-board': importBoard,
  'export-workspace': () => download('workprint-workspace.json', JSON.stringify(state, null, 2), 'application/json'),
  'export-record': exportRecord,
  connect,
  'sign-out': async () => {
    if (saving) return notify('Wait for the current change to finish saving.')
    try {
      await request('session', 'DELETE')
      showLogin()
    } catch {
      notify('Could not sign out. Try again.')
    }
  },
  'restore-workspace': () => open('Restore workspace', 'A Workprint JSON export replaces the records in this personal workspace.', `
    <label class="field"><span>Workspace JSON file</span><input type="file" name="file" accept=".json,application/json" required></label>
    <label class="check-field"><input type="checkbox" required> Replace my current workspace with this file</label>
    ${footer('Restore workspace')}`, 'restore'),
  'compare-policy': comparePolicy,
  'label-job': id => {
    const job = jobById(id)
    const label = state.labels?.[id]
    open('Label this opportunity', `${job.title} · ${job.company}`, `
      ${select('Your decision', 'decision', label?.decision || 'Would apply', ['Would apply', 'Would not apply'])}
      ${textarea('Reason', 'reason', label?.reason, 'rows="3" maxlength="500"')}${footer('Save label')}`, 'label', id)
  },
  'reset-workspace': async () => {
    if (!window.confirm('Reset this workspace and remove its saved changes from this browser?')) return
    if (hosted && workspace === 'personal') {
      if (await save(next => Object.assign(next, blankWorkspace()))) notify('Workspace reset.')
      return
    }
    try {
      localStorage.removeItem(storagePrefix + workspace)
      state = load(workspace)
      render()
      notify('Workspace reset.')
    } catch {
      notify('Could not reset workspace data.')
    }
  },
  'tailored': id => {
    rememberApplicationEdits()
    tailoredResume(jobById(id))
  },
  'resume-text': id => exportResume(id, 'text'),
  'resume-docx': id => exportResume(id, 'docx'),
  'resume-print': id => exportResume(id, 'print'),
  'clarify': id => {
    rememberApplicationEdits()
    clarify(jobById(id))
  },
  'export-clarify': () => download('workprint-first-contact.txt', dialog.querySelector('[name="clarifyingDraft"]').value),
  'export-draft': () => {
    const text = dialog.querySelector('[name="draft"]').value.trim()
    if (text) download('workprint-application.txt', text)
    else notify('Write or generate an application message first.')
  },
  filter: id => {
    filter = id
    render()
    const selected = app.querySelector('.filter.selected')
    selected?.focus()
  },
  search: () => open('Search workspace', 'Find opportunities and career evidence.', `
    <label class="field"><span class="sr-only">Search workspace</span><input type="search" id="workspace-search" placeholder="Search titles, companies, or evidence…" autocomplete="off"></label>
    <div class="search-results" id="search-results">${searchResults()}</div>`),
  generate: id => {
    const result = draftApplication(jobById(id), state)
    const field = dialog.querySelector('[name="draft"]')
    if (result.error) return formError(field.form, result.error)
    if (field.value.trim() && !window.confirm('Replace the current application message with an evidence-based draft?')) return
    field.value = result.text
    const stage = dialog.querySelector('[name="stage"]')
    if (stage.value === 'Saved') stage.value = 'Drafting'
    field.form.querySelector('.form-error').hidden = true
    field.focus()
  },
}

function rememberApplicationEdits() {
  const form = dialog.querySelector('[data-form="application"]')
  if (!form) return
  const data = new FormData(form)
  applicationEdits = { id: form.dataset.id, ...Object.fromEntries(['stage', 'followup', 'draft'].map(field => [field, data.get(field)])) }
}

function switchWorkspace(mode) {
  try {
    localStorage.setItem(storagePrefix + 'mode', JSON.stringify(mode))
  } catch {
    return notify('Browser storage is unavailable.')
  }
  workspace = mode
  applicationEdits = null
  filter = 'Apply now'
  age = ''
  trackFilter = ''
  state = hosted && workspace === 'personal' ? remoteState : load(workspace)
  if (hosted && workspace === 'personal') void syncWorkspace(true)
  dialog.close()
  if (view() !== 'overview') location.hash = 'overview'
  else render()
  notify(mode === 'demo' ? 'Demo workspace opened.' : 'Personal workspace opened.')
}

const normalizeLines = value => value.replace(/\r\n?/g, '\n')
const asText = (data, name) => normalizeLines(String(data.get(name) ?? '')).trim()
const htmlText = markup => {
  const container = document.createElement('template')
  container.innerHTML = markup
  const decoded = container.content.textContent
  if (decoded && /<\/?[a-z][\s>]/i.test(decoded)) container.innerHTML = decoded
  container.content.querySelectorAll('style,script,iframe').forEach(node => node.remove())
  container.content.querySelectorAll('p,li,ul,ol,h1,h2,h3,h4,br,div').forEach(node => node.after('\n'))
  return container.content.textContent.replace(/\n{3,}/g, '\n\n').trim()
}

async function handleJob(form, data, id) {
  const old = jobById(id)
  const min = asText(data, 'min') ? Number(data.get('min')) : null
  const max = asText(data, 'max') ? Number(data.get('max')) : null
  const title = asText(data, 'title')
  const company = asText(data, 'company')
  const url = safeUrl(asText(data, 'url'))
  if (!title || !company) return formError(form, 'Enter a role title and employer.')
  if (asText(data, 'url') && !url) return formError(form, 'Use a valid HTTP or HTTPS posting URL.')
  if (url && state.jobs.some(job => job.id !== id && job.url === url)) return formError(form, 'An opportunity with this posting URL already exists.')
  if (min !== null && max !== null && max < min) return formError(form, 'Maximum salary must be at least the minimum.')
  const description = asText(data, 'description')
  const quotes = Object.fromEntries(Object.keys(factFields).map(field => [field, asText(data, 'quote-' + field)]))
  const badQuote = Object.keys(quotes).find(field => quotes[field] && !description.includes(quotes[field]))
  if (badQuote) return formError(form, `The ${factFields[badQuote].toLowerCase()} quote must appear exactly in the posting source text.`)
  const requirements = [...new Set(asText(data, 'requirements').split('\n').map(line => line.trim()).filter(Boolean))]
    .map(text => old?.requirements.find(item => item.text === text) || { id: crypto.randomUUID(), text, claimIds: [] })
  const item = {
    stage: 'Saved', draft: '', followup: '', createdAt: new Date().toISOString(), ...old,
    id: id || crypto.randomUUID(), title, company, url, min, max, requirements, description, quotes,
    primary: data.has('primary'), exhaustiveRegions: data.has('exhaustiveRegions'),
    ...Object.fromEntries(['mode', 'regions', 'excludedRegions', 'type', 'payPeriod', 'postedOn', 'track', 'effort', 'hiringUnit', 'domain', 'requiredCredential'].map(name => [name, asText(data, name)])),
  }
  if (await save(next => {
    if (old) next.jobs = next.jobs.map(job => job.id === id ? item : job)
    else next.jobs.unshift(item)
    logActivity(next, old ? 'Opportunity updated' : 'Opportunity added', `${title} · ${company}`, 'briefcase-business')
  })) {
    notify('Opportunity saved.')
    showJob(item)
  }
}

async function handleSource(form, data) {
  const file = data.get('file')
  let text = asText(data, 'text')
  if (file?.size && text) return formError(form, 'Choose either a file or pasted source text.')
  if (file?.size > 10 * 1024 * 1024) return formError(form, 'Choose a file smaller than 10 MB.')
  if (file?.size) {
    if (/\.pdf$/i.test(file.name)) {
      const { pdfText } = await import('./pdf.js')
      text = await pdfText(file)
    } else if (/\.(txt|md)$/i.test(file.name)) text = (await file.text()).trim()
    else return formError(form, 'Choose a PDF, TXT, or Markdown file.')
  }
  if (!form.isConnected || !dialog.open) return
  text = normalizeLines(text)
  if (!text) return formError(form, 'Add a file or paste source text.')
  if (text.length > 100000) return formError(form, 'Source text exceeds 100,000 characters. Split it across several sources.')
  const title = asText(data, 'title') || file?.name || 'Career notes'
  const type = file?.size ? (/\.pdf$/i.test(file.name) ? 'PDF' : 'Text file') : 'Notes'
  const source = { id: crypto.randomUUID(), title, type, text }
  if (await save(next => {
    next.sources.unshift(source)
    logActivity(next, 'Source added', title, 'file-text')
  })) {
    notify('Source saved.')
    showSource(source)
  }
}

async function handleClaim(form, data, id) {
  const source = sourceById(asText(data, 'sourceId'))
  const quote = asText(data, 'quote')
  const title = asText(data, 'title')
  if (!source || !quote || !source.text.includes(quote)) return formError(form, 'Copy the excerpt exactly as it appears in the selected source.')
  if (!title) return formError(form, 'Enter a claim title.')
  const claim = {
    id: id || crypto.randomUUID(), sourceId: source.id, quote, title,
    ...Object.fromEntries(['role', 'dates', 'status'].map(name => [name, asText(data, name)])),
  }
  if (await save(next => {
    if (id) next.claims = next.claims.map(item => item.id === id ? claim : item)
    else next.claims.unshift(claim)
    logActivity(next, claim.status === 'Confirmed' ? 'Evidence confirmed' : 'Evidence saved for review', title, 'badge-check')
  })) {
    dialog.close()
    notify('Evidence claim saved.')
  }
}

async function handleLink(form, data, id) {
  const job = jobById(activeJob)
  if (!job?.requirements.some(item => item.id === id)) return formError(form, 'This requirement is no longer available.')
  const claimIds = data.getAll('claimId')
  if (await save(next => {
    next.jobs.find(item => item.id === job.id).requirements.find(item => item.id === id).claimIds = claimIds
    logActivity(next, 'Requirement evidence updated', job.title, 'link')
  })) {
    notify('Evidence links saved.')
    showJob(jobById(job.id))
  }
}

async function handleApplication(form, data, id) {
  const job = jobById(id)
  if (!job) return formError(form, 'This opportunity is no longer available.')
  let stage = asText(data, 'stage')
  const draft = asText(data, 'draft')
  const followup = asText(data, 'followup')
  if (stage === 'Saved' && (draft || followup)) stage = 'Drafting'
  if (await save(next => {
    Object.assign(next.jobs.find(item => item.id === id), { stage, draft, followup })
    logActivity(next, job.stage === stage ? 'Application updated' : `Application marked ${stage.toLowerCase()}`, job.title, 'send')
  })) {
    applicationEdits = null
    dialog.close()
    notify('Application saved.')
  }
}

async function handleBoard(form, data) {
  const file = data.get('file')
  if (file?.size > 5 * 1024 * 1024) return formError(form, 'Choose a JSON file smaller than 5 MB.')
  const records = boardOpportunities(JSON.parse(await file.text()), asText(data, 'board'))
  if (!form.isConnected || !dialog.open) return
  const seen = new Set(state.jobs.flatMap(job => [job.url, job.boardId].filter(Boolean)))
  const fresh = []
  for (const item of records) {
    if (seen.has(item.url) || seen.has(item.boardId)) continue
    seen.add(item.url)
    seen.add(item.boardId)
    fresh.push({
      ...item, description: htmlText(item.description), stage: 'Saved', draft: '', followup: '',
      createdAt: new Date().toISOString(), id: crypto.randomUUID(), company: asText(data, 'company') || item.company,
    })
  }
  if (!records.length) return formError(form, 'The board file contains no valid postings.')
  if (await save(next => {
    next.jobs = [...fresh, ...next.jobs]
    next.boards ??= {}
    const slug = asText(data, 'board').toLowerCase()
    next.boards['greenhouse:' + slug] = { name: asText(data, 'company') || slug, count: records.length, at: new Date().toISOString() }
    logActivity(next, 'Greenhouse board imported', `${fresh.length} new postings`, 'upload')
  })) {
    filter = 'All'
    dialog.close()
    location.hash = 'opportunities'
    render()
    notify(`Imported ${fresh.length} ${fresh.length === 1 ? 'opportunity' : 'opportunities'}.`)
  }
}

async function savePreferences(_form, data) {
  if (await save(next => {
    next.preferences = preferencesFrom(data)
  })) notify('Preferences saved.')
}

const handlers = {
  login: async (_form, data) => {
    await request('session', 'POST', { password: String(data.get('password')) })
    await connect()
  },
  restore: async (form, data) => {
    const file = data.get('file')
    if (!file?.size || file.size > 8 * 1024 * 1024) return formError(form, 'Select a Workprint export under 8 MB.')
    const restored = restoreWorkspace(JSON.parse(await file.text()))
    if (!form.isConnected || !dialog.open) return
    if (await save(next => {
      for (const key of Object.keys(next)) delete next[key]
      Object.assign(next, restored)
    })) {
      dialog.close()
      notify('Workspace restored.')
    }
  },
  job: handleJob, source: handleSource, claim: handleClaim, link: handleLink,
  application: handleApplication, board: handleBoard, preferences: savePreferences,
  label: async (_form, data, id) => {
    if (await save(next => {
      next.labels ??= {}
      next.labels[id] = { decision: asText(data, 'decision'), reason: asText(data, 'reason'), at: new Date().toISOString() }
    })) {
      dialog.close()
      notify('Decision label saved.')
    }
  },
}

document.addEventListener('submit', async event => {
  const form = event.target
  const handler = handlers[form.dataset.form]
  if (!handler) return
  event.preventDefault()
  const submit = event.submitter || form.querySelector('[type="submit"]')
  const error = form.querySelector('.form-error')
  if (error) error.hidden = true
  if (submit) submit.disabled = true
  try {
    await handler(form, new FormData(form), form.dataset.id)
  } catch (problem) {
    if (form.isConnected) formError(form, problem instanceof SyntaxError ? 'This file is not valid JSON.' : problem.message || 'Could not complete this action.')
  } finally {
    if (submit) submit.disabled = false
  }
})

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]')
  if (control) actions[control.dataset.action]?.(control.dataset.id)
  if (event.target.closest('a[href^="#"]') && dialog.open) dialog.close()
  if (event.target.closest('.sidebar a') && app.classList.contains('mobile-nav-open')) actions.menu()
  if (event.target === dialog) dialog.close()
})
dialog.addEventListener('close', () => { reviewing = [] })
document.addEventListener('input', event => {
  if (event.target.id === 'workspace-search') {
    dialog.querySelector('#search-results').innerHTML = searchResults(event.target.value)
  }
})
document.addEventListener('change', event => {
  const { name, value } = event.target
  if (name === 'pipeline-stage') {
    void moveApplication(event.target.dataset.id, value, true)
    return
  }
  if (name?.startsWith('scenario-')) {
    updateScenario()
    return
  }
  if (name === 'posting-age' || name === 'track-filter') {
    if (name === 'posting-age') age = value
    else trackFilter = value
    render()
    app.querySelector(`[name="${name}"]`)?.focus()
  }
  if (event.target.name === 'sourceId' && event.target.form?.dataset.form === 'claim') {
    dialog.querySelector('#claim-source-preview').textContent = sourceById(event.target.value)?.text || ''
  }
})
function highlightLane(lane) {
  for (const item of app.querySelectorAll('.pipeline-lane.drop-active')) item.classList.remove('drop-active')
  lane?.classList.add('drop-active')
}

document.addEventListener('dragstart', event => {
  const card = event.target.closest('[data-pipeline-job]')
  if (!card) return
  draggedJob = card.dataset.pipelineJob
  card.classList.add('is-dragging')
  event.dataTransfer.setData('text/plain', draggedJob)
  event.dataTransfer.effectAllowed = 'move'
})
document.addEventListener('dragover', event => {
  if (!draggedJob) return
  const lane = event.target.closest('[data-drop-stage]')
  if (lane) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }
  if (lane?.classList.contains('drop-active')) return
  highlightLane(lane)
})
document.addEventListener('drop', event => {
  const lane = event.target.closest('[data-drop-stage]')
  if (!lane || !draggedJob) return
  event.preventDefault()
  const id = draggedJob
  draggedJob = ''
  app.querySelector('.is-dragging')?.classList.remove('is-dragging')
  highlightLane()
  void moveApplication(id, lane.dataset.dropStage)
})
document.addEventListener('dragend', () => {
  draggedJob = ''
  app.querySelector('.is-dragging')?.classList.remove('is-dragging')
  highlightLane()
})
document.addEventListener('pointerdown', () => { lastActivity = Date.now() })
document.addEventListener('keydown', event => {
  lastActivity = Date.now()
  if (!online) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    actions.search()
  }
  if (event.key === 'Escape' && app.classList.contains('mobile-nav-open')) actions.menu()
})
window.addEventListener('hashchange', () => {
  if (!online || location.hash === '#content') return
  render()
  window.scrollTo(0, 0)
  app.querySelector('main').focus({ preventScroll: true })
})
window.addEventListener('storage', event => {
  if ((hosted && workspace === 'personal') || event.key !== storagePrefix + workspace) return
  state = load(workspace)
  render()
})
if (hosted) {
  void connect()
  window.addEventListener('focus', () => void syncWorkspace())
  setInterval(() => {
    if (!document.hidden && Date.now() - lastActivity < 120000) void syncWorkspace()
  }, 15000)
} else render()
