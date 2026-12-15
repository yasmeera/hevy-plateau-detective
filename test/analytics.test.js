// Run: npm test   (node test/analytics.test.js)
import assert from 'node:assert/strict';
import {
  analyze, consistency, detectPlateaus, epley, muscleRecency,
  nextSessionRecipe, volumeByPattern,
} from '../src/analytics.js';
import { CATALOG, DEMO_REFERENCE_DATE, demoWorkouts } from '../src/demo-data.js';

const workouts = demoWorkouts();
const ref = { referenceDate: DEMO_REFERENCE_DATE };
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

// --- Epley e1RM -----------------------------------------------------------
check('epley: 100 kg x 1 = 100', () => assert.equal(epley(100, 1), 100));
check('epley: 80 kg x 8 = 101.33', () =>
  assert.ok(Math.abs(epley(80, 8) - 101.333) < 0.01));
check('epley: 120 kg x 5 = 140', () => assert.equal(epley(120, 5), 140));
check('epley: empty set = 0', () => assert.equal(epley(0, 8), 0));

// --- Demo data shape ------------------------------------------------------
check('demo: 31 workouts over 12 weeks (Mon/Wed always, Fri 7 of 12)', () => {
  assert.equal(workouts.length, 31);
  const fridays = workouts.filter((w) => new Date(w.start_time).getUTCDay() === 5);
  assert.equal(fridays.length, 7);
});

// --- Plateau detection ----------------------------------------------------
const plateaus = detectPlateaus(workouts, ref);
check('plateau: exactly Bench Press and Squat flagged', () => {
  assert.deepEqual(plateaus.map((p) => p.title).sort(), ['Bench Press', 'Squat']);
});
check('plateau: bench stuck 5 sessions around 101-102 kg e1RM', () => {
  const bench = plateaus.find((p) => p.title === 'Bench Press');
  assert.equal(bench.sessionCount, 5);
  assert.ok(bench.firstE1rm > 101 && bench.firstE1rm < 102);
  assert.ok(bench.bestE1rm <= 102.01);
  assert.ok(Math.abs(bench.netPct) < 1);
});
check('plateau: squat stuck 4 sessions, net change under 2.5%', () => {
  const squat = plateaus.find((p) => p.title === 'Squat');
  assert.equal(squat.sessionCount, 4);
  assert.ok(squat.netPct <= 2.5 && squat.spreadPct <= 3);
});
check('plateau: progressing lifts (deadlift, row, curl) not flagged', () => {
  const titles = plateaus.map((p) => p.title);
  for (const t of ['Deadlift', 'Barbell Row', 'Bicep Curl', 'Lat Pulldown',
                   'Overhead Press', 'Leg Press']) {
    assert.ok(!titles.includes(t), `${t} must not be flagged`);
  }
});
check('plateau: stale lifts (RDL, calf raise) not flagged as plateau', () => {
  const titles = plateaus.map((p) => p.title);
  assert.ok(!titles.includes('Romanian Deadlift'));
  assert.ok(!titles.includes('Standing Calf Raise'));
});

// --- Volume balance -------------------------------------------------------
const volume = volumeByPattern(workouts, CATALOG, ref);
check('volume: push > pull > legs in last 28 days', () => {
  assert.ok(volume.push.sets > volume.pull.sets);
  assert.ok(volume.pull.sets > volume.legs.sets);
  assert.equal(volume.push.sets, 64);
  assert.equal(volume.pull.sets, 36); // row+pulldown+curl; deadlift counts as legs
  assert.equal(volume.legs.sets, 26); // deadlift 12 + two leg days 14
});
check('volume: push/pull ratio is 1.78', () =>
  assert.ok(Math.abs(volume.pushPullRatio - 64 / 36) < 0.001));

// --- Muscle recency -------------------------------------------------------
const recency = muscleRecency(workouts, CATALOG, ref);
check('recency: calves stalest at 64 days, hamstrings second at 57', () => {
  assert.equal(recency[0].muscle, 'calves');
  assert.equal(recency[0].daysAgo, 64);
  assert.equal(recency[1].muscle, 'hamstrings');
  assert.equal(recency[1].daysAgo, 57);
});
check('recency: chest trained within the last week', () => {
  const chest = recency.find((r) => r.muscle === 'chest');
  assert.ok(chest.daysAgo <= 7);
});

// --- Consistency ----------------------------------------------------------
const cons = consistency(workouts, ref);
check('consistency: Friday is the leaking weekday (7/12 = 58%)', () => {
  assert.equal(cons.weakestWeekday.day, 5);
  assert.equal(cons.weakestWeekday.count, 7);
  assert.equal(cons.weakestWeekday.expected, 12);
  assert.equal(cons.weakestWeekday.missed, 5);
});
check('consistency: Mon/Wed perfect, ~2.6 workouts/week, longest gap 5d', () => {
  const mon = cons.plannedWeekdays.find((d) => d.day === 1);
  const wed = cons.plannedWeekdays.find((d) => d.day === 3);
  assert.equal(mon.completionPct, 100);
  assert.equal(wed.completionPct, 100);
  assert.ok(cons.workoutsPerWeek > 2.4 && cons.workoutsPerWeek < 2.8);
  assert.equal(cons.longestGapDays, 5);
});

// --- Next-session recipe --------------------------------------------------
const recipe = nextSessionRecipe(workouts, CATALOG, ref);
check('recipe: legs focus, 4 items, squat deload first at 102.5 kg', () => {
  assert.equal(recipe.focusPattern, 'legs');
  assert.equal(recipe.items.length, 4);
  assert.equal(recipe.items[0].exercise, 'Squat');
  assert.equal(recipe.items[0].kind, 'deload');
  assert.match(recipe.items[0].prescription, /^102\.5 kg × 5 × 3 sets$/);
});
check('recipe: calf return, row balance, bench variation follow', () => {
  assert.equal(recipe.items[1].exercise, 'Standing Calf Raise');
  assert.equal(recipe.items[1].kind, 'return');
  assert.equal(recipe.items[2].exercise, 'Barbell Row');
  assert.match(recipe.items[2].prescription, /^82\.5 kg/);
  assert.equal(recipe.items[3].exercise, 'Close-Grip Bench Press');
  assert.match(recipe.items[3].prescription, /^72\.5 kg × 8 × 3 sets$/);
});
check('recipe: every item cites evidence numbers', () => {
  for (const item of recipe.items) {
    assert.match(item.reason, /\d/, `${item.exercise} reason lacks numbers`);
  }
});

// --- Full pipeline --------------------------------------------------------
check('analyze: returns all sections', () => {
  const result = analyze(workouts, CATALOG, ref);
  assert.equal(result.workoutCount, 31);
  assert.equal(result.plateaus.length, 2);
  assert.ok(result.volume && result.recency.length >= 8);
  assert.ok(result.consistency && result.recipe.items.length === 4);
});

console.log(`\nAll ${passed} checks passed.`);
