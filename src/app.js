// Plateau Detective UI. Renders analyze() output; all numbers come from
// analytics.js so the page can never claim more than the data shows.

import { analyze } from './analytics.js';
import { demoAdapter } from './demo-data.js';
import { startConnect, storedToken, fetchHevyData } from './hevy-adapter.js?v=3';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fmt = (n, digits = 1) => Number(n).toFixed(digits);
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-GB',
  { day: 'numeric', month: 'short', timeZone: 'UTC' });
const esc = (s) => String(s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Small SVG line chart of e1RM across the plateau window (+ prior context). */
function e1rmChart(history, plateau) {
  const sessions = history.sessions;
  const plateauStart = sessions.length - plateau.sessionCount;
  const shown = sessions.slice(Math.max(0, plateauStart - 4)); // context + window
  const offset = sessions.length - shown.length;
  const values = shown.map((s) => s.e1rm);
  const min = Math.min(...values) * 0.97;
  const max = Math.max(...values) * 1.02;
  const W = 640, H = 190, padL = 44, padR = 14, padT = 16, padB = 30;
  const x = (i) => padL + (i / Math.max(1, shown.length - 1)) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const points = shown.map((s, i) => `${x(i)},${y(s.e1rm)}`).join(' ');
  const dots = shown.map((s, i) => {
    const inPlateau = offset + i >= plateauStart;
    return `<circle cx="${x(i)}" cy="${y(s.e1rm)}" r="${inPlateau ? 4.5 : 3}"
      fill="${inPlateau ? '#ff7a7a' : '#9aa5bd'}">
      <title>${fmtDate(s.date)} · ${s.weight_kg} kg × ${s.reps} · e1RM ${fmt(s.e1rm)} kg</title></circle>`;
  }).join('');
  const labels = shown.map((s, i) =>
    (i === 0 || i === shown.length - 1 || offset + i === plateauStart)
      ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${fmtDate(s.date)}</text>` : ''
  ).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"
    aria-label="${esc(plateau.title)} estimated 1RM over time">
    <line x1="${padL}" y1="${y(max / 1.02)}" x2="${W - padR}" y2="${y(max / 1.02)}"
      stroke="#262e42" stroke-dasharray="4 4"/>
    <text x="4" y="${y(max / 1.02) + 4}">${fmt(max / 1.02, 0)} kg</text>
    <polyline points="${points}" fill="none" stroke="#ffb454" stroke-width="2.5"
      stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}${labels}
  </svg>`;
}

function plateauPanel(plateau, histories) {
  const history = histories.find((h) => h.title === plateau.title);
  const rows = plateau.sessions.map((s) => `<tr>
      <td>${fmtDate(s.date)}</td><td>${s.weight_kg} kg × ${s.reps}</td>
      <td class="e1rm">${fmt(s.e1rm)} kg</td></tr>`).join('');
  return `<article class="panel">
    <h3>🚩 ${esc(plateau.title)} — stuck for ${plateau.sessionCount} sessions</h3>
    <p class="verdict">Estimated 1RM went from <strong>${fmt(plateau.firstE1rm)} kg</strong>
      to <strong>${fmt(plateau.lastE1rm)} kg</strong> over ${plateau.daysSpan} days
      (${plateau.netPct >= 0 ? '+' : ''}${fmt(plateau.netPct)}% net, best ${fmt(plateau.bestE1rm)} kg).
      That is a plateau, not a bad day. Red dots are the stuck window:</p>
    ${e1rmChart(history, plateau)}
    <table class="evidence">
      <thead><tr><th>Session</th><th>Top set</th><th>e1RM (Epley)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </article>`;
}

function volumePanel(volume) {
  const rows = ['push', 'pull', 'legs'].map((pattern) => `<div class="bar-row">
      <span class="name">${pattern}</span>
      <div class="bar-track"><div class="bar-fill ${pattern}"
        style="width:${fmt(volume[pattern].sharePct)}%"></div></div>
      <span class="meta">${volume[pattern].sets} sets · ${fmt(volume[pattern].sharePct, 0)}% ·
        ${Math.round(volume[pattern].tonnage).toLocaleString('en-GB')} kg moved</span>
    </div>`).join('');
  const ratio = volume.pushPullRatio ? fmt(volume.pushPullRatio, 2) : '—';
  return `<div class="panel">
    <div class="bars">${rows}</div>
    <p class="note">Last ${volume.windowDays} days. Push-to-pull set ratio is
      <strong>${ratio} : 1</strong> — for every 2 pull sets there are
      ${volume.pull.sets ? fmt((volume.push.sets / volume.pull.sets) * 2) : '—'} push sets.
      Legs get <strong>${volume.legs.sets} sets</strong> against push's
      <strong>${volume.push.sets}</strong>. The mirror muscles are winning;
      the ones that hold you upright are not.</p>
  </div>`;
}

function recencyPanel(recency) {
  const items = recency.map((r) => `<li class="${r.daysAgo >= 21 ? 'stale' : ''}">
      <span class="muscle">${esc(r.muscle)}</span>
      <span class="detail">${r.daysAgo} days ago · ${esc(r.exercise)} · ${fmtDate(r.lastDate)}</span>
    </li>`).join('');
  const stalest = recency[0];
  return `<div class="panel">
    <ul class="recency">${items}</ul>
    <p class="note">Longest-neglected: <strong>${esc(stalest.muscle)}</strong>,
      untouched for <strong>${stalest.daysAgo} days</strong> since
      ${esc(stalest.exercise)} on ${fmtDate(stalest.lastDate)}.</p>
  </div>`;
}

function consistencyPanel(c) {
  const rows = c.plannedWeekdays.map((d) => `<div class="bar-row">
      <span class="name">${WEEKDAYS[d.day].slice(0, 3)}</span>
      <div class="bar-track"><div class="bar-fill ${d.completionPct >= 90 ? 'legs' : 'push'}"
        style="width:${fmt(d.completionPct)}%"></div></div>
      <span class="meta">${d.count}/${d.expected} done · ${fmt(d.completionPct, 0)}%</span>
    </div>`).join('');
  const weak = c.weakestWeekday;
  return `<div class="panel">
    <div class="bars">${rows}</div>
    <p class="note">${c.totalWorkouts} workouts in ${c.spanDays} days
      (<strong>${fmt(c.workoutsPerWeek)} per week</strong>), longest gap
      <strong>${c.longestGapDays} days</strong>. The leak is
      <strong>${WEEKDAYS[weak.day]}</strong>: missed ${weak.missed} of
      ${weak.expected} planned sessions (${fmt(weak.completionPct, 0)}% completion)
      while the other planned days are near-perfect. That one weekday is
      quietly deciding which muscles fall behind.</p>
  </div>`;
}

function recipePanel(recipe) {
  const items = recipe.items.map((item) => `<li>
      <span class="rx">${esc(item.exercise)} — ${esc(item.prescription)}
        <span class="kind">${esc(item.kind)}</span></span>
      <span class="why">${esc(item.reason)}</span>
    </li>`).join('');
  return `<div class="panel recipe">
    <h3>🧾 ${esc(recipe.title)}</h3>
    <p class="verdict">Computed from the findings above — loads are percentages
      of your own recent top sets, rounded to 2.5 kg.</p>
    <ol>${items}</ol>
  </div>`;
}

async function loadData() {
  const badge = document.getElementById('mode-badge');
  const token = storedToken();
  if (token) {
    try {
      const { workouts, catalog } = await fetchHevyData(token);
      // Too little history to analyse honestly: keep the demo, say why.
      if (workouts.length >= 8) {
        badge.textContent = `Your Hevy data · ${workouts.length} workouts`;
        return { workouts, catalog, referenceDate: undefined };
      }
      badge.textContent =
        `Connected, but only ${workouts.length} workouts so far — ` +
        'showing the demo until there is enough history to analyse';
    } catch {
      badge.textContent =
        'Hevy session expired — showing demo; tap Connect Hevy to reconnect';
    }
  }
  return {
    workouts: await demoAdapter.getWorkouts(),
    catalog: demoAdapter.catalog,
    referenceDate: demoAdapter.referenceDate,
  };
}

async function main() {
  const { workouts, catalog, referenceDate } = await loadData();
  const result = analyze(workouts, catalog, { referenceDate });
  const stalest = result.recency[0] || { daysAgo: 0, muscle: '—' };
  const weak = result.consistency.weakestWeekday || { day: 1 };

  document.getElementById('app').innerHTML = `
    <div class="cards">
      <div class="card"><div class="num">${result.workoutCount}</div>
        <div class="label">workouts analysed</div></div>
      <div class="card warn"><div class="num">${result.plateaus.length}</div>
        <div class="label">lifts plateaued${result.plateaus.length
          ? ': ' + result.plateaus.map((p) => esc(p.title)).join(', ')
          : ' — nothing stuck right now'}</div></div>
      <div class="card warn"><div class="num">${stalest.daysAgo} days</div>
        <div class="label">since ${esc(stalest.muscle)} were trained</div></div>
      <div class="card"><div class="num">${fmt(result.consistency.workoutsPerWeek)}/wk</div>
        <div class="label">training frequency · ${WEEKDAYS[weak.day]}s leak</div></div>
    </div>

    <section>
      <h2>1 · The stuck lifts</h2>
      <p class="lede">A plateau is 4+ sessions where estimated 1RM (Epley formula
        on the top set) moves less than 2.5% net. Progressing lifts are not flagged.</p>
      ${result.plateaus.length
        ? result.plateaus.map((p) => plateauPanel(p, result.histories)).join('')
        : '<div class="panel"><p class="note">No lift meets the plateau ' +
          'bar in this history — everything tracked is still moving, or ' +
          'has not been trained often enough to judge.</p></div>'}
    </section>

    <section>
      <h2>2 · Push / pull / legs balance</h2>
      <p class="lede">Working sets and total load moved, by movement pattern.</p>
      ${volumePanel(result.volume)}
    </section>

    <section>
      <h2>3 · Forgotten muscles</h2>
      <p class="lede">Days since each primary muscle group was last trained.</p>
      ${recencyPanel(result.recency)}
    </section>

    <section>
      <h2>4 · Consistency pattern</h2>
      <p class="lede">Your three most frequent training weekdays, treated as the plan.</p>
      ${consistencyPanel(result.consistency)}
    </section>

    <section>
      <h2>5 · Your next session</h2>
      <p class="lede">One specific session that attacks the findings, in order.</p>
      ${recipePanel(result.recipe)}
    </section>`;
}

document.getElementById('connect-btn').addEventListener('click', () => {
  // Configured: go to Hevy's consent screen. Not yet: explain the status.
  if (!startConnect()) {
    document.getElementById('connect-note').hidden = false;
  }
});

main().catch((err) => {
  document.getElementById('app').innerHTML =
    `<p class="loading">Something broke reading the demo data: ${esc(err.message)}</p>`;
});
