import {supabase} from './supabase'
function timeoutSignal(){const controller=new AbortController();setTimeout(()=>controller.abort(),10000);return controller.signal}
const marker='jk-push-user'
export const pushSupported=()=>typeof window!=='undefined'&&'Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window&&window.isSecureContext
async function request(body:Record<string,unknown>,keepalive=false){
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw Error('Sign in again to use notifications.')
  const res=await fetch('/api/notifications',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store',keepalive,signal:timeoutSignal()})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'Notifications are temporarily unavailable.')
  return result
}
async function registration(){
  if(!pushSupported())throw Error('This browser does not support notifications.')
  return await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>window.setTimeout(()=>reject(Error('The app is still getting ready. Try again in a moment.')),10000))])
}
export async function pushEnabled(userId:string){
  if(!pushSupported()||Notification.permission!=='granted'||localStorage.getItem(marker)!==userId)return false
  const existing=await (await registration()).pushManager.getSubscription()
  return Boolean(existing)
}
export async function enablePush(userId:string){
  if(!pushSupported())throw Error('On iPhone or iPad, install JK Connect using Add to Home Screen first. On other devices, try Chrome, Edge or Firefox.')
  // Permission is requested directly from the user's tap, not at sign-in.
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission()
  if(permission!=='granted')throw Error('Notifications were not allowed. You can change this in browser or device settings.')
  const reg=await registration()
  const res=await fetch('/api/notifications',{cache:'no-store',signal:timeoutSignal()})
  const data=await res.json().catch(()=>({}))
  if(!res.ok||typeof data.publicKey!=='string')throw Error(data.error||'Notifications are temporarily unavailable.')
  const raw=atob(data.publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(data.publicKey.length/4)*4,'='))
  const key=Uint8Array.from(raw,c=>c.charCodeAt(0))
  let subscription=await reg.pushManager.getSubscription()
  if(subscription){
    const previous=subscription.options.applicationServerKey
    if(!previous||new Uint8Array(previous).some((v,i)=>v!==key[i])){await subscription.unsubscribe();subscription=null}
  }
  subscription=subscription||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
  await request({action:'subscribe',subscription:subscription.toJSON()})
  localStorage.setItem(marker,userId)
}
export async function disablePush(userId:string){
  if(!pushSupported()||localStorage.getItem(marker)!==userId)return
  const reg=await navigator.serviceWorker.getRegistration()
  const subscription=await reg?.pushManager.getSubscription()
  if(subscription){
    // Unsubscribe locally even if the server is temporarily unreachable.
    try{await request({action:'unsubscribe',endpoint:subscription.endpoint},true)}finally{await subscription.unsubscribe();localStorage.removeItem(marker)}
  }else localStorage.removeItem(marker)
}
export async function notifySentMessage(id:string){
  try{await request({action:'message',id},true)}catch{/* Delivering a message must never depend on the alert service. */}
}

// Trigger after the call record exists; push failure must not stop a call.
export async function notifyIncomingCall(id:string){
  try{await request({action:'call',id},true)}catch{/* Realtime calls remain available. */}
}
