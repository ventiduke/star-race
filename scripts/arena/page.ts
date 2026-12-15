/**
 * The balance page: the baseline as tables a person can read on a phone.
 * `public/design/balance.html`, served at `/star-race/design/balance.html`.
 *
 * Rendered from `balance/baseline.json` and nothing else — no clock, no
 * commit — so the page is a pure function of the baseline, and
 * `tests/arena/tools.test.ts` fails when the two are committed out of step.
 * Static: no script, no font to fetch, nothing from anywhere else.
 */

import { CUT_AFTER, FIELD } from '../../src/arena/sim/tuning';
import type { Baseline } from './baseline';
import { missing, num, pct, type Est } from './stats';

const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pmHtml = (est: Est, digits = 2, percent = false): string => {
  if (missing(est.mean)) return '—';
  const mean = percent ? pct(est.mean, digits) : num(est.mean, digits);
  const se = missing(est.se) ? '?' : percent ? (100 * est.se).toFixed(Math.max(1, digits)) : est.se.toFixed(digits);
  return `${mean} <small>±${se}</small>`;
};

/** A table that scrolls sideways inside itself, its first column held in place. */
function tbl(head: readonly string[], rows: readonly (readonly string[])[], note = ''): string {
  return `<div class="scroll"><table>
<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>
${rows.map((row) => `<tr>${row.map((cell, c) => (c === 0 ? `<th scope="row">${cell}</th>` : `<td>${cell}</td>`)).join('')}</tr>`).join('\n')}
</tbody></table></div>${note === '' ? '' : `\n<p class="note">${note}</p>`}`;
}

/** A bar as long as `x` is of `most`, with the number beside it. */
const bar = (x: number, most: number, text: string): string =>
  `<span class="bar"><i style="width:${missing(x) || most <= 0 ? 0 : Math.max(0, Math.min(100, (100 * x) / most)).toFixed(0)}%"></i></span> ${text}`;

/** A cell shaded by how far a share is from even: green above a half, red below. */
function heat(x: number | undefined): string {
  if (x === undefined || missing(x)) return '·';
  const far = Math.min(1, Math.abs(x - 0.5) * 2);
  const colour = x >= 0.5 ? `rgba(63,185,128,${(far * 0.7).toFixed(2)})` : `rgba(235,95,95,${(far * 0.7).toFixed(2)})`;
  return `<span class="heat" style="background:${colour}">${pct(x)}</span>`;
}

const STYLE = `
:root { color-scheme: dark; --bg:#0d1730; --panel:#14213f; --rule:#2a3a63; --text:#e8edf7; --dim:#9fb0d0; --good:#3fb980; --bad:#eb5f5f; --bar:#5b8cff; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
main { max-width: 1100px; margin: 0 auto; }
h1 { font-size: 26px; margin: 0 0 4px; } h2 { font-size: 20px; margin: 36px 0 6px; border-top:1px solid var(--rule); padding-top:20px; }
p { margin: 6px 0 12px; } .lede { color: var(--dim); } .note { color: var(--dim); font-size: 14px; }
.cards { display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:10px; margin: 16px 0; }
.card { background:var(--panel); border:1px solid var(--rule); border-radius:8px; padding:10px 12px; }
.card b { display:block; font-size:24px; font-variant-numeric: tabular-nums; } .card span { color:var(--dim); font-size:13px; }
.scroll { overflow-x:auto; margin: 8px -16px; padding: 0 16px; -webkit-overflow-scrolling: touch; }
table { border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; white-space: nowrap; }
th, td { padding: 7px 10px; border-bottom: 1px solid var(--rule); text-align: right; }
thead th { color: var(--dim); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; vertical-align: bottom; }
th[scope=row], thead th:first-child { text-align:left; position: sticky; left: 0; background: var(--bg); font-weight: 600; }
td small { color: var(--dim); font-size: 12px; }
th[scope=row] small { display:block; white-space: normal; max-width: 190px; font-weight: 400; color: var(--dim); font-size: 12px; }
.bar { display:inline-block; width:72px; height:8px; background:var(--panel); border-radius:4px; vertical-align: middle; overflow:hidden; }
.bar i { display:block; height:100%; background:var(--bar); }
.heat { display:inline-block; min-width:44px; padding:2px 6px; border-radius:4px; text-align:center; }
.bad { color: var(--bad); } .good { color: var(--good); }
nav { display:flex; flex-wrap:wrap; gap:6px 14px; margin: 10px 0 0; font-size:14px; } a { color:#9cc2ff; }
`;

export function renderPage(b: Baseline): string {
  const c = b.census;
  const h = c.health;
  const parts: string[] = [];
  const casual = b.ladder.find((r) => r.script === 'casual-rerolls');
  const searcher = b.ladder.find((r) => r.script === 'searcher');

  parts.push(`<h1>Arena balance</h1>
<p class="lede">What the balance tools measured, from <code>balance/baseline.json</code>. ${c.seasons} whole seasons with nobody watching
(season i is seed 1000 + 7919·i, from ${c.from}); ± is one standard error. A fair share of titles is ${pct(1 / FIELD)}.
Made by <code>npm run arena:report</code>; checked by <code>npm run arena:check</code>.</p>
<nav><a href="#styles">Styles</a><a href="#versus">Head to head</a><a href="#ladder">How beatable</a><a href="#worth">Worth of a part</a><a href="#sets">Sets</a><a href="#augments">Augments</a><a href="#economy">Race by race</a><a href="#flown">What is flown</a></nav>
<div class="cards">
<div class="card"><b>${num(h.rankSpread)}</b><span>average rank, best style to worst</span></div>
<div class="card"><b>${pct(h.titleSpread)}</b><span>title share, best style to worst</span></div>
<div class="card"><b>${pct(h.firstWinnerTitle.mean)}</b><span>of titles go to the race-1 winner</span></div>
<div class="card"><b>${num(h.unspent.mean, 1)}</b><span>credits the final four end holding</span></div>
${casual === undefined ? '' : `<div class="card"><b>${pct(casual.cut[0]?.mean ?? NaN)}</b><span>of casual players who reroll are cut at race ${CUT_AFTER[0]}</span></div>`}
${searcher === undefined ? '' : `<div class="card"><b>${pct(searcher.titles.mean)}</b><span>of titles to a pace-per-credit shopper</span></div>`}
</div>`);

  parts.push(`<h2 id="styles">The styles</h2>
<p>Nine rivals drawn from twelve each season, and the player's seat (shopped for by "${esc(c.seat)}"), best average finish first. Drawn: the share of seasons a rival flew; the rest of its row is of those seasons.</p>
${tbl(
  ['Style', 'Drawn', 'Titles', 'Final four', ...CUT_AFTER.map((r) => `Cut at ${r}`), 'Avg rank', 'Points', ...c.styles[0]!.stage.map((_, i) => `Stage ${i + 1}`), 'Wrecks', 'Wide', 'Steers', 'Mods', 'Stars', 'Credits left'],
  c.styles.map((s) => [
    esc(s.label), pct(s.flew), pmHtml(s.titles, 0, true), pct(s.finalFour.mean), ...s.cut.map((x) => pct(x.mean)), pmHtml(s.rank), num(s.points.mean, 1),
    ...s.stage.map((p) => num(p, 1)), num(s.wrecks), num(s.wide), pct(s.steering), num(s.mods, 1), num(s.stars, 1), num(s.endCredits, 1),
  ]),
  'Stage columns are points scored in each stage. Wrecks and wide are per race. Steers: races with forks flown with a Nav part fitted.',
)}`);

  parts.push(`<h2 id="versus">Head to head</h2>
<p>How often the row finished the season above the column.</p>
${tbl(
  ['', ...c.styles.map((s) => esc(s.label.replace(' (seat)', '*').slice(0, 10)))],
  c.styles.map((a) => [esc(a.label), ...c.styles.map((x) => (a.id === x.id ? '·' : heat(c.matrix[a.id]?.[x.id])))]),
)}`);

  parts.push(`<h2 id="ladder">How beatable</h2>
<p>A scripted player in the seat, against the nine rivals as they ship. ${b.ladder[0]?.seasons ?? 0} seasons each.</p>
${tbl(
  ['In the seat', 'Titles', 'Final four', ...CUT_AFTER.map((r) => `Cut at ${r}`), 'Avg rank', 'Races flown', 'Credits left', 'Mods', 'Stars'],
  b.ladder.map((r) => [
    `${esc(r.script)}<small>${esc(r.says)}</small>`, pmHtml(r.titles, 0, true), pmHtml(r.finalFour, 0, true),
    ...r.cut.map((x) => pmHtml(x, 0, true)), pmHtml(r.rank), num(r.races.mean, 1), num(r.endCredits.mean, 1), num(r.mods, 1), num(r.stars, 1),
  ]),
)}`);

  if (b.worth !== undefined) {
    const w = b.worth;
    const sorted = [...w.parts].sort((x, y) => (missing(y.per100) ? -Infinity : y.per100) - (missing(x.per100) ? -Infinity : x.per100));
    const most = Math.max(...sorted.map((p) => (missing(p.per100) ? 0 : p.per100)));
    parts.push(`<h2 id="worth">What a part is worth</h2>
<p>One new one-star mod on a real mid-season ship in a full field, against the same ship with an emblem of that faction instead —
so a set it completes is not counted as the part's. ${w.seasons} seasons, each race flown ${w.reps} times a variant, before races ${w.at.map((r) => r + 1).join(', ')}.</p>
${tbl(
  ['Part', 'Tier', 'Credits', 'Places per 100 credits', 'Places a race', 'Seconds a race', 'Ships', '+1 star: places', 'Seconds', 'Ships'],
  sorted.map((p) => [
    esc(p.name), String(p.tier), String(p.cost), bar(p.per100, most, num(p.per100, 1)), pmHtml(p.own.places), pmHtml(p.own.seconds),
    String(p.own.places.n), pmHtml(p.star.places), pmHtml(p.star.seconds), String(p.star.places.n),
  ]),
  'A part is tried only on ships that do not carry it, so the common cheap parts have few ships, and those the weaker ones. A place is a smaller thing late in a season, when four ships are left.',
)}
<h2 id="sets">What a set is worth</h2>
<p>The bonus alone, switched on with emblems, on ships that can use it and ships that cannot (a Forge set with no weapon, a Helix set with no ability).</p>
${tbl(
  ['Step', 'The ship', 'Places a race', 'Seconds a race', 'Ships'],
  w.sets.map((s) => [
    `${esc(s.faction)}, to the ${s.to}-set`, s.usable ? 'can use it' : '<span class="bad">cannot use it</span>',
    pmHtml(s.worth.places), pmHtml(s.worth.seconds), String(s.worth.places.n),
  ]),
)}
<h2 id="augments">What an augment is worth</h2>
<p>Taken against not taken, the same race. Money augments are worth a season, not a race: for those, see how the racers who took them finished.</p>
${tbl(
  ['Augment', 'Places a race', 'Seconds a race', 'Ships', 'Taken a season', "Takers' avg rank"],
  [...w.augments]
    .sort((x, y) => y.worth.seconds.mean - x.worth.seconds.mean)
    .map((a) => {
      const flown = c.augments.find((x) => x.id === a.id);
      return [esc(a.name), pmHtml(a.worth.places), pmHtml(a.worth.seconds), String(a.worth.places.n), num(flown?.taken ?? NaN), num(flown?.rank ?? NaN)];
    }),
)}
${tbl(
  ['Not measured in a race', 'Kind', 'Taken a season', "Takers' avg rank", 'On champions'],
  c.augments.filter((a) => a.kind === 'money' || a.kind === 'emblem').map((a) => [esc(a.name), a.kind, num(a.taken), num(a.rank), pct(a.champion)]),
)}`);
  }

  parts.push(`<h2 id="economy">Race by race</h2>
<p>What a rival holds going into each race, after it has shopped; and the field's pace, as the sim's own estimate of a lap of the bare ring. A "lap" is a pacing lap: the rivals shop before it and do not fly it. Bare is the share of rivals with nothing fitted.</p>
${tbl(
  ['Event', 'Rivals', 'Credits', 'Mods', 'Bare', 'Stars', '3★', 'Slots', 'On the bench', 'Steering', 'Paid after', 'Ring lap', 'Best', 'Worst'],
  c.economy.map((e) => [
    esc(e.event), num(e.ships, 1), num(e.credits, 1), num(e.mods, 1), pct(e.bare ?? NaN), num(e.stars, 1), num(e.three ?? NaN, 1), num(e.slots, 1), num(e.bench, 1),
    pct(e.steering), num(e.paid, 1), num(e.lap), num(e.lapBest), num(e.lapWorst),
  ]),
)}`);

  parts.push(`<h2 id="flown">What is flown</h2>
<p>Of every ship in every race. Place runs from 0 (first) to 1 (last): 0.50 is the field.</p>
${tbl(
  ['Part', 'Tier', 'Carried', 'Of those 3★', 'Place', 'Ships at the end', 'On champions'],
  [...c.parts].sort((x, y) => y.carried - x.carried).map((p) => [
    esc(p.name), String(p.tier), bar(p.carried, 1, pct(p.carried)), pct(p.carried3), num(p.place), num(p.end, 1), pct(p.champion),
  ]),
)}
${tbl(
  ['Set', 'Flown at two', 'Place', 'Flown at four', 'Place', 'Flown at six', 'Place', 'Two or more at the end', 'Four or more at the end', 'Six at the end'],
  c.sets.map((s) => [esc(s.faction), pct(s.two), num(s.twoPlace), pct(s.four), num(s.fourPlace), pct(s.six), num(s.sixPlace), pct(s.endTwo), pct(s.endFour), pct(s.endSix)]),
)}`);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0d1730">
<title>Star Race — arena balance</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${parts.join('\n\n')}
</main>
</body>
</html>
`;
}
