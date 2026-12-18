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
    const failure=(result.stdout||'').split('\n').find(line=>/^(?:✖|not ok)/.test(line))
    console.error(failure || (result.stderr||result.stdout||'').slice(-1000))
    process.exitCode=2
    return false
  }
  return true
}
function edit(input){
  const path=input.tool_input?.file_path
  if(!path||!/\.(?:[cm]?js|py)$/.test(path))return
  const f=relative(root,resolve(root,path))
  if(f.startsWith('..')||isAbsolute(f))return
  if(f.endsWith('.py')){
    if(spawnSync('python3',['--version']).error){
      console.warn('Python unavailable, running related tests only.')
    }else{
      const cache=mkdtempSync(join(tmpdir(),'fieldwork-hook-'))
      try{
        if(!run('python3',['-m','py_compile',resolve(root,f)],{...process.env,PYTHONPYCACHEPREFIX:cache}))return
      }finally{rmSync(cache,{recursive:true,force:true})}
    }
  }else if(!run(process.execPath,['--check',resolve(root,f)]))return
  const tests=f.startsWith('test/')&&/\.test\.[cm]?js$/.test(f)?[f]:
    /^server\/(http|storage|start)/.test(f)?['test/hosted.test.js','test/update.test.js']:
    /^src\/(model|policy)/.test(f)?['test/policy.test.js']:
    ['test/fieldwork.test.js','test/calibration.test.js','test/update.test.js']
  run(process.execPath,['--test',...tests])
}
try {
  const input=JSON.parse(process.stdin.isTTY?'{}':readFileSync(0,'utf8').trim()||'{}')
  if(process.argv[2]==='stop'){
    if(input.stop_hook_active!==true)run('npm',['run','verify'])
  }else edit(input)
}catch{
  console.error('Unable to read hook input or run checks.')
  process.exitCode=2
}
