import iconCodepoints from 'lucide-static/font/codepoints.json'
import { evaluate, safeUrl, salary, stages } from './model.js'
import { tracks } from './policy.js'

export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])
export const icon = name => `<i class="glyph" aria-hidden="true">${iconCodepoints[name] ? `&#${iconCodepoints[name]};` : ''}</i>`
export const button = (label, action, glyph, variant = 'secondary', id = '') =>
  `<button type="button" class="button ${variant}" data-action="${action}" ${id ? `data-id="${escape(id)}"` : ''}>${glyph ? icon(glyph) : ''}${escape(label)}</button>`
export const badge = text => {
  const tone = ({
    'Meets criteria': 'green', 'Apply now': 'green', 'Stretch': 'amber', 'Verify source': 'amber', 'Confirmed': 'green', 'Pass': 'green', 'Needs review': 'amber',
    'Unknown': 'amber', 'Outside criteria': 'gray', 'Fail': 'red', 'Applied': 'blue',
    'Interview': 'violet', 'Offer': 'green', 'Drafting': 'violet',
  })[text] || 'gray'
  return `<span class="badge ${tone}"><span></span>${escape(text)}</span>`
}
export const date = value => value ? new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', ...(value.length === 10 ? { timeZone: 'UTC' } : {}),
}).format(new Date(value)) : ''
export const heading = (title, sub, actions = '') => `<header class="page-heading"><div><h1>${title}</h1><p>${sub}</p></div><div class="heading-actions">${actions}</div></header>`
const empty = (label, body, glyph, action = '') => `<div class="empty"><div class="tile soft">${icon(glyph)}</div><h3>${label}</h3><p>${body}</p>${action}</div>`
const themes = ['lavender', 'sky', 'sand', 'rose', 'mint']
const monogram = (name, i) => `<span class="monogram ${themes[i % themes.length]}" aria-hidden="true">${escape(name.trim().slice(0, 1).toUpperCase())}</span>`

export const pages = {
  overview: { label: 'Overview', icon: 'layout-dashboard' },
  opportunities: { label: 'Opportunities', icon: 'briefcase-business' },
  evidence: { label: 'Career evidence', icon: 'layers-3' },
  applications: { label: 'Applications', icon: 'folder-open' },
  calibration: { label: 'Decision review', icon: 'clipboard-check' },
  preferences: { label: 'Preferences', icon: 'settings-2' },
}

export function shell(page, content, demo, state, hosted) {
  return `
    <a class="skip-link" href="#content">Skip to content</a>
    <aside class="sidebar" id="navigation">
      <a class="brand" href="#overview"><span class="brand-mark">${icon('fingerprint')}</span><span>workprint<span class="brand-stop">.</span></span></a>
      <div class="workspace">
        <span class="workspace-avatar">${icon(demo ? 'flask-conical' : 'user-round')}</span>
        <span><strong>${demo ? 'Demo workspace' : 'Personal workspace'}</strong><small>${demo ? 'Fictional sample data' : hosted ? 'Synced on this account' : 'Stored in this browser'}</small></span>
        <button class="icon-button workspace-switch" data-action="workspace" aria-label="Switch workspace">${icon('chevrons-up-down')}</button>
      </div>
      <div class="nav-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        ${Object.entries(pages).filter(([key]) => key !== 'preferences').map(([key, item]) =>
          `<a href="#${key}" class="nav-link ${key === page ? 'active' : ''}" ${key === page ? 'aria-current="page"' : ''}>${icon(item.icon)}${item.label}${key === 'opportunities' && state.jobs.length ? `<span class="nav-count">${state.jobs.length}</span>` : ''}</a>`).join('')}
      </nav>
      <div class="sidebar-bottom">
        <a href="#preferences" class="nav-link ${page === 'preferences' ? 'active' : ''}" ${page === 'preferences' ? 'aria-current="page"' : ''}>${icon('settings-2')}Preferences</a>
        ${hosted ? `<button type="button" class="nav-link nav-button" data-action="sign-out">${icon('log-out')}Sign out</button>` : ''}
        <div class="privacy-note">${icon('shield-check')}<span>Private workspace</span></div>
      </div>
    </aside>
    <div class="shell">
      <header class="topbar">
        <button type="button" class="icon-button mobile-menu" data-action="menu" aria-controls="navigation" aria-expanded="false" aria-label="Toggle navigation">${icon('menu')}</button>
        <div class="breadcrumb"><span>Workspace</span>${icon('chevron-right')}<strong>${pages[page].label}</strong></div>
        <div class="top-actions">
          <button type="button" class="top-search" data-action="search" aria-label="Search workspace">${icon('search')}<span>Search</span><kbd>Ctrl K</kbd></button>
          ${button('Add opportunity', 'new-job', 'plus', 'primary')}
        </div>
      </header>
      <main class="content" id="content" tabindex="-1">${content}</main>
    </div>`
}

function hero() {
  return `<section class="hero" aria-labelledby="hero-title">
    <div class="hero-copy">
      <div class="hero-label"><span></span> CAREER INTELLIGENCE</div>
      <h2 id="hero-title">Make your next<br>move count.</h2>
      <p>Find the right roles. Build your case with evidence.</p>
      <a class="button hero-button" href="#opportunities">Review opportunities ${icon('arrow-right')}</a>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="art-grid"></div><div class="ring ring-outer"></div><div class="ring ring-middle"></div><div class="ring ring-inner"></div>
      <span class="spark one">✦</span><span class="spark two">✧</span><span class="spark three">+</span>
      <div class="art-card back"><span></span><span></span><span></span></div>
      <div class="art-card front"><div class="art-mark">${icon('layers-3')}</div><div class="art-line long"></div><div class="art-line"></div><div class="art-rule"></div><div class="art-lines"><span></span><span></span><span></span></div></div>
      <div class="art-check">${icon('check')}</div>
    </div>
  </section>`
}
function metric(label, value, detail, glyph, theme, href) {
  return `<a class="metric panel" href="${href}"><div><span class="metric-label">${label}</span><strong>${value}</strong><small>${detail}</small></div><span class="tile ${theme}">${icon(glyph)}</span></a>`
}
function opportunityRow(job, read, i, expanded = false) {
  return `<button type="button" class="op-row ${expanded ? 'expanded' : ''}" data-action="view-job" data-id="${escape(job.id)}">
    ${monogram(job.company, i)}
    <span class="op-info"><strong>${escape(job.title)}</strong><small>${escape(job.company)}<span class="dot-separator"></span>${escape(expanded ? read.age.label : (job.mode || read.age.label))}</small></span>
    ${expanded ? `<span class="row-salary">${escape(salary(job))}</span><span class="row-coverage">${read.score || '—'} <small>priority</small></span>` : ''}
    ${badge(job.stage === 'Saved' ? read.queue : job.stage)}
    ${icon('chevron-right')}
  </button>`
}
function activity(items) {
  return items.length ? `<ul class="activity">${items.slice(0, 4).map((item, index) => `<li>
    <span class="activity-icon ${themes[index % themes.length]}">${icon(item.icon)}</span>
    <span><strong>${escape(item.title)}</strong><small>${escape(item.detail)}</small><time datetime="${escape(item.at)}">${date(item.at)}</time></span>
  </li>`).join('')}</ul>` : empty('No activity yet', 'Changes to your workspace will appear here.', 'history')
}

export function overview(state, demo) {
  const active = state.jobs.filter(job => !['Saved', 'Closed'].includes(job.stage))
  const ready = state.jobs.filter(job => job.stage === 'Saved' && evaluate(job, state).queue === 'Apply now').length
  const evidence = state.claims.filter(item => item.status === 'Confirmed').length
  return `${heading('Overview', 'Your career search, from first lead to next step.', `<span class="workspace-status"><span></span>${demo ? 'Demo mode' : 'Personal workspace'}</span>`)}
    ${hero()}
    <section class="metrics" aria-label="Workspace summary">
      ${metric('Saved opportunities', state.jobs.filter(job => job.stage === 'Saved').length, `${ready} in Apply now`, 'briefcase-business', 'lavender', '#opportunities')}
      ${metric('Confirmed evidence', evidence, `${state.claims.length - evidence} to review`, 'badge-check', 'mint', '#evidence')}
      ${metric('Active applications', active.length, `${active.filter(job => job.followup).length} with follow-ups`, 'send', 'sand', '#applications')}
    </section>
    <div class="overview-grid">
      <section class="panel" aria-labelledby="recent-title"><header class="panel-heading"><div><h2 id="recent-title">Recent opportunities</h2><p>Roles you’ve added to your workspace</p></div><a href="#opportunities" class="text-link">View all ${icon('arrow-right')}</a></header>
        ${state.jobs.length ? `<div class="op-list">${state.jobs.slice(0, 3).map((job, i) => opportunityRow(job, evaluate(job, state), i)).join('')}</div>` :
          empty('Start with a role', 'Add a job posting to compare it with your preferences.', 'briefcase-business', button('Add opportunity', 'new-job', 'plus'))}
      </section>
      <section class="panel" aria-labelledby="activity-title"><header class="panel-heading"><div><h2 id="activity-title">Recent activity</h2><p>Updates in this workspace</p></div><span class="muted activity-heading-icon">${icon('clock-3')}</span></header>${activity(state.activity)}</section>
    </div>`
}

function orderOpportunities(rows, filter, age, track) {
  return rows.filter(({ job, read }) => (
    (filter === 'All' || (job.stage === 'Saved' && read.queue === filter)) &&
    (!age || (read.age.days !== null && read.age.days <= Number(age))) &&
    (!track || job.track === track)
  )).sort((a, b) => b.read.score - a.read.score || (a.read.age.days ?? Infinity) - (b.read.age.days ?? Infinity))
}

export function orderedOpportunities(state, filter, age, track) {
  return orderOpportunities(state.jobs.map(job => ({ job, read: evaluate(job, state) })), filter, age, track)
}

export function opportunities(state, filter, age, track) {
  const groups = ['Apply now', 'Stretch', 'Verify source', 'Outside criteria', 'All']
  const rows = state.jobs.map(job => ({ job, read: evaluate(job, state) }))
  const jobs = orderOpportunities(rows, filter, age, track)
  const review = jobs.length ? button('Start review', 'start-review', 'play', 'primary') : ''
  return `${heading('Opportunities', 'Prioritize promising roles and see what still needs verification.', button('Import board', 'import-board', 'upload') + review)}
    <section class="panel">
      <div class="filter-bar" role="group" aria-label="Filter opportunities">${groups.map(group => `<button type="button" class="filter ${group === filter ? 'selected' : ''}" data-action="filter" data-id="${group}" aria-pressed="${group === filter}">${group}<span>${rows.filter(({ job, read }) => group === 'All' || (job.stage === 'Saved' && read.queue === group)).length}</span></button>`).join('')}</div>
      <div class="refiners">${select('Posting age', 'posting-age', age, [['', 'Any date'], ['1', '1 day'], ['3', '3 days'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days']])}
      ${select('Career track', 'track-filter', track, [['', 'All tracks'], ...tracks])}</div>
      ${jobs.length ? `<div class="list-head"><span>Opportunity</span><span>Listed base salary</span><span>Priority</span><span>Queue</span></div><div class="op-list">${jobs.map(({ job, read }, i) => opportunityRow(job, read, i, true)).join('')}</div>` :
      empty('No opportunities here', 'Try another queue, adjust your filters, or add a posting.', 'briefcase-business', button('Add opportunity', 'new-job', 'plus'))}
    </section>`
}

export function evidence(state) {
  return `${heading('Career evidence', 'Save source material and review the claims it supports.', button('Add source', 'new-source', 'upload', 'primary'))}
    <div class="evidence-grid">
      <section class="panel"><header class="panel-heading"><div><h2>Evidence claims</h2><p>Confirmed claims can support job requirements.</p></div>${state.sources.length ? button('Add claim', 'new-claim', 'plus') : ''}</header>
      ${state.claims.length ? state.claims.map(claim => `<div class="record-row"><div><h3>${escape(claim.title)}</h3><p>${escape([claim.role, claim.dates].filter(Boolean).join(' · '))}</p><p class="record-quote">“${escape(claim.quote)}”</p></div><div class="record-actions">${badge(claim.status)}${button('Review', 'edit-claim', null, 'secondary', claim.id)}</div></div>`).join('') :
      empty('No claims yet', 'Add a source, then select an exact excerpt as evidence.', 'quote')}</section>
      <section class="panel"><header class="panel-heading"><div><h2>Sources</h2><p>Résumés, notes, and employment records</p></div></header>
      ${state.sources.length ? state.sources.map(source => `<button type="button" class="source-row" data-action="view-source" data-id="${escape(source.id)}"><span class="tile lavender">${icon('file-text')}</span><span><strong>${escape(source.title)}</strong><small>${escape(source.type)} · ${state.claims.filter(claim => claim.sourceId === source.id).length} claims</small></span>${icon('chevron-right')}</button>`).join('') :
      empty('No sources yet', 'Upload a PDF or text file, or paste your notes.', 'files')}
      </section>
    </div>`
}

const pipelineIcons = { Drafting: 'pen-line', Applied: 'send', Interview: 'messages-square', Offer: 'sparkles', Closed: 'archive' }

function pipelineCard(job, index) {
  const late = job.followup && (new Date(job.followup + 'T23:59:59') < new Date())
  return `<article class="pipeline-card" draggable="true" data-pipeline-job="${escape(job.id)}">
    <div class="pipeline-card-top">${monogram(job.company, index)}<span class="drag-grip" title="Drag to move application">${icon('grip-vertical')}</span></div>
    <button type="button" class="pipeline-job-title" data-action="manage-job" data-id="${escape(job.id)}">${escape(job.title)}</button>
    <p class="pipeline-company">${escape(job.company)}</p>
    ${job.followup ? `<p class="pipeline-date ${late ? 'late' : ''}">${icon('calendar-clock')}${late ? 'Overdue · ' : ''}${escape(date(job.followup))}</p>` : ''}
    <label class="pipeline-move"><span class="sr-only">Stage for ${escape(job.title)}</span><select name="pipeline-stage" aria-label="Stage for ${escape(job.title)}" data-id="${escape(job.id)}">${stages.slice(1).map(stage => `<option value="${stage}" ${stage === job.stage ? 'selected' : ''}>${stage}</option>`).join('')}</select></label>
  </article>`
}

export function applications(state, layout) {
  const pipelineStages = stages.slice(1)
  const jobs = state.jobs.filter(job => job.stage !== 'Saved')
  const active = jobs.filter(job => job.stage !== 'Closed')
  const followups = active.filter(job => job.followup)
  const counts = [
    { label: 'Active applications', value: active.length, glyph: 'briefcase-business', theme: 'lavender' },
    { label: 'Interviews', value: active.filter(job => job.stage === 'Interview').length, glyph: 'messages-square', theme: 'mint' },
    { label: 'Follow-ups scheduled', value: followups.length, glyph: 'calendar-clock', theme: 'sand' },
  ]
  const layoutControl = `<div class="segmented" role="group" aria-label="Application view">${[['board', 'Board', 'columns-3'], ['list', 'List', 'list']].map(([value, label, glyph]) => `<button type="button" data-action="application-layout" data-id="${value}" aria-pressed="${value === layout}">${icon(glyph)}${label}</button>`).join('')}</div>`
  return `${heading('Applications', 'Move an application as it progresses, and keep your follow-ups in view.', layoutControl)}
    <div class="pipeline-overview" aria-label="Application summary">${counts.map(({ label, value, glyph, theme }) => `<div class="pipeline-summary panel"><span class="tile ${theme}">${icon(glyph)}</span><span><strong>${value}</strong><small>${label}</small></span></div>`).join('')}</div>
    ${layout === 'board' ? `<section aria-label="Application board"><div class="board-heading"><h2>Application board</h2><p class="board-desktop-hint">Drag a card or change its stage using the menu.</p><p class="board-mobile-hint">Swipe for more stages. Use the menu to move a card.</p></div>
      <div class="pipeline-board">${pipelineStages.map(stage => {
        const entries = jobs.filter(job => job.stage === stage)
        return `<section class="pipeline-lane" data-drop-stage="${stage}" aria-label="${stage} applications">
          <header class="lane-heading"><span class="lane-dot ${stage.toLowerCase()}">${icon(pipelineIcons[stage])}</span><h3>${stage}</h3><span class="lane-count" aria-label="${entries.length} applications">${entries.length}</span></header>
          ${entries.map((job, i) => pipelineCard(job, i)).join('') || '<div class="lane-empty">No applications</div>'}
        </section>`
      }).join('')}</div>
      ${jobs.length ? '' : '<div class="next-action"><a class="button secondary" href="#opportunities">Find an opportunity</a></div>'}
    </section>` : `<section class="panel"><header class="panel-heading"><div><h2>Application tracker</h2><p>Manage drafts, notes, and follow-up dates.</p></div></header>
      ${jobs.length ? jobs.map((job, i) => `<div class="tracker-row">${monogram(job.company, i)}<div class="tracker-title"><strong>${escape(job.title)}</strong><small>${escape(job.company)}</small></div>${badge(job.stage)}<small class="due">${job.followup ? `Follow up ${date(job.followup)}` : 'No follow-up set'}</small>${button('Manage', 'manage-job', 'arrow-right', 'secondary', job.id)}</div>`).join('') :
        empty('No applications yet', 'Open an opportunity to draft an application or record an existing one.', 'folder-open', '<a class="button secondary" href="#opportunities">View opportunities</a>')}</section>`}`
}

export const input = (label, name, value = '', options = '') => `<label class="field"><span>${label}</span><input aria-label="${escape(label)}" name="${name}" value="${escape(value)}" ${options}></label>`
export const textarea = (label, name, value = '', options = '') => `<label class="field"><span>${label}</span><textarea aria-label="${escape(label)}" name="${name}" ${options}>${escape(value)}</textarea></label>`
export const select = (label, name, value, options) => `<label class="field"><span>${label}</span><select aria-label="${escape(label)}" name="${name}">${options.map(option => {
  const [key, text] = Array.isArray(option) ? option : [option, option]
  return `<option value="${escape(key)}" ${key === value ? 'selected' : ''}>${escape(text)}</option>`
}).join('')}</select></label>`

export function preferences(state, hosted) {
  const prefs = state.preferences
  return `${heading('Preferences', 'Define the conditions every opportunity is checked against.')}
  <div class="evidence-grid"><section class="panel"><header class="panel-heading"><div><h2>Eligibility criteria</h2><p>Eligibility updates as you change these settings.</p></div></header>
    <form class="panel-form" data-form="preferences">
      ${input('Minimum annual base salary (USD)', 'floor', prefs.floor, 'type="number" min="0" max="100000000" required')}
      ${input('Public sector minimum annual base (USD)', 'publicFloor', prefs.publicFloor ?? prefs.floor, 'type="number" min="0" max="100000000" required')}
      ${input('Required location', 'region', prefs.region, 'maxlength="100" placeholder="e.g. Kentucky"')}
      <label class="check-field"><input type="checkbox" name="remote" ${prefs.remoteOnly ? 'checked' : ''}> Require fully remote work</label>
      <label class="check-field"><input type="checkbox" name="permanent" ${prefs.permanentOnly ? 'checked' : ''}> Require permanent employment</label>
      <div class="inline-actions">${button('Compare changes', 'compare-policy', 'git-compare')}<button class="button primary" type="submit">Save preferences</button></div>
    </form></section>
    <section class="panel"><header class="panel-heading"><div><h2>Workspace data</h2><p>${hosted ? 'Import and export your synced personal records.' : 'Files are processed and records are stored in this browser.'}</p></div></header><div class="panel-form">
      ${button('Export workspace JSON', 'export-workspace', 'download')}
      ${button('Export career record', 'export-record', 'file-text')}
      ${hosted ? button('Restore workspace JSON', 'restore-workspace', 'upload') : ''}
      ${button('Switch workspace', 'workspace', 'arrow-left-right')}
      ${button('Reset this workspace', 'reset-workspace', 'trash-2')}
    </div></section></div>`
}

export function jobDetails(job, state) {
  const read = evaluate(job, state)
  const url = safeUrl(job.url)
  const unknown = read.missing.filter(check => ['Work arrangement', 'Location', 'Employment', 'Base salary'].includes(check.label))
  return `<div class="detail-summary">${badge(read.queue)}<span>${escape(salary(job))}</span><span>${escape(read.age.label)}</span>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Open posting ${icon('external-link')}</a>` : ''}</div>
    ${job.track || job.hiringUnit ? `<p class="muted">${escape([job.track, job.hiringUnit].filter(Boolean).join(' · '))}</p>` : ''}
    ${unknown.length && read.trusted && read.eligible !== 'Outside criteria' ? `<div class="callout"><strong>Ask at first contact</strong><p>${unknown.map(check => escape(check.label)).join(' · ')}</p></div>` : ''}
    ${read.trusted ? `<div class="priority-summary"><div><strong>Priority ${read.score}/100</strong><p>Evidence fit ${Math.round(read.fit * 100)}% · Freshness ${Math.round(read.age.factor * 100)}% · Confidence ${Math.round(read.uncertainty * 100)}%</p></div>${button('Try a what-if', 'scenario', 'sliders-horizontal', 'secondary', job.id)}</div>` : ''}
    ${!read.trusted ? '<div class="callout">Primary posting, employer attribution, and substantive source text need verification before this role can be ranked.</div>' : ''}
    <section class="detail-section"><h3>Eligibility</h3>
      ${read.checks.length ? read.checks.map(check => `<div class="check-row"><div><strong>${check.label}</strong><small>${escape(check.detail)}</small>${check.quote ? `<details><summary>Source quote</summary><blockquote>${escape(check.quote)}</blockquote></details>` : ''}</div>${badge(check.status)}</div>`).join('') : '<p>No eligibility criteria are enabled.</p>'}
    </section>
    <section class="detail-section"><h3>Requirement evidence <span class="quiet">${read.supported}/${read.coverage.length} supported</span></h3>
      ${read.coverage.length ? read.coverage.map(requirement => `<div class="check-row"><div><strong>${escape(requirement.text)}</strong><small>${requirement.claims.length ? requirement.claims.map(claim => escape(claim.title)).join(' · ') : 'No confirmed evidence linked'}</small></div>${button('Link evidence', 'link-claim', null, 'secondary', requirement.id)}</div>`).join('') : '<p>Add explicit requirements by editing this opportunity.</p>'}
    </section>
    ${job.locationNote ? `<p class="muted">Listing location · ${escape(job.locationNote)}</p>` : ''}
    ${job.description ? `<section class="detail-section"><h3>Posting notes</h3><pre class="source-preview">${escape(job.description)}</pre></section>` : ''}
    <div class="dialog-actions">${button('Edit opportunity', 'edit-job', 'pencil', 'secondary', job.id)}${button(job.stage === stages[0] ? 'Application workspace' : 'Manage application', 'manage-job', 'folder-open', 'primary', job.id)}</div>`
}
export function calibration(state) {
  const groups = ['Apply now', 'Stretch', 'Verify source', 'Outside criteria', 'Stale']
  const week = Math.floor(Date.now() / 604800000)
  const rank = id => Array.from(id).reduce((hash, char) => Math.imul(31, hash) + char.charCodeAt(0) | 0, week)
  const entries = state.jobs.map(job => ({ job, queue: evaluate(job, state).queue, label: state.labels?.[job.id] }))
  const apply = entries.filter(item => item.queue === 'Apply now' && item.label)
  const positives = entries.filter(item => item.label?.decision === 'Would apply')
  const precision = apply.filter(item => item.label.decision === 'Would apply').length
  const hidden = positives.filter(item => item.queue !== 'Apply now').length
  const sample = groups.flatMap(group => entries.filter(entry => entry.queue === group)
    .sort((a, b) => rank(a.job.id) - rank(b.job.id)).slice(0, 6))
  const boards = Object.entries(state.boards || {})
  return `${heading('Decision review', 'Label a weekly sample and see which promising roles your rules may hide.')}
    <section class="metrics" aria-label="Review metrics">
      ${metric('Apply now agreement', apply.length ? Math.round(100 * precision / apply.length) + '%' : '—', `${precision} of ${apply.length} labeled suggestions`, 'check-check', 'mint', '#calibration')}
      ${metric('Labeled roles outside Apply now', positives.length ? Math.round(100 * hidden / positives.length) + '%' : '—', `${hidden} of ${positives.length} roles you would apply to`, 'scan-search', 'sand', '#calibration')}
      ${metric('Imported boards', boards.length, 'Greenhouse JSON snapshots', 'globe', 'lavender', '#calibration')}
    </section>
    <div class="evidence-grid">
      <section class="panel"><header class="panel-heading"><div><h2>Weekly sample</h2><p>Up to six roles from each queue. Metrics reflect labeled roles.</p></div></header>
      ${sample.length ? sample.map(({ job, queue, label }) => `<div class="record-row"><div><h3>${escape(job.title)}</h3><p>${escape(job.company)} · ${escape(queue)}${label ? ' · ' + escape(label.decision) : ''}</p></div>${button('Label decision', 'label-job', null, 'secondary', job.id)}</div>`).join('') :
        empty('No roles to review', 'Add opportunities to generate your first sample.', 'clipboard-check')}
      </section>
      <section class="panel"><header class="panel-heading"><div><h2>Board coverage</h2><p>Imported snapshots and last observed posting counts</p></div></header>
      ${boards.length ? boards.map(([slug, board]) => `<div class="record-row"><div><h3>${escape(board.name || slug)}</h3><p>${board.count} postings · Imported ${date(board.at)}</p></div></div>`).join('') : empty('No board snapshots', 'Import a public Greenhouse board to track coverage.', 'globe')}
      </section>
    </div>`
}
