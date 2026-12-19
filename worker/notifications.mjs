import {authenticate,parseBody,response,UUID,visibleMessages} from './social-auth.mjs'
import {pushKeys,validSubscription,pushEndpoint,deliverPush} from './web-push.mjs'
export async function handleNotifications(request,env,{clientFactory,deliver=deliverPush}={}){
  const db=env.REACTIONS_DB
  let keys;try{keys=pushKeys(env.WEB_PUSH_KEYS)}catch{return response({error:'Notifications are temporarily unavailable.'},503)}
  if(request.method==='GET')return response({publicKey:keys.publicKey})
  if(request.method!=='POST')return response({error:'Method not allowed'},405)
  if(!db)return response({error:'Notifications are temporarily unavailable.'},503)
  try{
    const identity=await authenticate(request,env,clientFactory)
    if(!identity)return response({error:'Sign in again to use notifications.'},401)
    const {client,userId}=identity
    let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
    if(body?.action==='subscribe'){
      const s=body.subscription
      if(!validSubscription(s))return response({error:'Unsupported push subscription. Try a supported browser.'},400)
      await db.prepare('INSERT INTO push_subscriptions (endpoint,user_id,p256dh,auth,updated_at) VALUES (?,?,?,?,unixepoch()) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,updated_at=unixepoch()').bind(s.endpoint,userId,s.keys.p256dh,s.keys.auth).run()
      await db.prepare('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint NOT IN (SELECT endpoint FROM push_subscriptions WHERE user_id=? ORDER BY updated_at DESC, endpoint DESC LIMIT 5)').bind(userId,userId).run()
      return response({ok:true})
    }
    if(body?.action==='unsubscribe'){
      if(!pushEndpoint(body.endpoint))return response({error:'Invalid subscription.'},400)
      await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?').bind(body.endpoint,userId).run()
      return response({ok:true})
    }
    if(body?.action!=='message'||typeof body.id!=='string'||!UUID.test(body.id))return response({error:'Invalid notification request.'},400)
    // The recipient is derived from an actual recent message and accepted
    // conversation membership, never from a user-supplied phone or user ID.
    const [message]=await visibleMessages(client,userId,[body.id])
    const age=message?Date.now()-Date.parse(message.created_at):Infinity
    if(!message||message.sender_id!==userId||!Number.isFinite(age)||age< -60000||age>10*60*1000)return response({error:'Only newly sent messages can trigger notifications.'},403)
    const {data:members,error:me}=await client.from('conversation_members').select('user_id').eq('conversation_id',message.conversation_id)
    const {data:friends,error:fe}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    if(me||fe)throw Error('Could not check recipient')
    const accepted=new Set((friends||[]).map(f=>f.sender_id===userId?f.receiver_id:f.sender_id))
    const recipients=[...new Set((members||[]).map(m=>m.user_id).filter(id=>id!==userId&&UUID.test(id)&&accepted.has(id)))]
    if(recipients.length!==1)return response({ok:true,delivered:0})
    const dedup=await db.prepare('INSERT OR IGNORE INTO push_message_events (message_id) VALUES (?)').bind(message.id).run()
    if(!dedup.meta?.changes)return response({ok:true,delivered:0})
    const {results}=await db.prepare('SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=? ORDER BY updated_at DESC LIMIT 5').bind(recipients[0]).all()
    const subject=new URL(request.url).origin
    const outcomes=await Promise.all(results.map(async sub=>{
      try{
        const status=await deliver(sub,keys,subject)
        if(status===404||status===410)await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?').bind(sub.endpoint,recipients[0]).run()
        return status>=200&&status<300
      }catch{return false}
    }))
    await db.prepare('DELETE FROM push_message_events WHERE rowid IN (SELECT rowid FROM push_message_events WHERE created_at<unixepoch()-86400 LIMIT 100)').run()
    return response({ok:true,delivered:outcomes.filter(Boolean).length})
  }catch{return response({error:'Notifications could not be updated. Please try again.'},503)}
}
