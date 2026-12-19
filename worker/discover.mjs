import {authenticate,parseBody,response,UUID} from './social-auth.mjs'

export const CATEGORIES=['Books & stationery','Arts & crafts','Clothing & accessories','Technology & repairs','Education & tutoring','Other community services']
const REASONS=['spam','scam','inappropriate','privacy','other']
const schema=[
  "CREATE TABLE IF NOT EXISTS discover_listings (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), sponsored INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT (unixepoch()*1000))",
  "CREATE INDEX IF NOT EXISTS discover_status_updated ON discover_listings(status,updated_at DESC)",
  "CREATE TABLE IF NOT EXISTS discover_reports (listing_id TEXT NOT NULL, reporter_id TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(listing_id,reporter_id))"
]
const initialized=new WeakMap()
async function ensureSchema(db){
  if(!initialized.has(db)){
    const setup=db.batch(schema.map(sql=>db.prepare(sql))).catch(error=>{initialized.delete(db);throw error})
    initialized.set(db,setup)
  }
  await initialized.get(db)
}
export function validateListing(body){
  const name=typeof body?.name==='string'?body.name.trim():''
  const description=typeof body?.description==='string'?body.description.trim():''
  if(name.length<2||name.length>60||description.length<10||description.length>300||!CATEGORIES.includes(body.category))return null
  // Prevent accidental publication of contact details and external links.
  if(/https?:|www\.|@|\b(?:\d[\s.()+-]*){7,}|[<>]/i.test(name+' '+description))return null
  return {name,description,category:body.category}
}
const publicFields='id,name,category,description,sponsored,updated_at'
export async function handleDiscover(request,env,{clientFactory}={}){
  if(request.method!=='POST')return response({error:'Method not allowed'},405)
  if(!env.REACTIONS_DB)return response({error:'Discover is temporarily unavailable.'},503)
  try{
    const identity=await authenticate(request,env,clientFactory)
    if(!identity)return response({error:'Please sign in again.'},401)
    let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
    const {userId}=identity,db=env.REACTIONS_DB
    const admin=(env.DISCOVER_ADMIN_IDS||'').split(',').map(x=>x.trim()).includes(userId)
    await ensureSchema(db)
    if(body?.action==='list'){
      const [directory,mine]=await Promise.all([
        db.prepare("SELECT "+publicFields+" FROM discover_listings WHERE status='approved' ORDER BY updated_at DESC LIMIT 100").all(),
        db.prepare("SELECT "+publicFields+",status FROM discover_listings WHERE owner_id=?").bind(userId).first()
      ])
      return response({listings:directory.results||[],mine:mine||null,admin})
    }
    if(body?.action==='submit'){
      const listing=validateListing(body)
      if(!listing)return response({error:'Use a valid category, a name of 2–60 characters and a description of 10–300 characters. Do not include contact details or links.'},400)
      await db.prepare("INSERT INTO discover_listings (id,owner_id,name,category,description,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,category=excluded.category,description=excluded.description,status='pending',sponsored=0,updated_at=MAX(discover_listings.updated_at+1,excluded.updated_at)").bind(crypto.randomUUID(),userId,listing.name,listing.category,listing.description,Date.now()).run()
      return response({ok:true})
    }
    if(body?.action==='remove'){
      await db.batch([db.prepare("DELETE FROM discover_reports WHERE listing_id IN (SELECT id FROM discover_listings WHERE owner_id=?)").bind(userId),db.prepare("DELETE FROM discover_listings WHERE owner_id=?").bind(userId)])
      return response({ok:true})
    }
    if(body?.action==='report'){
      if(typeof body.id!=='string'||!UUID.test(body.id)||!REASONS.includes(body.reason))return response({error:'Invalid report.'},400)
      const listing=await db.prepare("SELECT id FROM discover_listings WHERE id=? AND status='approved'").bind(body.id).first()
      if(!listing)return response({error:'Listing unavailable.'},404)
      await db.prepare("INSERT OR IGNORE INTO discover_reports (listing_id,reporter_id,reason) VALUES (?,?,?)").bind(body.id,userId,body.reason).run()
      return response({ok:true})
    }
    if(body?.action==='moderation'){
      if(!admin)return response({error:'Not authorized.'},403)
      const queue=await db.prepare("SELECT "+publicFields+",status,(SELECT COUNT(*) FROM discover_reports r WHERE r.listing_id=l.id) AS reports FROM discover_listings l WHERE status='pending' OR EXISTS(SELECT 1 FROM discover_reports r WHERE r.listing_id=l.id) ORDER BY updated_at DESC LIMIT 100").all()
      return response({queue:queue.results||[]})
    }
    if(body?.action==='review'){
      if(!admin)return response({error:'Not authorized.'},403)
      if(typeof body.id!=='string'||!UUID.test(body.id)||!['approved','rejected'].includes(body.status)||!Number.isInteger(body.updatedAt))return response({error:'Invalid review.'},400)
      // Reject stale reviews if a submission changed since it was inspected.
      const updated=await db.prepare("UPDATE discover_listings SET status=?,sponsored=0 WHERE id=? AND updated_at=?").bind(body.status,body.id,body.updatedAt).run()
      if(!updated.meta?.changes)return response({error:'Listing changed. Refresh and review it again.'},409)
      return response({ok:true})
    }
    return response({error:'Invalid Discover action.'},400)
  }catch{return response({error:'Discover could not be loaded. Please try again.'},503)}
}
