import {useOnlineStatus} from './lib/connectivity'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {X,UserRound} from 'lucide-react'

export function ProfilePhoto({src,name,className='mini-avatar'}:{src?:string|null;name?:string|null;className?:string}){
  const online=useOnlineStatus()
  const [open,setOpen]=useState(false),[failed,setFailed]=useState(false),[previewFailed,setPreviewFailed]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null)
  const label=name?.trim()||'Member'
  useEffect(()=>{setFailed(false);setPreviewFailed(false);setOpen(false)},[src])
  useEffect(()=>{if(online){setFailed(false);setPreviewFailed(false)}},[online])
  useEffect(()=>{
    if(!open)return
    const focused=document.activeElement as HTMLElement|null
    close.current?.focus()
    const keyboard=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false)}
      if(e.key==='Tab'){e.preventDefault();close.current?.focus()}
    }
    const onCall=()=>setOpen(false)
    window.addEventListener('keydown',keyboard,true);window.addEventListener('jk-call-opened',onCall)
    return()=>{window.removeEventListener('keydown',keyboard,true);window.removeEventListener('jk-call-opened',onCall);if(!document.querySelector('.jk-call-overlay')){if(focused?.isConnected)focused.focus();else trigger.current?.focus()}}
  },[open])
  if(!src||failed)return <span className={className+' jk-profile-initial'} aria-label={label}>{label==='Member'?<UserRound size={19}/>:label[0].toUpperCase()}</span>
  return <>
    <button ref={trigger} type="button" className={className+' jk-profile-photo'} aria-label={'View profile photo of '+label} title="View profile photo" onClick={e=>{e.stopPropagation();setPreviewFailed(false);setOpen(true)}}><img src={src} alt="" onError={()=>setFailed(true)}/></button>
    {open&&createPortal(<div className="jk-profile-overlay" role="dialog" aria-modal="true" aria-label={label+' profile photo'} onClick={()=>setOpen(false)}>
      <header className="jk-profile-view-header" onClick={e=>e.stopPropagation()}><b>{label}</b><button ref={close} type="button" className="jk-profile-close" aria-label="Close profile photo" onClick={()=>setOpen(false)}><X size={25}/></button></header>
      <div className="jk-profile-stage">{previewFailed?<p>Photo unavailable. Connect to the internet and try again.</p>:<img src={src} alt={'Profile photo of '+label} onError={()=>setPreviewFailed(true)} onClick={e=>e.stopPropagation()}/>}</div>
    </div>,document.body)}
  </>
}
