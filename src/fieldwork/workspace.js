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
export function mergeChanges(base,mine,latest){
  const merged=unpack(latest), conflicts=[]
  for(const key of new Set([...Object.keys(base.fieldwork),...Object.keys(mine.fieldwork)])){
    const old=base.fieldwork[key], edit=mine.fieldwork[key], remote=merged.fieldwork[key]
    if(equal(old,edit)||equal(edit,remote)) continue
    if(!equal(old,remote)) conflicts.push(key)
    if(edit===undefined) delete merged.fieldwork[key]
    else merged.fieldwork[key]=edit
  }
  return {merged,conflicts}
}
