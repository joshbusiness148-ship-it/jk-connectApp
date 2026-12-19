import test from 'node:test'
import assert from 'node:assert/strict'
import {buildStoryQueue,nextStoryIndex,storyGesture,PHOTO_DURATION_MS} from '../src/lib/storyPlayback.ts'
import {readFileSync} from 'node:fs'
const now=Date.parse('2026-12-19T12:00:00Z')
const row=(id:string,user_id:string,minutes:number,expired=false)=>({id,user_id,created_at:new Date(now-minutes*60000).toISOString(),expires_at:new Date(now+(expired?-1000:60000)).toISOString()})
test('play order is oldest first for each owner, progresses to the next friend once, and closes after last',()=>{
 const stories=[row('a2','a',1),row('b2','b',2),row('self','me',3),row('a1','a',4),row('b1','b',5),row('expired','c',10,true)]
 const queue=buildStoryQueue(stories,'a','me',now)
 assert.deepEqual(queue.map(s=>s.id),['a1','a2','b1','b2'])
 assert.equal(nextStoryIndex(queue,0,-1,now),-1)
 assert.equal(nextStoryIndex(queue,1,1,now),2)
 assert.equal(nextStoryIndex(queue,3,1,now),-1)
 assert.deepEqual(buildStoryQueue(stories,'b','me',now).map(s=>s.id),['b1','b2'])
 assert.deepEqual(buildStoryQueue(stories,'me','me',now).map(s=>s.id),['self'])
 assert.deepEqual(buildStoryQueue(stories,'c','me',now),[])
 assert.equal(nextStoryIndex(queue,0,1,now+60001),-1)
})
test('touch gestures distinguish taps, swipes and holds',()=>{
 assert.equal(storyGesture(0,0,80,25,360),'previous')
 assert.equal(storyGesture(0,0,80,335,360),'next')
 assert.equal(storyGesture(-80,5,250,40,360),'next')
 assert.equal(storyGesture(80,5,250,40,360),'previous')
 assert.equal(storyGesture(5,90,250,50,360),'close')
 assert.equal(storyGesture(2,1,900,330,360),'resume')
 assert.equal(PHOTO_DURATION_MS,7000)
})
test('viewer uses media duration, actual ended event, holding and visibility, and no video loop',()=>{
 const ui=readFileSync(new URL('../src/StoryPlayback.tsx',import.meta.url),'utf8')
 assert.match(ui,/element\.currentTime\/element\.duration/)
 assert.match(ui,/onEnded=\{\(\)=>\{if\(!latest\.current\.paused\)advanceRef\.current\(\)\}\}/)
 assert.match(ui,/held\|\|manual\|\|hidden\|\|blocked/)
 assert.match(ui,/playsInline/)
 assert.doesNotMatch(ui,/<video[^>]+\bloop\b/)
 assert.match(ui,/setPointerCapture/)
 assert.match(ui,/visibilitychange/)
})
