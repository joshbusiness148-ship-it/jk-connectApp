import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
test('managed uploads use existing buckets and keep the public URL format',()=>{
 const app=read('../src/App.tsx'),storage=read('../src/lib/mediaStorage.ts')
 for(const b of ['jk-chat-media','jk-my-day','jk-avatars']){
   assert.ok(app.includes("uploadManagedMedia(user.id,'"+b+"'"))
   assert.ok(app.includes("storage.from('"+b+"').getPublicUrl"))
 }
 assert.match(storage,/blob.type.toLowerCase\(\)!=='image\/jpeg'/)
 assert.match(storage,/result.size<blob.size/)
 assert.match(storage,/if\(!result.error\)remember/)
 assert.match(storage,/jk-chat-media':50\*1024\*1024/)
 assert.match(storage,/jk-avatars':5\*1024\*1024/)
})
