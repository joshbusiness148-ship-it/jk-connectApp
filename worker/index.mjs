import { handleCallHistory } from './call-history.mjs'
import { handleReactions } from './reactions.mjs'
import { handleLiveKitToken } from '../netlify/functions/livekit-token.mjs'

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    // The old route remains available to installed PWAs and cached clients.
    if (pathname === '/api/livekit-token' || pathname === '/.netlify/functions/livekit-token') {
      return handleLiveKitToken(request, env)
    }
    if (pathname === '/api/reactions') return handleReactions(request, env)
    if (pathname === '/api/call-history') return handleCallHistory(request, env)
    if (pathname === '/api/health' && request.method === 'GET') {
      const ready = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET',
        'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].every(name => Boolean(env[name]))
      return json({ service: 'jk-connect', version: 'cloudflare-calling-v1', configured: ready }, ready ? 200 : 503)
    }
    if (pathname.startsWith('/api/') || pathname.startsWith('/.netlify/functions/')) {
      return json({ error: 'Not found' }, 404)
    }
    return env.ASSETS.fetch(request)
  },
}
