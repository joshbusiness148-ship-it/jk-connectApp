import type { VideoCaptureOptions } from 'livekit-client'

export type CameraFacing = 'user' | 'environment'
type Device = Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>
type CameraSettings = Pick<MediaTrackSettings, 'deviceId' | 'facingMode'>
type SwitchableTrack = {
  mediaStreamTrack: Pick<MediaStreamTrack, 'getSettings' | 'label' | 'readyState'>
  restartTrack: (options?: VideoCaptureOptions) => Promise<void>
}

export function facingFromLabel(label: string): CameraFacing | undefined {
  if (/\b(front|user|selfie|facetime|face time)\b/i.test(label)) return 'user'
  if (/\b(back|rear|environment|world)\b/i.test(label)) return 'environment'
}
export function cameraFacing(settings: CameraSettings, label: string): CameraFacing | undefined {
  if (settings.facingMode === 'user' || settings.facingMode === 'environment') return settings.facingMode
  return facingFromLabel(label)
}
export const oppositeCamera = (facing: CameraFacing): CameraFacing => facing === 'user' ? 'environment' : 'user'

export async function flipVideoTrack(
  track: SwitchableTrack,
  currentFacing: CameraFacing,
  enumerate: () => Promise<Device[]>,
  stillActive: () => boolean,
): Promise<{ facing: CameraFacing; changed: boolean; available: boolean }> {
  const before = track.mediaStreamTrack.getSettings()
  const previousFacing = cameraFacing(before, track.mediaStreamTrack.label) || currentFacing
  const wanted = oppositeCamera(previousFacing)
  let devices: Device[] = []
  try { devices = (await enumerate()).filter(d => d.kind === 'videoinput' && d.deviceId) } catch { /* Facing mode may still be supported. */ }
  if (!stillActive()) return { facing: previousFacing, changed: false, available: false }
  const alternatives = devices.filter(d => d.deviceId !== before.deviceId)
  // On a single-camera device, avoid interrupting the current feed needlessly.
  if (before.deviceId && devices.length === 1 && alternatives.length === 0) {
    return { facing: previousFacing, changed: false, available: true }
  }
  const preferred = alternatives.find(d => facingFromLabel(d.label) === wanted)
  const unknown = alternatives.find(d => !facingFromLabel(d.label))
  const choices: VideoCaptureOptions[] = []
  if (preferred) choices.push({ deviceId: { exact: preferred.deviceId } })
  choices.push({ facingMode: wanted })
  if (unknown) choices.push({ deviceId: { exact: unknown.deviceId } })
  const isDifferent = () => {
    const next = track.mediaStreamTrack.getSettings()
    const actual = cameraFacing(next, track.mediaStreamTrack.label)
    if (track.mediaStreamTrack.readyState !== 'live') return false
    if (actual && actual !== wanted) return false
    if (before.deviceId && next.deviceId) return before.deviceId !== next.deviceId
    return actual === wanted
  }
  for (const options of choices) {
    if (!stillActive()) return { facing: previousFacing, changed: false, available: false }
    try {
      await track.restartTrack(options)
      if (!stillActive()) return { facing: previousFacing, changed: false, available: false }
      if (isDifferent()) return { facing: cameraFacing(track.mediaStreamTrack.getSettings(), track.mediaStreamTrack.label) || wanted, changed: true, available: true }
    } catch { /* Some browsers require the other selection method. */ }
  }
  // A restart stops the old capture first. Recover the original camera if needed.
  if (!stillActive()) return { facing: previousFacing, changed: false, available: false }
  const after = track.mediaStreamTrack.getSettings()
  if (track.mediaStreamTrack.readyState === 'live' && ((before.deviceId && after.deviceId === before.deviceId) ||
    (!before.deviceId && cameraFacing(after, track.mediaStreamTrack.label) === previousFacing))) {
    return { facing: previousFacing, changed: false, available: true }
  }
  try {
    await track.restartTrack(before.deviceId ? { deviceId: { exact: before.deviceId } } : { facingMode: previousFacing })
    const restored = track.mediaStreamTrack.getSettings()
    const correct = before.deviceId ? restored.deviceId === before.deviceId :
      cameraFacing(restored, track.mediaStreamTrack.label) !== wanted
    return { facing: previousFacing, changed: false, available: stillActive() && correct && track.mediaStreamTrack.readyState === 'live' }
  } catch { return { facing: previousFacing, changed: false, available: false } }
}

// Use browser-native ideal constraints instead of forcing LiveKit's default
// resolution. Older phones and installed web apps can reject the defaults.
export async function acquireCamera(facing:CameraFacing, getMedia:(constraints:MediaStreamConstraints)=>Promise<MediaStream>, active:()=>boolean){
  const choices:MediaStreamConstraints[]=[
    {audio:false,video:{facingMode:{ideal:facing},width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}},
    {audio:false,video:{facingMode:{ideal:facing}}},
    {audio:false,video:true},
  ]
  let last:unknown
  for(const constraints of choices){
    if(!active())throw new Error('Call ended')
    try{
      const stream=await getMedia(constraints)
      const track=stream.getVideoTracks()[0]
      if(!active()||!track){stream.getTracks().forEach(t=>t.stop());throw new Error('Camera not available')}
      return track
    }catch(e){
      last=e
      if(/NotAllowedError|SecurityError|PermissionDeniedError/.test((e as Error)?.name||''))throw e
    }
  }
  throw last
}
export function cameraError(e:unknown){
  const name=(e as Error)?.name||''
  if(/NotAllowed|PermissionDenied|Security/.test(name))return 'Camera permission is blocked. Allow camera access in your phone or browser settings, then tap Camera on.'
  if(/NotReadable|Abort|TrackStart/.test(name))return 'Your camera may be busy in another app. Close other apps using it, then tap Camera on.'
  if(/NotFound|DevicesNotFound/.test(name))return 'No camera was found. Check your phone’s camera access, then tap Camera on.'
  return 'Video could not start. Tap Camera on to retry, or Flip camera to try the other lens.'
}

// Phone browsers often allow only one active camera session. Release the old
// physical camera first and replace the existing published track with a native
// capture from the other lens, preserving the voice connection.
type ReplaceableCamera={mediaStreamTrack:MediaStreamTrack;replaceTrack:(track:MediaStreamTrack,userProvidedTrack:boolean)=>Promise<unknown>}
export async function flipMobileCamera(track:ReplaceableCamera,facing:CameraFacing,getMedia:(c:MediaStreamConstraints)=>Promise<MediaStream>,enumerate:()=>Promise<Device[]>,active:()=>boolean){
  const before=track.mediaStreamTrack.getSettings()
  const previous=cameraFacing(before,track.mediaStreamTrack.label)||facing
  const wanted=oppositeCamera(previous)
  const devices=await enumerate().catch(()=>[])
  if(!active())return {facing:previous,changed:false,available:false}
  const alternate=devices.filter(d=>d.kind==='videoinput'&&d.deviceId&&d.deviceId!==before.deviceId)
  const candidates:MediaTrackConstraints[]=[
    ...alternate.filter(d=>facingFromLabel(d.label)===wanted).map(d=>({deviceId:{exact:d.deviceId}})),
    {facingMode:{exact:wanted}},
    ...alternate.filter(d=>!facingFromLabel(d.label)).map(d=>({deviceId:{exact:d.deviceId}})),
    {facingMode:{ideal:wanted}},
  ]
  track.mediaStreamTrack.stop()
  async function tryCapture(constraints:MediaTrackConstraints,direction:CameraFacing,switching:boolean){
    let native:MediaStreamTrack|undefined
    try{
      if(!active())return false
      const stream=await getMedia({audio:false,video:constraints})
      native=stream.getVideoTracks()[0]
      if(!native||!active()){stream.getTracks().forEach(t=>t.stop());return false}
      const settings=native.getSettings(),actual=cameraFacing(settings,native.label)
      const sameDevice=!!before.deviceId&&settings.deviceId===before.deviceId
      if(switching&&(sameDevice||actual&&actual!==direction)){native.stop();return false}
      if(!switching&&actual&&actual!==direction){native.stop();return false}
      await track.replaceTrack(native,false)
      if(!active()){native.stop();return false}
      return true
    }catch{native?.stop();return false}
  }
  for(const candidate of candidates){
    if(!active())return {facing:previous,changed:false,available:false}
    if(await tryCapture(candidate,wanted,true))return {facing:cameraFacing(track.mediaStreamTrack.getSettings(),track.mediaStreamTrack.label)||wanted,changed:true,available:true}
  }
  if(!active())return{facing:previous,changed:false,available:false}
  const restored=await tryCapture(before.deviceId?{deviceId:{exact:before.deviceId}}:{facingMode:{ideal:previous}},previous,false)
    ||await tryCapture({facingMode:{ideal:previous}},previous,false)
  return {facing:previous,changed:false,available:restored}
}
