import { createClient } from '@supabase/supabase-js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply = (data, status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
const now=()=>Math.floor(Date.now()/1000)
const error=(message,status)=>reply({error:message},status)

async function visibleTargets(client, userId, kind, ids) {
  if(kind==='message'){
    const {data,error:err}=await client.from('messages').select('id,sender_id,conversation_id').in('id',ids)
    if(err)throw Error('Could not verify messages')
    const rows=data||[]
    const conversations=[...new Set(rows.map(x=>x.conversation_id))]
    if(!conversations.length)return []
    const {data:members,error:memberError}=await client.from('conversation_members').select('conversation_id').eq('user_id',userId).in('conversation_id',conversations)
    if(memberError)throw Error('Could not verify membership')
    const permitted=new Set((members||[]).map(x=>x.conversation_id))
    return rows.filter(x=>permitted.has(x.conversation_id)).map(x=>({id:x.id,owner:x.sender_id,expiry:null}))
  }
  const {data,error:err}=await client.from('my_day_stories').select('id,user_id,expires_at').in('id',ids).gt('expires_at',new Date().toISOString())
  if(err)throw Error('Could not verify updates')
  const rows=data||[]
  const owners=[...new Set(rows.map(x=>x.user_id).filter(x=>x!==userId))]
  const accepted=new Set([userId])
  if(owners.length){
    const {data:friends,error:friendError}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    if(friendError)throw Error('Could not verify friendship')
    for(const f of friends||[])accepted.add(f.sender_id===userId?f.receiver_id:f.sender_id)
  }
  return rows.filter(x=>accepted.has(x.user_id)&&Date.parse(x.expires_at)>Date.now()).map(x=>({id:x.id,owner:x.user_id,expiry:Math.floor(Date.parse(x.expires_at)/1000)}))
}
async function counts(db,kind,targets,userId){
  if(!targets.length)return {}
  const ids=targets.map(x=>x.id)
  // Only content the user can currently see reaches the query.
  const sql=`SELECT target_id, COUNT(*) AS count, MAX(CASE WHEN user_id=? THEN 1 ELSE 0 END) AS liked
    FROM reactions WHERE kind=? AND target_id IN (${ids.map(()=>'?').join(',')})
    AND (expires_at IS NULL OR expires_at>?) GROUP BY target_id`
  const result=await db.prepare(sql).bind(userId,kind,...ids,now()).all()
  const rows=new Map(result.results.map(x=>[x.target_id,x]))
  return Object.fromEntries(targets.map(t=>{
    const row=rows.get(t.id)
    const reaction={liked:Boolean(row?.liked)}
    // My Day reactions are private: only its author sees the total.
    if(kind==='message'||t.owner===userId)reaction.count=Number(row?.count||0)
    return [t.id,reaction]
  }))
}
export async function handleReactions(request,env){
  if(request.method!=='POST')return error('Method not allowed',405)
  if(!env.REACTIONS_DB)return error('Reactions are temporarily unavailable.',503)
  const auth=request.headers.get('authorization')||''
  if(!auth.startsWith('Bearer ')||!auth.slice(7).trim())return error('Sign in again to use reactions.',401)
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL
  const key=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY
  if(!url||!key)return error('Reactions are temporarily unavailable.',503)
  try{
    const token=auth.slice(7).trim()
    const client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}})
    const {data:identity,error:authError}=await client.auth.getUser(token)
    if(authError||!identity.user||!UUID.test(identity.user.id))return error('Sign in again to use reactions.',401)
    const userId=identity.user.id
    let body
    try{body=await request.json()}catch{return error('Invalid request.',400)}
    const {kind,action}=body||{}
    if(!['message','story'].includes(kind)||!['list','set'].includes(action))return error('Invalid reaction request.',400)
    const ids=action==='set'?[body.id]:body.ids
    // Keep Supabase and SQLite parameter counts bounded.
    if(!Array.isArray(ids)||!ids.length||ids.length>80||ids.some(x=>typeof x!=='string'||!UUID.test(x)))return error('Invalid reaction targets.',400)
    if(action==='set'&&typeof body.liked!=='boolean')return error('Invalid reaction.',400)
    const targets=await visibleTargets(client,userId,kind,[...new Set(ids)])
    if(action==='set'){
      const target=targets[0]
      if(!target||target.id!==body.id||target.owner===userId)return error('You cannot react to this item.',403)
      if(body.liked)await env.REACTIONS_DB.prepare('INSERT OR IGNORE INTO reactions (kind,target_id,user_id,expires_at) VALUES (?,?,?,?)').bind(kind,target.id,userId,target.expiry).run()
      else await env.REACTIONS_DB.prepare('DELETE FROM reactions WHERE kind=? AND target_id=? AND user_id=?').bind(kind,target.id,userId).run()
      // Clean expired status likes in a bounded indexed batch.
      if(kind==='story')await env.REACTIONS_DB.prepare('DELETE FROM reactions WHERE rowid IN (SELECT rowid FROM reactions WHERE expires_at<=? LIMIT 100)').bind(now()).run()
    }
    return reply({reactions:await counts(env.REACTIONS_DB,kind,targets,userId)})
  }catch{
    console.warn('Reaction request failed')
    return error('Reactions could not load. Please try again.',503)
  }
}
