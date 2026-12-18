import {esc, action, day, field} from './ui.js'
import {decision, applicationStats, daysBetween, localDate, stages, safeLink} from './model.js'
import {directionFor, directions, evaluateTaste, explainTaste} from './taste.js'
import {payEvidence} from '../../research/evidence.js'

const options = (pairs,current)=>pairs.map(([key,label])=>`<option value="${esc(key)}" ${key===current?'selected':''}>${esc(label)}</option>`).join('')
export function select(name,label,pairs,current,id=''){
  return `<label class="field"><span>${esc(label)}</span><select name="${name}" data-id="${esc(id)}">${options(pairs,current)}</select></label>`
}
export function trace(job,delta=0,preview=null) {
  const result=explainTaste(job,delta,preview||{})
  const {reasons,questions,ceiling,floor,dutyScore,fit,affinities}=result
  const money=n=>'$'+n.toLocaleString('en-US')
  const basis=[preview?.kentucky?'Assumed KY eligibility':'',job.location,result.stateQuote].filter(Boolean).join(' · ')
  const checks=[
    ['Base pay',/pay|salary|hourly/i,job.salaryQuote||result.hourlyQuote||job.pay||(preview?.pay?'Assumed $85,000':''),ceiling==null],
    ['Kentucky',/state|residen|commute|remote|kentucky/i,basis,!basis],
    ['Employment',/employment|permanent/i,job.employment,!job.employment],
    ['Industry & unit',/industry|unit|regulated/i,[job.domain,job.unit].filter(Boolean).join(' · '),!job.domain],
    ['Role & credentials',/./,job.title,false]
  ]
  const remaining=[...reasons,...questions]
  const rows=checks.map(([title,re,quote,unknown])=>{
    const hits=remaining.filter(x=>re.test(x))
    for(const h of hits) remaining.splice(remaining.indexOf(h),1)
    const status=hits.some(x=>reasons.includes(x))?'Excluded':hits.length||unknown?'Verify':'Pass'
    const evidence=(job.body||job.dutyEvidence||'').split(/(?<=[.!?])\s+/).filter(body=>
      hits.some(h=>reasons.includes(h)&&evaluateTaste({body}).reasons.includes(h)))
    return `<div class="rule"><b>${title}</b><span class="verdict ${status}">${status}</span><small>${esc(hits.join(' '))} ${esc([quote,...evidence].filter(Boolean).join(' · ')||'No source excerpt')}</small></div>`
  })
  return `<div class="trace"><div class="score"><b>${preview?'Preview':'Evidence'} · ${fit} fit</b><span>${dutyScore} duty points · ${delta>=0?'+':''}${delta.toFixed(2)} preference · Explore only</span></div>
    <p>${esc(affinities.join(' · ')||'No matched skill signals')}<br>${money(floor)} floor · ${ceiling==null?'Margin unknown':money(result.margin)+' margin'}${result.hourlyQuote?' at 2,080 hours/year':''}</p>
    ${rows.join('')}<details><summary>Inspect all ${result.rules.length} checks</summary>
    ${result.rules.map(rule=>`<div class="rule"><span>${esc(rule.label)}</span><span class="verdict ${rule.status}">${rule.status}</span>${rule.quote?`<small>${esc(rule.quote)}</small>`:''}</div>`).join('')}</details><small>Pass means no matching exclusion in the available evidence. Preferences only affect exploration.</small>
    ${job.dutyEvidence?`<details><summary>Posting evidence</summary>${esc(job.dutyEvidence)}</details>`:''}</div>`
}

export function inspector(job,delta){
  return `<details open class="reason"><summary>Decision trace</summary>${trace(job,delta)}
    <details><summary>What if the employer confirms…</summary>
    <label><input type="checkbox" data-what="pay" ${decision(job).ceiling!=null?'disabled':''}> $85,000 base</label>
    <label><input type="checkbox" data-what="ky"> Kentucky remote eligibility</label>
    <p>Preview only. Explicit restrictions still apply.</p><div data-preview="${esc(job.id)}"></div></details></details>`
}

export function sandbox(){
  return `<section class="desk-section sandbox"><h2>Test your own posting</h2>
    <div class="form-grid">${field('title','Job title','Learning designer')}${field('salary','Annual base ceiling','85000','type="number" min="0"')}
    ${field('location','Location or eligible states','Remote · US')}${select('sector','Sector',[['Private','Private or nonprofit'],['Kentucky public','Kentucky public']],'Private')}</div>
    <label class="field">Duties and restrictions<textarea name="body">Design curriculum and coach teachers on implementation.</textarea></label>
    <div id="sandbox-result" aria-live="polite"></div></section>`
}
export function updateSandbox(root){
  const values=Object.fromEntries([...root.querySelectorAll('[name]')].map(el=>[el.name,el.value]))
  const pay=payEvidence(values.salary?['Base salary: $'+values.salary]:values.body.split('\n'))
  root.querySelector('#sandbox-result').innerHTML=trace({...values,maxBase:values.salary?Number(values.salary):pay?.max??null,salaryQuote:pay?.quote},0,true)
}

export function leadRecord(l){
  return {...l,id:'lead:'+l.url,lead:true,review:'unreviewed',status:'discovery',posted:l.posted||'',track:l.track||'Other',
    rationale:l.reason||'Matched the public board screen for '+l.track+'. Original posting excerpt unavailable. Verify employer, pay and Kentucky eligibility.'}
}
export function quick(job,saved){
  const id=job.id
  return `<div class="quick">${action('save-job',saved?'Unsave':'Save','bookmark',id,'quiet')}
    <details><summary>Pass</summary>${['Pay','Location','Duties','Other'].map(label=>action('chip',label,'',id,'quiet')).join('')}</details>
    <a href="${esc(safeLink(job.url))}" target="_blank" rel="noopener noreferrer">Open ↗</a>${action('log','Log application','',id,'quiet')}</div>`
}

export function health(result,hosted){
  const list=result.coverage, h=result.feedHealth
  const age=Math.max(0,Math.floor((Date.now()-Date.parse(result.checkedAt))/60000))
  const counts=['ok','partial','unavailable'].map(k=>list.filter(s=>s.status===k).length)
  return `<div class="pulse"><a href="#settings">${Number.isFinite(age)?age+'m ago':'Unknown age'} · ${counts[0]} ok · ${counts[1]} partial · ${counts[2]} unavailable</a>
  ${hosted&&h?.enabled?action('refresh','Refresh feed','refresh-cw','','quiet'):'<small>Bundled snapshot</small>'}
  ${action('help','? Shortcuts','','','quiet')}${h?.lastError?'<strong>Last refresh failed</strong>':''}</div>`
}

export function coverageView(result,filters){
  const health=result.feedHealth
  const rows=result.coverage.filter(s=>({
    failed:s.status==='unavailable',partial:s.status==='partial',zero:(s.matched??s.count)===0,special:Array.isArray(s.http)
  })[filters.health]??true).sort((a,b)=>filters.order==='count'?(b.count||0)-(a.count||0):filters.order==='status'?a.status.localeCompare(b.status):a.company.localeCompare(b.company))
  return `<div class="desk-section sandbox"><h2>Source coverage · ${rows.length}</h2>
   <p>${health?esc(`Attempt ${health.lastAttemptAt||'—'} · Last success ${health.lastSuccessAt||'—'} · HTTP ${health.lastStatus||'—'} · ${health.lastError||''}`):'Local snapshot'}</p>
   <div class="form-grid">${select('health','View',[['','All sources'],['failed','Failed'],['partial','Partial'],['zero','Zero matches'],['special','Specialist boards']],filters.health)}
   ${select('order','Sort',[['','Source'],['count','Most listings'],['status','Status']],filters.order)}</div>
   <div class="sheet"><table><thead><tr>${['Source','Status','Read','HTTP','Rendered','Matched','Candidates','Error','Scan time'].map(t=>'<th>'+t+'</th>').join('')}</tr></thead>
   <tbody>${rows.map(s=>'<tr>'+[s.company,s.status,s.count,s.http?.join(', '),s.rendered,s.matched,s.candidates,s.error,s.checkedAt||result.checkedAt].map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')}</tbody></table></div></div>`
}

export function direction(row){
  return row.calibrationTrack||'CABD'[directions.indexOf(directionFor(row))]||'Unknown'
}
export function pipeline(rows,filters,goal,today=localDate()){
  const week=r=>{const age=daysBetween(r.appliedAt,today);return age==null||age<0?'Undated':age<7?'Last 7 days':age<14?'Prior 7 days':'Earlier'}
  const groups={direction,pay:r=>r.payDisclosed===true?'Disclosed':r.payDisclosed===false?'Undisclosed':'Unknown',week}
  const metrics=(k,labels)=>`<div><h3>${({direction:'Direction',pay:'Pay',week:'Cadence'})[k]}</h3>${labels.map(label=>{
    const subset=rows.filter(r=>groups[k](r)===label)
    const stats=applicationStats(subset,today)
    const rate=k==='week'&&label.includes('7')&&goal?Math.min(100,100*subset.length/goal):stats.responseRate
    return `<button class="metric" data-action="metric" data-id="${k}/${label}" aria-pressed="${filters[k]===label}"><strong>${label} · ${subset.length}${k==='week'&&goal&&label.includes('7')?' / '+goal:''}</strong>
      <meter min="0" max="100" value="${rate}" aria-label="${label} · ${k==='week'&&label.includes('7')&&goal?'weekly goal reached':'verified reply rate'}"></meter>${subset.length?stats.responseRate+'% replies':'—'} · ${stats.median==null?'—':stats.median+'d median'}</button>`
  }).join('')}</div>`
  const matches=rows.filter(r=>(!filters.stage||filters.stage===r.stage)&&Object.keys(groups).every(k=>!filters[k]||groups[k](r)===filters[k]))
    .sort((a,b)=>b.appliedAt.localeCompare(a.appliedAt))
  const card=r=>{
    const verified=r.responseAt&&r.replyVerified
    const overdue=r.stage==='Submitted'&&!verified&&daysBetween(r.appliedAt,today)>14
    return `<article class="pipe-row ${overdue?'overdue':''}"><button class="application-row" data-action="edit" data-id="${esc(r.id)}"><strong>${esc(r.company)} · ${direction(r)}</strong> ${esc(r.title)}<small>${esc(r.appliedAt||'Undated')} ${overdue?' · Follow up':''}</small></button>
    ${select('transition','Stage',stages.map(s=>[s,s]),r.stage,r.id)}
    <div>${verified?'Verified reply · '+esc(r.responseAt):r.unverifiedReply||r.responseAt?'Unverified event · '+esc(r.unverifiedReply||r.responseAt)+action('verify','Mark as verified reply','',r.id,'quiet'):'No recorded reply'}</div></article>`
  }
  return `<section class="desk-section sandbox"><h2>Career insights</h2><p>Verified human reply rate and median time to reply. Select a group to filter. Weekly goal ${goal||'unset'}.</p>
    <div class="insights">${metrics('direction',['A','B','C','D','Unknown'])}${metrics('pay',['Disclosed','Undisclosed','Unknown'])}${metrics('week',['Last 7 days','Prior 7 days','Earlier','Undated'])}</div></section>
    <section class="desk-section sandbox"><h2>Application log · ${matches.length}</h2><div class="pulse">
    ${select('stage','Stage',[['','All stages'],...stages.map(s=>[s,s])],filters.stage)}
    ${select('direction','Direction',[['','All directions'],...['A','B','C','D','Unknown'].map(s=>[s,s])],filters.direction)}
    ${action('board',filters.board?'Table':'Pipeline board')}${action('reset','Clear filters')}${action('log','Log application','plus','','primary')}</div>
    ${!matches.length?'<p>No matching applications.</p>':filters.board?`<div class="lanes">${stages.map(s=>`<div><h3>${s}</h3>${matches.filter(r=>r.stage===s).map(card).join('')}</div>`).join('')}</div>`:matches.map(card).join('')}</section>`
}
