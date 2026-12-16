# Plateau Detective 🕵️

Deterministic training analytics for [Hevy](https://www.hevyapp.com/) —
built for the Hevy Labs **Insight** category. No LLM, no API costs, no
generic AI chat: it reads a workout history and proves, with the lifter's
own numbers, what is stuck, what is neglected, and what to do next session.

**Status:** live demo (15 Dec 2026) at
<https://yasmeera.github.io/hevy-plateau-detective/>. Runs fully on sample
data so anyone can see the complete analysis in under a minute. The Hevy
OAuth app "Plateau Detective" is registered (Development mode, read-only
scopes) and the connection has been verified against a real Hevy account.
The token-exchange backend and the real workouts adapter are built
(16 Dec 2026, `backend/` + `src/hevy-adapter.js`); public sign-in
activates once the backend is deployed, `src/config.js` is filled in, and
Hevy's integration review clears (see `backend/README.md`).
Submission window: 16 Dec 2026 – 17 Jan 2027.

## What it detects

Every insight shows its evidence — session dates, top sets, and the math.

1. **Plateaued lifts** — estimated 1RM (Epley: `weight × (1 + reps/30)`)
   on the top set of each session. A plateau is 4+ consecutive sessions
   with ≤ +2.5% net e1RM change and ≤ 3% total spread. Rendered with an
   SVG chart (stuck window highlighted) and a per-session evidence table.
   Progressing lifts are not flagged; lifts not trained in 35+ days are
   reported as stale, not plateaued.
2. **Push / pull / legs balance** — working sets, share %, and tonnage per
   movement pattern over the last 28 days, plus the push:pull ratio.
3. **Forgotten muscles** — days since each primary muscle group was last
   trained, stalest first.
4. **Consistency pattern** — the lifter's three most frequent weekdays are
   treated as the plan; completion per weekday exposes the day that keeps
   getting skipped (and which muscles that quietly starves).
5. **Next-session recipe** — one specific session computed from the
   findings: deload or progression for the main lift of the most-neglected
   pattern, a ~70% return slot for the stalest muscle, a balancing slot
   for the weaker of push/pull, and a variation slot for a plateaued lift.
   Loads are percentages of recent top sets, rounded to 2.5 kg, each with
   the numbers that justify it.

### Demo data story

The bundled sample lifter (12 weeks, Mon push / Wed pull / Fri legs,
31 workouts) is designed to exercise every detector:

- Bench Press e1RM flat at 101.3–102.0 kg for 5 sessions; Squat flat at
  137.1–141.0 kg for 4 sessions — while deadlift, row, pulldown, curls,
  overhead press and leg press keep progressing (no false flags).
- Push 64 sets vs pull 36 vs legs 26 in the last 28 days (ratio 1.78 : 1).
- Calves untouched for 64 days, hamstrings for 57 days.
- Fridays completed 7/12 (58%); Mondays and Wednesdays 12/12.
- Recipe: Squat deload 102.5 kg × 5, calf-raise return, Barbell Row
  82.5 kg balance slot, Close-Grip Bench Press 72.5 kg variation.

Demo mode matters for judging: a judge whose own Hevy account is empty or
new still sees the full value in under a minute.

## Run locally

Zero dependencies (vanilla HTML/CSS/JS, ES modules).

```bash
npm run dev        # python3 -m http.server 5173
# open http://localhost:5173
npm test           # node test/analytics.test.js — 20 checks
```

Any static file server works; ES modules require http(s), not `file://`.

## Architecture

```
index.html          page shell
oauth/callback.html OAuth landing page (never stores/displays the code)
styles.css          dark, mobile-responsive
src/analytics.js    pure deterministic analytics (no DOM, no network)
src/demo-data.js    demo adapter: sample workouts in Hevy API shape
src/hevy-adapter.js real Hevy OAuth adapter (authorize, exchange via backend,
                    paginated workouts + templates, catalog mapping)
src/config.js       public config: backend URL + client ID (never the secret)
backend/worker.js   Cloudflare Worker token exchange (secret in env only)
backend/README.md   phone-friendly deploy guide
src/app.js          rendering (cards, SVG charts, evidence tables)
test/analytics.test.js
```

The data layer is an **adapter**: anything returning workouts in the Hevy
shape (`{ id, title, start_time, exercises: [{ title,
exercise_template_id, sets: [{ weight_kg, reps, type }] }] }`) plus a
catalog (`exercise title -> { pattern, muscle }`) can feed
`analyze(workouts, catalog, { referenceDate })` unchanged.

## Hevy API integration

From Hevy developer docs (verified 14 Dec 2026):

- ✅ OAuth app registered (15 Dec 2026) with **read-only scopes only**:
  `read-workout`, `read-routine`, `read-exercise`. Never `modify-*` in v1
  (lighter consent screen, easier integration review). Redirect URI:
  `https://yasmeera.github.io/hevy-plateau-detective/oauth/callback.html`.
- ✅ Connection verified against a real Hevy account through a secure
  connector: the workouts-count endpoint returned successfully.
- ✅ Token-exchange backend built (`backend/worker.js`, Cloudflare Worker):
  secret from environment secrets only, CORS locked to the app origin,
  refresh token deliberately never forwarded to the browser; the access
  token lives in sessionStorage only. Adapter paginates
  `GET /v1/workouts` (latest 300) + `/v1/exercise_templates` and maps
  `primary_muscle_group` to push/pull/legs. Accounts with <8 workouts
  keep the demo with an explanatory badge.
- ⏳ Remaining for public sign-in: deploy the backend + fill
  `src/config.js` (steps in `backend/README.md`), and Hevy
  **integration review** (Development mode, up to 10 test accounts).
- Authorize: `https://hevy.com/oauth/authorize?client_id=...&redirect_uri=...&state=...`
- Exchange code server-side: `POST https://hevy.com/api/token`
  (bearer access token ~1 hour, refresh token available; the exchange
  needs the client secret, so a small backend is required — the static
  demo alone cannot hold it).
- Data: `GET /v1/workouts` (pageSize max ~10 — paginate),
  `/v1/workouts/count`, `/v1/workouts/events`, `/v1/workouts/{id}`,
  `/v1/exercise_history/{id}`, `/v1/routines`,
  `/v1/exercise_templates` (pageSize up to 100; use primary muscle group
  to build the pattern/muscle catalog).
- Webhooks for new workouts exist (HMAC-SHA256) but are optional; skip v1.
- Hosting must be public HTTPS for the OAuth callback.

## Checklist before submit

- [x] Create Hevy account + developer/OAuth app (15 Dec 2026; OAuth app
      registration did not require Hevy Pro — only personal API keys do).
- [x] Verify the OAuth connection against a real account (workouts-count
      endpoint returned successfully via secure connector, 15 Dec 2026).
- [x] Deploy to public HTTPS (GitHub Pages, 15 Dec 2026):
      <https://yasmeera.github.io/hevy-plateau-detective/> including the
      OAuth callback page. Demo mode runs the full analysis for judges
      with empty/new Hevy accounts.
- [ ] Hevy **integration review** — app is in Development mode (up to 10
      test accounts); review duration unknown, request it early.
- [x] Implement the token-exchange backend + real adapter with pagination
      (16 Dec 2026); demo mode kept as the empty-account fallback.
- [ ] Deploy backend, fill `src/config.js`, test Connect with a second
      Hevy account (judge simulation).
- [ ] Re-verify competition rules before submitting: payout by
      international bank transfer in euro, eligibility verification terms,
      and confirm no ID/KYC upload appears anywhere in the submit flow.
- [ ] One app per developer account; category: Insight; submit between
      16 Dec 2026 and 17 Jan 2027 15:59 WITA.
