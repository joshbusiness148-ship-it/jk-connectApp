import {AccessToken,RoomServiceClient,TrackSource} from 'livekit-server-sdk'
import {authenticate,parseBody,response,UUID} from './social-auth.mjs'
const ready=new WeakMap()
const schema=[
 'CREATE TABLE IF NOT EXISTS jk_group_calls (id TEXT PRIMARY KEY, host_id TEXT NOT NULL, kind TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, ended_at INTEGER)',
 'CREATE TABLE IF NOT EXISTS jk_group_call_members (call_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(call_id,user_id))',
 'CREATE INDEX IF NOT EXISTS jk_group_call_member_user ON jk_group_call_members(user_id,call_id)',
 'CREATE INDEX IF NOT EXISTS jk_group_call_expiry ON jk_group_calls(expires_at)'
]
async function setup(db){if(!ready.has(db))ready.set(db,db.batch(schema.map(sql=>db.prepare(sql))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
const now=()=>Math.floor(Date.now()/1000)
const isId=x=>typeof x==='string'&&UUID.test(x)
export function validGuests(ids,userId){return Array.isArray(ids)&&ids.length>=1&&ids.length<=5&&ids.every(id=>isId(id)&&id!==userId)&&new Set(ids).size===ids.length}
function config(env){
  const value=name=>(env[name]||'').trim().replace(new RegExp('^'+name+'='),'').replace(/^(['"])(.*)\1$/,'$2')
  const u=new URL(value('LIVEKIT_URL')),key=value('LIVEKIT_API_KEY'),secret=value('LIVEKIT_API_SECRET')
  if(!['https:','wss:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!key||!secret)throw Error('Calling not configured')
  return {http:'https://'+u.host,ws:'wss://'+u.host,key,secret}
}
async function friends(client,userId){
  const {data,error}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
  if(error)throw Error('Could not verify friends')
  return new Set((data||[]).filter(f=>f.sender_id===userId||f.receiver_id===userId).map(f=>f.sender_id===userId?f.receiver_id:f.sender_id))
}
function publicRoom(row){return {id:row.id,hostId:row.host_id,kind:row.kind,createdAt:row.created_at,expiresAt:row.expires_at,ended:row.ended_at!=null}}
export async function handleGroupCalls(request,env,{clientFactory,roomFactory=(cfg)=>new RoomServiceClient(cfg.http,cfg.key,cfg.secret,{requestTimeout:6}),tokenFactory=(cfg,userId,room,kind)=>{const token=new AccessToken(cfg.key,cfg.secret,{identity:userId,ttl:'2m'});token.addGrant({roomJoin:true,room,canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:kind==='video'?[TrackSource.MICROPHONE,TrackSource.CAMERA]:[TrackSource.MICROPHONE]});return token.toJwt()}}={}){
 if(request.method!=='POST')return response({error:'Method not allowed'},405)
 if(!env.REACTIONS_DB)return response({error:'Group calls unavailable.'},503)
 try{
  const identity=await authenticate(request,env,clientFactory)
  if(!identity)return response({error:'Sign in to use group calls.'},401)
  let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
  const {client,userId}=identity,db=env.REACTIONS_DB
  await setup(db)
  if(body.action==='list'){
    const rows=await db.prepare('SELECT g.* FROM jk_group_calls g JOIN jk_group_call_members m ON m.call_id=g.id WHERE m.user_id=? AND g.ended_at IS NULL AND g.expires_at>? ORDER BY g.created_at DESC LIMIT 20').bind(userId,now()).all()
    return response({rooms:(rows.results||[]).map(publicRoom)})
  }
  if(body.action==='create'){
    if(!validGuests(body.guests,userId)||!['audio','video'].includes(body.kind))return response({error:'Choose one to five distinct friends.'},400)
    const accepted=await friends(client,userId)
    if(body.guests.some(id=>!accepted.has(id)))return response({error:'Only accepted friends can be invited.'},403)
    const cfg=config(env)
    // Verify LiveKit configuration before creating a durable invitation.
    await roomFactory(cfg).listRooms(['jk-group-probe'])
    const created=now(),id=crypto.randomUUID()
    // Bound invitations: one open room per host; simultaneous creates are serialized by the conditional insert.
    const inserted=await db.batch([
      db.prepare('INSERT INTO jk_group_calls (id,host_id,kind,created_at,expires_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM jk_group_calls WHERE host_id=? AND ended_at IS NULL AND expires_at>?)').bind(id,userId,body.kind,created,created+3600,userId,created),
      ...[userId,...body.guests].map(guest=>db.prepare('INSERT INTO jk_group_call_members (call_id,user_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM jk_group_calls WHERE id=?)').bind(id,guest,id))
    ])
    if(!inserted[0].meta?.changes)return response({error:'End your previous group call or wait for it to expire.'},409)
    return response({room:{id,hostId:userId,kind:body.kind,createdAt:created,expiresAt:created+3600,ended:false}})
  }
  if(!isId(body.id))return response({error:'Invalid invitation.'},400)
  const row=await db.prepare('SELECT g.* FROM jk_group_calls g JOIN jk_group_call_members m ON m.call_id=g.id WHERE g.id=? AND m.user_id=?').bind(body.id,userId).first()
  if(!row)return response({error:'You are not invited to this call.'},403)
  if(body.action==='status')return response({room:publicRoom(row)})
  if(body.action==='end'){
    if(row.host_id!==userId)return response({error:'Only the host can end the room.'},403)
    await db.prepare('UPDATE jk_group_calls SET ended_at=? WHERE id=? AND host_id=?').bind(now(),row.id,userId).run()
    try{await roomFactory(config(env)).deleteRoom('jk-group-'+row.id)}catch{/* Clients also check the ended flag. */}
    return response({ok:true})
  }
  if(body.action==='join'){
    if(row.ended_at!=null||row.expires_at<=now())return response({error:'This call has ended or expired.'},409)
    if(userId!==row.host_id&&!(await friends(client,userId)).has(row.host_id))return response({error:'You are no longer connected to the host.'},403)
    const cfg=config(env),name='jk-group-'+row.id
    return response({room:publicRoom(row),url:cfg.ws,token:await tokenFactory(cfg,userId,name,row.kind)})
  }
  return response({error:'Invalid group calling action.'},400)
 }catch{return response({error:'Group calls could not be completed. Please try again.'},503)}
}
