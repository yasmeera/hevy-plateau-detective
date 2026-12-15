// Plateau Detective — deterministic analytics (no LLM, no network).
//
// Input shape mirrors the Hevy API workout payload closely enough that the
// demo adapter and the future Hevy OAuth adapter can both feed this module:
//
//   workout = {
//     id, title, start_time (ISO string),
//     exercises: [{ title, exercise_template_id,
//                   sets: [{ weight_kg, reps, type }] }]
//   }
//
// `catalog` maps exercise title -> { pattern: 'push'|'pull'|'legs',
//                                    muscle: string }
// Every function returns the numbers behind its conclusion so the UI can
// show evidence, not just claims.

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Epley estimated one-rep max. */
export function epley(weightKg, reps) {
  if (!weightKg || !reps) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export function roundTo(value, step = 2.5) {
  return Math.round(value / step) * step;
}

function dateOf(workout) {
  return new Date(workout.start_time);
}

/** Best (highest e1RM) working set of one exercise entry. */
export function bestSet(exerciseEntry) {
  let best = null;
  for (const set of exerciseEntry.sets || []) {
    if (!set.weight_kg || !set.reps) continue;
    const e1rm = epley(set.weight_kg, set.reps);
    if (!best || e1rm > best.e1rm) {
      best = { weight_kg: set.weight_kg, reps: set.reps, e1rm };
    }
  }
  return best;
}

/**
 * Per-exercise session history, oldest first:
 * { title, sessions: [{ date, weight_kg, reps, e1rm, sets, tonnage }] }
 */
export function exerciseHistories(workouts) {
  const byTitle = new Map();
  const sorted = [...workouts].sort((a, b) => dateOf(a) - dateOf(b));
  for (const workout of sorted) {
    for (const entry of workout.exercises || []) {
      const best = bestSet(entry);
      if (!best) continue;
      const tonnage = (entry.sets || []).reduce(
        (sum, s) => sum + (s.weight_kg || 0) * (s.reps || 0), 0);
      if (!byTitle.has(entry.title)) byTitle.set(entry.title, []);
      byTitle.get(entry.title).push({
        date: workout.start_time,
        weight_kg: best.weight_kg,
        reps: best.reps,
        e1rm: best.e1rm,
        sets: (entry.sets || []).length,
        tonnage,
      });
    }
  }
  return [...byTitle.entries()].map(([title, sessions]) => ({ title, sessions }));
}

/**
 * Plateau = the most recent run of >= 4 sessions whose e1RM barely moves:
 * net change <= +2.5% from first to last AND total spread <= 3% of the mean.
 * The longest such run (up to 8 sessions) wins. Lifts not trained in the
 * last 35 days are reported as stale elsewhere, not as plateaus.
 */
export function detectPlateaus(workouts, { referenceDate, minSessions = 4 } = {}) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const plateaus = [];
  for (const { title, sessions } of exerciseHistories(workouts)) {
    if (sessions.length < minSessions) continue;
    const last = sessions[sessions.length - 1];
    if ((ref - new Date(last.date)) / DAY_MS > 35) continue;
    for (let size = Math.min(8, sessions.length); size >= minSessions; size--) {
      const window = sessions.slice(-size);
      const values = window.map((s) => s.e1rm);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const spreadPct = ((Math.max(...values) - Math.min(...values)) / mean) * 100;
      const netPct = ((values[values.length - 1] - values[0]) / values[0]) * 100;
      if (netPct <= 2.5 && spreadPct <= 3) {
        plateaus.push({
          title,
          sessions: window,
          sessionCount: size,
          firstE1rm: values[0],
          lastE1rm: values[values.length - 1],
          bestE1rm: Math.max(...values),
          netPct,
          spreadPct,
          daysSpan: Math.round(
            (new Date(window[window.length - 1].date) - new Date(window[0].date)) / DAY_MS),
        });
        break;
      }
    }
  }
  return plateaus.sort((a, b) => b.sessionCount - a.sessionCount);
}

/** Sets + tonnage per movement pattern over the last `days` (default 28). */
export function volumeByPattern(workouts, catalog, { referenceDate, days = 28 } = {}) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const cutoff = ref - days * DAY_MS;
  const totals = {
    push: { sets: 0, tonnage: 0 },
    pull: { sets: 0, tonnage: 0 },
    legs: { sets: 0, tonnage: 0 },
  };
  for (const workout of workouts) {
    if (dateOf(workout) < cutoff) continue;
    for (const entry of workout.exercises || []) {
      const meta = catalog[entry.title];
      if (!meta || !totals[meta.pattern]) continue;
      totals[meta.pattern].sets += (entry.sets || []).length;
      totals[meta.pattern].tonnage += (entry.sets || []).reduce(
        (sum, s) => sum + (s.weight_kg || 0) * (s.reps || 0), 0);
    }
  }
  const totalSets = totals.push.sets + totals.pull.sets + totals.legs.sets;
  for (const key of Object.keys(totals)) {
    totals[key].sharePct = totalSets ? (totals[key].sets / totalSets) * 100 : 0;
  }
  totals.pushPullRatio = totals.pull.sets
    ? totals.push.sets / totals.pull.sets : null;
  totals.windowDays = days;
  return totals;
}

/** Days since each primary muscle group was last trained, stalest first. */
export function muscleRecency(workouts, catalog, { referenceDate } = {}) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const lastTrained = new Map();
  for (const workout of workouts) {
    for (const entry of workout.exercises || []) {
      const meta = catalog[entry.title];
      if (!meta) continue;
      const when = dateOf(workout);
      const prev = lastTrained.get(meta.muscle);
      if (!prev || when > prev.date) {
        lastTrained.set(meta.muscle, { date: when, exercise: entry.title });
      }
    }
  }
  return [...lastTrained.entries()]
    .map(([muscle, { date, exercise }]) => ({
      muscle,
      exercise,
      lastDate: date.toISOString(),
      daysAgo: Math.floor((ref - date) / DAY_MS),
    }))
    .sort((a, b) => b.daysAgo - a.daysAgo);
}

/**
 * Consistency vs the lifter's own rhythm: the three most frequent training
 * weekdays are treated as the plan; completion is measured against the
 * number of those weekdays in the observed span.
 */
export function consistency(workouts, { referenceDate } = {}) {
  const sorted = [...workouts].sort((a, b) => dateOf(a) - dateOf(b));
  if (!sorted.length) return null;
  const ref = referenceDate ? new Date(referenceDate) : dateOf(sorted[sorted.length - 1]);
  const first = dateOf(sorted[0]);
  const spanDays = Math.max(1, Math.round((ref - first) / DAY_MS) + 1);

  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0]; // Sun..Sat
  for (const w of sorted) weekdayCounts[dateOf(w).getUTCDay()]++;

  // Expected occurrences of each weekday between first workout and reference.
  const expected = [0, 0, 0, 0, 0, 0, 0];
  for (let t = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
       t <= ref.getTime(); t += DAY_MS) {
    expected[new Date(t).getUTCDay()]++;
  }

  const planned = weekdayCounts
    .map((count, day) => ({ day, count, expected: expected[day] }))
    .filter((d) => d.count >= 3)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((d) => ({
      ...d,
      completionPct: d.expected ? (d.count / d.expected) * 100 : 0,
      missed: Math.max(0, d.expected - d.count),
    }))
    .sort((a, b) => a.day - b.day);

  let longestGapDays = 0;
  let gapSum = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = Math.round((dateOf(sorted[i]) - dateOf(sorted[i - 1])) / DAY_MS);
    longestGapDays = Math.max(longestGapDays, gap);
    gapSum += gap;
  }

  return {
    totalWorkouts: sorted.length,
    spanDays,
    workoutsPerWeek: (sorted.length / spanDays) * 7,
    longestGapDays,
    averageGapDays: sorted.length > 1 ? gapSum / (sorted.length - 1) : 0,
    plannedWeekdays: planned,
    weakestWeekday: planned.length
      ? [...planned].sort((a, b) => a.completionPct - b.completionPct)[0] : null,
  };
}

const VARIATIONS = {
  'Bench Press': 'Close-Grip Bench Press',
  'Squat': 'Pause Squat',
  'Deadlift': 'Deficit Deadlift',
  'Overhead Press': 'Seated Overhead Press',
  'Barbell Row': 'Chest-Supported Row',
};

/**
 * One specific next-session recipe, computed from the findings:
 * 1. main lift of the most-neglected pattern (deload if it is plateaued,
 *    small progression if it is moving),
 * 2. a return-to-training slot for the stalest muscle,
 * 3. a pull/push balancing slot for whichever side is behind,
 * 4. a variation slot for a plateaued lift not already covered.
 * Every item carries the numbers that justify it.
 */
export function nextSessionRecipe(workouts, catalog, { referenceDate } = {}) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const plateaus = detectPlateaus(workouts, { referenceDate: ref });
  const volume = volumeByPattern(workouts, catalog, { referenceDate: ref });
  const recency = muscleRecency(workouts, catalog, { referenceDate: ref });
  const histories = new Map(
    exerciseHistories(workouts).map((h) => [h.title, h.sessions]));
  const plateauTitles = new Set(plateaus.map((p) => p.title));

  const neglectedPattern = ['push', 'pull', 'legs']
    .sort((a, b) => volume[a].sets - volume[b].sets)[0];

  // Main lift = a plateaued lift in the neglected pattern if there is one
  // (that is the one needing intervention), else the most-trained lift.
  const mainLift = [...histories.entries()]
    .filter(([title]) => catalog[title]?.pattern === neglectedPattern)
    .sort((a, b) =>
      (plateauTitles.has(b[0]) - plateauTitles.has(a[0])) ||
      (b[1].length - a[1].length))[0];

  const items = [];
  const covered = new Set();

  if (mainLift) {
    const [title, sessions] = mainLift;
    const last = sessions[sessions.length - 1];
    if (plateauTitles.has(title)) {
      const target = roundTo(last.weight_kg * 0.85);
      items.push({
        exercise: title,
        prescription: `${target} kg × 5 × 3 sets`,
        kind: 'deload',
        reason: `e1RM stuck at ${last.e1rm.toFixed(1)} kg across the last ` +
          `${plateaus.find((p) => p.title === title).sessionCount} sessions; ` +
          `deload to 85% of the last top set (${last.weight_kg} kg × ${last.reps}) ` +
          `and rebuild with clean reps.`,
      });
    } else {
      const target = roundTo(last.weight_kg + 2.5);
      items.push({
        exercise: title,
        prescription: `${target} kg × ${last.reps} × 3 sets`,
        kind: 'progress',
        reason: `Still progressing (last top set ${last.weight_kg} kg × ${last.reps}, ` +
          `e1RM ${last.e1rm.toFixed(1)} kg); add 2.5 kg.`,
      });
    }
    covered.add(title);
  }

  const stalest = recency[0];
  if (stalest && stalest.daysAgo >= 21 && !covered.has(stalest.exercise)) {
    const sessions = histories.get(stalest.exercise) || [];
    const last = sessions[sessions.length - 1];
    if (last) {
      const target = roundTo(last.weight_kg * 0.7);
      items.push({
        exercise: stalest.exercise,
        prescription: `${target} kg × 8 × 3 sets`,
        kind: 'return',
        reason: `${capitalize(stalest.muscle)} not trained for ${stalest.daysAgo} days ` +
          `(last: ${stalest.exercise} ${last.weight_kg} kg × ${last.reps}). ` +
          `Re-enter at ~70% and leave reps in reserve.`,
      });
      covered.add(stalest.exercise);
    }
  }

  // Balance slot: whichever of push/pull is behind gets one progression slot.
  const behind = volume.push.sets >= volume.pull.sets ? 'pull' : 'push';
  const balanceLift = [...histories.entries()]
    .filter(([title]) => catalog[title]?.pattern === behind && !covered.has(title))
    .sort((a, b) => b[1].length - a[1].length)[0];
  if (balanceLift) {
    const [title, sessions] = balanceLift;
    const last = sessions[sessions.length - 1];
    const target = roundTo(last.weight_kg + 2.5);
    items.push({
      exercise: title,
      prescription: `${target} kg × ${Math.max(6, last.reps - 1)} × 3 sets`,
      kind: 'balance',
      reason: `${capitalize(behind)} volume is behind ` +
        `(${volume[behind].sets} vs ${volume[behind === 'pull' ? 'push' : 'pull'].sets} ` +
        `sets in the last ${volume.windowDays} days). Last top set ` +
        `${last.weight_kg} kg × ${last.reps} (e1RM ${last.e1rm.toFixed(1)} kg) ` +
        `earned a 2.5 kg jump.`,
    });
    covered.add(title);
  }

  for (const plateau of plateaus) {
    if (covered.has(plateau.title) || items.length >= 4) continue;
    const variation = VARIATIONS[plateau.title] || `${plateau.title} (variation)`;
    const target = roundTo(plateau.bestE1rm * 0.7);
    items.push({
      exercise: variation,
      prescription: `${target} kg × 8 × 3 sets`,
      kind: 'variation',
      reason: `${plateau.title} e1RM has sat at ${plateau.firstE1rm.toFixed(1)}–` +
        `${plateau.bestE1rm.toFixed(1)} kg for ${plateau.sessionCount} sessions ` +
        `(${plateau.netPct >= 0 ? '+' : ''}${plateau.netPct.toFixed(1)}% net). ` +
        `Swap one slot to a variation at ~70% of e1RM for 2–3 weeks.`,
    });
    covered.add(plateau.title);
  }

  return {
    focusPattern: neglectedPattern,
    title: `Next session: ${capitalize(neglectedPattern)} focus` +
      (plateaus.length ? ' + plateau breaker' : ''),
    items,
  };
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Run everything once; the UI renders from this object. */
export function analyze(workouts, catalog, { referenceDate } = {}) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  return {
    referenceDate: ref.toISOString(),
    workoutCount: workouts.length,
    plateaus: detectPlateaus(workouts, { referenceDate: ref }),
    volume: volumeByPattern(workouts, catalog, { referenceDate: ref }),
    recency: muscleRecency(workouts, catalog, { referenceDate: ref }),
    consistency: consistency(workouts, { referenceDate: ref }),
    recipe: nextSessionRecipe(workouts, catalog, { referenceDate: ref }),
    histories: exerciseHistories(workouts),
  };
}
