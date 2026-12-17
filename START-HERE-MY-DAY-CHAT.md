JK CONNECT — MY DAY + MOBILE CHAT UPGRADE

What changed
- Mobile Messages now uses a compact horizontal row of circular friend avatars at the top.
- Selecting a friend opens a larger chat panel that fills the available phone screen; a back arrow returns to the friend row.
- Shared images can display larger while preserving the complete image (contain, not crop).
- Added My Day stories: upload a photo or short video, optional caption, and stories expire after 24 hours.
- My Day stories are visible only to the poster and accepted friends under the supplied RLS policy.

IMPORTANT DATABASE STEP
1. Open Supabase Dashboard > SQL Editor.
2. Run supabase/my-day-stories.sql.
3. This creates the my_day_stories table, RLS policies, and jk-my-day Storage bucket.
4. The existing friend_requests table must contain accepted friend rows for story visibility.

DEPLOY
1. Extract this ZIP.
2. Replace the files in your GitHub repository with this project.
3. Keep the existing Netlify environment variables unchanged.
4. Push to GitHub and wait for Netlify to deploy.
5. On phone, close and reopen the installed PWA, then refresh the site.

LIMITS / HONEST STATUS
- My Day currently supports photo and video stories; each expires from the feed after 24 hours. Expired media cleanup is not automatic yet, so storage cleanup can be added later.
- Video size is capped at 50 MB by the bucket configuration.
- Voice notes/audio recording are not included in this update.
- Google Drive is not directly used as Supabase Storage. Keep Supabase Storage for now; Drive integration would require a separate secure backend/OAuth flow and is not necessary for this first class release.
- Run npm install, then npm run build before publishing. A successful ZIP check is not the same as a verified production build.

## December 2026: My Day + voice notes upgrade

Before deploying this version, run `supabase/my-day-voice-upgrade.sql` in Supabase SQL Editor. This adds the My Day music URL and message voice-note URL columns, enables owner caption edits, and allows supported audio formats in the existing storage buckets.

New interface changes:
- Your own My Day posts now appear in a separate **Your posts** circle.
- Open a person's circle to view their posts in sequence; swipe left/right or use the arrows to move between posts.
- Owners can edit captions and delete their own active posts.
- A post can include an optional audio/music file alongside a photo or video.
- Private chats support recording a voice note (up to 60 seconds) and sending it as an audio attachment.
- On phones, Messages fills the screen below the top app bar; selecting a friend opens the full chat, and the back arrow returns to the friend list.
- Password settings include a show/hide control.

Audio/video uploads use Supabase Storage. Check the project's storage limits and test with small files first. The project does not stream live calls; voice notes are recorded clips.
