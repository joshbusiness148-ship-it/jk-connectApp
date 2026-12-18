import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
}
function base64url(value) { return Buffer.from(value).toString('base64url') }
function createLiveKitToken({ apiKey, apiSecret, identity, roomName, canPublish }) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload = { iss: apiKey, sub: identity, nbf: now - 5, iat: now, exp: now + 60 * 60, video: { roomJoin: true, room: roomName, canPublish, canSubscribe: true, canPublishData: true } }
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const signature = createHmac('sha256', apiSecret).update(unsigned).digest('base64url')
  return `${unsigned}.${signature}`
}
export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try {
    const livekitUrl = process.env.LIVEKIT_URL
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
    if (!livekitUrl || !apiKey || !apiSecret || !supabaseUrl || !supabaseAnonKey) return json({ error: 'Server configuration is incomplete. Check LiveKit and Supabase environment variables in Netlify.' }, 500)
    if (!/^wss:\/\//i.test(livekitUrl)) return json({ error: 'LIVEKIT_URL must be the secure WebSocket URL from your LiveKit project.' }, 500)
    const authorization = request.headers.get('authorization') || ''
    if (!authorization.startsWith('Bearer ')) return json({ error: 'Please sign in before requesting a call token.' }, 401)
    const accessToken = authorization.slice(7).trim()
    if (!accessToken) return json({ error: 'Your login session is missing.' }, 401)
    const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${accessToken}` } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: authData, error: authError } = await supabase.auth.getUser(accessToken)
    if (authError || !authData.user) return json({ error: 'Your login session is invalid or expired. Please sign in again.' }, 401)
    let body
    try { body = await request.json() } catch { return json({ error: 'A valid JSON request is required.' }, 400) }
    const callId = body?.callId
    if (typeof callId !== 'string' || !/^[0-9a-f-]{36}$/i.test(callId)) return json({ error: 'A valid call ID is required.' }, 400)
    const { data: call, error: callError } = await supabase.from('call_sessions').select('id,caller_id,callee_id,room_name,call_type,status').eq('id', callId).maybeSingle()
    if (callError || !call) return json({ error: 'Call invitation not found or you are not allowed to join it.' }, 404)
    if (call.caller_id !== authData.user.id && call.callee_id !== authData.user.id) return json({ error: 'You are not a participant in this call.' }, 403)
    if (!['accepted'].includes(call.status)) return json({ error: 'The other person must answer before the call can be joined.' }, 409)
    if (typeof call.room_name !== 'string' || !/^jk-call-[a-zA-Z0-9-]{20,60}$/.test(call.room_name)) return json({ error: 'The call room is invalid.' }, 400)
    const token = createLiveKitToken({ apiKey, apiSecret, identity: authData.user.id, roomName: call.room_name, canPublish: true })
    return json({ serverUrl: livekitUrl, token, roomName: call.room_name, expiresInSeconds: 3600 })
  } catch (error) {
    console.error('LiveKit token function failed:', error)
    return json({ error: 'The LiveKit call token could not be created.' }, 500)
  }
}
