// The seasons `arena-ui-check.mjs` opens the game on: one for every screen it
// has to look at, made here from the rules themselves so that a change to the
// shape of a season cannot leave the check holding a stale file.
//
//   npx tsx scripts/arena-ui-saves.ts > saves.json
//
// Prints one JSON object: a name, and the season under it. Every count of
// copies is the sim's (`COPIES_FOR`, `KIT`, `BENCH_START`), so a change to the
// rule that makes a mod changes these with it.

import { finishDash, takesOf } from '../src/arena/sim/dash';
import { partById } from '../src/arena/sim/parts';
import { endStage, newDash, newSeason, playRound, soloDue, type Racer, type Season } from '../src/arena/sim/season';
import { BENCH_MOST, BENCH_START, COPIES_FOR, KIT } from '../src/arena/sim/tuning';

type Hand = Partial<Racer['garage']>;

/** The season, with the player's garage changed and the player a person again. */
const hand = (season: Season, change: (racer: Racer) => Hand, extra: Partial<Racer> = {}): Season => ({
  ...season,
  over: false,
  racers: season.racers.map((racer) =>
    racer.isPlayer ? { ...racer, style: undefined, ...extra, garage: { ...racer.garage, ...change(racer) } } : racer,
  ),
});

/** A season a scripted buyer has played as far as `round`, still in it. */
function at(round: number, beforeSolo = false): Season {
  for (let seed = 1; seed < 200; seed += 1) {
    let season: Season = newSeason(seed, 'allrounder');
    while (!season.over && (season.pacing > 0 || season.round < round || (!beforeSolo && soloDue(season)))) {
      season = playRound(season).season;
    }
    const me = season.racers.find((racer) => racer.isPlayer);
    if (season.over || me === undefined || me.out) continue;
    return season;
  }
  throw new Error(`no seed reaches round ${round}`);
}

const MODS = [
  'ion-thruster',
  'winglets',
  'hull-plating',
  'pulse-laser',
  'capacitor',
  'debris-scanner',
  'torque-coil',
  'air-brake',
  'shield-cell',
];
const r5 = at(5);
/** A mod of one star, two or three, and so many spares of a part: in the sim's own numbers, whatever they are. */
const mod = (id: string, star: 1 | 2 | 3 = 1): { id: string; copies: number } => ({ id, copies: COPIES_FOR[star - 1] as number });
const spares = (id: string, n: number): string[] => Array.from({ length: n }, () => id);

/**
 * A full garage: nine slots, mods of every star, a mod and spares on the
 * bench, and a shop with every kind of card in it — the spare that adds a
 * star, a spare that waits, a mod with every star, and two new ones with no
 * slot to go to.
 */
const nine = (slots: number, unlocks: number): Season =>
  hand(r5, () => ({
    credits: 34,
    slots,
    benchSlots: BENCH_MOST,
    unlocks,
    parts: MODS.slice(0, slots).map((id, i) => mod(id, i % 3 === 0 ? 3 : i % 3 === 1 ? 2 : 1)),
    bench: [mod('gyro')],
    loose: [...spares('winglets', KIT - 1), 'hull-plating'],
    shop: ['winglets', 'hull-plating', 'ion-thruster', 'jammer', 'fusion-drive'],
  }));

/**
 * The shop, once for each thing a card can say. The garages are made by hand:
 * what a copy does when it is bought is the sim's to decide (`landsOn`), and
 * these only arrange for there to be something of every kind to decide about.
 */
const shops: Record<string, Season> = {
  /** A slot free: the spare that adds a star, a new mod that takes its set up a step, a spare that waits, and two plain new mods. */
  cards: hand(newSeason(7), () => ({
    credits: 14,
    slots: 4,
    benchSlots: BENCH_MOST,
    parts: [mod('ion-thruster'), mod('pulse-laser'), mod('hull-plating', 2)],
    bench: [],
    loose: [...spares('ion-thruster', KIT - 1), 'hull-plating'],
    shop: ['ion-thruster', 'capacitor', 'hull-plating', 'missile-rack', 'fusion-drive'],
  })),
  /** One credit, and a window in which everything costs more: every card would fit, and none can be bought. */
  poor: hand(newSeason(7), () => ({
    credits: 1,
    slots: 5,
    parts: [mod('winglets')],
    shop: ['torque-coil', 'jammer', 'emp', 'missile-rack', 'hull-plating'],
  })),
  /** Every slot taken, room on the bench: a new mod has to go there, and a spare waits there — of a mod on the ship, and of one on the bench. */
  shipfull: hand(newSeason(7), () => ({
    credits: 12,
    slots: 3,
    benchSlots: BENCH_MOST,
    parts: [mod('ion-thruster'), mod('winglets'), mod('shield-cell')],
    bench: [mod('gyro')],
    loose: ['winglets'],
    shop: ['torque-coil', 'winglets', 'gyro', 'repair-drone', 'salvage-rig'],
  })),
  /** No slot and no place: the way out on every card that needs one — a new mod and a spare alike — and the spare that adds a star still for sale, because it needs no place. */
  full: hand(newSeason(7), () => ({
    credits: 20,
    slots: 3,
    benchSlots: BENCH_START,
    parts: [mod('ion-thruster'), mod('winglets'), mod('shield-cell')],
    bench: [mod('gyro')],
    loose: [...spares('ion-thruster', KIT - 1), 'winglets', 'shield-cell', 'gyro', 'gyro'].slice(0, BENCH_START - 1),
    shop: ['ion-thruster', 'torque-coil', 'winglets', 'mine-layer', 'tow-scoop'],
  })),
  /**
   * The most a card ever has to say, five abreast: every navigation part, a two-line name, a mod a star short of
   * three — and under it the longest step of a set there is (Helix's second, with a Capacitor making it two of
   * four), beside a card that completes a step (Forge's second).
   */
  wordy: hand(newSeason(7), () => ({
    credits: 30,
    slots: 9,
    benchSlots: BENCH_MOST,
    parts: [mod('reactive-armor', 2), mod('missile-rack'), mod('air-brake'), mod('race-uplink', 2), mod('capacitor')],
    loose: ['reactive-armor', ...spares('race-uplink', KIT - 1)],
    shop: ['race-uplink', 'evasion-plotter', 'reactive-armor', 'prospector', 'debris-scanner'],
  })),
  /** Everything bought. */
  sold: hand(newSeason(7), () => ({ credits: 2, parts: [mod('ion-thruster'), mod('winglets')], shop: [null, null, null, null, null] })),
};

/** The last race of a stage run and its dash flown by nobody: the season as the augment choice finds it. */
function augmentDue(): Season {
  const raced = playRound(hand(at(3), (racer) => ({ credits: racer.garage.credits + 9 })), undefined, true).season;
  return endStage(raced, takesOf(finishDash(newDash(raced)))).season;
}

const rich = (season: Season): Season => hand(season, (racer) => ({ credits: racer.garage.credits + 9 }));

const saves: Record<string, Season> = {
  fresh: newSeason(7),
  nine: nine(9, 0),
  levelup: nine(6, 1),
  ...shops,
  nonav: hand(r5, (racer) => ({ credits: 20, parts: racer.garage.parts.filter((owned) => partById(owned.id).cls !== 'nav') })),
  solo: rich(at(2, true)),
  r3: rich(at(3)),
  r7: rich(at(7)),
  r7out: hand(at(7), () => ({ parts: [] }), { points: 0 }),
  r15: rich(at(15)),
  augment: augmentDue(),
};

process.stdout.write(JSON.stringify(saves));
