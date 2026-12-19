import {authenticate,parseBody,response,UUID} from './social-auth.mjs'
const validId=value=>typeof value==='string'&&UUID.test(value)
const allowedReasons=new Set(['scam','harassment','inappropriate','spam','other'])
async function activeStory(client,id){
  const {data,error}=await client.from('my_day_stories').select('id,user_id,media_url,caption,music_url,expires_at').eq('id',id).maybeSingle()
  if(error)throw Error('Could not verify update')
  return data&&validId(data.id)&&Date.parse(data.expires_at)>Date.now()?data:null
}
async function isFriend(client,userId,posterId){
  const {data,error}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`and(sender_id.eq.${userId},receiver_id.eq.${posterId}),and(sender_id.eq.${posterId},receiver_id.eq.${userId})`).limit(2)
  if(error)throw Error('Could not verify friendship')
  return (data||[]).some(f=>(f.sender_id===userId&&f.receiver_id===posterId)||(f.receiver_id===userId&&f.sender_id===posterId))
}
export async function handleStoryOptions(request,env,{clientFactory}={}){
  if(request.method!=='POST')return response({error:'Method not allowed'},405)
  if(!env.REACTIONS_DB)return response({error:'My Day sharing controls are temporarily unavailable.'},503)
  try{
    const identity=await authenticate(request,env,clientFactory)
    if(!identity)return response({error:'Sign in again to manage My Day updates.'},401)
    const {client,userId}=identity
    let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
    const db=env.REACTIONS_DB
    if(body?.action==='list'){
      if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>80||body.ids.some(id=>!validId(id)))return response({error:'Invalid update IDs.'},400)
      const ids=[...new Set(body.ids)]
      const {data:stories,error}=await client.from('my_day_stories').select('id,user_id,expires_at').in('id',ids).gt('expires_at',new Date().toISOString())
      if(error)throw Error('Could not load updates')
      const visible=(stories||[]).filter(s=>s.user_id===userId||true)
      const relations=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      if(relations.error)throw Error('Could not verify friends')
      const friends=new Set([userId,...(relations.data||[]).map(f=>f.sender_id===userId?f.receiver_id:f.sender_id)])
      const allowed=visible.filter(s=>friends.has(s.user_id)).map(s=>s.id)
      if(!allowed.length)return response({options:{}})
      const marks=allowed.map(()=>'?').join(',')
      const settings=await db.prepare(`SELECT story_id,allow_reshare FROM story_options WHERE story_id IN (${marks})`).bind(...allowed).all()
      const options=Object.fromEntries(allowed.map(id=>[id,false]))
      for(const row of settings.results||[])options[row.story_id]=Boolean(row.allow_reshare)
      return response({options})
    }
    if(!validId(body?.id))return response({error:'Invalid update ID.'},400)
    const story=await activeStory(client,body.id)
    if(!story)return response({error:'This update has expired or is unavailable.'},404)
    if(body.action==='set-reshare'){
      if(story.user_id!==userId||typeof body.allowReshare!=='boolean')return response({error:'Only the person who posted this update can change its sharing setting.'},403)
      await db.prepare('INSERT INTO story_options (story_id,owner_id,allow_reshare) VALUES (?,?,?) ON CONFLICT(story_id) DO UPDATE SET owner_id=excluded.owner_id,allow_reshare=excluded.allow_reshare,updated_at=unixepoch()').bind(story.id,userId,body.allowReshare?1:0).run()
      return response({ok:true,allowReshare:body.allowReshare})
    }
    if(story.user_id===userId||!await isFriend(client,userId,story.user_id))return response({error:'This update is not available to you.'},403)
    if(body.action==='reshare'){
      const setting=await db.prepare('SELECT allow_reshare FROM story_options WHERE story_id=? AND owner_id=?').bind(story.id,story.user_id).all()
      if(!setting.results?.[0]?.allow_reshare)return response({error:'The person who posted this update has not allowed resharing.'},403)
      const expiresAt=new Date(Date.now()+24*60*60*1000).toISOString()
      const {data,error}=await client.from('my_day_stories').insert({user_id:userId,media_url:story.media_url,caption:story.caption||'',music_url:story.music_url||null,expires_at:expiresAt}).select('id').single()
      if(error||!data?.id)throw Error('Could not reshare update')
      return response({ok:true,id:data.id})
    }
    if(body.action==='report'){
      const reason=allowedReasons.has(body.reason)?body.reason:'other'
      await db.prepare('INSERT OR IGNORE INTO story_reports (story_id,reporter_id,poster_id,reason) VALUES (?,?,?,?)').bind(story.id,userId,story.user_id,reason).run()
      return response({ok:true})
    }
    return response({error:'Invalid My Day action.'},400)
  }catch{
    return response({error:'My Day action could not be completed. Please try again.'},503)
  }
}
