// What a race said about a build, in a few lines a player can act on.
//
// The race already kept the numbers — seconds lost to wrecks, seconds lost
// running wide, time on the straights and in the corners, what every ability
// did. This turns them into sentences, biggest cost first, each ending in the
// thing to reach for. Nothing here is estimated: every figure is counted off
// the race that was just run.

import type { ShipStats } from './build';
import { describe } from './describe';
import { effectAt } from './effect';
import { CLASS_NAME, PARTS } from './parts';
import type { Cause, Race, ShipReport } from './race';
import { DEBRIEF } from './tuning';

export interface Finding {
  readonly tone: 'bad' | 'good' | 'note';
  readonly title: string;
  readonly detail: string;
  /** Seconds this cost, for the bad ones: what they are sorted by. */
  readonly cost: number;
}

/** What one ability did, for the line under its part. */
export interface PartLine {
  readonly slot: number;
  readonly name: string;
  readonly text: string;
  /** True when it never fired or did nothing: worth saying, not worth hiding. */
  readonly idle: boolean;
}

export interface Debrief {
  readonly place: number;
  readonly of: number;
  /** "+1.8s behind Vex Ardo", or how far the winner won by. */
  readonly gap: string;
  readonly findings: readonly Finding[];
  readonly parts: readonly PartLine[];
}

const CAUSE_NAME: Record<Cause, string> = {
  laser: 'laser fire',
  missile: 'missiles',
  mine: 'mines',
  emp: 'an EMP',
  shock: 'shocks',
  debris: 'the debris field',
  reflect: 'your own shots thrown back',
};

/** A tenth is enough to say, except when the gap is smaller than that. */
const secs = (n: number): string => `${n.toFixed(Math.abs(n) < 0.1 ? 2 : 1)}s`;

/** Who or what did the most damage to this ship: "missiles from Vex Ardo". */
function worstSource(race: Race, ship: number, names: readonly string[]): string | undefined {
  const by = new Map<string, number>();
  for (const event of race.events) {
    if (event.kind !== 'hit' || event.ship !== ship) continue;
    const who = event.other >= 0 ? names[event.other] : undefined;
    const label =
      event.what === 'debris' || event.what === 'reflect' || who === undefined
        ? CAUSE_NAME[event.what]
        : `${CAUSE_NAME[event.what]} from ${who}`;
    by.set(label, (by.get(label) ?? 0) + event.amount);
  }
  let best: string | undefined;
  let most = 0;
  for (const [label, amount] of by) {
    if (amount > most) {
      most = amount;
      best = label;
    }
  }
  return best;
}

function partLines(report: ShipReport, stats: ShipStats): PartLine[] {
  return stats.abilities.map((fitted, i) => {
    const uses = report.uses[i] ?? 0;
    const worth = Math.round(report.worth[i] ?? 0);
    const name = fitted.part.name;
    if (uses === 0) {
      const why =
        fitted.ability.id === 'laser' || fitted.ability.id === 'missile'
          ? 'nobody was in range ahead'
          : fitted.ability.id === 'mine'
            ? 'nobody was chasing'
            : fitted.ability.id === 'repair'
              ? 'the hull never needed it'
              : fitted.ability.id === 'emp'
                ? 'nobody came close'
                : 'it never had the room';
      return { slot: fitted.slot, name, text: `Never fired — ${why}.`, idle: true };
    }
    switch (fitted.ability.id) {
      case 'boost':
        return { slot: fitted.slot, name, text: `Burned ${uses}× for ${secs(report.boostTime)}.`, idle: false };
      case 'repair':
        return { slot: fitted.slot, name, text: `Patched ${worth} hull over ${uses} repairs.`, idle: false };
      default:
        return {
          slot: fitted.slot,
          name,
          text: worth > 0 ? `Fired ${uses}×, ${worth} damage.` : `Fired ${uses}× and hit nothing.`,
          idle: worth === 0,
        };
    }
  });
}

/** `forks` is how many forks the circuit had: what there was to navigate. */
/** The part that steadies a ship, and what one star of it does: the debrief's advice is written from its numbers. */
const STEADIER = ((): { name: string; says: string } => {
  const part = PARTS.find((p) => p.gives.steady !== undefined);
  const fact = part === undefined ? undefined : describe(effectAt(part.gives, 1)).find((f) => f.key === 'steady');
  return { name: part?.name ?? 'steadier part', says: fact?.long ?? 'runs wide less' };
})();

export function debriefOf(race: Race, ship: number, names: readonly string[], forks = 0): Debrief {
  const report = race.reports[ship] as ShipReport;
  const stats = race.stats[ship] as ShipStats;
  const field = race.reports;
  const findings: Finding[] = [];

  // --- What it cost ---------------------------------------------------------
  if (report.wrecks > 0) {
    const source = worstSource(race, ship, names);
    findings.push({
      tone: 'bad',
      title: `Wrecked ${report.wrecks === 1 ? 'once' : `${report.wrecks}×`} — ${secs(report.wreckLost)} lost`,
      detail: `${source === undefined ? 'Damage' : `Mostly ${source}`}. More Hull or a Shield would have kept it running.`,
      cost: report.wreckLost,
    });
  }
  if (report.wide > 0 && report.wideLost >= DEBRIEF.wideLost) {
    findings.push({
      tone: 'bad',
      title: `Ran wide ${report.wide}× — ${secs(report.wideLost)} lost`,
      // Not said to a ship that is already steadied: it has the steadier, and wants to know what more there is.
      detail:
        stats.steady < 1
          ? `Already down to ${Math.round(stats.steady * 100)}% of a bare hull's chance. More stars on a ${STEADIER.name} cut it further.`
          : `A ${STEADIER.name} at ★: ${STEADIER.says}.`,
      cost: report.wideLost,
    });
  }

  // --- Where the pace was -----------------------------------------------------
  // Against the ships that went the same way round: a lane is all bend and a
  // loop is twice the corners, and a ship that took one is not slow for it.
  const mine = (race.plans[ship] ?? []).join(',');
  const others = field.filter(
    (r) => r.ship !== ship && r.finished && (race.plans[r.ship] ?? []).join(',') === mine,
  );
  if (others.length > 0 && report.finished) {
    const bestStraight = others.reduce((a, b) => (b.straightTime < a.straightTime ? b : a));
    const bestCorner = others.reduce((a, b) => (b.cornerTime < a.cornerTime ? b : a));
    const straightGap = report.straightTime - bestStraight.straightTime;
    const cornerGap = report.cornerTime - bestCorner.cornerTime;
    if (straightGap > DEBRIEF.paceGap && straightGap >= cornerGap) {
      findings.push({
        tone: 'bad',
        title: `Slow on the straights — ${secs(straightGap)} behind ${names[bestStraight.ship] ?? 'the best'}`,
        detail: `Speed for the long ones, Accel for the short ones. ${CLASS_NAME.drive} parts.`,
        cost: straightGap,
      });
    } else if (cornerGap > DEBRIEF.paceGap) {
      findings.push({
        tone: 'bad',
        title: `Slow in the corners — ${secs(cornerGap)} behind ${names[bestCorner.ship] ?? 'the best'}`,
        detail: `Grip. ${CLASS_NAME.aero} parts.`,
        cost: cornerGap,
      });
    }
    if (straightGap <= 0) {
      findings.push({ tone: 'good', title: 'Quickest on the straights', detail: '', cost: 0 });
    }
    if (cornerGap <= 0) {
      findings.push({ tone: 'good', title: 'Quickest through the corners', detail: '', cost: 0 });
    }
  }

  // --- What worked ------------------------------------------------------------
  if (report.wrecksCaused > 0) {
    // What did it: a weapon, or armour throwing a rival's own shots back. A ship with no gun has no "weapons".
    const thrown = race.events.filter(
      (event) => event.kind === 'wreck' && event.other === ship && event.what === 'reflect',
    ).length;
    const by = thrown === 0 ? 'Your weapons' : thrown >= report.wrecksCaused ? 'Your armour' : 'Your weapons and armour';
    findings.push({
      tone: 'good',
      // Wrecks, not rivals: the same rival can be wrecked twice.
      title: `${by} wrecked ${report.wrecksCaused === 1 ? 'a rival' : `rivals ${report.wrecksCaused}×`}`,
      detail: `${Math.round(report.dealt)} damage dealt.`,
      cost: 0,
    });
  }
  if (report.absorbed >= DEBRIEF.soaked && report.wrecks === 0) {
    findings.push({
      tone: 'good',
      title: `Shields soaked ${Math.round(report.absorbed)} damage`,
      detail: 'And the hull held.',
      cost: 0,
    });
  }
  // Tempo: when the momentum was built, and how often it went.
  if (stats.tempo > 0) {
    const lost = report.momentumLost === 0 ? '' : `; lost it ${report.momentumLost === 1 ? 'once' : `${report.momentumLost}×`}`;
    findings.push(
      report.fullOn > 0
        ? {
            tone: 'good',
            title: `Built to full momentum by lap ${report.fullOn}${lost}`,
            detail: `+${Math.round(stats.tempo * 100)}% top speed at full. A wide, a wreck or a hit to the hull costs it: shields and steadiness keep it.`,
            cost: 0,
          }
        : {
            tone: 'note',
            title: `Never at full momentum${lost}`,
            detail: 'It builds over clean running. Wides, wrecks and hull hits kept taking it away: shields, Hull and steadier parts protect it.',
            cost: 0,
          },
    );
  }
  // Vault: what the money it held was worth on the road.
  if (report.hoarded > 0 || report.reserved) {
    const all = report.hoarded > 0 ? `+${Math.round(report.hoarded * 100)}% top speed all race from what you hold` : '';
    const last = report.reserved ? `+${Math.round(stats.reserve * 100)}% on the last lap` : '';
    findings.push({
      tone: 'good',
      title: `Ran on money: ${[all, last].filter((s) => s !== '').join(', ')}`,
      detail: report.hoarded > 0 ? 'Credits spent are pace given up: the hoard is paid on what is held as the race starts.' : '',
      cost: 0,
    });
  }
  const hit = Object.values(report.taken).reduce((sum, n) => sum + n, 0);
  const armoured = stats.types.bulwark;
  if (armoured >= DEBRIEF.armoured && hit < DEBRIEF.hardlyHit) {
    findings.push({
      tone: 'note',
      title: 'Hardly touched',
      detail: 'Your armour had nothing to do this race. Look at what the field is carrying before buying more.',
      cost: 0,
    });
  }

  // --- Navigation -------------------------------------------------------------
  if (forks > 0 && stats.nav === 0) {
    findings.push({
      tone: 'note',
      title: 'No Nav part: your roads were chosen at random',
      detail: `${forks === 1 ? 'One fork' : `${forks} forks`} on the circuit, and nobody steering at ${forks === 1 ? 'it' : 'any of them'}. Fit a ${CLASS_NAME.nav} part to choose.`,
      cost: 0,
    });
  }
  if (report.threaded > 0) {
    findings.push({
      tone: 'good',
      title: `Threaded the debris ${report.threaded === 1 ? 'once' : `${report.threaded}×`} untouched`,
      detail: '',
      cost: 0,
    });
  }
  // Whatever made them miss — a Jammer throwing off what was aimed, or an Evasion Plotter against anything.
  if (report.evaded > 0) {
    findings.push({
      tone: 'good',
      title: `${report.evaded === 1 ? 'A shot' : `${report.evaded} shots`} at you missed`,
      detail: '',
      cost: 0,
    });
  }

  const order: Record<Finding['tone'], number> = { bad: 0, note: 1, good: 2 };
  findings.sort((a, b) => order[a.tone] - order[b.tone] || b.cost - a.cost);

  // --- The gap ----------------------------------------------------------------
  const winner = field.find((r) => r.place === 1);
  const second = field.find((r) => r.place === 2);
  let gap: string;
  if (report.place === 1 && second !== undefined) {
    gap = second.finished ? `Won by ${secs(second.time - report.time)}` : 'Won';
  } else if (winner !== undefined && report.finished) {
    gap = `${secs(report.time - winner.time)} behind ${names[winner.ship] ?? 'the winner'}`;
  } else {
    gap = 'Did not finish';
  }

  return {
    place: report.place,
    of: field.length,
    gap,
    findings: findings.slice(0, DEBRIEF.findings),
    parts: partLines(report, stats),
  };
}
