import {authenticate,parseBody,response,UUID,visibleMessages} from './social-auth.mjs'
export const editableMessage=(message,userId)=>message?.sender_id===userId&&typeof message.body==='string'&&Boolean(message.body.trim())&&!message.image_url&&!message.video_url&&!message.audio_url
export const validEdit=body=>typeof body==='string'&&Boolean(body.trim())&&body.trim().length<=5000
export async function handleMessageEdits(request,env,clientFactory){
  if(request.method!=='POST')return response({error:'Method not allowed'},405)
  const db=env.REACTIONS_DB
  if(!db)return response({error:'Message editing is temporarily unavailable.'},503)
  try{
    const identity=await authenticate(request,env,clientFactory)
    if(!identity)return response({error:'Sign in again to edit messages.'},401)
    const {client,userId}=identity
    let body;try{body=await parseBody(request)}catch{return response({error:'Invalid request.'},400)}
    const action=body?.action
    if(action==='list'){
      const ids=body.ids
      if(!Array.isArray(ids)||!ids.length||ids.length>80||ids.some(id=>typeof id!=='string'||!UUID.test(id)))return response({error:'Invalid message IDs.'},400)
      const rows=await visibleMessages(client,userId,[...new Set(ids)])
      const visible=rows.map(m=>m.id)
      if(!visible.length)return response({edits:{}})
      const ownerMap=new Map(rows.map(m=>[m.id,m.sender_id]))
      const result=await db.prepare(`SELECT message_id,sender_id,body,edited_at FROM message_edits WHERE message_id IN (${visible.map(()=>'?').join(',')})`).bind(...visible).all()
      return response({edits:Object.fromEntries(result.results.filter(x=>x.sender_id===ownerMap.get(x.message_id)).map(x=>[x.message_id,{body:x.body,editedAt:x.edited_at}]))})
    }
    if(!['set','purge'].includes(action)||typeof body.id!=='string'||!UUID.test(body.id))return response({error:'Invalid edit request.'},400)
    const rows=await visibleMessages(client,userId,[body.id])
    const message=rows[0]
    if(action==='purge'){
      // A sender may clear their edit only after its original has been deleted.
      if(message)return response({error:'Delete the original message first.'},409)
      await db.prepare('DELETE FROM message_edits WHERE message_id=? AND sender_id=?').bind(body.id,userId).run()
      return response({ok:true})
    }
    if(!editableMessage(message,userId))return response({error:'You can only edit your own sent text messages.'},403)
    if(!validEdit(body.body))return response({error:'Enter a message with 1–5000 characters.'},400)
    const editedAt=new Date().toISOString(),value=body.body.trim()
    await db.prepare('INSERT INTO message_edits (message_id,sender_id,body,edited_at) VALUES (?,?,?,?) ON CONFLICT(message_id) DO UPDATE SET body=excluded.body,edited_at=excluded.edited_at WHERE sender_id=excluded.sender_id').bind(message.id,userId,value,editedAt).run()
    return response({edit:{body:value,editedAt}})
  }catch{return response({error:'Message editing could not be completed. Please try again.'},503)}
}
