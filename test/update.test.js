import test from 'node:test'
import assert from 'node:assert/strict'
import * as collector from '../research/collect.js'
import { payEvidence } from '../research/evidence.js'
import { evaluateTaste } from '../src/fieldwork/taste.js'
import { readyFor, canonicalApplications, emptyDesk } from '../src/fieldwork/model.js'
import { blankWorkspace } from '../src/model.js'
import { restoreWorkspace } from '../server/validation.js'
import { createCatalog } from '../server/catalog.js'
import { catalogFeed } from '../server/catalog-feed.js'
import * as http from '../server/http.js'

const date='2026-12-17'
const source={key:'example',format:'greenhouse',company:'College',sector:'Kentucky public',domain:'Education',url:'https://example.com'}
const row={id:1,title:'Program Manager',location:'Remote',absolute_url:source.url,employmentType:'Full time',department:'Programs',content:'Base salary: $74,000'}
const normalize=content=>collector.normalizeBoard(source,{jobs:[{...row,content}]},date)[0]
test('base and hourly ceilings follow sector through normalization and readiness',()=>{
  const j=normalize(row.content)
  assert.deepEqual([j.domain,j.sector,j.unit,j.employment],['Education','Kentucky public','Programs','Full time'])
  for(const v of [j,normalize('$35 per hour'),normalize('$32–$36/hr')]){
    assert.equal(v.status,'excluded')
    assert.equal(readyFor({...v,status:'open',review:'ready'},date),false)
  }
})
test('single salary evidence excludes bonuses and variable amounts',()=>{
  assert.equal(payEvidence(['Annual base salary is $85k.']).max,85000)
  for(const s of ['OTE','variable','bonus'])assert.equal(payEvidence(['Salary: $95,000 '+s]),null)
})
test('resolve lists independently of popular states and preserve territories',()=>{
  for(const list of ['Ohio, Idaho and Utah','IN, IL, OH']){
    assert.ok(evaluateTaste({body:'Approved remote work states: '+list}).reasons.length)
    assert.equal(evaluateTaste({body:'Approved remote work states: '+list+', KY'}).reasons.length,0)
  }
})
test('Eastern receipt order and immutable restore',()=>{
  const confirmations=['2026-12-10T00:10:00+03:00','2026-12-09T23:45:00-08:00']
  const row={id:'a',title:'Lead',company:'A',stage:'Submitted',jobId:'',appliedAt:date,responseAt:'',url:'',notes:'',rationale:'Yes',confirmations}
  const state={...blankWorkspace(),fieldwork:{...emptyDesk(),applications:[row]}}
  const fresh=restoreWorkspace(state)
  assert.notEqual(fresh.fieldwork,state.fieldwork)
  assert.equal(state.fieldwork.applications[0].appliedAt,date)
  assert.equal(fresh.fieldwork.applications[0].confirmations[0],confirmations[0])
  assert.equal(canonicalApplications([row])[0].appliedAt,'2026-12-09')
})
test('quarantine mass closure and require healthy majority',()=>{
  const jobs=Array.from({length:10},(_,id)=>({...normalize(''),id:String(id)}))
  assert.equal(collector.reconcile(jobs,[{source,complete:true,items:[]}],date).filter(j=>j.status==='open').length,10)
  assert.equal(collector.quorum([{items:[]},{items:null},{items:null}]),false)
})
test('malformed providers isolated, bounded tenant concurrency',async()=>{
  let active=0,peak=0
  const results=await collector.collectGroups([{url:'bad'},...Array(5).fill(source)],async s=>{
    peak=Math.max(peak,++active)
    await new Promise(r=>setTimeout(r,10)); active--
    return {source:s,items:[]}
  })
  assert.equal(results.length,6)
  assert.ok(peak>=2&&peak<=3)
  assert.ok(results.some(r=>!r.items))
})
const snapshot={checkedAt:date,coverage:[],jobs:[normalize('')],discoveryLeads:[{company:'A',title:'Program Lead',name:'B',url:source.url}]}
test('separate stale listings and safe unverified discovery leads',()=>{
  const db=createCatalog(snapshot)
  try{
    const data=db.snapshot('2026-12-21')
    assert.equal(data.discoveryLeads.length,1)
    assert.equal(data.staleJobs.length,1)
    assert.equal(data.jobs.length,0)
  }finally{db.close()}
})
test('background polling never waits, revalidates and reports failure',async()=>{
  let release,headers,tick=0
  const feed=catalogFeed({initial:createCatalog(snapshot),now:()=>tick,fetcher:async(_,opts)=>{
    if(!tick)return Response.json({...snapshot,checkedAt:'2026-12-18'},{headers:{etag:'"v1"'}})
    headers=opts.headers
    return new Promise(resolve=>{release=resolve})
  }})
  try{
    await feed.snapshot()
    tick+=181000
    const cached=await Promise.race([Promise.all([feed.snapshot(),feed.search({})]),new Promise(r=>setTimeout(r,200))])
    assert.equal(cached?.[0].checkedAt,'2026-12-18')
    assert.equal(cached[0].feedHealth.refreshing,true)
    let pending=feed.refresh()
    assert.equal(headers['If-None-Match'],'"v1"')
    release(new Response(null,{status:304}));await pending
    assert.equal((await feed.snapshot()).feedHealth.lastStatus,304)
    pending=feed.refresh();release(new Response('',{status:503}));await pending
    assert.ok((await feed.snapshot()).feedHealth.lastError)
  }finally{feed.close()}
})
test('single trusted hop ignores spoofed prefix',()=>{
  const req={socket:{remoteAddress:'127.0.0.1'},headers:{'x-forwarded-for':'bad, 192.0.2.5'}}
  assert.equal(http.clientIP(req,false),'127.0.0.1')
  assert.equal(http.clientIP(req,true),'192.0.2.5')
})

import { mergeChanges, localRecord, unpack } from '../src/fieldwork/workspace.js'
import { applicationStats } from '../src/fieldwork/model.js'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'

test('5,000 unique applications survive full export and restore with preferences and lead bookmarks',()=>{
  const desk=emptyDesk()
  desk.applications=Array.from({length:5000},(_,n)=>({id:String(n),company:'Example',title:'Job '+n,stage:'Submitted',appliedAt:'',responseAt:'',notes:'',rationale:'Teaching',url:'',jobId:''}))
  desk.leadSaved=['lead:a']
  const state={...blankWorkspace(),fieldwork:desk}
  assert.deepEqual(restoreWorkspace(JSON.parse(JSON.stringify(state))),state)
  desk.leadDismissed=[{}]
  assert.throws(()=>restoreWorkspace(state))
})
test('conflicting fields stay explicit and remote-only changes survive',()=>{
  const base=unpack({}),mine=unpack({}),latest=unpack({})
  mine.fieldwork.saved=['a']
  latest.fieldwork.privateGuidance='other tab'
  const {merged,conflicts}=mergeChanges(base,mine,latest)
  assert.deepEqual(conflicts,[])
  assert.equal(merged.fieldwork.privateGuidance,'other tab')
  assert.deepEqual(merged.fieldwork.saved,['a'])
  latest.fieldwork.saved=['b']
  assert.deepEqual(mergeChanges(base,mine,latest).conflicts,['saved'])
})
test('a failed local read preserves the damaged string and never erases on quota failure',()=>{
  const store=new Map([['desk','{bad']])
  const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
  const {recovery}=localRecord(storage,'desk')
  assert.equal(store.get(recovery),'{bad')
  store.set('desk','{oops')
  assert.throws(()=>localRecord({...storage,setItem:()=>{throw Error('quota')}},'desk'))
  assert.equal(store.get('desk'),'{oops')
})
test('unconfirmed imported event is excluded from verified metrics',()=>{
  const row={responseAt:date,appliedAt:date,stage:'Submitted'}
  assert.equal(applicationStats([row]).responseRate,0)
  assert.equal(applicationStats([{...row,replyVerified:true}]).median,0)
})
test('proxy HTML produces a retryable error',async t=>{
  globalThis.document={querySelector:()=>null}
  t.after(()=>delete globalThis.document)
  t.mock.method(globalThis,'fetch',async()=>new Response('<html>',{status:503}))
  const {request}=await import('../src/hosted.js')
  await assert.rejects(request('catalog'),e=>e.status===503&&/retry/i.test(e.message))
})
test('health reports storage outage and disk HTTPS activates the configured feed',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'fieldwork-probe-'))
  let queries=0
  const connection={query:async sql=>{
    queries++
    if(sql.startsWith('SELECT 1')) throw Error('offline')
    return {rows:[{value:'test salt'}],rowCount:1}
  },close:async()=>{}}
  const app=await http.createWorkprintServer({origin:'https://example.org',connection,directory:dir,password:randomUUID(),webRoot:'.',catalogUrl:'data:application/json,{}'})
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  try{
    const url='http://127.0.0.1:'+app.address().port
    const before=queries
    assert.equal((await fetch(url+'/healthz')).status,200)
    assert.equal(queries,before)
    assert.equal((await fetch(url+'/api/health')).status,401)
    const r=await fetch(url+'/api/health',{headers:{cookie:'__Host-workprint='+ 'a'.repeat(43)}})
    assert.equal(r.status,503)
    assert.equal((await r.json()).status,'storage unavailable')
    assert.equal((await (await fetch(url+'/status')).json()).feedHealth.enabled,true)
  }finally{app.close();rmSync(dir,{recursive:true,force:true})}
})

test('nested provider metadata is normalized before screening',()=>{
  const [job]=collector.normalizeBoard(source,{jobs:[{...row,department:{label:'Programs'},employmentType:{name:'Part-time'}}]},date)
  assert.equal(job.unit,'Programs')
  assert.equal(job.employment,'Part-time')
  assert.equal(job.status,'excluded')
})
test('remote location lists are independent of territory copy',()=>{
  const location='Remote (OH, IN, IL)'
  assert.ok(evaluateTaste({location,body:'Serve Kentucky schools.'}).reasons.length)
  assert.equal(evaluateTaste({location:'Remote (OH, IN, IL, KY)'}).reasons.length,0)
  assert.equal(evaluateTaste({location:'Remote',body:'Serve OH, IN, IL.'}).reasons.length,0)
})
test('collection starts all three readers before any resolve',async()=>{
  const started=[]
  const gate=Promise.withResolvers()
  const readers=['employer','specialist','discovery'].map(key=>async()=>{started.push(key);await gate.promise;return key})
  const result=collector.collectInputs(...readers)
  await Promise.resolve()
  gate.resolve()
  assert.deepEqual(started,['employer','specialist','discovery'])
  assert.deepEqual(await result,started)
})
test('reapplying an application draft preserves remote notes, other rows and bookmarks',()=>{
  const row={id:'a',company:'Example',title:'Job',stage:'Submitted',appliedAt:date,responseAt:'',notes:'',rationale:'Teaching',url:'',jobId:''}
  const base=unpack({fieldwork:{applications:[row]}})
  const mine=structuredClone(base),latest=structuredClone(base)
  mine.fieldwork.applications[0].stage='Interview'
  latest.fieldwork.applications[0].notes='new note'
  latest.fieldwork.applications.push({...row,id:'b',title:'Second'})
  const rebased=mergeChanges(base,mine,latest)
  assert.deepEqual(rebased.conflicts,[])
  latest.fieldwork.applications[0].stage='Declined'
  mine.fieldwork.saved=['one']
  latest.fieldwork.saved=['two']
  const {merged,conflicts}=mergeChanges(base,mine,latest)
  assert.ok(conflicts.includes('applications'))
  assert.equal(merged.fieldwork.applications.length,2)
  assert.equal(merged.fieldwork.applications.find(r=>r.id==='a').notes,'new note')
  assert.equal(merged.fieldwork.applications.find(r=>r.id==='a').stage,'Interview')
  assert.deepEqual(merged.fieldwork.saved.sort(),['one','two'])
})

test('explanation keeps hard gates and ranking separate from hypothetical evidence',async()=>{
  const {explainTaste}=await import('../src/fieldwork/taste.js')
  const job=Object.freeze({sector:'Kentucky public',salaryQuote:'Annual base salary is $74,000.',location:'Remote (OH, IN, IL)',title:'Curriculum Designer'})
  const result=explainTaste(job,10)
  assert.equal(result.margin,-1000)
  assert.equal(result.affinityDelta,10)
  assert.equal(result.fit,0)
  assert.equal(result.rules.find(r=>r.label.startsWith('Published')).quote,job.salaryQuote)
  assert.deepEqual(result.reasons,explainTaste(job,0,{kentucky:true,pay:85000}).reasons)
  const unknown={location:'Remote',title:'Curriculum Designer'}
  assert.equal(explainTaste(unknown,0,{kentucky:true,pay:85000}).margin,13000)
  assert.equal(explainTaste(unknown).margin,null)
  assert.ok(explainTaste(unknown).rules.some(r=>r.status==='Verify'))
})

test('a date alone never verifies an employer reply',async()=>{
  const {applicationRecord}=await import('../src/fieldwork/model.js')
  const item=applicationRecord({id:'event',company:'Example',title:'Designer',rationale:'Curriculum',stage:'Submitted',responseAt:date},date)
  assert.equal(applicationStats([item],date).responseRate,0)
  assert.equal(canonicalApplications([item])[0].unverifiedReply,date)
})
