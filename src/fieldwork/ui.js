import { directionFor, directions, searchHistory } from './taste.js'
import glyphs from 'lucide-static/font/codepoints.json'
import { applicationStats, daysBetween, readyFor, safeLink, stages } from './model.js'

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
export const icon = name => `<i aria-hidden="true">${Number.isInteger(glyphs[name]) ? `&#${glyphs[name]};` : ''}</i>`
export const action = (name, text, glyph, id = '', options = 'secondary') => `<button class="control ${options}" type="button" data-action="${name}" data-id="${esc(id)}">${glyph ? icon(glyph) : ''}${esc(text)}</button>`
export const field = (name, title, value = '', options = '') => `<label class="field"><span>${esc(title)}</span><input name="${name}" value="${esc(value)}" ${options}></label>`
export const area = (name, title, value = '', options = '') => `<label class="field"><span>${esc(title)}</span><textarea name="${name}" ${options}>${esc(value)}</textarea></label>`
const formatDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const formatSearchTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' })
export const day = value => value ? formatDate.format(new Date(value.length === 10 ? value + 'T00:00:00Z' : value)) : 'Date unlisted'
const searchTime = value => Number.isFinite(Date.parse(value)) ? formatSearchTime.format(new Date(value)) : 'pending'
const section = (title, subtitle) => `<header class="section-heading"><h1>${title}</h1><p>${subtitle}</p></header>`
const empty = (title, copy) => `<div class="empty"><h3>${title}</h3><p>${copy}</p></div>`
const nav = [['dashboard', 'Dashboard', 'panels-top-left'], ['jobs', 'Jobs', 'search'], ['applications', 'Applications', 'clipboard-list'], ['settings', 'Settings', 'settings-2']]

function brand() {
  return `<a class="brand" href="#dashboard"><span class="brand-mark">${icon('arrow-up-right')}</span>Fieldwork<span>.</span></a>`
}

export function frame(page, content, live) {
  return `<a class="skip" href="#main">Skip to content</a><aside class="rail">${brand()}
  <nav aria-label="Main navigation">${nav.map(([id, label, glyph]) => `<a href="#${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`).join('')}</nav>
  <div class="rail-footer"><span>${icon('shield-check')}${live ? 'Private workspace' : 'Local workspace'}</span>${live ? action('logout', 'Sign out', 'log-out', '', 'quiet') : ''}</div></aside>
  <main id="main" tabindex="-1">${content}</main>`
}

export function signIn(message = '') {
  return `<main class="auth"><article class="auth-card">${brand()}<h1>Open your search.</h1><p>Sign in to your private career workspace.</p>
    <form data-form="signin">${field('password', 'Workspace passphrase', '', 'type="password" autocomplete="current-password" maxlength="256" required')}
    <p class="error" role="alert" ${message ? '' : 'hidden'}>${esc(message)}</p><button class="control primary" type="submit">Sign in ${icon('arrow-right')}</button></form><a href="/?demo=1" class="text-link portfolio-link">Try the portfolio demo ${icon('arrow-up-right')}</a></article></main>`
}

function status(job) {
  if (readyFor(job)) return '<span class="badge ready">Ready to apply</span>'
  return `<span class="badge">${job.status === 'closed' ? 'Closed' : job.review === 'followup' ? 'Confirm first' : job.review === 'stretch' ? 'Qualification gap' : 'Needs review'}</span>`
}

export function jobCard(job, viewpoint = 'jobs') {
  return `<button class="job-row" type="button" data-action="job" data-id="${esc(job.id)}">
    <span class="employer-mark" aria-hidden="true">${esc(job.company[0])}</span>
    <span class="job-line"><span>${esc(job.company)} · ${esc(job.track)}</span><strong>${esc(job.title)}</strong><small>${esc(job.location || 'Location unlisted')}${job.pay ? ' · ' + esc(job.pay) : readyFor(job) ? ' · Ask about base pay' : ''}${viewpoint === 'dashboard' ? ' · ' + (job.posted ? 'Posted ' + day(job.posted) : 'Date unlisted') + (job.closing ? ' · Apply by ' + day(job.closing) : '') : ''}</small></span>
    ${viewpoint === 'jobs' ? `<time datetime="${esc(job.posted)}">${day(job.posted)}</time>` : status(job)}
    ${icon('chevron-right')}</button>`
}

export function dashboard({ ready, recent, visibleRows, saved, desk, result, selection, briefs, explore }) {
  const stats = applicationStats(desk.applications)
  const target = desk.dailyTarget
  const modes = [['ready', 'Ready to apply', ready.length], ['recent', 'Last 7 days', recent.length], ['confirm', 'Confirm first', briefs.length], ['explore', 'Explore', explore.length], ['saved', 'Saved', saved.length]]
  const items = ({ ready, recent, confirm: briefs, explore, saved })[selection] || ready
  const primary = ready[0] || briefs[0]
  const payListed = ready.filter(job => job.pay).length
  const complete = result.coverage.filter(source => source.status === 'ok').length
  const removed = result.jobs.filter(job => readyFor(job)).length - ready.length
  return `<div class="dash-top"><div><div class="eyebrow"><span></span> ${primary?.closing ? 'APPLY BY ' + day(primary.closing).toUpperCase() : 'NEXT TO REVIEW'}</div>
    <h1 class="next-role">${esc(primary?.title || 'Review new openings')}</h1>
    <p>${primary ? [primary.company, primary.location, primary.pay].filter(Boolean).map(esc).join(' · ') : 'Newly posted roles are sorted by employer posting date.'}</p>
    ${primary?.rationale ? `<p>${esc(primary.rationale)}</p>` : ''}
    <div class="hero-actions">${primary ? action('job', ready.length ? 'Review top match' : 'Check requirements', 'arrow-up-right', primary.id, 'primary') : '<a class="control primary" href="#jobs">Browse open jobs</a>'}<a href="#applications" class="text-link">Applied today · ${stats.today} · Total ${desk.applications.length}</a></div></div>
    <div class="hero-stat"><span>READY TO APPLY</span><strong>${ready.length}<small> / ${target}</small></strong><meter min="0" max="${target}" value="${Math.min(ready.length, target)}" aria-label="Ready to apply progress"></meter><p>${ready.length >= target ? 'Search target reached' : `${target - ready.length} more to reach your target`}</p>
    <p>${payListed} with published pay · ${ready.length - payListed} to ask at first contact</p>
    ${removed > 0 ? `<p>${removed} already applied to or passed</p>` : ''}</div></div>
  <div class="desk-stats">
    <button type="button" data-action="queue" data-id="recent"><span>${icon('calendar')} Posted in the last 7 days</span><strong>${recent.length}</strong></button>
    <button type="button" data-action="queue" data-id="confirm"><span>${icon('list-checks')} Confirm first</span><strong>${briefs.length}</strong></button>
    <a href="#jobs"><span>${icon('radio')} Active listings</span><strong>${result.counts?.active ?? result.jobs.length}</strong></a>
  </div>
  <p class="scan-summary">Updated ${searchTime(result.checkedAt)} · ${complete} of ${result.coverage.length} sources fully read · ${result.counts?.stale || 0} stale records hidden</p>
  <section class="desk-section"><header><h2>Decision list</h2><a class="text-link" href="#jobs">View all jobs ${icon('arrow-up-right')}</a></header>
  <div class="tabs" role="group" aria-label="Decision list">${modes.map(([key, label, count]) => `<button type="button" data-action="queue" data-id="${key}" aria-pressed="${selection === key}">${label}<span>${count}</span></button>`).join('')}</div>
  ${items.length ? items.slice(0, visibleRows).map(job => jobCard(job, 'dashboard')).join('') + (items.length > visibleRows ? action('more', 'Show next ' + Math.min(25, items.length - visibleRows), 'chevron-down') : '') : empty('Nothing in this view', 'When a role meets the checks or you save it, it will appear here.')}</section>`
}

export function jobsPage(items, all, filters, result) {
  const categories = Array.from(new Set(all.map(job => job.track))).sort()
  return `${section('Jobs', 'Most recent employer posting dates first. Postings without a published date appear last.')}
  <div class="browse-controls">${field('search', 'Find a job', filters.search, 'type="search" placeholder="Employer, title, or track" autocomplete="off"')}
  <label class="field"><span>Track</span><select name="filter-track"><option value="">All tracks</option>${categories.map(item => `<option ${filters.track === item ? 'selected' : ''}>${esc(item)}</option>`).join('')}</select></label>
  <label class="field"><span>Review status</span><select name="filter-review">${[['','All open jobs'],['ready','Ready to apply'],['followup','Confirm first'],['stretch','Qualification gap'],['unreviewed','Needs review']].map(([key,label]) => `<option value="${key}" ${filters.review === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>
  <section class="desk-section"><header><h2 id="job-count" aria-live="polite">${items.length} open ${items.length === 1 ? 'job' : 'jobs'}</h2><span class="muted">Last search ${searchTime(result.checkedAt)}</span></header>
  <div id="job-results">${jobsList(items.slice(0, 80))}</div><div id="job-pages" class="job-pages"></div></section>`
}

export function jobsList(items) {
  return items.length ? items.map(job => jobCard(job)).join('') : empty('No jobs match this view', 'Clear one of the filters to see more roles.')
}

export function jobDetails(job, saved) {
  const direction = directionFor(job)
  const link = safeLink(job.url)
  return `<div class="job-detail">${status(job)}
  <div class="fact-strip"><div><span>Location</span><strong>${esc(job.location || 'Unlisted')}</strong></div><div><span>Base pay</span><strong>${esc(job.pay || 'Unlisted')}</strong></div><div><span>Posted</span><strong>${day(job.posted)}</strong></div></div>
  ${job.rationale ? `<section><h3>Why this role</h3><p>${esc(job.rationale)}</p></section>` : '<section><h3>What to review</h3><p>Check the employer’s minimum qualifications, location, and pay before deciding whether to apply.</p></section>'}
  ${direction ? `<details class="reason"><summary>Search rationale · ${esc(direction.name)}</summary><p>${esc(direction.why)}</p><p><strong>Evidence to show</strong> ${esc(direction.proof)}</p><p><strong>Check the fit</strong> ${esc(direction.check)}</p></details>` : ''}
  ${job.checks?.length ? `<section><h3>Still to verify</h3><p>${esc(job.checks.join(' '))}</p></section>` : ''}
  ${job.gap ? `<div class="gap"><strong>${readyFor(job) ? 'Application notes' : 'Check before applying'}</strong><p>${esc(job.gap)}</p></div>` : ''}
  ${job.requirement || job.requirements?.length || job.salaryQuote ? `<section><h3>From the employer posting</h3>
    ${[job.requirement || '', ...(job.requirements || []), job.salaryQuote || ''].filter(Boolean).filter((item, i, list) => list.indexOf(item) === i).map(item => `<blockquote>${esc(item)}</blockquote>`).join('')}</section>` : ''}
  <p class="muted">Employer source checked ${day(job.checked)}.</p>
  ${(job.discovery || []).filter(ref => safeLink(ref.url)).map(ref => `<p>Listed on <a href="${esc(safeLink(ref.url))}" target="_blank" rel="noopener noreferrer">${esc(ref.name)}</a></p>`).join('')}
  <div class="detail-actions">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="control primary">Open employer posting ${icon('arrow-up-right')}</a>` : ''}
  ${action('save-job', saved ? 'Unsave' : 'Save', 'bookmark', job.id)}${action('log', 'Log application', 'clipboard-plus', job.id)}${action('dismiss', 'Pass', 'x', job.id, 'quiet')}</div></div>`
}

function rationalePanel(records) {
  if (!records.length) return ''
  const history = searchHistory(records)
  return `<section class="desk-section rationale"><header><h2>Your search rationale</h2><span class="muted">${records.length} applications · ${history.length} classified roles</span></header>
  <p>Look for work where you build something others use, lead its rollout and can measure the result. Each vacancy counts once. Historical exceptions and employer-only receipts count toward the inventory without establishing eligibility.</p>
  ${directions.map(group => {
    const rows = history.filter(row => row.direction === group)
    return `<details class="reason"><summary>${esc(group.name)} <span>· ${rows.length}</span></summary>
      <p>${esc(group.why)}</p><p><strong>Evidence to show</strong> ${esc(group.proof)}</p><p><strong>Check the fit</strong> ${esc(group.check)}</p>
      ${rows.map(row => `<button type="button" class="text-link" data-action="edit" data-id="${esc(row.id)}">${esc(row.company)} · ${esc(row.title)}</button>`).join('')}</details>`
  }).join('')}</section>`
}

export function applicationsPage(records) {
  const stats = applicationStats(records)
  return `${section('Applications', 'Track your reasons, application dates, and first responses.')}
  <div class="desk-stats application-stats"><div><span>Awaiting first response</span><strong>${stats.waiting}</strong></div><div><span>Response rate</span><strong>${records.length ? stats.responseRate + '%' : '—'}</strong></div><div><span>Median first response</span><strong>${stats.median === null ? '—' : stats.median + ' days'}</strong></div></div>
  ${rationalePanel(records)}
  <details class="reason"><summary>History · ${records.length} submitted</summary>
    ${[...records].sort((a,b) => b.appliedAt.localeCompare(a.appliedAt)).map(row => `<p><strong>${esc(row.company)} · ${esc(row.title)}</strong><br>${esc(row.appliedAt || 'Unknown date')} · ${esc(row.stage)}${row.responseAt ? ' · First reply ' + day(row.responseAt) : row.unverifiedReply ? ' · Unverified event ' + day(row.unverifiedReply) : ''}<br>${esc(row.rationale)}${row.confirmations?.length ? '<br>Receipts · '+esc(row.confirmations.join(' / ')) : ''}${row.loggedDates ? '<br>Source dates · '+esc(row.loggedDates.join(' / ')) : ''}</p>`).join('')}
  </details>
  <section class="desk-section"><header><h2>Application log · ${records.length}</h2>${action('log', 'Log application', 'plus', '', 'primary')}</header>
  ${records.length ? [...records].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)).map(entry => `<button type="button" class="application-row" data-action="edit" data-id="${esc(entry.id)}">
    <span><strong>${esc(entry.title)}</strong><small>${esc(entry.company)} · ${entry.appliedAt ? day(entry.appliedAt) : 'Application date unrecorded'}</small></span>
    <span class="badge">${esc(entry.stage)}</span><span>${entry.responseAt ? (entry.appliedAt ? daysBetween(entry.appliedAt, entry.responseAt) + ' days to reply' : 'Response recorded') : entry.unverifiedReply ? 'Reply unverified' : 'No response logged'}</span>${icon('chevron-right')}</button>`).join('') : empty('Start your application log', 'Add a role after submitting through the employer’s site.')}</section>`
}

export function applicationForm(entry, date) {
  return `<form data-form="application" data-id="${esc(entry.id || '')}" data-job="${esc(entry.jobId || '')}">
    <div class="form-grid">${field('company', 'Employer', entry.company, 'required maxlength="150"')}${field('title', 'Role', entry.title, 'required maxlength="200"')}</div>
    ${field('url', 'Employer link', entry.url, 'type="url" maxlength="1500"')}
    <div class="form-grid">${field('appliedAt', 'Date applied (if known)', entry.id ? entry.appliedAt : date, `type="date" max="${date}"`)}
    ${field('responseAt', 'First confirmed employer reply (exclude receipts)', entry.responseAt, `type="date" max="${date}"`)}</div>
    <label class="field"><span>Current stage</span><select name="stage">${stages.map(stage => `<option ${entry.stage === stage ? 'selected' : ''}>${stage}</option>`).join('')}</select></label>
    ${area('rationale', 'Why you applied', entry.rationale, 'required rows="3" maxlength="2000"')}${area('notes', 'Notes and follow-ups', entry.notes, 'rows="3" maxlength="3000"')}
    <p class="error" role="alert" hidden></p><button type="submit" class="control primary">Save application</button></form>`
}

export function settingsPage(desk, { checkedAt, coverage = [] }, affinity) {
  return `${section('Settings', 'Manage your search target, private records, and source history.')}
  <section class="desk-section settings-card"><header><h2>Search target</h2></header><form data-form="settings">${field('target', 'Number of ready-to-apply jobs', desk.dailyTarget, 'type="number" min="1" max="100" required')}
  ${area('guidance', 'Private search notes', desk.privateGuidance || '', 'rows="4" maxlength="5000"')}<button class="control primary">Save settings</button><p class="error" role="alert" hidden></p></form></section>
  <section class="desk-section settings-card"><header><h2>Search coverage</h2></header><div class="settings-body"><p>Last published search ${searchTime(checkedAt)}. Fieldwork checks employer feeds on an hourly schedule.</p>${coverage.length ? `<details><summary>Employer feed status</summary><ul>${coverage.map(source => `<li>${esc(source.company)} ${Number.isInteger(source.unique) ? '· '+source.unique+' new to pool · '+source.matched+' employer matches · '+source.candidates+' to investigate' : ''} · ${source.status === 'ok' ? 'Read' : source.status === 'partial' ? 'Partially read' : 'Unavailable'}${Number.isInteger(source.count) ? ' · ' + source.count + ' listings read' : ''}</li>`).join('')}</ul></details>` : ''}
  ${action('restore-dismissed', 'Restore passed jobs', 'undo-2')}</div></section>
  <section class="desk-section settings-card"><header><h2>Search feedback</h2></header><div class="settings-body">
    ${affinity.size ? `<ul>${[...affinity].map(([track, { count, score }]) => `<li>${esc(track)} · ${count} decisions · ${score > 0 ? '+' : ''}${score.toFixed(1)} preference weight</li>`).join('')}</ul>` : '<p>Saving, passing, and logging applications adjusts the Explore order.</p>'}
    ${desk.signals.length ? `<ul>${desk.signals.map(item => `<li>${esc(item.company)} · ${esc(item.note)}</li>`).join('')}</ul>` : ''}</div></section>
  <section class="desk-section settings-card"><header><h2>Private records</h2></header><div class="settings-body actions">
   ${action('export', 'Download workspace backup', 'download')}${action('import-apps', 'Import application log', 'upload')}</div></section>`
}
