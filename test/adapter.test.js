// Adapter mapping tests with a fake fetch (no network, no token).
// Run: node test/adapter.test.js
import assert from 'node:assert';
import { catalogFromTemplates, normalizeWorkout, fetchHevyData }
  from '../src/hevy-adapter.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('ok -', name); };

check('catalog maps muscle groups to patterns', () => {
  const catalog = catalogFromTemplates([
    { title: 'Bench Press (Barbell)', primary_muscle_group: 'chest' },
    { title: 'Lat Pulldown (Cable)', primary_muscle_group: 'lats' },
    { title: 'Squat (Barbell)', primary_muscle_group: 'quadriceps' },
    { title: 'Plank', primary_muscle_group: 'abdominals' },
    { title: null, primary_muscle_group: 'chest' },
  ]);
  assert.equal(catalog['Bench Press (Barbell)'].pattern, 'push');
  assert.equal(catalog['Lat Pulldown (Cable)'].pattern, 'pull');
  assert.equal(catalog['Squat (Barbell)'].pattern, 'legs');
  assert.equal(catalog['Plank'].pattern, 'other');
  assert.equal(Object.keys(catalog).length, 4);
});

check('normalize drops warmup sets, keeps weight/reps', () => {
  const w = normalizeWorkout({
    id: 'w1', title: 'Push', start_time: '2026-12-01T10:00:00Z',
    exercises: [{
      title: 'Bench Press (Barbell)', exercise_template_id: 'ABC',
      sets: [
        { type: 'warmup', weight_kg: 40, reps: 10 },
        { type: 'normal', weight_kg: 80, reps: 6 },
        { type: 'failure', weight_kg: null, reps: 12 },
      ],
    }],
  });
  assert.equal(w.exercises[0].sets.length, 2);
  assert.equal(w.exercises[0].sets[0].weight_kg, 80);
  assert.equal(w.exercises[0].sets[1].weight_kg, null);
});

const fakeFetch = async (url) => {
  const u = new URL(url);
  const page = Number(u.searchParams.get('page'));
  const body = u.pathname.endsWith('/workouts')
    ? {
        page, page_count: 2,
        workouts: [{
          id: `w${page}`, title: 'Day',
          start_time: `2026-12-0${page}T10:00:00Z`,
          exercises: [{
            title: 'Squat (Barbell)', exercise_template_id: 'SQ',
            sets: [{ type: 'normal', weight_kg: 100, reps: 5 }],
          }],
        }],
      }
    : {
        page, page_count: 1,
        exercise_templates: [
          { title: 'Squat (Barbell)', primary_muscle_group: 'quadriceps' }],
      };
  return { ok: true, status: 200, json: async () => body };
};

const { workouts, catalog } = await fetchHevyData('test-token', fakeFetch);
check('fetchHevyData paginates workouts and builds catalog', () => {
  assert.equal(workouts.length, 2);
  assert.equal(workouts[0].id, 'w1'); // sorted oldest first
  assert.equal(catalog['Squat (Barbell)'].pattern, 'legs');
});

console.log(`\n${passed} adapter checks passed`);
