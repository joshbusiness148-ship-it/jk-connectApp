# JK Connect — App-to-app calling integration

This build adds the first integrated app-to-app calling experience.

## Included
- Calls page in desktop and mobile navigation.
- Voice and video call invitations to accepted JK Connect friends.
- Incoming call card with answer and decline actions anywhere in the open, signed-in app.
- Call status updates and recent call history through Supabase Realtime.
- LiveKit room connection, microphone controls, camera controls, remote media display and local video preview.
- Netlify Function validates the signed-in Supabase user, verifies that the user is one of the two participants in an accepted call, and issues a short-lived room token.
- `supabase/calls-livekit-setup.sql` creates the call table, participant policies, friendship check and realtime publication entry.

## One required Supabase action
Open Supabase Dashboard → SQL Editor, paste the complete contents of `supabase/calls-livekit-setup.sql`, and run it once. This creates the database table and its access rules. The project cannot create its own database schema from the public browser key.

## Netlify environment variables
The following must be configured in Netlify, with the LiveKit values available to Functions:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

Keep `LIVEKIT_API_SECRET` private. Do not put it in a VITE_ variable or share it in chat. The function can also read `SUPABASE_URL` and `SUPABASE_ANON_KEY` if you choose to set those server-side aliases.

## LiveKit browser SDK
Netlify installs the pinned LiveKit client and server SDK packages automatically using package.json and the complete package-lock.json. The client is bundled during Vite build; no external runtime JavaScript CDN or manual installation is required. The user device still needs internet access to LiveKit and Supabase.

## Important boundaries
- These are app-to-app calls between accepted JK Connect accounts. Both people must have JK Connect accounts and internet access.
- Keep the app open and online while placing or answering a call. Background push notifications are not configured in this build.
- Camera and microphone permissions are required; video calling needs a camera.
- Calls to ordinary Ghanaian mobile or landline numbers are not included. They require a separate SIP/PSTN provider whose Ghana coverage, number availability, caller-ID rules, prices and compliance must be confirmed first.
- The production build and simulated token endpoint checks passed, but a live two-account call test still has to be completed after deployment and the Supabase SQL setup. Browser/device support and LiveKit project settings can affect the result.
