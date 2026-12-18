import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { localDate, openFor, readyFor, safeLink, validDate } from '../src/fieldwork/model.js'

const required = ['id', 'title', 'company', 'track', 'source']
const statuses = new Set(['open', 'closed', 'excluded'])

export function createCatalog(snapshot, filename = ':memory:') {
  if (!snapshot || !Array.isArray(snapshot.jobs) || !Array.isArray(snapshot.coverage)) throw new Error('Invalid employer research snapshot.')
  const discoveryLeads = (snapshot.discoveryLeads || []).filter(l=>l && safeLink(l.url) && ['name','title','company'].every(k=>typeof l[k]==='string' && l[k]))
    .map(({name,title,company,track,fit,url,location,posted,checked,reason,dutyEvidence})=>({
      name,title,company,track:track||'Other',fit:Number(fit)||0,url,location,posted:validDate(posted)?posted:'',checked,reason,dutyEvidence,lead:true
    }))
  if(snapshot.coverage.some(s=>!s || typeof s.company!=='string'|| !['ok','partial','unavailable'].includes(s.status))) throw Error('Invalid coverage')
  const db = new DatabaseSync(filename)
  db.exec(`
    CREATE TABLE jobs (
      id TEXT PRIMARY KEY, company TEXT NOT NULL, title TEXT NOT NULL, track TEXT NOT NULL,
      source TEXT NOT NULL, status TEXT NOT NULL, review TEXT NOT NULL, checked TEXT NOT NULL,
      posted TEXT, url TEXT NOT NULL, payload TEXT NOT NULL
    ) STRICT;
    CREATE INDEX jobs_status_posted ON jobs(status, posted DESC, company);
    CREATE INDEX jobs_track_status ON jobs(track, status, posted DESC);
    CREATE INDEX jobs_source ON jobs(source, status);
    CREATE VIRTUAL TABLE job_search USING fts5(id UNINDEXED, title, company, track, location);
    CREATE TABLE research_run (checked_at TEXT, sources_json TEXT NOT NULL) STRICT;
  `)
  try {
    db.exec('BEGIN')
    const row = db.prepare('INSERT INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const index = db.prepare('INSERT INTO job_search VALUES (?, ?, ?, ?, ?)')
    for (const job of snapshot.jobs) {
      if (!job || !required.every(key => typeof job[key] === 'string' && job[key].trim()) ||
          ['requirements','checks'].some(k=>job[k]!=null && (!Array.isArray(job[k]) || !job[k].every(v=>typeof v==='string'))) ||
          ['domain','sector','employment','location','unit'].some(k=>job[k]!=null && typeof job[k]!=='string') ||
          !statuses.has(job.status) || !safeLink(job.url) || !validDate(job.checked)) {
        throw new Error('Employer research snapshot contains an invalid posting.')
      }
      row.run(job.id, job.company, job.title, job.track, job.source, job.status,
        job.review || 'unreviewed', job.checked, validDate(job.posted) ? job.posted : null, job.url, JSON.stringify(job))
      index.run(job.id, job.title, job.company, job.track, job.location || '')
    }
    db.prepare('INSERT INTO research_run VALUES (?, ?)').run(snapshot.checkedAt || null, JSON.stringify(snapshot.coverage))
    db.exec('COMMIT')
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    db.close()
    throw error
  }

  return {
    search({ query = '', track = '', review = '', page = 1, pageSize = 50, today = localDate() } = {}) {
      const tokens = String(query).normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) || []
      const text = tokens.map(token => '"' + token.slice(0, 50) + '"*').join(' AND ')
      const conditions = ["jobs.status = 'open'"]
      const values = []
      if (text) { conditions.push('job_search MATCH ?'); values.push(text) }
      if (track) { conditions.push('jobs.track = ?'); values.push(track) }
      if (review && review !== 'ready') { conditions.push('jobs.review = ?'); values.push(review) }
      const found = db.prepare(`
        SELECT jobs.payload FROM jobs ${text ? 'JOIN job_search ON job_search.id = jobs.id' : ''}
        WHERE ${conditions.join(' AND ')}
        ORDER BY jobs.posted IS NULL, jobs.posted DESC, jobs.company COLLATE NOCASE, jobs.title COLLATE NOCASE, jobs.id
      `).all(...values).map(row => JSON.parse(row.payload))
      const active = found.filter(job => openFor(job, today) && (review !== 'ready' || readyFor(job, today)))
      const size = Number.isSafeInteger(pageSize) ? Math.min(500, Math.max(1, pageSize)) : 50
      const position = Number.isSafeInteger(page) ? Math.max(0, page - 1) : 0
      return { total: active.length, jobs: active.slice(position * size, (position + 1) * size) }
    },
    snapshot(today = localDate()) {
      const rows = db.prepare('SELECT payload FROM jobs ORDER BY posted IS NULL, posted DESC, company COLLATE NOCASE, title COLLATE NOCASE, id').all().map(row => JSON.parse(row.payload))
      const run = db.prepare('SELECT checked_at AS checkedAt, sources_json AS coverage FROM research_run').get()
      return {
        checkedAt: run.checkedAt,
        coverage: JSON.parse(run.coverage), discoveryLeads,
        staleJobs: rows.filter(j=>j.status==='open' && j.checked<today && (!j.closing || j.closing>=today) && !openFor(j,today)),
        jobs: rows.filter(job => openFor(job, today)),
        counts: {
          total: rows.length,
          active: rows.filter(job => openFor(job, today)).length,
          ready: rows.filter(job => readyFor(job, today)).length,
          closed: rows.filter(job => job.status === 'closed').length,
          excluded: rows.filter(job => job.status === 'excluded').length,
          stale: rows.filter(job => job.status === 'open' && !openFor(job, today)).length,
        },
      }
    },
    close() { db.close() },
  }
}

export function loadCatalog(url = new URL('../research/results.json', import.meta.url)) {
  return createCatalog(JSON.parse(readFileSync(url, 'utf8')))
}
