import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createECDH,randomBytes,hkdfSync,createDecipheriv} from 'node:crypto'
import {handleMessageEdits} from '../worker/message-edits.mjs'
import {handleNotifications} from '../worker/notifications.mjs'
import {handleNotificationPreferences,mentioned} from '../worker/notification-preferences.mjs'
import {b64url,decode,encryptPush,vapidAuthorization,pushEndpoint,validSubscription} from '../worker/web-push.mjs'
import vm from 'node:vm'
const sender='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', friend='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', stranger='cccccccc-cccc-4ccc-cccc-cccccccccccc'
const id='11111111-1111-4111-8111-111111111111', conv='22222222-2222-4222-8222-222222222222'
async function setup(){
 const sql=new DatabaseSync(':memory:')
 sql.exec(readFileSync(new URL('../worker/migrations/003-notifications-and-edits.sql',import.meta.url),'utf8'))
 const db={
  prepare(query){
   const statement=sql.prepare(query)
   const bound=(...params)=>({async all(){return {results:statement.all(...params)}},async run(){return {meta:{changes:Number(statement.run(...params).changes)}}}})
   return {...bound(),bind:bound}
  }
 }
 const messages=[{id,sender_id:sender,conversation_id:conv,created_at:new Date().toISOString(),body:'Original',image_url:null,video_url:null,audio_url:null}]
 const members=[{conversation_id:conv,user_id:sender},{conversation_id:conv,user_id:friend}]
 const friends=[{sender_id:sender,receiver_id:friend,status:'accepted'}]
 const calls=[{id,caller_id:sender,callee_id:friend,call_type:'video',status:'ringing',created_at:new Date().toISOString()}]
 const tables={messages,conversation_members:members,friend_requests:friends,call_sessions:calls,profiles:[{id:friend,username:'Friend'}]}
 const clientFactory=(_url,_key,options)=>{
  const user=options.global.headers.Authorization.slice(7)
  return {auth:{getUser:async()=>({data:{user:{id:user}}})},from(table){
   let rows=[...tables[table]]
   const chain={select(){return chain},eq(k,v){rows=rows.filter(r=>r[k]===v);return chain},in(k,v){rows=rows.filter(r=>v.includes(r[k]));return chain},or(){return chain},then(resolve){resolve({data:rows,error:null})}}
   return chain
  }}
 }
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
 const keys={privateJwk:await crypto.subtle.exportKey('jwk',pair.privateKey),publicKey:b64url(await crypto.subtle.exportKey('raw',pair.publicKey))}
 const env={REACTIONS_DB:db,VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:'example',WEB_PUSH_KEYS:JSON.stringify(keys)}
 const req=(user,body)=>new Request('https://jk-connect.example/api/notifications',{method:'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:JSON.stringify(body)})
 return {env,clientFactory,req,messages,keys,pair,calls,friends}
}
test('signed-in sender can edit text; friend sees revision; unrelated users cannot read or edit it',async()=>{
 const {env,clientFactory,req,messages}=await setup()
 const run=(user,body)=>handleMessageEdits(req(user,body),env,clientFactory)
 assert.equal((await run(friend,{action:'set',id,body:'Tampered'})).status,403)
 assert.equal((await run(stranger,{action:'set',id,body:'Tampered'})).status,403)
 assert.equal((await run(sender,{action:'set',id,body:' '})).status,400)
 assert.equal((await run(sender,{action:'set',id,body:'Revised'})).status,200)
 const visible=await (await run(friend,{action:'list',ids:[id]})).json()
 assert.equal(visible.edits[id].body,'Revised')
 assert.deepEqual((await (await run(stranger,{action:'list',ids:[id]})).json()).edits,{})
 assert.equal((await run(sender,{action:'purge',id})).status,409)
 messages[0].image_url='https://example.test/photo'
 assert.equal((await run(sender,{action:'set',id,body:'Media'})).status,403)
 messages.length=0
 assert.deepEqual((await (await run(friend,{action:'list',ids:[id]})).json()).edits,{})
 assert.equal((await run(sender,{action:'purge',id})).status,200)
})
test('Web Push payload encrypts and decrypts using RFC 8291 and VAPID signs the push origin',async()=>{
 const {keys,pair}=await setup()
 const client=createECDH('prime256v1');client.generateKeys()
 const pub=client.getPublicKey(),auth=randomBytes(16)
 const endpoint='https://fcm.googleapis.com/fcm/send/example'
 const sub={endpoint,p256dh:b64url(pub),auth:b64url(auth)}
 const encrypted=await encryptPush(sub,'{"type":"message"}')
 const salt=encrypted.slice(0,16),idLen=encrypted[20],serverPub=encrypted.slice(21,21+idLen)
 assert.equal(idLen,65)
 assert.equal(new DataView(encrypted.buffer).getUint32(16),4096)
 const secret=client.computeSecret(serverPub)
 const ikm=Buffer.from(hkdfSync('sha256',secret,auth,Buffer.concat([Buffer.from('WebPush: info\0'),pub,serverPub]),32))
 const key=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16))
 const nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12))
 const payload=encrypted.slice(21+idLen)
 const dec=createDecipheriv('aes-128-gcm',key,nonce);dec.setAuthTag(payload.slice(-16))
 const plain=Buffer.concat([dec.update(payload.slice(0,-16)),dec.final()])
 assert.equal(plain.at(-1),2);assert.equal(plain.slice(0,-1).toString(),'{"type":"message"}')
 const header=await vapidAuthorization(endpoint,keys,'https://jk-connect.example')
 const jwt=header.match(/t=([^,]+)/)[1],parts=jwt.split('.')
 assert.equal(JSON.parse(Buffer.from(decode(parts[1])).toString()).aud,'https://fcm.googleapis.com')
 assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,decode(parts[2]),new TextEncoder().encode(parts.slice(0,2).join('.'))),true)
 for(const url of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.test/x','https://127.0.0.1/x','https://fcm.googleapis.com:9999/x','https://a@fcm.googleapis.com/x'])assert.equal(pushEndpoint(url),null)
 assert.equal(validSubscription({endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}}),true)
})
test('notifications are for verified recent direct messages only, opt-in, deduplicated and generic',async()=>{
 const {env,clientFactory,req,messages}=await setup()
 const client=createECDH('prime256v1');client.generateKeys()
 const endpoint='https://fcm.googleapis.com/fcm/send/example'
 const subscription={endpoint,keys:{p256dh:b64url(client.getPublicKey()),auth:b64url(randomBytes(16))}}
 const sent=[]
 const run=(user,body)=>handleNotifications(req(user,body),env,{clientFactory,deliver:async sub=>{sent.push(sub.endpoint);return 201}})
 assert.equal((await run(friend,{action:'subscribe',subscription})).status,200)
 assert.equal((await run(stranger,{action:'subscribe',subscription:{...subscription,endpoint:'https://localhost/x'}})).status,400)
 assert.equal((await run(stranger,{action:'message',id})).status,403)
 assert.equal((await run(friend,{action:'message',id})).status,403)
 assert.equal((await (await run(sender,{action:'message',id,recipientId:stranger})).json()).delivered,1)
 assert.deepEqual(sent,[endpoint])
 assert.equal((await (await run(sender,{action:'message',id})).json()).delivered,0)
 assert.equal((await run(friend,{action:'unsubscribe',endpoint})).status,200)
 const second='33333333-3333-4333-8333-333333333333'
 messages.push({...messages[0],id:second})
 assert.equal((await (await run(sender,{action:'message',id:second})).json()).delivered,0)
 assert.equal(sent.length,1)
})
test('service worker displays privacy-preserving alerts and focuses the existing app on tap',async()=>{
 const handlers=new Map(),shown=[],posted=[]
 const source=readFileSync(new URL('../src/sw.js',import.meta.url),'utf8')
 const client={url:'https://example.test/',postMessage:m=>posted.push(m.type),focus:async()=>{}}
 const self={__WB_MANIFEST:[],registration:{scope:'https://example.test/',showNotification:async(title,options)=>shown.push({title,options})},addEventListener:(k,h)=>handlers.set(k,h),clients:{matchAll:async()=>[client]}}
 vm.runInNewContext(source,{self,URL,Set})
 let task
 handlers.get('push')({data:{json:()=>({type:'message',body:'private message'})},waitUntil:p=>task=p})
 await task;assert.equal(shown[0].title,'JK Connect');assert.equal(shown[0].options.body,'You have a new message.')
 handlers.get('notificationclick')({notification:{close(){}},waitUntil:p=>task=p})
 await task;assert.deepEqual(posted,['JK_OPEN_MESSAGES'])
})

test('incoming call push is restricted to the actual caller, accepted callee and fresh ringing call; dedup is separate from messages',async()=>{
 const {env,clientFactory,req,calls,friends}=await setup()
 const client=createECDH('prime256v1');client.generateKeys()
 const sub=(suffix)=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+suffix,keys:{p256dh:b64url(client.getPublicKey()),auth:b64url(randomBytes(16))}})
 const sent=[]
 const run=(user,body)=>handleNotifications(req(user,body),env,{clientFactory,deliver:async (sub,_keys,_subject,_fetch,options)=>{sent.push({endpoint:sub.endpoint,...options});return 201}})
 await run(friend,{action:'subscribe',subscription:sub('friend')})
 await run(stranger,{action:'subscribe',subscription:sub('stranger')})
 for(const person of [friend,stranger])assert.equal((await run(person,{action:'call',id})).status,403)
 assert.equal((await run(sender,{action:'call',id:'99999999-9999-4999-8999-999999999999'})).status,403)
 assert.equal((await (await run(sender,{action:'call',id,recipientId:stranger,callType:'audio'})).json()).delivered,1)
 assert.equal(sent[0].endpoint,sub('friend').endpoint)
 assert.equal(sent[0].payload.type,'call');assert.equal(sent[0].payload.callType,'video')
 assert.equal(sent[0].urgency,'high');assert.ok(sent[0].ttl>0&&sent[0].ttl<=45)
 assert.equal((await (await run(sender,{action:'call',id})).json()).delivered,0)
 assert.equal((await (await run(sender,{action:'message',id})).json()).delivered,1)
 calls[0].status='ended'
 assert.equal((await run(sender,{action:'call',id})).status,403)
 calls[0].status='ringing';calls[0].created_at=new Date(Date.now()-46000).toISOString()
 assert.equal((await run(sender,{action:'call',id})).status,403)
 calls[0].created_at=new Date().toISOString();friends.length=0
 assert.equal((await run(sender,{action:'call',id})).status,403)
})
test('closed-app call push shows voice/video alert and routes to Calls, without exposing caller identity',async()=>{
 const handlers=new Map(),shown=[],posted=[],opened=[]
 const source=readFileSync(new URL('../src/sw.js',import.meta.url),'utf8')
 let windows=[];const self={__WB_MANIFEST:[],registration:{scope:'https://example.test/',showNotification:async(title,options)=>shown.push({title,options})},addEventListener:(k,h)=>handlers.set(k,h),clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}}
 vm.runInNewContext(source,{self,URL,Set})
 let task
 const push=(data)=>handlers.get('push')({data:{json:()=>data},waitUntil:p=>task=p})
 push({type:'call',callId:id,callType:'video',expiresAt:Date.now()+45000,callerName:'PRIVATE'})
 await task;assert.match(shown[0].options.body,/Incoming video call/);assert.doesNotMatch(JSON.stringify(shown[0]),/PRIVATE/)
 assert.equal(shown[0].options.tag,'jk-call-'+id)
 const tap=()=>handlers.get('notificationclick')({notification:{data:shown[0].options.data,close(){}},waitUntil:p=>task=p})
 tap();await task;assert.equal(opened[0],'https://example.test/?open=call')
 windows=[{url:'https://example.test/',postMessage:m=>posted.push(m.type),focus:async()=>{}}]
 tap();await task;assert.deepEqual(posted,['JK_OPEN_CALL'])
 push({type:'call',callId:id,callType:'audio',expiresAt:Date.now()-1000});await task
 assert.match(shown[1].options.body,/missed a call/)
})

test('recipient notification preferences inherit account controls, reject strangers and prioritize verified mentions',async()=>{
 const {env,clientFactory,req,messages}=await setup()
 const pref=(user,body)=>handleNotificationPreferences(req(user,body),env,{clientFactory})
 assert.equal((await pref(friend,{action:'set',peerId:'*',mode:'mentions',calls:1})).status,200)
 assert.equal((await pref(friend,{action:'set',peerId:stranger,mode:'all',calls:0})).status,403)
 const p=await (await pref(friend,{action:'get',peerId:sender})).json()
 assert.equal(p.preferences.mode,'mentions');assert.equal(p.preferences.muteCalls,true)
 assert.equal(mentioned('Hello @Friend','friend'),true);assert.equal(mentioned('email@friend','friend'),false);assert.equal(mentioned('@friendship','friend'),false)
 const client=createECDH('prime256v1');client.generateKeys()
 const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{p256dh:b64url(client.getPublicKey()),auth:b64url(randomBytes(16))}}
 const sent=[];const run=(user,body)=>handleNotifications(req(user,body),env,{clientFactory,deliver:async(_sub,payload)=>{sent.push(payload);return 201}})
 await run(friend,{action:'subscribe',subscription})
 assert.equal((await (await run(sender,{action:'message',id})).json()).delivered,0)
 const second='33333333-3333-4333-8333-333333333333'
 messages.push({...messages[0],id:second,body:'Hello @friend'})
 assert.equal((await (await run(sender,{action:'message',id:second})).json()).delivered,1)
 assert.equal(sent.length,1)
 assert.equal((await pref(friend,{action:'set',peerId:sender,mode:'mute',calls:-1})).status,200)
 const override=await (await pref(friend,{action:'get',peerId:sender})).json();assert.equal(override.preferences.mode,'mute');assert.equal(override.preferences.muteCalls,true)
})
