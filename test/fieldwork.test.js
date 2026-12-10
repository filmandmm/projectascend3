import test from 'node:test'
import assert from 'node:assert/strict'
import { applicationRecord, applicationStats, emptyDesk, readyFor, sortJobs } from '../src/fieldwork/model.js'
import { normalizeBoard, reconcile } from '../research/collect.js'
import { blankWorkspace } from '../src/model.js'
import { validWorkspace } from '../server/validation.js'

const date = '2026-12-09'
const source = { key: 'greenhouse:sample', company: 'Sample', format: 'greenhouse' }
const posting = { id: 1, title: 'Program Lead', location: { name: 'Remote – US' }, absolute_url: 'https://example.com/job', content: 'Published duties' }
const [opening] = normalizeBoard(source, { jobs: [posting] }, date)

test('posting dates sort newest first and employer edits do not manufacture a posting date', () => {
  const dated = { ...opening, id: 'dated', posted: '2026-11-01' }
  const newer = { ...opening, id: 'new', posted: '2026-12-08' }
  const [edited] = normalizeBoard(source, { jobs: [{ ...posting, updated_at: '2026-12-09' }] }, date)
  assert.equal(edited.posted, '')
  assert.deepEqual(sortJobs([dated, edited, newer]).map(row => row.id), ['new', 'dated', opening.id])
})

test('a complete successful read can close a job and an unavailable or partial read preserves it', () => {
  assert.equal(reconcile([opening], [{ source, complete: true, items: [] }], date)[0].status, 'closed')
  assert.equal(reconcile([opening], [{ source, complete: true, items: null }], date)[0].status, 'open')
  assert.equal(reconcile([opening], [{ source, complete: false, items: [] }], date)[0].status, 'open')
})

test('new posting text clears an earlier fit decision and readiness expires without a fresh check', () => {
  const old = { ...opening, review: 'ready', rationale: 'Reviewed rationale.' }
  assert.ok(readyFor(old, date))
  assert.equal(readyFor(old, '2026-12-11'), false)
  const changed = normalizeBoard(source, { jobs: [{ ...posting, content: 'Now requires a PhD' }] }, date)
  const [result] = reconcile([old], [{ source, complete: true, items: changed }], date)
  assert.equal(result.review, 'unreviewed')
  assert.equal(result.rationale, '')
})

test('application tracking keeps rationale and computes median only from actual replies', () => {
  const record = { id: '1', jobId: '', company: 'Sample', title: 'Program Lead', stage: 'Submitted',
    appliedAt: '2026-12-02', responseAt: '', rationale: 'Relevant program delivery experience.', url: posting.absolute_url }
  const waiting = applicationRecord(record, date)
  const replied = applicationRecord({ ...record, id: '2', stage: 'Interview', responseAt: '2026-12-07' }, date)
  assert.throws(() => applicationRecord({ ...record, responseAt: '2026-12-01' }, date))
  assert.throws(() => applicationRecord({ ...record, url: 'javascript:alert(1)' }, date))
  assert.deepEqual(applicationStats([waiting, replied], date), { today: 0, waiting: 1, responseRate: 50, median: 5 })
  const workspace = { ...blankWorkspace(), fieldwork: { ...emptyDesk(), applications: [waiting, replied] } }
  assert.ok(validWorkspace(workspace))
})
