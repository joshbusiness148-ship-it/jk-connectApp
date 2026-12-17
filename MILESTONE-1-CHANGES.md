# JK Connect — Milestone 1 changes

## Included
- Added phone-number registration and login using Supabase SMS OTP.
- Added international phone-number validation (E.164-style format).
- Added OTP entry and a change-phone action.
- Kept email/password authentication as a fallback for existing accounts.
- Updated the Calls screen to clearly identify calling as a later integration.
- Added `TECHNOLOGY-IMPLEMENTATION-GUIDE.md` covering Supabase, LiveKit, Netlify Functions, SIP/PSTN and future Cloudflare migration.
- Preserved existing messaging, friends, groups, media, My Day, anonymous inbox, games, settings and PWA source files.

## Required dashboard setup
Phone OTP will not deliver messages until Phone Auth is enabled in Supabase and an SMS provider is configured. The source code does not contain SMS provider credentials.

## Not included yet
- LiveKit room connection and call-token function.
- Incoming-call signaling and call history backend.
- Ordinary telephone calling through SIP/PSTN.
- Broadcast channels.
- Cloudflare migration.

These are intentionally later milestones. The Calls interface does not claim that calling is active.
