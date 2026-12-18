// Never send the project API key/secret to the browser. Only participant tokens
// are returned, and only for authenticated participants in an accepted call.
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import { createClient } from '@supabase/supabase-js'

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

// Netlify values sometimes get pasted from a dotenv example with quotes or as
// NAME=value. Accept those formats, but never change the actual key/secret.
function setting(env, name) {
  let value = (env[name] || '').trim()
  if (value.startsWith(name + '=')) value = value.slice(name.length + 1).trim()
  if (value.length >= 2 && ((value[0] === '"' && value.at(-1) === '"') || (value[0] === "'" && value.at(-1) === "'"))) {
    value = value.slice(1, -1).trim()
  }
  return value
}

function projectUrls(raw) {
  const url = new URL(raw)
  if (!['https:', 'wss:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) {
    throw new Error('Expected the secure LiveKit project URL')
  }
  return { ws: 'wss://' + url.host, http: 'https://' + url.host }
}

async function createLiveKitToken({ apiKey, apiSecret, identity, roomName, callType }) {
  const token = new AccessToken(apiKey, apiSecret, { identity, ttl: '10m' })
  token.addGrant({
    roomJoin: true, room: roomName, canPublish: true, canSubscribe: true,
    canPublishData: false,
    canPublishSources: callType === 'video' ? [TrackSource.MICROPHONE, TrackSource.CAMERA] : [TrackSource.MICROPHONE],
  })
  return token.toJwt()
}

// Validate the credentials with the actual configured project. Signing a JWT
// locally alone does not establish that LiveKit recognizes the key or secret.
async function verifyProject(url, apiKey, apiSecret, roomName) {
  const service = new RoomServiceClient(url, apiKey, apiSecret, { requestTimeout: 6, failover: false })
  // Read only; no rooms are created or modified. No room data reaches clients.
  await service.listRooms([roomName])
}

export async function handleLiveKitToken(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try {
    const livekitUrl = setting(env, 'LIVEKIT_URL')
    const apiKey = setting(env, 'LIVEKIT_API_KEY')
    const apiSecret = setting(env, 'LIVEKIT_API_SECRET')
    const supabaseUrl = setting(env, 'SUPABASE_URL') || setting(env, 'VITE_SUPABASE_URL')
    const supabaseAnonKey = setting(env, 'SUPABASE_ANON_KEY') || setting(env, 'VITE_SUPABASE_ANON_KEY')
    const authorization = request.headers.get('authorization') || ''
    if (!authorization.startsWith('Bearer ')) return json({ error: 'Sign in again to join the call.', code: 'AUTH_REQUIRED' }, 401)
    const accessToken = authorization.slice(7).trim()
    if (!accessToken) return json({ error: 'Sign in again to join the call.', code: 'AUTH_REQUIRED' }, 401)
    if (!supabaseUrl || !supabaseAnonKey) return json({ error: 'Calling service setup is incomplete.', code: 'SERVER_CONFIG' }, 503)
    const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${accessToken}` } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: authData, error: authError } = await supabase.auth.getUser(accessToken)
    if (authError || !authData.user) return json({ error: 'Your login session expired. Please sign in again.', code: 'AUTH_REQUIRED' }, 401)
    let body
    try { body = await request.json() } catch { return json({ error: 'A valid JSON request is required.' }, 400) }
    const callId = body?.callId
    if (typeof callId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callId)) return json({ error: 'A valid call ID is required.' }, 400)
    const { data: call, error: callError } = await supabase.from('call_sessions').select('id,caller_id,callee_id,room_name,call_type,status').eq('id', callId).maybeSingle()
    if (callError || !call) return json({ error: 'Call invitation not found or you are not allowed to join it.' }, 404)
    if (call.caller_id !== authData.user.id && call.callee_id !== authData.user.id) return json({ error: 'You are not a participant in this call.' }, 403)
    if (call.status !== 'accepted') return json({ error: 'This call is no longer available to join.', code: 'CALL_NOT_ACCEPTED' }, 409)
    if (typeof call.room_name !== 'string' || !/^jk-call-[a-zA-Z0-9-]{20,60}$/.test(call.room_name) || !['audio', 'video'].includes(call.call_type)) return json({ error: 'The call details are invalid.' }, 400)

    if (!livekitUrl || !apiKey || !apiSecret) return json({ error: 'Calling service setup is incomplete. Check the server-side LiveKit settings.', code: 'LIVEKIT_CONFIG' }, 503)
    let urls
    try { urls = projectUrls(livekitUrl) }
    catch { return json({ error: 'The calling service URL is incorrect. Check the server-side LIVEKIT_URL.', code: 'LIVEKIT_URL' }, 503) }

    try { await verifyProject(urls.http, apiKey, apiSecret, call.room_name) }
    catch (error) {
      // Do not log SDK error bodies or tokens: they may contain private data.
      const status = Number(error?.status || 0)
      const rejected = status === 401 || status === 403 || ['unauthenticated','permission_denied'].includes(error?.code)
      console.warn('LiveKit project verification failed', { status, rejected })
      if (rejected) return json({
        error: 'Calling service credentials were rejected. The LiveKit URL, API key and secret must belong to the same project.',
        code: 'LIVEKIT_CREDENTIALS'
      }, 503)
      return json({ error: 'The calling service could not be reached. Please try again shortly.', code: 'LIVEKIT_UNAVAILABLE' }, 502)
    }

    const token = await createLiveKitToken({ apiKey, apiSecret, identity: authData.user.id, roomName: call.room_name, callType: call.call_type })
    return json({ serverUrl: urls.ws, token, roomName: call.room_name, expiresInSeconds: 600 })
  } catch {
    console.error('LiveKit token function failed')
    return json({ error: 'The call connection could not be prepared. Please try again.', code: 'CALL_TOKEN_ERROR' }, 500)
  }
}

// Netlify remains supported; Workers passes its own runtime bindings explicitly.
export default function handler(request) {
  return handleLiveKitToken(request, process.env)
}
