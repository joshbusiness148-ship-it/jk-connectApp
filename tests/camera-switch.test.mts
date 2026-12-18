import test from 'node:test'
import assert from 'node:assert/strict'
import { flipVideoTrack, cameraFacing } from '../src/lib/callCamera.ts'
import type { VideoCaptureOptions } from 'livekit-client'

const front = { kind: 'videoinput' as const, deviceId: 'front', label: 'Front Camera' }
const back = { kind: 'videoinput' as const, deviceId: 'back', label: 'Back Camera' }
const unknown = { kind: 'videoinput' as const, deviceId: 'second', label: 'USB webcam' }
const devices = async () => [front, back]
type Setting = { deviceId: string; facingMode?: string }
const camera = (id: string, mode?: string, label='') => ({
  label, readyState:'live' as MediaStreamTrackState, getSettings:():Setting=>({deviceId:id,facingMode:mode}),
})
function fakeTrack(start:ReturnType<typeof camera>, change:(options:VideoCaptureOptions)=>ReturnType<typeof camera>){
  const attempts:VideoCaptureOptions[]=[]
  const track = {mediaStreamTrack:start, async restartTrack(options:VideoCaptureOptions={}) {
    attempts.push(options)
    // Real LiveKit releases the previous camera before capturing another.
    this.mediaStreamTrack.readyState='ended'
    this.mediaStreamTrack=change(options)
  }}
  return {track,attempts}
}
const exact=(o:VideoCaptureOptions)=>typeof o.deviceId==='object'&&!Array.isArray(o.deviceId)?o.deviceId.exact:undefined
test('switches the published camera front to back and back to front', async()=>{
  const {track,attempts}=fakeTrack(camera('front','user','Front Camera'),o=>{
    return exact(o)==='back'?camera('back','environment','Back Camera'):camera('front','user','Front Camera')
  })
  assert.deepEqual(await flipVideoTrack(track,'user',devices,()=>true),{facing:'environment',changed:true,available:true})
  assert.deepEqual(await flipVideoTrack(track,'environment',devices,()=>true),{facing:'user',changed:true,available:true})
  assert.deepEqual(attempts.map(exact),['back','front'])
})
test('a single camera remains live without restarting',async()=>{
  const {track,attempts}=fakeTrack(camera('front','user'),()=>{throw Error('must not restart')})
  assert.deepEqual(await flipVideoTrack(track,'user',async()=>[front],()=>true),{facing:'user',changed:false,available:true})
  assert.equal(attempts.length,0)
})
test('switches an unlabeled alternative camera when facing mode selects the same device',async()=>{
  const {track}=fakeTrack(camera('front'),o=>exact(o)==='second'?camera('second'):camera('front'))
  assert.deepEqual(await flipVideoTrack(track,'user',async()=>[{...front,label:''},unknown],()=>true),{facing:'environment',changed:true,available:true})
})
test('restores the previous camera when the requested one is unavailable',async()=>{
  const {track,attempts}=fakeTrack(camera('front','user'),o=>{
    if(exact(o)==='front')return camera('front','user')
    throw Error('unavailable')
  })
  assert.deepEqual(await flipVideoTrack(track,'user',devices,()=>true),{facing:'user',changed:false,available:true})
  assert.equal(exact(attempts.at(-1)!), 'front')
  assert.equal(track.mediaStreamTrack.readyState,'live')
})
test('reports when both the alternate and original cameras cannot be started',async()=>{
  const {track}=fakeTrack(camera('front','user'),()=>{throw Error('unavailable')})
  assert.deepEqual(await flipVideoTrack(track,'user',devices,()=>true),{facing:'user',changed:false,available:false})
})
test('does not start any capture after the call ends',async()=>{
  const {track,attempts}=fakeTrack(camera('front','user'),()=>{throw Error('must not restart')})
  assert.equal((await flipVideoTrack(track,'user',devices,()=>false)).available,false)
  assert.equal(attempts.length,0)
})
test('actual facing metadata overrides device label',()=>assert.equal(cameraFacing({facingMode:'environment'},'front camera'),'environment'))

import {acquireCamera,cameraError} from '../src/lib/callCamera.ts'
test('mobile capture retries a minimal constraint if the phone rejects the preferred settings',async()=>{
 const attempts:MediaStreamConstraints[]=[]
 const track={stop:()=>{},readyState:'live'} as unknown as MediaStreamTrack
 const result=await acquireCamera('environment',async options=>{
  attempts.push(options)
  if(attempts.length===1)throw new DOMException('Too restrictive','OverconstrainedError')
  return {getVideoTracks:()=>[track],getTracks:()=>[track]} as unknown as MediaStream
 },()=>true)
 assert.equal(result,track)
 assert.deepEqual(attempts[1],{audio:false,video:{facingMode:{ideal:'environment'}}})
})
test('permission rejection does not repeatedly prompt and gives a corrective message',async()=>{
 let attempts=0
 await assert.rejects(acquireCamera('user',async()=>{attempts++;throw new DOMException('Denied','NotAllowedError')},()=>true),{name:'NotAllowedError'})
 assert.equal(attempts,1)
 assert.match(cameraError(new DOMException('Denied','NotAllowedError')),/permission/)
})
test('a camera obtained after a call ends is immediately released',async()=>{
 let active=true,stopped=false
 await assert.rejects(acquireCamera('user',async()=>{active=false;return {getVideoTracks:()=>[{stop(){stopped=true}}],getTracks:()=>[{stop(){stopped=true}}]} as unknown as MediaStream},()=>active))
 assert.equal(stopped,true)
})

import {flipMobileCamera} from '../src/lib/callCamera.ts'
function nativeCam(id:string,facing:'user'|'environment'){
  let stopped=false
  return {label:facing==='user'?'Front Camera':'Back Camera',getSettings:()=>({deviceId:id,facingMode:facing}),stop:()=>{stopped=true},get stopped(){return stopped}} as unknown as MediaStreamTrack & {stopped:boolean}
}
test('phone swap releases front camera before obtaining rear camera and replaces published track',async()=>{
  const frontTrack=nativeCam('front','user'),backTrack=nativeCam('back','environment')
  let replacements=0
  const track={mediaStreamTrack:frontTrack,async replaceTrack(next:MediaStreamTrack,owned:boolean){assert.equal(owned,false);this.mediaStreamTrack=next as typeof frontTrack;replacements++}}
  const result=await flipMobileCamera(track,'user',async options=>{
    assert.equal(frontTrack.stopped,true)
    assert.equal(options.audio,false)
    return {getVideoTracks:()=>[backTrack],getTracks:()=>[backTrack]} as unknown as MediaStream
  },devices,()=>true)
  assert.deepEqual(result,{facing:'environment',changed:true,available:true})
  assert.equal(replacements,1)
  assert.equal(track.mediaStreamTrack,backTrack)
})
test('phone swap rejects same lens and restores original if second lens cannot be opened',async()=>{
  const frontTrack=nativeCam('front','user')
  const track={mediaStreamTrack:frontTrack,async replaceTrack(next:MediaStreamTrack){this.mediaStreamTrack=next as typeof frontTrack}}
  let captures=0
  const result=await flipMobileCamera(track,'user',async()=>{
    captures++
    const same=nativeCam('front','user');return {getVideoTracks:()=>[same],getTracks:()=>[same]} as unknown as MediaStream
  },devices,()=>true)
  assert.deepEqual(result,{facing:'user',changed:false,available:true})
  assert.ok(captures>1)
})
