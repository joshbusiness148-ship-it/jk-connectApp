# JK Connect — LiveKit backend foundation

Included in this ZIP:
- `netlify.toml` configures the Netlify build and Functions directory.
- `netlify/functions/livekit-token.mjs` validates a Supabase user session and creates a short-lived LiveKit test-room token.
- `.env.example` lists the server-side environment variable names without secret values.

No manual file creation or terminal commands are required to add these files: upload/replace the project files in GitHub and let Netlify deploy.

## Netlify variables

Keep these values in Netlify Environment Variables, with Functions scope enabled:
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

The function uses existing `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` values if `SUPABASE_URL` and `SUPABASE_ANON_KEY` are not separately configured.

## Current limitation

This is only the authenticated token endpoint foundation. It does not yet connect the React interface to LiveKit or implement call invitations, ringing, answer/reject, call history, or ordinary telephone calls. The test endpoint restricts room names to the `jk-test-` prefix until proper call-participant authorization is added.
