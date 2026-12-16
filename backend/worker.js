// Plateau Detective token-exchange backend (Cloudflare Worker, zero deps).
//
// Why this exists: exchanging a Hevy authorization code needs the OAuth
// client secret, which must never ship in browser code. This worker is the
// only place the secret lives, read from environment secrets:
//   HEVY_CLIENT_ID, HEVY_CLIENT_SECRET
// Optional: ALLOWED_ORIGIN (defaults to the GitHub Pages origin).
//
// Endpoints:
//   GET  /health  -> { ok: true }
//   POST /token   { code } -> { access_token, expires_in, username }
// The refresh token Hevy returns is deliberately NOT forwarded to the
// browser: the app analyses immediately with the short-lived access token
// (kept in sessionStorage only), so no long-lived credential ever reaches
// the client. Nothing here logs codes, tokens, or the secret.

const DEFAULT_ORIGIN = 'https://yasmeera.github.io';
const TOKEN_URL = 'https://hevy.com/api/token';

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;
    const origin = request.headers.get('Origin');
    // Only the app's own origin may use this backend.
    if (origin !== allowedOrigin) {
      return json({ error: 'origin_not_allowed' }, 403, allowedOrigin);
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(allowedOrigin) });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ ok: true }, 200, allowedOrigin);
    }
    if (url.pathname !== '/token' || request.method !== 'POST') {
      return json({ error: 'not_found' }, 404, allowedOrigin);
    }
    // Trim: secrets pasted from a phone can carry a stray space/newline,
    // which Hevy would reject as an invalid client.
    const clientId = (env.HEVY_CLIENT_ID || '').trim();
    const clientSecret = (env.HEVY_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return json({ error: 'backend_not_configured' }, 500, allowedOrigin);
    }

    let code;
    try {
      const body = await request.json();
      code = typeof body?.code === 'string' ? body.code.trim() : '';
    } catch {
      code = '';
    }
    if (!code || code.length > 512) {
      return json({ error: 'missing_code' }, 400, allowedOrigin);
    }

    let upstream;
    try {
      upstream = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });
    } catch {
      return json({ error: 'hevy_unreachable' }, 502, allowedOrigin);
    }

    let data = null;
    try { data = await upstream.json(); } catch { /* handled below */ }
    if (!upstream.ok || !data?.access_token) {
      // Do not echo Hevy's error body; it can contain request details.
      return json({ error: 'exchange_failed', upstream_status: upstream.status, upstream_error: data?.error ?? null }, 400, allowedOrigin);
    }

    return json({
      access_token: data.access_token,
      expires_in: data.expires_in ?? null,
      username: data.username ?? null,
      // refresh_token intentionally dropped — see header comment.
    }, 200, allowedOrigin);
  },
};
