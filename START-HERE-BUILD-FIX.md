# JK Connect — December 18 build fix

## Deploy once
There is no need to write code, create GitHub folders manually, run a terminal or install LiveKit yourself.

1. Extract this ZIP and upload the contents of the JK-Connect folder (not the outer folder) to the root of your existing GitHub repository. Replace the previous files, including package.json and package-lock.json.
2. Commit the upload to the Netlify deployment branch (main). Netlify installs the included dependencies and builds the project automatically.
3. Run the included supabase/calls-livekit-setup.sql once in your existing Supabase SQL Editor (also run this corrected version if you ran the earlier script). It does not remove existing messages, groups or profiles; it creates/updates the calling access rules.
4. Keep the existing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET variables. Ensure Functions can access these. No new secret is required.
5. When Netlify is published, test accepted friends in two different signed-in devices, both with JK Connect open and online.

## What is fixed
- All five TypeScript errors reported by Netlify: corrected use of the call query error variable and typed the state setter callbacks.
- Installed and bundled the official LiveKit SDKs rather than loading from a runtime CDN.
- Added a full npm lockfile, stronger call-state and invitation permissions, and official LiveKit token signing.
- Existing messaging, friends, groups, media, status and phone authentication code preserved.

## Verification
The full npm run build (TypeScript and Vite), function syntax and server bundle, and seven simulated authorization/signing checks passed. A real two-device call on your service, the live database migration and SMS delivery have not been tested. Incoming calls require the signed-in app to be open and online. Ordinary telephone network calling and channels are not part of this build.
