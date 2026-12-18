# JK Connect calling — deploy and connect once

1. Upload the contents of this project folder to the existing GitHub repository and let Netlify deploy it.
2. In Supabase Dashboard → SQL Editor, run the complete `supabase/calls-livekit-setup.sql` file once.
3. In Netlify Environment Variables, confirm `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. LiveKit values must be available to Functions. Never expose the API secret in browser code.
4. After Netlify finishes deploying, sign in with two separate JK Connect accounts, make them accepted friends, and keep JK Connect open and online on both devices. Place a voice call first, then test video and device permissions.

The code is ready for this integration, but a real two-account call cannot be verified from this development environment because it does not have access to your Supabase or LiveKit projects. Do not treat the live call as tested until you complete that check.
