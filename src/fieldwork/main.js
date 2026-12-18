import {health,trace,updateSandbox,leadRecord,select} from './workbench.js'
import {unpack,localRecord,mergeChanges} from './workspace.js'
import {restoreWorkspace} from '../../server/validation.js'
import '@fontsource-variable/manrope'
import '@fontsource-variable/dm-sans'
import './style.css'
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
const filters = {search:'',track:'',review:'',pool:'jobs',source:'',sort:'',health:'',order:'',saved:''}
let pipelineFilters={}
let delta=()=>0
let undo
let selected=''
let result = {checkedAt:null,coverage:[],jobs:[]}
let jobById = new Map(result.jobs.map(job => [job.id, job]))
let recheck
function setCatalog(next) {
  clearTimeout(recheck)
  if(next.feedHealth?.refreshing) recheck=setTimeout(()=>void syncFromHost(),7000)
  result = next
  jobById = new Map(result.jobs.map(job => [job.id, job]))
}
let state = { fieldwork: emptyDesk() }
let pendingDraft
let revision = 0
let authorized = !hosted
let loaded = !hosted
let saving = false
let queue = ''
let visibleRows = 25
let toastTimer
let searchTimer

let jobsPageNumber = 1
let refreshing = false

function view() {
  const page = location.hash.slice(1)
  return ['jobs', 'applications', 'settings'].includes(page) ? page : 'dashboard'
}

function notify(text,revert) {
  undo=revert
  toast.textContent = text
  if(revert) toast.insertAdjacentHTML('beforeend',action('undo','Undo','undo-2','','quiet'))
  toast.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('visible'), revert?9000:3500)
}

function updateJobs(all) {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return all.filter(job => {
    const haystack = [job.title, job.company, job.track, job.location].join(' ').toLowerCase()
    return (!filters.source || filters.source===job.name) && (!filters.saved || job.bookmarked) && (!filters.track || filters.track === job.track) &&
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
    updateSandbox(app.querySelector('.sandbox'))
    document.title = 'Fieldwork · Interactive portfolio demo'
    return
  }
  if (hosted && !authorized) {
    app.innerHTML = loaded ? signIn() : '<main class="auth"><p role="status">Opening Fieldwork…</p></main>'
    return
  }
  const desk = state.fieldwork
  const all = sortJobs(result.jobs.filter(job=>openFor(job))).map(j=>({...j,bookmarked:desk.saved.includes(j.id)}))
  const stale = (result.staleJobs || result.jobs.filter(j=>j.status==='open'&&!openFor(j)&&j.checked<localDate()&&(!j.closing||j.closing>=localDate()))).map(j=>({...j,stale:true,bookmarked:desk.saved.includes(j.id)}))
  const leads = (result.discoveryLeads||[]).filter(l=>safeLink(l.url)).map(leadRecord)
  for(const l of leads) l.bookmarked=desk.leadSaved.includes(l.id)
  jobById=new Map([...all,...stale,...leads].map(j=>[j.id,j]))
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
  delta = job => affinity.get(directionFor(job)?.track || job.track)?.score || 0
  const weight = job => (job.fit || 0) + delta(job)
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
  function browse(){
    const leadMode=filters.pool==='leads'
    const pool=leadMode?leads.filter(l=>!desk.leadDismissed.includes(l.id)):filters.pool==='stale'?stale:all
    const items=updateJobs(sortJobs(pool))
    if(filters.sort==='fit') items.sort((a,b)=>(b.fit||0)-(a.fit||0))
    if(filters.sort==='closing') items.sort((a,b)=>(a.closing||'9999').localeCompare(b.closing||'9999'))
    if(filters.sort==='pay') items.sort((a,b)=>Number(Boolean(b.pay))-Number(Boolean(a.pay)))
    jobsPageNumber=Math.max(1,Math.min(jobsPageNumber,Math.ceil(items.length/40)))
    const tabs=`<div class="tabs">${[['jobs','Employer jobs',all.length],['leads','Discovery leads',leads.length],['stale','Show stale listings',stale.length]].map(([id,name,n])=>`<button data-action="pool" data-id="${id}" aria-pressed="${filters.pool===id}">${name} · ${n}</button>`).join('')}</div>
      ${leadMode?'<p>Unverified board leads. Check the employer before applying.</p>':filters.pool==='stale'?'<p>Stale listings are for reference only. Verify availability before applying.</p>':''}
      <div class="pulse">${select('sort','Sort',[['','Newest posted'],['fit','Highest fit'],['closing','Closing soonest'],['pay','Pay listed first']],filters.sort)}
      ${select('saved','Bookmarks',[['','All'],['yes','Saved only']],filters.saved)}</div>`
    return jobsPage(items.slice((jobsPageNumber-1)*40,jobsPageNumber*40),pool,filters,result,jobsPageNumber,items.length,tabs)
  }
  const content = ({
    dashboard: () => dashboard({ ready, recent, visibleRows, saved, desk, result, selection: queue || (ready.length ? 'ready' : briefs.length ? 'confirm' : 'explore'), briefs, explore }),
    jobs: browse,
    applications: () => applicationsPage(desk.applications,pipelineFilters,desk.weeklyTarget),
    settings: () => settingsPage(desk, result, affinity, filters),
  })[active]()
  const recovery=pendingDraft ? `<section class="sandbox" role="alert"><h2>Another device saved changes</h2>
    <p>${pendingDraft.loaded?'Latest version loaded.':'Reload the latest version before saving.'} Your draft is held in this tab until you leave.
    ${pendingDraft.replace?'Reapplying replaces the entire workspace.':'Reapplying keeps other edits and uses your version of conflicting fields.'}</p>
    <div class="pulse">${pendingDraft.loaded?action('reapply','Reapply my draft'):action('reloadDraft','Reload latest')}
    ${action('downloadDraft','Download draft')}${action('discardDraft','Discard draft')}</div></section>` : ''
  mount(active,recovery+health(result,hosted)+(stale.length&&active==='dashboard'?action('stale','Review '+stale.length+' stale listings','clock'): '')+content)
  document.title = `${active[0].toUpperCase() + active.slice(1)} · Fieldwork`
}
function mount(active,content){
  const focused=document.activeElement, y=window.scrollY
  const key=el=>[el.name,el.dataset.action,el.dataset.id,el.getAttribute('href'),el.tagName,el.tagName==='SUMMARY'?el.textContent:''].join('|')
  const positions=['.lanes','.sheet','.tabs'].map(sel=>[sel,app.querySelector(sel)?.scrollLeft,app.querySelector(sel)?.scrollTop])
  const opened=new Set([...app.querySelectorAll('details[open]')].map(el=>el.closest('.triage')?.querySelector('.job-row').dataset.id||el.querySelector('summary')?.textContent))
  const selection=focused.selectionStart, selectionEnd=focused.selectionEnd
  const same=app.dataset.page===active
  app.innerHTML=frame(active,content,hosted)
  app.dataset.page=active
  if(!same) return
  for(const el of app.querySelectorAll('details')) el.open=opened.has(el.closest('.triage')?.querySelector('.job-row').dataset.id||el.querySelector('summary')?.textContent)
  for(const [sel,left,top] of positions) app.querySelector(sel)?.scrollTo(left||0,top||0)
  const target=[...app.querySelectorAll('button,input,select,a,textarea,summary')].find(el=>key(el)===key(focused))
  if(target && !dialog.open){
    target.focus({preventScroll:true})
    if(selection!=null && target.setSelectionRange) target.setSelectionRange(selection,selectionEnd)
  }
  window.scrollTo(0,y)
}

function setRecord(record) {
  state = { ...record, fieldwork: { ...emptyDesk(), ...record.fieldwork, applications: canonicalApplications(record.fieldwork?.applications || []) } }
}

async function load() {
  loaded = true
  if (!hosted) {
    const {default:bundledCatalog}=await import('../../research/results.json?url')
    const response=await fetch(bundledCatalog)
    if(!response.ok) throw Error('The bundled research file is unavailable.')
    setCatalog(await response.json())
    const local=localRecord(localStorage,key)
    setRecord(local.state)
    if(local.recovery) notify('Damaged workspace preserved under '+local.recovery)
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
  pendingDraft=undefined
  undo=undefined
  authorized = false
  if (dialog.open) dialog.close()
  dialog.replaceChildren()
  setRecord({})
  app.innerHTML = signIn(message)
}

async function reloadDraft(){
  const draft=pendingDraft
  const latest=await request('workspace')
  if(draft!==pendingDraft) return
  revision=latest.revision
  setRecord(latest.state)
  draft.loaded=true
  render()
}

async function save(change,replacement,reapply=false) {
  if(pendingDraft && !reapply) throw Error('Reapply or discard your pending draft first.')
  if (saving) throw new Error('A change is already saving.')
  let next = structuredClone(replacement||state)
  change(next.fieldwork)
  next.fieldwork.applications = canonicalApplications(next.fieldwork.applications)
  next=unpack(next)
  saving = true
  try {
    if (hosted) {
      const uploaded=await request('workspace','PUT',{revision,state:next})
      revision = uploaded.revision
      pendingDraft=undefined
    } else localStorage.setItem(key, JSON.stringify(next))
    setRecord(next)
    render()
  } catch (error) {
    if (error.status === 409) {
      pendingDraft={base:state,mine:next,replace:reapply?pendingDraft.replace:Boolean(replacement),loaded:false}
      if(dialog.open) dialog.close()
      render()
      try { await reloadDraft() }
      catch(reloadError){
        if(reloadError.status===401) resetSignIn('Your session ended. Sign in again.')
        throw reloadError
      }
      throw Error('Your draft is ready to review.')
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
  if (!job || job.lead) return
  desk.feedback = [...desk.feedback, { jobId, track: job.track, action, reason, at: new Date().toISOString() }].slice(-15000)
}

function openJob(id) {
  const job = jobById.get(id)
  if (job) open(job.title, job.company, jobDetails(job, job.bookmarked,delta(job)))
}

function openApplication(id, edit = false) {
  const job = jobById.get(id)
  const row = state.fieldwork.applications.find(entry => edit ? entry.id === id : job && samePosting(entry, job))
  const values = row || (job ? {
    jobId: job.id, payDisclosed:job.lead?undefined:Boolean(job.pay||job.maxBase), title: job.title, company: job.company, url: safeLink(job.url), rationale: job.rationale || '',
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

function exportWorkspace(value=state) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'fieldwork-workspace.json' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const actions = {
  reloadDraft,
  downloadDraft(){exportWorkspace(pendingDraft.mine)},
  discardDraft(){
    if(saving) return
    pendingDraft=undefined
    render()
    notify('Kept the server version.')
  },
  async reapply(){
    const {base,mine,replace}=pendingDraft
    await save(()=>{},replace?mine:mergeChanges(base,mine,state).merged,true)
    notify('Draft saved.')
  },
  'jobs-page': id => {
    jobsPageNumber = Number(id)
    render()
    app.querySelector('.job-row')?.focus()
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
    const list=jobById.get(id)?.lead?'leadSaved':'saved'
    const previous = state.fieldwork[list].includes(id)
    const revert=capture()
    await save(desk=>{
      desk[list]=previous?desk[list].filter(item=>item!==id):[...desk[list],id]
      if(list==='saved'){
        if(!previous) trackAction(desk,id,'saved')
        else desk.feedback=desk.feedback.filter(item=>item.jobId!==id||item.action!=='saved')
      }
    })
    if(dialog.open) dialog.close()
    notify(previous?'Bookmark removed.':'Saved.',revert)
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
    await save(desk => { desk.dismissed = []; desk.leadDismissed=[] })
    notify('Passed jobs restored.')
  },
  export: ()=>exportWorkspace(),
  'import-apps': () => open('Import application log', 'Settings',
    '<form data-form="import"><label class="field">Import mode<select name="mode"><option value="merge">Merge applications</option><option value="restore">Restore full workspace backup</option></select></label><label class="field"><span>Fieldwork JSON file</span><input type="file" name="records" accept=".json,application/json" required></label><p class="error" role="alert" hidden></p><button class="control primary">Import records</button></form>'),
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
    const previous=state.fieldwork.applications.find(r=>r.id===form.dataset.id)
    const revert=previous && previous.stage!==data.get('stage') ? capture() : undefined
    const row = applicationRecord({
      ...previous, ...Object.fromEntries(data),
      payDisclosed:data.get('disclosure')===''?undefined:data.get('disclosure')==='yes',
      replyVerified:Boolean(data.get('responseAt')), id:form.dataset.id || crypto.randomUUID(), jobId:form.dataset.job
    })
    await save(desk => {
      const previous = desk.applications.findIndex(entry => entry.id === row.id)
      if (previous === -1) {
        desk.applications = [...desk.applications, row]
        trackAction(desk, row.jobId, 'applied')
      } else desk.applications[previous] = row
    })
    dialog.close()
    notify('Application saved.',revert)
  },
  async pass(data, form) {
    const id = form.dataset.id
    const revert=capture()
    await save(desk => {
      if(jobById.get(id)?.lead){desk.leadDismissed.push(id);return}
      desk.dismissed = [...new Set([...desk.dismissed, id])]
      trackAction(desk, id, data.get('kind') === 'rejected' ? 'rejected' : 'passed', String(data.get('reason') || ''))
    })
    dialog.close()
    notify('Passed.',revert)
  },
  async settings(data) {
    const target = Number(data.get('target'))
    if (!Number.isSafeInteger(target) || target < 1 || target > 100) throw new Error('Set a target from 1 to 100.')
    await save(desk => {
      desk.dailyTarget = target
      if(data.get('weekly')) desk.weeklyTarget=Number(data.get('weekly'))
      else delete desk.weeklyTarget
      desk.privateGuidance = String(data.get('guidance') || '').slice(0, 5000)
    })
    notify('Settings saved.')
  },
  async import(data) {
    const file = data.get('records')
    if (!file || file.size > 24 * 1024 * 1024) throw new Error('Choose a JSON file under 24 MB.')
    const stored = JSON.parse(await file.text())
    if(data.get('mode')==='restore'){
      const source=stored.state||stored
      if(!source.fieldwork) throw Error('Choose a full Fieldwork backup.')
      const restored=source.preferences?restoreWorkspace(source):unpack(source)
      if(!confirm('Replace the entire workspace with this backup?')) return
      await save(()=>{},restored)
      dialog.close()
      notify('Workspace restored.')
      return
    }
    const values = Array.isArray(stored) ? stored : stored?.fieldwork?.applications ?? stored?.state?.fieldwork?.applications
    if (!Array.isArray(values) || values.length > 5000) throw new Error('Choose an exported Fieldwork application log.')
    const entries = values.map(value => applicationRecord({ ...value, replyVerified:value.replyVerified===true, id: crypto.randomUUID() }))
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
  try { await callback(button.dataset.id,button) } catch (error) { notify(error.message) }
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
  if(event.target.closest('.sandbox') && portfolio) return updateSandbox(event.target.closest('.sandbox'))
  if(event.target.dataset.what) return preview()
  if (event.target.name !== 'search' || view() !== 'jobs') return
  filters.search = event.target.value
  jobsPageNumber = 1
  clearTimeout(searchTimer)
  searchTimer=setTimeout(render,100)
})
document.addEventListener('change', event => {
  const { name, value } = event.target
  if(name==='transition') return transition(event.target.dataset.id,value).catch(error=>{render();notify(error.message)})
  if(['stage','direction'].includes(name)&&!dialog.open){pipelineFilters[name]=value;render();return}
  if(['source','saved','sort','health','order'].includes(name)) filters[name]=value
  else if (name === 'filter-track') filters.track = value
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
  return hosted && authorized && !pendingDraft && !saving && !dialog.open && !document.hidden && !editing
}

async function syncFromHost(includeWorkspace = false) {
  if (!mayRefresh() || refreshing) return
  refreshing = true
  try {
    const [catalog, current] = await Promise.all([request('catalog'), includeWorkspace ? request('workspace') : null])
    if (!mayRefresh()) return
    const newCatalog = catalog.checkedAt !== result.checkedAt || JSON.stringify(catalog.feedHealth)!==JSON.stringify(result.feedHealth)
    const newWorkspace = current && current.revision > revision
    if (newCatalog) setCatalog(catalog)
    if (newWorkspace) {
      revision = current.revision
      setRecord(current.state)
    }
    if (newCatalog || newWorkspace) render()
  } catch (error) {
    if(error.status!==401) notify('Sync failed. Showing last known data.')
    if (error.status === 401 && mayRefresh()) resetSignIn('Your session ended. Sign in again.')
  } finally {
    refreshing = false
  }
}

if (hosted && !portfolio) {
  window.addEventListener('focus', () => void syncFromHost(true))
  setInterval(() => void syncFromHost(), 5 * 60 * 1000)
  setInterval(()=>{
    const bar=app.querySelector('main>.pulse')
    if(bar && mayRefresh() && !bar.contains(document.activeElement)) bar.outerHTML=health(result,hosted)
  },60000)
}

render()
if (!portfolio) load().catch(() => {
  loaded = true
  if(hosted) resetSignIn('Could not reach the workspace. Try signing in again.')
  else app.innerHTML='<main>Local workspace unavailable. Check storage permissions and the research file, then reload.</main>'
})

function preview(){
  const outlet=dialog.querySelector('[data-preview]')
  const original=jobById.get(outlet.dataset.preview)
  if(!original) return
  outlet.innerHTML=trace(original,delta(original),{
    pay:dialog.querySelector('[data-what="pay"]').checked?85000:null,
    kentucky:dialog.querySelector('[data-what="ky"]').checked
  })
}
function capture(){
  const previous=structuredClone(state.fieldwork)
  const expected=revision+1
  return async()=>{
    if(hosted && revision!==expected) throw Error('Workspace changed. Review the new record before editing.')
    await save(desk=>{
      for(const key of ['saved','dismissed','feedback','leadSaved','leadDismissed','applications']) desk[key]=previous[key]
    })
  }
}
async function transition(id,stage){
  const revert=capture()
  await save(desk=>{desk.applications.find(r=>r.id===id).stage=stage})
  notify('Stage updated.',revert)
}

Object.assign(actions,{
  help:()=>open('Keyboard shortcuts','Triage',`<p>J / K · Next / previous job</p><p>Enter · Decision trace</p><p>S · Toggle save &nbsp; P · Pass &nbsp; L · Log application</p><p>/ · Search jobs &nbsp; ? · Help &nbsp; Esc · Close</p>`),
  undo:async()=>{if(undo){await undo();notify('Change undone.')}},
  async refresh(_,button){
    button.disabled=true
    try {
      const catalog=await request('catalog/refresh','POST',{})
      setCatalog(catalog)
      render()
      notify(catalog.feedHealth.lastError||'Checked the published feed.')
    }finally{button.disabled=false}
  },
  pool(id){
    Object.assign(filters,{pool:id,track:'',review:'',source:'',search:'',saved:''})
    jobsPageNumber=1
    render()
  },
  stale(){actions.pool('stale');location.hash='jobs'},
  async chip(id,button){
    const data=new FormData()
    data.set('reason',button.textContent)
    await forms.pass(data,button)
  },
  board(){pipelineFilters.board=!pipelineFilters.board;render()},
  reset(){pipelineFilters={};render()},
  metric(id){
    const [key,value]=id.split('/')
    pipelineFilters[key]=pipelineFilters[key]===value?'':value
    render()
  },
  async verify(id){
    await save(desk=>{
      const row=desk.applications.find(r=>r.id===id)
      const date=row.responseAt||row.unverifiedReply
      if(!date||date>localDate()||date<row.appliedAt) throw Error('Check the event date before verifying.')
      row.responseAt=date
      row.replyVerified=true
    })
    notify('Human reply verified.')
  }
})

document.addEventListener('keydown',event=>{
  if(portfolio||!authorized||event.metaKey||event.ctrlKey||event.altKey||dialog.open||event.target.closest('input,select,textarea,[contenteditable]')) return
  const key=event.key.toLowerCase()
  if(key==='escape'){
    document.querySelectorAll('.quick details[open]').forEach(d=>d.open=false)
    return
  }
  if(key==='?')return actions.help()
  if(key==='/'){
    event.preventDefault()
    if(view()!=='jobs') location.hash='jobs'
    requestAnimationFrame(()=>document.querySelector('[name="search"]')?.focus())
    return
  }
  const rows=[...app.querySelectorAll('.job-row')]
  if(!rows.length)return
  let i=rows.findIndex(el=>el.dataset.id===selected)
  if(key==='j'||key==='k'){
    event.preventDefault()
    i=Math.min(rows.length-1,Math.max(0,i+(key==='j'?1:-1)))
    selected=rows[i].dataset.id
    rows[i].focus()
    return
  }
  if(key==='enter'&&event.target.closest('a,button,summary')) return
  const op={enter:'job',s:'save-job',p:'dismiss',l:'log'}[key]
  if(op){
    event.preventDefault()
    Promise.resolve(actions[op](rows[Math.max(0,i)].dataset.id)).catch(error=>notify(error.message))
  }
})
app.addEventListener('focusin',event=>{
  const row=event.target.closest('.triage')?.querySelector('.job-row')
  if(row) selected=row.dataset.id
})
