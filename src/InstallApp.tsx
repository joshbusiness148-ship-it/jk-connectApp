import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Share, PlusSquare, MoreVertical, X, Smartphone, Check } from 'lucide-react'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{outcome: 'accepted'|'dismissed'}>
}
const isInstalled=()=>window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator&{standalone?:boolean}).standalone)
let deferred:InstallPromptEvent|null=null
let installed=isInstalled()
const listeners=new Set<()=>void>()
const notify=()=>listeners.forEach(fn=>fn())
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();deferred=event as InstallPromptEvent;notify()
})
window.addEventListener('appinstalled',()=>{installed=true;deferred=null;notify()})
window.matchMedia('(display-mode: standalone)').addEventListener('change',()=>{installed=isInstalled();notify()})

export function InstallAppButton(){
  const [,redraw]=useState(0)
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  useEffect(()=>{const listener=()=>redraw(v=>v+1);listeners.add(listener);return()=>{listeners.delete(listener)}},[])
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const android=/android/i.test(navigator.userAgent)
  async function install(){
    if(installed)return
    if(deferred){
      setBusy(true)
      const event=deferred
      deferred=null;notify()
      try{
        await event.prompt()
        const result=await event.userChoice
        if(result.outcome==='accepted'){setMessage('Installation requested. Check your home screen when it finishes.');setOpen(true)}
        else{setMessage('Installation cancelled. You can still install from your browser menu.');setOpen(true)}
      }catch{setMessage('Your browser did not open the install prompt. Follow the steps below.');setOpen(true)}
      finally{setBusy(false)}
    }else{setMessage('');setOpen(true)}
  }
  if(installed)return <span className="install-status"><Check size={14}/> App installed</span>
  return <><button type="button" className="install-button" aria-label="Install app" title="Install JK Connect" onClick={()=>void install()} disabled={busy}><Download size={15}/><span>{busy?'Installing…':'Install app'}</span></button>
    {open&&createPortal(<div className="jk-install-overlay" onClick={()=>setOpen(false)}><section className="jk-install-dialog" role="dialog" aria-modal="true" aria-label="Install JK Connect" onClick={e=>e.stopPropagation()}>
      <button className="jk-install-close" aria-label="Close installation guide" onClick={()=>setOpen(false)}><X size={20}/></button>
      <img src="/pwa-192.png" alt="JK Connect" className="jk-install-logo"/><h2>Install JK Connect</h2><p>{message||'Add JK Connect to your home screen for an app-like experience.'}</p>
      {deferred?<button className="primary-button" onClick={()=>void install()}>Install now <Download size={18}/></button>:<ol>
        {ios?<><li><Smartphone size={20}/><div><b>Open JK Connect in Safari</b><small>Use the website on your iPhone or iPad.</small></div></li><li><Share size={20}/><div><b>Tap Share</b><small>Look for Add to Home Screen in the share menu.</small></div></li><li><PlusSquare size={20}/><div><b>Tap Add to Home Screen, then Add</b><small>Find JK Connect alongside your apps.</small></div></li></>:android?<><li><Smartphone size={20}/><div><b>Open JK Connect in Chrome</b><small>Use the regular browser, not a browser inside another app.</small></div></li><li><MoreVertical size={20}/><div><b>Open the three-dot menu</b><small>Select Install app or Add to Home screen.</small></div></li><li><PlusSquare size={20}/><div><b>Confirm installation</b><small>The JK Connect icon appears on your phone.</small></div></li></>:<><li><Smartphone size={20}/><div><b>Open JK Connect in Chrome or Edge</b><small>Use the normal HTTPS website.</small></div></li><li><Download size={20}/><div><b>Look for the Install app option</b><small>Check the address bar or browser menu.</small></div></li></>}
      </ol>}
      <small className="jk-install-note">If the browser does not offer installation, you can still use JK Connect normally on the web. Installation depends on your browser and device.</small>
      <button className="small-action" onClick={()=>setOpen(false)}>Close</button>
    </section></div>,document.body)}
  </>
}
