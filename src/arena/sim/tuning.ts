// Every number the arena game is balanced on. One file, so a balance change is
// a one-file diff and nobody has to hunt for where a rule keeps its constant.
//
// Rates are written per second and distances in track units, because that is
// how a person reads them. The tick loop converts with DT.

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

// ---------------------------------------------------------------------------
// THE SHIP WITH NOTHING FITTED
// ---------------------------------------------------------------------------

/** Units a second flat out, before any Speed. */
export const BASE_TOP_SPEED = 86;
/** Units a second, per second, before any Accel. */
export const BASE_ACCEL = 58;
/** Sideways hold: a corner of radius r is taken at sqrt(grip * r). */
export const BASE_GRIP = 72;
/** How hard it slows. Not a stat: only a part moves it. */
export const BASE_BRAKE = 118;
export const BASE_HULL = 100;

/** What a point of each stat is worth, as a share of the base. */
export const SPEED_PER_POINT = 0.008;
export const ACCEL_PER_POINT = 0.022;
export const GRIP_PER_POINT = 0.005;
/** Reactor: 100 points charges every ability twice as fast. */
export const REACTOR_PER_POINT = 0.01;

// ---------------------------------------------------------------------------
// THE RACE
// ---------------------------------------------------------------------------

export const LAPS = 3;
/** The lights: nobody moves for this long, so the grid can be read. */
export const START_HOLD = 1.5;
/** How far apart grid slots are, along the road. */
export const GRID_GAP = 9;
/** A race that has not finished by now is called where it stands. */
export const RACE_LIMIT = 120;

/** A bend wider than this is a sweep, not a corner: nobody runs wide in it. */
export const TIGHT_RADIUS = 30;
/**
 * Running wide. At every tight corner a ship has this chance of overcooking
 * it. Nothing a stat does changes it — each stat does one thing — but a Gyro
 * does: that is what a Gyro is for.
 */
export const WIDE_CHANCE = 0.12;
/** What a wide ship keeps of its corner speed until the corner lets it go. */
export const WIDE_SPEED = 0.72;
/** How far off the line it is carried, to the outside. */
export const WIDE_REACH = 7;

/**
 * The tow. A ship close behind another on a straight is pulled along: a higher
 * top speed and more shove to reach it. It is what keeps a field together and
 * what makes the end of a straight the place a pass happens.
 */
export const TOW_RANGE = 34;
export const TOW_NEAREST = 3;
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
export const LIMP_SPEED = 14;
/** Nothing can hurt it while it is down, or for this long after it restarts. */
export const WRECK_GRACE = 1.5;

/** A debris field, in hull a second for as long as a ship is inside it. */
export const DEBRIS_DAMAGE = 30;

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
export const MINE_TRIGGER = 80;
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
    { damage: 0.2, text: 'Weapons hit 20% harder' },
    { damage: 0.5, range: 0.3, text: 'Weapons hit 50% harder and reach 30% further' },
  ],
  tech: [
    { reactor: 20, text: '+20 Reactor' },
    { reactor: 50, primed: true, text: '+50 Reactor, abilities start charged' },
  ],
} as const;

// ---------------------------------------------------------------------------
// THE ECONOMY
// ---------------------------------------------------------------------------

export const START_CREDITS = 6;
export const START_SLOTS = 3;
export const MOST_SLOTS = 7;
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
export const BASE_INCOME = 5;
/** On top, by finishing place. */
export const PLACE_INCOME = [4, 3, 2, 1, 0, 0] as const;
/** One credit of interest for every this-many banked when the race starts... */
export const INTEREST_PER = 5;
/** ...up to this much. */
export const INTEREST_MOST = 3;

// ---------------------------------------------------------------------------
// THE SEASON
// ---------------------------------------------------------------------------

export const FIELD = 6;
export const ROUNDS = 8;
export const POINTS = [10, 7, 5, 3, 2, 1] as const;
/** After these rounds (counted from one) the racer with the fewest points is out. */
export const CUT_AFTER = [3, 5, 7] as const;
/** The last race counts for this many times the points. */
export const FINAL_WEIGHT = 2;
