# Netlify and Supabase troubleshooting

## Login says connection is not configured
In Netlify Site configuration → Environment variables, verify `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Use the Supabase project URL and publishable/anon public key only. Never put a service-role key in a browser app. Trigger a new deploy after changing variables.

## Invalid login credentials
Confirm the email address, password and that the account was created in this same Supabase project. If email confirmation is enabled, confirm the email first. Use Forgot password if needed.

## Redirect or confirmation link fails
In Supabase Authentication → URL Configuration, set the production Netlify URL as Site URL and add the exact production URL to Redirect URLs. Check the browser address bar after the email link opens.

## Group invitation RPC missing
Run `supabase/group-invite-links.sql` after `supabase/schema.sql` and `supabase/social_features.sql`. Then redeploy the frontend. The migration is safe to run again.

## Build fails
Read the first TypeScript/Vite error in Netlify deploy logs. Confirm Node version from `.nvmrc`, build command `npm run build`, publish directory `dist`, and that `.env.local`, `node_modules` and `dist` are not committed.
