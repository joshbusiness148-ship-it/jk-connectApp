# JK Connect

A React + TypeScript + Vite progressive web app connected to Supabase.

## Features in this build
- Account registration and login
- Private friend-to-friend messages
- Anonymous notes (recipient sees no sender identity; this is not guaranteed untraceability)
- Friend search and requests
- Groups, membership and group chat
- Profile/account settings
- Cybersecurity quiz and word scramble
- Asynchronous match invitations to accepted friends

## Setup
See `SETUP.md`. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your local environment and Netlify. Never expose service-role keys.

The match invitations are not real-time multiplayer game sessions. End-to-end encryption, reporting/blocking, push notifications, media uploads, moderation tools and live game score synchronization are not included in this build and require additional implementation and testing.


## Phone OTP milestone
The login screen now supports Supabase phone OTP registration and login, while retaining an email/password fallback for existing accounts. Configure a supported SMS provider under Supabase Authentication before testing OTP delivery. See `TECHNOLOGY-IMPLEMENTATION-GUIDE.md` for the complete walkthrough and the planned LiveKit, Netlify Functions, SIP/PSTN and Cloudflare architecture.

Phone OTP and the app-to-app calling integration are now included. See the section below for the required database setup. Broadcast channels are not implemented.

## App-to-app voice and video calling
This build includes LiveKit voice/video calling between accepted JK Connect friends. Before using it, run `supabase/calls-livekit-setup.sql` once in Supabase SQL Editor and confirm the Netlify variables listed in `MILESTONE-2-LIVEKIT-BACKEND-FOUNDATION.md`. Keep the app open and online for incoming-call alerts. Ordinary mobile/landline calling and background push notifications are not included.


## Latest call and PWA update
See START-HERE-CALLS-AND-INSTALL.md for the latest deployment and testing instructions. Chat voice/video buttons now start calls, incoming calls appear across the entire open app, and connected contacts can be searched by username. The installation button uses the native browser prompt when available.

## Call connection and missed-call update

See `START-HERE-CALL-CONNECTION-FIX.md` for the current release. The server validates the LiveKit project credentials before issuing a scoped participant token. The call connection handles a fresh-token retry, microphone publication and remote audio playback. Private chats show persistent missed, unanswered, declined and completed call events from the existing call records. No additional SQL is required for this update if your earlier calls already rang.
