import {useEffect,useState} from 'react'
import {Volume2} from 'lucide-react'
import type {Room} from 'livekit-client'
type OutputDevice=MediaDeviceInfo
export function AudioOutput({room,onError}:{room:Room|null;onError:(message:string)=>void}){
 const [outputs,setOutputs]=useState<OutputDevice[]>([]),[selected,setSelected]=useState('default'),[busy,setBusy]=useState(false)
 useEffect(()=>{
  if(!room||!navigator.mediaDevices||typeof (HTMLMediaElement.prototype as any).setSinkId!=='function')return
  let active=true
  async function refresh(){try{const list=await navigator.mediaDevices.enumerateDevices();if(active)setOutputs(list.filter(d=>d.kind==='audiooutput'&&d.deviceId))}catch{}}
  void refresh();navigator.mediaDevices.addEventListener('devicechange',refresh)
  return()=>{active=false;navigator.mediaDevices.removeEventListener('devicechange',refresh)}
 },[room])
 if(!room||!outputs.length)return null
 return <label className="jk-output-control"><Volume2 size={20}/><span>Audio output</span><select aria-label="Choose call audio output" value={selected} disabled={busy} onChange={async e=>{const id=e.currentTarget.value;setBusy(true);try{await room.switchActiveDevice('audiooutput',id);setSelected(id)}catch{onError('This device does not allow switching call audio output. Use your phone or system audio controls.')}finally{setBusy(false)}}}><option value="default">System default</option>{outputs.filter(d=>d.deviceId!=='default').map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Audio device '+(i+1)}</option>)}</select></label>
}
