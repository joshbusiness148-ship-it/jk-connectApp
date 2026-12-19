import {MessageCircle,Sparkles,Users,Phone,Settings,WifiOff,RefreshCw} from 'lucide-react'
import {useState} from 'react'
const tabs=[{name:'Messages',Icon:MessageCircle},{name:'My Day',Icon:Sparkles},{name:'Friends',Icon:Users},{name:'Calls',Icon:Phone},{name:'Settings',Icon:Settings}]
export function OfflineShell({retry,connecting=false}:{retry:()=>void;connecting?:boolean}){
  const [page,setPage]=useState('Messages')
  return <main className="jk-offline-shell">
    <header className="jk-offline-header"><img src="/pwa-192.png" alt="JK Connect"/><div><strong>JK Connect</strong><small>{page}</small></div></header>
    <div className="jk-offline-banner" role="status"><WifiOff size={17}/>{connecting?'Waiting for connection':'No internet connection'}</div>
    <section className="jk-offline-content"><WifiOff size={42}/><h1>{page}</h1><p>The app is available. Connect to the internet to securely load your account, receive messages and make calls.</p><button type="button" className="primary-button compact" onClick={retry}><RefreshCw size={16}/> Try again</button></section>
    <nav className="jk-offline-nav" aria-label="Offline navigation">{tabs.map(({name,Icon})=><button key={name} type="button" className={page===name?'active':''} aria-current={page===name?'page':undefined} onClick={()=>setPage(name)}><Icon size={21}/><span>{name}</span></button>)}</nav>
  </main>
}
