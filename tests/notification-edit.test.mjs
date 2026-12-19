import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createECDH,randomBytes,hkdfSync,createDecipheriv} from 'node:crypto'
import {handleMessageEdits} from '../worker/message-edits.mjs'
import {handleNotifications} from '../worker/notifications.mjs'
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
 const tables={messages,conversation_members:members,friend_requests:friends}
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
 return {env,clientFactory,req,messages,keys,pair}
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
