import test from 'node:test'
import assert from 'node:assert/strict'
import {allowedChatUrl,canKeepMedia,DEVICE_FILE_LIMIT,DEVICE_LIBRARY_LIMIT,DEVICE_ITEM_LIMIT,mediaFileName,safeMediaType,suggestedMime} from '../src/lib/deviceMediaPolicy.ts'
const project='https://example.supabase.co',url=project+'/storage/v1/object/public/jk-chat-media/thread/user/1.jpg'
test('only public chat media on the configured project is eligible',()=>{
  assert.equal(allowedChatUrl(url,project),true)
  for(const bad of [url.replace('jk-chat-media','jk-my-day'),url.replace('example.supabase.co','example.supabase.co.evil.test'),url.replace('https:','http:'),url+'?token=sensitive',url+'#fragment','blob:test','https://user:pass@example.supabase.co/storage/v1/object/public/jk-chat-media/thread/user/1.jpg'])assert.equal(allowedChatUrl(bad,project),false)
})
test('only safe compatible image, video and audio types can be retained',()=>{
  assert.equal(safeMediaType('audio/webm;codecs=opus','audio'),'audio/webm')
  assert.equal(safeMediaType('image/svg+xml','image'),'')
  assert.equal(safeMediaType('text/html','image'),'')
  assert.equal(safeMediaType('video/mp4','audio'),'')
  assert.equal(suggestedMime(url.replace('.jpg','.webm'),'audio'),'audio/webm')
  assert.match(mediaFileName(url,'image','image/jpeg'),/^JK-Connect-image-1\.jpg$/)
})
test('device limit includes replacement size and count, not duplicate copies',()=>{
  assert.equal(canKeepMedia(0,0,DEVICE_FILE_LIMIT),true)
  assert.equal(canKeepMedia(0,0,DEVICE_FILE_LIMIT+1),false)
  assert.equal(canKeepMedia(DEVICE_LIBRARY_LIMIT,5,1),false)
  assert.equal(canKeepMedia(DEVICE_LIBRARY_LIMIT,5,1,1,true),true)
  assert.equal(canKeepMedia(200,DEVICE_ITEM_LIMIT,1),false)
  assert.equal(canKeepMedia(200,DEVICE_ITEM_LIMIT,1,1,true),true)
})
