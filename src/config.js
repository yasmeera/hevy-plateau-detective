// Public configuration. The client ID is public by design; the client
// SECRET must never appear here or anywhere in browser code — it lives
// only in the token-exchange backend's environment secrets
// (see backend/README.md).
//
// Fill these two in after deploying the backend, then commit + push:
//   BACKEND_URL:    https://plateau-detective-token.<subdomain>.workers.dev
//   HEVY_CLIENT_ID: from https://developers.hevy.com (OAuth app page)
// While either is empty, the Connect button explains the status instead
// of starting a broken OAuth flow, and demo mode carries the page.
export const BACKEND_URL = 'https://plateau-detective-token.yasmeera0411.workers.dev';
export const HEVY_CLIENT_ID = '9a0d589ef22f8ee4bcba253e01c38af6';

export const REDIRECT_URI =
  'https://yasmeera.github.io/hevy-plateau-detective/oauth/callback.html';

export const connectConfigured = () =>
  Boolean(BACKEND_URL && HEVY_CLIENT_ID);
