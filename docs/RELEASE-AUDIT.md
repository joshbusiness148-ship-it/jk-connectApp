# JK Connect release audit

## Source of truth
This release is based on the user-uploaded `JK-Connect-Final-Stories-Password(1).zip`. Existing source files, story layout, app icon, PWA assets, SQL migrations and current features are retained. No previous UI redesign was substituted.

## Changes in this release
- Login is the initial authentication tab rather than account creation.
- Added a password-reset email action on the login screen.
- Replaced common Supabase login errors with clearer messages.
- Added secure group invitation creation and redemption using Supabase RPC functions.
- Added a Share invite action to the selected group screen.
- Added automatic invite redemption for `/?join=INVITE_CODE` after sign-in.

## Known limitations
- A live Netlify site, its environment variables and the connected Supabase project cannot be inspected from this source archive.
- `npm ci` could not complete within the available build window, so a fresh production build has not been certified.
- The existing messaging is not end-to-end encrypted.
- Story media uses public URLs; users should not post sensitive media.
- The existing group discovery list still allows direct joining; invite links are an additional route, not an approval workflow.
- This is not feature-equivalent to WhatsApp.
