import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleDiscover,validateListing,CATEGORIES} from '../worker/discover.mjs'
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',admin='33333333-3333-4333-8333-333333333333'
function memoryDB(){
  const db=new DatabaseSync(':memory:')
  const prepare=(sql,values=[])=>({
    bind:(...v)=>prepare(sql,v),
    all:async()=>({results:db.prepare(sql).all(...values)}),
    first:async()=>db.prepare(sql).get(...values)||null,
    run:async()=>({meta:{changes:Number(db.prepare(sql).run(...values).changes)}})
  })
  return {prepare,batch:async statements=>{db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}
}
const data={name:'Paper Studio',category:CATEGORIES[0],description:'Handmade notebooks and school stationery.'}
test('directory validates submissions, hides drafts and owner identity, requires moderator and permits reporting/removal',async()=>{
 const env={REACTIONS_DB:memoryDB(),VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:'test',DISCOVER_ADMIN_IDS:admin}
 const clientFactory=()=>({auth:{getUser:async(token)=>({data:{user:{id:token}}})}})
 async function call(id,body){
   const req=new Request('https://example.test/api/discover',{method:'POST',headers:{Authorization:'Bearer '+id},body:JSON.stringify(body)})
   const result=await handleDiscover(req,env,{clientFactory})
   return {status:result.status,...await result.json()}
 }
 assert.equal((await call('bad',{action:'list'})).status,401)
 assert.equal(validateListing({...data,description:'Visit https://example.com'}),null)
 assert.equal(validateListing({...data,category:'Unlisted'}),null)
 assert.equal((await call(owner,{action:'submit',...data,status:'approved',sponsored:1})).status,200)
 const mine=(await call(owner,{action:'list'})).mine
 assert.equal(mine.status,'pending')
 assert.equal(mine.sponsored,0)
 assert.deepEqual((await call(other,{action:'list'})).listings,[])
 assert.equal((await call(other,{action:'review',id:mine.id,status:'approved',updatedAt:mine.updated_at})).status,403)
 assert.equal((await call(admin,{action:'moderation'})).queue.length,1)
 assert.equal((await call(admin,{action:'review',id:mine.id,status:'approved',updatedAt:mine.updated_at})).status,200)
 const approved=(await call(other,{action:'list'})).listings[0]
 assert.equal(approved.name,data.name)
 assert.equal(approved.owner_id,undefined)
 assert.equal((await call(other,{action:'report',id:mine.id,reason:'spam'})).status,200)
 assert.equal((await call(other,{action:'report',id:mine.id,reason:'spam'})).status,200)
 assert.equal((await call(admin,{action:'moderation'})).queue[0].reports,1)
 assert.equal((await call(owner,{action:'submit',...data,name:'Updated studio'})).status,200)
 assert.equal((await call(admin,{action:'review',id:mine.id,status:'approved',updatedAt:mine.updated_at})).status,409)
 assert.equal((await call(other,{action:'list'})).listings.length,0)
 assert.equal((await call(owner,{action:'remove'})).status,200)
 assert.equal((await call(owner,{action:'list'})).mine,null)
})
