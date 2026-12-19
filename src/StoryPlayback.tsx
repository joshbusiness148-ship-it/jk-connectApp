import {storyStyle} from './lib/storyStyles'
import {useEffect,useRef,useState} from 'react'
import type {ReactNode,PointerEvent as ReactPointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {X,Play,Pause,Volume2,VolumeX,Mic,ChevronLeft,ChevronRight} from 'lucide-react'
import {storyKind} from './lib/storyMedia'
import {PHOTO_DURATION_MS,storyGesture} from './lib/storyPlayback'
import './story-playback.css'

type Story={id:string;media_url:string;caption?:string;music_url?:string;expires_at:string;profile?:{full_name?:string;username?:string;avatar_url?:string}}
type Props={story:Story;segmentCount:number;segmentIndex:number;blocked?:boolean;onNext:()=>void;onPrevious:()=>void;onClose:()=>void;children:ReactNode;sheet?:ReactNode}
export function StoryPlayback({story,segmentCount,segmentIndex,blocked=false,onNext,onPrevious,onClose,children,sheet}:Props){
  const kind=storyKind(story.media_url),timed=kind==='image'||kind==='text'
  const [ready,setReady]=useState(kind==='text'),[held,setHeld]=useState(false),[manual,setManual]=useState(false),[hidden,setHidden]=useState(document.hidden)
  const [progress,setProgress]=useState(0),[failed,setFailed]=useState(false),[needsPlay,setNeedsPlay]=useState(false),[muted,setMuted]=useState(false)
  const media=useRef<HTMLMediaElement|null>(null),music=useRef<HTMLAudioElement|null>(null)
  const elapsed=useRef(0),advanced=useRef(false),gesture=useRef<{id:number;x:number;y:number;at:number;localX:number;width:number}|null>(null)
  const callbacks=useRef({onNext,onPrevious,onClose})
  callbacks.current={onNext,onPrevious,onClose}
  const paused=held||manual||hidden||blocked||failed||needsPlay
  const latest=useRef({paused,ready});latest.current={paused,ready}
  function advance(){if(advanced.current)return;advanced.current=true;callbacks.current.onNext()}
  const advanceRef=useRef(advance);advanceRef.current=advance
  useEffect(()=>{
    const visibility=()=>setHidden(document.hidden)
    const release=()=>{gesture.current=null;setHeld(false)}
    document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',release)
    const previous=document.body.style.overflow;document.body.style.overflow='hidden'
    const expires=window.setTimeout(()=>advanceRef.current(),Math.max(0,Date.parse(story.expires_at)-Date.now()))
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',release);document.body.style.overflow=previous;window.clearTimeout(expires)}
  },[story.expires_at])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(blocked||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLButtonElement)return
      if(e.key==='Escape')callbacks.current.onClose()
      else if(e.key==='ArrowLeft'){e.preventDefault();callbacks.current.onPrevious()}
      else if(e.key==='ArrowRight'){e.preventDefault();advanceRef.current()}
      else if(e.key===' '){e.preventDefault();setManual(v=>!v)}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[blocked])
  useEffect(()=>{
    if(timed||!media.current)return
    const element=media.current
    element.muted=muted
    if(paused){element.pause();return}
    let cancelled=false
    if(element.ended){advanceRef.current();return}
    void element.play().catch(error=>{if(!cancelled&&error?.name!=='AbortError')setNeedsPlay(true)})
    return()=>{cancelled=true;element.pause()}
  },[timed,paused,muted])
  useEffect(()=>{
    const element=music.current
    if(!element)return
    element.muted=muted
    if(paused||!ready){element.pause();return}
    void element.play().catch(()=>{})
    return()=>element.pause()
  },[paused,ready,muted])
  useEffect(()=>{
    let frame=0,previous:number|null=null
    const tick=(now:number)=>{
      if(advanced.current)return
      const active=!latest.current.paused&&latest.current.ready&&!document.hidden
      if(timed){
        if(active&&previous!==null)elapsed.current+=Math.min(150,now-previous)
        const fraction=Math.min(1,elapsed.current/PHOTO_DURATION_MS)
        setProgress(fraction)
        if(fraction>=1&&active){advanceRef.current();return}
      }else{
        const element=media.current
        if(element&&Number.isFinite(element.duration)&&element.duration>0)setProgress(Math.min(1,element.currentTime/element.duration))
        if(active&&element?.ended){advanceRef.current();return}
      }
      previous=active?now:null
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)
  },[timed])
  function resumeMedia(){
    setNeedsPlay(false);setManual(false)
    if(!blocked&&!hidden&&media.current)void media.current.play().catch(error=>{if(error?.name!=='AbortError')setNeedsPlay(true)})
  }
  function begin(e:ReactPointerEvent<HTMLDivElement>){
    if(e.button!==0||gesture.current||blocked)return
    const bounds=e.currentTarget.getBoundingClientRect()
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now(),localX:e.clientX-bounds.left,width:bounds.width}
    e.currentTarget.setPointerCapture(e.pointerId)
    setHeld(true)
  }
  function release(e:ReactPointerEvent<HTMLDivElement>,cancelled=false){
    const start=gesture.current
    if(!start||start.id!==e.pointerId)return
    gesture.current=null;setHeld(false)
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
    if(cancelled)return
    const action=storyGesture(e.clientX-start.x,e.clientY-start.y,performance.now()-start.at,start.localX,start.width)
    if(action==='close')onClose()
    else if(action==='next')advance()
    else if(action==='previous')onPrevious()
  }
  const name=story.profile?.full_name||story.profile?.username||'JK Connect member'
  return createPortal(<div className="story-viewer jk-playback-overlay" role="dialog" aria-modal="true" aria-label="My Day update">
    <div className="story-viewer-card jk-playback-card">
      <div className="jk-playback-progress" aria-label={`Update ${segmentIndex+1} of ${segmentCount}`}>{Array.from({length:segmentCount},(_,i)=><span key={i}><i style={{transform:`scaleX(${i<segmentIndex?1:i===segmentIndex?progress:0})`}}/></span>)}</div>
      <header className="jk-playback-header"><div className="jk-playback-person">{story.profile?.avatar_url?<img src={story.profile.avatar_url} alt=""/>:<span>{name[0]?.toUpperCase()}</span>}<b>{name}</b></div><button type="button" aria-label={manual?'Resume update':'Pause update'} onClick={()=>{if(needsPlay)resumeMedia();else setManual(v=>!v)}}>{manual||needsPlay?<Play size={20}/>:<Pause size={20}/>}</button>{(!timed||story.music_url)&&<button type="button" aria-label={muted?'Unmute update':'Mute update'} onClick={()=>{setMuted(v=>!v);setNeedsPlay(false)}}>{muted?<VolumeX size={20}/>:<Volume2 size={20}/>}</button>}<button type="button" aria-label="Close update" onClick={onClose}><X size={24}/></button></header>
      <div className="jk-playback-stage" onPointerDown={begin} onPointerUp={e=>release(e)} onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>release(e,true)} onContextMenu={e=>e.preventDefault()}>
        {kind==='text'?<div className={'jk-playback-text jk-story-style-'+storyStyle(story.media_url)}>{story.caption}</div>:kind==='voice'?<div className="jk-playback-voice"><Mic size={50}/><h2>Voice update</h2><audio ref={el=>{media.current=el}} src={story.media_url} preload="auto" autoPlay onLoadedData={()=>setReady(true)} onPlaying={()=>{setReady(true);setNeedsPlay(false)}} onEnded={()=>{if(!latest.current.paused)advanceRef.current()}} onError={()=>setFailed(true)}/></div>:kind==='video'?<video ref={el=>{media.current=el}} src={story.media_url} playsInline preload="auto" autoPlay muted={muted} onLoadedData={()=>setReady(true)} onPlaying={()=>{setReady(true);setNeedsPlay(false)}} onEnded={()=>{if(!latest.current.paused)advanceRef.current()}} onError={()=>setFailed(true)}/>:<img src={story.media_url} alt="My Day" draggable={false} onLoad={()=>setReady(true)} onError={()=>setFailed(true)}/>}
        {(!ready||failed||needsPlay)&&<div className="jk-playback-feedback" onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()}>{failed?<><span>Could not load this update.</span><button type="button" onClick={advance}>Skip update</button></>:needsPlay?<button type="button" onClick={resumeMedia}><Play size={18}/> Play update</button>:<span>Loading…</span>}</div>}
      </div>
      {story.music_url&&kind!=='voice'&&<audio ref={music} src={story.music_url} loop/>}
      <div className="jk-playback-footer">{children}<div className="jk-playback-key-nav"><button type="button" aria-label="Previous update" onClick={onPrevious}><ChevronLeft size={18}/></button><button type="button" aria-label="Next update" onClick={advance}><ChevronRight size={18}/></button></div></div>
      {sheet}
    </div>
  </div>,document.body)
}
