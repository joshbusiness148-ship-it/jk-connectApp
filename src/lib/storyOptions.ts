import {supabase} from './supabase'
type StoryOptionsRequest=
  | {action:'list';ids:string[]}
  | {action:'set-reshare';id:string;allowReshare:boolean}
  | {action:'reshare';id:string}
  | {action:'report';id:string;reason:'scam'|'harassment'|'inappropriate'|'spam'|'other'}
export async function storyOptionsRequest(body:StoryOptionsRequest):Promise<any>{
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw Error('Sign in again to manage My Day updates.')
  const res=await fetch('/api/story-options',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store'})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'My Day action could not be completed. Try again.')
  return result
}
