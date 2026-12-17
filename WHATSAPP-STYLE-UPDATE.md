# JK Connect — WhatsApp-style messaging update

This update keeps the existing JK Connect project and adds:
- Chats / Updates / Communities / Calls section navigation.
- All, Unread, Favorites and Groups filters in the chat list.
- Favorite contacts saved in this browser.
- Unread detection based on the latest message and local last-read timestamps.
- Full-height chat view on mobile and desktop.
- Visible photo/video/audio attachment picker, voice-note recording and Send button.
- Audio-file uploads in addition to recorded voice notes.
- A delete-for-everyone action on messages sent by the current user.
- Existing My Day stories remain available under Updates.

## Important backend limitations
- Voice/video calls are shown in the interface, but real calling is not connected. It needs a WebRTC/signalling service and a backend integration.
- Channels are not implemented as a separate feature in the existing database. Communities currently opens the existing Groups feature.
- Message deletion depends on the Supabase `messages` table Row Level Security policy allowing a user to delete their own rows. The app scopes the delete to the current user's sender_id.
- Media sending requires the `jk-chat-media` Supabase Storage bucket and appropriate upload/read policies.
- Unread/favorite tracking uses this browser's local storage; favorites and last-read timestamps are not synced across devices.

Deploy the same project as before. Keep your existing `.env` values and Supabase database.
