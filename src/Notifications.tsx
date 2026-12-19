import {useEffect,useState} from 'react'
import {Bell,BellOff,Check} from 'lucide-react'
import {disablePush,enablePush,pushEnabled,pushSupported} from './lib/notifications'
export function NotificationControl({userId,compact=false}:{userId:string;compact?:boolean}){
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
  const supported=pushSupported()
  useEffect(()=>{
    let alive=true
    async function check(){try{const value=await pushEnabled(userId);if(alive)setEnabled(value)}catch{if(alive)setEnabled(false)}}
    void check();window.addEventListener('focus',check)
    return()=>{alive=false;window.removeEventListener('focus',check)}
  },[userId])
  async function toggle(){
    if(busy)return
    setBusy(true);setNotice('')
    try{
      if(enabled){await disablePush(userId);setEnabled(false);setNotice('Notifications turned off for this device.')}
      else{await enablePush(userId);setEnabled(true);setNotice('Message and call notifications enabled.')}
    }catch(e){setNotice(e instanceof Error?e.message:'Notifications could not be changed.');setEnabled(await pushEnabled(userId).catch(()=>false))}
    finally{setBusy(false)}
  }
  if(compact)return <div className="jk-alert-compact"><button type="button" className="jk-alert-button" aria-label={enabled?'Turn off message and call alerts':'Enable message and call alerts'} title={enabled?'Alerts enabled — tap to turn off':'Enable message and call alerts'} disabled={busy} onClick={()=>void toggle()}>{enabled?<Bell size={17}/>:<BellOff size={17}/>}<span>{busy?'Wait…':enabled?'Alerts on':'Alerts'}</span></button>{notice&&<small className="jk-alert-notice" role="status">{notice}</small>}</div>
  return <section className="jk-notification-settings"><div className="jk-notification-heading"><Bell size={22}/><div><h3>Message and call notifications</h3><p>{enabled?'Enabled on this device.':'Get message and incoming voice or video call alerts, even when JK Connect is closed.'}</p></div></div><button type="button" className="primary-button compact" disabled={busy} onClick={()=>void toggle()}>{enabled?<Check size={18}/>:<Bell size={18}/>} {busy?'Please wait…':enabled?'Turn off notifications':'Enable notifications'}</button><small>Tap a call alert to open JK Connect and answer. Sound, lock-screen alerts and delivery depend on your device notification settings. Alerts hide private message text and caller names. On iPhone and iPad, add JK Connect to your Home Screen and open it there first.{!supported?' This browser does not currently support Web Push.':''}</small>{notice&&<p role="status">{notice}</p>}</section>
}
