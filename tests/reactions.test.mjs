import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const alice=uuid(1),bob=uuid(2),outsider=uuid(3),message=uuid(4),story=uuid(5),conversation=uuid(6),expired=uuid(7)
const sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync(new URL('../worker/migrations/001-reactions.sql',import.meta.url),'utf8'))
const db={prepare(sql){return {bind(...args){const statement=sqlite.prepare(sql);return {all:async()=>({results:statement.all(...args)}),run:async()=>statement.run(...args)}}}}}
let identity=alice
const original=globalThis.fetch
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url)
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}})
 if(url.pathname==='/auth/v1/user')return json({id:identity})
 if(url.pathname==='/rest/v1/messages')return json([{id:message,sender_id:alice,conversation_id:conversation}])
 if(url.pathname==='/rest/v1/conversation_members')return json(identity===outsider?[]:[{conversation_id:conversation}])
 if(url.pathname==='/rest/v1/my_day_stories')return json([{id:story,user_id:alice,expires_at:new Date(Date.now()+3600000).toISOString()},{id:expired,user_id:alice,expires_at:new Date(Date.now()-1000).toISOString()}].filter(row=>url.searchParams.get('id')?.includes(row.id)))
 if(url.pathname==='/rest/v1/friend_requests')return json(identity===bob?[{sender_id:alice,receiver_id:bob}]:[])
 throw Error('Unexpected request: '+url.pathname)
}
const {handleReactions}=await import('../worker/reactions.mjs')
const env={VITE_SUPABASE_URL:'https://test.supabase.example',VITE_SUPABASE_ANON_KEY:'test-key',REACTIONS_DB:db}
async function run(user,body,auth='Bearer fake'){identity=user;return handleReactions(new Request('https://app.example/api/reactions',{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)}),env)}
const list=(kind,ids)=>({action:'list',kind,ids})
const set=(kind,id,liked)=>({action:'set',kind,id,liked})
test('reactions are idempotent, visible only to permitted members and status likes private',async()=>{
 try{
  assert.equal((await run(bob,set('message',message,true),'')).status,401)
  assert.equal((await run(alice,set('message',message,true))).status,403)
  assert.equal((await run(outsider,set('message',message,true))).status,403)
  assert.deepEqual((await (await run(outsider,list('message',[message]))).json()).reactions,{})
  for(let i=0;i<2;i++)assert.deepEqual((await (await run(bob,set('message',message,true))).json()).reactions[message],{liked:true,count:1})
  assert.deepEqual((await (await run(alice,list('message',[message]))).json()).reactions[message],{liked:false,count:1})
  assert.deepEqual((await (await run(bob,set('message',message,false))).json()).reactions[message],{liked:false,count:0})
  assert.equal((await run(outsider,set('story',story,true))).status,403)
  assert.equal((await run(alice,set('story',story,true))).status,403)
  assert.equal((await run(bob,set('story',expired,true))).status,403)
  assert.deepEqual((await (await run(bob,set('story',story,true))).json()).reactions[story],{liked:true})
  assert.deepEqual((await (await run(alice,list('story',[story]))).json()).reactions[story],{liked:false,count:1})
  assert.deepEqual((await (await run(outsider,list('story',[story]))).json()).reactions,{})
  assert.equal((await run(bob,list('message',['not-a-uuid']))).status,400)
 }finally{globalThis.fetch=original;sqlite.close()}
})
