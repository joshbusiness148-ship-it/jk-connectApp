# JK Connect — Start here: database permissions repair

The earlier one-table repair was incomplete. This release includes one coordinated migration for the database tables used by the current app.

## Before running the repair

1. Open Supabase Dashboard → SQL Editor.
2. Confirm the base migrations have already been run in this order:
   - `supabase/schema.sql`
   - `supabase/social_features.sql`
   - `supabase/member-media.sql`
3. Then run **`supabase/permissions-complete-fix.sql`** once.
4. Sign out of JK Connect, sign in again, and reload the app.

The repair grants the authenticated role the SQL table privileges it needs and keeps Row Level Security enabled. Profile rows for existing accounts are backfilled. Profiles are visible to signed-in members, but users can edit only their own profile. Private conversations, anonymous inbox items, and group messages remain restricted by participant/recipient/member policies.

## Important

- Do not disable Row Level Security.
- Never paste a Supabase `service_role` key or database password into the website, GitHub, or a chat.
- The app uses the Supabase public/anon key in the browser; RLS is the security boundary.
- Public profile fields (name, username, bio and avatar URL) are discoverable by signed-in members. Do not put private information in them.
- Anonymous notes are not untraceable. Do not use them for harassment or sensitive information.
- Chat messages are not end-to-end encrypted in this version.

## What this migration does not prove

A successful SQL run fixes database privileges and policies, but it does not prove that every user flow works on your live Supabase project. Test with two separate accounts: discover each other, send and accept a request, start a private chat, send an image, create/join a group, send an anonymous note, and open a game invitation. Check Supabase Storage buckets and policies separately if image uploads fail.
