# Token-exchange backend — deploy guide (phone-friendly)

One Cloudflare Worker (`worker.js`, zero dependencies). It holds the Hevy
OAuth client secret as an environment secret and exchanges authorization
codes for short-lived access tokens. The refresh token is never sent to
the browser. Free tier is more than enough.

## Deploy from a phone (Cloudflare dashboard, ~5 minutes)

1. Open https://dash.cloudflare.com and sign in (free account).
2. Left menu: **Workers & Pages** → **Create** → **Create Worker**.
3. Name it `plateau-detective-token`, tap **Deploy** (the default hello
   world is fine for now).
4. Tap **Edit code**, delete everything, paste the full contents of
   `worker.js` from this folder, tap **Deploy**.
5. Go to the worker's **Settings → Variables and Secrets** and add two
   **Secret** variables (values come from the Hevy Developer Portal,
   https://developers.hevy.com — never paste them into chat or code):
   - `HEVY_CLIENT_ID`
   - `HEVY_CLIENT_SECRET`
   Optionally add a plain variable `ALLOWED_ORIGIN` =
   `https://yasmeera.github.io` (this is already the default).
6. Copy the worker URL (looks like
   `https://plateau-detective-token.<your-subdomain>.workers.dev`).
7. In the app repo, edit `src/config.js`: set `BACKEND_URL` to that URL
   and `HEVY_CLIENT_ID` to the client ID (the ID is public, the secret
   is not). Commit and push — GitHub Pages redeploys automatically.
8. In the Hevy Developer Portal, make sure the OAuth app's redirect URI
   is exactly
   `https://yasmeera.github.io/hevy-plateau-detective/oauth/callback.html`
   and request the **integration review** (app is in Development mode,
   max 10 connected accounts until approved).
9. Test: open the app, tap **Connect Hevy**, approve read-only access.
   You should land back on the app with your real analysis (or the demo
   with a note if your account has too few workouts).

Health check: opening `<BACKEND_URL>/health` from the app origin returns
`{"ok":true}`; from any other origin it returns 403 by design.

## Alternative: deploy from a computer

```bash
cd backend
npx wrangler deploy
npx wrangler secret put HEVY_CLIENT_ID
npx wrangler secret put HEVY_CLIENT_SECRET
```
