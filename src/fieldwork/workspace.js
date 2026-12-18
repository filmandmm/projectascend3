import {emptyDesk} from './model.js'
import {blankWorkspace} from '../model.js'
import {restoreWorkspace} from '../../server/validation.js'

export function unpack(state) {
  return restoreWorkspace({...blankWorkspace(), ...state,fieldwork:{...emptyDesk(), ...state.fieldwork}})
}

export function localRecord(storage,key) {
  const raw=storage.getItem(key)
  if (!raw) return {state:unpack({})}
  try {
    const data=JSON.parse(raw)
    if (!data?.fieldwork) throw Error('Missing desk')
    return {state:unpack(data)}
  } catch {
    const recovery=key+'.recovery.'+Date.now()
    storage.setItem(recovery,raw)
    storage.removeItem(key)
    return {state:unpack({}),recovery}
  }
}

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
// Replay only the fields edited on this device, keyed by stable application ID.
function mergeApplications(base,mine,latest,conflict){
  const index=rows=>new Map(rows.map(row=>[row.id,row]))
  const before=index(base), edited=index(mine), result=index(latest)
  for(const id of new Set([...before.keys(),...edited.keys()])){
    const old=before.get(id), local=edited.get(id), remote=result.get(id)
    if(equal(old,local)||equal(local,remote)) continue
    if(!old||!local||!remote){
      if(!equal(remote,old)) conflict()
      if(local) result.set(id,structuredClone(local))
      else result.delete(id)
      continue
    }
    for(const key of new Set([...Object.keys(old),...Object.keys(local)])){
      if(equal(old[key],local[key])||equal(local[key],remote[key])) continue
      if(!equal(remote[key],old[key])) conflict()
      if(local[key]===undefined) delete remote[key]
      else remote[key]=local[key]
    }
  }
  return [...result.values()]
}

function mergeList(old,edit,remote){
  const key=v=>JSON.stringify(v)
  const original=new Set(old.map(key)), local=new Set(edit.map(key))
  const kept=remote.filter(v=>!original.has(key(v))||local.has(key(v)))
  const seen=new Set(kept.map(key))
  return kept.concat(edit.filter(v=>!original.has(key(v))&&!seen.has(key(v))))
}

export function mergeChanges(base,mine,latest){
  const merged=unpack(latest), conflicts=[]
  for(const key of new Set([...Object.keys(base.fieldwork),...Object.keys(mine.fieldwork)])){
    const old=base.fieldwork[key], edit=mine.fieldwork[key], remote=merged.fieldwork[key]
    if(equal(old,edit)||equal(edit,remote)) continue
    if(key==='applications'){
      const conflict=()=>{if(!conflicts.includes(key)) conflicts.push(key)}
      merged.fieldwork[key]=mergeApplications(old,edit,remote,conflict)
      continue
    }
    if(!equal(old,remote)){
      conflicts.push(key)
      if(Array.isArray(old)&&Array.isArray(edit)&&Array.isArray(remote)){
        merged.fieldwork[key]=mergeList(old,edit,remote)
        continue
      }
    }
    if(edit===undefined) delete merged.fieldwork[key]
    else merged.fieldwork[key]=edit
  }
  return {merged,conflicts}
}
