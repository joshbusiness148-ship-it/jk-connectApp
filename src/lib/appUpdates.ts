import {useSyncExternalStore} from 'react'
export const APP_BUILD=__JK_BUILD__
export const UPDATE_URL='/.netlify/jk-connect-update'
type UpdateState={checking:boolean;available:boolean;checked:boolean;error:string}
let state:UpdateState={checking:false,available:false,checked:false,error:''}
const subscribers=new Set<()=>void>()
function publish(next:Partial<UpdateState>){state={...state,...next};subscribers.forEach(fn=>fn())}
function subscribe(fn:()=>void){subscribers.add(fn);return()=>{subscribers.delete(fn)}}
function snapshot(){return state}
let registration:ServiceWorkerRegistration|undefined
export async function checkAppUpdate(){
  if(state.checking)return
  publish({checking:true,error:''})
  try{
    const response=await fetch('/version.json',{cache:'no-store'})
    if(!response.ok)throw Error('Could not check for an update.')
    const version=await response.json()
    if(typeof version.build!=='string')throw Error('Could not read the current app version.')
    publish({available:version.build!==APP_BUILD,checked:true})
    if(registration)await registration.update().catch(()=>{})
  }catch{publish({error:'Could not check for updates. Check your internet connection.'})}
  finally{publish({checking:false})}
}
export function startAppUpdates(){
  if(!import.meta.env.PROD)return
  if('serviceWorker' in navigator){
    void navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(reg=>{registration=reg;void checkAppUpdate()}).catch(()=>void checkAppUpdate())
    // Do not reload automatically during a call or an unsent recording.
    navigator.serviceWorker.addEventListener('controllerchange',()=>void checkAppUpdate())
    navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='JK_SHELL_READY')void checkAppUpdate()})
  }else void checkAppUpdate()
  window.addEventListener('focus',()=>void checkAppUpdate())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkAppUpdate()})
  window.setInterval(()=>{if(!document.hidden)void checkAppUpdate()},5*60*1000)
}
export function useAppUpdate(){return useSyncExternalStore(subscribe,snapshot,snapshot)}
export function openAppUpdate(){window.location.assign(UPDATE_URL)}
