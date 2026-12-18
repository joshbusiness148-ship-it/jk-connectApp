import test from 'node:test'
import assert from 'node:assert/strict'
import { TokenVerifier } from 'livekit-server-sdk'

const env = {
  LIVEKIT_URL: 'wss://test.livekit.example',
  LIVEKIT_API_KEY: 'fake-test-key',
  LIVEKIT_API_SECRET: 'fake-test-secret-not-for-production',
  VITE_SUPABASE_URL: 'https://test.supabase.example',
  VITE_SUPABASE_ANON_KEY: 'fake-test-publishable-key',
  ASSETS: { fetch: async () => new Response('app assets') },
}
const ids = {
  call: '00000000-0000-4000-8000-000000000001',
  caller: '00000000-0000-4000-8000-000000000002',
  callee: '00000000-0000-4000-8000-000000000003',
  outside: '00000000-0000-4000-8000-000000000004',
}
let identity = ids.caller
let call = { id: ids.call, caller_id: ids.caller, callee_id: ids.callee,
  room_name: 'jk-call-00000000-0000-4000-8000-000000000001', call_type: 'audio', status: 'accepted' }
let checkStatus = 200
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  const json = (data, status=200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
  if (url.hostname === 'test.supabase.example' && url.pathname === '/auth/v1/user') return json({ id: identity })
  if (url.hostname === 'test.supabase.example' && url.pathname === '/rest/v1/call_sessions') return json([call])
  if (url.hostname === 'test.livekit.example' && url.pathname === '/twirp/livekit.RoomService/ListRooms') {
    return json(checkStatus === 200 ? { rooms: [] } : { code: 'unauthenticated', msg: 'rejected' }, checkStatus)
  }
  throw new Error('Unexpected mock request: ' + url.pathname)
}
const { default: worker } = await import('../worker/index.mjs')
const request = (path='/api/livekit-token', authorization='Bearer fake-session') => new Request('https://jk-connect.example'+path, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization }, body: JSON.stringify({ callId: ids.call }),
})
test('Worker exposes both token paths, verifies callers and restricts tokens to the accepted room', async () => {
  try {
    const missing = await worker.fetch(request('/api/livekit-token', ''), env)
    assert.equal(missing.status, 401)
    assert.equal((await missing.json()).code, 'AUTH_REQUIRED')
    for (const [user,path] of [[ids.caller,'/.netlify/functions/livekit-token'],[ids.callee,'/api/livekit-token']]) {
      identity = user
      const result = await worker.fetch(request(path), env)
      assert.equal(result.status, 200)
      const body = await result.json()
      assert.equal(body.serverUrl, env.LIVEKIT_URL)
      const claims = await new TokenVerifier(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET).verify(body.token)
      assert.equal(claims.sub, user)
      assert.equal(claims.video.room, call.room_name)
      assert.equal(claims.video.roomJoin, true)
      assert.equal(claims.video.canPublishData, false)
      assert.deepEqual(claims.video.canPublishSources, ['microphone'])
      assert.ok(claims.exp - claims.nbf <= 601)
    }
    identity = ids.outside
    assert.equal((await worker.fetch(request(), env)).status, 403)
    identity = ids.callee
    call.status = 'ringing'
    assert.equal((await worker.fetch(request(), env)).status, 409)
    call.status = 'accepted'
    call.call_type = 'video'
    const video = await worker.fetch(request(), env)
    assert.equal(video.status, 200)
    const claims = await new TokenVerifier(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET).verify((await video.json()).token)
    assert.deepEqual(claims.video.canPublishSources, ['microphone','camera'])
    checkStatus = 401
    const invalid = await worker.fetch(request(), env)
    assert.equal(invalid.status, 503)
    assert.equal((await invalid.json()).code, 'LIVEKIT_CREDENTIALS')
    const health = await worker.fetch(new Request('https://jk-connect.example/api/health'), env)
    assert.equal(health.status, 200)
    assert.equal((await health.json()).configured, true)
    const noSecret = await worker.fetch(new Request('https://jk-connect.example/api/health'), { ...env, LIVEKIT_API_SECRET: '' })
    assert.equal(noSecret.status, 503)
    assert.equal(await (await worker.fetch(new Request('https://jk-connect.example/'), env)).text(), 'app assets')
  } finally { globalThis.fetch = originalFetch }
})
