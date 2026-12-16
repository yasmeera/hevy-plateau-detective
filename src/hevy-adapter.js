// Hevy OAuth adapter — real data path.
//
// Flow: Connect button -> hevy.com/oauth/authorize (read-only scopes,
// random state) -> oauth/callback.html exchanges the code through the
// token backend (backend/worker.js; the client secret never reaches the
// browser) -> short-lived access token in sessionStorage -> this adapter
// paginates GET /v1/workouts + /v1/exercise_templates from
// api.hevyapp.com and builds the catalog analytics.js expects.
//
// Status (2026-12-16): code complete; live sign-in activates once
// src/config.js is filled in after the backend deploy, and the OAuth app
// passes Hevy's integration review (Development mode = up to 10 test
// accounts until then). Demo mode remains the empty-account fallback.

import { BACKEND_URL, HEVY_CLIENT_ID, REDIRECT_URI, connectConfigured }
  from './config.js';

export const HEVY_SCOPES = ['read-workout', 'read-routine', 'read-exercise'];
const API_BASE = 'https://api.hevyapp.com';
const TOKEN_KEY = 'pd_hevy_access_token';
const STATE_KEY = 'pd_hevy_oauth_state';
const MAX_WORKOUT_PAGES = 30; // 30 x 10 = latest 300 workouts, plenty
const MAX_TEMPLATE_PAGES = 10; // 10 x 100 templates

/** Start the OAuth redirect. Returns false if not configured yet. */
export function startConnect() {
  if (!connectConfigured()) return false;
  const state = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(STATE_KEY, state);
  const url = new URL('https://hevy.com/oauth/authorize');
  url.searchParams.set('client_id', HEVY_CLIENT_ID);
  url.searchParams.set('redirect_uri', REDIRECT_URI);
  url.searchParams.set('state', state);
  window.location.assign(url.toString());
  return true;
}

/** Called by oauth/callback.html. Exchanges the code via the backend. */
export async function completeConnect(code, state) {
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  if (expected && state && state !== expected) throw new Error('state_mismatch');
  const res = await fetch(`${BACKEND_URL.replace(/\/$/, '')}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Surface only Hevy's error code (e.g. invalid_client) so a failed
    // connect screenshot is diagnosable without digging through logs.
    const detail = [data?.upstream_status, data?.upstream_error]
      .filter(Boolean).join(' ');
    throw new Error(detail ? `exchange_failed (${detail})` : 'exchange_failed');
  }
  if (!data.access_token) throw new Error('exchange_failed');
  // Session-only storage: gone when the tab closes, never localStorage.
  sessionStorage.setItem(TOKEN_KEY, data.access_token);
  return data.username ?? null;
}

export const storedToken = () => sessionStorage.getItem(TOKEN_KEY);
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

// Hevy primary_muscle_group vocabulary -> movement pattern for analytics.
const MUSCLE_PATTERN = {
  chest: 'push', shoulders: 'push', triceps: 'push',
  lats: 'pull', upper_back: 'pull', traps: 'pull', biceps: 'pull',
  forearms: 'pull', lower_back: 'pull',
  quadriceps: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs',
  abductors: 'legs', adductors: 'legs',
  // abdominals / cardio / neck / full_body / other: no push-pull-legs
  // pattern; excluded from volume balance but still plateau-tracked.
};

/** Build { exercise title -> {pattern, muscle} } from exercise templates. */
export function catalogFromTemplates(templates) {
  const catalog = {};
  for (const t of templates || []) {
    if (!t?.title) continue;
    const muscle = t.primary_muscle_group || 'other';
    catalog[t.title] = { pattern: MUSCLE_PATTERN[muscle] || 'other', muscle };
  }
  return catalog;
}

/** Normalise one Hevy workout to the shape analytics.js consumes. */
export function normalizeWorkout(w) {
  return {
    id: w.id,
    title: w.title || 'Workout',
    start_time: w.start_time,
    end_time: w.end_time,
    exercises: (w.exercises || []).map((e) => ({
      title: e.title,
      exercise_template_id: e.exercise_template_id,
      sets: (e.sets || [])
        .filter((s) => s && s.type !== 'warmup')
        .map((s) => ({
          weight_kg: s.weight_kg ?? null,
          reps: s.reps ?? null,
          type: s.type || 'normal',
        })),
    })),
  };
}

async function getPage(path, page, pageSize, token, fetchImpl) {
  const res = await fetchImpl(
    `${API_BASE}${path}?page=${page}&pageSize=${pageSize}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401 || res.status === 403) {
    clearToken();
    throw new Error('token_expired');
  }
  if (!res.ok) throw new Error(`hevy_api_${res.status}`);
  return res.json();
}

async function paginate(path, key, pageSize, maxPages, token, fetchImpl) {
  const items = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await getPage(path, page, pageSize, token, fetchImpl);
    const batch = data[key] || [];
    items.push(...batch);
    if (!batch.length || page >= (data.page_count || page)) break;
  }
  return items;
}

/**
 * Fetch real workouts + catalog. fetchImpl is injectable for tests.
 * Returns { workouts, catalog } ready for analyze().
 */
export async function fetchHevyData(token, fetchImpl = fetch) {
  const [rawWorkouts, templates] = await Promise.all([
    paginate('/v1/workouts', 'workouts', 10, MAX_WORKOUT_PAGES, token, fetchImpl),
    paginate('/v1/exercise_templates', 'exercise_templates', 100,
      MAX_TEMPLATE_PAGES, token, fetchImpl),
  ]);
  const workouts = rawWorkouts
    .map(normalizeWorkout)
    .filter((w) => w.start_time && w.exercises.length)
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
  return { workouts, catalog: catalogFromTemplates(templates) };
}

export const hevyAdapter = {
  name: 'hevy',
  async getWorkouts() {
    const token = storedToken();
    if (!token) throw new Error('not_connected');
    const { workouts } = await fetchHevyData(token);
    return workouts;
  },
};
