import test from 'node:test'
import assert from 'node:assert/strict'
import { applicationRecord, applicationStats, emptyDesk, readyFor, sortJobs } from '../src/fieldwork/model.js'
import { applicationRows, normalizeBoard, reconcile } from '../research/collect.js'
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

test('unseen roles generalize from work and evidence across adjacent sectors', async () => {
  const { evaluateTaste } = await import('../src/fieldwork/taste.js')
  const cases = [
    [{ title: 'Regional Professional Learning Consultant, Michigan', body: 'Support district adoption in your territory.' }, false, /territory/],
    [{ title: 'Academy Instructional Designer', body: 'Create curriculum and training for regulatory teams.' }, false, /Confirm base pay/],
    [{ title: 'Licensing Operations Lead', domain: 'Banking & lending' }, true],
    [{ title: 'Learning Designer', unit: 'School of Nursing' }, true],
    [{ title: 'Project Delivery Manager', domain: 'Creative agency' }, false],
    [{ title: 'Project Delivery Manager', domain: 'Clinical healthcare' }, true],
    [{ title: 'Workforce Development Partner', body: 'Develop training and support workforce programs.' }, false],
    [{ title: 'HR Business Partner', body: 'Develop training and support workforce programs.' }, true],
    [{ title: 'Operations Program Manager', location: 'Lexington, KY', body: '100% on-site' }, false],
    [{ title: 'Operations Program Manager', location: 'Boston, MA', body: '100% on-site' }, true],
    [{ title: 'Educator Training Lead', maxBase: 71000 }, true],
    [{ title: 'School Operations Lead', location: 'US - FL - Remote' }, true],
    [{ title: 'School Operations Lead', location: 'US - FL - Remote; US - KY - Remote' }, false],
    [{ title: 'Program Operations Lead', location: 'Remote - Dallas; Remote - FL' }, true],
    [{ title: 'Program Operations Lead', location: 'Remote - US; Remote - FL' }, false],
  ]
  for (const [job, excluded, unknown] of cases) {
    const result = evaluateTaste(job)
    assert.equal(Boolean(result.reasons.length), excluded, job.title)
    if (unknown) assert.match(result.questions.join(' '), unknown)
  }
})

test('repeated actions adjust exploration weight without multiplying repeated clicks', async () => {
  const { learnedAffinities } = await import('../src/fieldwork/taste.js')
  const learning = learnedAffinities([
    { jobId: '1', track: 'Learning', action: 'saved' },
    { jobId: '1', track: 'Learning', action: 'applied' },
    { jobId: '2', track: 'Learning', action: 'applied' },
    { jobId: '3', track: 'Operations', action: 'rejected' },
  ])
  assert.deepEqual(learning.get('Learning'), { count: 2, score: 4 / 3 })
  assert.equal(learning.get('Operations').score, -.75)
})

test('catalog search independently filters by evidence age and review status', async () => {
  const { createCatalog } = await import('../server/catalog.js')
  const db = createCatalog({
    checkedAt: '2026-12-09T18:02:00Z', coverage: [],
    jobs: [
      { ...opening, id: 'ready', title: 'Curriculum Learning Lead', review: 'ready', posted: date },
      { ...opening, id: 'draft', title: 'Learning Program Manager' },
      { ...opening, id: 'stale', title: 'Learning Lead', review: 'ready', checked: '2026-12-01' },
    ],
  })
  try {
    assert.equal(db.search({ query: 'learn', today: date, pageSize: 1 }).total, 2)
    assert.equal(db.search({ query: 'learn', review: 'ready', today: date }).jobs[0].id, 'ready')
    assert.equal(db.search({ query: '" OR *', today: date }).total, 0)
    assert.deepEqual(db.snapshot(date).counts, { total: 3, active: 2, ready: 1, closed: 0, excluded: 0, stale: 1 })
  } finally {
    db.close()
  }
})

test('salary evidence ignores OTE and preserves an explicit base-pay quote', async () => {
  const { extractEvidence } = await import('../research/evidence.js')
  const posting = extractEvidence('<p>On-target total salary range $60,000–$160,000.</p><p>Base salary range is $75k–$112k.</p>')
  assert.equal(posting.salary.min, 75000)
  assert.equal(posting.salary.max, 112000)
  assert.match(posting.salary.quote, /Base salary/)
  assert.equal(extractEvidence('<p>The typical annual base salary range, combined with variable pay, results in total targeted earnings of $90,000–$100,000.</p>').salary, null)
  assert.equal(extractEvidence('<p>The starting salary for this position ranges from $80,000 - $88,000 per year. Total compensation includes benefits.</p>').salary.max, 88000)
  assert.equal(extractEvidence('<p>The salary range for this role is 62,000&amp;ndash;67,000.</p>').salary.max, 67000)
})

test('a newer validated remote snapshot refreshes the search without a redeploy', async () => {
  const { createCatalog } = await import('../server/catalog.js')
  const { catalogFeed } = await import('../server/catalog-feed.js')
  const start = { checkedAt: '2026-12-09T17:00:00Z', coverage: [], jobs: [{ ...opening, checked: '2026-12-09' }] }
  let replacement = { ...start, checkedAt: '2026-12-09T18:00:00Z', jobs: [{ ...opening, checked: '2026-12-09', title: 'Career Program Coordinator' }] }
  let tick = 0
  const feed = catalogFeed({
    initial: createCatalog(start), url: 'https://fieldwork.example/results.json',
    fetcher: async () => Response.json(replacement), now: () => tick,
  })
  try {
    assert.equal((await feed.snapshot()).checkedAt,start.checkedAt)
    await feed.refresh()
    assert.equal((await feed.snapshot()).checkedAt, replacement.checkedAt)
    replacement = { ...start, checkedAt: '2026-12-10T00:00:00Z', jobs: ['bad record'] }
    tick += 11 * 60 * 1000
    await feed.refresh()
    assert.ok((await feed.snapshot()).feedHealth.lastError)
    assert.equal((await feed.snapshot()).checkedAt, '2026-12-09T18:00:00Z')
  } finally {
    feed.close()
  }
})

test('an explicit remote state list differs from a territory and from a US-open application form', async () => {
  const { evaluateTaste } = await import('../src/fieldwork/taste.js')
  const noKentucky = { title: 'Program Manager', body: 'We have fully remote options if you reside in one of the following states: California, Alabama, Georgia, Florida, Texas.' }
  assert.match(evaluateTaste(noKentucky).reasons.join(' '), /required state list/)
  assert.equal(evaluateTaste({ ...noKentucky, body: noKentucky.body.replace('Texas.', 'Texas, Kentucky.') }).reasons.length, 0)
  assert.equal(evaluateTaste({ title: 'Regional Curriculum Lead', body: 'Territory is California, Alabama, Florida, and Texas.' }).reasons.length, 0)
})

test('interest pools cannot appear as active jobs even with a working application form', () => {
  const [pool] = normalizeBoard(source, { jobs: [{ ...posting,
    content: 'As soon as we have a similar opening that fits your skill set, we will reach out.',
  }] }, date)
  assert.equal(pool.status, 'excluded')
  assert.equal(pool.relevant, false)
})

test('JazzHR requires a matching live form and explicitly US remote full-time terms', () => {
  const url = 'https://example.org/apply/abc/Role'
  const source = { format: 'jazzhr', url }
  const job = { '@type': 'JobPosting', title: 'Role', url, description: 'Manage programs',
    jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { name: 'US' }, employmentType: 'FULL_TIME' }
  const markup = () => '<script type="application/ld+json">' + JSON.stringify(job) + '</script>'
  const form = '<form id="form_submit_new_resume">'
  assert.equal(applicationRows(source, markup() + form)[0].id, 'abc')
  assert.throws(() => applicationRows(source, markup()))
  job.employmentType = 'PART_TIME'
  assert.deepEqual(applicationRows(source, markup() + form), [])
  assert.deepEqual(applicationRows(source, 'Position has been filled'), [])
})

test('Rippling distinguishes a closed application from a failed page load', () => {
  const source = { format: 'rippling', url: 'https://example.org/jobs/abc' }
  const jobPost = { uuid: 'abc', name: 'Event Planner', activeJobApplication: {},
    workLocations: ['Remote (United States)'], employmentType: { label: 'SALARIED_FT' }, description: { role: 'Plan events' } }
  const page = () => '<script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({ props: { pageProps: { apiData: { jobPost } } } }) + '</script>'
  assert.equal(applicationRows(source, page() + '<button data-disabled="false" data-testid="Apply now">')[0].title, 'Event Planner')
  assert.throws(() => applicationRows(source, page()))
  jobPost.activeJobApplication = null
  assert.deepEqual(applicationRows(source, page()), [])
  assert.throws(() => applicationRows(source, 'Unavailable'))
})

test('a short salary label followed by a compact range still enforces the pay floor', () => {
  const [job] = normalizeBoard(source, { jobs: [{ ...posting, content: '<strong>Salary:</strong> $55K-70K' }] }, date)
  assert.equal(job.status, 'excluded')
  assert.equal(job.pay, '$55,000–$70,000')
})

test('application history distinguishes delivery from customer success and duplicate receipts', async () => {
  const { searchHistory, outsideSearch } = await import('../src/fieldwork/taste.js')
  const row = { company: 'District', title: 'Solution Architect', jobId: 'one' }
  const history = searchHistory([row, { ...row, appliedAt: '2026-12-14' },
    { company: 'Other', title: 'Customer Success Manager, Implementation' },
    { company: 'Other', title: 'Position unknown' }, { company: 'Training', title: 'Customer Education Manager' }])
  assert.deepEqual(history.map(item => item.direction.track), ['Learning technology', 'Learning & curriculum'])
  for (const title of ['CSM', 'Product Support Specialist', 'Client Success Manager', 'RevOps Lead', 'People and Culture Business Partner', 'Sales Enablement Manager']) assert.ok(outsideSearch(title))
  assert.ok(outsideSearch('Program Manager', 'PhD required.'))
  assert.equal(outsideSearch('School District Partnership Lead', 'PhD preferred.'), '')
  assert.equal(outsideSearch('Implementation Lead', 'Degree in computer science or equivalent experience required.'), '')
})

test('snapshot and paged search keep unknown posting dates last', async () => {
  const { createCatalog } = await import('../server/catalog.js')
  const jobs = ['', '2026-12-07', '2026-12-09'].map((posted, i) => ({ ...opening, id: String(i), posted, source: source.key, track: 'Programs' }))
  const catalog = createCatalog({ jobs, coverage: [] })
  try {
    const expected = ['2026-12-09', '2026-12-07', '']
    assert.deepEqual(catalog.snapshot(date).jobs.map(item => item.posted), expected)
    assert.deepEqual([1, 2, 3].map(page => catalog.search({ today: date, pageSize: 1, page }).jobs[0].posted), expected)
  } finally { catalog.close() }
})
