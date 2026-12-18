import { useCallback, useEffect, useRef, useState } from 'react'

export const VOICE_LIMIT_SECONDS=60
export type VoicePhase='idle'|'requesting'|'recording'|'finishing'|'preview'
export function audioExtension(mime:string){return /mp4|m4a/i.test(mime)?'m4a':/ogg/i.test(mime)?'ogg':/wav/i.test(mime)?'wav':/mpeg|mp3/i.test(mime)?'mp3':'webm'}
export function formatAudioTime(seconds:number){const value=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;return `${Math.floor(value/60)}:${String(value%60).padStart(2,'0')}`}
export function waveform(values:number[],count=48){
  if(!values.length)return Array(count).fill(0) as number[]
  return Array.from({length:count},(_,i)=>{
    const lo=Math.floor(i*values.length/count),hi=Math.max(lo+1,Math.floor((i+1)*values.length/count))
    return Math.min(1,Math.max(0,...values.slice(lo,hi)))
  })
}
export function audioLevel(data:Float32Array|Uint8Array){
  if(!data.length)return 0
  let power=0
  for(const value of data){const normalized=data instanceof Uint8Array?(value-128)/128:value;power+=normalized**2}
  return Math.min(1,Math.sqrt(Math.sqrt(power/data.length))*2.7)
}
function audioContext(){
  const Context=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
  return Context?new Context():null
}
type Capture={stream:MediaStream;recorder:MediaRecorder;context:AudioContext|null;timer:number;started:number;samples:number[];source:MediaStreamAudioSourceNode|null;analyser:AnalyserNode|null;gain:GainNode|null;stoppedAt?:number}
function connectWave(c:Capture,context:AudioContext){
  c.source?.disconnect();c.analyser?.disconnect();c.gain?.disconnect()
  c.context=context
  const analyser=context.createAnalyser();analyser.fftSize=1024
  const source=context.createMediaStreamSource(c.stream),gain=context.createGain()
  gain.gain.value=0
  source.connect(analyser);analyser.connect(gain);gain.connect(context.destination)
  c.source=source;c.analyser=analyser;c.gain=gain
}
export function useVoiceDraft(scope:string|null,onError:(message:string)=>void){
  const [phase,setPhase]=useState<VoicePhase>('idle'),[blob,setBlob]=useState<Blob|null>(null),[url,setUrl]=useState(''),[bars,setBars]=useState<number[]>([]),[seconds,setSeconds]=useState(0),[waveReady,setWaveReady]=useState(false)
  const pendingContext=useRef<AudioContext|null>(null)
  const capture=useRef<Capture|null>(null),sequence=useRef(0),objectUrl=useRef(''),phaseRef=useRef<VoicePhase>('idle'),mounted=useRef(true)
  const setCurrentPhase=(state:VoicePhase)=>{phaseRef.current=state;if(mounted.current)setPhase(state)}
  const release=(c:Capture)=>{
    window.clearInterval(c.timer);c.source?.disconnect();c.analyser?.disconnect();c.gain?.disconnect();c.stream.getTracks().forEach(t=>t.stop());void c.context?.close().catch(()=>{})
  }
  const clear=useCallback(()=>{
    sequence.current++;const context=pendingContext.current;pendingContext.current=null;void context?.close().catch(()=>{});const c=capture.current;capture.current=null
    if(c){c.recorder.ondataavailable=null;c.recorder.onstop=null;c.recorder.onerror=null;if(c.recorder.state!=='inactive')try{c.recorder.stop()}catch{};release(c)}
    if(objectUrl.current){URL.revokeObjectURL(objectUrl.current);objectUrl.current=''}
    phaseRef.current='idle'
    if(mounted.current){setPhase('idle');setBlob(null);setUrl('');setBars([]);setSeconds(0);setWaveReady(false)}
  },[])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clear()}},[clear])
  useEffect(()=>{clear()},[scope,clear])
  async function start(){
    if(!scope||phaseRef.current!=='idle')return
    setCurrentPhase('requesting');const id=++sequence.current
    let stream:MediaStream|null=null,context:AudioContext|null=null
    try{
      if(typeof MediaRecorder==='undefined'||!navigator.mediaDevices?.getUserMedia)throw Error('Voice recording is not supported in this browser.')
      // Start the audio context during the user's gesture where supported.
      try{context=audioContext();pendingContext.current=context;void context?.resume().catch(()=>{})}catch{context=null}
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!mounted.current||sequence.current!==id){stream.getTracks().forEach(t=>t.stop());void context?.close().catch(()=>{});return}
      const preferred=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>typeof MediaRecorder.isTypeSupported==='function'&&MediaRecorder.isTypeSupported(t))
      let recorder:MediaRecorder;try{recorder=new MediaRecorder(stream,preferred?{mimeType:preferred}:undefined)}catch{recorder=new MediaRecorder(stream)}
      const chunks:BlobPart[]=[]
      const c:Capture={stream,recorder,context,timer:0,started:performance.now(),samples:[],source:null,analyser:null,gain:null}
      if(context){try{connectWave(c,context);void context.resume().catch(()=>{})}catch{c.analyser=null}}
      const data=new Uint8Array(1024),floats=new Float32Array(1024)
      capture.current=c;if(pendingContext.current===context)pendingContext.current=null
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onerror=()=>{if(sequence.current===id){clear();onError('The recording stopped unexpectedly. Please try again.')}}
      recorder.onstop=()=>{
        release(c);if(capture.current===c)capture.current=null
        if(!mounted.current||sequence.current!==id)return
        const recorded=new Blob(chunks,{type:recorder.mimeType||(chunks[0] as Blob|undefined)?.type||preferred||'audio/webm'})
        if(!recorded.size){clear();onError('No audio was recorded. Please try again.');return}
        const source=URL.createObjectURL(recorded);objectUrl.current=source
        setBlob(recorded);setUrl(source);setBars(waveform(c.samples));setSeconds(Math.min(VOICE_LIMIT_SECONDS,Math.max(0.1,((c.stoppedAt||performance.now())-c.started)/1000)));setCurrentPhase('preview')
      }
      recorder.start(200);setCurrentPhase('recording')
      c.timer=window.setInterval(()=>{
        if(sequence.current!==id)return
        const elapsed=(performance.now()-c.started)/1000
        let level=0
        const analyser=c.analyser
        const ready=!!analyser&&c.context?.state==='running'
        if(ready&&analyser){
          try{
            if(typeof analyser.getFloatTimeDomainData==='function'){analyser.getFloatTimeDomainData(floats);level=audioLevel(floats)}
            else{analyser.getByteTimeDomainData(data);level=audioLevel(data)}
          }catch{}
        }
        setWaveReady(ready)
        c.samples.push(level)
        setBars(c.samples.slice(-48));setSeconds(elapsed)
        if(elapsed>=VOICE_LIMIT_SECONDS&&recorder.state==='recording'){c.stoppedAt=performance.now();setCurrentPhase('finishing');recorder.stop()}
      },60)
    }catch(e){
      stream?.getTracks().forEach(t=>t.stop());void context?.close().catch(()=>{})
      if(sequence.current===id){clear();onError(e instanceof Error&&e.message.startsWith('Voice recording')?e.message:'Microphone access is unavailable. Check your browser permissions.')}
    }
  }
  async function resumeWave(){
    const c=capture.current;if(!c||phaseRef.current!=='recording')return
    try{
      let context=c.context
      if(!context||context.state==='closed'||!c.analyser){
        if(context&&context.state!=='closed')void context.close().catch(()=>{})
        context=audioContext();if(!context)return
        connectWave(c,context)
      }
      // Called directly from an explicit button tap, including on mobile Safari.
      await context.resume()
      if(capture.current===c)setWaveReady(context.state==='running')
    }catch{/* Recording stays active even if the browser cannot show live levels. */}
  }
  function stop(){const c=capture.current;if(c&&c.recorder.state==='recording'){c.stoppedAt=performance.now();setCurrentPhase('finishing');window.clearInterval(c.timer);try{c.recorder.stop()}catch{clear();onError('Could not finish recording. Please try again.')}}}
  return {phase,blob,url,bars,seconds,waveReady,resumeWave,start,stop,clear,active:phase==='requesting'||phase==='recording'||phase==='finishing'}
}
