import {useOnlineStatus} from './lib/connectivity'
import {RefreshCw} from 'lucide-react'
import {APP_BUILD, checkAppUpdate, openAppUpdate, useAppUpdate} from './lib/appUpdates'
export function AppUpdateButton(){
  const update=useAppUpdate(),online=useOnlineStatus()
  if(!update.available||!online)return null
  return <button className="jk-update-button" title="Update to the latest JK Connect" aria-label="App update available" onClick={openAppUpdate}><RefreshCw size={16}/><span>Update</span></button>
}
export function AppVersionSettings(){
  const update=useAppUpdate(),online=useOnlineStatus()
  return <section className="stack-form jk-version-card" aria-label="App version">
    <h3>App version</h3><p className="muted">Build {APP_BUILD.slice(0,16).replace('T',' ')} UTC</p>
    <p role="status">{!online?'You are offline. Reconnect to check for updates.':update.available?'A newer version is ready.':update.checking?'Checking for updates…':update.error|| (update.checked?'You have the latest build.':'Check for the latest phone and laptop features.')}</p>
    <div className="jk-version-actions"><button type="button" className="small-action" disabled={update.checking||!online} onClick={()=>void checkAppUpdate()}><RefreshCw size={15}/>Check for updates</button><button type="button" className="small-action" disabled={!online} onClick={openAppUpdate}>{update.available?'Update now':'Reload latest app'}</button></div>
  </section>
}
