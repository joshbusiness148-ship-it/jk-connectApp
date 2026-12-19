import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {handleCallHistory,canHideMissed,canHideCall} from '../worker/call-history.mjs'
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const [receiver,caller,intruder,missed,answered,ringing]=[1,2,3,4,5,6].map(uuid)
const calls=[
 {id:missed,caller_id:caller,callee_id:receiver,status:'missed',accepted_at:null},
 {id:answered,caller_id:receiver,callee_id:caller,status:'ended',accepted_at:'2026-12-18T09:00:00Z'},
 {id:ringing,caller_id:caller,callee_id:receiver,status:'ringing',accepted_at:null}
]
test('completed call deletion is authenticated, per participant, idempotent, and does not erase shared calls',async()=>{
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec(readFileSync(new URL('../worker/migrations/002-hidden-calls.sql',import.meta.url),'utf8'))
 const db={prepare(sql){return {bind(...args){return {all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>sqlite.prepare(sql).run(...args)}}}},batch:async stmts=>Promise.all(stmts.map(s=>s.run()))}
 const original=globalThis.fetch
 let identity=receiver
 globalThis.fetch=async input=>{
   const url=new URL(typeof input==='string'||input instanceof URL?input:input.url)
   const json=data=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}})
   if(url.pathname==='/auth/v1/user')return json({id:identity})
   if(url.pathname==='/rest/v1/call_sessions')return json(calls.filter(x=>url.searchParams.get('id')?.includes(x.id)))
   throw Error('Unexpected route')
 }
 const env={VITE_SUPABASE_URL:'https://test.supabase.example',VITE_SUPABASE_ANON_KEY:'test-key',REACTIONS_DB:db}
 const run=(user,body,auth='Bearer fake')=>{identity=user;return handleCallHistory(new Request('https://app.example/api/call-history',{method:'POST',headers:{authorization:auth,'Content-Type':'application/json'},body:JSON.stringify(body)}),env)}
 try{
  assert.equal((await run(receiver,{action:'hide',ids:[missed]},'')).status,401)
  assert.equal((await run(intruder,{action:'hide',ids:[missed]})).status,403)
  assert.equal((await run(receiver,{action:'hide',ids:[ringing]})).status,403)
  for(let i=0;i<2;i++)assert.deepEqual(await (await run(receiver,{action:'hide',ids:[missed,answered]})).json(),{ids:[missed,answered]})
  assert.deepEqual(await (await run(receiver,{action:'list'})).json(),{ids:[missed,answered]})
  assert.deepEqual(await (await run(caller,{action:'list'})).json(),{ids:[]})
  assert.deepEqual(await (await run(caller,{action:'hide',ids:[missed]})).json(),{ids:[missed]})
  assert.deepEqual(await (await run(caller,{action:'list'})).json(),{ids:[missed]})
  assert.equal(calls.length,3)
  assert.equal(canHideMissed({callee_id:receiver,status:'ended',accepted_at:null},receiver),true)
  assert.equal(canHideCall({caller_id:caller,callee_id:receiver,status:'ended',accepted_at:'2026-12-18T09:00:00Z'},caller),true)
  assert.equal(canHideCall({caller_id:caller,callee_id:receiver,status:'ringing',accepted_at:null},caller),false)
 }finally{globalThis.fetch=original;sqlite.close()}
})
