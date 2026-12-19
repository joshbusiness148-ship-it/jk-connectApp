// Run locally with VITE_SUPABASE_URL=https://storage.example.test npm run dev.
// This test uses only synthetic data and a stubbed network response; it never contacts Supabase.
import {clearDeviceMedia,createSentMediaSaver,downloadDeviceMedia,findDeviceMedia,listDeviceMedia,removeDeviceMedia,setKeepSentMedia} from '../src/lib/deviceMedia'
const result=document.querySelector('#result')!
const user='device-test-a',other='device-test-b',base='https://storage.example.test/storage/v1/object/public/jk-chat-media/thread/user/'
const blob=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'})
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message)}
;(async()=>{
  await clearDeviceMedia(user);await clearDeviceMedia(other)
  setKeepSentMedia(user,false)
  await createSentMediaSaver(user)(base+'1.jpg','image',blob)
  check((await listDeviceMedia(user)).length===0,'automatic save must be opt-in')
  setKeepSentMedia(user,true)
  const save=createSentMediaSaver(user)
  await save(base+'1.jpg','image',blob)
  check((await findDeviceMedia(user,base+'1.jpg'))?.blob.size===4,'actual uploaded bytes retained')
  check((await listDeviceMedia(other)).length===0,'account scopes isolated')
  const oldSave=createSentMediaSaver(user)
  await clearDeviceMedia(user)
  await oldSave(base+'2.jpg','image',blob)
  check((await listDeviceMedia(user)).length===0,'old send cannot restore cleared copies')
  const actualFetch=window.fetch
  let calls=0
  window.fetch=async(input,options)=>{check(input===base+'2.jpg','only permitted fixture requested');check(options?.credentials==='omit','no credentials sent');calls++;return new Response(blob,{headers:{'content-type':'image/jpeg'}})}
  try{
    await downloadDeviceMedia(user,base+'2.jpg','image')
    await downloadDeviceMedia(user,base+'2.jpg','image')
    check(calls===1,'no repeated downloads after retention')
    check((await listDeviceMedia(user)).length===1,'one deduplicated file retained')
    await removeDeviceMedia(user,base+'2.jpg')
    check(!(await findDeviceMedia(user,base+'2.jpg')),'individual copy removed')
    await downloadDeviceMedia(other,base+'2.jpg','image')
    await clearDeviceMedia(user)
    check((await listDeviceMedia(other)).length===1,'clear cannot delete another account files')
    await clearDeviceMedia(other)
  }finally{window.fetch=actualFetch;setKeepSentMedia(user,false)}
  result.textContent='PASS: IndexedDB save, deduplication, account isolation, opt-in, download and removal.'
})().catch(e=>{result.textContent='FAIL: '+String(e)})
