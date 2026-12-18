import {useEffect,useRef,useState} from 'react'
import {supabase} from './supabase'

type Kind='message'|'story'
export type Reaction={liked:boolean;count?:number}
type Reactions=Record<string,Reaction>
async function request(body:Record<string,unknown>){
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw Error('Sign in again to use reactions.')
  const res=await fetch('/api/reactions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store'})
  const payload=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(payload.error||'Reactions are temporarily unavailable.')
  return (payload.reactions||{}) as Reactions
}
export function useReactions(kind:Kind,ids:string[],userId:string){
  const key=[...new Set(ids)].sort().join(',')
  const [values,setValues]=useState<Reactions>({}),[pending,setPending]=useState<string[]>([]),[issue,setIssue]=useState('')
  const inFlight=useRef(new Set<string>()),generation=useRef(0),latest=useRef(key),version=useRef(0)
  latest.current=key
  useEffect(()=>{
    const gen=++generation.current
    setValues(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>key.split(',').includes(id))))
    setIssue('')
    if(!key)return
    const targets=key.split(',')
    let loading=false
    async function refresh(){
      if(loading||document.hidden||inFlight.current.size)return
      loading=true;const seq=version.current
      try{
        const results:Reactions={}
        for(let i=0;i<targets.length;i+=80)Object.assign(results,await request({action:'list',kind,ids:targets.slice(i,i+80)}))
        if(gen===generation.current&&seq===version.current){setValues(results);setIssue('')}
      }catch(e){if(gen===generation.current)setIssue(e instanceof Error?e.message:'Reactions unavailable.')}
      finally{loading=false}
    }
    void refresh()
    const interval=window.setInterval(refresh,12000)
    document.addEventListener('visibilitychange',refresh)
    return()=>{generation.current++;window.clearInterval(interval);document.removeEventListener('visibilitychange',refresh)}
  },[kind,key,userId])
  async function toggle(id:string){
    if(!values[id]||inFlight.current.has(id))return
    inFlight.current.add(id);setPending([...inFlight.current]);version.current++
    const wanted=!values[id].liked
    try{
      const result=await request({action:'set',kind,id,liked:wanted})
      if(latest.current.split(',').includes(id)&&result[id]){setValues(prev=>({...prev,[id]:result[id]}));setIssue('')}
    }catch(e){setIssue(e instanceof Error?e.message:'Could not update reaction.')}
    finally{inFlight.current.delete(id);setPending([...inFlight.current]);version.current++}
  }
  return {values,pending,issue,toggle}
}
