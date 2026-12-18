# JK Connect — Technology and implementation guide

This guide explains how the existing React + TypeScript + Supabase project connects to Netlify, LiveKit, and (later) Cloudflare.

## What is already in this project

The supplied ZIP is a Vite + React 18 + TypeScript progressive web app. It already contains:
- Supabase client setup in `src/lib/supabase.ts`.
- Existing email/password authentication (kept as a fallback for current accounts).
- Private conversations, friend requests, groups and group messages.
- My Day stories and media uploads.
- Anonymous messages, settings, games and PWA files.
- WhatsApp-style Chats / Updates / Communities / Calls navigation and chat filters.
- The Calls area is currently a placeholder. It does not yet make real calls.
- Channels are not implemented as a separate broadcast feature.
- The current phone field in profile settings is a profile contact field; it is not proof of phone verification.

## First milestone included in this update: phone OTP sign-in

The login screen now offers:
- **Phone OTP**: new users can register with a name and phone number; returning phone users can request a login code.
- **Existing email account**: a fallback for accounts that were created before phone login was added.

Phone numbers must be entered in international format, e.g. `+233XXXXXXXXX`. The code uses Supabase Auth:
- `supabase.auth.signInWithOtp(...)` to request an SMS code.
- `supabase.auth.verifyOtp(...)` to verify the code.

### Configure Supabase before testing phone OTP

1. Open your Supabase project.
2. Open **Authentication → Sign In / Providers** and enable **Phone**.
3. Configure an SMS provider in Supabase Auth settings. Supabase needs a supported SMS provider to deliver real OTP messages.
4. Configure the provider credentials in Supabase's dashboard, not in React source code.
5. Set appropriate SMS rate limits and CAPTCHA/abuse protection.
6. In **Authentication → URL Configuration**, keep your deployed Netlify URL and local development URL configured as appropriate.
7. Save the settings and redeploy the frontend after code changes.

SMS delivery can cost money and may require an approved provider account. Have an adult or the organization managing JK Connect set up and supervise any paid provider account. Never paste SMS provider secrets into chat, GitHub, or `VITE_` browser variables.

### Existing account migration

Do not delete existing accounts. The **Existing email account** option is kept so current users can still sign in. An existing user can sign in with email first; adding and verifying a phone number to that same Supabase identity should be a separate migration step, with a carefully tested account-linking flow. Do not create a second account for the same person by accident.

## How the technologies fit together

### React + TypeScript + Vite

This is the website and app interface:
- React renders pages and controls.
- TypeScript checks the code's types.
- Vite runs the development server and builds the production website into `dist/`.

Useful commands from the project folder:

```bash
npm install
npm run dev
npm run build
npm run preview
```

### Supabase

Supabase remains the main application backend:
- Auth: user identity and phone verification.
- Postgres: profiles, friends, conversations, groups, and later calls/channels.
- Realtime: incoming-call notifications, chat updates, and channel updates.
- Storage: photos, videos, voice notes, and stories.
- Row Level Security (RLS): limits each user to data they are allowed to access.

Do not replace your existing database just to add calls. Inspect current tables and policies first, then add only the missing tables and policies.

### LiveKit for app-to-app voice and video

LiveKit handles real-time audio/video rooms. It does not replace Supabase or React.

The intended flow is:

1. User A taps Call on a JK Connect friend.
2. JK Connect creates a call record and notifies User B through Supabase Realtime.
3. User B accepts or rejects.
4. An authenticated backend function verifies the caller's Supabase session.
5. That function creates a short-lived LiveKit access token for the call room.
6. Both users join the same LiveKit room from the React app.
7. LiveKit carries the audio/video streams; Supabase stores call state and history.

#### LiveKit setup when we begin milestone 2

1. Create a LiveKit Cloud project.
2. Copy the project WebSocket URL, API key and API secret.
3. Keep the API secret private. It must only be used by a backend function.
4. In the JK Connect project folder, install the client and server packages:

```bash
npm install livekit-client @livekit/components-react @livekit/components-styles livekit-server-sdk
```

5. Add the frontend packages to React only for the room UI and controls.
6. Add a backend endpoint under `netlify/functions/` to validate the Supabase access token and create a LiveKit token.
7. Add these server-only environment variables in Netlify:

```text
LIVEKIT_URL
LIVEKIT_API_KEY
LIVEKIT_API_SECRET
SUPABASE_URL
SUPABASE_ANON_KEY
```

8. The React app calls the Netlify endpoint with the current Supabase access token. The endpoint checks the user's identity and returns a room token.
9. React joins the room using the LiveKit React components.

**Important:** Never put `LIVEKIT_API_SECRET` in a variable beginning with `VITE_`. Vite variables are bundled into browser code. Never create LiveKit tokens in the browser using the API secret.

Official learning pages:
- LiveKit React SDK: https://docs.livekit.io/transport/sdk-platforms/react/
- Connecting to a room: https://docs.livekit.io/intro/basics/connect/
- LiveKit token/authentication documentation: https://docs.livekit.io/home/client/connect/
- Netlify Functions: https://docs.netlify.com/build/functions/get-started/
- Netlify function environment variables: https://docs.netlify.com/build/functions/environment-variables/

### Netlify for now

Netlify hosts the current Vite website and runs the secure backend functions.

Current site settings:
- Build command: `npm run build`
- Publish directory: `dist`
- Frontend environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- Future server-only function variables: the `LIVEKIT_*` and Supabase server variables listed above.

To add a Netlify Function:
1. Create `netlify/functions/` in the project root.
2. Add a TypeScript function file there.
3. Put secrets in **Netlify → Site configuration → Environment variables**.
4. Deploy from GitHub or Netlify.
5. Check function logs in Netlify if the endpoint fails.

Netlify Functions are server-side endpoints. They are where private keys and trusted actions belong.

### Cloudflare later

We can keep React, TypeScript, Supabase and LiveKit. Moving from Netlify to Cloudflare is mainly a hosting/backend deployment change, not a complete rewrite.

When ready:
1. Keep the same source repository.
2. Build the React site with `npm run build`.
3. Configure Cloudflare Workers Static Assets to serve the `dist` folder.
4. Move each Netlify Function to a Cloudflare Worker route or service.
5. Move private environment values into Cloudflare Worker secrets/bindings.
6. Update the frontend API base URL only if the API routes change.
7. Test authentication callbacks, uploads, call-token generation and webhooks before switching the live domain.

Cloudflare's official migration guide explains the differences: https://developers.cloudflare.com/workers/static-assets/migration-guides/netlify-to-workers/

Do not assume Netlify Functions can be copied unchanged into Cloudflare Workers. They use different runtimes and deployment configuration. We will migrate and test each backend endpoint deliberately.

## Ordinary telephone calls (later milestone)

LiveKit can bridge app rooms to ordinary phone networks using SIP trunks. We will need a telephony provider that confirms it supports the Ghanaian numbers and routes we need, including both incoming and outgoing calls.

Before selecting a provider, verify:
- Ghana inbound number availability.
- Outbound calls to Ghanaian mobile and landline networks.
- Caller ID rules and number ownership requirements.
- Pricing, billing arrangements, and service terms.
- Required regulatory and account-holder checks.

Do not enable paid calling until the provider's Ghana support and the responsible account holder's arrangements are confirmed. Billing is intentionally outside the first milestone.

LiveKit telephony guide: https://docs.livekit.io/telephony/
SIP trunk guide: https://docs.livekit.io/telephony/start/sip-trunk-setup/

## Implementation roadmap

1. **Milestone 1 — Phone OTP:** included in this source update; requires Supabase SMS configuration and real-device testing.
2. **Milestone 2 — LiveKit app-to-app calls:** secure token function, call records, incoming-call signaling, voice call screen and two-account testing.
3. **Milestone 3 — Video calls:** camera controls, layouts, permissions and reconnection.
4. **Milestone 4 — Ordinary phone numbers:** provider assessment for Ghana, SIP trunks, incoming/outgoing routing and webhook handling.
5. **Milestone 5 — Channels:** separate broadcast channels, subscriptions, moderator permissions and realtime posts.
6. **Milestone 6 — Cloudflare migration:** move hosting and server endpoints only after the Netlify version is stable.

## Preservation and safety notes

- Keep the current messaging, friend requests, groups, group messages, media, My Day stories, anonymous inbox, settings and PWA files.
- The current project does not provide end-to-end encrypted messaging.
- The Calls screen remains a roadmap placeholder until LiveKit is actually configured.
- Do not test with private conversations, sensitive media or real paid calls. Use test accounts first.
- Never share passwords, OTPs, API secrets, service-role keys or provider credentials.


## LiveKit backend foundation included in this ZIP

This ZIP now includes `netlify/functions/livekit-token.mjs` and `netlify.toml`. You do not need to create those files manually. The function:
- accepts POST requests only;
- checks the caller's Supabase access token;
- issues a short-lived (10-minute) LiveKit token;
- currently allows only test room names beginning with `jk-test-`.

The function uses Node's built-in crypto for JWT signing, so this step does not require you to install a package manually. It uses the existing `@supabase/supabase-js` dependency to validate the signed-in user.

### Netlify environment variables

Required server-side variables:
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

For Supabase verification, the function reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` if set; otherwise it uses the existing `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` variables. Ensure those Supabase variables are available to Netlify Functions as well as the build. Keep the LiveKit API secret private and never add real values to GitHub. After changing environment variables, trigger a new Netlify deploy.

The endpoint is available at `/.netlify/functions/livekit-token`. It is a backend foundation/test endpoint only: this ZIP does not yet provide the React call screen, invitation/acceptance flow, database call authorization, or production-ready room access. Those are the next implementation milestone.


## Corrected deployment (December 18, 2026)
The ZIP includes both official LiveKit packages and the lockfile. The older development terminal instructions are not necessary for Netlify deployment. Upload the ZIP contents to GitHub, make sure the existing Netlify variables are available to Functions, and apply the corrected calls-livekit-setup.sql in Supabase.
