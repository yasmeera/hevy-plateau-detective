// Hevy OAuth adapter — STUB for the public web build. No client id, no
// tokens, no network calls happen in the demo build.
//
// Status (2026-12-15): the OAuth app "Plateau Detective" is registered in
// the Hevy developer dashboard (Development mode, read-only scopes only),
// and the connection was verified end-to-end against a real Hevy account
// through a secure connector (workout count returned successfully).
// Public sign-in still needs: (a) Hevy integration review, and (b) a small
// backend for the token exchange, because it requires the client secret.
// The static callback page lives at oauth/callback.html; it never stores
// or displays the authorization code.
//
// Integration plan (from Hevy developer docs, verified 2026-12-14):
//   1. DONE — OAuth app registered, ONLY read-only scopes:
//      read-workout, read-routine, read-exercise.
//      (Never modify-* in v1 — lighter consent screen, easier review.)
//   2. Send the user to:
//        https://hevy.com/oauth/authorize?client_id=...&redirect_uri=...&state=...
//   3. Exchange the returned code server-side:
//        POST https://hevy.com/api/token
//      Access token is a bearer token valid ~1 hour; use the refresh token
//      to renew. Token exchange must happen on a backend, never in the
//      browser, because it needs the client secret.
//   4. Fetch data with the access token:
//        GET /v1/workouts?page=1&pageSize=10   (pageSize max ~10, paginate!)
//        GET /v1/workouts/count
//        GET /v1/workouts/events
//        GET /v1/workouts/{id}
//        GET /v1/exercise_history/{exerciseTemplateId}
//        GET /v1/routines, GET /v1/exercise_templates (pageSize up to 100)
//   5. Map exercise_template_id -> { pattern, muscle } via exercise
//      templates (primary muscle group) to build the catalog analytics.js
//      expects, then hand workouts to analyze() unchanged.
//
// Open questions before public launch / submit:
//   - How long does Hevy integration review take? (App is in Development
//     mode; it works for up to 10 test accounts straight away.)
//   - Webhooks for new workouts exist (HMAC-SHA256) but are optional; skip v1.

export const HEVY_SCOPES = ['read-workout', 'read-routine', 'read-exercise'];

export const hevyAdapter = {
  name: 'hevy',
  async getWorkouts() {
    throw new Error(
      'Hevy adapter not connected yet. Register an OAuth app first ' +
      '(see README "Hevy API integration"). Demo mode needs no account.');
  },
};
