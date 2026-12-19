import {createClient} from '@supabase/supabase-js'
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
export async function authenticate(request,env,clientFactory=createClient){
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL,key=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY
  if(!token||!url||!key)return null
  const client=clientFactory(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error}=await client.auth.getUser(token)
  if(error||!data?.user||!UUID.test(data.user.id))return null
  return {client,userId:data.user.id}
}
export async function parseBody(request){
  const text=await request.text()
  if(text.length>20000)throw Error('Request too large')
  return JSON.parse(text)
}
export async function visibleMessages(client,userId,ids){
  const {data,error}=await client.from('messages').select('id,sender_id,conversation_id,created_at,body,image_url,video_url,audio_url').in('id',ids)
  if(error)throw Error('Could not verify messages')
  const messages=data||[],threads=[...new Set(messages.map(m=>m.conversation_id))]
  if(!threads.length)return []
  const {data:members,error:memberError}=await client.from('conversation_members').select('conversation_id').eq('user_id',userId).in('conversation_id',threads)
  if(memberError)throw Error('Could not verify membership')
  const allowed=new Set((members||[]).map(m=>m.conversation_id))
  return messages.filter(m=>allowed.has(m.conversation_id))
}
