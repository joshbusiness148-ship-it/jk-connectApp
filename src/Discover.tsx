import {useCallback,useEffect,useState} from 'react'
import {BookOpen, BriefcaseBusiness, Compass, Flag, GraduationCap, Laptop, Palette, Search, Shirt, ShieldCheck, Store, X} from 'lucide-react'
import {supabase} from './lib/supabase'

const categories=['Books & stationery','Arts & crafts','Clothing & accessories','Technology & repairs','Education & tutoring','Other community services'] as const
const icons=[BookOpen,Palette,Shirt,Laptop,GraduationCap,BriefcaseBusiness]
type Listing={id:string;name:string;category:string;description:string;status?:'pending'|'approved'|'rejected';sponsored:number;updated_at:number;reports?:number}
type Snapshot={listings:Listing[];mine:Listing|null;admin:boolean}
const empty={name:'',category:categories[0] as string,description:''}
async function request(body:Record<string,unknown>){
  const session=await supabase?.auth.getSession()
  const token=session?.data.session?.access_token
  if(!token)throw Error('Sign in to use Discover.')
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),12000)
  try{
    const res=await fetch('/api/discover',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',signal:controller.signal})
    const result=await res.json().catch(()=>({}))
    if(!res.ok)throw Error(result.error||'Discover is unavailable.')
    return result
  }finally{clearTimeout(timeout)}
}
export function Discover(){
  const [snapshot,setSnapshot]=useState<Snapshot>({listings:[],mine:null,admin:false})
  const [tab,setTab]=useState<'browse'|'mine'|'review'>('browse'),[query,setQuery]=useState(''),[category,setCategory]=useState('All')
  const [draft,setDraft]=useState(empty),[queue,setQueue]=useState<Listing[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false)
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[report,setReport]=useState<Listing|null>(null),[reason,setReason]=useState('spam')
  const refresh=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const data:Snapshot=await request({action:'list'})
      setSnapshot(data)
      setDraft(data.mine?{name:data.mine.name,category:data.mine.category,description:data.mine.description}:empty)
      if(data.admin)setQueue((await request({action:'moderation'})).queue||[])
    }catch(e){setError(e instanceof Error?e.message:'Could not load Discover.')}
    finally{setLoading(false)}
  },[])
  useEffect(()=>{void refresh()},[refresh])
  async function act(body:Record<string,unknown>,message:string){
    setBusy(true);setError('');setNotice('')
    try{await request(body);setNotice(message);setReport(null);await refresh()}
    catch(e){setError(e instanceof Error?e.message:'Try again.')}
    finally{setBusy(false)}
  }
  const results=snapshot.listings.filter(l=>(category==='All'||category===l.category)&&(l.name+' '+l.description).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="jk-discover">
    <header className="jk-discover-hero"><span className="jk-discover-emblem"><Compass size={35}/></span><div><h1>Business &amp; Discover</h1><p>Explore community businesses and introduce your own.</p></div></header>
    <nav className="jk-discover-tabs" aria-label="Discover sections"><button className={tab==='browse'?'active':''} onClick={()=>setTab('browse')}><Compass size={17}/> Discover</button><button className={tab==='mine'?'active':''} onClick={()=>setTab('mine')}><Store size={17}/> My business</button>{snapshot.admin&&<button className={tab==='review'?'active':''} onClick={()=>setTab('review')}><ShieldCheck size={17}/> Review</button>}</nav>
    {error&&<div role="alert" className="jk-discover-feedback">{error} <button className="small-action" disabled={loading||busy} onClick={refresh}>Retry</button></div>}
    {notice&&<p role="status" className="jk-discover-feedback">{notice}</p>}
    {loading&&<p role="status" className="jk-detail">Loading directory…</p>}
    {tab==='browse'&&<>
      <label className="jk-discover-search"><Search size={20}/><input aria-label="Search businesses" placeholder="Search businesses" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="jk-discover-categories" aria-label="Business categories">{['All',...categories].map(c=><button key={c} className={c===category?'active':''} onClick={()=>setCategory(c)}>{c}</button>)}</div>
      <div className="jk-directory-grid">{results.map(l=>{const Icon=icons[Math.max(0,categories.indexOf(l.category as typeof categories[number]))]||Store;return <article key={l.id} className="jk-directory-card"><span className="jk-feature-icon"><Icon size={24}/></span><div><small>{l.category}{Boolean(l.sponsored)&&' · Sponsored'}</small><h3>{l.name}</h3><p>{l.description}</p></div><button className="jk-directory-report" aria-label={'Report '+l.name} title="Report listing" onClick={()=>{setReport(l);setReason('spam')}}><Flag size={17}/></button></article>})}</div>
      {!loading&&!error&&!results.length&&<div className="jk-discover-empty"><Store size={34}/><h3>{query||category!=='All'?'No matching businesses':'No published businesses yet'}</h3><p>{query||category!=='All'?'Try another search or category.':'Submit a listing to help grow the directory. Listings appear after review.'}</p><button className="small-action" onClick={()=>setTab('mine')}>Create a business listing</button></div>}
      <p className="jk-detail">Discover is separate from private chats. No payments or personalized advertising are enabled. Review is not a guarantee of a business’s trustworthiness.</p>
    </>}
    {tab==='mine'&&<form className="jk-discover-form" onSubmit={e=>{e.preventDefault();void act({action:'submit',...draft},'Listing submitted for review.')}}>
      <h2>{snapshot.mine?'Your listing':'Introduce your business'}</h2>
      {snapshot.mine&&<p className="jk-discover-feedback">Status: {snapshot.mine.status==='approved'?'Published':snapshot.mine.status==='rejected'?'Not approved':'Awaiting review'}</p>}
      <label>Business name<input required minLength={2} maxLength={60} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      <label>Category<select value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Description<textarea required minLength={10} maxLength={300} rows={4} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/><small>{draft.description.length}/300</small></label>
      <p className="jk-detail">Listings are reviewed before publication. Keep descriptions age-appropriate and don't include personal contact details, addresses, links, or restricted products. Editing a published listing sends it back for review.</p>
      <button className="primary-button compact" disabled={busy||loading||!!error}>Submit for review</button>
      {snapshot.mine&&<button type="button" className="small-action" disabled={busy} onClick={()=>{if(window.confirm('Remove your business listing?'))void act({action:'remove'},'Listing removed.')}}>Remove listing</button>}
    </form>}
    {tab==='review'&&snapshot.admin&&<section className="jk-discover-form"><h2>Review listings</h2><p className="jk-detail">Only publish appropriate community businesses. Never approve listings with private contact details, regulated products or misleading claims.</p>{queue.length===0&&<p>No listings to review.</p>}{queue.map(l=><article className="jk-directory-card" key={l.id}><div><h3>{l.name}</h3><small>{l.category} · {l.status} · {l.reports||0} reports</small><p>{l.description}</p><div className="jk-review-actions"><button className="small-action" disabled={busy} onClick={()=>void act({action:'review',id:l.id,status:'approved',updatedAt:l.updated_at},'Listing published.')}>Approve</button><button className="small-action" disabled={busy} onClick={()=>void act({action:'review',id:l.id,status:'rejected',updatedAt:l.updated_at},'Listing hidden.')}>Reject / hide</button></div></div></article>)}</section>}
    {report&&<div className="jk-discover-feedback jk-report-panel" role="dialog" aria-label="Report listing"><button className="jk-directory-report" aria-label="Close report" onClick={()=>setReport(null)}><X size={20}/></button><h3>Report {report.name}</h3><label>Reason<select value={reason} onChange={e=>setReason(e.target.value)}><option value="spam">Spam</option><option value="scam">Misleading or scam</option><option value="inappropriate">Inappropriate</option><option value="privacy">Private information</option><option value="other">Other</option></select></label><button className="small-action" disabled={busy} onClick={()=>void act({action:'report',id:report.id,reason},'Report submitted for review.')}>Send report</button></div>}
  </section>
}
