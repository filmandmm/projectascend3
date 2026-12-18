import {sandbox} from './workbench.js'
import { evaluateTaste } from './taste.js'
import { esc, icon } from './ui.js'

const cases = {
  flexible: {
    employer: 'Lantern Learning', title: 'Educator Enablement Lead', location: 'Remote · United States',
    body: 'Lead educator onboarding and support district implementation, curriculum adoption, and professional learning. All 50 states are eligible.',
    maxBase: 108000, domain: 'Education technology', quote: 'All 50 states are eligible.',
  },
  territory: {
    employer: 'Meridian Classroom', title: 'Regional Professional Learning Consultant', location: 'Remote · Northeast territory',
    body: 'Coach educators through curriculum adoption and lead training across the Northeast territory.',
    maxBase: 98000, domain: 'Education technology', quote: 'Lead training across the Northeast territory.',
  },
  low: {
    employer: 'Common Ground Studio', title: 'Program Operations Manager', location: 'Remote · United States',
    body: 'Own cross-functional program delivery and project schedules for civic programs.',
    maxBase: 64000, domain: 'Creative agency', quote: 'Base salary range: $54,000–$64,000.',
  },
}

export function caseOutput(key) {
  const example = cases[key] || cases.flexible
  const decision = evaluateTaste(example)
  return `<div class="demo-card-content"><div><span>${esc(example.employer)}</span><h2>${esc(example.title)}</h2><p>${esc(example.location)}</p></div>
    <span class="badge ${decision.reasons.length ? 'blocked' : decision.questions.length ? '' : 'ready'}">${decision.reasons.length ? 'Excluded' : decision.questions.length ? 'Confirm first' : 'Passes evidence screen'}</span>
    <div class="demo-trace"><div><strong>Source evidence</strong><blockquote>“${esc(example.quote)}”</blockquote></div>
    <div><strong>Work signal</strong><p>${esc(decision.track)}</p></div>
    <div><strong>Decision</strong><p>${esc(decision.reasons[0] || decision.questions[0] || 'Published pay and location clear the example profile. Verify the remaining requirements before promotion.')}</p></div></div>
  </div>`
}

export function demo() {
  return `<main class="demo-view"><header class="demo-header"><a href="/?demo=1" class="brand"><span class="brand-mark">${icon('arrow-up-right')}</span>Fieldwork<span>.</span></a><a href="/" class="control secondary">Private workspace ${icon('arrow-up-right')}</a></header>
  <div class="demo-intro"><div class="eyebrow"><span></span> INTERACTIVE PORTFOLIO DEMO</div><h1>Make the case<br>before you click.</h1><p>Fieldwork turns employer postings into a searchable, reviewable decision trail. Try three fictional openings and see why they reach different outcomes.</p></div>
  <section class="demo-lab"><div class="demo-scenarios" aria-label="Example posting"><button aria-pressed="true" data-case="flexible" type="button">U.S. remote and pay confirmed</button><button aria-pressed="false" data-case="territory" type="button">Territory is ambiguous</button><button aria-pressed="false" data-case="low" type="button">Pay is below the floor</button></div><article class="desk-section" id="demo-output" aria-live="polite">${caseOutput('flexible')}</article></section>
  ${sandbox()}<dl class="demo-spec"><div><dt>Public inputs</dt><dd>Employer career boards and posting details.</dd></div><div><dt>Search</dt><dd>SQLite full-text indexing with review and track filters.</dd></div><div><dt>Private progress</dt><dd>Authenticated application history with version checks.</dd></div></dl></main>`
}
