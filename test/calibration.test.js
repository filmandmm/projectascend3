import test from 'node:test'
import assert from 'node:assert/strict'
import corpus from './fixtures/calibration_corpus.json' with { type:'json' }
import { applicationStats, canonicalApplications, readyFor } from '../src/fieldwork/model.js'
import { directions, evaluateTaste, searchHistory } from '../src/fieldwork/taste.js'
import { reviewDiscovery } from '../research/discovery.js'
const day='2026-12-14'
const records=corpus.map(({slot,title,track,cohort})=>({
  company:'Example '+(slot===24?23:slot),id:String(slot),title,calibrationTrack:track,jobId:slot===23||slot===24?'':'job'+slot,
  appliedAt:cohort==='receipt'?'2026-12-07':cohort==='initial'?'2026-12-10':day,
  ...(cohort==='receipt'?{confirmations:['2026-12-09T11:00:00-05:00']}:{}),
  ...(slot===1?{unverifiedReply:day}:{}),stage:'Submitted',notes:'',responseAt:''
}))
const incoming=[...records,{...records[17],id:'extra',confirmations:[],appliedAt:day}]
function verify(rows) {
  assert.equal(rows.length,27)
  assert.equal(rows.filter(r=>r.appliedAt==='2026-12-09').length,13)
  assert.equal(applicationStats(rows,day).today,8)
  const history=searchHistory(rows)
  assert.deepEqual(directions.map(d=>history.filter(r=>r.direction===d).length),[7,9,8,3])
}
test('date drift, repeated imports and alternate order preserve canonical history',()=>{
  for(let i=0;i<incoming.length;i++){
    const rows=canonicalApplications([...incoming.slice(i),...incoming.slice(0,i),...incoming])
    verify(rows)
    assert.deepEqual(canonicalApplications(rows),rows)
  }
  assert.throws(()=>verify(incoming))
  assert.throws(()=>verify(records))
  const edited=canonicalApplications(incoming).map(r=>r.id==='1'?{...r,responseAt:day}:r)
  assert.equal(applicationStats(edited,day).median,null)
  edited[0].replyVerified=true
  assert.equal(applicationStats(edited,day).median,0)
  assert.equal(applicationStats(edited,day).responseRate,4)
})
test('a high desirability score cannot authorize an excluded job',()=>{
  const base={review:'ready',url:'https://example.org/job',checked:day,status:'open',title:'Program Lead',fit:100000}
  for(const excluded of [{title:'Client Success Manager'},{title:'SDR'},{title:'High School Teacher'},
    {title:'Sales enablement'},{title:'Clinical Operations Manager'},{title:'Attorney'},{title:'Bank Branch Manager'},
    {domain:'Insurance'},{body:'RN required'},{body:'Mandatory duties. PhD required.'},{maxBase:71000},
    {title:'Customer Success Manager',body:'Coach district teachers through implementation. Own a renewal quota.'}]){
    const check=fn=>assert.equal(fn({...base,...excluded},day),false)
    check(readyFor)
    assert.throws(()=>check(job=>job.fit>0))
  }
  for(const job of [
    {title:'Client Success Manager',body:'Coach educators through adoption and implementation.'},
    {title:'Product Support Specialist',body:'Reproduce errors on a learning platform.'},
    {title:'Instructional Designer',domain:'Banking & lending',body:'Create academy courses for new analysts.'},
    {title:'People and Culture Partner',body:'Lead workforce development and mentor staff.'}
  ])assert.equal(evaluateTaste(job).reasons.length,0,job.title)
})
test('blocked and malicious sources cannot erase employer coverage or manufacture duplicates',()=>{
  const job={company:'Institute',title:'Learning Designer',url:'https://example.org/job/8',id:'8',status:'open'}
  const boards=[{company:'Offline',read:0,expected:1,rows:[]},{company:'Public',read:1,expected:1,rows:[job,job,{...job,url:'javascript:alert(1)'}]}]
  const result=reviewDiscovery(boards,[job],day,[{name:'Offline',company:'Other',title:'Program Lead'}])
  const check=r=>assert.deepEqual([r.leads.length,r.coverage[1].matched,job.discovery.length],[1,1,1])
  check(result)
  assert.throws(()=>check({...result,leads:[]}))
})

import validation from './fixtures/validation.json' with { type:'json' }
import { screenLead } from '../research/discovery.js'
test('public board review decisions separate faculty training from territory sales',()=>{
  for (const row of validation) {
    const decision = screenLead({...row,description:row.body})
    assert.equal(decision.retain, row.label !== 'exclude', row.title)
  }
})
