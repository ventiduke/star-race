import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/sim/rng';
import { AUGMENTS } from '../../src/arena/sim/augments';
import { starsOf } from '../../src/arena/sim/build';
import { STYLES, type Style } from '../../src/arena/sim/bots';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import {
  benchUsed,
  builtOf,
  buy,
  buyBench,
  buyXp,
  costOf,
  fit,
  gain,
  gainXp,
  landsOn,
  newGarage,
  reroll,
  sell,
  sellBench,
  sellLoose,
  stow,
  takeAugment,
  unlockBench,
  unlockSlot,
  waitingOf,
  whyNot,
  worthOf,
  xpNeeded,
  type Garage,
} from '../../src/arena/sim/garage';
import { PARTS } from '../../src/arena/sim/parts';
import {
  activeRacers,
  chooseAugment,
  dashDue,
  endStage,
  newDash,
  newSeason,
  playRound,
  playerOf,
  standings,
  type RoundResult,
  type Season,
} from '../../src/arena/sim/season';
import {
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  CUT_AFTER,
  CUT_COUNT,
  FIELD,
  FINAL_WEIGHT,
  KIT,
  MOST_SLOTS,
  PACING_LAPS,
  POINTS,
  RACE_LIMIT,
  ROUNDS,
  SHOP_SIZE,
  STAGE_END,
  XP_COST,
  START_SLOTS,
  TICK_HZ,
} from '../../src/arena/sim/tuning';

/**
 * The rest of the arena suite is examples: this garage, that button, what
 * should happen. These are the things that must be true whatever is pressed
 * and whoever is racing — checked over random walks through the garage and
 * over whole seasons, so that the next change to the economy is tried against
 * thousands of states nobody thought to write down. A walk like these found
 * the level with nothing left to unlock in the first second it was run.
 */

/** Everything that must be true of a garage, whatever was done to get it. Returns what is wrong, or nothing. */
function wrongWith(garage: Garage): string[] {
  const wrong: string[] = [];
  const say = (ok: boolean, what: string): void => {
    if (!ok) wrong.push(what);
  };
  const mods = [...garage.parts, ...garage.bench];
  const locked = MOST_SLOTS - garage.slots + (BENCH_MOST - garage.benchSlots);

  say(Number.isInteger(garage.credits) && garage.credits >= 0, `credits are a whole number, not below nothing (${garage.credits})`);
  say(garage.slots >= START_SLOTS && garage.slots <= MOST_SLOTS, `slots within what a ship can have (${garage.slots})`);
  say(garage.benchSlots >= BENCH_START && garage.benchSlots <= BENCH_MOST, `bench within what it can be (${garage.benchSlots})`);
  say(garage.parts.length <= garage.slots, 'no more mods fitted than slots');
  say(benchUsed(garage) <= garage.benchSlots, 'no more on the bench than it holds');
  say(new Set(mods.map((mod) => mod.id)).size === mods.length, 'no mod built twice');
  say(mods.every((mod) => (COPIES_FOR as readonly number[]).includes(mod.copies)), 'every mod is whole stars');
  say(PARTS.every((part) => waitingOf(garage, part.id) < KIT), 'three spares never left waiting: the third is the star');
  // A spare is a spare of something: of a mod the racer has, and one with a star still to earn.
  say(garage.loose.every((id) => builtOf(garage, id) !== undefined), 'no spare without its mod');
  say(garage.loose.every((id) => (builtOf(garage, id)?.copies ?? 0) < COPIES_FOR[2]), 'no spare waiting on a mod with every star');
  // Alike together: once a part's run on the bench ends, it does not start again.
  say(
    garage.loose.every((id, i) => i === 0 || garage.loose[i - 1] === id || !garage.loose.slice(0, i - 1).includes(id)),
    'spares alike stand together',
  );
  say(garage.shop.length === SHOP_SIZE, 'a window of five');
  say(garage.unlocks >= 0 && garage.unlocks <= locked, `no level with nothing to unlock (${garage.unlocks} waiting, ${locked} locked)`);
  const need = xpNeeded(garage);
  say(need === undefined ? garage.xp === 0 : garage.xp >= 0 && garage.xp < need, `experience short of the next level, and none when there is none to earn (${garage.xp} of ${need})`);
  say(garage.freeRolls >= 0 && garage.level >= 0 && garage.rolls >= 1 && garage.sims >= 0, 'counters count up from nothing');
  say(new Set(garage.augments).size === garage.augments.length, 'no augment held twice');
  return wrong;
}

describe('a garage, whatever is pressed', () => {
  const WALKS = 150;
  const STEPS = 300;

  /** One random walk: every action there is, in any order, with a little given now and then as a season would. */
  function walk(seed: number, check: (garage: Garage, before: Garage, free: boolean, step: number) => void): Garage {
    const rng = makeRng(seed * 977);
    const pick = (n: number): number => Math.floor(rng.unitInterval() * n);
    // Sixty credits when experience was four for four: as much experience to buy, whatever it costs.
    let garage: Garage = { ...newGarage(seed), credits: 15 * XP_COST };
    for (let step = 0; step < STEPS; step += 1) {
      const before = garage;
      const act = pick(14);
      let free = false;
      if (act <= 3) garage = buy(garage, pick(SHOP_SIZE));
      else if (act === 4) garage = reroll(garage, seed);
      else if (act === 5) garage = sell(garage, pick(MOST_SLOTS));
      else if (act === 6) garage = sellBench(garage, pick(BENCH_MOST));
      else if (act === 7) garage = sellLoose(garage, pick(BENCH_MOST));
      else if (act === 8) garage = stow(garage, pick(MOST_SLOTS));
      else if (act === 9) garage = fit(garage, pick(BENCH_MOST), rng.unitInterval() < 0.5 ? pick(MOST_SLOTS) : undefined);
      else if (act === 10) garage = buyXp(garage);
      else if (act === 11) garage = rng.unitInterval() < 0.5 ? unlockSlot(garage) : unlockBench(garage);
      else if (act === 12) garage = buyBench(garage);
      else {
        // What a season hands over: a mod won, an augment, a race's experience, a race's pay and a fresh shop.
        free = true;
        const gift = pick(4);
        if (gift === 0) garage = gain(garage, (PARTS[pick(PARTS.length)] as (typeof PARTS)[number]).id);
        else if (gift === 1) garage = takeAugment(garage, (AUGMENTS[pick(AUGMENTS.length)] as (typeof AUGMENTS)[number]).id);
        else if (gift === 2) garage = gainXp(garage, 2);
        // A race's pay, counted in experience bought: six credits when experience was four, and as much more as it costs.
        else garage = { ...reroll(garage, seed, true), credits: garage.credits + 2 + XP_COST };
      }
      check(garage, before, free, step);
    }
    return garage;
  }

  it(`keeps every invariant over ${WALKS * STEPS} random actions`, () => {
    let reached = 0;
    for (let seed = 1; seed <= WALKS; seed += 1) {
      const end = walk(seed, (garage, _before, _free, step) => {
        const wrong = wrongWith(garage);
        if (wrong.length > 0) throw new Error(`walk ${seed}, step ${step}: ${wrong.join('; ')}`);
      });
      if (end.slots === MOST_SLOTS && end.benchSlots === BENCH_MOST) reached += 1;
    }
    // The walks get somewhere: many of them unlock everything there is, which is where the edges are.
    expect(reached).toBeGreaterThan(WALKS / 4);
  });

  it('never makes money by trading: what a garage is worth only goes up when it is given something', () => {
    for (let seed = 1; seed <= WALKS; seed += 1) {
      walk(seed, (garage, before, free, step) => {
        if (!free && worthOf(garage) > worthOf(before)) {
          throw new Error(`walk ${seed}, step ${step}: worth ${worthOf(before)} -> ${worthOf(garage)} with nothing given`);
        }
      });
    }
  });

  it('puts every copy bought where the rule says: a new mod fits at once, a spare waits, the third is the star', () => {
    const seen = { ship: 0, bench: 0, wait: 0, star: 0, refused: 0 };
    const starsIn = (g: Garage): number => [...g.parts, ...g.bench].reduce((sum, mod) => sum + starsOf(mod.copies), 0);
    for (let seed = 1; seed <= WALKS; seed += 1) {
      walk(seed, (garage, _before, _free, step) => {
        // Every other step: with thirty-six parts a star is rarer than it was with twenty-four, and every way has to be met.
        if (step % 2 !== 0) return;
        garage.shop.forEach((id, offer) => {
          if (id === null) return;
          const lands = landsOn(garage, id);
          const no = whyNot(garage, offer);
          const after = buy(garage, offer);
          const at = `walk ${seed}, step ${step}, ${id}`;
          const owned = builtOf(garage, id);
          if (no !== undefined) {
            seen.refused += 1;
            if (after !== garage) throw new Error(`${at}: refused (${no}) and something changed`);
            // No room is said exactly when there is nowhere for it, and for nothing else.
            const full = owned !== undefined && owned.copies >= COPIES_FOR[2];
            if ((no === 'Bench is full') !== (costOf(id) <= garage.credits && !full && lands === undefined)) {
              throw new Error(`${at}: said "${no}" and would land on ${String(lands)}`);
            }
            return;
          }
          if (lands === undefined) throw new Error(`${at}: bought with nowhere to go`);
          seen[lands] += 1;
          if (after.credits !== garage.credits - costOf(id)) throw new Error(`${at}: paid ${garage.credits - after.credits}`);
          const spares = waitingOf(after, id) - waitingOf(garage, id);
          const used = benchUsed(after) - benchUsed(garage);
          const stars = starsIn(after) - starsIn(garage);
          const fitted = after.parts.length - garage.parts.length;
          const ok =
            lands === 'ship'
              ? owned === undefined && garage.parts.length < garage.slots && fitted === 1 && used === 0 && after.parts[after.parts.length - 1]?.id === id && after.parts[after.parts.length - 1]?.copies === 1
              : lands === 'bench'
                ? owned === undefined && garage.parts.length === garage.slots && fitted === 0 && used === 1 && builtOf(after, id)?.copies === 1
                : lands === 'wait'
                  ? owned !== undefined && fitted === 0 && spares === 1 && used === 1 && stars === 0
                  : owned !== undefined && fitted === 0 && waitingOf(garage, id) === KIT - 1 && waitingOf(after, id) === 0 && used === -(KIT - 1) && stars === 1;
          if (!ok) throw new Error(`${at}: landed on ${lands} and the garage does not say so`);
          if (wrongWith(after).length > 0) throw new Error(`${at}: ${wrongWith(after).join('; ')}`);
        });
      });
    }
    // Every way a copy can land was met, many times over, and so was every refusal.
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(50);
  });

  it('is never dealt a copy of a mod with three stars', () => {
    let deals = 0;
    for (let seed = 1; seed <= WALKS; seed += 1) {
      walk(seed, (garage, before, _free, step) => {
        if (garage.rolls === before.rolls) return;
        deals += 1;
        for (const id of garage.shop) {
          if (id !== null && (builtOf(garage, id)?.copies ?? 0) >= COPIES_FOR[2]) {
            throw new Error(`walk ${seed}, step ${step}: dealt ${id}, which has three stars`);
          }
        }
      });
    }
    expect(deals).toBeGreaterThan(WALKS);
  });

  it('is the same walk for the same seed', () => {
    for (const seed of [1, 37, 149]) expect(walk(seed, () => undefined)).toEqual(walk(seed, () => undefined));
  });
});

describe('a whole season, whoever is in the seat', () => {
  /** How many racers are still in once `round` races have been run. */
  const stillIn = (round: number): number => FIELD - CUT_COUNT * CUT_AFTER.filter((cut) => cut <= round).length;

  /** Everything that must be true of one round, given the season it was run from. */
  function checkRound(before: Season, result: RoundResult, tag: string): void {
    const after = result.season;
    const say = (ok: boolean, what: string): void => {
      if (!ok) throw new Error(`${tag}: ${what}`);
    };

    for (const racer of after.racers) {
      const wrong = wrongWith(racer.garage);
      say(wrong.length === 0, `${racer.id}: ${wrong.join('; ')}`);
      const was = before.racers.find((r) => r.id === racer.id);
      say(was !== undefined, `${racer.id} was not in the season before`);
      if (was === undefined) continue;
      // Out is out: a racer the cut took is never touched again, and never comes back.
      if (was.out) say(racer === was || JSON.stringify(racer) === JSON.stringify(was), `${racer.id} is out and changed`);
      say(racer.points >= was.points, `${racer.id} lost points`);
      say(racer.garage.slots >= was.garage.slots && racer.garage.benchSlots >= was.garage.benchSlots, `${racer.id}'s ship shrank`);
      say(racer.garage.level >= was.garage.level, `${racer.id} lost a level`);
      say(racer.garage.augments.length >= was.garage.augments.length, `${racer.id} lost an augment`);
    }

    // The race itself: everybody finishes, inside the limit, in an order that is everybody once.
    const { race, entrants } = result;
    say(race.reports.length === entrants.length, 'a report for every ship');
    say(race.reports.every((report) => report.finished), 'every ship finished');
    say(race.ticks < RACE_LIMIT * TICK_HZ, `the race ran to the limit (${race.ticks} ticks)`);
    say([...race.order].sort((a, b) => a - b).every((ship, i) => ship === i), 'the order is every ship once');
    say(
      race.reports.every((report) => report.place === race.order.indexOf(report.ship) + 1),
      'every place is where the order says',
    );
    for (const payout of result.payouts) {
      say(payout.lines.reduce((sum, line) => sum + line.amount, 0) === payout.total, 'a payout is its lines');
      say(payout.total >= 0, 'nobody is paid less than nothing');
    }

    if (result.pacing !== undefined || result.solo !== undefined) {
      say(result.scored.every((points) => points === 0), 'a pacing lap or a solo run scores nothing');
      say(result.cuts.length === 0, 'a pacing lap or a solo run cuts nobody');
      say(after.round === before.round, 'a pacing lap or a solo run is not a race');
      return;
    }

    // A race: the points there are for a field that size, each given once; and the cut, exactly where it falls.
    const weight = result.round === ROUNDS - 1 ? FINAL_WEIGHT : 1;
    const given = [...result.scored].sort((a, b) => b - a);
    say(given.every((points, i) => points === (POINTS[i] ?? 0) * weight), `points given: ${given.join()}`);
    say(after.round === result.round + 1, 'a race moves the season on by one');
    say(entrants.length === stillIn(result.round), `${entrants.length} raced in round ${result.round + 1}`);
    const cutNow = (CUT_AFTER as readonly number[]).includes(result.round + 1);
    say(result.cuts.length === (cutNow ? CUT_COUNT : 0), `${result.cuts.length} cut after race ${result.round + 1}`);
    say(activeRacers(after).length === stillIn(after.round), `${activeRacers(after).length} still in after race ${after.round}`);
  }

  /** A season nobody is watching: a style in the seat, every dash flown by autopilots. */
  function playBot(seed: number, style: Style): { season: Season; rounds: number } {
    let season = newSeason(seed, style);
    let rounds = 0;
    while (!season.over) {
      const result = playRound(season, undefined, false, { film: false });
      checkRound(season, result, `seed ${seed}, ${style}, step ${rounds + 1}`);
      if (result.dash !== undefined) {
        // Everybody comes away with something, and nobody with what somebody else has. Most take the reward
        // they set off for; a rival that raced another for one and lost has a leftover, and that is the exception.
        const due = activeRacers(result.season).length;
        if (result.dash.takes.length !== due) throw new Error(`seed ${seed}: ${result.dash.takes.length} takes for ${due} racers`);
        const leaves = result.dash.takes.map((take) => take.leaf);
        if (new Set(leaves).size !== leaves.length) throw new Error(`seed ${seed}: a reward was taken twice`);
        const missed = result.dash.takes.filter((take) => take.leftover === true);
        if (missed.length * 2 > due) throw new Error(`seed ${seed}: ${missed.length} of ${due} autopilots missed their reward`);
      }
      season = result.season;
      rounds += 1;
      if (rounds > 60) throw new Error(`seed ${seed}: the season does not end`);
    }
    return { season, rounds };
  }

  // Every other style in the seat: all nine rivals are in every season whoever sits there.
  const SEATS = (Object.keys(STYLES) as Style[]).filter((_, i) => i % 2 === 0);

  it('keeps every invariant, round by round, with one style after another in the seat', () => {
    expect(SEATS.length).toBeGreaterThanOrEqual(5);
    SEATS.forEach((style, i) => {
      const { season, rounds } = playBot(4001 + i * 101, style);
      // Three pacing laps, sixteen races, and a solo run in each of the four stages.
      expect(rounds).toBe(PACING_LAPS + ROUNDS + STAGE_END.length + 1);
      expect(season.round).toBe(ROUNDS);
      expect(season.solos).toBe(STAGE_END.length + 1);
      expect(activeRacers(season)).toHaveLength(stillIn(ROUNDS));
      // Somebody won it, and they were still in.
      expect(standings(season)[0]?.out).toBe(false);
      for (const racer of season.racers) {
        expect(racer.places.length).toBeLessThanOrEqual(ROUNDS);
        if (!racer.out) expect(racer.places).toHaveLength(ROUNDS);
      }
    });
  });

  it('waits on a person for their dash and their augment, loses nothing they were owed, and ends when they are cut', () => {
    for (const seed of [5, 23]) {
      let season = newSeason(seed);
      let dashes = 0;
      let offers = 0;
      for (let step = 0; !season.over; step += 1) {
        if (step > 60) throw new Error(`seed ${seed}: the season does not end`);
        const result = playRound(season, undefined, true, { film: false });
        checkRound(season, result, `seed ${seed}, a person, step ${step + 1}`);
        season = result.season;
        if (dashDue(season)) {
          dashes += 1;
          // Held: nothing has been handed over, and nobody has been offered anything yet.
          expect(result.dash).toBeUndefined();
          expect(season.offer).toBeUndefined();
          const ended = endStage(season, takesOf(finishDash(newDash(season))));
          expect(ended.takes).toHaveLength(activeRacers(season).length);
          season = ended.season;
          expect(dashDue(season)).toBe(false);
          // The offer is the person's, and waits.
          expect(season.offer).toHaveLength(3);
          const had = playerOf(season).garage.augments.length;
          offers += 1;
          season = chooseAugment(season, (season.offer as readonly string[])[0] as string);
          expect(season.offer).toBeUndefined();
          expect(playerOf(season).garage.augments).toHaveLength(had + 1);
        }
      }
      // A bare hull is last by race eight: the first stage's dash was flown, and its augment taken, before the cut.
      expect(playerOf(season).out).toBe(true);
      expect(dashes).toBe(1);
      expect(offers).toBe(1);
      expect(season.round).toBe(Math.min(...CUT_AFTER));
    }
  });

  it('is the same season, round for round, when it is played again', () => {
    const rounds = (): string[] => {
      const out: string[] = [];
      let season = newSeason(808, 'engineer');
      while (!season.over) {
        const result = playRound(season, undefined, false, { film: false });
        out.push(JSON.stringify([result.race.order, result.race.ticks, result.scored, result.cuts, result.season.racers]));
        season = result.season;
      }
      return out;
    };
    expect(rounds()).toEqual(rounds());
  });
});
