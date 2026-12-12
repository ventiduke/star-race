// Every number the arena game is balanced on. One file, so a balance change is
// a one-file diff and nobody has to hunt for where a rule keeps its constant.
//
// Rates are written per second and distances in track units, because that is
// how a person reads them. The tick loop converts with DT.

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
/** A race that has not finished by now is called where it stands. */
export const RACE_LIMIT = 120;

/**
 * The road, for drawing: half its width, and the six lanes ships are drawn in.
 * Ships do not touch and a lane changes nothing about a race — it is only how
 * six ships in one place are shown as six. Pole takes the first, and so on.
 */
export const ROAD_HALF_WIDTH = 28;
export const LANES = [2.6, -2.6, 7.8, -7.8, 13, -13, 18.2, -18.2, 23.4, -23.4] as const;
/** Ships this close along the road are in company, and keep to their lanes. */
export const COMPANY = 36;
/** Off the grid for this far, everybody holds their lane. */
export const GRID_RUN = 120;
/** A pass this close to the start is the grid sorting itself out, not a pass. */
export const PASS_FROM = 120;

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
/** Nothing can hurt it while it is down, or for this long after it restarts. */
export const WRECK_GRACE = 1.5;

/** A debris field, in hull a second for as long as a ship is inside it. */
export const DEBRIS_DAMAGE = 30;

// ---------------------------------------------------------------------------
// THE ROUTE
//
// Three stretches of the lap can be flown more than one way. Which way is
// chosen in the garage and flown all race.
// ---------------------------------------------------------------------------

/** The navigation an arm needs before a ship may plan it: a dim one, and a dark one. */
export const NAV_FOR = [1, 2] as const;
/** What the first and second navigation systems cost. */
export const NAV_COST = [3, 5] as const;
/**
 * An ion storm: abilities charge this many times as fast inside one, and none
 * of them fires until the ship is out of it. It is where a ship reloads.
 */
export const STORM_CHARGE = 4;
/** A gravity well: a corner inside one is taken as if the ship had this many times its grip. */
export const WELL_GRIP = 1.25;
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
/** A missile is in the air this long before it lands. */
export const MISSILE_FLIGHT = 0.55;
/** A mine is live this long after it is dropped, and gone after LIFE. */
export const MINE_ARM = 0.4;
export const MINE_LIFE = 30;
/** Somebody has to be this close behind before a mine is worth dropping. */
export const MINE_TRIGGER = 160;
/** An EMP knocks this much charge out of every ability it catches. */
export const EMP_DRAIN = 0.6;

// ---------------------------------------------------------------------------
// THE CLASSES: what two and four of a kind are worth
// ---------------------------------------------------------------------------

export const SET_SIZES = [2, 4] as const;

export const SETS = {
  drive: [
    { speed: 10, text: '+10 Speed' },
    { speed: 24, accel: 12, text: '+24 Speed, +12 Accel' },
  ],
  aero: [
    { grip: 10, text: '+10 Grip' },
    { grip: 24, brake: 0.3, text: '+24 Grip, brakes 30% later' },
  ],
  bulwark: [
    { hull: 40, text: '+40 Hull' },
    { hull: 100, stall: 0.5, text: '+100 Hull, wrecks last half as long' },
  ],
  arms: [
    { damage: 0.3, text: 'Weapons hit 30% harder' },
    { damage: 0.5, range: 0.3, text: 'Weapons hit 50% harder and reach 30% further' },
  ],
  tech: [
    { reactor: 20, text: '+20 Reactor' },
    { reactor: 50, primed: true, text: '+50 Reactor, abilities start charged' },
  ],
} as const;

// ---------------------------------------------------------------------------
// THE FACTIONS: the other thing a part is
//
// Every part has a class, which says what it does, and a faction, which says
// who built it. Five classes by four factions is twenty: one part in every
// square. A faction's bonus is not more of a stat — it is a rule that ties
// different kinds of part together, so that a laser is a reason to want a
// thruster.
// ---------------------------------------------------------------------------

export const FACTION_SETS = {
  helix: [
    { surge: 0.1, surgeTime: 2, text: 'Firing any ability: +10% top speed for 2s' },
    { surge: 0.2, surgeTime: 2.5, hasten: 0.25, text: 'Surge is +20% for 2.5s, and abilities charge 25% faster' },
  ],
  forge: [
    { scorch: 0.25, scorchTime: 1.5, text: 'Your weapon hits slow the target 25% for 1.5s' },
    { scorch: 0.4, scorchTime: 2.5, damage: 0.25, text: 'Hits slow 40% for 2.5s, and weapons hit 25% harder' },
  ],
  aegis: [
    { shield: 25, regen: 2, shieldPace: 0.03, text: '+25 Shield that grows back twice as fast, and +3% pace while any shield is up' },
    { shield: 60, regen: 2, shieldPace: 0.08, text: '+60 Shield, and +8% pace while any shield is up' },
  ],
  drift: [
    { sling: 0.12, slingTime: 2, tow: 0.5, text: 'Passing a ship: +12% top speed for 2s. Tow 50% stronger' },
    { sling: 0.24, slingTime: 3, tow: 1, text: 'Slingshot is +24% for 3s, and the tow is twice as strong' },
  ],
} as const;

// ---------------------------------------------------------------------------
// THE ECONOMY
// ---------------------------------------------------------------------------

export const START_CREDITS = 6;
export const START_SLOTS = 3;
export const MOST_SLOTS = 7;
/**
 * The bench: parts bought and not fitted. They do nothing in a race — no
 * stats, no sets, no abilities — but they are owned, so copies still go onto
 * them, and they can be swapped onto the ship between races.
 */
export const BENCH_SIZE = 6;
/** What the fourth, fifth, sixth and seventh slots cost. */
export const SLOT_COST = [5, 7, 9, 12] as const;

/** What a part costs, by tier. */
export const TIER_COST = [2, 3, 5] as const;
export const REROLL_COST = 1;
export const SHOP_SIZE = 5;
/** Selling gives back what was paid, less this. */
export const SELL_LOSS = 1;

/** Copies to reach two stars, and three. */
export const COPIES_FOR = [1, 3, 9] as const;

/** Chance of each tier in a shop offer, by how many slots the ship has. */
export const SHOP_ODDS: Record<number, readonly [number, number, number]> = {
  3: [0.72, 0.28, 0],
  4: [0.58, 0.34, 0.08],
  5: [0.46, 0.38, 0.16],
  6: [0.36, 0.4, 0.24],
  7: [0.28, 0.4, 0.32],
};

/** Paid to everyone who starts a race. */
export const BASE_INCOME = 6;
/** On top, by finishing place. */
/**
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
export const PACE_HANDICAP = 0.8;

export const FIELD = 10;
export const ROUNDS = 10;
export const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1] as const;
/**
 * After these rounds (counted from one) the racers with the fewest points are
 * out. The first cut is after race four: long enough for a build to exist and
 * for one bad race not to be the whole story.
 */
export const CUT_AFTER = [4, 6, 8] as const;
/** How many go at each cut. Ten, eight, six, and a final four. */
export const CUT_COUNT = 2;
/** After a cut, everyone still in is offered this many augments and takes one. */
export const AUGMENT_CHOICES = 3;
/** The last race counts for this many times the points. */
export const FINAL_WEIGHT = 2;
