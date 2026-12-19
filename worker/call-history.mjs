import {createClient} from '@supabase/supabase-js'
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
export const canHideCall=(row,userId)=>Boolean(userId&&(row.caller_id===userId||row.callee_id===userId)&&['missed','rejected','ended'].includes(row.status))
export const canHideMissed=(row,userId)=>row.callee_id===userId&&(row.status==='missed'||(row.status==='ended'&&!row.accepted_at))
export async function handleCallHistory(request,env){
  if(request.method!=='POST')return reply({error:'Method not allowed'},405)
  const url=env.VITE_SUPABASE_URL||env.SUPABASE_URL,key=env.VITE_SUPABASE_ANON_KEY||env.SUPABASE_ANON_KEY,db=env.REACTIONS_DB
  if(!url||!key||!db)return reply({error:'Call history is temporarily unavailable.'},503)
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if(!token)return reply({error:'Sign in again to manage call history.'},401)
  try{
    const client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}})
    const {data,error}=await client.auth.getUser(token)
    if(error||!data.user||!UUID.test(data.user.id))return reply({error:'Sign in again to manage call history.'},401)
    const userId=data.user.id
    let body;try{body=await request.json()}catch{return reply({error:'Invalid request.'},400)}
    if(body?.action==='list'){
      const rows=await db.prepare('SELECT call_id FROM hidden_calls WHERE user_id=? ORDER BY hidden_at DESC').bind(userId).all()
      return reply({ids:rows.results.map(row=>row.call_id)})
    }
    if(body?.action!=='hide'||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>80||body.ids.some(id=>typeof id!=='string'||!UUID.test(id)))return reply({error:'Invalid call history request.'},400)
    const ids=[...new Set(body.ids)]
    const {data:rows,error:lookupError}=await client.from('call_sessions').select('id,caller_id,callee_id,status,accepted_at').or(`caller_id.eq.${userId},callee_id.eq.${userId}`).in('id',ids)
    if(lookupError)throw Error('Call lookup failed')
    const allowed=(rows||[]).filter(row=>canHideCall(row,userId)).map(row=>row.id)
    if(!allowed.length)return reply({error:'Only completed calls in your own history can be removed. Please refresh.'},403)
    await db.batch(allowed.map(id=>db.prepare('INSERT OR IGNORE INTO hidden_calls (user_id,call_id) VALUES (?,?)').bind(userId,id)))
    return reply({ids:allowed})
  }catch{return reply({error:'Call history could not be updated. Please try again.'},503)}
}
