// Demo data adapter.
//
// Produces workouts in the same shape the Hevy API returns (see
// src/hevy-adapter.js), so analytics.js never knows where data came from.
// The story baked into this data, on purpose:
//   - Bench Press e1RM flat ~101-102 kg for the last 5 sessions (plateau)
//   - Squat e1RM flat ~137-141 kg for the last 4 sessions (plateau),
//     partly because Fridays keep getting skipped
//   - Push volume >> pull volume; legs far behind both
//   - Calves untouched since mid-October, hamstrings since late October
//   - Fridays completed only ~58% of the time; Mon/Wed never missed
//   - Deadlift, row, pulldown, curls etc. still progressing (no false flags)

export const CATALOG = {
  'Bench Press':        { pattern: 'push', muscle: 'chest' },
  'Overhead Press':     { pattern: 'push', muscle: 'shoulders' },
  'Incline DB Press':   { pattern: 'push', muscle: 'chest' },
  'Lateral Raise':      { pattern: 'push', muscle: 'shoulders' },
  'Triceps Pushdown':   { pattern: 'push', muscle: 'triceps' },
  'Barbell Row':        { pattern: 'pull', muscle: 'back' },
  'Lat Pulldown':       { pattern: 'pull', muscle: 'back' },
  'Bicep Curl':         { pattern: 'pull', muscle: 'biceps' },
  'Deadlift':           { pattern: 'legs', muscle: 'glutes' },
  'Squat':              { pattern: 'legs', muscle: 'quads' },
  'Leg Press':          { pattern: 'legs', muscle: 'quads' },
  'Romanian Deadlift':  { pattern: 'legs', muscle: 'hamstrings' },
  'Standing Calf Raise':{ pattern: 'legs', muscle: 'calves' },
};

// "Today" for the demo, so recency/consistency numbers are stable whenever
// a judge opens it. Real Hevy data will use the actual current date.
export const DEMO_REFERENCE_DATE = '2026-12-13T12:00:00Z';

// Top set per week [weight_kg, reps]; index = week 0..11 starting
// Monday 2026-09-21. null = exercise not done that week.
const TOP_SETS = {
  // Mon — push. Bench climbs to ~101 kg e1RM then flatlines.
  'Bench Press': [[70,8],[72.5,8],[75,7],[77.5,7],[80,6],[80,7],[82.5,6],[80,8],[82.5,7],[80,8],[85,6],[82.5,7]],
  'Overhead Press': [[45,8],[47.5,8],[47.5,9],[50,7],[50,8],[52.5,7],[52.5,8],[55,6],[55,7],[55,8],[57.5,6],[57.5,7]],
  'Incline DB Press': [[26,10],[26,11],[28,9],[28,10],[28,11],[30,9],[30,10],[30,11],[32,8],[32,9],[32,10],[34,8]],
  'Lateral Raise': [[10,14],[10,15],[12,12],[12,13],[12,14],[12,15],[14,11],[14,12],[14,13],[14,14],[16,10],[16,11]],
  'Triceps Pushdown': [[25,12],[27.5,11],[27.5,12],[30,10],[30,11],[30,12],[32.5,10],[32.5,11],[32.5,12],[35,9],[35,10],[35,11]],
  // Wed — pull (+ deadlift). Everything here keeps progressing.
  'Deadlift': [[150,5],[155,5],[160,4],[160,5],[165,4],[165,5],[170,4],[170,5],[175,4],[175,5],[180,4],[182.5,4]],
  'Barbell Row': [[65,10],[67.5,10],[70,9],[70,10],[72.5,9],[72.5,10],[75,9],[75,10],[77.5,9],[77.5,10],[80,9],[80,10]],
  'Lat Pulldown': [[60,10],[62.5,10],[65,9],[65,10],[67.5,9],[67.5,10],[70,9],[70,10],[72.5,9],[72.5,10],[75,9],[75,10]],
  'Bicep Curl': [[14,12],[14,13],[16,10],[16,11],[16,12],[18,9],[18,10],[18,11],[20,8],[20,9],[20,10],[20,11]],
  // Fri — legs. Only done in weeks 0,1,2,3,6,9,11 (Fridays get skipped).
  // Squat e1RM stalls around 137-141 kg; RDL dropped after week 3,
  // calf raises dropped after week 2.
  'Squat': [[105,6],[110,5],[112.5,6],[117.5,5],null,null,[120,5],null,null,[117.5,6],null,[120,5]],
  'Leg Press': [[180,10],[190,10],[200,9],[210,9],null,null,[220,8],null,null,[230,8],null,[240,8]],
  'Romanian Deadlift': [[80,8],[85,8],[90,7],[92.5,7],null,null,null,null,null,null,null,null],
  'Standing Calf Raise': [[60,12],[65,12],[70,11],null,null,null,null,null,null,null,null,null],
};

const SET_COUNTS = {
  'Bench Press': 4, 'Overhead Press': 3, 'Incline DB Press': 3,
  'Lateral Raise': 3, 'Triceps Pushdown': 3,
  'Deadlift': 3, 'Barbell Row': 3, 'Lat Pulldown': 3, 'Bicep Curl': 3,
  'Squat': 4, 'Leg Press': 3, 'Romanian Deadlift': 3, 'Standing Calf Raise': 3,
};

const DAYS = [
  { offset: 0, title: 'Push Day',
    exercises: ['Bench Press', 'Overhead Press', 'Incline DB Press', 'Lateral Raise', 'Triceps Pushdown'] },
  { offset: 2, title: 'Pull Day',
    exercises: ['Deadlift', 'Barbell Row', 'Lat Pulldown', 'Bicep Curl'] },
  { offset: 4, title: 'Leg Day',
    exercises: ['Squat', 'Leg Press', 'Romanian Deadlift', 'Standing Calf Raise'] },
];

function buildSets(title, [weight, reps]) {
  const count = SET_COUNTS[title] || 3;
  const sets = [{ weight_kg: weight, reps, type: 'normal' }];
  for (let i = 1; i < count; i++) {
    // Back-off sets: ~90% load, a couple more reps. Deterministic.
    const backoff = Math.round((weight * 0.9) / 2.5) * 2.5;
    sets.push({ weight_kg: backoff, reps: reps + 2, type: 'normal' });
  }
  return sets;
}

export function demoWorkouts() {
  const workouts = [];
  const firstMonday = Date.UTC(2026, 8, 21, 17, 30); // Mon 2026-09-21 17:30 UTC
  for (let week = 0; week < 12; week++) {
    for (const day of DAYS) {
      const entries = day.exercises
        .filter((title) => TOP_SETS[title][week])
        .map((title) => ({
          title,
          exercise_template_id: `demo-${title.toLowerCase().replaceAll(' ', '-')}`,
          sets: buildSets(title, TOP_SETS[title][week]),
        }));
      if (!entries.length) continue; // skipped Friday -> no workout at all
      const start = new Date(firstMonday + (week * 7 + day.offset) * 86400000);
      workouts.push({
        id: `demo-workout-${week}-${day.offset}`,
        title: day.title,
        start_time: start.toISOString(),
        end_time: new Date(start.getTime() + 65 * 60000).toISOString(),
        exercises: entries,
      });
    }
  }
  return workouts;
}

/** Adapter interface shared with the future Hevy adapter. */
export const demoAdapter = {
  name: 'demo',
  async getWorkouts() { return demoWorkouts(); },
  catalog: CATALOG,
  referenceDate: DEMO_REFERENCE_DATE,
};
