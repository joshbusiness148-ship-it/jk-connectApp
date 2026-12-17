# JK Connect — Setup and deployment guide

We'll do this together one stage at a time. You do not need to buy hosting or a domain to begin.

## 1. Create the Supabase project
1. Open https://supabase.com and sign in.
2. Create a new project named `jk-connect`.
3. Save the database password somewhere private. Do not send it to anyone.
4. Open **SQL Editor** in the Supabase dashboard.
5. Open `supabase/schema.sql` from this project, copy its contents and run it in SQL Editor.
6. Open **Project Settings → API** (or API Keys).
7. Copy the Project URL and the publishable/anon public key. Never copy or expose the `service_role` or secret key.

## 2. Add the Supabase values locally
1. In the project folder, make a copy of `.env.example` and name it `.env.local`.
2. Add your Supabase Project URL after `VITE_SUPABASE_URL=`.
3. Add your public anon/publishable key after `VITE_SUPABASE_ANON_KEY=`.
4. Do not upload `.env.local` to GitHub. It is ignored by `.gitignore`.

Example format only:
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key

## 3. Run on your computer
Install Node.js (LTS) from https://nodejs.org if it is not already installed.
Open a terminal in the JK-Connect folder and run:

```bash
npm install
npm run dev
```

Vite will show a local address, usually http://localhost:5173.

## 4. Build and test
```bash
npm run build
npm run preview
```

The production files are created in `dist/`.

## 5. Deploy with GitHub and Netlify
1. Create a new GitHub repository named `jk-connect`.
2. Upload the project files and folders. Do not upload `node_modules`, `dist`, or `.env.local`.
3. In Netlify, choose **Add new project → Import an existing project**.
4. Connect GitHub and select `jk-connect`.
5. Build command: `npm run build`
6. Publish directory: `dist`
7. In Netlify site settings, add environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
8. Trigger a new deploy after adding the variables.

## 6. Supabase authentication URL settings
After Netlify gives you your website URL:
1. In Supabase, open **Authentication → URL Configuration**.
2. Set Site URL to your Netlify URL.
3. Add your Netlify URL to the Redirect URLs list.
4. Save changes.

## 7. Test
- Open the deployed website.
- Create a test account with an email you can access.
- If email confirmation is enabled, open the confirmation email.
- Log in and check that the dashboard appears.

## Safety reminders
- Never share your Supabase database password, service-role key, secret key, email password or personal access tokens.
- The browser app uses only the Supabase publishable/anon key. Database Row Level Security is essential.
- Do not store private encryption keys in ordinary profile columns.
- This starter does not yet provide end-to-end encrypted messaging. We'll implement and review that separately before using it for confidential conversations.
- Use test accounts and non-sensitive test messages while developing.

## What we will build next
1. Complete profiles and friend requests.
2. Conversations and real-time messaging.
3. End-to-end encryption with established cryptographic libraries.
4. Anonymous messaging with abuse prevention, blocking and reporting.
5. Groups, games and notifications.
6. More thorough security checks and mobile testing.

## Enable Messages, Anonymous Inbox, Friends and Groups
After deploying the updated app, open Supabase **SQL Editor** and run the complete contents of `supabase/social_features.sql` once. This creates the additional tables and row-level security policies. Keep the existing profiles table and auth trigger from `schema.sql`.

Notes: Private and group messages are currently stored as ordinary database text protected by Supabase authentication and row-level security; end-to-end encryption is NOT implemented in this release. Anonymous notes hide the sender's profile from the recipient, but are not guaranteed to be untraceable. Do not use anonymous notes for harassment, threats or sensitive information. Games are reserved for a later stage.

## Settings and Games update
The app now includes editable profile settings (name, username, bio), email-change request and password update, plus a local cybersecurity quiz and word scramble. Friend match invitations use the `game_challenges` table.
After uploading this version, run the updated `supabase/social_features.sql` once in the Supabase SQL Editor. This adds the game challenge table and policies. The quiz and word scramble are playable locally; match invitations are asynchronous invitations and do not yet provide live synchronized gameplay or automatic score submission.


## Member directory and media update
After deploying this version, run `supabase/member-media.sql` in Supabase SQL Editor. It adds the profile-photo field, message image field, and public image buckets with authenticated upload policies. The Friends page now includes an All Members directory (up to 200 newest profiles per load), My Friends, and Requests. Settings lets each user upload a profile picture. Private chats support image attachments.

Images are stored in public buckets so recipients can view them through image URLs; do not send sensitive/private images. The directory requires each member to have a row in `profiles`; the existing auth trigger creates this row for new signups. Existing accounts without a profile row may need a profile created before they appear.

## My Day / Stories feature (December 2026)
1. Open Supabase Dashboard → SQL Editor.
2. Run `supabase/stories-feature.sql` after the existing schema/social/media migrations.
3. The migration creates the `stories`, `story_likes`, and `story_replies` tables and the `jk-stories` Storage bucket/policies.
4. Deploy the updated project. Signed-in members can post image/video stories (up to 50 MB), like stories, and reply with text or emojis. Stories are filtered to expire after 24 hours.

Story media uses public URLs for simple playback. Do not post private or sensitive media. Expired story rows/media are not automatically deleted by this starter; configure a scheduled cleanup if you want old files physically removed.

The sign-in and registration password field now includes a show/hide control so a user can review their typed password before submitting.

## Final group invite-link update

After the existing database scripts have been run, also run `supabase/group-invite-links.sql` in the Supabase SQL Editor. This adds a unique invite code to every existing group and prepares new groups to receive one automatically.

Members can create multiple groups, copy a group's invite link, and share it. A person who opens the link must sign in to JK Connect; the app then joins them to the matching group. Treat invite links as shareable access links and only share them with people you want in the group.

## Database migration order

For a fresh Supabase project, run these scripts in this order:

1. `supabase/schema.sql`
2. `supabase/social_features.sql`
3. `supabase/member-media.sql`
4. `supabase/friends-profile-upgrade.sql`
5. `supabase/stories-feature.sql`
6. `supabase/group-invite-links.sql`

If you already ran the earlier scripts, do not rerun them just because this ZIP is new. Run only migrations you have not applied, especially `group-invite-links.sql` for group invitations.

## Release review notes
- The My Day screen has a visual refresh only; the existing stories tables, upload flow, likes, replies, expiry behavior, and storage bucket names are retained.
- Group invitation URLs now open the Groups area directly when a visitor opens a URL containing `?join=...`.
- Run `supabase/group-invite-links.sql` after `supabase/social_features.sql` before testing invitation links.
- Current starter limitation: story media is stored in a public bucket for simple playback. Do not upload sensitive/private media. Story replies and likes are visible to signed-in members under the current policies.
- Current starter limitation: story rows expire after 24 hours in queries, but uploaded media and expired database rows are not automatically physically deleted. Configure a trusted scheduled cleanup before a larger public launch.
- Group discovery currently lists all groups to signed-in users, and the starter's membership policy permits signed-in users to join groups directly. Invite links are convenient, but they are not private access controls. Use a server-validated invite RPC and stricter RLS if private/invite-only groups are required.
