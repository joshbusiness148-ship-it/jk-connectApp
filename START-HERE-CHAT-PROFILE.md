JK CONNECT — CHAT AND PROFILE UPDATE

IMPORTANT: This update adds a new database migration. Do not skip it.

1. In Supabase SQL Editor, run:
   supabase/chat-profile-upgrade.sql

2. The migration creates a private profile_contacts table. Phone numbers are optional and are visible only to the account owner and accepted friends. A Text SMS link opens the phone's messaging app; it does not send SMS inside JK Connect.

3. Replace the GitHub project files with this ZIP's JK-Connect folder. Keep your existing Netlify environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).

4. Commit/push to GitHub and wait for Netlify to deploy.

5. For the updated home-screen icon: remove the previously installed JK Connect shortcut/app from the phone, open the newly deployed site in the browser, refresh it, then install/add it to Home Screen again. Mobile operating systems may keep an already-installed PWA icon cached; a website redeploy alone does not always replace that installed icon.

WHAT CHANGED
- Private conversation creation now uses one atomic Supabase RPC function and verifies that the two accounts are accepted friends.
- Optional phone number in Settings; number is only shared with accepted friends.
- Text SMS link in a friend's chat when that friend has added a phone number.
- Profile avatar in the top-right opens Settings; profile photo appears there when the account metadata refreshes.
- Improved narrow-screen chat layout and bumped the service-worker cache version.
- Kept the supplied JK Connect artwork as the PWA, Apple touch and favicon artwork.

TESTING NOTE
The archive is checked for integrity. A fresh TypeScript/Vite production build could not be run in this environment because npm dependency installation timed out. Test with two accounts after applying the SQL migration.
