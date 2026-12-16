import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Bell, Gamepad2, Home, LockKeyhole, LogOut, MessageCircle,
  MessageSquareText, Search, Settings, ShieldCheck, Users, UserRound,
  UserPlus, Menu, X, Sparkles, Smartphone, ArrowRight
} from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type Page = 'home' | 'messages' | 'anonymous' | 'games' | 'groups' | 'friends' | 'settings'

const navItems: { id: Page; label: string; icon: typeof Home; hint: string }[] = [
  { id: 'home', label: 'Home', icon: Home, hint: 'Your JK Connect overview' },
  { id: 'messages', label: 'Messages', icon: MessageCircle, hint: 'Private conversations' },
  { id: 'anonymous', label: 'Anonymous', icon: MessageSquareText, hint: 'Anonymous messages' },
  { id: 'groups', label: 'Groups', icon: Users, hint: 'Your communities' },
  { id: 'games', label: 'Games', icon: Gamepad2, hint: 'Play with your friends' },
  { id: 'friends', label: 'Friends', icon: UserPlus, hint: 'People you know' },
  { id: 'settings', label: 'Settings', icon: Settings, hint: 'Your account and preferences' }
]

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [page, setPage] = useState<Page>('home')
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (!supabase) {
      setNotice('Supabase is not connected yet. Follow SETUP.md to connect your project.')
      return
    }
    setBusy(true); setNotice('')
    try {
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { data: { full_name: fullName } }
        })
        if (error) throw error
        setNotice('Account request submitted. Check your email if confirmation is enabled.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    setPage('home')
  }

  if (loading) return <div className="loading-screen"><div className="brand-mark">JK</div><p>Opening JK Connect…</p></div>

  if (!session) {
    return (
      <main className="auth-shell">
        <div className="auth-glow glow-one" /><div className="auth-glow glow-two" />
        <section className="auth-card">
          <div className="brand-lockup"><div className="brand-mark">JK</div><div><strong>JK Connect</strong><span>Your people. Your space.</span></div></div>
          <div className="auth-intro">
            <span className="eyebrow"><Sparkles size={14}/> YOUR COMMUNITY STARTS HERE</span>
            <h1>Stay close to<br/><em>your people.</em></h1>
            <p>Chat, connect, share moments and play together — all in one place.</p>
          </div>
          {!isSupabaseConfigured && <div className="setup-alert"><LockKeyhole size={17}/><span><b>Setup needed</b> — connect Supabase before account registration can work. See <code>SETUP.md</code>.</span></div>}
          <div className="auth-tabs"><button className={authMode === 'signup' ? 'active' : ''} onClick={() => {setAuthMode('signup');setNotice('')}}>Create account</button><button className={authMode === 'login' ? 'active' : ''} onClick={() => {setAuthMode('login');setNotice('')}}>Log in</button></div>
          <form onSubmit={handleAuth} className="auth-form">
            {authMode === 'signup' && <label>Full name<input value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Your name" required autoComplete="name"/></label>}
            <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email"/></label>
            <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required autoComplete={authMode==='signup'?'new-password':'current-password'}/></label>
            <button className="primary-button" disabled={busy || !isSupabaseConfigured}>{busy ? 'Please wait…' : authMode === 'signup' ? 'Create my account' : 'Log in'}<ArrowRight size={17}/></button>
          </form>
          {notice && <p className="notice" role="status">{notice}</p>}
          <div className="auth-foot"><ShieldCheck size={15}/> Built with privacy and community in mind.</div>
        </section>
        <aside className="auth-side"><div className="side-orbit orbit-a"/><div className="side-orbit orbit-b"/><div className="side-content"><span className="eyebrow">ONE SPACE. MANY CONNECTIONS.</span><h2>More than<br/>just a chat.</h2><p>A home for your conversations, communities and friendly challenges.</p><div className="feature-pills"><span><MessageCircle size={15}/> Private chats</span><span><Users size={15}/> Group spaces</span><span><Gamepad2 size={15}/> Games together</span></div><div className="side-note"><LockKeyhole size={18}/><span><b>Privacy is a priority</b><small>Secure messaging is planned as a dedicated next development stage.</small></span></div></div></aside>
      </main>
    )
  }

  const current = navItems.find(item => item.id === page) ?? navItems[0]
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="brand-lockup sidebar-brand"><div className="brand-mark">JK</div><div><strong>JK Connect</strong><span>STAY CONNECTED</span></div><button className="mobile-close" onClick={()=>setMobileNav(false)} aria-label="Close menu"><X/></button></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{navItems.map(item => {const Icon=item.icon;return <button key={item.id} className={`nav-link ${page===item.id?'selected':''}`} onClick={()=>{setPage(item.id);setMobileNav(false)}}><Icon size={18}/><span>{item.label}</span>{item.id==='messages'&&<i className="nav-dot"/>}</button>})}</nav>
        <div className="sidebar-bottom"><div className="online-card"><span className="online-dot"/><div><b>You're connected</b><small>Welcome to the community</small></div></div><button className="nav-link logout" onClick={signOut}><LogOut size={18}/>Log out</button></div>
      </aside>
      {mobileNav && <button className="mobile-scrim" onClick={()=>setMobileNav(false)} aria-label="Close navigation"/>}
      <main className="main-area">
        <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu/></button><div className="breadcrumb">Workspace <span>/</span> <b>{current.label}</b></div><div className="top-actions"><button className="icon-button" aria-label="Search"><Search size={18}/></button><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="avatar">{(session.user.user_metadata?.full_name || session.user.email || 'J').slice(0,1).toUpperCase()}</div></div></header>
        <div className="page-content">
          {page==='home' ? <HomePage name={session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'there'} onNavigate={setPage}/> : <FeaturePage page={page} title={current.label} hint={current.hint}/>}
        </div>
      </main>
    </div>
  )
}

function HomePage({name,onNavigate}:{name:string;onNavigate:(page:Page)=>void}) {
  return <><div className="welcome-row"><div><span className="eyebrow">YOUR COMMUNITY, YOUR WAY</span><h1>Welcome in, {name.split(' ')[0]} <span>✦</span></h1><p>Your space to connect with the people who matter.</p></div><div className="date-chip"><span className="online-dot"/> Community space</div></div>
    <section className="hero-card"><div className="hero-copy"><span className="hero-tag">WELCOME TO JK CONNECT</span><h2>Good conversations.<br/><em>Great connections.</em></h2><p>Bring your friends closer, share ideas and make time for a little fun.</p><button className="hero-button" onClick={()=>onNavigate('messages')}>Explore messages <ArrowRight size={16}/></button></div><div className="hero-art"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="chat-bubble bubble-one"><MessageCircle size={22}/><span>Hey! How are you?</span></div><div className="chat-bubble bubble-two"><Sparkles size={18}/><span>Good to see you!</span></div><div className="art-core"><span>JK</span><small>CONNECT</small></div><div className="art-orb orb-one"/><div className="art-orb orb-two"/></div></section>
    <div className="section-heading"><div><h2>Your spaces</h2><p>Choose where you want to go.</p></div></div>
    <div className="quick-grid">
      <QuickCard icon={<MessageCircle/>} title="Private messages" description="Conversations with friends" tag="COMING NEXT" onClick={()=>onNavigate('messages')}/>
      <QuickCard icon={<MessageSquareText/>} title="Anonymous inbox" description="Send and receive anonymous notes" tag="COMING NEXT" onClick={()=>onNavigate('anonymous')}/>
      <QuickCard icon={<Users/>} title="Groups" description="Connect with your classmates" tag="COMING NEXT" onClick={()=>onNavigate('groups')}/>
      <QuickCard icon={<Gamepad2/>} title="Play games" description="Friendly games and challenges" tag="COMING NEXT" onClick={()=>onNavigate('games')}/>
    </div>
    <div className="bottom-callout"><div className="callout-icon"><Smartphone size={21}/></div><div><b>Take JK Connect with you</b><p>Once deployed, you can install this app from your phone's browser.</p></div><span className="callout-label">PWA READY</span></div>
  </>
}

function QuickCard({icon,title,description,tag,onClick}:{icon:React.ReactNode;title:string;description:string;tag:string;onClick:()=>void}) {
  return <button className="quick-card" onClick={onClick}><div className="quick-icon">{icon}</div><div className="quick-title">{title}</div><p>{description}</p><span className="coming-tag">{tag}</span></button>
}

function FeaturePage({page,title,hint}:{page:Page;title:string;hint:string}) {
  const Icon = navItems.find(item=>item.id===page)?.icon ?? UserRound
  return <div className="feature-placeholder"><div className="feature-icon"><Icon size={28}/></div><span className="eyebrow">JK CONNECT FEATURE</span><h1>{title}</h1><p>{hint}. This section is part of the project plan and will be connected in the next development stages.</p><div className="planned-box"><ShieldCheck size={19}/><span><b>Planned for the next stage</b><small>We are building this carefully, with privacy and reliability in mind.</small></span></div></div>
}

export default App
