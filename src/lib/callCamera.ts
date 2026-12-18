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
