import {useEffect,useState,useRef,useCallback} from 'react'
import {Download,HardDrive,Trash2,CloudDownload,Check,Image,Film,Music} from 'lucide-react'
import {VoicePlayer} from './VoiceNotes'
import {clearDeviceMedia,downloadDeviceMedia,exportDeviceMedia,findDeviceMedia,keepSentMediaEnabled,listDeviceMedia,removeDeviceMedia,setKeepSentMedia,watchDeviceMedia} from './lib/deviceMedia'
import type {DeviceMedia} from './lib/deviceMedia'
import type {MediaKind} from './lib/deviceMediaPolicy'
import {DEVICE_LIBRARY_LIMIT} from './lib/deviceMediaPolicy'
import {formatBytes} from './lib/mediaStorage'

function MediaPreview({kind,src}:{kind:MediaKind;src:string}){
  return kind==='audio'?<VoicePlayer key={src} src={src}/>:kind==='video'?<video className="chat-image" src={src} controls playsInline preload="metadata"/>:<img className="chat-image" src={src} alt="Shared image" loading="lazy"/>
}
export function DeviceChatMedia({userId,url,kind}:{userId:string;url:string;kind:MediaKind}){
  const [item,setItem]=useState<DeviceMedia|null>(null),[ready,setReady]=useState(false),[source,setSource]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
  const controller=useRef<AbortController|null>(null),mounted=useRef(true)
  useEffect(()=>{
    mounted.current=true;let active=true
    const check=()=>{void findDeviceMedia(userId,url).then(value=>{if(active){setItem(value||null);setReady(true)}}).catch(()=>{if(active)setReady(true)})}
    check()
    const fallback=setTimeout(()=>{if(active)setReady(true)},800)
    const stop=watchDeviceMedia(userId,check,url)
    return()=>{active=false;mounted.current=false;clearTimeout(fallback);stop();controller.current?.abort()}
  },[userId,url])
  useEffect(()=>{
    if(!item){setSource('');return}
    const object=URL.createObjectURL(item.blob);setSource(object)
    return()=>URL.revokeObjectURL(object)
  },[item])
  async function keep(){
    if(busy)return
    setBusy(true);setNotice('')
    const ctrl=new AbortController();controller.current=ctrl
    try{const saved=await downloadDeviceMedia(userId,url,kind,ctrl.signal);if(mounted.current){setItem(saved);setNotice('Saved on this device.')}}
    catch(error){if(mounted.current&&!ctrl.signal.aborted)setNotice(error instanceof Error?error.message:'Could not save this attachment.')}
    finally{if(mounted.current)setBusy(false)}
  }
  return <div className="jk-device-chat-media">
    {ready&&(!item||source)&&<MediaPreview kind={kind} src={source||url}/>}
    <div className="jk-device-media-actions">{item?<><span className="jk-device-saved"><Check size={13}/> On device</span><button type="button" className="small-action" onClick={()=>exportDeviceMedia(item)}><Download size={14}/> Save file</button></>:<button type="button" className="small-action" disabled={!ready||busy} onClick={()=>void keep()}><CloudDownload size={14}/>{busy?'Saving…':'Keep on device'}</button>}</div>
    {notice&&<small role="status" className="jk-device-notice">{notice}</small>}
  </div>
}

function SavedFile({item,onRemove}:{item:DeviceMedia;onRemove:()=>void}){
  const [opened,setOpened]=useState(false),[src,setSrc]=useState('')
  useEffect(()=>{if(!opened){setSrc('');return}const url=URL.createObjectURL(item.blob);setSrc(url);return()=>URL.revokeObjectURL(url)},[opened,item])
  const Icon=item.kind==='image'?Image:item.kind==='video'?Film:Music
  return <article className="jk-device-file"><div className="jk-device-file-head"><span className="jk-feature-icon"><Icon size={19}/></span><div><b>{item.kind==='image'?'Photo':item.kind==='video'?'Video':'Audio'}</b><small>{formatBytes(item.size)} · {new Date(item.savedAt).toLocaleDateString()}</small></div><button className="small-action" type="button" onClick={()=>setOpened(v=>!v)}>{opened?'Hide':'Open'}</button><button className="small-action" type="button" title="Save original file to Downloads" aria-label="Save file" onClick={()=>exportDeviceMedia(item)}><Download size={16}/></button><button className="small-action" type="button" title="Remove device copy" aria-label="Remove device copy" onClick={onRemove}><Trash2 size={16}/></button></div>{opened&&src&&<MediaPreview kind={item.kind} src={src}/>}</article>
}
export function DeviceMediaSettings({userId}:{userId:string}){
  const [files,setFiles]=useState<DeviceMedia[]>([]),[auto,setAuto]=useState(()=>keepSentMediaEnabled(userId)),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[available,setAvailable]=useState(true),[expanded,setExpanded]=useState(false)
  const refresh=useCallback(async()=>{setAuto(keepSentMediaEnabled(userId));try{setFiles(await listDeviceMedia(userId));setAvailable(true)}catch{setAvailable(false)}finally{setLoading(false)}},[userId])
  useEffect(()=>{void refresh();return watchDeviceMedia(userId,()=>void refresh())},[userId,refresh])
  async function act(action:()=>Promise<void>,success:string){setBusy(true);setMessage('');try{await action();setMessage(success);await refresh()}catch{setMessage('Could not change device storage. Check available space and browser settings.')}finally{setBusy(false)}}
  const bytes=files.reduce((sum,item)=>sum+item.size,0)
  return <section className="jk-device-library">
    <header><span className="jk-feature-icon"><HardDrive size={22}/></span><div><h3>Media on this device</h3><p>Keep chat photos, videos and audio for offline access.</p></div></header>
    <div className="jk-device-meter"><div><b>{formatBytes(bytes)}</b><small>{loading?'Checking…':available?files.length+' saved files · '+formatBytes(DEVICE_LIBRARY_LIMIT)+' library limit':'Device storage unavailable'}</small></div><progress value={bytes} max={DEVICE_LIBRARY_LIMIT} aria-label="Device media library usage"/></div>
    <label className="jk-device-opt-in"><input type="checkbox" checked={auto} disabled={!available||loading} onChange={e=>{try{setKeepSentMedia(userId,e.target.checked);setAuto(e.target.checked)}catch{setMessage('Could not save storage preference.')}}}/><span><b>Automatically keep media I send</b><small>Save newly sent chat attachments here without downloading them again.</small></span></label>
    <p className="jk-detail">Received files are saved when you tap Keep on device in a chat. Saved files are separate from cloud messages, and My Day is not saved automatically. Browser storage can be removed by the operating system or browser. Logging out clears this app's local media copies; files exported to Downloads remain.</p>
    <div className="jk-device-library-actions"><button className="small-action" type="button" disabled={!available||loading} onClick={()=>setExpanded(v=>!v)}>{expanded?'Hide saved media':'Show saved media'}</button><button className="small-action" type="button" disabled={!available||busy||!files.length} onClick={()=>{if(window.confirm('Remove all saved media from this app on this device? Cloud messages and exported files will stay.'))void act(()=>clearDeviceMedia(userId),'Device copies removed.')}}>Clear device copies</button></div>
    {message&&<p role="status" className="jk-device-notice">{message}</p>}
    {expanded&&<div className="jk-device-files">{!files.length?<p className="jk-detail">No saved files yet.</p>:files.map(item=><SavedFile key={item.url} item={item} onRemove={()=>{if(!busy)void act(()=>removeDeviceMedia(userId,item.url),'Device copy removed.')}}/>)}</div>}
    <p className="jk-detail">Choose Save file to export an actual file through your device's download or save options. The app cannot silently write to your phone's photo gallery. Supabase still holds the cloud copies needed to deliver messages.</p>
  </section>
}
