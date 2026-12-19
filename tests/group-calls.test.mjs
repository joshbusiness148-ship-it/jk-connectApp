import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleGroupCalls} from '../worker/group-calls.mjs'
const host='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',guest='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',stranger='cccccccc-cccc-4ccc-cccc-cccccccccccc'
test('private group links enforce accepted friends, membership, host ending and expiry',async()=>{
 const sql=new DatabaseSync(':memory:'), deleted=[]
 const db={prepare(q){const st=()=>sql.prepare(q);const bind=(...a)=>({async all(){return {results:st().all(...a)}},async first(){return st().get(...a)},async run(){return {meta:{changes:Number(st().run(...a).changes)}}}});return {...bind(),bind}},async batch(stmts){return Promise.all(stmts.map(s=>s.run()))}}
 const env={REACTIONS_DB:db,VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:'test',LIVEKIT_URL:'wss://example.test',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'test'}
 const clientFactory=(_u,_k,opts)=>({auth:{getUser:async()=>({data:{user:{id:opts.global.headers.Authorization.slice(7)}}})},from(){const chain={select(){return chain},eq(){return chain},or(){return chain},then(resolve){resolve({data:[{sender_id:host,receiver_id:guest,status:'accepted'}]})}};return chain}})
 const run=(who,body)=>handleGroupCalls(new Request('https://example.test/api/group-calls',{method:'POST',headers:{Authorization:'Bearer '+who},body:JSON.stringify(body)}),env,{clientFactory,roomFactory:()=>({listRooms:async()=>[],deleteRoom:async name=>deleted.push(name)}),tokenFactory:async(_cfg,user,room,kind)=>[user,room,kind].join(':')})
 assert.equal((await run(host,{action:'create',guests:[host],kind:'audio'})).status,400)
 assert.equal((await run(host,{action:'create',guests:[stranger],kind:'audio'})).status,403)
 const created=await run(host,{action:'create',guests:[guest],kind:'video'});assert.equal(created.status,200)
 const {room}=await created.json(),id=room.id
 assert.equal((await run(host,{action:'create',guests:[guest],kind:'video'})).status,409)
 assert.equal((await run(stranger,{action:'join',id})).status,403)
 assert.equal((await run(guest,{action:'end',id})).status,403)
 const joined=await (await run(guest,{action:'join',id})).json();assert.equal(joined.token,guest+':jk-group-'+id+':video')
 assert.equal((await (await run(guest,{action:'list'})).json()).rooms.length,1)
 assert.equal((await run(host,{action:'end',id})).status,200)
 assert.deepEqual(deleted,['jk-group-'+id]);assert.equal((await run(guest,{action:'join',id})).status,409)
 const second=await (await run(host,{action:'create',guests:[guest],kind:'audio'})).json()
 sql.prepare('UPDATE jk_group_calls SET expires_at=0 WHERE id=?').run(second.room.id)
 assert.equal((await run(guest,{action:'join',id:second.room.id})).status,409)
})
