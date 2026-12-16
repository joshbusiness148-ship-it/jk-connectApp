# JK Connect — Netlify dependency fix

The previous Netlify deploy failed because the old repository lockfile requested `electron-to-chromium@1.5.510`, whose npm tarball returned 404.

This project includes an npm override pinning `electron-to-chromium` to `1.5.506`. It also includes a fresh npm lockfile starter. When you upload these files to GitHub, replace both `package.json` and `package-lock.json` with the versions in this folder.

Netlify settings:
- Build command: `npm run build`
- Publish directory: `dist`
- Keep the existing environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

Do not upload `.env.local` or any private database/service-role credentials to GitHub.
