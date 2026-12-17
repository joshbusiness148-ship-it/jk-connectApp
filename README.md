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
