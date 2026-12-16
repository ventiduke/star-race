/**
 * The tools' tables, as text. One place, so that `arena:census` and the
 * census inside `arena:report` cannot say the same thing two ways.
 */

import { FIELD, SEASON_SHAPES, type SeasonLength } from '../../src/arena/sim/tuning';
import type { CensusSummary } from './census';
import type { LadderRow } from './ladder';
import { num, pct, pm, pmPct, table } from './stats';
import type { AugmentSeasonSummary, WorthSummary } from './worth';

/** The cut columns of a season of this length. */
const cutsOf = (length: SeasonLength): string[] => SEASON_SHAPES[length].cutAfter.map((round) => `cut at ${round}`);

export function sayCensus(c: CensusSummary): string {
  const out: string[] = [];
  out.push(
    `A fair share of titles is ${pct(1 / FIELD)}; of the final four, ${pct(4 / FIELD)}. ± is one standard error. ` +
      `drawn: the seasons a rival was one of the nine; the rest of its row is of those.\n`,
  );
  out.push(
    table(
      ['style', 'drawn', 'titles', 'final four', ...cutsOf(c.length), 'avg rank', 'points', 'place', 'wrecks', 'wide', 'steers', 'credits/race', 'credits at end', 'slots', 'mods', 'stars'],
      c.styles.map((s) => [
        s.label, pct(s.flew), pmPct(s.titles), pct(s.finalFour.mean), ...s.cut.map((x) => pct(x.mean)), pm(s.rank), num(s.points.mean, 1),
        num(s.place), num(s.wrecks), num(s.wide), pct(s.steering), num(s.income, 1), num(s.endCredits, 1),
        num(s.slots, 1), num(s.mods, 1), num(s.stars, 1),
      ]),
    ),
  );
  out.push('  place: where it finishes a race, 0 first and 1 last. steers: races with forks flown with a Nav part fitted.');

  out.push('\nwho each is as a ship: the mods of each type on its race-eight grid, and how often it had two of its signature mods fitted by race six');
  out.push(
    table(
      ['style', 'drive', 'aero', 'bulwark', 'arms', 'tech', 'nav', 'signature by race 6'],
      c.styles.map((s) => [s.label, ...s.mix.map((mods) => num(mods, 1)), Number.isNaN(s.signature) ? '—' : pct(s.signature)]),
    ),
  );
  out.push(
    `  identity: the nine rivals have two signature mods fitted by race six ${pct(c.health.identity.signature)} of the time; ` +
      `two rivals' race-eight ships differ by ${num(c.health.identity.distance)} mods when sorted by type.`,
  );

  out.push('\npoints a season, stage by stage');
  out.push(table(['style', ...c.styles[0]!.stage.map((_, i) => `stage ${i + 1}`)], c.styles.map((s) => [s.label, ...s.stage.map((p) => num(p, 1))])));

  out.push('\nhead to head: how often the row finished the season above the column');
  const short = (label: string): string => label.replace(' (seat)', '*').slice(0, 9);
  out.push(
    table(
      ['', ...c.styles.map((s) => short(s.label))],
      c.styles.map((a) => [a.label, ...c.styles.map((b) => (a.id === b.id ? '·' : pct(c.matrix[a.id]?.[b.id] ?? NaN)))]),
    ),
  );

  out.push('\nthe rivals going into each race, after shopping: what a rival holds, on average');
  out.push(
    table(
      ['event', 'rivals', 'credits', 'mods', 'bare', 'stars', '3★', 'slots', 'bench', 'waiting', 'steering', 'paid after', 'ring lap', 'best', 'worst'],
      c.economy.map((e) => [
        e.event, num(e.ships, 1), num(e.credits, 1), num(e.mods, 1), pct(e.bare ?? NaN), num(e.stars, 1), num(e.three ?? NaN, 1), num(e.slots, 1), num(e.bench, 1),
        num(e.loose, 1), pct(e.steering), num(e.paid, 1), num(e.lap), num(e.lapBest), num(e.lapWorst),
      ]),
    ),
  );
  out.push('  lap N: a pacing lap, which the rivals shop before and do not fly. bare: rivals with nothing fitted.');
  out.push('  ring lap: the sim\'s estimate of a lap of the bare ring for each rival\'s ship, in seconds; best and worst in the field.');

  out.push('\nparts: who flew them and how those ships did');
  out.push(
    table(
      ['part', 'tier', 'mod costs', 'carried', 'of those 3★', 'place', 'at the end', 'on champions'],
      c.parts.map((p) => [
        p.name, String(p.tier), String(p.cost), pct(p.carried), pct(p.carried3), num(p.place), num(p.end, 1), pct(p.champion),
      ]),
    ),
  );
  out.push('  carried: of every ship in every race. place: 0 first, 1 last (0.50 is the field). at the end: ships a season, of ten.');

  out.push('\nsets: ship-races flown with each, where those ships finished, and ships holding it at the end');
  out.push(
    table(
      ['faction', 'two-set', 'place', 'four-set', 'place', 'six-set', 'place', 'two+ at end', 'four+ at end', 'six at end'],
      c.sets.map((s) => [s.faction, pct(s.two), num(s.twoPlace), pct(s.four), num(s.fourPlace), pct(s.six), num(s.sixPlace), pct(s.endTwo), pct(s.endFour), pct(s.endSix)]),
    ),
  );

  out.push('\naugments: taken a season (by ten racers), and where the racers who took each finished');
  out.push(
    table(
      ['augment', 'kind', 'taken', 'avg rank', 'on champions'],
      c.augments.map((a) => [a.name, a.kind, num(a.taken), num(a.rank), pct(a.champion)]),
    ),
  );

  const h = c.health;
  out.push(
    `\nhealth: title share best to worst ${pct(h.titleSpread)}; average rank best to worst ${num(h.rankSpread)}; ` +
      `the race-1 winner took the title ${pmPct(h.firstWinnerTitle)}, the leader after stage one ${pmPct(h.stageLeaderTitle)} ` +
      `(${pct(1 / FIELD)} would be no memory at all); the final four end holding ${pm(h.unspent, 1)} credits; ` +
      `a race is won in ${num(h.winnerTime.mean, 1)}s, first to last ${num(h.spread.mean, 1)}s; a dash leaves ${pct(h.dashLeft)} of ships with a leftover.`,
  );
  return out.join('\n');
}

export function sayLadder(rows: readonly LadderRow[], length: SeasonLength = 'full'): string {
  return [
    table(
      ['in the seat', 'titles', 'final four', ...cutsOf(length), 'avg rank', 'points', 'races flown', 'unspent', 'slots', 'mods', 'stars'],
      rows.map((r) => [
        r.script, pmPct(r.titles), pmPct(r.finalFour), ...r.cut.map((x) => pmPct(x)), pm(r.rank), num(r.points.mean, 1),
        num(r.races.mean, 1), num(r.endCredits.mean, 1), num(r.slots, 1), num(r.mods, 1), num(r.stars, 1),
      ]),
    ),
    '',
    'average place in each of the first eight races (of ten ships)',
    table(['in the seat', ...rows[0]!.early.map((_, i) => `r${i + 1}`)], rows.map((r) => [r.script, ...r.early.map((p) => num(p, 1))])),
    '',
    'a race in the seat, on average: wrecks (by a weapon, by debris), weapon hits taken and landed, runs wide, seconds lost to wides and to wrecks, weapons fitted; and a wreck a ship a race in the rest of the field (by a weapon)',
    table(
      ['in the seat', 'wrecks', 'by weapon', 'by debris', 'hits taken', 'hits landed', 'wide', 'lost wide, s', 'lost wrecked, s', 'weapons', 'field wrecks', 'by weapon'],
      rows.filter((r) => r.perRace !== undefined).map((r) => {
        const t = r.perRace!;
        return [
          r.script, pm(t.wrecks), num(t.byWeapon.mean), num(t.byDebris.mean), pm(t.hits, 1), num(t.landed.mean, 1), num(t.wide.mean, 1),
          num(t.wideLost.mean, 1), num(t.wreckLost.mean, 1), num(t.armed.mean, 1), pm(t.fieldWrecks), num(t.fieldByWeapon.mean),
        ];
      }),
    ),
    '',
    ...rows.map((r) => `  ${r.script}: ${r.says}.`),
  ].join('\n');
}

export function sayWorth(w: WorthSummary): string {
  const out: string[] = [];
  const parts = [...w.parts].sort((a, b) => b.per100 - a.per100);
  out.push("a part's own worth: one new one-star mod, in a full field, the set it may complete taken out");
  out.push(
    table(
      ['part', 'tier', 'credits', 'places a race', 'seconds a race', 'places per 100 cr', 'n', '+1 star: places', 'seconds', 'n'],
      parts.map((p) => [
        p.name, String(p.tier), String(p.cost), pm(p.own.places), pm(p.own.seconds), num(p.per100, 1), String(p.own.places.n),
        pm(p.star.places), pm(p.star.seconds), String(p.star.places.n),
      ]),
    ),
  );
  out.push('\na set bonus alone, switched on with emblems');
  out.push(
    table(
      ['step', 'the ship', 'places a race', 'seconds a race', 'n'],
      w.sets.map((s) => [
        `${s.faction}, to the ${s.to}-set`, s.usable ? 'can use it' : 'CANNOT use it', pm(s.worth.places), pm(s.worth.seconds), String(s.worth.places.n),
      ]),
    ),
  );
  out.push('\nan augment that changes the ship (money augments are worth a season, not a race, and are not here)');
  out.push(
    table(
      ['augment', 'places a race', 'seconds a race', 'n'],
      [...w.augments]
        .sort((a, b) => b.worth.seconds.mean - a.worth.seconds.mean)
        .map((a) => [a.name, pm(a.worth.places), pm(a.worth.seconds), String(a.worth.places.n)]),
    ),
  );
  out.push(`\n  ± is one standard error over n ships. Each ship's race was flown ${w.reps} times for every variant, before races ${w.at.map((r) => r + 1).join(', ')}.`);
  return out.join('\n');
}

export function sayAugmentSeasons(w: AugmentSeasonSummary): string {
  const out: string[] = [];
  out.push('an augment over a season: taken at the first offer, against the same season taking nothing then');
  out.push(
    table(
      ['augment', 'kind', 'places a race', 'of the median', 'points a season', 'final rank gained'],
      [...w.augments]
        .sort((a, b) => b.places.mean - a.places.mean)
        .map((a) => [a.name, a.kind, pm(a.places), num(a.places.mean / w.median, 1), pm(a.points), pm(a.rank)]),
    ),
  );
  out.push(
    `\n  places a race: of the races flown after the offer, in a field of ten. Median ${num(w.median, 3)}; the most any is worth is ${num(w.most, 2)} of it. ` +
      `± is one standard error over ${w.seasons} seasons.`,
  );
  return out.join('\n');
}
