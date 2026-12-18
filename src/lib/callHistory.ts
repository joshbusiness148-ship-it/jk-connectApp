import {supabase} from './supabase'
export async function callHistoryRequest(body:{action:'list'}|{action:'hide';ids:string[]}):Promise<string[]>{
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw Error('Sign in again to manage call history.')
  const res=await fetch('/api/call-history',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store'})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'Call history could not be updated. Try again.')
  return Array.isArray(result.ids)?result.ids:[]
}
