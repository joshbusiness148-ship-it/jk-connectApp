import {authenticate,parseBody,response,UUID} from './social-auth.mjs'
const setupDone=new WeakMap()
async function setup(db){
 if(!setupDone.has(db))setupDone.set(db,db.prepare("CREATE TABLE IF NOT EXISTS jk_notification_preferences (user_id TEXT NOT NULL, peer_id TEXT NOT NULL, message_mode TEXT NOT NULL CHECK(message_mode IN ('all','mentions','mute','inherit')), mute_calls INTEGER NOT NULL CHECK(mute_calls IN (0,1,-1)), PRIMARY KEY(user_id,peer_id))").run().catch(e=>{setupDone.delete(db);throw e}))
 await setupDone.get(db)
}
export function mentioned(body,username){
 if(typeof body!=='string'||typeof username!=='string'||!/^[a-z0-9_.-]{1,64}$/i.test(username))return false
 const matches=body.match(/(?:^|[^a-z0-9_.@-])@([a-z0-9_.-]+)/gi)||[]
 return matches.some(m=>m.slice(m.lastIndexOf('@')+1).toLowerCase()===username.toLowerCase())
}
export async function preferences(db,userId,peerId){
 await setup(db)
 const {results}=await db.prepare("SELECT peer_id,message_mode,mute_calls FROM jk_notification_preferences WHERE user_id=? AND peer_id IN ('*',?)").bind(userId,peerId).all()
 const global=results.find(x=>x.peer_id==='*'),peer=results.find(x=>x.peer_id===peerId&&peerId!=='*')
 const globalMode=global?.message_mode||'all',globalCalls=global?.mute_calls===1
 return {mode:peer&&peer.message_mode!=='inherit'?peer.message_mode:globalMode,muteCalls:peer&&peer.mute_calls!==-1?peer.mute_calls===1:globalCalls,storedMode:peer?.message_mode|| (peerId==='*'?globalMode:'inherit'),storedCalls:peer?peer.mute_calls:peerId==='*'?(globalCalls?1:0):-1}
}
export async function handleNotificationPreferences(request,env,{clientFactory}={}){
 if(request.method!=='POST')return response({error:'Method not allowed'},405)
 if(!env.REACTIONS_DB)return response({error:'Notification preferences unavailable.'},503)
 try{
  const auth=await authenticate(request,env,clientFactory)
  if(!auth)return response({error:'Sign in again.'},401)
  const {userId,client}=auth,db=env.REACTIONS_DB
  const body=await parseBody(request),peer=body.peerId
  if(peer!=='*'&&(typeof peer!=='string'||!UUID.test(peer)||peer===userId))return response({error:'Invalid contact.'},400)
  if(peer!=='*'){
   const {data,error}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`and(sender_id.eq.${userId},receiver_id.eq.${peer}),and(sender_id.eq.${peer},receiver_id.eq.${userId})`)
   if(error||!(data||[]).some(f=>(f.sender_id===userId&&f.receiver_id===peer)||(f.sender_id===peer&&f.receiver_id===userId)))return response({error:'Only accepted friends can be configured.'},403)
  }
  await setup(db)
  if(body.action==='set'){
   const modes=peer==='*'?['all','mentions','mute']:['all','mentions','mute','inherit'],calls=peer==='*'?[0,1]:[-1,0,1]
   if(!modes.includes(body.mode)||!calls.includes(body.calls))return response({error:'Invalid notification preference.'},400)
   await db.prepare('INSERT INTO jk_notification_preferences (user_id,peer_id,message_mode,mute_calls) VALUES (?,?,?,?) ON CONFLICT(user_id,peer_id) DO UPDATE SET message_mode=excluded.message_mode,mute_calls=excluded.mute_calls').bind(userId,peer,body.mode,body.calls).run()
  }else if(body.action!=='get')return response({error:'Invalid action.'},400)
  return response({preferences:await preferences(db,userId,peer)})
 }catch{return response({error:'Could not update notification preferences.'},503)}
}
