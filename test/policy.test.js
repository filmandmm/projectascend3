import assert from 'node:assert/strict'
import test from 'node:test'
import { demoWorkspace } from '../src/demo.js'
import { boardOpportunities, draftApplication, evaluate, safeUrl } from '../src/model.js'
import { freshness } from '../src/policy.js'

const withFact = (job, field, quote, additions) => ({
  ...job, ...additions, description: job.description + '\n' + quote,
  quotes: { ...job.quotes, [field]: quote },
})

test('omitted pay and geography surface as questions on a promising role', () => {
  const state = demoWorkspace()
  const job = {
    ...state.jobs[0], min: null, max: null, regions: 'United States',
    quotes: { ...state.jobs[0].quotes, pay: '', geography: '' },
  }
  const read = evaluate(job, state)
  assert.equal(read.queue, 'Apply now')
  assert.deepEqual(read.missing.map(item => item.label), ['Location', 'Base salary'])
  assert.equal(read.eligible, 'Needs review')
  assert.match(draftApplication(job, state).text, /shared intake workflow/)
})

test('a confirmed public sector salary cap overrides excellent fit', () => {
  const state = demoWorkspace()
  const job = withFact(state.jobs[0], 'pay', 'Hourly base pay: $30–$35', {
    payPeriod: 'Hourly', min: 30, max: 35, track: 'Public sector',
  })
  const read = evaluate(job, state)
  assert.equal(read.checks.find(item => item.label === 'Base salary').status, 'Fail')
  assert.equal(read.score, 0)
  assert.equal(read.queue, 'Outside criteria')
  assert.ok(draftApplication(job, state).error)
})

test('remote negation, explicit geography exclusions, and hiring unit dealbreakers are decisive', () => {
  const state = demoWorkspace()
  const job = state.jobs[0]
  const onSite = withFact(job, 'arrangement', 'Remote: not eligible', { mode: 'On-site' })
  const geography = withFact(job, 'geography', 'United States remote; excludes Kentucky', { excludedRegions: 'Kentucky' })
  const unit = withFact(job, 'domain', 'College of Medicine', { domain: 'Healthcare & clinical' })
  for (const posting of [onSite, geography, unit]) {
    assert.equal(evaluate(posting, state).queue, 'Outside criteria')
  }
})

test('a fabricated posting quote cannot confirm pay or source attribution', () => {
  const state = demoWorkspace()
  const job = state.jobs[0]
  const pay = { ...job, quotes: { ...job.quotes, pay: 'Guaranteed salary: $300,000 USD' } }
  assert.equal(evaluate(pay, state).checks.find(item => item.label === 'Base salary').status, 'Unknown')
  assert.equal(evaluate({ ...job, quotes: { ...job.quotes, employer: 'Fabricated' } }, state).queue, 'Verify source')
  assert.equal(evaluate({ ...job, title: job.company }, state).queue, 'Verify source')
})

test('discovery and update dates do not imply posting freshness', () => {
  const state = demoWorkspace()
  const job = state.jobs[0]
  const old = withFact(job, 'date', 'Published 2026-09-15', { postedOn: '2026-09-15', createdAt: '2026-12-09' })
  const now = Date.parse('2026-12-09T18:00:00Z')
  assert.equal(freshness(old, now).days, 85)
  assert.equal(freshness({ ...old, quotes: { ...old.quotes, date: '' } }, now).days, null)
  assert.equal(freshness({ ...old, postedOn: '', updatedAt: '2026-12-09' }, now).label, 'Date unknown')
})

test('unconfirmed or unsupported claims never appear in generated drafts', () => {
  const state = demoWorkspace()
  const job = state.jobs[0]
  state.claims[0].status = 'Needs review'
  state.claims[1].quote = 'An unsupported achievement'
  assert.equal(evaluate(job, state).supported, 0)
  assert.ok(draftApplication(job, state).error)
})

test('board import keeps dates unknown and rejects non-HTTP destinations', () => {
  const data = { jobs: [
    { id: 1, title: 'Program Lead', updated_at: '2026-12-09', absolute_url: 'https://job-boards.greenhouse.io/test/jobs/1' },
    { id: 2, title: 'Bad link', absolute_url: 'javascript:alert(1)' },
  ] }
  const jobs = boardOpportunities(data, 'board-test')
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].boardId, 'greenhouse:board-test:1')
  assert.equal(freshness(jobs[0]).days, null)
  assert.equal(safeUrl('https://user:password@example.com'), '')
})
