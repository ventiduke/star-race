import { describe, expect, it } from 'vitest';
import { setsOf, statsOf, type Owned } from '../../src/arena/sim/build';
import { ARENA } from '../../src/arena/sim/circuit';
import { applyGrant, interestOn, newGarage, payoutFor, type Garage, type RaceFacts } from '../../src/arena/sim/garage';
import { creditsOf } from '../../src/arena/sim/grant';
import { describeText } from '../../src/arena/sim/describe';
import { CLASSES, FACTIONS, PARTS, partById, type Faction } from '../../src/arena/sim/parts';
import { FLAG, runRace, type Entrant, type Race } from '../../src/arena/sim/race';
import { circuitOf, entrantOf, newSeason, playRound, playerOf, withPlayerGarage } from '../../src/arena/sim/season';
import { FACTION_SETS, INTEREST_MOST, INTEREST_PER, MOST_SLOTS, SET_ADDS, SET_SIZES, TEMPO_HIT_KEEP, XP_PER_RACE } from '../../src/arena/sim/tuning';

/**
 * The six factions and the six-piece set (2026-12-15). Each new rule has a test
 * here that fails without it: what Vault and Tempo do in a race and with money,
 * what every six adds on top of its four, and the flags the film carries for
 * the stage and the debrief.
 */

const own = (...ids: string[]): Owned[] => ids.map((id) => ({ id, copies: 1 }));
const ship = (name: string, parts: Owned[], augments: string[] = [], more: Partial<Entrant> = {}): Entrant => ({
  id: name,
  name,
  parts,
  augments,
  ...more,
});
const SEEDS = [3, 17, 101, 2024, 9001, 12, 77, 404];
const flagged = (race: Race, who: number, flag: number): number =>
  race.frames.reduce((n, frame) => n + (((frame[who]?.flags ?? 0) & flag) !== 0 ? 1 : 0), 0);
const of = (faction: Faction): string[] => PARTS.filter((part) => part.faction === faction).map((part) => part.id);
const emblems = (faction: Faction, n: number): string[] => Array.from({ length: n }, () => `emblem-${faction}`);
const total = (entrant: (seed: number) => Entrant[], who = 0): number =>
  SEEDS.reduce((sum, seed) => sum + (runRace(ARENA, entrant(seed), seed).reports[who]?.time ?? 0), 0);

describe('six factions', () => {
  it('make one part of every type each, thirty-six in all, in the same tier shape', () => {
    expect(FACTIONS).toHaveLength(6);
    expect(PARTS).toHaveLength(36);
    for (const faction of FACTIONS) {
      for (const cls of CLASSES) expect(PARTS.filter((p) => p.faction === faction && p.cls === cls), `${faction} ${cls}`).toHaveLength(1);
      // Three at tier one, two at tier two, one at tier three: no faction is dearer to collect than another.
      expect(PARTS.filter((p) => p.faction === faction).map((p) => p.tier).sort(), faction).toEqual([1, 1, 1, 2, 2, 3]);
      // And every one has a cheap part that adds pace.
      expect(PARTS.some((p) => p.faction === faction && p.tier === 1 && ['speed', 'accel', 'grip'].some((k) => k in p.gives)), faction).toBe(true);
    }
  });

  it('have three levels, two, four and six, and a six is reachable on a nine-slot ship with room to spare', () => {
    expect([...SET_SIZES]).toEqual([2, 4, 6]);
    for (const faction of FACTIONS) {
      const six = of(faction);
      expect(six.length).toBeLessThanOrEqual(MOST_SLOTS);
      // A six and a two on nine slots…
      const other = FACTIONS.find((f) => f !== faction) as Faction;
      const nine = [...six, ...of(other).slice(0, 2), of(FACTIONS.find((f) => f !== faction && f !== other) as Faction)[0] as string];
      expect(nine).toHaveLength(MOST_SLOTS);
      const leagues = setsOf(own(...nine)).leagues;
      expect(leagues.find((l) => l.key === faction)?.level).toBe(3);
      expect(leagues.find((l) => l.key === other)?.level).toBe(1);
      // …or four and four.
      const fourFour = setsOf(own(...six.slice(0, 4), ...of(other).slice(0, 4))).leagues;
      expect(fourFour.filter((l) => l.level === 2).map((l) => l.key).sort()).toEqual([faction, other].sort());
    }
  });

  it('give a six on top of the four, not in place of it', () => {
    expect(SET_ADDS[2]).toBe(true);
    for (const faction of FACTIONS) {
      const four = statsOf(own(...of(faction).slice(0, 4)));
      const six = statsOf(own(...of(faction)));
      // Everything the four gave is still there; the six's own rule comes on top.
      for (const key of Object.keys(FACTION_SETS[faction][1])) {
        expect(statsOf([], emblems(faction, 6))[key as keyof typeof four], `${faction} ${key}`).toEqual(
          statsOf([], emblems(faction, 4))[key as keyof typeof four],
        );
      }
      for (const key of Object.keys(FACTION_SETS[faction][2])) {
        expect(six[key as keyof typeof six], `${faction} ${key}`).not.toEqual(four[key as keyof typeof four]);
      }
    }
  });
});

describe('Tempo: momentum', () => {
  const tempo = own('flywheel', 'trim-vanes');

  it('builds over clean running to full, which the film flags, and is the fastest way round left alone', () => {
    const race = runRace(ARENA, [ship('tempo', tempo)], 5);
    expect(flagged(race, 0, FLAG.tempo)).toBeGreaterThan(0);
    expect(race.reports[0]?.fullOn).toBeGreaterThan(0);
    // Without momentum, never.
    expect(flagged(runRace(ARENA, [ship('plain', own('ion-thruster', 'winglets'))], 5), 0, FLAG.tempo)).toBe(0);
    // The same parts with the set are quicker than without: what momentum is for.
    expect(total(() => [ship('a', own('flywheel'), ['emblem-tempo'])])).toBeLessThan(total(() => [ship('a', own('flywheel'))]));
  });

  it('is lost to a wreck, unless something braced for it', () => {
    // Hunted by a pack of guns, matched for pace, so it is wrecked from full momentum now and then.
    const pack = (target: Owned[]): Entrant[] => [
      ship('tempo', target),
      ...[1, 2, 3].map((k) => ship(`gun${k}`, [{ id: 'missile-rack', copies: 9 }, { id: 'pulse-laser', copies: 9 }, { id: 'flywheel', copies: 1 }])),
    ];
    /** For each of its first `n` wrecks taken at full momentum: whether it was still at full when it restarted. */
    const kept = (race: Race, n: number): boolean[] => {
      const wrecks = race.events.filter((e) => e.kind === 'wreck' && e.ship === 0).slice(0, n);
      return wrecks.flatMap((wreck) => {
        if (((race.frames[wreck.tick - 1]?.[0]?.flags ?? 0) & FLAG.tempo) === 0) return [];
        const back = race.events.find((e) => e.kind === 'restart' && e.ship === 0 && e.tick > wreck.tick);
        return back === undefined ? [] : [((race.frames[back.tick]?.[0]?.flags ?? 0) & FLAG.tempo) !== 0];
      });
    };
    const plain: boolean[] = [];
    const braced: boolean[] = [];
    // Forty races: a hit now costs momentum too, so a wreck from full is rarer than it was and eight races saw none.
    for (const seed of Array.from({ length: 40 }, (_, i) => i * 37 + 3)) {
      plain.push(...kept(runRace(ARENA, pack(tempo), seed, { grid: [0, 1, 2, 3] }), 99));
      const cage = partById('crash-cage').gives.brace?.[2] ?? 0;
      braced.push(...kept(runRace(ARENA, pack([...tempo, { id: 'crash-cage', copies: 9 }]), seed, { grid: [0, 1, 2, 3] }), cage));
    }
    // Unbraced, a wreck empties it; braced, the first wrecks of a race cost it nothing.
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((full) => !full)).toBe(true);
    expect(braced.length).toBeGreaterThan(0);
    expect(braced.every((full) => full)).toBe(true);
  });

  it('says what a hull hit takes of it by the number the race takes it by', () => {
    // A hit that reaches the hull keeps TEMPO_HIT_KEEP of it (race.ts `hurt`). The card once said it halved it
    // after the number had become 0.7: the words are written from the number now.
    const said = describeText({ tempo: 0.1 });
    expect(said).toContain(`a hull hit takes ${Math.round((1 - TEMPO_HIT_KEEP) * 100)}% of it`);
    expect(said).not.toContain('halves');
  });

  it('starts a race with what a Pace Clock builds, or what a Tempo six carried in', () => {
    const launched = runRace(ARENA, [ship('clock', [...tempo, { id: 'pace-clock', copies: 9 }])], 5);
    // Three stars of the clock: the race starts at full momentum, before the first lap is done.
    expect(launched.reports[0]?.fullOn).toBe(1);
    const carried = runRace(ARENA, [ship('carry', tempo, [], { momentum: 1 })], 5);
    expect(carried.reports[0]?.fullOn).toBe(1);
    // A ship with no momentum to build carries none in, whatever it is handed.
    expect(runRace(ARENA, [ship('plain', own('ion-thruster'), [], { momentum: 1 })], 5).reports[0]?.momentum).toBe(0);
  });

  it('is what a Shock Lance breaks: the ship it lands on runs wide at its next tight corner', () => {
    let shocked = 0;
    let plain = 0;
    for (const seed of SEEDS) {
      const target = ship('target', own('ion-thruster'));
      const lance = ship('lance', [{ id: 'shock-lance', copies: 9 }, { id: 'fusion-drive', copies: 1 }]);
      const dud = ship('dud', [{ id: 'fusion-drive', copies: 1 }]);
      shocked += runRace(ARENA, [target, lance], seed, { grid: [0, 1] }).reports[0]?.wide ?? 0;
      plain += runRace(ARENA, [target, dud], seed, { grid: [0, 1] }).reports[0]?.wide ?? 0;
    }
    expect(shocked).toBeGreaterThan(plain);
  });

  it('carries over from race to race in a season for a Tempo six, and for nobody else', () => {
    let season = newSeason(4242);
    while (season.pacing > 0) season = playRound(season, undefined, false, { film: false }).season;
    const me = playerOf(season);
    const six: Garage = { ...me.garage, slots: MOST_SLOTS, parts: own(...of('tempo')), bench: [], loose: [] };
    const after = playerOf(playRound(withPlayerGarage(season, six), undefined, true, { film: false }).season);
    expect(after.garage.momentum).toBeGreaterThan(0);
    const four: Garage = { ...six, parts: own(...of('tempo').slice(0, 4)) };
    const not = playerOf(playRound(withPlayerGarage(season, four), undefined, true, { film: false }).season);
    expect(not.garage.momentum).toBeUndefined();
  });

  it('carries nothing into a race once the six is broken up in the garage', () => {
    // A six's momentum is kept on the garage after a race; sold down to a four before the next, it is not raced on.
    const season = newSeason(4242);
    const me = playerOf(season);
    const kept: Garage = { ...me.garage, slots: MOST_SLOTS, parts: own(...of('tempo')), bench: [], loose: [], momentum: 1 };
    const enter = (garage: Garage) =>
      entrantOf(withPlayerGarage(season, garage), playerOf(withPlayerGarage(season, garage)), circuitOf(season));
    expect(enter(kept).momentum).toBe(1);
    expect(enter({ ...kept, parts: own(...of('tempo').slice(0, 4)) }).momentum).toBeUndefined();
  });
});

describe('Vault: money held is power later', () => {
  const facts = (more: Partial<RaceFacts> = {}): RaceFacts => ({ wrecks: 0, caused: 0, gained: 0, stageEnds: false, banking: true, ...more });
  const vault2 = own('governor', 'keel');

  it('makes credits held into pace, which the film flags, and is quicker for holding them', () => {
    const rich = runRace(ARENA, [ship('rich', vault2, [], { purse: 40 })], 5);
    expect(flagged(rich, 0, FLAG.vault)).toBeGreaterThan(0);
    expect(rich.reports[0]?.hoarded).toBeCloseTo(statsOf(vault2).hoard * 40);
    expect(total(() => [ship('a', vault2, [], { purse: 40 })])).toBeLessThan(total(() => [ship('a', vault2, [], { purse: 0 })]));
  });

  it('keeps a reserve for the last lap, and only the last lap', () => {
    const race = runRace(ARENA, [ship('patient', own('governor'), [], { purse: 0 })], 5);
    const laps = race.events.filter((e) => e.kind === 'lap' && e.ship === 0).map((e) => e.tick);
    // The lap events are the line crossed: the last lap starts at the one before the finish.
    const lastLap = laps[laps.length - 2] as number;
    race.frames.forEach((frame, tick) => {
      if (((frame[0]?.flags ?? 0) & FLAG.done) !== 0) return;
      const on = ((frame[0]?.flags ?? 0) & FLAG.vault) !== 0;
      if (on) expect(tick).toBeGreaterThanOrEqual(lastLap);
    });
    expect(flagged(race, 0, FLAG.vault)).toBeGreaterThan(0);
  });

  it('locks some of every race in the vault, and pays it back with more at the stage end', () => {
    const garage: Garage = { ...newGarage(1), credits: 0, parts: vault2 };
    const bank = statsOf(vault2).bank;
    expect(bank).toBe(FACTION_SETS.vault[0].bank);
    const first = payoutFor(garage, 5, 0, facts());
    expect(first.vault).toBe(-bank);
    const paid = applyGrant(garage, creditsOf(first)).garage;
    expect(paid.vault).toBe(bank);
    expect(paid.credits).toBe(first.total);
    // The stage ends: what is in the vault, this race's share with it, comes back multiplied, and the vault is empty.
    const end = payoutFor(paid, 5, 0, facts({ stageEnds: true }));
    const back = Math.floor(2 * bank * (FACTION_SETS.vault[0].bankBack ?? 1));
    expect(end.lines.find((l) => l.label === 'the vault opens')?.amount).toBe(back);
    expect(applyGrant(paid, creditsOf(end)).garage.vault).toBe(0);
    // In the final stage nothing goes in; and a pacing lap is not a race for it.
    expect(payoutFor(garage, 5, 0, facts({ banking: false })).vault).toBe(0);
    expect(payoutFor(garage, 5).vault).toBe(0);
  });

  it('pays a Strongbox for wrecks suffered, a Bounty Hook for wrecks caused and a Tollgate for places made up', () => {
    const garage: Garage = { ...newGarage(1), credits: 0, parts: own('strongbox', 'bounty-hook', 'tollgate') };
    const lines = payoutFor(garage, 3, 0, facts({ wrecks: 2, caused: 1, gained: 6 })).lines;
    const said = (kind: string): number => lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.amount, 0);
    expect(said('insure')).toBe(2 * (partById('strongbox').gives.insure?.[0] ?? 0));
    expect(said('bounty')).toBe(partById('bounty-hook').gives.bounty?.[0] ?? 0);
    expect(said('climb')).toBe(Math.floor(6 * (partById('tollgate').gives.climb?.[0] ?? 0) + 1e-9));
    expect(said('climb')).toBe(2);
  });

  it('takes the cap off interest at six', () => {
    expect(interestOn(60)).toBe(INTEREST_MOST);
    expect(interestOn(60, 0, true)).toBe(60 / INTEREST_PER);
    expect(statsOf(own(...of('vault'))).uncapped).toBe(true);
    expect(statsOf(own(...of('vault').slice(0, 4))).uncapped).toBe(false);
  });

  it('teaches: a Ledger hands over experience after every race', () => {
    let season = newSeason(4242);
    while (season.pacing > 0) season = playRound(season, undefined, false, { film: false }).season;
    const me = playerOf(season);
    const ledger: Garage = { ...me.garage, xp: 0, level: 0, unlocks: 0, parts: own('ledger') };
    const after = playerOf(playRound(withPlayerGarage(season, ledger), undefined, true, { film: false }).season);
    expect(after.garage.xp + after.garage.level * 1000).toBe(XP_PER_RACE + (partById('ledger').gives.study?.[0] ?? 0));
  });
});

describe('the sixes', () => {
  /** Every hit a ship took from `from`, with the shield and hull it had the tick before and the tick of the hit. */
  const hits = (race: Race, target: number, from: number) =>
    race.events.flatMap((e) =>
      e.kind === 'hit' && e.ship === target && e.other === from
        ? [{ before: race.frames[e.tick - 1]?.[target], after: race.frames[e.tick]?.[target] }]
        : [],
    );

  it('Forge: weapons go through shields to the hull', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      // Matched for pace, so the gun stays on the target's tail and in reach.
      const target = ship('target', [{ id: 'shield-cell', copies: 9 }, { id: 'ion-thruster', copies: 9 }]);
      const gun = ship('gun', [{ id: 'pulse-laser', copies: 9 }, { id: 'ion-thruster', copies: 9 }], emblems('forge', 6));
      const race = runRace(ARENA, [target, gun], seed, { grid: [0, 1] });
      for (const { before, after } of hits(race, 0, 1)) {
        if (before === undefined || after === undefined || before.shield <= 0) continue;
        // The shield is untouched by the hit, and the hull is not.
        expect(after.shield).toBeGreaterThanOrEqual(before.shield);
        expect(after.hull < before.hull || (after.flags & FLAG.wrecked) !== 0).toBe(true);
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('Aegis: while a shield is up, no hit reaches the hull', () => {
    let seen = 0;
    let through = 0;
    for (const seed of SEEDS) {
      const gun = ship('gun', [{ id: 'missile-rack', copies: 9 }, { id: 'pulse-laser', copies: 9 }, { id: 'ion-thruster', copies: 9 }]);
      const target = (n: number): Entrant => ship('target', [{ id: 'shield-cell', copies: 1 }, { id: 'ion-thruster', copies: 9 }], emblems('aegis', n));
      // Two Aegis parts aboard: four emblems make the six, two the four.
      const warded = runRace(ARENA, [target(4), gun], seed, { grid: [0, 1] });
      for (const { before, after } of hits(warded, 0, 1)) {
        if (before === undefined || after === undefined || before.shield <= 0) continue;
        expect(after.hull).toBe(before.hull);
        seen += 1;
      }
      // At four, a hit bigger than the shield gets through.
      const four = runRace(ARENA, [target(2), gun], seed, { grid: [0, 1] });
      for (const { before, after } of hits(four, 0, 1)) {
        if (before !== undefined && after !== undefined && before.shield > 0 && after.hull < before.hull) through += 1;
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(through).toBeGreaterThan(0);
  });

  it('Drift: towed through the corners too', () => {
    const towing = (augments: string[]): number =>
      SEEDS.reduce((sum, seed) => {
        const race = runRace(ARENA, [ship('lead', own('fusion-drive', 'ground-effect')), ship('drift', own('torque-coil'), augments)], seed, { grid: [0, 1] });
        return sum + (race.reports[1]?.towTime ?? 0);
      }, 0);
    // One Drift part aboard: five emblems make the six, three the four.
    expect(towing(emblems('drift', 5))).toBeGreaterThan(towing(emblems('drift', 3)));
  });

  it('Helix: a surge charges what fires next', () => {
    const fired = (augments: string[]): number =>
      SEEDS.reduce((sum, seed) => {
        // Slow ships ahead to shoot at, all race.
        const field = [1, 2, 3, 4].map((k) => ship(`slow${k}`, [], [], { handicap: 0.9 }));
        const race = runRace(ARENA, [ship('helix', own('pulse-laser', 'afterburner'), augments), ...field], seed, { grid: [1, 2, 3, 4, 0] });
        return sum + (race.reports[0]?.uses.reduce((a, b) => a + b, 0) ?? 0);
      }, 0);
    // Two Helix parts aboard: four emblems make the six, two the four.
    expect(fired(emblems('helix', 4))).toBeGreaterThan(fired(emblems('helix', 2)));
  });
});
