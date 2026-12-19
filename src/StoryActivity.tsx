import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Eye,Heart,MessageCircle,RefreshCw,X} from 'lucide-react'
import {listStoryPeople,type ActivityMode,type PeoplePage,type StorySummary,type ViewerProfile,type LikeAlert} from './lib/storyActivity'

export function ActivityButtons({summary,onOpen}:{summary?:StorySummary;onOpen:(mode:ActivityMode)=>void}){
  return <div className="jk-story-owner-stats" aria-label="Your update activity"><button type="button" className="jk-story-stat views" onClick={()=>onOpen('views')} aria-label="See who viewed your update"><Eye size={20}/><span><b>{summary?.viewCount??'–'}</b> {summary?.viewCount===1?'view':'views'}</span></button><button type="button" className="jk-story-stat likes" onClick={()=>onOpen('likes')} aria-label="See who liked your update"><Heart size={20} fill="currentColor"/><span><b>{summary?.likeCount??'–'}</b> {summary?.likeCount===1?'like':'likes'}</span></button></div>
}

export function StoryLikeToast({alert,onOpen,onDismiss}:{alert:LikeAlert;onOpen:()=>void;onDismiss:()=>void}){
  return createPortal(<div className="jk-story-like-toast" role="status"><div className="jk-like-pop-icon"><Heart size={24} fill="currentColor"/></div><div className="jk-like-toast-copy"><b>{alert.updates>1?'New likes on your updates':'Someone liked your update'}</b><small>{alert.likeCount} {alert.likeCount===1?'like':'likes'} on {alert.updates>1?'your latest liked update':'this update'}</small><button type="button" onClick={onOpen}>See activity</button></div><button type="button" className="jk-toast-dismiss" aria-label="Dismiss like alert" onClick={onDismiss}><X size={19}/></button></div>,document.body)
}

function activityTime(iso:string|null){
  if(!iso)return ''
  const date=new Date(iso)
  return date.toDateString()===new Date().toDateString()?date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):date.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
}
export function StoryPeopleSheet({storyId,mode,onMode,onClose,onMessage,summary}:{storyId:string;mode:ActivityMode;onMode:(mode:ActivityMode)=>void;onClose:()=>void;onMessage:(id:string)=>void;summary?:StorySummary}){
  const [page,setPage]=useState<PeoplePage|null>(null),[busy,setBusy]=useState(true),[issue,setIssue]=useState('')
  const seq=useRef(0),loading=useRef(false),listRef=useRef<HTMLDivElement|null>(null)
  async function load(offset=0){
    const gen=++seq.current
    loading.current=true;setBusy(true);setIssue('')
    try{
      const data=await listStoryPeople(storyId,mode,offset)
      if(gen!==seq.current)return
      setPage(prev=>{
        if(!offset||!prev)return data
        const rows=new Map<string,ViewerProfile>(prev.people.map(p=>[p.id,p]))
        for(const p of data.people)rows.set(p.id,p)
        return {...data,people:[...rows.values()]}
      })
    }catch(e){if(gen===seq.current)setIssue(e instanceof Error?e.message:'Could not load activity.')}
    finally{if(gen===seq.current){loading.current=false;setBusy(false)}}
  }
  useEffect(()=>{
    setPage(null);setIssue('');listRef.current?.scrollTo(0,0);void load()
    return()=>{seq.current++;loading.current=false}
  },[storyId,mode])
  // Refresh an open first page if new views/likes arrive while the sheet is visible.
  const count=mode==='views'?summary?.viewCount:summary?.likeCount
  useEffect(()=>{
    if(count===undefined||!page||loading.current||page.nextOffset>50)return
    if(summary?.viewCount!==page.viewCount||summary?.likeCount!==page.likeCount)void load()
  },[count,summary?.viewCount,summary?.likeCount,mode])
  useEffect(()=>{
    const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose()}}
    window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)
  },[onClose])
  const viewCount=page?.viewCount??summary?.viewCount,likeCount=page?.likeCount??summary?.likeCount
  return <section className="jk-story-people-sheet" role="dialog" aria-modal="true" aria-label="My Day activity" onClick={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
    <div className="jk-activity-sheet-top"><div><h2>Update activity</h2><p>Only you can see this list.</p></div><button type="button" onClick={()=>void load()} className="jk-activity-icon" disabled={busy} aria-label="Refresh activity"><RefreshCw size={18}/></button><button type="button" onClick={onClose} className="jk-activity-icon" aria-label="Close activity"><X size={22}/></button></div>
    <div className="jk-activity-tabs" role="group" aria-label="Activity type"><button type="button" aria-pressed={mode==='views'} onClick={()=>onMode('views')}><Eye size={18}/> Views <b>{viewCount??'–'}</b></button><button type="button" aria-pressed={mode==='likes'} onClick={()=>onMode('likes')}><Heart size={18}/> Likes <b>{likeCount??'–'}</b></button></div>
    <div className="jk-activity-list" ref={listRef} aria-live="polite">
      {busy&&!page?<div className="jk-activity-empty">Loading activity…</div>:page?.people.length? page.people.map(person=><div className="jk-activity-person" key={person.id}><div className="jk-activity-avatar">{person.avatarUrl?<img src={person.avatarUrl} alt=""/>:<span>{person.name.slice(0,1).toUpperCase()}</span>}{person.liked&&<span className="jk-activity-heart" title="Liked this update"><Heart size={11} fill="currentColor"/></span>}</div><div className="jk-activity-person-copy"><b>{person.name}</b><small>{mode==='views'?activityTime(person.viewedAt):activityTime(person.likedAt)}{mode==='views'&&person.liked?' · Liked':''}</small></div><button type="button" className="jk-activity-message" aria-label={'Message '+person.name} title={'Message '+person.name} onClick={()=>onMessage(person.id)}><MessageCircle size={20}/></button></div>):!issue?<div className="jk-activity-empty">{mode==='views'?<Eye size={29}/>:<Heart size={29}/>}<b>{mode==='views'?'No views yet':'No likes yet'}</b><small>{mode==='views'?'People are shown here when they open this update.':'Likes from friends appear here.'}</small></div>:null}
      {issue&&<p className="jk-activity-error" role="alert">{issue} <button type="button" onClick={()=>void load()}>Retry</button></p>}
      {page?.hasMore&&<button type="button" disabled={busy} className="jk-activity-more" onClick={()=>void load(page.nextOffset)}>{busy?'Loading…':'Load more'}</button>}
    </div>
  </section>
}
