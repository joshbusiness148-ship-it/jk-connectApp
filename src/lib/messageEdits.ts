import {supabase} from './supabase'
function timeoutSignal(){const controller=new AbortController();setTimeout(()=>controller.abort(),10000);return controller.signal}
export type MessageEdit={body:string;editedAt:string}
export type MessageEdits=Record<string,MessageEdit>
async function request(body:Record<string,unknown>){
  const {data}=await supabase!.auth.getSession()
  if(!data.session?.access_token)throw new Error('Sign in again to edit messages.')
  const res=await fetch('/api/message-edits',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify(body),cache:'no-store',signal:timeoutSignal()})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'Message editing is unavailable.')
  return result
}
export async function listMessageEdits(ids:string[]):Promise<MessageEdits>{
  const result:MessageEdits={}
  const unique=[...new Set(ids)]
  for(let i=0;i<unique.length;i+=80)Object.assign(result,(await request({action:'list',ids:unique.slice(i,i+80)})).edits)
  return result
}
export async function editSentMessage(id:string,body:string):Promise<MessageEdit>{
  return (await request({action:'set',id,body})).edit
}
export function purgeMessageEdit(id:string){void request({action:'purge',id}).catch(()=>{})}
