import {preferences,mentioned} from './notification-preferences.mjs'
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
    if(!['message','call'].includes(body?.action)||typeof body.id!=='string'||!UUID.test(body.id))return response({error:'Invalid notification request.'},400)
    let recipient,eventId,payload={type:'message'},ttl=3600,isPriority=false,messageBody=''
    const {data:friends,error:fe}=await client.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    if(fe)throw Error('Could not check recipient')
    const accepted=new Set((friends||[]).filter(f=>f.sender_id===userId||f.receiver_id===userId).map(f=>f.sender_id===userId?f.receiver_id:f.sender_id))
    if(body.action==='call'){
      // Only the authenticated caller can alert the actual callee of a fresh,
      // still-ringing app call. Never trust a supplied recipient or call type.
      const {data:rows,error}=await client.from('call_sessions').select('id,caller_id,callee_id,status,call_type,created_at').eq('id',body.id).eq('caller_id',userId)
      if(error)throw Error('Could not verify call')
      const call=rows?.[0],age=call?Date.now()-Date.parse(call.created_at):Infinity
      if(!call||call.caller_id!==userId||!accepted.has(call.callee_id)||!UUID.test(call.callee_id)||call.status!=='ringing'||!['audio','video'].includes(call.call_type)||!Number.isFinite(age)||age< -5000||age>=45000)return response({error:'Only an active call to a friend can trigger a call alert.'},403)
      recipient=call.callee_id;eventId='call:'+call.id
      const expiresAt=Date.parse(call.created_at)+45000
      ttl=Math.max(0,Math.min(45,Math.floor((expiresAt-Date.now())/1000)))
      payload={type:'call',callId:call.id,callType:call.call_type,expiresAt}
    }else{
      const [message]=await visibleMessages(client,userId,[body.id])
      const age=message?Date.now()-Date.parse(message.created_at):Infinity
      if(!message||message.sender_id!==userId||!Number.isFinite(age)||age< -60000||age>10*60*1000)return response({error:'Only newly sent messages can trigger notifications.'},403)
      const {data:members,error:me}=await client.from('conversation_members').select('user_id').eq('conversation_id',message.conversation_id)
      if(me)throw Error('Could not check recipient')
      const recipients=[...new Set((members||[]).map(m=>m.user_id).filter(id=>id!==userId&&UUID.test(id)&&accepted.has(id)))]
      if(recipients.length!==1)return response({ok:true,delivered:0})
      recipient=recipients[0];eventId=message.id;messageBody=message.body||''
    }
    // Existing text primary key stores namespaced call event IDs as well.
    const dedup=await db.prepare('INSERT OR IGNORE INTO push_message_events (message_id) VALUES (?)').bind(eventId).run()
    if(!dedup.meta?.changes)return response({ok:true,delivered:0})
    const pref=await preferences(db,recipient,userId)
    if(body.action==='call'&&pref.muteCalls)return response({ok:true,delivered:0})
    if(body.action==='message'){
      if(pref.mode==='mute')return response({ok:true,delivered:0})
      if(messageBody.includes('@')){const {data:p,error}=await client.from('profiles').select('username').eq('id',recipient);if(!error)isPriority=mentioned(messageBody,p?.[0]?.username)}
      if(pref.mode==='mentions'&&!isPriority)return response({ok:true,delivered:0})
      if(isPriority)payload={type:'mention'}
    }
    const {results}=await db.prepare('SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=? ORDER BY updated_at DESC LIMIT 5').bind(recipient).all()
    const subject=new URL(request.url).origin
    const outcomes=await Promise.all(results.map(async sub=>{
      try{
        const status=await deliver(sub,keys,subject,undefined,{payload,ttl,urgency:body.action==='call'||isPriority?'high':'normal'})
        if(status===404||status===410)await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?').bind(sub.endpoint,recipient).run()
        return status>=200&&status<300
      }catch{return false}
    }))
    await db.prepare('DELETE FROM push_message_events WHERE rowid IN (SELECT rowid FROM push_message_events WHERE created_at<unixepoch()-86400 LIMIT 100)').run()
    return response({ok:true,delivered:outcomes.filter(Boolean).length})
  }catch{return response({error:'Notifications could not be updated. Please try again.'},503)}
}
