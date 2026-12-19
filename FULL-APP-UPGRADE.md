# JK Connect four-phase upgrade

This change keeps the existing account, calls, chats, groups, media and My Day records. The Worker uses the existing D1 binding, with additive table creation for group invitations and notification preferences.

## Test
- `npm run build`
- `node --experimental-strip-types --test tests/*.test.mjs tests/*.test.mts`

## Calls
Group rooms accept only explicitly invited and still-connected signed-in friends (host + up to five guests). Links expire after one hour. Audio-only rooms cannot publish video. Group invitations are shared manually; they are not incoming-call push notifications. Phone-number/PSTN calling is unchanged. Audio output selection is only offered on supported browsers.

## My Day
Text backgrounds and quick private text/emoji replies are additive. Existing hearts and view receipts remain. To enable additional feed audience presets, apply `supabase/my-day-audience-upgrade.sql` in Supabase SQL Editor. The controls stay disabled until the migration's readiness RPC succeeds. Existing public Storage URLs are not made private by feed policies; do not treat status media as secret.

## Alerts and media
Account and direct-chat push controls support all, mentions only, and mute. Push preview remains generic. HD mode keeps the original file instead of JPEG optimization; the standard size limits still apply. Direct chats can attach up to 10 photos (80 MB total) or one audio/video file. Files over 6 MiB use resumable Supabase TUS transfers. Retry the same draft and files while the app remains open to recover acknowledged chunks. A web app cannot guarantee uploads continue if the OS freezes/closes the app. No paid service or plan is activated by this update.
