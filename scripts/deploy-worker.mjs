// Cloudflare Workers Builds provides these values only during build/deploy.
// Wrangler uploads them as encrypted runtime secrets alongside the code.
// Never write them to the repository, static assets, or build logs.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { RoomServiceClient } from 'livekit-server-sdk'

const names = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']
const missing = names.filter(name => !process.env[name]?.trim())
if (missing.length) {
  console.error('Required Cloudflare build settings missing:', missing.join(', '))
  process.exit(1)
}
const secrets = Object.fromEntries(names.map(name => [name, process.env[name].trim()]))
// Test the credentials without logging any key, room contents, token or response.
try {
  const url = new URL(secrets.LIVEKIT_URL)
  if (!['https:', 'wss:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error()
  const service = new RoomServiceClient('https://' + url.host, secrets.LIVEKIT_API_KEY, secrets.LIVEKIT_API_SECRET, { requestTimeout: 6, failover: false })
  await service.listRooms(['jk-connect-deployment-credential-check'])
  console.log('LiveKit credential check: passed')
} catch (error) {
  const status = Number(error?.status || 0)
  const rejected = status === 401 || status === 403 || ['unauthenticated', 'permission_denied'].includes(error?.code)
  console.warn('LiveKit credential check: ' + (rejected ? 'credentials rejected' : 'could not verify'))
}
const directory = mkdtempSync(join(tmpdir(), 'jk-connect-worker-'))
let exitCode = 1
try {
  const file = join(directory, 'runtime-secrets.json')
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 })
  const result = spawnSync('npx', ['--yes', 'wrangler', 'deploy', '--secrets-file', file], { stdio: 'inherit', env: process.env })
  exitCode = result.status ?? 1
} finally {
  rmSync(directory, { recursive: true, force: true })
}
process.exitCode = exitCode
