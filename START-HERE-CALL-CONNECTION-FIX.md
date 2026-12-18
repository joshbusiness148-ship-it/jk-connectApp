# JK Connect — Call connection and missed-call update

This is the complete project. It is designed for your existing GitHub → Netlify deployment; no terminal, manual code edits, package installation or new database migration is required if calls were already ringing.

## Before uploading: check your existing LiveKit settings

The previous error, "invalid token", means the LiveKit signal server did not accept the connection credentials. This update improves token validation, retries a rejected connection once with a fresh participant token, and presents useful, readable errors.

1. In LiveKit Cloud, open the JK-connect-App project and its project settings / API keys. Use the project WebSocket URL and the API key with its corresponding secret from **that same project**.
2. In Netlify, open the jk-connectapp project's Environment variables and confirm the existing LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET values. If any value is from a different project or an obsolete key, replace it. The URL normally starts with wss://. Copy only the values; never send your API secret in a message or upload it to GitHub.
3. Verify that the environment variables are available to **Functions** in the deployment context you want to test (Production for the main site). Keep the Supabase URL and anon key that your application already uses.
4. If values are already correct, leave them untouched.

## Deploy once

Extract this ZIP and upload the contents of the JK-Connect folder to the root of your existing GitHub repository, replacing the older versions. Commit all the changes together to main. Netlify will install the dependencies and run the build automatically. Wait for the production deploy to be published. Use the main site https://jk-connectapp.netlify.app/ instead of an older deploy-specific subdomain. Refresh both devices (close and reopen any installed PWA).

## Test a real call

- Sign in on two different devices/accounts that are accepted friends. Both must be online and have the app open.
- Start a voice call using the telephone button in a private chat. The caller hears ringback; the receiver sees the incoming screen. Depending on the browser, the receiver may need to enable ringing sound once.
- Answer, and grant microphone permission on both devices. The app joins the same LiveKit room with separate participant identities, publishes each microphone and subscribes to the other participant's audio. Check that both people can speak and hear each other. If audio playback is blocked, tap Enable call audio.
- End the call. Then start another call and let it ring unanswered or cancel from the caller. The recipient's private chat displays a Missed voice call (or Missed video call). The caller sees an Unanswered call. Declined and completed calls are labeled separately; call history can also be opened in Calls.
- Try a video call, allowing camera permission. A camera error should not prevent continuing with voice.

Call history is read from existing call_sessions records, not duplicate chat messages. Calls appear in chronological order with the existing private messages; only the two participants have access under the existing RLS rules.

If the app says **LiveKit rejected the project credentials**, correct the three settings in step 2 and redeploy. If it says the service is temporarily unavailable, retry later. If it says microphone access is needed, allow microphone access in the browser. For any remaining connection issue, share the displayed error wording and whether both devices are on the latest production site, not private tokens or secrets.

The production build and simulated login, signing and call-flow checks passed locally. A real call through your private LiveKit project cannot be verified until the deployment runs with your settings. This is internet-based calling between connected JK Connect accounts, not a call to an ordinary mobile/landline number. Background calling when the app is closed still requires push-notification infrastructure. All other app features are retained.
