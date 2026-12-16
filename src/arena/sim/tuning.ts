// Every number the arena game is balanced on. One file, so a balance change is
// a one-file diff and nobody has to hunt for where a rule keeps its constant.
//
// Rates are written per second and distances in track units, because that is
// how a person reads them. The tick loop converts with DT.

import type { Effect } from './effect';
import type { Faction } from './parts';

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

// ---------------------------------------------------------------------------
// THE SHIP WITH NOTHING FITTED
//
// The world has been made bigger twice on 2026-12-12 — by 1.6, then by 1.25,
// the circuit and with it every speed and every reach in this file — so that
// the road could be wide enough for ten ships without the hairpins folding in
// on themselves. A lap takes exactly as long as it always did; there is simply
// more room in it.
// ---------------------------------------------------------------------------

/** Units a second flat out, before any Speed. */
export const BASE_TOP_SPEED = 172;
/** Units a second, per second, before any Accel. */
export const BASE_ACCEL = 116;
/** Sideways hold: a corner of radius r is taken at sqrt(grip * r). */
export const BASE_GRIP = 144;
/** How hard it slows. Not a stat: only a part moves it. */
export const BASE_BRAKE = 236;
export const BASE_HULL = 100;

/** What a point of each stat is worth, as a share of the base. */
export const SPEED_PER_POINT = 0.008;
export const ACCEL_PER_POINT = 0.022;
export const GRIP_PER_POINT = 0.0046;
/** Reactor: 100 points charges every ability twice as fast. */
export const REACTOR_PER_POINT = 0.01;

// ---------------------------------------------------------------------------
// THE RACE
// ---------------------------------------------------------------------------

export const LAPS = 3;
/** The lights: nobody moves for this long, so the grid can be read. */
export const START_HOLD = 1.5;
/** How far apart the rows of the grid are, along the road. Two ships to a row. */
export const GRID_GAP = 22;
/** And how far behind its neighbour the second ship of a row stands, as a share of that. */
export const GRID_STAGGER = 0.4;
/** A race that has not finished by now is called where it stands. */
export const RACE_LIMIT = 120;
/** The race runs on this long after the last ship is home, so the film does not stop on the line. */
export const FILM_TAIL = 1.5;
/** A ship over the line rolls on, braking this gently, down to this share of its top speed. */
export const ROLL_ON_BRAKE = 0.25;
export const ROLL_ON_SPEED = 0.35;

/**
 * The road, for drawing: half its width, and the ten lanes ships are drawn in.
 * Ships do not touch and a lane changes nothing about a race — it is only how
 * ten ships in one place are shown as ten. Pole takes the first, and so on.
 */
export const ROAD_HALF_WIDTH = 28;
export const LANES = [2.6, -2.6, 7.8, -7.8, 13, -13, 18.2, -18.2, 23.4, -23.4] as const;
/** Ships this close along the road are in company, and keep to their lanes. */
export const COMPANY = 36;
/** Off the grid for this far, everybody holds their lane. */
export const GRID_RUN = 120;
/** A pass this close to the start is the grid sorting itself out, not a pass. */
export const PASS_FROM = 120;
/**
 * Where a ship is drawn across the road, as a share of its lane: alone, it
 * comes in toward the middle; run wide, it keeps a little of its lane on the
 * way out. And how many seconds it takes to ease from one to the other.
 * `season.ts` takes `LANE_ALONE` off again to lay the solo runs side by side.
 */
export const LANE_ALONE = 0.35;
export const LANE_WIDE = 0.2;
export const LANE_EASE_TIME = 0.3;

/** A bend wider than this is a sweep, not a corner: nobody runs wide in it. */
export const TIGHT_RADIUS = 60;
/**
 * Running wide. At every tight corner a ship has this chance of overcooking
 * it. Nothing a stat does changes it — each stat does one thing — but a Gyro
 * does: that is what a Gyro is for.
 */
export const WIDE_CHANCE = 0.12;
/** What a wide ship keeps of its corner speed until the corner lets it go. */
export const WIDE_SPEED = 0.72;
/** How far off the line it is carried, to the outside. */
export const WIDE_REACH = 14;

/**
 * The tow. A ship close behind another on a straight is pulled along: a higher
 * top speed and more shove to reach it. It is what keeps a field together and
 * what makes the end of a straight the place a pass happens.
 */
export const TOW_RANGE = 68;
export const TOW_NEAREST = 6;
export const TOW_SPEED = 0.07;
export const TOW_ACCEL = 0.2;
/** A Tow Scoop reaches further as well as pulling harder: this much of its pull is added to the range. */
export const SCOOP_REACH = 0.5;

/** Shields come back once nothing has landed for this long... */
export const SHIELD_REST = 2.5;
/** ...at this share of the whole pool a second. */
export const SHIELD_REGEN = 0.14;

/**
 * A wreck. Hull gone, the ship is dead in space for this long, crawling at
 * LIMP, then it is whole again. Damage in this game is time.
 */
export const WRECK_STALL = 2.6;
export const LIMP_SPEED = 28;
/** A wreck sheds its speed this many times as hard as its brakes would. */
export const WRECK_BRAKE = 1.6;
/** A restarted ship is back, and stops counting what the wreck cost, at this share of the speed the road allows. */
export const RECOVERED_AT = 0.97;
/** How a wreck is drawn: turns a second while it is down, this many more when it has just happened, and the seconds a spin takes to die. */
export const WRECK_SPIN = 4;
export const WRECK_SPIN_FRESH = 10;
export const SPIN_EASE_TIME = 0.12;
/** Nothing can hurt it while it is down, or for this long after it restarts. */
export const WRECK_GRACE = 1.5;

/** A debris field, in hull a second for as long as a ship is inside it. */
export const DEBRIS_DAMAGE = 30;
/** How long the debris on the north straight is: the one field the ring itself has, from the first race. */
export const DEBRIS_FIELD = 118;

// ---------------------------------------------------------------------------
// THE ROUTE
//
// In the middle of each side of the circuit the road can fork. Which forks
// there are, and what is on them, is dealt again at the end of every stage.
// ---------------------------------------------------------------------------

// How many sides fork in each stage (`forks`) and which stages the ring grows
// in (`grows`) are columns of `STAGES`, with the rest of the season.
//
// The ring grows **in the middle of a stage, after its solo run**. The first
// time is half way through the first stage, so that it is seen before
// anything else has changed. One pair of opposite sides — the two straights,
// or the two ends — is made this much longer, each: a pair, because a ring
// only closes if what is added to one side is added to the one across from
// it. One of the two gets something on its new road; the other is only
// longer. Nothing that is added is ever taken away.
export const GROW_STRAIGHT = 110;
export const GROW_END = 90;
/** How much of a new stretch is rock, when rock is what it is: the rest is the way in and out. */
export const GROW_ROUGH = 0.55;
/** A loop round a chicane goes into the infield instead of out this often. */
export const INSIDE_CHANCE = 0.35;
/** From this stage a loop may have a second road that splits off it; and how often one does. */
export const BRANCH_FROM = 2;
export const BRANCH_CHANCE = 0.6;

/**
 * Every outing is banked: a bend on one is taken as if the ship had this many
 * times its grip. A lane beside a straight is on rails — for most ships its
 * bends are not bends at all — and what it costs is the little further it is
 * and the tow it is out of. A loop round a chicane is banked by what it is
 * made of: the rock hard, because it is the quick way and the hull pays for
 * it; a plain one enough to be about as quick as the chicane; a well less,
 * because the well does the rest; and the ones that pay in something else
 * least, because those are meant to cost about what a lane does.
 */
export const LANE_HOLD = 5;
export const LOOP_HOLD = {
  plain: 4,
  debris: 6,
  well: 4.2,
  storm: 2.8,
  dock: 2.8,
  salvage: 2.8,
} as const;
/** The road that splits off a loop is the long way already: it is banked as hard as anything. */
export const BRANCH_HOLD = 6;
/** A dock: hull mended a second, for as long as a ship is in one. */
export const DOCK_MEND = 12;
/**
 * How much of what a dock could mend a rival counts on, when it chooses a way
 * round. A third: a dock mends only what is broken, and most laps most ships
 * are not.
 */
export const DOCK_TRUST = 0.35;
/** Salvage: credits for each lap a ship flies a stretch of it. */
export const SALVAGE_PAY = 1;
/**
 * What a rival reckons a credit is worth, in seconds a lap, for each race
 * still to come that it could be spent before. It is how a rival decides the
 * Salvage Lane is worth its half second — early, and not late.
 */
export const CREDIT_WORTH = 0.12;
/** And how many races ahead that counting stops at: a credit is not worth more for a season being long. */
export const CREDIT_HORIZON = 5;
/**
 * How near the cut a rival has to be before it stops trading places for
 * money: this many places clear of the ones that go, or nearer.
 */
export const CUT_MARGIN = 2;
/**
 * An ion storm: abilities charge this many times as fast inside one, and none
 * of them fires until the ship is out of it. It is where a ship reloads.
 */
export const STORM_CHARGE = 5;
/**
 * A gravity well pulls a ship through faster than its engine could go, and
 * slings it out the other side. This much more top speed and acceleration
 * inside the well, and for this many seconds after the last of it. The Sling
 * is the long way round; this is what it is the long way round for.
 */
export const WELL_WHIP = 0.5;
export const WELL_WHIP_TIME = 3.5;
/**
 * How much of the debris a rival counts when it chooses a way round, as a share
 * of the wreck it would add up to. Under one, because it mostly does not add up
 * to one: shields grow back between laps, and a hull that is not emptied costs nothing.
 */
export const DEBRIS_DREAD = 0.5;
/**
 * What a rival reckons one more firing of an ability is worth, in seconds, when
 * it chooses a way round. A Helix ship adds its surge to that.
 */
export const FIRING_WORTH = 0.1;

// ---------------------------------------------------------------------------
// ABILITIES
// ---------------------------------------------------------------------------

/** The afterburner: what it adds while it burns. */
export const BOOST_SPEED = 0.2;
export const BOOST_ACCEL = 0.6;
/** It is lit only on a straight the ship could take at this share of its top speed. */
export const BOOST_CLEAR = 0.98;
/** A Repair Drone waits until the hull is down by this share of what it mends. */
export const REPAIR_FROM = 0.5;
/** A missile is in the air this long before it lands. */
export const MISSILE_FLIGHT = 0.55;
/** A mine is live this long after it is dropped, and gone after LIFE. */
export const MINE_ARM = 0.4;
export const MINE_LIFE = 30;
/** Somebody has to be this close behind before a mine is worth dropping. */
export const MINE_TRIGGER = 160;
/** An EMP knocks this much charge out of every ability it catches. */
export const EMP_DRAIN = 0.6;
/**
 * A weapon hit that gets past the shield to the hull jolts the ship it lands on:
 * this much off its top speed, for this many seconds. Every weapon, whoever
 * built it; a Forge set's scorch is the same thing made stronger and longer,
 * and lands even on a shield. Until 2026-12-15 a hit cost only hull, and a
 * weapon was worth a third of a pace part a credit (`arena:worth`).
 *
 * 0.15 and 0.2 (HIT_GAIN) until 2026-12-16, with every weapon a third
 * stronger: a ship was wrecked 0.98 times a race in Club, nine in ten by a
 * weapon, three seconds each in a race won by five, and a player who bought
 * pace was wrecked twice as often as the field around it. With the weapons'
 * damage cut by a quarter (parts.ts) and the jolt raised to 0.2 and 0.3 it is
 * 0.61 to 0.63 a race, and the weapons are worth what they were per credit
 * because a place is cheaper in a field that is closer (`arena:ladder`,
 * `arena:census`, `arena:worth`; DESIGN.md, _What has been measured_).
 */
export const HIT_SLOW = 0.2;
export const HIT_SLOW_TIME = 1;
/**
 * And the shooter takes it: a hit that reaches the hull gives the ship that
 * landed it this much top speed for as long. A gun that only slowed the ship
 * ahead gained its shooter nothing on the road — measured, it cost it the tow
 * of the ship it slowed — so a weapon was worth a place to whoever was behind
 * the target and a third of a pace part to its owner; a hit that is pace for
 * the shooter is a weapon worth its slot.
 */
export const HIT_GAIN = 0.3;
/**
 * Helix: a ship with a Helix set that has not surged for this many seconds
 * surges anyway, so the set does something for a ship with no ability aboard;
 * with abilities firing often it hardly ever comes into it.
 */
export const SPARK_EVERY = 6;

/**
 * Momentum (Tempo): how many seconds of clean running build it from nothing to
 * full. A lap is about eleven seconds, so a Tempo ship left alone is at full
 * pace half way round its first. A wide empties it, a wreck empties it, and a
 * hit that reaches the hull takes 30% of it — less of each with a part that
 * keeps some. It was 12, then 8: in a field of ten a ship is hit or runs wide
 * often enough that at 12 it was seldom full, and the Tempo works took 1% of
 * titles (Club, 200 seasons); at 6, with the set's pace raised, 3%.
 */
export const TEMPO_BUILD = 6;
/** What a hit that reaches the hull leaves of a ship's momentum, at least. */
export const TEMPO_HIT_KEEP = 0.7;
/** Momentum counts as full from here: what the film flags, and the debrief counts. */
export const TEMPO_FULL = 0.98;
/**
 * The Vault's hoard: credits held, in hand and in the vault, are pace — but
 * no more than this many are counted.
 */
export const HOARD_MOST = 40;

// ---------------------------------------------------------------------------
// THE FACTIONS: the sets
//
// Every part has a type, which says what it does — a drive, a wing, armour, a
// weapon, a gadget, a navigator — and a faction, which says who built it. Six
// types by six factions is thirty-six: one part in every square. **A set is a faction**:
// two of one, four of one, and six — every part a faction makes. Because a faction makes exactly one part of
// each type, a set is never four of the same thing — it is an engine and a
// wing and a gun that were built to work together, and its bonus is a rule
// that ties them: a laser becomes a reason to want a thruster.
//
// There used to be a second kind of set, two and four of a *type*: four
// weapons, four drives. The owner bought four weapons to finish one and said
// what was wrong with it: it pays for going all in on one thing, and a ship
// should be a pairing. It is gone, and what it paid that a build could not do
// without — weapon damage, reactor — went to the faction it belongs with.
// ---------------------------------------------------------------------------

/**
 * How many of a faction aboard reach each level of its set: two, four, six. A
 * set has as many levels as this has sizes, and every faction's table below
 * one entry for each; a higher level replaces the one below it, unless
 * `SET_ADDS` says it comes on top of it.
 */
export const SET_SIZES = [2, 4, 6] as const;
/**
 * Whether each level adds to the one below it rather than replacing it. The
 * four replaces the two — it is the two made bigger. The six is not a bigger
 * four: it is a rule a whole ship is built round, and it comes on top of the
 * four (`setEffects` in build.ts). So its card line is the rule and nothing else.
 */
export const SET_ADDS = [false, false, true] as const;

/**
 * What each level of each set gives, as an `Effect` (effect.ts). The words on
 * every set line are written from these numbers (describe.ts): there are none
 * here to fall out of step with them.
 */
export const FACTION_SETS = {
  helix: [
    // Charge 15% / 60% faster: what +15 and +30 Reactor with 25% faster came to (1.3 × 1.25), said in one phrase.
    { surge: 0.1, surgeTime: 2, hasten: 0.15, spark: true },
    { surge: 0.2, surgeTime: 2.5, hasten: 0.6, primed: true, spark: true },
    // Chain: a surge charges what fires next, which surges again.
    { chain: 1 },
  ],
  forge: [
    // Hull as well as the guns' rules, so the set is something to a ship with no weapon. It slowed the ships it
    // passed instead, for a while: measured (`arena:worth`, 60 seasons) that was 0.07 ±0.08 and 0.01 ±0.01 of a
    // place a race to an unarmed ship, two and four — a ship already passed is behind.
    { scorch: 0.25, scorchTime: 1.5, damage: 0.2, hull: 15 },
    { scorch: 0.4, scorchTime: 2.5, damage: 0.55, hull: 30 },
    // Breach: its weapons go through shields. Aegis's answer is Forge's problem.
    { pierce: true },
  ],
  aegis: [
    { shield: 25, regen: 2, shieldPace: 0.03 },
    { shield: 60, regen: 2, shieldPace: 0.08 },
    // Ward: a shield that is up stops a hit whole. Only a breach, or a shield shot to nothing first, reaches the hull.
    { ward: true },
  ],
  drift: [
    { sling: 0.12, slingTime: 2, scoop: 0.5 },
    { sling: 0.24, slingTime: 3, scoop: 1 },
    // Slipstream: the tow holds through the corners, so a Drift ship lives in the pack.
    { slipstream: true },
  ],
  // Vault: money held is power later. Some of every race's pay is locked in the
  // vault and comes back with more at the stage's end — if the ship is still in
  // the season when it does: the vault is a bet on surviving the cut. What is
  // held, in hand and in the vault, is also pace.
  // The hoard was 0.003 and 0.004 until 2026-12-16; the Vault works, which spends, was last in Club
  // whatever it was given. At 0.005 and 0.007 forty credits held with a four is +28% top speed.
  vault: [
    { bank: 2, bankBack: 1.5, hoard: 0.005 },
    { bank: 3, bankBack: 2, hoard: 0.007 },
    // Uncapped: interest has no ceiling. A Vault six stops buying and races on its money.
    { uncapped: true },
  ],
  // Tempo: momentum, built by running clean and lost by not. The fastest ship
  // left alone, and an ordinary one harassed.
  tempo: [
    { tempo: 0.12, keep: 0.6 },
    { tempo: 0.2, keep: 0.8 },
    // Carry: the momentum a race ends with is where the next race starts.
    { carry: true },
  ],
} as const satisfies Record<Faction, readonly Effect[]>;

// ---------------------------------------------------------------------------
// THE HULLS
//
// Chosen before a season and kept for all of it: what the ship is before a
// single part is fitted. Three, each with a name for its rule and the rule as
// an `Effect`, in the same terms a set's is. Every rival flies one too — three
// of each (`RIVALS` in season.ts). A hull changes play, so none is ever locked.
//
// Levelled again 2026-12-15, once a hit cost time and hull with it was worth
// more: at tow ×1.5, +25 shield and +40 hull the same All-rounder finished
// 5.88, 5.75 and 5.28 on average (Club, 200 seasons, seeds 1000 on); at ×1.8,
// +35 and +32, 5.57, 5.72 and 5.70 (±0.2 each, and the seasons are the same).
// ---------------------------------------------------------------------------

export const HULL_TRAITS = {
  needle: { name: 'Slipstream', gives: { scoop: 0.8 } },
  lantern: { name: 'Shielded', gives: { shield: 35 } },
  anvil: { name: 'Plated', gives: { hull: 32 } },
} as const satisfies Record<string, { readonly name: string; readonly gives: Effect }>;

// ---------------------------------------------------------------------------
// THE ECONOMY
// ---------------------------------------------------------------------------

export const START_CREDITS = 6;
export const START_SLOTS = 3;
/** Nine, since 2026-12-14: the owner asked for nine, with the price of each still climbing. */
export const MOST_SLOTS = 9;
/**
 * The bench: what is owned and not on the ship. It does nothing in a race —
 * no stats, no sets, no abilities. Two kinds of thing stand on it, a place
 * each: a mod that is not fitted, and a **spare** — another copy of a mod the
 * racer already has, waiting until there are `KIT` of them to make a star.
 * An upgrade in progress holds two places, so how long the bench is says how
 * many stars a racer can be working on at once. Five places to start with —
 * the owner's number, 2026-12-14 — and six at most: six 44 px places is what
 * the deck of the narrowest phone holds.
 */
export const BENCH_START = 5;
export const BENCH_MOST = 6;
/** What each place past the first five costs, bought outright: there is one. */
export const BENCH_COST = [3] as const;

/**
 * Experience. Every race and every pacing lap is worth some, to everybody,
 * and more can be bought. Enough of it is a level, and **a level is one thing
 * unlocked: another slot on the ship, or another place on the bench** — the
 * racer's choice. A ship slot is not for sale any other way.
 */
export const XP_PER_RACE = 2;
/** What each level takes, in order. There are as many as there are things to unlock: six slots and a bench place. */
export const XP_FOR = [4, 6, 8, 10, 12, 14, 16] as const;
/** Bought: this much experience, for this many credits. */
export const XP_BUY = 4;
/**
 * 4 until 2026-12-16. At 6 a ship that buys its slots is less far ahead of one
 * that only races (two experience an outing, a sixth slot by race eight): in
 * Club the casual buyer who rerolls and never buys experience reaches race
 * nine in 47% of seasons where, with every other change of that day, it was
 * 28% at 4 and 40% at 5; the regular, who buys, 55% (63% and 62%), and the
 * searcher's titles 28% (21%, 29%); 100 seasons each, the last 200.
 */
export const XP_COST = 6;

/**
 * **One copy is a mod; a star takes three spares.** The owner's rule,
 * 2026-12-14, after playing the build in which three alike were needed before
 * anything went onto the ship: "Requiring 3 copies to add something to the
 * ship was not my intention and felt bad. A single copy can immediately go
 * onto the ship, and should auto slot if there's a free slot. Upgrading is
 * where we want to think about some kind of 'need multiple' mechanic, so that
 * you have to 'hold' some things on the bench."
 *
 * So the first copy of a part is the mod, one star, on the ship at once. A
 * copy of a mod the racer already has is a **spare**: it waits on the bench,
 * a place each, doing nothing, and the `KIT`-th spare folds them all into the
 * mod for another star. `KIT` is spares to a star.
 *
 * Two to a star was measured and is not it (200 seasons, seeds 1000 on,
 * `--set KIT=2`): a rival ends on 21.9 stars with six of its nine mods at
 * three, and the race-one winner and the stage-one leader take the title 29%
 * and 44% of the time against 18% and 32% — who stars first, keeps it. At
 * three, three stars are reachable and scarce: 2.7 mods a finalist.
 */
export const KIT = 3;
/**
 * What one copy costs, by tier. It was 1, 2, 3 a component when a mod was
 * three of them; a one-star mod is one copy now, and a star three more.
 *
 * Swept on the same 200 seasons (seeds 1000 on, Club, `npm run arena:sweep --
 * TIER_COST=…`), a rival's ship at race sixteen and who takes the title:
 *
 *   1, 2, 3   19.2 stars, 4.4 mods at three stars; stage-one leader 24%
 *   2, 3, 4   16.1 stars, 2.7 at three; race-one winner 18%, leader 32%
 *   2, 3, 5   15.4 stars, 2.3 at three; 23%, 30%
 *   3, 4, 5   13.7 stars, 1.5 at three; 23%, 36%
 *
 * Nobody is bare on the first pacing lap at any of them, and everybody ends
 * on nine mods and nine credits. Two, three, four is the one inside every
 * band it was asked to meet (15 to 19 stars at the end, under 15 credits
 * unspent, the snowball no worse than the 24% and 43% it was), and six
 * credits at the start is exactly three first-tier parts for three slots.
 * One, two, three has the smaller snowball and is the other candidate: the
 * whole table is in DESIGN.md.
 */
export const TIER_COST = [2, 3, 4] as const;
export const REROLL_COST = 1;
export const SHOP_SIZE = 5;
/** Selling a mod gives back what its copies cost, less this. A spare still waiting sells for what it cost. */
export const SELL_LOSS = 1;

/**
 * Copies in a mod of one star, two and three: one, and `KIT` more for each
 * star after. Seven for three stars.
 */
export const COPIES_FOR = [1, 1 + KIT, 1 + 2 * KIT] as const;

/**
 * Chance of each tier in a shop offer, by how many slots the ship has.
 *
 * **A ship of three slots is offered the first tier and nothing else.** That
 * was decided when three alike made a mod — nineteen different components in
 * the opening window made who had a kit by race one a lottery — and on a
 * number that turned out to be wrong, so it was measured again under the rule
 * as it is, on 200 seasons (seeds 1000 on, Club): with 72/28, 85/15 or
 * 60/32/8 in the opening shop, the race-one winner takes the title +3 ±4,
 * -2 ±3 and +7 ±4 points more often and the stage-one leader -4 ±4, -5 ±5 and
 * -2 ±5: nothing that is not noise. What does move is the first lap: a rival
 * goes into it with 2.7 mods on first-tier-only and 2.4, 2.5 and 2.2 on the
 * others, because six credits is three first-tier parts and not three of
 * anything dearer. So it stays, for a different reason: the first shop fills
 * the ship.
 */
export const SHOP_ODDS: Record<number, readonly [number, number, number]> = {
  3: [1, 0, 0],
  4: [0.58, 0.34, 0.08],
  5: [0.46, 0.38, 0.16],
  6: [0.36, 0.4, 0.24],
  7: [0.28, 0.4, 0.32],
  8: [0.22, 0.4, 0.38],
  9: [0.18, 0.38, 0.44],
};

/** Paid to everyone who starts a race. */
export const BASE_INCOME = 6;
/**
 * On top, by finishing place.
 *
 * It was 4, 3, 2, 1 on a base of 5, and the winner took home eighty per cent
 * more to spend than the back of the field: winning bought winning. Points
 * are what a win is for. Credits now say only a little about it.
 */
export const PLACE_INCOME = [2, 1, 1, 0, 0, 0, 0, 0, 0, 0] as const;
/** One credit of interest for every this-many banked when the race starts... */
export const INTEREST_PER = 5;
/** ...up to this much. */
export const INTEREST_MOST = 3;

// ---------------------------------------------------------------------------
// THE SEASON
// ---------------------------------------------------------------------------

/**
 * Pacing laps: before the first race, this many short runs against two pace
 * ships that are slower than a bare hull. Nothing is scored. They are there so
 * that a season does not open on a race between ten ships with two parts each
 * — everybody, rivals included, has been paid and has shopped this many times
 * before anything counts.
 */
export const PACING_LAPS = 3;
/** How many laps of the circuit a pacing lap is. One: it is a warm-up. */
export const PACING_LENGTH = 1;
/** A pace ship's speed, acceleration and grip, as a share of a bare hull's. */
export const PACE_HANDICAP = 0.7;

export const FIELD = 10;
export const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1] as const;

// ---------------------------------------------------------------------------
// THE SEASON, AS ONE TABLE
//
// A season is a row of stages, and everything about its shape is a column
// here: every other number about when things happen is worked out from this
// table below it, and `phaseOf` (season.ts) is the one place that says what
// the season is waiting on. A shorter season or a fifth stage is a different
// table, not a different game. `tests/arena/tuning.test.ts` holds the
// derived numbers to what they were when they were written by hand.
// ---------------------------------------------------------------------------

/** One stage of a season. */
export interface StageDef {
  /** How many races it has. */
  readonly races: number;
  /** How many sides of the circuit fork while it is raced: dealt afresh for every stage. */
  readonly forks: number;
  /** Whether the ring grows in it, in the middle — after its solo run. */
  readonly grows: boolean;
  /**
   * THE SOLO RUN: after this many of its races everybody flies a straight
   * strip of obstacles, one at a time, against the clock. No points: it pays,
   * by place.
   */
  readonly solo: number;
  /**
   * How many racers with the fewest points are out after its last race; 0 for
   * none. **The cut falls on that race, before the dash that follows it** —
   * never after a reward run, which the owner found bad. See `playRound`.
   */
  readonly cut: number;
  /**
   * Whether its last race is followed by the dash. Every stage but the last
   * ends with new forks for the next and an augment for everyone still in,
   * dash or no dash.
   */
  readonly dash: boolean;
  /** What the points of its last race count for: the final's are doubled. */
  readonly weight: number;
  /**
   * Credits every championship race in it pays everybody on top of the race's
   * own pay: nothing in a full season. A sprint has half the races to build a
   * ship in, and this is what lets it be built.
   */
  readonly purse: number;
}

/**
 * Sixteen races, in four stages of four. It was ten, with two between one cut
 * and the next, and the owner found that too fast — a circuit was dealt and
 * gone before a ship had been built for it.
 *
 * Nobody is cut after the first stage: the owner wanted everybody to see one
 * whole stage — the solo run, the ring growing, the dash — before anybody is.
 * So two cuts, after the second stage and the third, three racers at each:
 * ten, seven, and a final four. The forks: none to begin with — the circuit
 * starts as the ring — and more in every stage after. The ring grows in the
 * first three.
 */
export const STAGES: readonly StageDef[] = [
  { races: 4, forks: 0, grows: true, solo: 2, cut: 0, dash: true, weight: 1, purse: 0 },
  { races: 4, forks: 2, grows: true, solo: 2, cut: 3, dash: true, weight: 1, purse: 0 },
  { races: 4, forks: 3, grows: true, solo: 2, cut: 3, dash: true, weight: 1, purse: 0 },
  { races: 4, forks: 4, grows: false, solo: 2, cut: 0, dash: false, weight: 2, purse: 0 },
];

/**
 * A sprint: about half a season, for a sitting rather than an evening. Nine
 * races in three stages of three — the ring, then forks, then a final — with
 * one cut and one dash. Everything else is the full season's rules: three
 * pacing laps, a solo run in every stage, the ring growing in the middle of
 * the first two stages, an augment at the end of every stage but the last,
 * the final's points doubled.
 *
 * Every race of it pays a purse of 6 on top, everybody alike: half the races
 * would otherwise build about two thirds of a ship. Measured 2026-12-15, the
 * rivals' ships at the last race, 30 seasons of each (Club, an All-rounder
 * in the seat): a full season's have 9 slots, 15.4 stars and 2.1 three-star
 * mods; a sprint's 9 slots and, with no purse, 10.1 stars and none three-star
 * (0.02); with 3, 11.2 and 0.2; with 6, 12.5 and 0.7; with 9, 13.5 and 1.3.
 * A set of four is raced by as many either way (61% to 63% of ships), and so
 * is every slot. Six is a doubled race pay and a ship that has most of its
 * stars and often one mod at three — not a full season's, which is the point
 * of playing one.
 *
 * The dash is after the first stage and the cut after the second, so a sprint
 * keeps the full season's promise that nobody is cut before seeing a whole
 * stage: the solo run, the ring growing and the dash. The cut takes three,
 * as every cut does, and seven fly the final.
 */
export const SPRINT_STAGES: readonly StageDef[] = [
  { races: 3, forks: 0, grows: true, solo: 2, cut: 0, dash: true, weight: 1, purse: 6 },
  { races: 3, forks: 2, grows: true, solo: 2, cut: 3, dash: false, weight: 1, purse: 6 },
  { races: 3, forks: 4, grows: false, solo: 2, cut: 0, dash: false, weight: 2, purse: 6 },
];

/** How long a season is: chosen before it starts, beside the league, and kept. */
export type SeasonLength = 'full' | 'sprint';
export const SEASON_LENGTHS: readonly SeasonLength[] = ['full', 'sprint'];
/** The length a season is when nothing says otherwise — and every season saved before there was a choice. */
export const DEFAULT_LENGTH: SeasonLength = 'full';

/**
 * A season's shape: its table of stages, and everything about when things
 * happen worked out from it. The season, the circuit and the screens read the
 * shape of the season being played (`shapeOf` in season.ts); the constants
 * below it are the full season's, for the tools and for what is the same
 * whatever the length.
 */
export interface SeasonShape {
  readonly length: SeasonLength;
  readonly stages: readonly StageDef[];
  /** How many races a season has. */
  readonly rounds: number;
  /** After these rounds (counted from one) a stage ends and the next begins: every stage end but the last. */
  readonly stageEnd: readonly number[];
  /** After these rounds the dash is flown. */
  readonly dashAfter: readonly number[];
  /** After these rounds the racers with the fewest points are out. */
  readonly cutAfter: readonly number[];
  /** How many sides have a fork at each stage. */
  readonly forksByStage: readonly number[];
  /** Which stages the ring grows in, from 0, in order. */
  readonly growing: readonly number[];
}

function shapeFrom(length: SeasonLength, stages: readonly StageDef[]): SeasonShape {
  /** After each stage, the number of races run so far: where each stage ends, counted from one. */
  const ends = stages.map((_, k) => stages.slice(0, k + 1).reduce((sum, stage) => sum + stage.races, 0));
  return {
    length,
    stages,
    rounds: ends[ends.length - 1] ?? 0,
    stageEnd: ends.slice(0, -1),
    dashAfter: ends.filter((_, k) => stages[k]?.dash === true),
    cutAfter: ends.filter((_, k) => (stages[k]?.cut ?? 0) > 0),
    forksByStage: stages.map((stage) => stage.forks),
    growing: stages.flatMap((stage, k) => (stage.grows ? [k] : [])),
  };
}

/** Every length of season there is, by name. */
export const SEASON_SHAPES: Readonly<Record<SeasonLength, SeasonShape>> = {
  full: shapeFrom('full', STAGES),
  sprint: shapeFrom('sprint', SPRINT_STAGES),
};
/** The full season's shape: what everything reads when it is not told which season it is in. */
export const FULL_SEASON = SEASON_SHAPES.full;

/** How many races a season has. */
export const ROUNDS = FULL_SEASON.rounds;
/** How many races there are in the first stage. Read by the tools; the season reads `STAGES`. */
export const STAGE_RACES = STAGES[0]?.races ?? 0;
/**
 * After these rounds (counted from one) a stage ends and the next begins:
 * every stage end but the last, which ends the season instead.
 */
export const STAGE_END: readonly number[] = FULL_SEASON.stageEnd;
/** After these rounds (counted from one) the dash is flown, the circuit is dealt new forks, and everybody takes an augment. */
export const DASH_AFTER: readonly number[] = FULL_SEASON.dashAfter;
/** After these rounds the racers with the fewest points are out. */
export const CUT_AFTER: readonly number[] = FULL_SEASON.cutAfter;
/** How many go at a cut: the most any stage's cut takes. What the page says; the season reads each stage's own. */
export const CUT_COUNT = Math.max(0, ...STAGES.map((stage) => stage.cut));
/** How many sides have a fork at each stage of the season. */
export const FORKS_BY_STAGE: readonly number[] = FULL_SEASON.forksByStage;
/** Which stages the ring grows in, from 0, in order: the first piece in the first of them, and so on. */
export const GROWING: readonly number[] = FULL_SEASON.growing;
/** How many times the ring grows in a season. */
export const GROW_STAGES = GROWING.length;
/** After how many of a stage's races its solo run comes, in the first stage. Read by the tools; the season reads `STAGES`. */
export const SOLO_AFTER = STAGES[0]?.solo ?? 0;
/** What the last race of the season counts for. */
export const FINAL_WEIGHT = STAGES[STAGES.length - 1]?.weight ?? 1;

/**
 * How wide a lane of the strip is. Every ship flies the strip alone, and the
 * runs are shown together, a lane each: wide enough that ten ships side by
 * side are ten ships and not a heap.
 */
export const SOLO_LANE = 18;
/** How far out of the middle of its lane a ship is ever drawn, when it has run wide. */
export const SOLO_SWAY = 4.5;
/** What a solo run pays, fastest first. Nothing below fifth. */
export const SOLO_PRIZE = [5, 4, 3, 2, 1] as const;
/** How many obstacles the strip has in the first stage, and how many more in each stage after. */
export const SOLO_OBSTACLES = 3;
export const SOLO_OBSTACLES_MORE = 1;
/**
 * The shape of the strip, in track units. Clear road from the line (`start`),
 * between one obstacle and the next (`gap`) and up to the gate (`home`); how
 * long a rock field, a storm and a well are — enough rock that one field is
 * most of a bare hull, and two are a wreck for a ship with nothing to take it;
 * a kink of the slalom, its radius and how many degrees it swings each way,
 * tight enough to run wide in, and the straight between two kinks; and past
 * the gate, room to slow down in, the turn for home and the road up to the
 * line again.
 */
export const STRIP = {
  start: 300,
  gap: 260,
  home: 340,
  rock: 420,
  storm: 300,
  well: 220,
  kink: [48, 30],
  betweenKinks: 24,
  runoff: 220,
  turn: 70,
  lead: 80,
} as const;

/**
 * THE SIMULATOR. A ship carrying one may pay this much to have the race it is
 * about to fly run this many times on other dice, and be told how it went.
 */
export const SIM_COST = 1;
export const SIM_RACES = 10;
/** At the end of a stage, everyone still in is offered this many augments and takes one. */
export const AUGMENT_CHOICES = 3;

// ---------------------------------------------------------------------------
// THE DASH
//
// At the end of every stage but the last: a different game for half a minute.
// Seen from above, a road that forks, and forks again, into sixteen — and a
// reward at the end of each. Everybody sets off up it, the bottom of the table
// first, and a reward belongs to the first ship to reach it. The player's ship
// is told left or right at each fork, and braked for the bends.
//
// It is meant to be easy. The one thing to work out is where to go.
// ---------------------------------------------------------------------------

/** How many times the road forks. Two to that many rewards: more than there are ships. */
export const DASH_FORKS = 4;
/** How wide the whole delta is at its far end, and how far it is from each fork to the next, nearest first. */
export const DASH_WIDTH = 1600;
export const DASH_RISE = [220, 200, 180, 160] as const;
/**
 * What is at the ends of the roads, one each. **Mostly credits and parts**,
 * as the owner asked: of sixteen, eight are credits and six are parts, and
 * there is one of experience and one of points. Which is where is dealt for
 * the stage.
 *
 * A part here is **one copy**, as the shop would sell it (2026-12-14): a mod
 * to a ship without one, a spare toward a star to a ship with. It used to be
 * a mod of three, and the cheap ones were worth the having; one copy of a
 * first-tier part is two credits' worth, the smallest thing on the table. So
 * the six are three dear and three middling — a third-tier copy is one a
 * small ship's shop will not show it for half a season.
 */
export const DASH_REWARDS = [
  { kind: 'credits', amount: 8 },
  { kind: 'credits', amount: 6 },
  { kind: 'credits', amount: 5 },
  { kind: 'credits', amount: 4 },
  { kind: 'credits', amount: 4 },
  { kind: 'credits', amount: 3 },
  { kind: 'credits', amount: 3 },
  { kind: 'credits', amount: 2 },
  { kind: 'part', tier: 3 },
  { kind: 'part', tier: 3 },
  { kind: 'part', tier: 3 },
  { kind: 'part', tier: 2 },
  { kind: 'part', tier: 2 },
  { kind: 'part', tier: 2 },
  { kind: 'xp', amount: 6 },
  { kind: 'points', amount: 2 },
] as const;
/**
 * How fast everything goes, as a share of what the same ship does in a race:
 * speed by this, and acceleration, braking and what a bend holds by the
 * square of it, so that a bend is the same bend and there is longer to see it
 * coming. A dash is steered by a thumb on each side of a phone.
 */
export const DASH_PACE = 0.6;
/** Seconds before the first ship is let go, and between one ship and the next: last in the table first. */
export const DASH_HOLD = 2;
export const DASH_STAGGER = 0.7;
/**
 * The clock. When it runs out, a ship that has not reached a reward nobody
 * else has is given one at random from what is left — as is a ship that got
 * to one too late.
 */
export const DASH_TIMER = 34;
/**
 * A bend taken a little too fast — up to this share over what it holds — only
 * eases the ship back to what it holds, this quickly.
 */
export const DASH_GRACE = 0.15;
export const DASH_EASE = 6;
/**
 * Taken faster than that, the ship runs wide: it is knocked down to this share
 * of what the bend holds and cannot pick speed up again for this long. Enough
 * that braking is the quicker way; not enough to be what decides anything.
 */
export const DASH_SLIP = 0.7;
export const DASH_STUN = 0.6;
/** A rival brakes this early: a share of the speed a perfect driver would carry. */
export const DASH_RIVAL = 0.94;
/** The brakes take a ship down to this share of its top speed and no further: it never stops on the road. */
export const DASH_BRAKE_FLOOR = 0.12;
/** How far apart the ships waiting to be let go are drawn. */
export const DASH_QUEUE_GAP = 26;
/**
 * What a point, a credit and a unit of experience are worth to a rival
 * choosing a reward — and a copy of a part, for each credit it would have
 * cost: half as much again, because a copy in the hand is one that did not
 * have to be found, and the shop charges a credit a look. And a point to a
 * rival who would be near the next cut, which is four races off whenever
 * there is a dash before one: two points at 5 is 10, above anything else on
 * the table (the dearest copy, 4 x 1.5 x 1.3 for a mod it has, is 7.8; the
 * most credits 8), so a rival near the cut goes for the points — a thing a
 * player can see it do and count on.
 *
 * Measured 2026-12-15 (`arena:sweep`, Club, 200 seasons, season against the
 * same season): at 8 nothing moves at all, because the points already come
 * first; at 2.2 — no different from a rival with nothing to fear — a ship is
 * wrecked 0.02 ±0.01 more a race, the Reactor build finishes 0.50 ±0.24
 * places better and the Aegis works 0.53 ±0.20 worse, and nothing else moves
 * by more than its noise. So it decides little but who chases the points, and
 * it is kept for being readable rather than for what it wins.
 */
export const DASH_WORTH = { points: 2.2, credits: 1, xp: 0.9, part: 1.5 } as const;
export const DASH_WORTH_AT_RISK = 5;
/** A copy of a mod a rival already has is a third of a star on it: worth this much more than a copy of something new. */
export const DASH_WORTH_OWNED = 1.3;

// ---------------------------------------------------------------------------
// THE RIVALS' JUDGEMENT
//
// Everything a rival weighs when it shops and when it takes an augment, in one
// block, so that a balance tool can change any of it by name
// (`npm run arena:sweep -- RIVAL_WEIGHTS.buyBar=1,1.2,1.4`). What a rival
// weighs on the road and in the dash is further up, with the rule it belongs
// to: `DOCK_TRUST`, `CREDIT_WORTH`, `CREDIT_HORIZON`, `CUT_MARGIN`,
// `DEBRIS_DREAD`, `FIRING_WORTH`, `DASH_RIVAL` and the `DASH_WORTH` three.
// `bots.ts` gives each style its name, its house and the parts it loves.
// ---------------------------------------------------------------------------

export const RIVAL_WEIGHTS = {
  /**
   * Per style: how much it wants each class of part (1 is indifferent), how
   * many rerolls it will pay for in one visit, and how much it will give up on
   * the track for money (1 is the ordinary amount).
   */
  styles: {
    racer: { lean: { drive: 2.5, aero: 1.7, bulwark: 0.9, arms: 0.6, tech: 1, nav: 0.8 }, rerolls: 1, greed: 0.5 },
    cornerer: { lean: { drive: 1.7, aero: 2.5, bulwark: 0.9, arms: 0.6, tech: 1, nav: 0.8 }, rerolls: 1, greed: 1 },
    // Armour first, but it still has to get round: defence is what it adds to
    // a ship that goes, not what it has instead of one.
    tank: { lean: { drive: 2, aero: 1.8, bulwark: 1.5, arms: 0.8, tech: 0.8, nav: 0.8 }, rerolls: 1, greed: 1 },
    gunner: { lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.9, tech: 1, nav: 1 }, rerolls: 2, greed: 1 },
    // Abilities, and the reactor to fire them often: whatever charges, it wants.
    engineer: { lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.5, tech: 1.25, nav: 1.2 }, rerolls: 1, greed: 1.5 },
    allrounder: { lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.1, tech: 1.1, nav: 1 }, rerolls: 1, greed: 1 },
    // The four who build a faction on purpose. Their lean is the all-rounder's,
    // near enough: what makes them different is whose badge they collect.
    helix: { lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.4, tech: 1.3, nav: 1 }, rerolls: 2, greed: 1 },
    forge: { lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.5, tech: 1, nav: 1 }, rerolls: 2, greed: 1 },
    aegis: { lean: { drive: 1.8, aero: 1.8, bulwark: 1.5, arms: 1, tech: 1.2, nav: 1 }, rerolls: 2, greed: 1 },
    drift: { lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.2, tech: 1.2, nav: 1 }, rerolls: 2, greed: 1 },
    // Since 2026-12-15: the two who build the new factions. Vault keeps money
    // and wants it to work; Tempo wants pace and the armour to keep it.
    vault: { lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1, tech: 1.2, nav: 1 }, rerolls: 1, greed: 1.5 },
    tempo: { lean: { drive: 2, aero: 1.8, bulwark: 1.5, arms: 0.8, tech: 1.1, nav: 1 }, rerolls: 2, greed: 0.7 },
  },
  /**
   * Everybody banks a little early — a racer who never does is simply poorer
   * by race four: this many credits kept, from this visit (counted from 0) up
   * to but not including that one. Not before the first race: six credits
   * banked is a bare hull on the grid.
   */
  bank: { credits: INTEREST_PER, from: 1, until: 4 },
  /**
   * Navigation is a part like any other until the circuit is about to fork.
   * From the visit before the last race of the first stage — race four; the
   * forks come at race five — a rival with none fitted wants its first `need`
   * times as much; and a second, when it has one, `spare` times.
   *
   * (These are the weights the rivals shopped by until 2026-12-14, kept to be
   * measured against: `RIVAL_BRAIN.values`. The brain's own timing is
   * `LEAGUES.navFrom`.)
   */
  nav: { from: (STAGE_END[0] ?? 0) - 1, need: 2.6, spare: 0.5 },
  /** What an offer has to be worth to be bought at all. */
  buyBar: 1.2,
  /** The last free place on the bench, to the first of something new: mostly it is kept for a second of something. */
  lastPlace: 0.5,
  /** Rerolls a rival will pay for on top of its own, while it has a pair waiting on a third. */
  huntRolls: 2,
  /** Credits a rival must have left over after paying for a reroll, or it does not roll. */
  rerollFloor: 1,
  /** How much more a racer wants a part of its own faction, and a part its style loves. */
  housePull: 1.35,
  lovedPull: 1.8,
  /** What a part of each tier is worth to it, before its price is taken into account. */
  tierWorth: [1, 1.45, 2.1],
  /** A spare toward a star: the first, the second, and the third, which is the one that does something. */
  kitPull: [1, 1.6, 2.6],
  /** A star on a mod already racing, against a mod there is a slot for. */
  starPull: 0.85,
  /** A mod there is no slot for yet, while there are still slots to be had. */
  benchedPull: 0.45,
  /** One short of a set is worth reaching for. */
  setReach: 1.3,
  /**
   * Money that pays later is worth less the less later there is: a Salvage Rig
   * is wanted `pull` times the share of the season still to come, and not at
   * all in the last `tail` races.
   */
  salvage: { pull: 1.6, tail: 2 },
  /**
   * Taking an augment. One that changes a rule scores `rule`, flat; one that
   * adds a stat scores the style's lean for that stat's class; an emblem
   * `finishes` when it completes a set and `idle` when it does not; and money
   * `moneyFloor` plus `moneySeason` times the share of the season left.
   */
  augment: { plain: 1, rule: 1.1, finishes: 1.6, idle: 0.4, moneyFloor: 0.8, moneySeason: 1.6 },
} as const;

// ---------------------------------------------------------------------------
// THE RIVALS' BRAIN
//
// A rival manages a ship. It values what the shop offers by what it would do
// for the ship it has — seconds a race — per credit it would still have to
// pay to have it built, and it buys, rerolls, sells, swaps and levels by that
// one number. Two things go into "what it would do":
//
//   - what the lap estimate can see (`estimateLap` in route.ts): speed,
//     acceleration, grip, running wide, the roads it could take; and
//   - what it cannot: armour, a tow, an ability, a set. Those are
//     `RIVAL_WORTH`, **measured, not guessed**: `npm run arena:worth` flies a
//     race with and without each thing in a full field and reports the places
//     and the seconds a race it was worth. The table below is that run (60
//     seasons from seed 1000, 2026-12-14): its **seconds a race**, less what
//     the lap estimate already sees. When a part is retuned, run the tool and
//     restate it: a rival is wrong about the game exactly as far as this
//     table is.
//
// **Seconds, not places.** A weapon wins its carrier places by what it costs
// the ships around it and gains it no time at all (a Pulse Laser: +0.56 of a
// place, -0.07 s). A field that buys by places shoots itself slower, and is
// easier to beat, not harder: against nine rivals valuing by the places
// column a pace-per-credit searcher took 33% of titles, against nine that
// believed none of the table 23% (60 seasons each, seeds 1000 on). So what a
// rival counts is the time a thing gains the ship that carries it — and a
// rival carries a gun because it is who that rival is (`RIVAL_MINDS`), not
// because the sums say to.
//
// No race is ever flown inside a visit to the shop.
// ---------------------------------------------------------------------------

export const RIVAL_WORTH = {
  /**
   * What a mod is worth that a lap estimate does not show, in seconds a race
   * gained by the ship that carries it, at one, two and three stars. A part
   * not named is worth what its lap says.
   *
   * The weapons (2026-12-15): a hit that reaches the hull speeds its shooter
   * (`HIT_GAIN`), and measured (`arena:worth`, 60 seasons) a one-star weapon
   * now gains its own ship −0.27 to 0.00 s a race in seconds and 0.42 to 1.39
   * places — the places are what it costs the ships it hits. A rival buys for
   * its own race, so these are small: set at what rivals counted for them
   * before, a field of nine bought armour against nine guns and a ship was
   * wrecked twice a race; at these it is once.
   */
  parts: {
    afterburner: [0.5, 0.65, 0.8],
    'hull-plating': [0.36, 0.5, 0.64],
    'shield-cell': [0.3, 0.45, 0.6],
    'repair-drone': [0.5, 0.7, 0.9],
    'reactive-armor': [0.4, 0.45, 0.5],
    emp: [0.25, 0.35, 0.45],
    'pulse-laser': [0.1, 0.15, 0.2],
    'missile-rack': [0.06, 0.09, 0.12],
    'mine-layer': [0.05, 0.07, 0.09],
    'shock-lance': [0.05, 0.08, 0.1],
    'bounty-hook': [0.05, 0.08, 0.1],
    capacitor: [0.04, 0.1, 0.16],
    'tow-scoop': [0.37, 0.6, 0.8],
    jammer: [0.4, 0.4, 0.4],
    'debris-scanner': [0.1, 0.13, 0.16],
    'race-uplink': [0, 0.1, 0.2],
    'evasion-plotter': [0.15, 0.45, 0.75],
  } as Readonly<Record<string, readonly [number, number, number]>>,
  /**
   * A set at its three levels, to any ship: since 2026-12-15 every set does
   * something without a weapon or an ability (a Helix ship surges anyway, a
   * Forge set is plating), so the brain no longer counts Forge and Helix as
   * nothing to a ship that cannot fire them.
   *
   * Measured by `arena:worth` (60 seasons, emblems switched on in a full
   * field, places a race each step gains, two / four / six): Helix 0.34 /
   * 0.64 / 0.87, Forge 0.40 / 0.53 / 0.04 (armed; the plating was added after,
   * and is counted here at what Hull Plating's hull is to a rival), Aegis
   * 0.70 / 0.45 / 0.04, Drift 0.64 / 0.43 / 0.02, Vault 0.02 / 0.05 / −0.06,
   * Tempo 0.50 / 0.07 / −0.05. A place a race is about 1.3 s of a rival's
   * lap estimate, which these are added to; but the numbers are not that
   * alone. They are what put each set on the ships at the last race of a
   * Club season (200 seasons): a house team flies its own set and the other
   * eight are free to, and Vault's and Tempo's are put higher than they
   * measure — Vault's sets pay in money a race cannot see, and Tempo's six
   * carries momentum into the next — so that a ship that has two of either
   * goes on to four now and then: 6% and 5% of ships at the end, against 9%
   * to 22% for the other four.
   */
  sets: {
    helix: [0.2, 0.55, 1.0],
    forge: [0.28, 0.7, 0.75],
    aegis: [0.7, 1.3, 1.36],
    drift: [0.57, 0.91, 0.96],
    vault: [0.4, 0.9, 0.95],
    tempo: [0.35, 0.75, 1.2],
  },
  /**
   * An augment that changes the ship. Four were cut on 2026-12-15 (+18 Grip
   * to +10, +22 Accel to +12, +70 Hull to +45, wrecks half as long to 70% as
   * long): Downforce is this table's old figure scaled by what its cut did to
   * the measured seconds (0.93 to 0.47, 40 seasons), the other three scaled by
   * the cut itself. Hot Restart and Cadence are that run's seconds, Underdog
   * its scaled to +12%. Keystone and Reserves are worth the set steps they
   * reach, as an emblem is, and the money ones what their money would buy
   * (`brain.ts`).
   */
  augments: {
    'launch-control': 0.54,
    downforce: 0.54,
    'hot-restart': 0.14,
    cadence: 0.1,
    underdog: 0.12,
    overtuned: 0.63,
    'second-wind': 0.34,
    reinforced: 0.35,
    deflectors: 0.52,
    'steady-hands': 0.5,
    slipstreamer: 0.46,
    'clean-air': 0.33,
    overclock: 0.03,
  } as Readonly<Record<string, number>>,
  /**
   * What a credit in hand is worth, in seconds a race for as long as it is
   * held: a credit a race from the first lap was worth 0.46 of a place a race
   * over a season (`proposal-prematch-1.md` 6.1), and a racer paid that holds
   * nine or ten more on average.
   */
  creditPace: 0.04,
  /** A slot handed over, to a ship with a mod waiting for one; and to a ship with none waiting. */
  slot: [0.8, 0.3],
  /** Steering at all, on a circuit with forks, against taking whatever road comes. */
  steer: 0.6,
} as const;

/**
 * How the brain turns worth into a visit to the shop. Every league and every
 * rival shops by these; what differs between them is `LEAGUES` and
 * `RIVAL_MINDS`.
 */
export const RIVAL_BRAIN = {
  /**
   * 1: the rivals shop by worth (`brain.ts`). 0: by the weights they shopped
   * by until 2026-12-14 (`shopAs` in bots.ts), which are kept so that one can
   * be measured against the other on the same seasons:
   * `npm run arena:census -- --set RIVAL_BRAIN.values=0`.
   */
  values: 1,
  /**
   * Seconds a race, for each credit still to be paid, that a thing must be worth to be bought. It was
   * 0.075 when a mod was three components; with one copy a mod, a star is the dear thing — six to
   * twelve credits for half a second to a second — and at 0.075 a Works field hardly started one:
   * 14.0 stars a ship at race sixteen. Swept in Works over 100 seasons (seeds 1000 on): at 0.05 the
   * race is won 0.94 ±0.12 s sooner with 15.9 stars, at 0.03 1.01 ±0.11 s sooner with 16.6, and at
   * 0.11 1.15 s later. The quicker field is the better-shopping one.
   */
  bar: 0.05,
  /**
   * For a rival that spends down, the bar falls away over its last visits — a credit kept past the
   * end bought nothing: with this many visits still to come after this one it is the whole bar, with
   * none it is nothing.
   */
  barFades: 3,
  /** Rerolls a rival that spends down will pay for on its last visit, while it has the money. */
  lastRolls: 20,
  /**
   * The first spare toward a star holds a bench place for as long as the other two take to find: on top
   * of the chance they are found at all (worked out from the shop's odds), it is marked down to this.
   */
  firstSpare: 0.8,
  /**
   * Paid rerolls a visit a rival counts on when it works out the chance that the rest of a star turns
   * up: its own, but no more than this — the money for thirty is not there every visit.
   */
  rollsCounted: 3,
  /**
   * A mod for a slot the ship does not have yet, while there are slots to come: its worth, times this —
   * and times this again for every mod already on the bench waiting for one.
   */
  slotToCome: 0.7,
  /** A benched mod goes onto a full ship in place of another when the ship is this many seconds a race better for it. */
  swapBar: 0.03,
  /** Credits a rival must have beyond the price of a reroll before it pays for one. */
  rerollFloor: 2,
  /** And on its last visit, when there is nothing to keep money for: this many. */
  lastFloor: 1,
  /**
   * The visit (named by the race it comes before, from 0) from which a rival pays to look again for
   * anything at all. Before it, only for the spare that makes a star.
   */
  rollFrom: 3,
  /** Paid rerolls a visit on top of its own while one spare short of a star, in a league that rerolls at all. */
  huntRolls: 2,
  /** With money and nothing to buy, it buys experience when it holds this much more than the price. */
  xpSpare: 6,
  /**
   * In the last `spendFrom` visits a rival keeps nothing back, and a star
   * it could not see finished in the visits left is not started.
   */
  spendFrom: 2,
  /**
   * A rival with this many credits or more in hand gives up no time on the
   * road for money: it has more than it is spending already.
   */
  flush: 12,
  /**
   * A part of the faction a works team builds is worth this share of what a
   * signature mod is (`LEAGUES.pride`) to it, on top of what it does.
   */
  housePride: 0.4,
  /**
   * A works team values its own set this much more than it is worth. It was
   * 1.4; at 3.5 (2026-12-15) a house team that is in a season ends it with
   * its own four 92% of the time for Helix, 76% Drift, 71% Forge, 60% Aegis,
   * 58% Vault and 58% Tempo (40 seasons, Club, cut or not).
   */
  houseSet: 3.5,
  /**
   * What an augment's money is worth to a rival choosing one. Credits a race (`income`), a free reroll
   * a shop (`rerolls`) and a higher cap on interest (`interest`) pay once for every `perRace` races
   * left — the interest for a rival that is not a saver at `interestIdle` of that — and credits handed
   * over now are worth all of themselves while there are `creditsLife` races left to spend them in.
   * An emblem that reaches no set step it can use is worth `emblemIdle` seconds a race.
   */
  augment: { perRace: 2, creditsLife: 4, interestIdle: 0.25, emblemIdle: 0.05 },
  /** A rival with this much nerve or more is called bold: one to race another for a dash reward (`personaOf`). */
  boldNerve: 0.2,
};

/** How a rival handles money. */
export type Economy = 'spender' | 'saver' | 'roller' | 'leveller';

/**
 * The four ways with money. `keep` credits are held back from visit `from` up
 * to but not including visit `until` (a visit is named by the race it comes
 * before, from 0), unless the rival is near the cut. `rolls` is how many more
 * rerolls a visit it will pay for than its league allows; `xpFirst`, whether
 * the visit from which spare money goes on experience before it goes on rerolls.
 *
 *   spender   everything, every visit: quick early, and nothing in reserve.
 *   saver     banks five for the interest through the first stage, and
 *             spends it when the circuit forks.
 *   roller    rerolls for the third spare: stars on cheap mods, early.
 *   leveller  from the visit `xpFirst` on (0 is never), buys experience a mod
 *             early — once a visit, as soon as its ship is one mod short of
 *             full: a bigger ship and dearer offers, sooner.
 */
export const ECONOMIES: Record<Economy, { keep: number; from: number; until: number; rolls: number; xpFirst: number }> = {
  spender: { keep: 0, from: 0, until: 0, rolls: 0, xpFirst: 0 },
  saver: { keep: 5, from: 1, until: 5, rolls: 0, xpFirst: 0 },
  roller: { keep: 0, from: 0, until: 0, rolls: 3, xpFirst: 0 },
  leveller: { keep: 0, from: 0, until: 0, rolls: 0, xpFirst: 4 },
};

/**
 * Who each rival is: the parts it reaches for (its **signature** — wanted
 * more than they are worth, never sold, and what a player learns to expect
 * from it), its way with money, how much it gives up on the road for credits
 * (`greed`, 1 the ordinary amount), and its **nerve** in the dash: the chance
 * that it goes for the reward it wants most although somebody let go before
 * it wants that one too, and how late it brakes (a share of the speed a
 * perfect driver would carry into a bend; `DASH_RIVAL` is the ordinary one).
 */
export const RIVAL_MINDS: Record<
  'racer' | 'cornerer' | 'tank' | 'gunner' | 'engineer' | 'allrounder' | 'helix' | 'forge' | 'aegis' | 'drift' | 'vault' | 'tempo',
  { signature: readonly string[]; economy: Economy; greed: number; nerve: number; brakes: number }
> = {
  racer: { signature: ['ion-thruster', 'torque-coil', 'fusion-drive'], economy: 'spender', greed: 0.5, nerve: 0.25, brakes: 0.97 },
  cornerer: { signature: ['air-brake', 'winglets', 'ground-effect'], economy: 'leveller', greed: 1, nerve: 0.1, brakes: 0.98 },
  tank: { signature: ['hull-plating', 'shield-cell', 'repair-drone'], economy: 'saver', greed: 1, nerve: 0.05, brakes: 0.92 },
  gunner: { signature: ['pulse-laser', 'missile-rack', 'emp'], economy: 'roller', greed: 1, nerve: 0.3, brakes: 0.95 },
  engineer: { signature: ['capacitor', 'afterburner', 'repair-drone'], economy: 'leveller', greed: 1.5, nerve: 0.15, brakes: 0.93 },
  allrounder: { signature: [], economy: 'spender', greed: 1, nerve: 0.12, brakes: 0.94 },
  helix: { signature: ['pulse-laser', 'gyro', 'afterburner'], economy: 'roller', greed: 1, nerve: 0.18, brakes: 0.94 },
  forge: { signature: ['air-brake', 'missile-rack', 'fusion-drive'], economy: 'spender', greed: 1, nerve: 0.22, brakes: 0.95 },
  aegis: { signature: ['shield-cell', 'ion-thruster', 'emp'], economy: 'saver', greed: 1, nerve: 0.08, brakes: 0.93 },
  drift: { signature: ['torque-coil', 'debris-scanner', 'tow-scoop'], economy: 'roller', greed: 1, nerve: 0.2, brakes: 0.96 },
  // Spends, since 2026-12-15: banking for interest as well as holding for its set left it last, cut at race eight
  // in 52% of the seasons it was drawn for, with 33 credits unspent at the end. Its money is in its set and its parts.
  vault: { signature: ['keel', 'strongbox', 'governor'], economy: 'spender', greed: 1, nerve: 0.1, brakes: 0.94 },
  tempo: { signature: ['flywheel', 'trim-vanes', 'crash-cage'], economy: 'spender', greed: 0.7, nerve: 0.15, brakes: 0.96 },
};

// ---------------------------------------------------------------------------
// THE LEAGUES
//
// Chosen before a season. **A league is how well the rivals shop** — never
// what they are paid, because a rival that is paid more cannot be learned
// from. Every rival in every league has the same income, the same shop odds
// and the same parts as the player.
//
//   rerolls   paid rerolls a visit, at most. Rookie's is 1 and its idle 0
//             since 2026-12-15 (they were 0 and 4): the casual buyer who
//             rerolls took 70% of Rookie titles, and takes 56% ±3.5; the one
//             who never rerolls reaches race nine 67% ±3.3 of the time, where
//             it was 70% (`arena:ladder --league rookie`, 200 seasons). Three
//             rerolls was no better (58%); levelling made Rookie a wall (the
//             casual reached race nine 9% of the time).
//   spread    how much of `RIVAL_WORTH.parts` and `.sets` it believes: what
//             the lap estimate cannot see — armour, a tow, an afterburner, a
//             set. 0 is a rival that buys only what makes its own lap quicker
//             (and the parts it is known by); 1 is one that believes the
//             whole table. While three alike made a mod, believing it was
//             the worse shopping — a rival that wanted everything collected
//             eight things on a bench with room for five and finished few.
//             Now there is nothing to finish, and it cuts both ways: a
//             field that believes all of it wins its own races sooner, and
//             has spent on armour what it would have spent on guns. When
//             that was first measured (2026-12-14) it was the difference
//             between Club and Works: the pace-per-credit searcher took 14%
//             of titles from a field at 0.3, 15% at 0.6 and 28% at 1. **It
//             is not any more** (2026-12-15, the code as it is, 100 seasons
//             each, seeds 1000 on): from a Works field at 0.3, 0.6 and
//             1 the searcher takes 13%, 14% and 15% (±3.5), and the field at
//             1 wins its races 0.43 ±0.09 s sooner than at 0.3 (at 0, 0.26
//             ±0.10 s later) with 0.59 wrecks a ship a race for 0.83. Works
//             was left at 0.3: its acceptance holds, and the guns are what
//             a Works race looks like. What separates Club from Works
//             is `fancy`, below. In Club, with its favourites, 200 seasons
//             each at 0.5, 0.8 and 1: the searcher takes 33%, 37% and 35%
//             (±3.4, so nothing), and a ship is wrecked 0.93, 0.79 and 0.72
//             times a race — a rival that believes less of the table buys
//             less armour. Club stays at 1: nothing was gained by moving it.
//   pride     seconds a race a **signature** mod is worth to its rival on top
//             of what it does, for each star: how far it will go to be itself.
//             A rival with none is nine of the same shopper; one with a lot
//             flies its guns whether or not they are good. In a Club field,
//             on the same 100 seasons (seeds 1000 on): at 0.4, 0.7 and 1.1 a
//             ship is wrecked 0.31, 0.48 and 0.74 times a race, a rival has
//             two of its signature mods fitted by race six 72%, 87% and 97%
//             of the time, and the race is won 0.4 s sooner, then 0.4 s
//             later. 0.7 it is: near the game the owner played for wrecks
//             (0.64), and a rival is itself nearly nine times in ten. (It
//             was being raised to 1.1 when three alike made a mod and a
//             signature was hard to come by; one copy a mod made it easy,
//             and 1.1 is now only more guns. All of that was measured before
//             Club's rivals had favourites: as Club is now a ship is wrecked
//             0.72 times a race at 0.7, and a rival has two signature mods
//             by race six 79% of the time.)
//   misjudge  how wrong it is about what things are worth: each rival, each
//             season, likes each part more or less than it should by a factor
//             drawn from its own dice, e^(misjudge × a normal draw). It only
//             reorders what the rival buys first: the ship it ends with is
//             nearly the same ship. Club's was 0.5 until 2026-12-16; at 1 the
//             twelve rivals are more alike, because each one's dice say more
//             about its ship than its style does: with that day's other
//             changes, their average ranks ran 2.59 best to worst at 0.5 and
//             1.89 at 1 (100 seasons), and the scripted players were where
//             they were. It is how Club's rivals shop worse than Works'.
//   fancy     what it **believes** a part is worth that it is not, in seconds
//             a race for each star: each rival, each season, a normal draw
//             from its own dice times this, for every part but the three it
//             is known by, and the same all season. It goes into what the
//             ship is worth to it, so everything follows: a rival fond of a
//             Capacitor this year buys one, fits it, keeps it and stars it,
//             and one that thinks little of a Gyro passes it by. 0 is a
//             rival with no favourites. This is the step
//             between Club and Works that a player can see on a rival's ship
//             and use: in Club each rival flies a part or two it should not.
//             It is what made Club a middle league. Of Rookie's handicaps
//             put into Club one at a time, only never levelling and never
//             selling moved a scripted regular (cut at race eight in 54% of
//             seasons; 22% and 32%), and they handed the searcher 79% and
//             70% of titles where it had 22% (100 seasons each); never
//             rerolling left the regular where it was. This moves the
//             regular and leaves a field to beat. 200 seasons each (seeds 1000 on, `arena:ladder
//             --league club`), Club at 0 and at 0.7, as it is: the casual
//             who rerolls reaches race nine 25% and 52% of the time; the
//             regular, who also buys experience, 40% and 65%, for 1% ±0.7
//             and 2% ±1.0 of titles; the searcher takes 23% ±3.0 and 35%
//             ±3.4 — and 38% ±3.4 at 0.5, so past a half it is the regular
//             that moves and not the searcher. A Works field given the same
//             0.7 gives the searcher 35% ±4.8 where it had 13% (100
//             seasons): this number is the whole step from Works to Club.
//             And the field is more level for it: the rivals' average ranks
//             run from 3.83 to 7.68 without and 4.43 to 6.44 with, and a
//             ship is wrecked 0.57 and 0.72 times a race (`arena:census`).
//   sells     1: a weak mod is swapped out for a better one and sold.
//   spends    1: it spends down before the end; 0: it banks to the last.
//   idle      credits it leaves in its pocket every visit and never spends.
//   levels    1: it buys experience. 0: it never does, and its ship grows only
//             as fast as racing grows it — two experience an outing, which is
//             a sixth slot by race eight and a seventh by the end. Since one
//             copy became a mod this is most of what shopping well is: a
//             one-star mod in a new slot is the best thing a credit buys.
//   navFrom   the visit (named by the race it comes before, from 0) from which
//             it wants a navigation mod. The circuit first forks at race five.
//   pace      a share of speed, acceleration and grip every rival is held to in
//             a race and a solo run. 1 is none. **This is not shopping, and a
//             league that has it must say so on its card**: `handicapOf`.
//   renown    what a season in it multiplies the pass's Renown by. Nothing in a
//             race reads it. 1 / 1.4 / 1.7 since 2026-12-15 (it was 1 / 1.5 /
//             2, set before anything was paid): chosen with the tables in
//             `meta/numbers.ts`, where the measurement is — a player who is
//             in the top four most seasons walks the pass in about twenty
//             seasons whichever league that is true of them in.
// ---------------------------------------------------------------------------

export interface LeagueDef {
  readonly name: string;
  readonly rerolls: number;
  readonly spread: number;
  readonly pride: number;
  readonly misjudge: number;
  readonly fancy: number;
  readonly sells: number;
  readonly spends: number;
  readonly idle: number;
  readonly levels: number;
  readonly navFrom: number;
  readonly pace: number;
  readonly renown: number;
}

export const LEAGUES: Record<'rookie' | 'club' | 'works', LeagueDef> = {
  rookie: { name: 'Rookie', rerolls: 1, spread: 1, pride: 0.8, misjudge: 1.2, fancy: 0, sells: 0, spends: 0, idle: 0, levels: 0, navFrom: 8, pace: 1, renown: 1 },
  club: { name: 'Club', rerolls: 3, spread: 1, pride: 0.7, misjudge: 1, fancy: 0.7, sells: 1, spends: 1, idle: 0, levels: 1, navFrom: 2, pace: 1, renown: 1.4 },
  works: { name: 'Works', rerolls: 30, spread: 0.3, pride: 0.7, misjudge: 0.05, fancy: 0, sells: 1, spends: 1, idle: 0, levels: 1, navFrom: 0, pace: 1, renown: 1.7 },
};

/** The league a season is in when nobody has said. */
export const DEFAULT_LEAGUE: 'rookie' | 'club' | 'works' = 'club';

/**
 * The league the new-season sheet has chosen the first time anybody sees it:
 * not `DEFAULT_LEAGUE`. A first season has to be one that can be survived by
 * somebody who has not found the reroll button yet, and that is the test: a
 * script that fits what is new, pace first, collects spares, and never
 * rerolls or buys experience (`casual`) should reach race nine at least half
 * the time. Measured on 200 seasons a script (seeds 1000 on, 2026-12-15,
 * `npm run arena:ladder -- --league L`): in Rookie it does 77% of the time,
 * in Club 15%; one that buys the leftmost thing it can afford (`novice`)
 * does 21% and 1%. Club is a middle league now and not a wall — the same
 * player who has found rerolls reaches race nine in 52% of Club seasons, and
 * with experience too in 65% — but it is the second league, not the first.
 * (Rookie is gentle to the point of a walkover for that player: 63% of
 * titles with rerolls alone.) Club and Works are on the same sheet, and what
 * was last chosen is remembered.
 */
export const FIRST_LEAGUE: 'rookie' | 'club' | 'works' = 'rookie';

// ---------------------------------------------------------------------------
// WHAT IS WORTH SAYING
//
// The results sheet says only what cost something. A ship is told it ran wide
// when that cost `wideLost` seconds or more; that it was slow on the straights
// or in the corners when it gave away more than `paceGap` seconds there to the
// best ship that went the same way; that its shields worked when they soaked
// `soaked` damage and the hull held; and that its armour had nothing to do
// when it carries `armoured` Bulwark mods and took under `hardlyHit`. At most
// `findings` things are said.
// ---------------------------------------------------------------------------

export const DEBRIEF = { wideLost: 0.3, paceGap: 0.4, soaked: 20, armoured: 2, hardlyHit: 40, findings: 4 } as const;
