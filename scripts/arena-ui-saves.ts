// The seasons `arena-ui-check.mjs` opens the game on: one for every screen it
// has to look at, made here from the rules themselves so that a change to the
// shape of a season cannot leave the check holding a stale file.
//
//   npx tsx scripts/arena-ui-saves.ts > saves.json
//
// Prints one JSON object: a name, and the season under it.

import { finishDash, takesOf } from '../src/arena/sim/dash';
import { partById } from '../src/arena/sim/parts';
import { endStage, newDash, newSeason, playRound, soloDue, type Racer, type Season } from '../src/arena/sim/season';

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
/** A full garage: nine slots, three stars and one, a mod and components on the bench, a shop of every kind of card. */
const nine = (slots: number, unlocks: number): Season =>
  hand(r5, () => ({
    credits: 34,
    slots,
    benchSlots: 5,
    unlocks,
    parts: MODS.slice(0, slots).map((id, i) => ({ id, copies: i % 3 === 0 ? 9 : i % 3 === 1 ? 3 : 1 })),
    bench: [{ id: 'gyro', copies: 3 }],
    loose: ['afterburner', 'afterburner', 'emp'],
    shop: ['afterburner', 'emp', 'ion-thruster', 'jammer', 'fusion-drive'],
  }));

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
  /** A bench with no room on it and a shop that wants some: what "Bench is full" looks like. */
  full: hand(r5, () => ({
    credits: 20,
    benchSlots: 3,
    bench: [],
    loose: ['afterburner', 'emp', 'gyro'],
    shop: ['jammer', 'fusion-drive', 'afterburner', 'winglets', 'air-brake'],
  })),
  nonav: hand(r5, (racer) => ({ credits: 20, parts: racer.garage.parts.filter((owned) => partById(owned.id).cls !== 'nav') })),
  solo: rich(at(2, true)),
  r3: rich(at(3)),
  r7: rich(at(7)),
  r7out: hand(at(7), () => ({ parts: [] }), { points: 0 }),
  r15: rich(at(15)),
  augment: augmentDue(),
};

process.stdout.write(JSON.stringify(saves));
