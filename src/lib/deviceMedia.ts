import {allowedChatUrl,canKeepMedia,DEVICE_FILE_LIMIT,mediaFileName,safeMediaType,suggestedMime} from './deviceMediaPolicy'
import type {MediaKind} from './deviceMediaPolicy'

export type DeviceMedia={userId:string;url:string;kind:MediaKind;blob:Blob;size:number;filename:string;savedAt:number}
const DB_NAME='jk-connect-device-media-v1',STORE='files'
const eventName='jk-device-media-change'
const preferenceKey=(id:string)=>'jk-keep-sent-media-v1:'+id
const generationKey=(id:string)=>'jk-media-generation-v1:'+id
const updateKey=(id:string)=>'jk-media-updates-v1:'+id
const generations=new Map<string,string>()
const projectUrl=()=>import.meta.env.VITE_SUPABASE_URL as string|undefined
let openPromise:Promise<IDBDatabase>|undefined
function database():Promise<IDBDatabase>{
  if(openPromise)return openPromise
  openPromise=new Promise<IDBDatabase>((resolve,reject)=>{
    if(typeof indexedDB==='undefined'){reject(Error('Device storage is unavailable in this browser.'));return}
    const request=indexedDB.open(DB_NAME,1)
    request.onupgradeneeded=()=>{
      const store=request.result.createObjectStore(STORE,{keyPath:['userId','url']})
      store.createIndex('userId','userId')
    }
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();openPromise=undefined};resolve(db)}
    request.onerror=()=>reject(request.error||Error('Could not open device storage.'))
    request.onblocked=()=>reject(Error('Close other JK Connect tabs and try again.'))
  }).catch(error=>{openPromise=undefined;throw error})
  return openPromise
}
function req<T>(request:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
function done(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Device storage operation cancelled.'));tx.onerror=()=>reject(tx.error||Error('Device storage failed.'))})}
function changed(userId:string,url?:string){
  window.dispatchEvent(new CustomEvent(eventName,{detail:{userId,url}}))
  try{localStorage.setItem(updateKey(userId),Date.now()+'-'+Math.random())}catch{}
}
export function watchDeviceMedia(userId:string,listener:()=>void,url?:string){
  const handler=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail.userId===userId&&(!url||!detail.url||detail.url===url))listener()}
  const storage=(event:StorageEvent)=>{if(event.key===updateKey(userId)||(!url&&event.key===preferenceKey(userId)))listener()}
  window.addEventListener(eventName,handler);window.addEventListener('storage',storage)
  return ()=>{window.removeEventListener(eventName,handler);window.removeEventListener('storage',storage)}
}
export function keepSentMediaEnabled(userId:string){try{return localStorage.getItem(preferenceKey(userId))==='true'}catch{return false}}
export function setKeepSentMedia(userId:string,enabled:boolean){try{localStorage.setItem(preferenceKey(userId),String(enabled))}catch{throw Error('Your browser does not allow storage preferences.')}changed(userId)}
function generation(userId:string){try{return localStorage.getItem(generationKey(userId))||generations.get(userId)||''}catch{return generations.get(userId)||''}}
function invalidate(userId:string){
  const value=Date.now()+'-'+Math.random()
  generations.set(userId,value)
  try{localStorage.setItem(generationKey(userId),value)}catch{}
}
export async function listDeviceMedia(userId:string):Promise<DeviceMedia[]>{
  const db=await database(),tx=db.transaction(STORE,'readonly')
  return (await req(tx.objectStore(STORE).index('userId').getAll(userId)) as DeviceMedia[]).sort((a,b)=>b.savedAt-a.savedAt)
}
export async function findDeviceMedia(userId:string,url:string):Promise<DeviceMedia|undefined>{
  const db=await database()
  return await req(db.transaction(STORE,'readonly').objectStore(STORE).get([userId,url]))
}
async function save(userId:string,url:string,kind:MediaKind,blob:Blob,started:string){
  if(!allowedChatUrl(url,projectUrl()))throw Error('This attachment cannot be stored safely on the device.')
  const mime=safeMediaType(blob.type,kind)
  if(!mime||blob.size>DEVICE_FILE_LIMIT||blob.size<=0)throw Error('Unsupported media type or file is larger than 50 MB.')
  if(generation(userId)!==started)throw Error('Device storage was cleared. Try again if needed.')
  const db=await database(),tx=db.transaction(STORE,'readwrite'),finished=done(tx)
  // Attach a rejection handler immediately, including the explicit abort path.
  void finished.catch(()=>{})
  const store=tx.objectStore(STORE)
  try{
    const rows=await req(store.index('userId').getAll(userId)) as DeviceMedia[]
    const old=rows.find(row=>row.url===url)
    if(generation(userId)!==started)throw Error('Device storage was cleared.')
    if(!canKeepMedia(rows.reduce((sum,row)=>sum+row.size,0),rows.length,blob.size,old?.size||0,!!old))throw Error('Device media library is full. Remove some saved files in Settings.')
    const entry:DeviceMedia={userId,url,kind,blob:blob.slice(0,blob.size,mime),size:blob.size,savedAt:Date.now(),filename:mediaFileName(url,kind,mime)}
    await req(store.put(entry));await finished;changed(userId,url);return entry
  }catch(error){try{tx.abort()}catch{};await finished.catch(()=>{});throw error}
}
export function createSentMediaSaver(userId:string){
  const started=generation(userId),enabled=keepSentMediaEnabled(userId)
  return async(url:string,kind:MediaKind,blob:Blob)=>{
    if(!enabled||!keepSentMediaEnabled(userId)||generation(userId)!==started)return
    return save(userId,url,kind,blob,started)
  }
}
export async function downloadDeviceMedia(userId:string,url:string,kind:MediaKind,signal?:AbortSignal){
  if(!allowedChatUrl(url,projectUrl()))throw Error('Only JK Connect chat attachments can be kept here.')
  const started=generation(userId),existing=await findDeviceMedia(userId,url)
  if(existing)return existing
  // Restrict requests to the existing public chat media origin and omit credentials.
  const response=await fetch(url,{credentials:'omit',redirect:'error',signal,cache:'no-store'})
  if(!response.ok)throw Error('Could not download this attachment.')
  const type=response.headers.get('content-type')||''
  const mime=safeMediaType(type,kind)||(/^application\/octet-stream(?:;|$)/i.test(type)?suggestedMime(url,kind):'')
  if(!mime)throw Error('This media format cannot be saved.')
  if(Number(response.headers.get('content-length')||0)>DEVICE_FILE_LIMIT)throw Error('File is larger than 50 MB.')
  if(!response.body)throw Error('Streaming downloads are not supported by this browser.')
  const reader=response.body.getReader(),parts:Uint8Array<ArrayBuffer>[]=[]
  let size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>DEVICE_FILE_LIMIT){await reader.cancel();throw Error('File is larger than 50 MB.')}
      parts.push(new Uint8Array(value))
    }
  }finally{reader.releaseLock()}
  return save(userId,url,kind,new Blob(parts,{type:mime}),started)
}
export async function removeDeviceMedia(userId:string,url:string){
  const db=await database(),tx=db.transaction(STORE,'readwrite'),finished=done(tx);void finished.catch(()=>{})
  tx.objectStore(STORE).delete([userId,url]);await finished;changed(userId,url)
}
export async function clearDeviceMedia(userId:string){
  // Prevent in-flight downloads from restoring media after the user clears it.
  invalidate(userId)
  const db=await database(),tx=db.transaction(STORE,'readwrite'),finished=done(tx);void finished.catch(()=>{})
  const store=tx.objectStore(STORE),keys=await req(store.index('userId').getAllKeys(userId))
  for(const key of keys)store.delete(key)
  await finished;changed(userId)
}
export function exportDeviceMedia(item:DeviceMedia){
  const url=URL.createObjectURL(item.blob),anchor=document.createElement('a')
  anchor.href=url;anchor.download=item.filename;anchor.rel='noopener';document.body.append(anchor);anchor.click();anchor.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30_000)
}
