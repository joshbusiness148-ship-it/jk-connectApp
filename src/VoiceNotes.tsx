import { useEffect,useRef,useState } from 'react'
import { Mic, Pause, Play, Square, Trash2, X } from 'lucide-react'
import { formatAudioTime, waveform } from './lib/voiceNotes'
import type { useVoiceDraft } from './lib/voiceNotes'

function Wave({bars,progress=0,live=false}:{bars:number[];progress?:number;live?:boolean}){
  const visible=live?[...Array(Math.max(0,48-bars.length)).fill(0),...bars.slice(-48)]:bars.length?bars:Array(48).fill(0)
  return <svg className={`jk-wave-svg ${live?'live':''}`} viewBox="0 0 192 40" preserveAspectRatio="none" aria-hidden="true">{visible.map((v,i)=>{const h=Math.max(3,Math.min(34,v*31+3));return <rect key={i} x={i*192/visible.length+0.7} y={(40-h)/2} width={Math.max(1,192/visible.length-1.4)} height={h} rx={1.3} className={i/visible.length<progress?'played':''}/>})}</svg>
}
async function readWave(url:string){
  // Decode only when the user chooses to play an audio message. Playback still works if decoding fails.
  const response=await fetch(url)
  if(!response.ok||Number(response.headers.get('content-length')||0)>12_000_000)return []
  const bytes=await response.arrayBuffer();if(bytes.byteLength>12_000_000)return []
  const Context=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
  if(!Context)return []
  const ctx=new Context()
  try{
    const decoded=await ctx.decodeAudioData(bytes),samples=decoded.getChannelData(0),peaks:number[]=[]
    const block=Math.max(1,Math.floor(samples.length/96))
    for(let i=0;i<samples.length;i+=block){let peak=0;for(let j=i;j<Math.min(i+block,samples.length);j+=Math.max(1,Math.floor(block/256)))peak=Math.max(peak,Math.abs(samples[j]));peaks.push(peak)}
    return waveform(peaks)
  }finally{void ctx.close().catch(()=>{})}
}
export function VoicePlayer({src,bars=[],duration:hint=0,label='Voice message',preview=false}:{src:string;bars?:number[];duration?:number;label?:string;preview?:boolean}){
  const audio=useRef<HTMLAudioElement|null>(null),loaded=useRef(false),alive=useRef(true)
  const [playing,setPlaying]=useState(false),[at,setAt]=useState(0),[duration,setDuration]=useState(hint),[decoded,setDecoded]=useState<number[]>([]),[issue,setIssue]=useState('')
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;audio.current?.pause()}},[])
  function time(){const a=audio.current;if(a){setAt(a.currentTime||0);if(Number.isFinite(a.duration)&&a.duration>0)setDuration(a.duration)}}
  async function toggle(){
    const a=audio.current;if(!a)return
    try{if(a.paused){setIssue('');await a.play();if(!bars.length&&!loaded.current){loaded.current=true;void readWave(src).then(b=>{if(alive.current)setDecoded(b)}).catch(()=>{})}}else a.pause()}catch{setIssue('Audio could not play. Try again.')}
  }
  const total=duration||hint
  return <div className="jk-voice-player" aria-label={label}>
    <audio ref={audio} src={src} preload="metadata" onLoadedMetadata={time} onDurationChange={time} onTimeUpdate={time} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);setAt(0);if(audio.current)audio.current.currentTime=0}}/>
    <button className={`jk-voice-play ${preview?"preview-play":""}`} type="button" aria-label={playing?'Pause audio':'Play audio'} onClick={()=>void toggle()}>{playing?<Pause size={20}/>:<Play size={20}/>} {preview&&<span>{playing?'Pause':'Play'}</span>}</button>
    <div className="jk-voice-track"><div className="jk-wave-seek"><Wave bars={bars.length?bars:decoded} progress={total?at/total:0}/><input type="range" aria-label="Seek audio" min={0} max={total||1} step=".1" value={Math.min(at,total||1)} disabled={!total} onChange={e=>{const a=audio.current;if(a){a.currentTime=Number(e.target.value);setAt(a.currentTime)}}}/></div><div className="jk-voice-duration"><span>{formatAudioTime(at)}</span><span>{total?formatAudioTime(total):'Voice note'}</span></div></div>
    {issue&&<small role="alert">{issue}</small>}
  </div>
}
export function VoiceDraft({voice,disabled}:{voice:ReturnType<typeof useVoiceDraft>;disabled:boolean}){
  if(voice.phase==='idle')return null
  return <section className={`jk-voice-draft ${voice.phase==="preview"?"preview-draft":"recording-draft"}`} aria-label="Voice note recording">
    {voice.phase==='preview'?<><div className="jk-voice-draft-heading">Voice note <small>Listen before sending</small></div><VoicePlayer key={voice.url} src={voice.url} bars={voice.bars} duration={voice.seconds} label="Preview voice note" preview/><button className="jk-voice-discard" disabled={disabled} type="button" onClick={voice.clear} aria-label="Discard voice note"><Trash2 size={18}/><span>Delete</span></button></>:<>
      <span className={`jk-record-indicator ${voice.phase==='recording'?'recording':''}`}><Mic size={19}/></span>
      <div className="jk-voice-track"><span className="jk-voice-draft-heading">{voice.phase==='requesting'?'Allow microphone access':voice.phase==='finishing'?'Preparing preview…':'Recording'} <small>{formatAudioTime(voice.seconds)}</small></span><Wave bars={voice.bars} live/>{voice.phase==='recording'&&!voice.waveReady&&<button type="button" className="jk-wave-retry" onClick={()=>void voice.resumeWave()}>Enable live waveform</button>}</div>
      {voice.phase==='recording'&&<button className="jk-voice-stop" type="button" onClick={voice.stop} aria-label="Stop and preview recording"><Square size={17}/><span>Stop</span></button>}
      <button className="jk-voice-discard" type="button" onClick={voice.clear} aria-label="Cancel recording"><X size={20}/><span>Cancel</span></button>
    </>}
  </section>
}
