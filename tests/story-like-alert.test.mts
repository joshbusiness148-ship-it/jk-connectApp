import test from 'node:test'
import assert from 'node:assert/strict'
import {nextLikeAlert} from '../src/lib/storyLikeAlert.ts'
test('a new story like creates an alert once; reopening and repeat polling do not repeat it',()=>{
 const original={a:{viewCount:1,likeCount:1,latestLike:'000000000100:a'},b:{viewCount:0,likeCount:0,latestLike:null}}
 const first=nextLikeAlert(original,{})
 assert.equal(first.alert?.storyId,'a');assert.equal(first.alert?.likeCount,1)
 const repeat=nextLikeAlert(original,first.seen)
 assert.equal(repeat.alert,null)
 const updated={...original,a:{viewCount:2,likeCount:2,latestLike:'000000000101:b'}}
 const second=nextLikeAlert(updated,repeat.seen)
 assert.equal(second.alert?.likeCount,2)
 assert.equal(nextLikeAlert(updated,second.seen).alert,null)
})
