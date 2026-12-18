import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { relative, join, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const root=fileURLToPath(new URL('../',import.meta.url))
function run(bin,args,env=process.env){
  const result=spawnSync(bin,args,{cwd:root,env,encoding:'utf8'})
  if(result.status!==0){
    console.error(bin,args.join(' '),'failed',result.status,result.error?.message||'')
    console.error((result.stdout||'').slice(-3500),(result.stderr||'').slice(-2000))
    process.exitCode=2
    return false
  }
  return true
}
function edit(){
  const path=JSON.parse(readFileSync(0,'utf8')).tool_input?.file_path
  if(!path||!/\.(?:[cm]?js|py)$/.test(path))return
  const f=relative(root,resolve(root,path))
  if(f.startsWith('..')||isAbsolute(f))return
  if(f.endsWith('.py')){
    const cache=mkdtempSync(join(tmpdir(),'fieldwork-hook-'))
    try{
      if(!run('python3',['-m','py_compile',resolve(root,f)],{...process.env,PYTHONPYCACHEPREFIX:cache}))return
    }finally{rmSync(cache,{recursive:true,force:true})}
  }else if(!run(process.execPath,['--check',resolve(root,f)]))return
  const tests=f.startsWith('test/')&&f.endsWith('.test.js')?[f]:
    /^server\/(http|storage|start)/.test(f)?['test/hosted.test.js','test/update.test.js']:
    /^src\/(model|policy)/.test(f)?['test/policy.test.js']:
    ['test/fieldwork.test.js','test/calibration.test.js','test/update.test.js']
  run(process.execPath,['--test',...tests])
}
if(process.argv[2]==='stop')run('npm',['run','verify'])
else edit()
