import { blankWorkspace, stages, workModes, employmentTypes } from '../src/model.js'
import { factFields } from '../src/policy.js'
import { canonicalApplications, safeLink, validDate, stages as deskStages } from '../src/fieldwork/model.js'

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, limit = 500) => typeof value === 'string' && value.length <= limit
const maybe = (value, validate) => value === undefined || validate(value)
const fields = (value, names, limit) => names.every(name => text(value[name], limit))
const entries = (value, maximum, validate) => object(value) && Object.entries(value).length <= maximum &&
  Object.entries(value).every(([key, entry]) => text(key, 180) && validate(entry))
const items = (value, maximum, validate) => Array.isArray(value) && value.length <= maximum && value.every(validate)
const money = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000000
const when = value => text(value, 40) && Number.isFinite(Date.parse(value))
const unique = values => new Set(values.map(item => item.id)).size === values.length

const validRequirement = item => object(item) && fields(item, ['id', 'text'], 5000) &&
  items(item.claimIds, 1000, id => text(id, 180))
const validJob = item => object(item) && fields(item, ['id', 'title', 'company', 'regions']) &&
  text(item.url, 1500) && text(item.description, 40000) && text(item.draft, 20000) &&
  (item.min === null || money(item.min)) && (item.max === null || money(item.max)) &&
  ['', ...workModes].includes(item.mode) && ['', ...employmentTypes].includes(item.type) &&
  stages.includes(item.stage) && (item.followup === '' || when(item.followup)) && when(item.createdAt) &&
  items(item.requirements, 1000, validRequirement) && unique(item.requirements) &&
  maybe(item.quotes, quotes => object(quotes) && Object.keys(factFields).every(key => maybe(quotes[key], value => text(value, 700)))) &&
  ['excludedRegions', 'payPeriod', 'track', 'effort', 'hiringUnit', 'domain', 'requiredCredential', 'locationNote', 'boardId']
    .every(key => maybe(item[key], text)) &&
  maybe(item.postedOn, value => value === '' || when(value)) &&
  ['primary', 'sample', 'exhaustiveRegions'].every(key => maybe(item[key], value => typeof value === 'boolean'))

const validDeskApplication = row => object(row) && fields(row, ['id', 'title', 'company'], 200) && text(row.jobId, 1505) &&
  row.id.length > 0 && row.title.length > 0 && row.company.length > 0 && deskStages.includes(row.stage) &&
  (row.appliedAt === '' || validDate(row.appliedAt)) && (row.responseAt === '' || (validDate(row.responseAt) && (!row.appliedAt || row.responseAt >= row.appliedAt))) &&
  text(row.url, 1500) && (!row.url || safeLink(row.url)) && text(row.rationale, 2000) && row.rationale.length > 0 && text(row.notes, 3000) &&
  maybe(row.payDisclosed,v=>typeof v==='boolean') &&
  maybe(row.calibrationTrack, v => ['A','B','C','D'].includes(v)) &&
  maybe(row.replyVerified, flag => typeof flag === 'boolean') && maybe(row.unverifiedReply, validDate) && maybe(row.loggedDates, dates => items(dates, 100, validDate)) &&
  maybe(row.confirmations, dates => items(dates, 100, d => text(d, 40) && validDate(d.slice(0,10)) && when(d)))

const validSignal = item => object(item) && text(item.company, 200) && text(item.note, 800) &&
  maybe(item.track, track => text(track, 100)) && maybe(item.jobId, id => text(id, 300))
const validFeedback = item => object(item) && text(item.jobId, 300) && text(item.track, 100) &&
  ['applied', 'saved', 'passed', 'rejected'].includes(item.action) && text(item.reason, 600) && when(item.at)

const validDesk = value => object(value) &&
  ['leadSaved','leadDismissed'].every(k=>maybe(value[k],v=>items(v,10000,id=>text(id,1505)))) && items(value.applications, 5000, validDeskApplication) && unique(value.applications) &&
  items(value.saved, 10000, item => text(item, 300)) && items(value.dismissed, 10000, item => text(item, 300)) &&
  maybe(value.signals, value => items(value, 1000, validSignal)) && maybe(value.feedback, value => items(value, 15000, validFeedback)) &&
  maybe(value.weeklyTarget,v=>Number.isInteger(v)&&v>0&&v<=700) &&
  Number.isSafeInteger(value.dailyTarget) && value.dailyTarget >= 1 && value.dailyTarget <= 100 && text(value.privateGuidance, 5000)

export function validWorkspace(state) {
  if (!object(state) || !object(state.preferences)) return false
  const prefs = state.preferences
  return maybe(state.fieldwork, validDesk) && money(prefs.floor) && maybe(prefs.publicFloor, money) && text(prefs.region, 100) &&
    ['remoteOnly', 'permanentOnly'].every(key => typeof prefs[key] === 'boolean') &&
    items(state.jobs, 10000, validJob) && unique(state.jobs) &&
    items(state.sources, 500, item => object(item) && fields(item, ['id', 'type', 'title']) && text(item.text, 100000)) && unique(state.sources) &&
    items(state.claims, 10000, item => object(item) && fields(item, ['id', 'title', 'role', 'dates', 'sourceId']) &&
      text(item.quote, 3000) && ['Confirmed', 'Needs review'].includes(item.status)) && unique(state.claims) &&
    items(state.activity, 80, item => object(item) && fields(item, ['title', 'detail', 'icon'], 1000) && when(item.at)) &&
    maybe(state.labels, value => entries(value, 10000, item => object(item) &&
      ['Would apply', 'Would not apply'].includes(item.decision) && text(item.reason, 500) && when(item.at))) &&
    maybe(state.boards, value => entries(value, 1000, item => object(item) &&
      text(item.name, 180) && Number.isSafeInteger(item.count) && item.count >= 0 && when(item.at)))
}

export function restoreWorkspace(state) {
  if (!validWorkspace(state)) throw new Error('Choose a valid Workprint workspace JSON export.')
  state = structuredClone(state)
  if (state.fieldwork) {
    state.fieldwork.applications = canonicalApplications(state.fieldwork.applications)
    if (!validWorkspace(state)) throw new Error('Conflicting application evidence.')
  }
  return { ...blankWorkspace(), ...state }
}
