// The film at one instant, turned into what the broadcast layer shows.
//
// Kept apart from the layer itself (`hud.ts`, which only draws) and from
// `main.ts` (which only knows what time it is), because this is the part with
// opinions: which of a part's numbers is the one worth a line, when a meter
// turns orange, what counts as "working" for a shield as against an engine.
//
// Like everything on this side of the wall it reads the film and nothing else,
// and only ever at or before the tick on screen — the film's end already knows
// who won, and nothing here may say so early.

import type { AbilityId } from '../sim/ability';
import type { Entrant } from '../sim/field';
import { frameAt, frameBetween, orderAt, type Frame, type Segment } from '../sim/segment';
import { componentById, levelOf, type Fitted } from '../sim/ship';
import type { Track } from '../sim/track';
import { TICK_HZ } from '../sim/tuning';
import { cssOf, lookOf } from '../render3d/livery';
import type { CameraMode } from '../render3d/stage';
import type { HudLabel, HudMark, HudPart, HudRace, HudRow, Tone } from './hud';
import type { Callout } from './story';

/** What the charge meter calls each ability, in the space it has. */
export const ABILITY_NAME: Record<AbilityId, string> = {
  boost: 'Boost',
  'dark-boost': 'Dark boost',
  'three-bends': 'Bend chain',
  missile: 'Missile',
  tractor: 'Tractor',
  mine: 'Mine',
};

/** How far back a part's condition is compared, to call it "just hit". */
const STRUCK_WINDOW = 50;
/** How long after an ability fires its part is shown as live. */
const FIRED_WINDOW = 70;
/** Speed on the readout is in made-up metres per second: sim units are small. */
const SPEED_SCALE = TICK_HZ * 10;

export interface ReadoutInput {
  readonly segment: Segment;
  readonly cursor: number;
  readonly blend: number;
  readonly entrants: readonly Entrant[];
  readonly track: Track;
  readonly laps: number;
  readonly pacing: boolean;
  readonly venue: string;
  readonly callouts: readonly Callout[];
  /** How many ticks of film a callout stays on the radio for. */
  readonly radioHold: number;
  readonly camera: CameraMode;
  readonly paused: boolean;
  readonly rate: number;
}

/** A part of the player's ship at this instant: its row, and whether it is doing anything. */
export interface PartNow extends HudPart {
  readonly index: number;
  readonly tone: Tone;
}

const short = (name: string): string => name.replace(/ system$/i, '').replace(/^crew: /i, '');

const clockOf = (ticks: number): string => {
  const seconds = ticks / TICK_HZ;
  const whole = Math.floor(seconds / 60);
  return `${whole}:${(seconds - whole * 60).toFixed(1).padStart(4, '0')}`;
};

/** The ability a fitted part grants, if it grants one. */
const grantOf = (item: Fitted): AbilityId | undefined => levelOf(item)?.grants;

/**
 * Each fitted part, with the one line that says what it is doing right now.
 *
 * The line is chosen by what the part is *for*: an engine reports its
 * throttle, a shield what it has left, a crew how fresh it is. A part that has
 * just been hit says so instead, and a part whose ability is firing says that
 * — those are the two moments a build is most worth looking at.
 */
export function partsNow(
  build: readonly Fitted[],
  shieldMax: number,
  segment: Segment,
  ship: number,
  cursor: number,
  now: Frame,
): readonly PartNow[] {
  const before = frameAt(segment, ship, cursor - STRUCK_WINDOW);
  let firedLately: AbilityId | undefined;
  for (let back = 0; back <= FIRED_WINDOW && firedLately === undefined; back += 1) {
    firedLately = frameAt(segment, ship, cursor - back)?.fired;
  }
  return build.map((item, index) => {
    const component = componentById(item.componentId);
    const category: string = component?.category ?? 'utility';
    const condition = now.parts[index] ?? 1;
    const was = before?.parts[index] ?? condition;
    const grant = grantOf(item);
    const level = levelOf(item);
    // An afterburner cooks itself a little every tick it burns, which is not
    // a hit and must not be drawn as one.
    const afterburner = level?.afterburn !== undefined;
    const struck = !afterburner && condition < was - 0.02;
    // A deflector that has just sent something on to somebody else.
    const turned = level?.deflect !== undefined && now.deflectedAt !== undefined;
    const burning =
      turned ||
      (afterburner && now.burning > 0.5) ||
      (grant !== undefined &&
        (firedLately === grant ||
          ((grant === 'boost' || grant === 'dark-boost') && now.boosting) ||
          (grant === 'tractor' && now.towing) ||
          (grant === 'three-bends' && now.perfect > 0)));

    let note: string;
    if (struck) note = `Hit — down to ${Math.round(condition * 100)}%`;
    else if (turned) note = 'Turned a hit away';
    else if (afterburner && condition >= 0.35)
      note = now.burning > 0.05 ? `Burning ${Math.round(now.burning * 100)}%` : 'Cold';
    else if (burning) note = `${ABILITY_NAME[grant as AbilityId]} firing`;
    else if (condition < 0.35) note = `Broken · ${Math.round(condition * 100)}%`;
    else if (category === 'engine') note = `Throttle ${Math.round(now.throttle * 100)}%`;
    else if (category === 'shields')
      note = shieldMax > 0 ? `Holding ${Math.round(now.shields)}/${Math.round(shieldMax)}` : 'Offline';
    // The crew flies the ship until it is spent, and then the autopilot does.
    else if (category === 'crew')
      note =
        now.worn >= 0.995
          ? 'Spent · autopilot flying'
          : `Flying · stamina ${Math.round((1 - now.worn) * 100)}%`;
    else if (category === 'navigation') note = now.outside ? 'Off the line' : 'On the line';
    else if (level?.dampening !== undefined)
      note = `Damping ${Math.round(level.dampening * 100)}% of the gravity`;
    else if (category === 'weapons')
      note = now.charge >= 0.995 ? 'Charged' : `Charging ${Math.round(now.charge * 100)}%`;
    else if (category === 'collection')
      note = now.darkMatter > 0 ? `Dark matter ${now.darkMatter.toFixed(1)}` : `Salvage ${now.salvage.toFixed(1)}`;
    else if (category === 'thrusters') note = `Authority ${Math.round(Math.abs(now.steer) * 100)}%`;
    else note = condition < 0.8 ? `Damaged · ${Math.round(condition * 100)}%` : 'Nominal';

    if (!struck && !burning && condition >= 0.35 && condition < 0.8) {
      note = `${note} · ${Math.round(condition * 100)}%`;
    }
    return {
      index,
      name: short(component?.name ?? item.componentId),
      level: item.level,
      condition,
      note,
      state: struck ? 'struck' : burning ? 'live' : '',
      tone: struck ? 'bad' : burning ? 'hot' : condition < 0.8 ? 'warn' : '',
    };
  });
}

/** Everything the broadcast layer shows that does not need to know where the camera is. */
export function raceReadout(input: ReadoutInput): {
  readonly race: Omit<HudRace, 'tags'>;
  readonly parts: readonly PartNow[];
  readonly gaps: readonly string[];
  readonly places: readonly number[];
} {
  const { segment, cursor, entrants, track } = input;
  const me = Math.max(
    0,
    entrants.findIndex((entrant) => entrant.isPlayer),
  );
  const now = frameBetween(segment, me, cursor, input.blend) ?? (segment.frames[me]?.[0] as Frame);
  const entrant = entrants[me] as Entrant;

  const order = orderAt(segment, cursor);
  const gaps: string[] = entrants.map(() => '');
  const places: number[] = entrants.map(() => 0);
  const rows: HudRow[] = order.map((row) => {
    const who = entrants[row.ship];
    const look = lookOf(who?.id ?? '');
    const frame = frameAt(segment, row.ship, cursor);
    let hit = false;
    for (let back = 0; back <= 30 && !hit; back += 1) {
      hit = frameAt(segment, row.ship, cursor - back)?.hit !== undefined;
    }
    const gap = row.place === 1 ? 'Leader' : `+${(row.behind / TICK_HZ).toFixed(2)}`;
    gaps[row.ship] = gap;
    places[row.ship] = row.place;
    return {
      tag: look.tag,
      colour: cssOf(look.primary),
      isPlayer: who?.isPlayer ?? false,
      place: row.place,
      gap: entrants.length === 1 ? '' : gap,
      flag: hit
        ? 'hit'
        : frame?.boosting === true
          ? 'boost'
          : frame?.towing === true
            ? 'tow'
            : frame?.outside === true
              ? 'wide'
              : undefined,
    };
  });

  const build = entrant.build ?? [];
  const shieldMax = entrant.stats.shields;
  const parts = partsNow(build, shieldMax, segment, me, cursor, now);

  let struck = false;
  for (let back = 0; back <= 26 && !struck; back += 1) {
    struck = frameAt(segment, me, cursor - back)?.hit !== undefined;
  }
  const status: HudRace['status'] = struck
    ? { text: 'Hit', tone: 'hit' }
    : now.boosting
      ? { text: 'Boost', tone: 'boost' }
      : now.onWall
        ? { text: 'On the wall', tone: 'wide' }
        : now.outside
          ? { text: 'Wide', tone: 'wide' }
          : now.perfect > 0
            ? { text: 'Perfect line', tone: 'clean' }
            : { text: 'On line', tone: 'on' };

  const abilities = build
    .map(grantOf)
    .filter((id): id is AbilityId => id !== undefined);
  const charge = Math.min(1, Math.max(0, now.charge));

  // The radio: the loudest thing said to the player lately, and of two as loud
  // as each other, the newer. A sector time does not talk over a hit.
  let radio: HudRace['radio'];
  let loudest = -1;
  for (let i = input.callouts.length - 1; i >= 0; i -= 1) {
    const callout = input.callouts[i] as Callout;
    if (callout.tick > cursor) continue;
    if (cursor - callout.tick > input.radioHold) break;
    if (callout.ship !== me || callout.weight <= loudest) continue;
    loudest = callout.weight;
    radio = { who: callout.who, text: callout.text, tone: callout.tone };
  }

  const marks: HudMark[] = track.sectors
    .filter((sector) => sector.index > 0)
    .map((sector) => ({ at: sector.start / track.length, tone: 'gate' as const }));
  // Marks are only laid down as the film reaches them: the strip is a record
  // of the lap so far, and must not give away a hit that has not landed yet.
  for (const callout of input.callouts) {
    if (callout.ship !== me || !callout.marked || callout.tick > cursor) continue;
    marks.push({ at: callout.tick / Math.max(1, segment.ticks - 1), tone: callout.tone });
  }
  // A sector gate sits at a distance, the film runs in ticks; put the gates
  // where the player's own ship crossed them, once it has.
  const gateMarks = marks.filter((mark) => mark.tone === 'gate');
  const film = segment.frames[me] ?? [];
  const placed: HudMark[] = marks.filter((mark) => mark.tone !== 'gate');
  for (const gate of gateMarks) {
    const distance = gate.at * track.length;
    const base = film[0]?.distance ?? 0;
    const tick = film.findIndex((frame) => frame.distance - base >= distance);
    if (tick > 0 && tick <= cursor) placed.push({ at: tick / Math.max(1, segment.ticks - 1), tone: 'gate' });
  }

  const lapNow = segment.end.lap;
  return {
    parts,
    gaps,
    places,
    race: {
      title: track.name,
      sub: input.venue,
      lap: input.pacing ? 'Pacing lap' : `Lap ${Math.min(input.laps, lapNow + 1)}/${input.laps}`,
      clock: clockOf((segment.carried[me] ?? 0) + cursor),
      sectors: track.sectors.length,
      sector: now.sector,
      rows,
      speed: now.speed * SPEED_SCALE,
      status,
      throttle: now.throttle,
      steer: now.steer,
      shield:
        shieldMax > 0
          ? {
              value: now.shields / shieldMax,
              text: `${Math.round(now.shields)}`,
              tone: now.shields <= 0.5 ? 'bad' : now.shields < shieldMax * 0.35 ? 'low' : '',
            }
          : undefined,
      crew: {
        value: 1 - now.worn,
        text: `${Math.round((1 - now.worn) * 100)}%`,
        tone: now.worn > 0.9 ? 'bad' : now.worn > 0.6 ? 'low' : '',
      },
      hull: {
        value: now.integrity,
        text: `${Math.round(now.integrity * 100)}%`,
        tone: now.integrity < 0.5 ? 'bad' : now.integrity < 0.85 ? 'low' : '',
      },
      charge:
        abilities.length === 0
          ? undefined
          : {
              value: charge,
              text: `${Math.round(charge * 100)}%`,
              tone: charge >= 0.995 ? 'ready' : '',
              label: abilities.length === 1 ? ABILITY_NAME[abilities[0] as AbilityId] : 'Charge',
            },
      parts,
      radio,
      film: {
        progress: cursor / Math.max(1, segment.ticks - 1),
        marks: placed,
        paused: input.paused,
        speed: input.rate,
      },
      camera: input.camera,
    },
  };
}

/** A label for a part: its name, its level in stars, and its line. */
export function labelFor(part: PartNow, at: { x: number; y: number }): HudLabel {
  return {
    x: at.x,
    y: at.y,
    title: part.name,
    stars: part.level,
    note: part.note,
    tone: part.tone,
  };
}
