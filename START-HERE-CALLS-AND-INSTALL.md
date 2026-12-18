# JK Connect — Calls and installation update

This is the complete source project for your existing GitHub → Netlify deployment. No terminal, extra file creation, or manual package installation is necessary.

## Deploy
1. Extract the ZIP. Upload the contents inside JK-Connect to the root of your existing GitHub repository, replacing previous files.
2. Commit to main so Netlify builds the update. Keep your existing Supabase and LiveKit environment variables. The LiveKit API secret must only be available to server functions.
3. If you have not yet applied the calling database setup, run the included supabase/calls-livekit-setup.sql once in your existing Supabase SQL Editor. The app-wide call listener uses the same table and policies as the previous fixed deployment; if that setup succeeded earlier, there is no new migration for this release.
4. Open your published HTTPS site on both devices. Refresh it after deployment. The PWA now uses one generated service worker instead of two competing workers.

## Test calls
- Sign in on two devices with two different accounts. Make sure both have accepted the friend connection.
- On device A, open the chat with B and tap the voice or video icon. The outgoing screen shows ringing and starts an original ringback tone.
- On device B, stay anywhere in the open, logged-in app (Home, Messages, Updates, Calls or another page). The incoming screen shows the caller's name and username and Answer/Decline.
- Tap Enable ringing sound if the browser has not allowed audio yet. The browser may block automatic sound until a user interacts with the site.
- Answer. Grant microphone permission, and camera permission for video. When both users have joined LiveKit, the call duration appears. If the browser blocks speaker playback, tap Enable call audio.
- Test decline, cancel, mute, camera and hang-up. Call history is accessible in Calls, where you can search your connected friends by name or @username.
- Calls unanswered for approximately 45 seconds are marked missed when a participant's app is online.

App-to-app voice and video calls use Supabase account IDs and LiveKit rooms. No phone number is required on either account. Users need an internet connection (Wi-Fi or data on MTN, Telecel, AT, or another carrier). A personal SIM or registered phone number does not itself provide ordinary telephone-network routing. Such calling requires separate approved telecom infrastructure and service; this update does not implement it.

## Install
Use Install app in the app header (download icon on a small screen). On browsers where an install prompt is available, the button invokes the browser's real prompt. Otherwise a device-specific guide appears:
- Android: open the HTTPS site in Chrome, then use Chrome's menu → Install app or Add to Home screen.
- iPhone/iPad: open the site in Safari, then Share → Add to Home Screen.
Already-installed standalone sessions show App installed. Some browsers cannot install the PWA at all. This is not an APK or an app-store release.

## Verification and limitations
Full TypeScript/Vite production build passed. Simulated two-account browser testing verified chat buttons, caller ringing, app-wide incoming screen, decline, answer, a simulated token-endpoint failure, hang-up, username selection, call cancellation, and Web Audio oscillator generation after browser interaction. The generated PWA manifest, active service worker, and simulated browser installation prompt were verified. Live microphone/camera transmission through the real Supabase and LiveKit projects, phone installation on actual devices, and actual audible ringing on a particular device need testing after deployment. Incoming calls require the app to be open and online; closed-app/background ringing needs separately implemented push notifications. Ordinary telephone-network calling and broadcast channels are not included.
