import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const tmp=mkdtempSync(join(tmpdir(),'fieldwork-verify-'))
function run(bin,...args){
  const result=spawnSync(bin,args,{stdio:'inherit',env:{...process.env,PYTHONPYCACHEPREFIX:tmp}})
  console.log(bin,args.join(' '),'exit',result.status)
  if(result.error) throw result.error
  assert.equal(result.status,0)
}
const read=file=>readFileSync(file,'utf8')
function syntax(){
  const files=['server','src/fieldwork','research','test','scripts'].flatMap(dir=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name)))
  files.push('vite.config.js','src/hosted.js','src/model.js','src/policy.js','index.html')
  for(const f of files){
    if(/\.[cm]?js$/.test(f))run(process.execPath,'--check',f)
    if(f.startsWith('test/')||!/\.(?:[cm]?js|html|css|json|py)$/.test(f)) continue
    const body=read(f)
    if(/^src\/fieldwork\/.*\.js$/.test(f)||f==='index.html')
      assert(!/<[a-z][^>]*?\s(?:style|on[a-z]+)\s*=/i.test(body),'Inline CSP violation in '+f)
    const credential=/(?:\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{14,}|-----BEGIN [\w ]*PRIVATE KEY|Bearer\s+[\w.+/-]{8,}|(?:https?|postgres(?:ql)?):\/\/[^/\s]+:[^/\s]+@|["']?(?:[\w-]*_)?(?:api[_-]?key|token|secret|password|passphrase|cookie|authorization|database_url)["']?\s*[:=]\s*["'][^'"\s]{4,}["']|[?&](?:token|api_key|secret)=\S+)/i
    assert(!credential.test(body),'Potential credential in '+f)
    assert(!/["'`]\s*javascript\s*:/i.test(body),'Unsafe link in '+f)
    if(f.endsWith('.json')) JSON.parse(body,(_,v)=>{
      if(typeof v==='string')assert(!/^\s*javascript\s*:/i.test(v),'Unsafe decoded link in '+f)
      return v
    })
  }
  if(spawnSync('python3',['--version']).error)console.warn('Python unavailable, skipping py_compile')
  else run('python3','-m','py_compile',...files.filter(f=>f.endsWith('.py')))
}
function assets(){
  const html=read('dist/index.html')
  assert.match(html,/id="app"/)
  assert.match(html,/id="dialog"/)
  const refs=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1])
  for(const ext of ['js','css'])assert(refs.some(f=>f.endsWith('.'+ext)))
  for(const f of refs){
    assert.match(f,/-[\w-]{6,}\./)
    assert(existsSync('dist'+f))
    if(f.endsWith('.css'))for(const [,url] of read('dist'+f).matchAll(/url\(["']?(\/assets\/[^"')]+)[^)]*\)/g))assert(existsSync('dist'+url))
  }
  console.log('Verified asset references',refs)
}
async function browserSmoke(origin,cookie){
  const {createRequire}=await import('node:module')
  let chromium
  try{chromium=createRequire(import.meta.url)('playwright-core').chromium}
  catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e}
  const executablePath=[process.env.CHROME_PATH,chromium?.executablePath(),'/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/chromium-browser'].find(p=>p&&existsSync(p))
  if(!chromium||!executablePath)return console.warn('Optional browser skipped. Install playwright-core and Chromium for UI checks.')
  const browser=await chromium.launch({executablePath,headless:true})
  try{
    const p=await browser.newPage(), errors=[]
    p.setDefaultTimeout(5000)
    const bundled=[]
    p.on('request',r=>{if(/\/assets\/results[^/]*\.(js|json)/.test(r.url()))bundled.push(r.url())})
    await p.exposeFunction('reportViolation',directive=>errors.push('CSP '+directive))
    await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>window.reportViolation(e.violatedDirective)))
    let expectedConflict=false
    p.on('console',m=>{
      if(m.type()!=='error')return
      if(expectedConflict && m.location().url===origin+'/api/workspace' && /409/.test(m.text()))return
      errors.push(m.text())
    })
    p.on('pageerror',e=>errors.push(e.message))
    const [name,value]=cookie.split('=')
    await p.context().addCookies([{name,value,url:origin}])
    const click=async selector=>p.locator(selector).first().click()
    for(const [route,selector] of Object.entries({dashboard:'.dash-top',jobs:'.job-row',applications:'.insights',settings:'.sheet'})){
      await p.goto(origin+'/#'+route)
      await p.waitForSelector(selector)
      console.log('DOM ready',route)
      if(route==='jobs'){
        await click('[data-action="jobs-page"]')
        await p.getByText(/Page 2 of/).first().waitFor()
        await p.locator('.job-row').first().focus()
        await p.keyboard.press('j')
        await p.keyboard.press('Enter')
        await p.getByText(/What if the employer confirms/).click()
        await p.locator('dialog [data-what="pay"]').check()
        await p.waitForSelector('dialog [data-preview] .trace')
        await p.keyboard.press('Escape')
        await p.keyboard.press('s')
        await click('#toast [data-action="undo"]')
        await p.getByText('Change undone.').waitFor()
        await click('[data-action="pool"][data-id="leads"]')
        await click('.job-row')
        await p.waitForSelector('dialog .trace')
        await p.keyboard.press('Escape')
        await click('.quick [data-action="save-job"]')
        await p.getByText('Saved.',{exact:false}).last().waitFor()
        await p.locator('[name="saved"]').selectOption('yes')
        await p.waitForSelector('.job-row')
        await click('.quick [data-action="log"]')
        await p.waitForSelector('dialog form[data-form="application"]')
        await p.keyboard.press('Escape')
        await click('[data-action="pool"][data-id="stale"]')
        await p.waitForSelector('.job-row')
      }
      if(route==='applications'){
        await click('[data-action="board"]')
        await p.locator('[name="transition"]').first().selectOption('Interview')
        await p.waitForSelector('#toast [data-action="undo"]')
        await click('#toast [data-action="undo"]')
        await p.getByText('Change undone.').waitFor()
        await p.waitForSelector('.metric meter')
        await click('[data-action="metric"][data-id="week/Last 7 days"]')
        const endpoint=origin+'/api/workspace'
        const other=await (await p.request.get(endpoint)).json()
        Object.assign(other.state.fieldwork.applications[0],{notes:'other device',stage:'Offer'})
        const remote=await p.request.put(endpoint,{headers:{Origin:origin},data:other})
        assert.equal(remote.status(),200)
        expectedConflict=true
        const conflict=p.waitForResponse(r=>r.url()===endpoint&&r.status()===409)
        await p.locator('[name="transition"]').first().selectOption('Interview')
        await conflict
        await click('[data-action="reapply"]')
        expectedConflict=false
        await p.getByText('Draft saved.').waitFor()
        const updated=await (await p.request.get(endpoint)).json()
        const record=updated.state.fieldwork.applications[0]
        assert.equal(record.notes,'other device')
        assert.equal(record.stage,'Interview')
        console.log('Expected 409, latest reload and one-click draft reapply passed')
      }
    }
    await p.setViewportSize({width:390,height:844})
    await p.goto(origin+'/?demo=1')
    await p.fill('[name="salary"]','60000')
    await p.waitForSelector('#sandbox-result .Excluded')
    assert.equal(await p.locator('[data-case]').count(),3)
    assert.deepEqual(bundled,[])
    // Exercise the same build without the hosted marker, using a fixed offline snapshot.
    await p.route(origin+'/local',route=>route.fulfill({contentType:'text/html',body:read('dist/index.html')}))
    await p.route('**/assets/*.json',route=>route.fulfill({json:{
      checkedAt:new Date().toISOString(),coverage:[],jobs:Array.from({length:101},(_,i)=>({
        id:String(i),company:'Fixture',title:'Position '+i,track:'Program operations',
        url:'https://example.org/'+i,status:'open',checked:new Date(Date.now()-5*3600000).toISOString().slice(0,10)
      }))
    }}))
    await p.goto(origin+'/local#jobs')
    await p.getByText(/Page 1 of 3/).first().waitFor()
    await click('[data-action="jobs-page"]')
    await p.getByText(/Page 2 of 3/).first().waitFor()
    await click('.quick summary')
    await click('[data-action="chip"]')
    await click('#toast [data-action="undo"]')
    await p.getByText('Change undone.').waitFor()
    assert(bundled.some(url=>url.endsWith('.json')))
    assert.deepEqual(errors,[])
    console.log('Demo, triage, leads, pipeline, Undo and stale view passed. Zero unexpected console, page or CSP errors.')
  }finally{await browser.close()}
}
async function smoke(){
  const {createWorkprintServer}=await import('../server/http.js')
  const {catalogFeed}=await import('../server/catalog-feed.js')
  const {createCatalog}=await import('../server/catalog.js')
  const {localDate,emptyDesk}=await import('../src/fieldwork/model.js')
  const job={title:'Learning designer',company:'Example',url:'https://example.org/job',track:'Learning',status:'open',checked:localDate(),source:'test',posted:localDate()}
  const data={checkedAt:new Date().toISOString(),coverage:[{company:'Example',status:'ok'}],jobs:[...Array.from({length:42},(_,i)=>({...job,id:String(i)})),{...job,id:'old',checked:'2001-01-01'}],discoveryLeads:[{...job,name:'Board'}]}
  const catalog=catalogFeed({initial:createCatalog(data),fetcher:async()=>Response.json(data)})
  const password=randomBytes(32).toString('hex')
  const {createServer}=await import('node:net')
  const reservation=createServer()
  reservation.listen(0,'127.0.0.1')
  await once(reservation,'listening')
  const port=reservation.address().port
  reservation.close()
  await once(reservation,'close')
  const site='http://127.0.0.1:'+port
  const server=await createWorkprintServer({origin:site,password,directory:tmp,webRoot:resolve('dist'),catalog})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  try{
    const origin=site
    let cookie=''
    async function call(path,method='GET',body,status=200){
      const r=await fetch(origin+path,{method,headers:{Origin:site,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
      assert.equal(r.status,status,path)
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
      return path.startsWith('/?')?r.text():r.json()
    }
    assert.equal((await call('/healthz')).status,'ok')
    assert((await call('/status')).feedHealth)
    assert.match(await call('/?demo=1'),/workprint-storage/)
    await call('/api/catalog/refresh','POST',{},401)
    await call('/api/health','GET',undefined,401)
    assert((await call('/api/session','POST',{password})).authenticated)
    const health=await call('/api/health')
    assert.equal(health.status,'ok')
    assert(health.feedHealth)
    assert.equal((await call('/api/catalog')).discoveryLeads.length,1)
    assert.equal((await call('/api/catalog/search?q=learning')).total,42)
    assert((await call('/api/catalog/refresh','POST',{})).feedHealth.lastSuccessAt)
    await call('/api/catalog/refresh','POST',{},429)
    const w=await call('/api/workspace')
    w.state.fieldwork={...emptyDesk(),privateGuidance:'roundtrip',applications:[{id:'one',jobId:'',url:'',title:'Program Lead',company:'Example',stage:'Submitted',appliedAt:localDate(),responseAt:'',rationale:'Fit',notes:''}]}
    const saved=await call('/api/workspace','PUT',w)
    assert.deepEqual((await call('/api/workspace')).state,w.state)
    assert.equal(saved.revision,w.revision+1)
    console.log('HTTP health, status, demo, auth, catalog, search, refresh, persistence passed')
    await browserSmoke(origin,cookie)
  }finally{server.close();await once(server,'close')}
}
try{
  syntax()
  if(process.argv.includes('--static')) process.exitCode=0
  else {
  run('npm','test')
  run('npm','run','build')
  assets()
  await smoke()
  console.log('Fieldwork verification passed')
  }
}finally{rmSync(tmp,{recursive:true,force:true})}
