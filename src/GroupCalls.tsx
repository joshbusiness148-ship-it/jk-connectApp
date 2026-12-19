import {useEffect,useRef,useState,useCallback} from 'react'
import {createPortal} from 'react-dom'
import {Users,Mic,MicOff,Video,VideoOff,SwitchCamera,PhoneOff,Copy,X} from 'lucide-react'
import {Room,RoomEvent,Track} from 'livekit-client'
import type {RemoteTrack,RemoteTrackPublication,RemoteParticipant} from 'livekit-client'
import {supabase} from './lib/supabase'
import {isOnline} from './lib/connectivity'
import {AudioOutput} from './AudioOutput'
type Friend={id:string;full_name?:string|null;username?:string|null}
type RoomInfo={id:string;hostId:string;kind:'audio'|'video';createdAt:number;expiresAt:number;ended:boolean}
async function api(body:Record<string,unknown>){const {data}=await supabase!.auth.getSession();if(!data.session?.access_token)throw Error('Sign in again.');const response=await fetch('/api/group-calls',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const result=await response.json();if(!response.ok)throw Error(result.error||'Group calls unavailable.');return result}
const label=(f?:Friend)=>f?.full_name||f?.username||'Friend'
function inviteUrl(id:string){const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('groupCall',id);return url.href}
export function GroupCalls({contacts,userId,directBusy}:{contacts:Friend[];userId:string;directBusy:boolean}){
 const [open,setOpen]=useState(false),[guests,setGuests]=useState<string[]>([]),[kind,setKind]=useState<'audio'|'video'>('audio'),[rooms,setRooms]=useState<RoomInfo[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[active,setActive]=useState<RoomInfo|null>(null),[room,setRoom]=useState<Room|null>(null),[mic,setMic]=useState(true),[camera,setCamera]=useState(false),[people,setPeople]=useState<string[]>([])
 const roomRef=useRef<Room|null>(null),tracks=useRef<HTMLDivElement|null>(null),preview=useRef<HTMLVideoElement|null>(null),generation=useRef(0),facing=useRef<'user'|'environment'>('user')
 const initial=new URL(location.href).searchParams.get('groupCall')
 const [linkId,setLinkId]=useState(initial||'')
 const refresh=useCallback(async()=>{if(!isOnline())return;try{setRooms((await api({action:'list'})).rooms||[])}catch(e){setNotice(e instanceof Error?e.message:'Could not load invitations.')}},[])
 useEffect(()=>{void refresh();window.addEventListener('online',refresh);return()=>window.removeEventListener('online',refresh)},[refresh])
 const leave=useCallback(()=>{generation.current++;const current=roomRef.current;roomRef.current=null;void current?.disconnect();setRoom(null);setActive(null);setPeople([]);setBusy(false);setMic(true);setCamera(false)},[])
 useEffect(()=>{window.addEventListener('jk-call-opened',leave);return()=>{window.removeEventListener('jk-call-opened',leave);generation.current++;void roomRef.current?.disconnect()}},[leave])
 useEffect(()=>{if(!active)return;const interval=window.setInterval(async()=>{if(active.expiresAt*1000<=Date.now()){leave();setNotice('This group call expired.');void refresh();return}try{const result=await api({action:'status',id:active.id});if(result.room.ended||result.room.expiresAt*1000<=Date.now()){leave();setNotice('This group call ended.');void refresh()}}catch{/* Do not end an existing media connection merely because status polling failed. */}},15000);return()=>clearInterval(interval)},[active,leave,refresh])
 async function create(){if(busy||directBusy||!guests.length)return;setBusy(true);setNotice('');try{const res=await api({action:'create',kind,guests});setRooms(prev=>[res.room,...prev]);setOpen(false);setGuests([]);setNotice('Invitation ready. Copy the link and share it with your invited friends.')}catch(e){setNotice(e instanceof Error?e.message:'Could not create call.')}finally{setBusy(false)}}
 async function share(id:string){try{await navigator.clipboard.writeText(inviteUrl(id));setNotice('Invitation link copied. Only invited signed-in friends can join.')}catch{setNotice('Copy this link: '+inviteUrl(id))}}
 async function join(id:string){
  if(busy||directBusy||!isOnline())return
  setBusy(true);setNotice('');const attempt=++generation.current
  let next:Room|undefined
  try{
   const data=await api({action:'join',id});if(attempt!==generation.current)return
   setActive(data.room);next=new Room({adaptiveStream:true,dynacast:true});roomRef.current=next
   const sync=()=>{if(next===roomRef.current)setPeople([...next!.remoteParticipants.keys()])}
   const attach=(track:RemoteTrack,_publication:RemoteTrackPublication,participant:RemoteParticipant)=>{
     if(next!==roomRef.current)return
     if(!tracks.current)return;const el=track.attach();el.dataset.identity=participant.identity;el.autoplay=true
     if(el instanceof HTMLVideoElement){el.playsInline=true;el.className='jk-group-video'}else{el.className='jk-group-audio'}
     tracks.current?.append(el);sync()
   }
   next.on(RoomEvent.TrackSubscribed,attach)
   next.on(RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(el=>el.remove()))
   next.on(RoomEvent.ParticipantConnected,sync);next.on(RoomEvent.ParticipantDisconnected,sync)
   next.on(RoomEvent.Disconnected,()=>{if(next===roomRef.current){leave();setNotice('Group call disconnected. You can rejoin while the invitation is active.')}})
   await next.connect(data.url,data.token)
   if(attempt!==generation.current){await next.disconnect();return}
   setRoom(next);sync()
   for(const participant of next.remoteParticipants.values())for(const publication of participant.trackPublications.values()){const track=publication.track;if(track&&!track.attachedElements.length)attach(track,publication,participant)}
   // Explicit join gesture. No automatic camera activation, and denied permissions do not stop listening.
   try{await next.localParticipant.setMicrophoneEnabled(true);setMic(true)}catch{setMic(false);setNotice('Microphone unavailable. You can still listen.')}
   try{await next.startAudio()}catch{setNotice('Tap Enable sound if you cannot hear anyone.')}
   setLinkId('');const u=new URL(location.href);u.searchParams.delete('groupCall');history.replaceState(history.state,'',u.href)
  }catch(e){void next?.disconnect();if(attempt===generation.current){leave();setNotice(e instanceof Error?e.message:'Could not join group call.')}}
  finally{if(attempt===generation.current)setBusy(false)}
 }
 async function toggleMic(){const r=roomRef.current;if(!r)return;try{await r.localParticipant.setMicrophoneEnabled(!mic);setMic(!mic)}catch{setNotice('Microphone permission required.')}}
 async function toggleCamera(){const r=roomRef.current;if(!r)return;try{await r.localParticipant.setCameraEnabled(!camera,{facingMode:facing.current});setCamera(!camera);const track=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;if(track&&preview.current)track.attach(preview.current);if(camera&&preview.current){if(track)track.detach(preview.current);preview.current.srcObject=null}}catch{setNotice('Camera unavailable.')}}
 async function flip(){const r=roomRef.current;if(!r||!camera)return;const next=facing.current==='user'?'environment':'user';try{const track=r.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;if(!track)throw Error();await track.restartTrack({facingMode:next});facing.current=next;if(preview.current)track.attach(preview.current)}catch{setNotice('Could not switch cameras on this device.')}}
 async function end(id:string){try{await api({action:'end',id});leave();void refresh();setNotice('Group call ended.')}catch(e){setNotice(e instanceof Error?e.message:'Could not end the room.')}}
 return <section className="jk-group-calls"><div className="jk-call-list-title"><h2>Group calls</h2><button className="small-action" disabled={directBusy} onClick={()=>setOpen(v=>!v)}><Users size={15}/> {open?'Close':'Create call link'}</button><button className="small-action" onClick={()=>void refresh()}>Refresh</button></div>
 {notice&&!active&&<p role="status" className="jk-detail">{notice}</p>}
 {linkId&&<div className="jk-directory-card"><div><h3>Call invitation</h3><p>Join only if you recognize the person who invited you.</p><button className="small-action" disabled={busy||directBusy} onClick={()=>void join(linkId)}>Join invited call</button><button className="small-action" onClick={()=>{setLinkId('');const u=new URL(location.href);u.searchParams.delete('groupCall');history.replaceState(history.state,'',u.href)}}>Dismiss</button></div></div>}
 {open&&<div className="jk-discover-form"><h3>Invite up to five friends</h3><label>Call type<select value={kind} onChange={e=>setKind(e.target.value as 'audio'|'video')}><option value="audio">Voice</option><option value="video">Video</option></select></label><div className="jk-group-guest-list">{contacts.filter(f=>f.id!==userId).map(f=><label key={f.id}><input type="checkbox" checked={guests.includes(f.id)} disabled={guests.length>=5&&!guests.includes(f.id)} onChange={e=>setGuests(prev=>e.target.checked?[...prev,f.id]:prev.filter(x=>x!==f.id))}/>{label(f)}</label>)}</div><button className="primary-button compact" disabled={busy||directBusy||!guests.length} onClick={()=>void create()}>Create invitation</button><p className="jk-detail">Only selected friends can join. Invitations expire after one hour; no phone number or public access.</p></div>}
 {rooms.map(r=><div className="jk-group-invitation" key={r.id}><div><b>{r.kind==='video'?'Video':'Voice'} group call</b><small>{r.hostId===userId?'Hosted by you':label(contacts.find(f=>f.id===r.hostId))} · Expires {new Date(r.expiresAt*1000).toLocaleTimeString()}</small></div><button className="small-action" disabled={busy||directBusy} onClick={()=>void join(r.id)}>Join</button>{r.hostId===userId&&<><button className="small-action" onClick={()=>void share(r.id)}><Copy size={15}/> Link</button><button className="small-action" onClick={()=>void end(r.id)}>End</button></>}</div>)}
 {active&&createPortal(<div className="jk-group-overlay" role="dialog" aria-modal="true" aria-label="Group call"><header><h2>{active.kind==='video'?'Video':'Voice'} group call</h2><button className="small-action" onClick={leave} aria-label="Leave group call"><X/></button></header><p>{room?people.length+1+' connected':'Connecting…'}</p><div className="jk-group-tracks" ref={tracks}/><video ref={preview} autoPlay muted playsInline className={camera?'jk-group-local':'jk-group-local hidden'}/><div className="jk-group-participants">{people.map(id=><span key={id}>{label(contacts.find(f=>f.id===id))}</span>)}</div>{notice&&<p role="status">{notice}</p>}<div className="jk-group-controls"><button disabled={!room} onClick={()=>void toggleMic()}>{mic?<Mic/>:<MicOff/>}{mic?'Mute':'Unmute'}</button>{active.kind==='video'&&<><button disabled={!room} onClick={()=>void toggleCamera()}>{camera?<Video/>:<VideoOff/>}{camera?'Camera off':'Camera on'}</button><button disabled={!camera} onClick={()=>void flip()}><SwitchCamera/>Flip</button></>}<AudioOutput room={room} onError={setNotice}/><button disabled={!room} onClick={()=>void room?.startAudio().catch(()=>setNotice('Sound could not start.'))}>Enable sound</button><button className="hangup" onClick={leave}><PhoneOff/>Leave</button>{active.hostId===userId&&<button className="hangup" onClick={()=>void end(active.id)}>End for all</button>}</div></div>,document.body)}
 </section>
}
