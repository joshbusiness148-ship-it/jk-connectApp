# Deployment checklist

Before pushing to GitHub:
- Keep the existing `src`, `public`, `supabase`, `package.json` and `package-lock.json` files.
- Do not upload `.env.local`, Supabase database passwords, service-role keys, `node_modules` or `dist`.
- Run the SQL files in this order on the existing Supabase project: `schema.sql`, `social_features.sql`, `member-media.sql`, `friends-profile-upgrade.sql`, `stories-feature.sql`, then `group-invite-links.sql`.
- Do not create a new Supabase project unless you intend to migrate user accounts and data.

Netlify:
- Build command: `npm run build`
- Publish directory: `dist`
- Required environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- Redeploy after changing environment variables.

After deployment, use `docs/TEST-CHECKLIST.md` with two test accounts. Keep the previous working deployment available for rollback until the test is complete.
