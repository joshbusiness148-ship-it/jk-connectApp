import {useEffect,useRef,useState} from 'react'
import {supabase} from './supabase'
import {nextLikeAlert,type LikeAlert,type SeenLikes} from './storyLikeAlert'
export type {LikeAlert} from './storyLikeAlert'

export type StorySummary={viewCount:number;likeCount:number;latestLike:string|null}
export type StorySummaries=Record<string,StorySummary>
export type ActivityMode='views'|'likes'
export type ViewerProfile={id:string;name:string;username:string|null;avatarUrl:string|null;viewedAt:string|null;liked:boolean;likedAt:string|null}
export type PeoplePage={people:ViewerProfile[];hasMore:boolean;nextOffset:number;viewCount:number;likeCount:number}

async function request<T>(body:Record<string,unknown>,keepalive=false):Promise<T>{
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw Error('Sign in again to view My Day activity.')
  const controller=new AbortController()
  const timeout=window.setTimeout(()=>controller.abort(),10000)
  try{
    const res=await fetch('/api/story-activity',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store',keepalive,signal:controller.signal})
    const result=await res.json().catch(()=>({}))
    if(!res.ok)throw Error(result.error||'My Day activity is unavailable.')
    return result as T
  }finally{window.clearTimeout(timeout)}
}
export function listStoryPeople(id:string,mode:ActivityMode,offset=0){return request<PeoplePage>({action:'people',id,mode,offset})}
export function purgeStoryViews(id:string){void request({action:'purge',id},true).catch(()=>{})}

// Record only a story that is actually open, never a thumbnail or prefetched media.
export function useStoryViewReceipt(story:{id:string;user_id:string}|null,userId:string){
  const recorded=useRef(new Set<string>())
  useEffect(()=>{
    if(!story||story.user_id===userId)return
    const key=userId+':'+story.id
    let alive=true,pending=false
    async function record(){
      if(!alive||document.hidden||recorded.current.has(key)||pending)return
      pending=true
      try{const result=await request<{recorded:boolean}>({action:'record',id:story!.id},true);if(result.recorded)recorded.current.add(key)}
      catch{/* Retry an interrupted receipt while this update is still open. */}
      finally{pending=false}
    }
    void record()
    const timer=window.setInterval(record,8000)
    document.addEventListener('visibilitychange',record)
    return()=>{alive=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',record)}
  },[story?.id,story?.user_id,userId])
}
export function useStorySummaries(ids:string[],userId:string){
  const key=[...new Set(ids)].sort().join(',')
  const [activity,setActivity]=useState<StorySummaries>({}),[issue,setIssue]=useState('')
  const latest=useRef(0)
  useEffect(()=>{
    const gen=++latest.current
    setActivity(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>key.split(',').includes(id))))
    setIssue('')
    if(!key)return
    const targets=key.split(',');let pending=false
    async function refresh(){
      if(document.hidden||pending)return
      pending=true
      try{
        const result:StorySummaries={}
        for(let i=0;i<targets.length;i+=20){
          const page=await request<{activity:StorySummaries}>({action:'summary',ids:targets.slice(i,i+20)})
          Object.assign(result,page.activity)
        }
        if(gen===latest.current){setActivity(result);setIssue('')}
      }catch(e){if(gen===latest.current)setIssue(e instanceof Error?e.message:'My Day activity unavailable.')}
      finally{pending=false}
    }
    void refresh();const timer=window.setInterval(refresh,12000)
    window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)
    return()=>{latest.current++;window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[key,userId])
  return {activity,issue}
}

export function useStoryLikeAlert(activity:StorySummaries,userId:string,active:boolean){
  const [alert,setAlert]=useState<LikeAlert|null>(null)
  const seenRef=useRef<SeenLikes|null>(null)
  useEffect(()=>{
    if(!active||!Object.keys(activity).length)return
    const key='jk-myday-likes-seen:'+userId
    let seen:SeenLikes=seenRef.current||{}
    if(!seenRef.current)try{seen=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
    const next=nextLikeAlert(activity,seen)
    seenRef.current=next.seen
    try{localStorage.setItem(key,JSON.stringify(next.seen))}catch{}
    if(next.alert)setAlert(next.alert)
  },[activity,userId,active])
  useEffect(()=>{if(!alert)return;const timer=window.setTimeout(()=>setAlert(null),10000);return()=>window.clearTimeout(timer)},[alert])
  return {alert,dismiss:()=>setAlert(null)}
}
