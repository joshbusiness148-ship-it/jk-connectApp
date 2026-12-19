import {authenticate,parseBody,response,UUID} from './social-auth.mjs'

const validId=value=>typeof value==='string'&&UUID.test(value)
const now=()=>Math.floor(Date.now()/1000)
const chunks=(items,size)=>Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size))
const marks=items=>items.map(()=>'?').join(',')
const emptySummary=()=>({viewCount:0,likeCount:0,latestLike:null})
const validMode=mode=>mode==='views'||mode==='likes'

async function activeStories(client,ids){
  const {data,error}=await client.from('my_day_stories').select('id,user_id,expires_at').in('id',ids).gt('expires_at',new Date().toISOString())
  if(error)throw Error('Could not verify update access')
  return (data||[]).filter(row=>validId(row.id)&&validId(row.user_id)&&Date.parse(row.expires_at)>Date.now())
}
async function acceptedFriends(client,userId){
  const result=new Set()
  // Read all current friendships rather than relying on PostgREST's default row limit.
  const size=500
  for(let offset=0;;offset+=size){
    const {data,error}=await client.from('friend_requests').select('id,sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`).order('id',{ascending:true}).range(offset,offset+size-1)
    if(error)throw Error('Could not verify friendships')
    for(const f of data||[]){
      const other=f.sender_id===userId?f.receiver_id:f.receiver_id===userId?f.sender_id:null
      if(validId(other)&&other!==userId)result.add(other)
    }
    if(!data||data.length<size)break
  }
  return [...result]
}
async function canView(client,userId,posterId){
  const {data,error}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`and(sender_id.eq.${userId},receiver_id.eq.${posterId}),and(sender_id.eq.${posterId},receiver_id.eq.${userId})`).limit(2)
  if(error)throw Error('Could not verify friendship')
  return (data||[]).some(f=>(f.sender_id===userId&&f.receiver_id===posterId)||(f.receiver_id===userId&&f.sender_id===posterId))
}
async function cleanExpired(db){
  // Retain receipts only for active updates; cleanup in a bounded batch.
  await db.prepare('DELETE FROM story_views WHERE rowid IN (SELECT rowid FROM story_views WHERE expires_at<=? LIMIT 100)').bind(now()).run()
}
async function summaries(db,owned,userId,friends){
  const result=Object.fromEntries(owned.map(s=>[s.id,emptySummary()]))
  if(!owned.length||!friends.length)return result
  const ids=owned.map(s=>s.id)
  // D1 has a bounded number of bound variables. Keep per-query sets small.
  for(const friendIds of chunks(friends,70)){
    const views=await db.prepare(`SELECT story_id, COUNT(*) AS count FROM story_views WHERE poster_id=? AND story_id IN (${marks(ids)}) AND viewer_id IN (${marks(friendIds)}) AND expires_at>? GROUP BY story_id`).bind(userId,...ids,...friendIds,now()).all()
    for(const row of views.results)if(result[row.story_id])result[row.story_id].viewCount+=Number(row.count)
    const likes=await db.prepare(`SELECT target_id, COUNT(*) AS count, MAX(printf('%012d',created_at)||':'||user_id) AS latest FROM reactions WHERE kind='story' AND target_id IN (${marks(ids)}) AND user_id IN (${marks(friendIds)}) AND expires_at>? GROUP BY target_id`).bind(...ids,...friendIds,now()).all()
    for(const row of likes.results)if(result[row.target_id]){
      const item=result[row.target_id];item.likeCount+=Number(row.count)
      if(row.latest&&(!item.latestLike||row.latest>item.latestLike))item.latestLike=row.latest
    }
  }
  return result
}
async function peopleForStory(db,story,userId,friends,mode,offset){
  const people=new Map()
  for(const ids of chunks(friends,70)){
    const views=await db.prepare(`SELECT viewer_id,viewed_at FROM story_views WHERE poster_id=? AND story_id=? AND viewer_id IN (${marks(ids)}) AND expires_at>?`).bind(userId,story.id,...ids,now()).all()
    for(const v of views.results)people.set(v.viewer_id,{id:v.viewer_id,viewedAt:Number(v.viewed_at),likedAt:null})
    const likes=await db.prepare(`SELECT user_id,created_at FROM reactions WHERE kind='story' AND target_id=? AND user_id IN (${marks(ids)}) AND expires_at>?`).bind(story.id,...ids,now()).all()
    for(const l of likes.results){const old=people.get(l.user_id);people.set(l.user_id,{id:l.user_id,viewedAt:old?.viewedAt??null,likedAt:Number(l.created_at)})}
  }
  const all=[...people.values()]
  // A like from an older build is not fabricated as a new view receipt.
  const list=all.filter(p=>mode==='views'?p.viewedAt!==null:p.likedAt!==null).sort((a,b)=>(mode==='views'?b.viewedAt-a.viewedAt:b.likedAt-a.likedAt)||a.id.localeCompare(b.id))
  const page=list.slice(offset,offset+50)
  return {page,hasMore:offset+page.length<list.length,viewCount:all.filter(p=>p.viewedAt!==null).length,likeCount:all.filter(p=>p.likedAt!==null).length}
}
export async function handleStoryActivity(request,env,clientFactory){
  if(request.method!=='POST')return response({error:'Method not allowed'},405)
  const db=env.REACTIONS_DB
  if(!db)return response({error:'My Day activity is temporarily unavailable.'},503)
  try{
    const identity=await authenticate(request,env,clientFactory)
    if(!identity)return response({error:'Sign in again to view activity.'},401)
    const {client,userId}=identity
    let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
    if(body?.action==='summary'){
      if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>20||body.ids.some(id=>!validId(id)))return response({error:'Invalid update IDs.'},400)
      const owned=(await activeStories(client,[...new Set(body.ids)])).filter(s=>s.user_id===userId)
      // Never return view counts or reaction identities for other people's updates.
      if(!owned.length)return response({activity:{}})
      const friends=await acceptedFriends(client,userId)
      return response({activity:await summaries(db,owned,userId,friends)})
    }
    if(!['record','people','purge'].includes(body?.action)||!validId(body.id))return response({error:'Invalid update activity request.'},400)
    const [story]=await activeStories(client,[body.id])
    if(body.action==='purge'){
      // Only the original poster can remove their receipts after deleting their update.
      if(story)return response({error:'Delete your update first.'},409)
      await db.prepare('DELETE FROM story_views WHERE story_id=? AND poster_id=?').bind(body.id,userId).run()
      return response({ok:true})
    }
    if(!story)return response({error:'This update has expired or is unavailable.'},404)
    if(body.action==='record'){
      if(story.user_id===userId)return response({recorded:false})
      if(!await canView(client,userId,story.user_id))return response({error:'This update is unavailable.'},403)
      const expiry=Math.floor(Date.parse(story.expires_at)/1000)
      await db.prepare('INSERT OR IGNORE INTO story_views (story_id,poster_id,viewer_id,expires_at) VALUES (?,?,?,?)').bind(story.id,story.user_id,userId,expiry).run()
      await cleanExpired(db)
      return response({recorded:true})
    }
    if(story.user_id!==userId)return response({error:'Only the person who posted this update can see its activity.'},403)
    if(!validMode(body.mode)||!Number.isInteger(body.offset)||body.offset<0||body.offset>100000)return response({error:'Invalid activity list.'},400)
    const friends=await acceptedFriends(client,userId)
    const {page,hasMore,viewCount,likeCount}=await peopleForStory(db,story,userId,friends,body.mode,body.offset)
    let profiles=[]
    if(page.length){
      const {data,error}=await client.from('profiles').select('id,full_name,username,avatar_url').in('id',page.map(p=>p.id))
      if(error)throw Error('Could not load profiles')
      profiles=data||[]
    }
    const byId=new Map(profiles.map(p=>[p.id,p]))
    return response({
      people:page.map(p=>{
        const profile=byId.get(p.id)
        return {id:p.id,name:profile?.full_name||profile?.username||'Friend',username:profile?.username||null,avatarUrl:profile?.avatar_url||null,viewedAt:p.viewedAt!==null?new Date(p.viewedAt*1000).toISOString():null,liked:p.likedAt!==null,likedAt:p.likedAt!==null?new Date(p.likedAt*1000).toISOString():null}
      }),hasMore,nextOffset:body.offset+page.length,viewCount,likeCount
    })
  }catch{
    return response({error:'Could not load My Day activity. Please try again.'},503)
  }
}
