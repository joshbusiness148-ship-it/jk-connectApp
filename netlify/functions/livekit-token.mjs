import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

// JK Connect: authenticated LiveKit TEST-room token endpoint.
// This endpoint is a foundation for development, not the final call-invitation
// system. Production calls must additionally validate a call record and the
// invited participants before issuing a room token.

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function base64url(value) {
  return Buffer.from(value).toString('base64url')
}

function createLiveKitToken({ apiKey, apiSecret, identity, roomName }) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload = {
    iss: apiKey,
    sub: identity,
    nbf: now - 5,
    iat: now,
    exp: now + 10 * 60,
    video: {
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
    },
  }

  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const signature = createHmac('sha256', apiSecret)
    .update(unsigned)
    .digest('base64url')

  return `${unsigned}.${signature}`
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  try {
    const livekitUrl = process.env.LIVEKIT_URL
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

    if (!livekitUrl || !apiKey || !apiSecret || !supabaseUrl || !supabaseAnonKey) {
      return json({ error: 'Server configuration is incomplete. Check the LiveKit and Supabase environment variables in Netlify.' }, 500)
    }

    if (!/^wss:\/\//i.test(livekitUrl)) {
      return json({ error: 'LIVEKIT_URL must be the secure WebSocket URL from your LiveKit project.' }, 500)
    }

    const authorization = request.headers.get('authorization') || ''
    if (!authorization.startsWith('Bearer ')) {
      return json({ error: 'Please sign in to JK Connect before requesting a call token.' }, 401)
    }

    const accessToken = authorization.slice('Bearer '.length).trim()
    if (!accessToken) {
      return json({ error: 'Your login session is missing.' }, 401)
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase.auth.getUser(accessToken)
    if (error || !data.user) {
      return json({ error: 'Your JK Connect login session is invalid or expired. Please sign in again.' }, 401)
    }

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: 'A valid JSON request is required.' }, 400)
    }

    const roomName = body?.roomName
    // Deliberately limited to test rooms until call invitations and participant
    // authorization are implemented in the next milestone.
    if (typeof roomName !== 'string' || !/^jk-test-[a-zA-Z0-9_-]{3,64}$/.test(roomName)) {
      return json({ error: 'For this setup test, use a room name beginning with jk-test-.' }, 400)
    }

    const token = createLiveKitToken({
      apiKey,
      apiSecret,
      identity: data.user.id,
      roomName,
    })

    return json({
      serverUrl: livekitUrl,
      token,
      roomName,
      expiresInSeconds: 600,
    })
  } catch (error) {
    console.error('LiveKit token function failed:', error)
    return json({ error: 'The LiveKit token could not be created.' }, 500)
  }
}
