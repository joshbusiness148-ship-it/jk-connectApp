import {GroupCalls} from './GroupCalls'
import {AudioOutput} from './AudioOutput'
import {isOnline} from './lib/connectivity'
import {ProfilePhoto} from './ProfilePhoto'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { User } from '@supabase/supabase-js'
import type { Room, RemoteTrack } from 'livekit-client'
import { Phone, PhoneIncoming, PhoneOutgoing, PhoneMissed, PhoneOff, Video, VideoOff, Mic, MicOff, Volume2, RefreshCw, Search, X, UserRound, SwitchCamera, Maximize2, Minimize2, Trash2 } from 'lucide-react'
import { supabase } from './lib/supabase'
import { cameraFacing, flipVideoTrack, flipMobileCamera, acquireCamera, cameraError, oppositeCamera } from './lib/callCamera'
import type { CameraFacing } from './lib/callCamera'
import { notifyIncomingCall } from './lib/notifications'
import { callHistoryRequest } from './lib/callHistory'
import './calling.css'

type CallKind = 'audio' | 'video'
type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed'
export type CallRecord = { id: string; caller_id: string; callee_id: string; room_name: string; call_type: CallKind; status: CallStatus; created_at: string; accepted_at: string | null; ended_at: string | null }
type Contact = { id: string; full_name?: string | null; username?: string | null; avatar_url?: string | null }
type CallingContextType = {
  startCall: (contact: Contact, kind: CallKind) => Promise<void>
  contacts: Contact[]; calls: CallRecord[]; userId: string
  nameFor: (id: string) => string; refresh: () => Promise<void>
  enableSound: () => Promise<void>; soundReady: boolean
  busy: boolean; issue: string; loading: boolean
  hiddenCallIds: Set<string>; hideCalls: (ids:string[])=>Promise<void>; hideMissedCalls: (ids:string[])=>Promise<void>; hiding: boolean
}
const CallingContext = createContext<CallingContextType | null>(null)
export function useCalling() {
  const ctx = useContext(CallingContext)
  if (!ctx) throw new Error('CallingProvider is missing')
  return ctx
}
const RING_MS = 45000
const RESTORE_MS = 2 * 60 * 60 * 1000
const time = (value: string | null) => value ? new Date(value).getTime() : 0
const pending = (c: CallRecord) => c.status === 'ringing' || c.status === 'accepted'
const displayName = (p?: Contact) => p?.full_name || (p?.username ? '@' + p.username : 'JK Connect user')
const errorText = (e: unknown) => e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : 'Something went wrong. Please try again.'
const invalidSignalToken=(e:unknown)=>/invalid token|invalid access token|unauthori[sz]ed|authentication failed|token expired|expired token/i.test(errorText(e))
class CallConnectionError extends Error {}
function friendlyMediaError(e:unknown){
  if(e instanceof CallConnectionError)return e.message
  const name=e instanceof Error?e.name:''
  const detail=errorText(e)
  if(name==='NotAllowedError'||/permission denied|notallowed|permission dismissed/i.test(detail))return 'Microphone access is needed. Allow it in your browser, then tap Retry call.'
  if(name==='NotFoundError'||/device not found|requested device not found/i.test(detail))return 'No microphone was found. Connect a microphone and try again.'
  if(invalidSignalToken(e))return 'The calling service could not authenticate this call. Please check the LiveKit project settings.'
  return 'Could not connect the call. Check your internet connection and try again.'
}
const between=(c:CallRecord,me:string,peer:string)=>
  (c.caller_id===me&&c.callee_id===peer)||(c.caller_id===peer&&c.callee_id===me)
const effectiveMissed=(c:CallRecord,now=Date.now())=>c.status==='missed'||(c.status==='ringing'&&now-time(c.created_at)>=RING_MS)||(c.status==='ended'&&!c.accepted_at)
export const isMissedFor=(c:CallRecord,userId:string)=>c.callee_id===userId&&effectiveMissed(c)
export function callHistoryLabel(c:CallRecord,userId:string){
  const kind=c.call_type==='video'?'video':'voice'
  if(effectiveMissed(c))return c.callee_id===userId?`Missed ${kind} call`:`Unanswered ${kind} call`
  if(c.status==='rejected')return c.callee_id===userId?`Declined ${kind} call`:`${kind==='video'?'Video':'Voice'} call declined`
  return c.caller_id===userId?`Outgoing ${kind} call`:`Incoming ${kind} call`
}
export function ChatCallEvent({call,contact,selected=false,onSelect}:{call:CallRecord;contact:Contact;selected?:boolean;onSelect?:()=>void}){
  const context=useCalling()
  const missed=isMissedFor(call,context.userId)
  const direction=call.caller_id===context.userId?'Outgoing':'Incoming'
  const label=callHistoryLabel(call,context.userId)
  return <div className={`jk-chat-call-event ${missed?'missed':''} ${selected?'message-selected':''}`} role="group" aria-label={label}>
    {onSelect&&<button className="jk-call-select" type="button" aria-label={selected?'Deselect call':'Select call'} aria-pressed={selected} onClick={onSelect}>{selected?'✓':'○'}</button>}
    <span className="jk-chat-call-icon">{missed?<PhoneMissed size={20}/>:call.call_type==='video'?<Video size={20}/>:direction==='Outgoing'?<PhoneOutgoing size={20}/>:<PhoneIncoming size={20}/>}</span>
    <span className="jk-chat-call-copy"><strong>{label}</strong><small>{new Date(call.created_at).toLocaleString()}</small></span>
    <button className="jk-call-icon jk-delete-call" type="button" disabled={context.hiding} aria-label="Remove call from your history" title="Remove call from your history" onClick={()=>void context.hideCalls([call.id])}><Trash2 size={16}/></button>
    <button className="jk-call-icon" type="button" disabled={context.busy} aria-label={'Call '+displayName(contact)+' back'} onClick={()=>void context.startCall(contact,call.call_type)}>{call.call_type==='video'?<Video size={17}/>:<Phone size={17}/>}</button>
  </div>
}
// Read actual call records rather than insert duplicate system chat messages.
// The existing RLS rules limit rows to the two call participants. The global
// live list merges in new statuses immediately; query older calls for this peer.
export function useChatCallHistory(peerId:string|null){
  const {calls,userId,hiddenCallIds}=useCalling()
  const [archive,setArchive]=useState<{peer:string;rows:CallRecord[]}>({peer:'',rows:[]})
  useEffect(()=>{
    if(!peerId||!supabase)return
    const client=supabase
    let cancelled=false
    const load=async()=>{
      const {data,error}=await client.from('call_sessions').select('*')
        .or(`and(caller_id.eq.${userId},callee_id.eq.${peerId}),and(caller_id.eq.${peerId},callee_id.eq.${userId})`)
        .order('created_at',{ascending:false}).limit(200)
      if(!cancelled&&!error)setArchive({peer:peerId,rows:(data||[]) as CallRecord[]})
    }
    void load()
    return()=>{cancelled=true}
  },[peerId,userId])
  if(!peerId)return []
  const records=new Map<string,CallRecord>()
  if(archive.peer===peerId)for(const c of archive.rows)if(between(c,userId,peerId))records.set(c.id,c)
  for(const c of calls)if(between(c,userId,peerId))records.set(c.id,c)
  return [...records.values()].filter(c=>!hiddenCallIds.has(c.id)&&(!pending(c)||effectiveMissed(c))).sort((a,b)=>time(a.created_at)-time(b.created_at))
}

function Avatar({ person,expandable=false }: { person?: Contact;expandable?:boolean }) {
  return person?.avatar_url ? (expandable?<ProfilePhoto className="jk-call-avatar" src={person.avatar_url} name={displayName(person)}/>:<img className="jk-call-avatar" alt="" src={person.avatar_url}/>) : <span className="jk-call-avatar jk-call-initial">{person ? displayName(person).slice(0, 1).toUpperCase() : <UserRound size={32}/>}</span>
}

export function CallingProvider({ user, children }: { user: User; children: ReactNode }) {
  const client = supabase!
  const [contacts, setContacts] = useState<Contact[]>([])
  const [profiles, setProfiles] = useState<Record<string, Contact>>({})
  const [calls, setCalls] = useState<CallRecord[]>([])
  const [hiddenCallIds,setHiddenCallIds]=useState<Set<string>>(new Set())
  const [hiding,setHiding]=useState(false)
  const hidingRef=useRef(false)
  useEffect(()=>{
    let live=true
    const load=()=>void callHistoryRequest({action:'list'}).then(ids=>{if(live)setHiddenCallIds(prev=>new Set([...prev,...ids]))}).catch(()=>{})
    load();window.addEventListener('focus',load)
    return()=>{live=false;window.removeEventListener('focus',load)}
  },[user.id])
  async function hideCalls(ids:string[]){
    if(hidingRef.current||!ids.length)return
    hidingRef.current=true;setHiding(true)
    try{
      const removed=await callHistoryRequest({action:'hide',ids})
      setHiddenCallIds(prev=>new Set([...prev,...removed]))
    }catch(e){setIssue(errorText(e))}
    finally{hidingRef.current=false;setHiding(false)}
  }
  const hideMissedCalls=hideCalls
  const [activeId, setActiveId] = useState<string | null>(null)
  const [starting, setStarting] = useState<{person:Contact;kind:CallKind}|null>(null)
  const [issue, setIssue] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const [soundReady, setSoundReady] = useState(false)
  const [mediaState, setMediaState] = useState<'idle'|'connecting'|'waiting'|'connected'|'reconnecting'|'failed'>('idle')
  const [micOn, setMicOn] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraDirection, setCameraDirection] = useState<CameraFacing>('user')
  const [cameraBusy, setCameraBusy] = useState(false)
  const [remoteVideo, setRemoteVideo] = useState(false)
  const [fitVideo, setFitVideo] = useState(false)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)
  const [mediaIssue, setMediaIssue] = useState('')
  const [connectedAt, setConnectedAt] = useState<number|null>(null)
  const mounted = useRef(false)
  const fetchSeq = useRef(0)
  const busyRef = useRef(false)
  const armed = useRef(new Set<string>())
  const attempted = useRef<string | null>(null)
  const ending = useRef(new Set<string>())
  const recordRef = useRef<CallRecord | null>(null)
  const roomRef = useRef<Room | null>(null)
  const roomCall = useRef<string | null>(null)
  const generation = useRef(0)
  const remoteRef = useRef<HTMLDivElement | null>(null)
  const localRef = useRef<HTMLVideoElement | null>(null)
  const cameraOperation = useRef<symbol|null>(null)
  const dialogRef = useRef<HTMLElement|null>(null)
  const attached = useRef(new Map<RemoteTrack, HTMLMediaElement>())
  const audioRef = useRef<AudioContext | null>(null)
  const savedContacts = useRef<Record<string,Contact>>({})
  const active = calls.find(c => c.id === activeId && pending(c) && !ending.current.has(c.id))
    || calls.find(c => c.status === 'ringing' && !ending.current.has(c.id) && clock - time(c.created_at) < RING_MS)
    || calls.find(c => c.status === 'accepted' && !ending.current.has(c.id) && clock - time(c.accepted_at || c.created_at) < RESTORE_MS)
    || null
  recordRef.current = active
  const peerId = active ? (active.caller_id === user.id ? active.callee_id : active.caller_id) : null
  const person = peerId ? profiles[peerId] || savedContacts.current[peerId] : starting?.person
  const incoming = active?.status === 'ringing' && active.callee_id === user.id

  const enableSound = useCallback(async () => {
    try {
      const Context = window.AudioContext || (window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
      if (!Context) return
      let audio = audioRef.current
      if (!audio || audio.state === 'closed') { audio = new Context(); audioRef.current = audio }
      if (audio.state !== 'running') await audio.resume()
      if (mounted.current) setSoundReady(audio.state === 'running')
    } catch { /* Browser can require a new gesture. */ }
  }, [])
  useEffect(() => {
    const unlock = () => { void enableSound() }
    window.addEventListener('pointerdown', unlock, {passive:true})
    window.addEventListener('keydown', unlock)
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [enableSound])

  const refreshCalls = useCallback(async () => {
    const seq = ++fetchSeq.current
    const { data, error } = await client.from('call_sessions').select('*')
      .or(`caller_id.eq.${user.id},callee_id.eq.${user.id}`).order('created_at', {ascending:false}).limit(80)
    if (!mounted.current || seq !== fetchSeq.current) return
    setLoading(false)
    if (error) { setIssue('Calls could not load. Confirm the calling SQL setup has been run in Supabase. ' + error.message); return }
    const rows = (data || []) as CallRecord[]
    setCalls(rows)
    // Remove stale/answered call banners when this device can verify the record.
    if('serviceWorker' in navigator)void navigator.serviceWorker.getRegistration().then(async reg=>{
      for(const notification of await reg?.getNotifications?.()||[]){
        if(!notification.tag.startsWith('jk-call-'))continue
        const known=rows.find(call=>notification.tag==='jk-call-'+call.id)
        if(known&&(known.status!=='ringing'||Date.now()-time(known.created_at)>=RING_MS))notification.close()
      }
    }).catch(()=>{})
    setIssue(prev=>prev.startsWith('Calls could not load.')?'':prev)
    const missing = [...new Set(rows.map(c=>c.caller_id===user.id?c.callee_id:c.caller_id))].filter(id=>!savedContacts.current[id])
    if (missing.length) {
      const {data:p} = await client.from('profiles').select('id,full_name,username,avatar_url').in('id',missing)
      if (mounted.current && p) {
        for(const item of p) savedContacts.current[item.id]=item
        setProfiles(prev=>({...prev,...Object.fromEntries(p.map(item=>[item.id,item]))}))
      }
    }
  },[client,user.id])

  const refreshFriends = useCallback(async () => {
    const {data:rels,error} = await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted')
      .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
    if (!mounted.current) return
    if (error) {setIssue('Could not load contacts: '+error.message);return}
    const ids = [...new Set((rels||[]).map(r=>r.sender_id===user.id?r.receiver_id:r.sender_id))]
    if(!ids.length){setContacts([]);return}
    const {data,error:profileError}=await client.from('profiles').select('id,full_name,username,avatar_url').in('id',ids)
    if(!mounted.current)return
    if(profileError){setIssue('Could not load contacts: '+profileError.message);return}
    const list=(data||[]).filter(p=>p.id!==user.id) as Contact[]
    list.sort((a,b)=>displayName(a).localeCompare(displayName(b)))
    setContacts(list)
    for(const item of list)savedContacts.current[item.id]=item
    setProfiles(prev=>({...prev,...Object.fromEntries(list.map(item=>[item.id,item]))}))
  },[client,user.id])

  const refresh = useCallback(async()=>{await Promise.all([refreshCalls(),refreshFriends()])},[refreshCalls,refreshFriends])
  const disconnect = useCallback(async () => {
    generation.current++
    const room=roomRef.current
    roomRef.current=null
    roomCall.current=null
    cameraOperation.current=null
    for(const [track,element] of attached.current){track.detach(element);element.remove()}
    attached.current.clear()
    if(localRef.current) localRef.current.srcObject=null
    if(room) {try {await room.disconnect(true)}catch{/* already closed */}}
    if(mounted.current){setMediaState('idle');setMicOn(false);setCameraOn(false);setCameraBusy(false);setCameraDirection('user');setRemoteVideo(false);setFitVideo(false);setPlaybackBlocked(false);setConnectedAt(null)}
  },[])

  useEffect(() => {
    mounted.current=true
    void refresh()
    const channel=client.channel('jk-global-calls-'+user.id+'-'+crypto.randomUUID())
      .on('postgres_changes',{event:'*',schema:'public',table:'call_sessions',filter:`callee_id=eq.${user.id}`},()=>{void refreshCalls()})
      .on('postgres_changes',{event:'*',schema:'public',table:'call_sessions',filter:`caller_id=eq.${user.id}`},()=>{void refreshCalls()})
      .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:`receiver_id=eq.${user.id}`},()=>{void refreshFriends()})
      .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:`sender_id=eq.${user.id}`},()=>{void refreshFriends()})
      .subscribe(status=>{if(status==='SUBSCRIBED') void refreshCalls()})
    // Realtime is fast, but polling also works after a dropped socket/reconnect.
    const poll=window.setInterval(()=>{void refreshCalls()},3500)
    const tick=window.setInterval(()=>setClock(Date.now()),1000)
    const focus=()=>{void refresh()}
    window.addEventListener('focus',focus)
    const pushOpen=(event:MessageEvent)=>{if(event.data?.type==='JK_OPEN_CALL'||event.data?.type==='JK_INCOMING_CALL_PUSH'){setClock(Date.now());void refreshCalls();void enableSound()}}
    navigator.serviceWorker?.addEventListener('message',pushOpen)
    document.addEventListener('visibilitychange',focus)
    return ()=>{
      mounted.current=false;fetchSeq.current++
      window.clearInterval(poll);window.clearInterval(tick)
      navigator.serviceWorker?.removeEventListener('message',pushOpen);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus)
      void client.removeChannel(channel);void disconnect()
      const audio=audioRef.current;audioRef.current=null;if(audio)void audio.close().catch(()=>{})
    }
  },[client,user.id,refresh,refreshCalls,refreshFriends,disconnect,enableSound])

  useEffect(()=>{
    if (active && active.id!==activeId)setActiveId(active.id)
    if (!active && activeId){setActiveId(null)}
    if(roomCall.current && roomCall.current!==active?.id){void disconnect();attempted.current=null}
  },[active?.id,activeId,disconnect])

  // Ringtones are original synthesized tones, not recordings of another app.
  useEffect(()=>{
    if(active?.status!=='ringing'||!soundReady)return
    const audio=audioRef.current
    if(!audio)return
    const oscillators=new Set<OscillatorNode>()
    const ring=()=>{
      if(audio.state!=='running')return
      const base=audio.currentTime
      const notes=incoming?[660,880,660]:[440,480]
      notes.forEach((freq,i)=>{
        const osc=audio.createOscillator(), gain=audio.createGain(), begin=base+i*0.18
        osc.type='sine';osc.frequency.value=freq
        gain.gain.setValueAtTime(0,begin);gain.gain.linearRampToValueAtTime(0.10,begin+0.03)
        gain.gain.exponentialRampToValueAtTime(0.001,begin+0.16)
        osc.connect(gain);gain.connect(audio.destination)
        oscillators.add(osc);osc.onended=()=>{oscillators.delete(osc);osc.disconnect();gain.disconnect()}
        osc.start(begin);osc.stop(begin+0.17)
      })
    }
    ring();const interval=window.setInterval(ring,incoming?1700:2400)
    return ()=>{window.clearInterval(interval);for(const osc of oscillators)try{osc.stop()}catch{}}
  },[active?.id,active?.status,incoming,soundReady])

  const merge=(row:CallRecord)=>{
    fetchSeq.current++
    setCalls(prev=>[row,...prev.filter(c=>c.id!==row.id)].sort((a,b)=>time(b.created_at)-time(a.created_at)))
  }
  const updateStatus=async(call:CallRecord,status:CallStatus)=>{
    const patch:Record<string,string>={status}
    if(status==='accepted')patch.accepted_at=new Date().toISOString()
    else patch.ended_at=new Date().toISOString()
    const {data,error}=await client.from('call_sessions').update(patch).eq('id',call.id).eq('status',call.status).select('*').maybeSingle()
    if(error)throw new Error(error.message)
    if(data)merge(data as CallRecord)
    else await refreshCalls()
    return data as CallRecord|null
  }

  useEffect(()=>{
    const expired=calls.filter(c=>c.status==='ringing'&&clock-time(c.created_at)>=RING_MS&&!ending.current.has(c.id))
    for(const call of expired){
      ending.current.add(call.id)
      void updateStatus(call,'missed').catch(()=>{}).finally(()=>{ending.current.delete(call.id);void refreshCalls()})
    }
  },[clock,calls])

  async function startCall(contact:Contact, kind:CallKind){
    if(!isOnline()){setIssue('You are offline. Connect to the internet to call.');return}
    if(busyRef.current || recordRef.current){setIssue('Finish the current call before starting another.');return}
    busyRef.current=true;setBusy(true);setIssue('');setMediaIssue('');setStarting({person:contact,kind})
    savedContacts.current[contact.id]=contact
    void enableSound()
    try{
      const id=crypto.randomUUID()
      const {data,error}=await client.from('call_sessions').insert({
        id,caller_id:user.id,callee_id:contact.id,room_name:'jk-call-'+id,call_type:kind,status:'ringing'
      }).select('*').single()
      if(error)throw new Error(error.message)
      const row=data as CallRecord
      void notifyIncomingCall(row.id)
      if(!mounted.current)return
      armed.current.add(row.id);attempted.current=null;merge(row);setActiveId(row.id)
      void refreshCalls()
    }catch(e){if(mounted.current)setIssue('Call could not start: '+errorText(e))}
    finally {busyRef.current=false;if(mounted.current){setBusy(false);setStarting(null)}}
  }

  async function enableCamera(room:Room,facing:CameraFacing,current:()=>boolean){
    if(!navigator.mediaDevices?.getUserMedia)throw new DOMException('Camera access unavailable','NotAllowedError')
    const native=await acquireCamera(facing,options=>navigator.mediaDevices.getUserMedia(options),current)
    let published=false
    try{
      const lk=await import('livekit-client')
      if(!current())return
      const track=new lk.LocalVideoTrack(native,undefined,false)
      const publication=await room.localParticipant.publishTrack(track,{source:lk.Track.Source.Camera,videoCodec:'vp8',simulcast:false})
      published=true
      if(!current()){await room.localParticipant.unpublishTrack(track,true).catch(()=>{});return}
      if(!publication.videoTrack)throw Error('Camera publication missing')
      if(localRef.current){track.attach(localRef.current);void localRef.current.play().catch(()=>{})}
      setCameraDirection(cameraFacing(native.getSettings(),native.label)||facing)
      setCameraOn(true);setMediaIssue('')
    }finally{if(!published)native.stop()}
  }
  async function connect(call:CallRecord){
    if(!mounted.current||roomRef.current||roomCall.current||recordRef.current?.id!==call.id||call.status!=='accepted')return
    const attempt=++generation.current
    roomCall.current=call.id;attempted.current=call.id
    setMediaState('connecting');setMediaIssue('');setConnectedAt(null);setRemoteVideo(false);setCameraDirection('user');setCameraBusy(call.call_type==='video')
    const valid=()=>mounted.current&&generation.current===attempt&&recordRef.current?.id===call.id&&recordRef.current?.status==='accepted'
    let room:Room|null=null
    try{
      const getJoin=async()=>{
        const {data:{session}}=await client.auth.getSession()
        if(!session?.access_token)throw new CallConnectionError('Sign in again to join this call.')
        const res=await fetch('/.netlify/functions/livekit-token',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({callId:call.id})})
        const payload=await res.json().catch(()=>({}))
        if(!res.ok){
          const messages:Record<string,string>={
            AUTH_REQUIRED:'Your login session expired. Sign in again.',
            LIVEKIT_CREDENTIALS:'Calling service setup needs attention. LiveKit rejected the project credentials.',
            LIVEKIT_CONFIG:'Calling service setup is incomplete.',
            LIVEKIT_URL:'Calling service setup needs attention. The LiveKit project URL is incorrect.',
            SERVER_CONFIG:'Calling service setup is incomplete.',
            LIVEKIT_UNAVAILABLE:'The calling service is temporarily unavailable. Please try again.',
            CALL_NOT_ACCEPTED:'This call is no longer available to join.',
          }
          throw new CallConnectionError(messages[payload.code]||'Could not prepare the call. Please try again.')
        }
        if(typeof payload.serverUrl!=='string'||!payload.serverUrl.startsWith('wss://')||typeof payload.token!=='string'||payload.token.split('.').length!==3)
          throw new CallConnectionError('The calling service returned incomplete connection details.')
        return payload as {serverUrl:string;token:string}
      }
      const lk=await import('livekit-client')
      if(!valid())return
      for(let retry=0;retry<2;retry++){
        const payload=await getJoin()
        if(!valid())return
        room=new lk.Room({adaptiveStream:true,dynacast:true})
        roomRef.current=room
        const thisRoom=room
        let joined=false, micReady=false
        const current=()=>valid()&&roomRef.current===thisRoom
        const onParticipant=()=>{
          if(!current()||!micReady)return
          if(thisRoom.remoteParticipants.size){setMediaState('connected');setConnectedAt(prev=>prev||Date.now())}
          else {setMediaState('waiting');setConnectedAt(null)}
        }
        const updateRemoteVideo=()=>{
          if(current())setRemoteVideo([...attached.current.keys()].some(track=>track.kind===lk.Track.Kind.Video&&!track.isMuted))
        }
        const attachTrack=(track:RemoteTrack)=>{
          if(!current()||attached.current.has(track)||!remoteRef.current)return
          const el=track.attach()
          el.autoplay=true
          if(el instanceof HTMLVideoElement)el.playsInline=true
          attached.current.set(track,el);remoteRef.current.appendChild(el);updateRemoteVideo()
          if(el instanceof HTMLAudioElement){
            el.muted=false;el.volume=1
            void el.play().catch(()=>{if(current()&&!thisRoom.canPlaybackAudio)setPlaybackBlocked(true)})
          }
        }
        room.on(lk.RoomEvent.TrackSubscribed,attachTrack)
        room.on(lk.RoomEvent.TrackUnsubscribed,track=>{
          const el=attached.current.get(track);if(el){track.detach(el);el.remove();attached.current.delete(track)}
          updateRemoteVideo()
        })
        room.on(lk.RoomEvent.TrackMuted,updateRemoteVideo)
        room.on(lk.RoomEvent.TrackUnmuted,updateRemoteVideo)
        room.on(lk.RoomEvent.ParticipantConnected,onParticipant)
        room.on(lk.RoomEvent.ParticipantDisconnected,()=>{onParticipant();updateRemoteVideo()})
        room.on(lk.RoomEvent.Reconnecting,()=>{if(current())setMediaState('reconnecting')})
        room.on(lk.RoomEvent.Reconnected,()=>{if(current()){onParticipant();updateRemoteVideo();setPlaybackBlocked(!thisRoom.canPlaybackAudio)}})
        room.on(lk.RoomEvent.AudioPlaybackStatusChanged,()=>{if(current())setPlaybackBlocked(!thisRoom.canPlaybackAudio)})
        room.on(lk.RoomEvent.Disconnected,()=>{
          // Initial connection failures are handled below, including one fresh
          // token retry. Do not let the SDK's early event clear this attempt.
          if(joined&&current()){
            roomRef.current=null;roomCall.current=null;cameraOperation.current=null
            for(const [track,element] of attached.current){track.detach(element);element.remove()}
            attached.current.clear();if(localRef.current)localRef.current.srcObject=null
            setMicOn(false);setCameraOn(false);setCameraBusy(false);setRemoteVideo(false);setPlaybackBlocked(false);setConnectedAt(null)
            setMediaState('failed');setMediaIssue('Connection ended. Tap Retry call or End call.')
          }
        })
        try{
          await room.connect(payload.serverUrl,payload.token,{autoSubscribe:true})
        }catch(e){
          if(roomRef.current===room)roomRef.current=null
          await room.disconnect(true).catch(()=>{})
          room=null
          if(valid()&&retry===0&&invalidSignalToken(e))continue
          throw e
        }
        if(!valid()){await room.disconnect(true);return}
        joined=true
        // Attachment events are normally emitted during join; explicitly check
        // publications already received, to cover rapid simultaneous joins.
        for(const participant of room.remoteParticipants.values()){
          for(const publication of participant.trackPublications.values()){
            if(publication.track)attachTrack(publication.track as RemoteTrack)
          }
        }
        // Publish the microphone on BOTH participants before announcing a
        // connected call. The browser still requires permission from its user.
        await room.localParticipant.setMicrophoneEnabled(true)
        if(!current()){await room.disconnect(true);return}
        micReady=true;setMicOn(true);onParticipant()
        try{await room.startAudio()}catch{}
        if(current())setPlaybackBlocked(!room.canPlaybackAudio)
        if(call.call_type==='video'){
          const operation=Symbol()
          cameraOperation.current=operation;setCameraBusy(true)
          try{
            await enableCamera(room,'user',()=>current()&&cameraOperation.current===operation)
          }catch(e){if(current()){setCameraOn(false);setMediaIssue(cameraError(e))}}
          finally{if(cameraOperation.current===operation){cameraOperation.current=null;if(current())setCameraBusy(false)}}
        }
        if(current())onParticipant()
        return
      }
    }catch(e){
      if(valid()){
        roomRef.current=null;roomCall.current=null;cameraOperation.current=null
        for(const [track,element] of attached.current){track.detach(element);element.remove()}
        attached.current.clear();if(localRef.current)localRef.current.srcObject=null
        if(room)try{await room.disconnect(true)}catch{}
        setMediaState('failed');setMediaIssue(friendlyMediaError(e));setMicOn(false);setCameraOn(false);setCameraBusy(false);setRemoteVideo(false);setConnectedAt(null)
      }else if(room)void room.disconnect(true).catch(()=>{})
    }finally{
      if(roomCall.current===call.id&&!roomRef.current&&generation.current===attempt)roomCall.current=null
    }
  }
  useEffect(()=>{
    if(!active||active.status!=='accepted'||!armed.current.has(active.id)||attempted.current===active.id)return
    void connect(active)
  },[active?.id,active?.status])

  async function answer(call:CallRecord){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setIssue('');setMediaIssue('');void enableSound()
    armed.current.add(call.id);attempted.current=null
    try{const row=await updateStatus(call,'accepted');if(row)setActiveId(row.id);else armed.current.delete(call.id)}
    catch(e){armed.current.delete(call.id);setIssue('Could not answer: '+errorText(e))}
    finally{busyRef.current=false;setBusy(false)}
  }
  async function finish(call:CallRecord,status:'rejected'|'ended'){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setIssue('')
    armed.current.delete(call.id);attempted.current=null
    ending.current.add(call.id)
    await disconnect()
    try{
      const row=await updateStatus(call,status)
      if(!row&&status==='ended'){
        // A recipient may answer just as the caller cancels. End the newly
        // accepted record rather than leaving an orphaned accepted call.
        const {data:latest,error}=await client.from('call_sessions').select('*').eq('id',call.id).maybeSingle()
        if(error)throw new Error(error.message)
        if(latest&&latest.status==='accepted')await updateStatus(latest as CallRecord,'ended')
      }
      setActiveId(null)
    }catch(e){setIssue('Could not update this call: '+errorText(e))}
    finally{ending.current.delete(call.id);busyRef.current=false;setBusy(false);void refreshCalls()}
  }
  async function toggleMic(){
    const room=roomRef.current;if(!room)return
    try{await room.localParticipant.setMicrophoneEnabled(!micOn);if(roomRef.current===room)setMicOn(!micOn)}
    catch(e){setMediaIssue(errorText(e))}
  }
  async function toggleCamera(){
    const room=roomRef.current;if(!room||cameraOperation.current||recordRef.current?.call_type!=='video')return
    const operation=Symbol();cameraOperation.current=operation;setCameraBusy(true);setMediaIssue('')
    const current=()=>roomRef.current===room&&cameraOperation.current===operation
    try{
      if(cameraOn){
        const track=room.localParticipant.getTrackPublication('camera' as import('livekit-client').Track.Source)?.videoTrack
        if(track){if(localRef.current)track.detach(localRef.current);await room.localParticipant.unpublishTrack(track,true)}
        if(!current())return
        if(localRef.current)localRef.current.srcObject=null
        setCameraOn(false)
      }else{
        await enableCamera(room,cameraDirection,current)
      }
    }catch(e){if(current())setMediaIssue(cameraError(e))}
    finally{if(current()){cameraOperation.current=null;setCameraBusy(false)}}
  }
  async function switchCamera(){
    const room=roomRef.current;if(!room||cameraOperation.current||recordRef.current?.call_type!=='video')return
    const operation=Symbol();cameraOperation.current=operation;setCameraBusy(true);setMediaIssue('')
    const current=()=>roomRef.current===room&&cameraOperation.current===operation
    try{
      if(!cameraOn){const wanted=oppositeCamera(cameraDirection);setCameraDirection(wanted);await enableCamera(room,wanted,current);return}
      const lk=await import('livekit-client')
      if(!current())return
      const track=room.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.videoTrack
      if(!track)throw new Error('Camera not available')
      const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Mac/i.test(navigator.platform))||window.matchMedia('(pointer: coarse)').matches
      const result=mobile
        ? await flipMobileCamera(track,cameraDirection,options=>navigator.mediaDevices.getUserMedia(options),()=>navigator.mediaDevices.enumerateDevices(),current)
        : await flipVideoTrack(track,cameraDirection,()=>navigator.mediaDevices.enumerateDevices(),current)
      if(!current())return
      setCameraDirection(result.facing)
      if(result.available){
        if(localRef.current){track.attach(localRef.current);void localRef.current.play().catch(()=>{})}
        if(!result.changed)setMediaIssue('No other camera could be selected. Your current camera is still on.')
      }else{
        await room.localParticipant.setCameraEnabled(false).catch(()=>{})
        if(!current())return
        await room.localParticipant.unpublishTrack(track,true).catch(()=>{})
        if(!current())return
        if(localRef.current){track.detach(localRef.current);localRef.current.srcObject=null}
        setCameraOn(false);setMediaIssue('Could not switch cameras. Tap Camera on to try again.')
      }
    }catch(e){if(current())setMediaIssue(cameraError(e))}
    finally{if(current()){cameraOperation.current=null;setCameraBusy(false)}}
  }
  const nameFor=(id:string)=>displayName(profiles[id]||savedContacts.current[id])
  const elapsed=connectedAt?Math.max(0,Math.floor((clock-connectedAt)/1000)):0
  const timer=`${Math.floor(elapsed/60).toString().padStart(2,'0')}:${(elapsed%60).toString().padStart(2,'0')}`
  const description=starting?'Starting call…':active?.status==='ringing'?(incoming?(active.call_type==='video'?'Incoming video call':'Incoming voice call'):'Ringing…'):mediaState==='connected'?timer:mediaState==='waiting'?'Waiting for your contact to join…':mediaState==='reconnecting'?'Reconnecting…':mediaState==='failed'?'Could not connect':mediaState==='connecting'?'Connecting…':'Ready to join'
  const video=(active?.call_type||starting?.kind)==='video'
  const showModal=!!active||!!starting
  useEffect(()=>{if(showModal)window.dispatchEvent(new Event('jk-call-opened'))},[showModal])
  const videoActive=video&&active?.status==='accepted'
  const showRemoteVideo=videoActive&&remoteVideo
  const showLocalVideo=videoActive&&cameraOn
  const controlsReady=!!roomRef.current&&mediaState!=='connecting'&&mediaState!=='failed'
  useEffect(()=>{
    if(!showModal)return
    const previous=document.activeElement
    const oldOverflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    dialogRef.current?.focus({preventScroll:true})
    return()=>{
      document.body.style.overflow=oldOverflow
      if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})
    }
  },[showModal])
  return <CallingContext.Provider value={{startCall,contacts,calls:calls.filter(c=>!hiddenCallIds.has(c.id)),userId:user.id,nameFor,refresh,enableSound,soundReady,busy:busy||!!active||!!starting,issue,loading,hiddenCallIds,hideCalls,hideMissedCalls,hiding}}>
    {children}
    {showModal&&createPortal(<div className={`jk-call-overlay ${incoming?'incoming-call-overlay':''}`}><section ref={dialogRef} tabIndex={-1} className={`jk-call-dialog ${videoActive?'video-call':''} ${incoming?'incoming-call-screen':''} ${showRemoteVideo?'has-remote-video':''} ${showLocalVideo?'has-local-video':''}`} role="dialog" aria-modal="true" aria-label={incoming?'Incoming call':'JK Connect call'} onKeyDown={e=>{
        if(e.key!=='Tab')return
        const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        if(!buttons.length){e.preventDefault();return}
        if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===e.currentTarget)){e.preventDefault();buttons[buttons.length-1].focus()}
        else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus()}
      }}>
      <header className="jk-call-header"><span className="jk-call-brand"><img src="/pwa-192.png" alt=""/>JK Connect</span><div className="jk-call-header-controls"><span className="jk-call-kind">{video?<Video size={15}/>:<Phone size={15}/>} {video?'Video':'Voice'} call</span>{showRemoteVideo&&<button className="jk-call-fit" type="button" aria-label={fitVideo?'Fill video screen':'Fit entire video'} title={fitVideo?'Fill screen':'Fit entire video'} aria-pressed={fitVideo} onClick={()=>setFitVideo(v=>!v)}>{fitVideo?<Maximize2 size={17}/>:<Minimize2 size={17}/>}</button>}</div></header>
      {active?.status==='accepted'&&<div className={`jk-call-stream ${video?'video':'audio'} ${remoteVideo?'remote-on':''} ${fitVideo?'fit-video':''}`}><div className="jk-call-remote" ref={remoteRef}/>{video&&<div className={`jk-call-preview ${cameraOn?'':'camera-off'}`}><video className={`jk-call-local ${cameraDirection==='user'?'mirror':''}`} ref={localRef} autoPlay muted playsInline/><span>You</span></div>}</div>}
      <div className="jk-call-main">
        <div className={`jk-call-person ${active?.status==='ringing'?'ringing':''}`}><Avatar person={person}/><h2>{displayName(person)}</h2>{person?.username&&<span className="jk-call-username">@{person.username}</span>}<p role="status">{description}</p></div>
        <div className="jk-call-notices">
          {mediaIssue&&<p role="alert" className="jk-call-message">{mediaIssue}</p>}
          {issue&&<p role="alert" className="jk-call-message">{issue}</p>}
          {active?.status==='ringing'&&!soundReady&&<button className="jk-call-sound" onClick={()=>void enableSound()}><Volume2 size={18}/> Enable ringing sound</button>}
          {playbackBlocked&&<button className="jk-call-sound" onClick={()=>void roomRef.current?.startAudio().then(()=>setPlaybackBlocked(false)).catch(()=>setPlaybackBlocked(true))}><Volume2 size={18}/> Enable call audio</button>}
        </div>
      </div>
      <div className="jk-call-actions">
        {active?.status==='ringing'&&incoming&&<button disabled={busy} className="jk-call-control answer" onClick={()=>void answer(active)}><PhoneIncoming/><span>Answer</span></button>}
        {active?.status==='accepted'&&<><button disabled={!controlsReady} className="jk-call-control" onClick={()=>void toggleMic()} aria-label={micOn?'Mute microphone':'Unmute microphone'}>{micOn?<Mic/>:<MicOff/>}<span>{micOn?'Mute':'Unmute'}</span></button>{video&&<><button disabled={cameraBusy||!controlsReady} className="jk-call-control" onClick={()=>void toggleCamera()} aria-label={cameraOn?'Turn camera off':'Turn camera on'}>{cameraOn?<Video/>:<VideoOff/>}<span>{cameraOn?'Camera off':'Camera on'}</span></button><button disabled={cameraBusy||!controlsReady} className="jk-call-control" onClick={()=>void switchCamera()} aria-label="Switch front or back camera"><SwitchCamera/><span>Flip camera</span></button></>}</>}
        {active?.status==='accepted'&&controlsReady&&<AudioOutput room={roomRef.current} onError={setMediaIssue}/>}
        {active?.status==='accepted'&&!roomRef.current&&mediaState!=='connecting'&&<button className="jk-call-control answer" onClick={()=>{void enableSound();armed.current.add(active.id);attempted.current=null;void connect(active)}}><Phone/><span>{mediaState==='failed'?'Retry call':'Join call'}</span></button>}
        {active&&<button disabled={busy} className="jk-call-control hangup" onClick={()=>void finish(active,incoming?'rejected':'ended')}><PhoneOff/><span>{incoming?'Decline':active.status==='ringing'?'Cancel':'End call'}</span></button>}
      </div>
    </section></div>,document.body)}
    {!showModal&&issue&&createPortal(<div className="jk-call-toast" role="alert"><span>{issue}</span><button aria-label="Dismiss" onClick={()=>setIssue('')}><X size={18}/></button></div>,document.body)}
  </CallingContext.Provider>
}

export function CallsPage(){
  const c=useCalling()
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState<'all'|'missed'>('all')
  const [showContacts,setShowContacts]=useState(false)
  const [selectedIds,setSelectedIds]=useState<string[]>([])
  const matches=c.contacts.filter(p=>p.id!==c.userId&&[p.full_name,p.username].some(v=>(v||'').toLowerCase().includes(query.trim().replace(/^@/,'').toLowerCase())))
  const shown=c.calls.filter(row=>filter==='all'||isMissedFor(row,c.userId))
  const missed=c.calls.filter(row=>isMissedFor(row,c.userId))
  const allSelected=shown.length>0&&shown.every(row=>selectedIds.includes(row.id))
  function toggleCall(id:string){setSelectedIds(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])}
  async function removeSelected(){
    if(!selectedIds.length||c.hiding)return
    if(!window.confirm(`Remove ${selectedIds.length} selected call(s) from your history?`))return
    await c.hideCalls(selectedIds);setSelectedIds([])
  }
  return <section className="social-panel jk-calls-page">
    <div className="social-heading"><div><h1>Calls</h1><p>Connect with friends by name or username, using the internet.</p></div><button className="small-action" onClick={()=>void c.refresh()}><RefreshCw size={15}/> Refresh</button></div>
    {!c.soundReady&&<button className="jk-call-sound" onClick={()=>void c.enableSound()}><Volume2 size={18}/> Enable ringing sound</button>}
    {c.issue&&<p className="notice" role="alert">{c.issue}</p>}
    <GroupCalls contacts={c.contacts} userId={c.userId} directBusy={c.busy}/><div className="jk-call-list-title"><h2>New call</h2><button className="small-action" onClick={()=>setShowContacts(v=>!v)}>{showContacts?'Close':'Choose contact'}</button></div>
    {showContacts&&<><label className="jk-call-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name or @username" aria-label="Search calling contacts"/></label>
      <div className="jk-call-list">{matches.map(p=><div className="jk-call-row" key={p.id}><Avatar person={p} expandable/><div className="jk-call-row-name"><b>{displayName(p)}</b>{p.username&&<small>@{p.username}</small>}</div><button className="jk-call-icon" disabled={c.busy} title="Voice call" aria-label={'Voice call '+displayName(p)} onClick={()=>void c.startCall(p,'audio')}><Phone size={19}/></button><button className="jk-call-icon" disabled={c.busy} title="Video call" aria-label={'Video call '+displayName(p)} onClick={()=>void c.startCall(p,'video')}><Video size={19}/></button></div>)}
      {!matches.length&&<p className="muted">{c.loading?'Loading contacts…':query?'No matching connected friends.':'Add and accept a friend first. You do not need their phone number.'}</p>}</div></>}
    <div className="jk-call-list-title"><h2>Recent calls</h2><div className="jk-call-filter"><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All</button><button className={filter==='missed'?'active':''} onClick={()=>setFilter('missed')}>Missed</button></div></div>
    <div className="jk-call-bulk-actions"><button className="small-action" type="button" onClick={()=>setSelectedIds(allSelected?[]:shown.map(row=>row.id))}>{allSelected?'Clear selection':'Select all'}</button>{selectedIds.length>0&&<button className="small-action jk-clear-missed" type="button" disabled={c.hiding} onClick={()=>void removeSelected()}><Trash2 size={15}/> Delete selected ({selectedIds.length})</button>}</div>
    {missed.length>0&&<button className="small-action jk-clear-missed" disabled={c.hiding} onClick={()=>{if(window.confirm('Remove all missed calls from your history?'))void c.hideCalls(missed.map(row=>row.id))}}><Trash2 size={15}/> Clear missed calls</button>}
    <div className="jk-call-list">{shown.map(row=>{
      const outgoing=row.caller_id===c.userId,id=outgoing?row.callee_id:row.caller_id,contact=c.contacts.find(p=>p.id===id),selected=selectedIds.includes(row.id)
      return <div className={`jk-call-row ${selected?'selected':''}`} key={row.id}><button className="jk-call-select" type="button" aria-label={selected?'Deselect call':'Select call'} aria-pressed={selected} onClick={()=>toggleCall(row.id)}>{selected?'✓':'○'}</button><span className={'jk-history-icon '+(isMissedFor(row,c.userId)?'missed':'')}>{isMissedFor(row,c.userId)?<PhoneMissed size={20}/>:outgoing?<PhoneOutgoing size={20}/>:<PhoneIncoming size={20}/>}</span><button type="button" className="jk-call-row-name jk-call-back-row" disabled={!contact||c.busy} onClick={()=>{if(contact)void c.startCall(contact,row.call_type)}}><b>{c.nameFor(id)}</b><small>{outgoing?'Outgoing':'Incoming'} · {row.call_type==='video'?'Video':'Voice'} · {effectiveMissed(row)?(outgoing?'unanswered':'missed'):row.status} · {new Date(row.created_at).toLocaleString()}</small></button><button className="jk-call-icon jk-delete-call" disabled={c.hiding} aria-label="Remove call from your history" title="Remove call from your history" onClick={()=>void c.hideCalls([row.id])}><Trash2 size={17}/></button>{contact&&<button className="jk-call-icon" disabled={c.busy} aria-label={'Call '+c.nameFor(id)+' again'} onClick={()=>void c.startCall(contact,row.call_type)}>{row.call_type==='video'?<Video size={18}/>:<Phone size={18}/>}</button>}</div>
    })}{!shown.length&&<p className="muted">{c.loading?'Loading calls…':'No calls in this list yet.'}</p>}</div>
    <p className="muted">Works over Wi-Fi or mobile data on any network. Ordinary telephone calls to people outside JK Connect are not currently available.</p>
  </section>
}
