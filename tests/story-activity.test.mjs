import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {handleStoryActivity} from '../worker/story-activity.mjs'

const poster='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',first='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',second='cccccccc-cccc-4ccc-cccc-cccccccccccc',stranger='dddddddd-dddd-4ddd-dddd-dddddddddddd'
const story='11111111-1111-4111-8111-111111111111',otherStory='22222222-2222-4222-8222-222222222222',expiredStory='33333333-3333-4333-8333-333333333333'
const future=new Date(Date.now()+3600000).toISOString()
function setup(){
 const sql=new DatabaseSync(':memory:')
 sql.exec(readFileSync(new URL('../worker/migrations/001-reactions.sql',import.meta.url),'utf8'))
 sql.exec(readFileSync(new URL('../worker/migrations/004-story-views.sql',import.meta.url),'utf8'))
 const db={prepare(query){
  const statement=sql.prepare(query)
  const bound=(...params)=>({async all(){return{results:statement.all(...params)}},async run(){return{meta:{changes:Number(statement.run(...params).changes)}}}})
  return {...bound(),bind:bound}
 }}
 const tables={my_day_stories:[{id:story,user_id:poster,expires_at:future},{id:otherStory,user_id:second,expires_at:future},{id:expiredStory,user_id:poster,expires_at:new Date(Date.now()-1000).toISOString()}],
  friend_requests:[{id:'a',sender_id:poster,receiver_id:first,status:'accepted'},{id:'b',sender_id:second,receiver_id:poster,status:'accepted'}],
  profiles:[{id:first,full_name:'Ada',username:'ada',avatar_url:'https://example.test/avatar.png'},{id:second,full_name:'Ben',username:'ben',avatar_url:null},{id:stranger,full_name:'Stranger',username:'stranger',avatar_url:null}]}
 // Intentionally permissive fake Supabase so explicit server access checks are exercised.
 const clientFactory=(_url,_key,opts)=>{
  const user=opts.global.headers.Authorization.slice(7)
  return {auth:{getUser:async()=>({data:{user:{id:user}}})},from(table){
   let rows=[...tables[table]]
   const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(k,v){rows=rows.filter(r=>v.includes(r[k]));return q},gt(k,v){rows=rows.filter(r=>r[k]>v);return q},or(){return q},order(){return q},range(a,b){rows=rows.slice(a,b+1);return q},limit(n){rows=rows.slice(0,n);return q},then(resolve){resolve({data:rows,error:null})}}
   return q
  }}
 }
 const env={REACTIONS_DB:db,VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_ANON_KEY:'example'}
 const run=(user,body)=>handleStoryActivity(new Request('https://example.test/api/story-activity',{method:'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:JSON.stringify(body)}),env,clientFactory)
 return {run,sql,tables}
}
test('view receipts are per person, exclude self, and require an active accepted-friend update',async()=>{
 const {run,sql}=setup()
 assert.equal((await (await run(poster,{action:'record',id:story})).json()).recorded,false)
 for(let i=0;i<3;i++)assert.equal((await (await run(first,{action:'record',id:story,viewer_id:stranger})).json()).recorded,true)
 assert.equal((await (await run(second,{action:'record',id:story})).json()).recorded,true)
 assert.equal((await run(stranger,{action:'record',id:story})).status,403)
 assert.equal((await run(first,{action:'record',id:expiredStory})).status,404)
 assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM story_views').get().count,2)
 const summary=await (await run(poster,{action:'summary',ids:[story]})).json()
 assert.equal(summary.activity[story].viewCount,2)
 assert.equal(summary.activity[story].likeCount,0)
})
test('only the poster can see viewer profiles and likes; prior likes never fabricate views',async()=>{
 const {run,sql,tables}=setup()
 await run(first,{action:'record',id:story})
 const exp=Math.floor(Date.parse(future)/1000)
 for(const user of [first,second,stranger])sql.prepare("INSERT INTO reactions(kind,target_id,user_id,expires_at) VALUES('story',?,?,?)").run(story,user,exp)
 const views=await (await run(poster,{action:'people',id:story,mode:'views',offset:0})).json()
 assert.equal(views.viewCount,1)
 assert.equal(views.likeCount,2)
 assert.deepEqual(views.people.map(p=>[p.id,p.name,p.liked]),[[first,'Ada',true]])
 assert.equal(views.people[0].avatarUrl,'https://example.test/avatar.png')
 const likes=await (await run(poster,{action:'people',id:story,mode:'likes',offset:0})).json()
 assert.equal(likes.people.length,2)
 assert.equal(likes.people.find(p=>p.id===second).viewedAt,null)
 const summary=await (await run(poster,{action:'summary',ids:[story,otherStory,expiredStory]})).json()
 assert.equal(summary.activity[story].viewCount,1)
 assert.equal(summary.activity[story].likeCount,2)
 assert.ok(summary.activity[story].latestLike)
 assert.equal(summary.activity[otherStory],undefined);assert.equal(summary.activity[expiredStory],undefined)
 assert.equal((await run(first,{action:'people',id:story,mode:'views',offset:0})).status,403)
 assert.deepEqual((await (await run(first,{action:'summary',ids:[story]})).json()).activity,{})
 assert.equal((await run(poster,{action:'purge',id:story})).status,409)
 // Removed friends aren't exposed in the current activity list.
 tables.friend_requests= tables.friend_requests.filter(f=>f.sender_id!==poster||f.receiver_id!==first)
 const removed=await (await run(poster,{action:'people',id:story,mode:'views',offset:0})).json()
 assert.equal(removed.viewCount,0);assert.deepEqual(removed.people,[])
 // A deleted update is no longer readable and the poster can clean up its receipts.
 tables.my_day_stories=tables.my_day_stories.filter(s=>s.id!==story)
 assert.equal((await run(poster,{action:'people',id:story,mode:'views',offset:0})).status,404)
 await run(stranger,{action:'purge',id:story})
 assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM story_views').get().count,1)
 assert.equal((await run(poster,{action:'purge',id:story})).status,200)
 assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM story_views').get().count,0)
})
test('client records only an opened update and includes explicit privacy disclosure and direct chat route',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
 const hook=readFileSync(new URL('../src/lib/storyActivity.ts',import.meta.url),'utf8')
 const ui=readFileSync(new URL('../src/StoryActivity.tsx',import.meta.url),'utf8')
 assert.ok(app.includes('useStoryViewReceipt(updatesOnly?viewStory:null,user.id)'))
 assert.ok(hook.includes('story.user_id===userId')&&hook.includes('document.hidden'))
 assert.ok(app.includes('its author can see your view and any like you leave'))
 assert.ok(ui.includes("'Message '+person.name"))
 assert.ok(app.includes('onOpenViewerChat?.(id)')&&app.includes('void openChat(profile)'))
 assert.ok(app.includes('StoryLikeToast')&&app.includes('ActivityButtons')&&app.includes('StoryPeopleSheet'))
})
