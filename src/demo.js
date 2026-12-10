import { blankWorkspace } from './model.js'

const source = {
  id: 'source-demo-1',
  title: 'Career notes · Avery Morgan',
  type: 'Notes',
  text: 'Jan 2022–Present | Operations Lead, Northline Studio\nLed the rollout of a shared intake workflow across three teams.\nBuilt a weekly reporting practice for project leads.\n\nJun 2018–Dec 2021 | Program Coordinator, Harbor Collective\nCoordinated partner onboarding and maintained a shared project calendar.\nCreated a standard handoff checklist for partner projects.',
}
const second = {
  id: 'source-demo-2', title: 'Operations project retrospective', type: 'Notes',
  text: 'Northline Studio retrospective\nFacilitated process reviews with delivery and client services teams.\nThe team discussed measuring handoff time in a future review.',
}
const candidate = [
  { id: 'claim-demo-1', title: 'Led cross-functional workflow rollout', role: 'Operations Lead · Northline Studio', dates: '2022–Present', sourceId: source.id, quote: 'Led the rollout of a shared intake workflow across three teams.', status: 'Confirmed' },
  { id: 'claim-demo-2', title: 'Built a weekly reporting practice', role: 'Operations Lead · Northline Studio', dates: '2022–Present', sourceId: source.id, quote: 'Built a weekly reporting practice for project leads.', status: 'Confirmed' },
  { id: 'claim-demo-3', title: 'Coordinated partner onboarding', role: 'Program Coordinator · Harbor Collective', dates: '2018–2021', sourceId: source.id, quote: 'Coordinated partner onboarding and maintained a shared project calendar.', status: 'Confirmed' },
  { id: 'claim-demo-4', title: 'Facilitated cross-team process reviews', role: 'Operations Lead · Northline Studio', dates: '2022–Present', sourceId: second.id, quote: 'Facilitated process reviews with delivery and client services teams.', status: 'Needs review' },
]
const base = { url: '', description: '', regions: 'Kentucky', type: 'Permanent', mode: 'Remote', stage: 'Saved', draft: '', followup: '' }
const dt = days => new Date(Date.now() - days * 86400000).toISOString()
const requirement = (id, text, ...claimIds) => ({ id, text, claimIds })

function sourcePosting(job, index) {
  const postedOn = index === 4 ? '' : dt(index === 2 ? 7 : index + 1).slice(0, 10)
  const employer = `Employer: ${job.company}`
  const arrangement = `Work arrangement: ${job.mode}`
  const geography = job.regions ? `Approved state: ${job.regions}` : ''
  const employment = `Employment: ${job.type}`
  const pay = job.min === null ? '' : `Annual US base salary: $${job.min}–$${job.max}`
  const date = postedOn ? `Posted on ${postedOn}` : ''
  return {
    ...job, primary: true, sample: true, postedOn, payPeriod: 'Annual',
    track: ['Training & business operations', 'Civic & workforce development', 'Training & business operations', 'Training & business operations', 'EdTech & curriculum'][index] || 'Training & business operations',
    description: [employer, arrangement, geography, employment, pay, date, job.description, ...job.requirements.map(item => item.text)].filter(Boolean).join('\n'),
    quotes: { employer, arrangement, geography, employment, pay, date },
  }
}

export function demoWorkspace() {
  return {
    ...blankWorkspace(), sources: [source, second], claims: candidate,
    jobs: [
      { ...base, id: 'job-demo-1', title: 'Senior Operations Manager', company: 'Everfield', min: 110000, max: 140000,
        description: 'Own the workflows that connect customer operations, delivery, and leadership. Develop reliable reporting and lead cross-functional process improvements.',
        requirements: [requirement('req-1', 'Lead cross-functional process improvements', 'claim-demo-1'), requirement('req-2', 'Develop recurring operations reporting', 'claim-demo-2')], createdAt: dt(1) },
      { ...base, id: 'job-demo-2', title: 'Program Management Lead', company: 'Relay Systems', min: null, max: null,
        description: 'Coordinate partner launch operations and drive a repeatable onboarding practice.',
        requirements: [requirement('req-3', 'Coordinate partner onboarding', 'claim-demo-3'), requirement('req-4', 'Manage program budgets')], createdAt: dt(2) },
      { ...base, id: 'job-demo-3', title: 'Director of Delivery Operations', company: 'Brightward', mode: 'Hybrid', min: 120000, max: 155000,
        requirements: [requirement('req-5', 'Standardize delivery workflows', 'claim-demo-1')], createdAt: dt(3) },
      { ...base, id: 'job-demo-4', title: 'Business Operations Lead', company: 'Cedar & Finch', min: 100000, max: 130000, stage: 'Applied',
        requirements: [requirement('req-6', 'Lead an operational rollout', 'claim-demo-1')], createdAt: dt(5) },
      { ...base, id: 'job-demo-5', title: 'Partner Operations Manager', company: 'Blueline', regions: '', min: 90000, max: 110000,
        requirements: [requirement('req-7', 'Support partner onboarding', 'claim-demo-3')], createdAt: dt(6) },
      { ...base, id: 'job-demo-6', title: 'Operations Project Lead', company: 'Daymark', min: 102000, max: 124000, stage: 'Drafting',
        requirements: [requirement('req-8', 'Lead a shared rollout across teams', 'claim-demo-1')], createdAt: dt(7) },
      { ...base, id: 'job-demo-7', title: 'Partner Enablement Lead', company: 'Fieldwell', min: 95000, max: 120000, stage: 'Interview',
        followup: dt(-2).slice(0, 10), requirements: [requirement('req-9', 'Coordinate partner onboarding', 'claim-demo-3')], createdAt: dt(8) },
      { ...base, id: 'job-demo-8', title: 'Delivery Program Manager', company: 'Orchard Works', min: 108000, max: 132000, stage: 'Closed',
        requirements: [requirement('req-10', 'Establish recurring reporting', 'claim-demo-2')], createdAt: dt(9) },
    ].map(sourcePosting),
    activity: [
      { title: 'Opportunity added', detail: 'Senior Operations Manager · Everfield', icon: 'briefcase-business', at: dt(1) },
      { title: 'Evidence confirmed', detail: 'Led cross-functional workflow rollout', icon: 'badge-check', at: dt(2) },
      { title: 'Application marked applied', detail: 'Business Operations Lead · Cedar & Finch', icon: 'send', at: dt(3) },
    ],
  }
}
