// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { describe as said, partText, setShort, setText } from '../../src/arena/sim/describe';
import { starsOf } from '../../src/arena/sim/build';
import { costOf, garageStats, landsOn, newGarage, waitingOf, whyNot, type Garage } from '../../src/arena/sim/garage';
import { CLASS_NAME, FACTION_NAME, PARTS, partById, type Faction } from '../../src/arena/sim/parts';
import { COPIES_FOR, FACTION_SETS, KIT, SET_ADDS, SET_SIZES, SHOP_SIZE } from '../../src/arena/sim/tuning';
import { cardFactsOf, factsOf, RULE_LINE, wordOf } from '../../src/arena/ui/partText';
import { arrivalOf, arrivalText, outcomeOf, refusalOf, setRule, shopHtml, spareComponent, stepOf, wayOut } from '../../src/arena/ui/shop';

// The owner, 2026-12-14: "Not seeing all the info on the cards made it impossible to scan my five
// options quickly, I had to tap each one." So: five cards, everything on each, one tap to buy.
//
// What a copy does when it is bought is the sim's rule (`landsOn`), and that rule is being changed
// while these are written. Nothing here says which rule is in force: every garage is made by hand
// for the outcome it is about, and where the two rules need different garages for the same outcome
// the test takes whichever one the sim of the day agrees with.

const mod = (id: string, star: 1 | 2 | 3 = 1) => ({ id, copies: COPIES_FOR[star - 1] as number });
const spares = (id: string, n: number): string[] => Array.from({ length: n }, () => id);

const garage = (change: Partial<Garage> = {}): Garage => ({
  ...newGarage(3),
  credits: 20,
  slots: 4,
  benchSlots: 5,
  parts: [],
  bench: [],
  loose: [],
  shop: ['jammer', 'fusion-drive', 'afterburner', 'winglets', 'air-brake'],
  ...change,
});

/** The first of some hand-made garages in which a copy of `id` would land the way the test is about. */
function landing(want: ReturnType<typeof landsOn>, id: string, ...made: Garage[]): Garage {
  const found = made.find((g) => landsOn(g, id) === want);
  if (found === undefined) throw new Error(`none of these garages lands ${id} on ${String(want)}: the rule has moved`);
  return found;
}

/** A page made of one shop, to be asked questions of. */
function drawn(g: Garage, view: Parameters<typeof shopHtml>[2] = {}): { cards: HTMLElement[]; root: HTMLElement; card: (i: number) => HTMLElement } {
  const root = document.createElement('div');
  root.innerHTML = shopHtml(g, garageStats(g), view);
  const cards = [...root.querySelectorAll<HTMLElement>('.s-card')];
  return { cards, root, card: (i) => cards[i] as HTMLElement };
}
const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the shop: five cards with everything on them', () => {
  it('is as many cards as the shop has offers, side by side, and no panel to tap for', () => {
    const g = garage();
    const { cards, root } = drawn(g);
    expect(cards).toHaveLength(SHOP_SIZE);
    expect(root.querySelector('.s-detail')).toBeNull();
    expect(root.querySelector('.s-tile')).toBeNull();
  });

  it('says on every card what it is, what it costs, what it does in numbers, its faction and what buying it does', () => {
    const g = garage();
    const { card } = drawn(g);
    g.shop.forEach((id, i) => {
      const part = partById(id as string);
      const said = text(card(i));
      expect(said, part.name).toContain(part.name);
      expect(said, part.name).toContain(CLASS_NAME[part.cls]);
      expect(text(card(i).querySelector('.c-cost'))).toBe(`◈ ${costOf(part.id)}`);
      // Every number the part adds, and every other thing it does.
      const facts = cardFactsOf(part, 1);
      for (const chip of facts.chips) expect(text(card(i).querySelector('.c-facts')), part.name).toContain(`+${chip.value}`);
      for (const line of [...facts.lines, ...facts.tags]) expect(text(card(i).querySelector('.c-facts')), part.name).toContain(line);
      expect(text(card(i).querySelector('.c-set')), part.name).toMatch(new RegExp(`^${FACTION_NAME[part.faction]} \\d/\\d`));
      // What the set's next step gives, in its own numbers: no Aegis mod is aboard, so the first.
      expect(text(card(i).querySelector('.c-step')), part.name).toBe(setShort(part.faction, 1));
      // And one button that buys it at one tap, with the price on it and what buying does.
      const buy = card(i).querySelector('button.c-buy');
      expect(buy?.getAttribute('data-do')).toBe('buy');
      expect(buy?.getAttribute('data-i')).toBe(String(i));
      expect(text(buy)).toBe(`Buy◈ ${costOf(part.id)}${outcomeOf(g, part.id).text}`);
      expect(text(buy?.querySelector('.c-does') ?? null), part.name).toBe(outcomeOf(g, part.id).text);
    });
  });

  it('says something of every part there is, in as few words as will carry its numbers', () => {
    for (const part of PARTS) {
      for (const star of [1, 2, 3] as const) {
        const facts = cardFactsOf(part, star);
        expect(facts.chips.length + facts.lines.length + facts.tags.length, part.id).toBeGreaterThan(0);
        // Nothing a card says runs past four lines of a card 110 px wide.
        for (const line of facts.lines) expect(line.length, `${part.id}: ${line}`).toBeLessThanOrEqual(48);
        // And it never says less than the long form does: as many facts, the same numbers.
        expect(facts.chips.length + facts.lines.length + facts.tags.length, part.id).toBe(factsOf(part, star).length);
      }
    }
  });

  it('says "Fits now" of a copy that goes straight onto the ship, and counts its faction with it aboard', () => {
    // Jammer is Aegis. One Aegis mod aboard already: with the Jammer fitted that is the first step of the set.
    const aboard = { parts: [mod('shield-cell')] };
    const g = landing('ship', 'jammer', garage(aboard), garage({ ...aboard, loose: spares('jammer', KIT - 1) }));
    const { card } = drawn(g);
    expect(text(card(0).querySelector('.c-does'))).toBe('Fits now');
    expect(card(0).querySelector('.c-does')?.classList.contains('t-go')).toBe(true);
    expect(text(card(0).querySelector('.c-tie'))).toBe(`Aegis 2/${SET_SIZES[0]}`);
    expect(text(card(0).querySelector('.c-set em'))).toBe('set bonus');
    // The step it completes, lit: what it gives, there on the card.
    expect(card(0).querySelector('.c-set')?.classList.contains('lift')).toBe(true);
    expect(text(card(0).querySelector('.c-step'))).toBe(setShort('aegis', 1));
    expect(card(0).classList.contains('lift')).toBe(true);
  });

  it('says "To the bench" of a new mod when the ship is full, and leaves the set where it is', () => {
    const fullShip = { slots: 3, parts: [mod('shield-cell'), mod('gyro'), mod('torque-coil')] };
    const g = landing('bench', 'jammer', garage(fullShip), garage({ ...fullShip, loose: spares('jammer', KIT - 1) }));
    const { card } = drawn(g);
    expect(text(card(0).querySelector('.c-does'))).toBe('To the bench');
    expect(card(0).querySelector('.c-does')?.classList.contains('t-hold')).toBe(true);
    expect(text(card(0).querySelector('.c-tie'))).toBe(`Aegis 1/${SET_SIZES[0]}`);
    // Not lit: buying it leaves the set where it is. What the step would give is still there to read.
    expect(card(0).querySelector('.c-set em')).toBeNull();
    expect(card(0).querySelector('.c-set')?.classList.contains('next')).toBe(true);
    expect(text(card(0).querySelector('.c-step'))).toBe(setShort('aegis', 1));
    expect(card(0).querySelector('button.c-buy')?.getAttribute('data-do')).toBe('buy');
  });

  it('says which spare of the kit a spare is, with a pip for each, and the star they are for', () => {
    const g = landing('wait', 'jammer', garage({ parts: [mod('jammer')], loose: ['jammer'] }));
    const { card } = drawn(g);
    expect(text(card(0).querySelector('.c-does'))).toBe(`Spare ${waitingOf(g, 'jammer') + 1} of ${KIT}`);
    expect(text(card(0).querySelector('.c-own'))).toBe('On ship ★');
    // A pip for each spare of the kit: the one waiting lit, this one outlined.
    const pips = [...card(0).querySelectorAll('.c-pips i')];
    expect(pips).toHaveLength(KIT);
    expect(pips.filter((pip) => pip.classList.contains('on'))).toHaveLength(1);
    expect(pips.filter((pip) => pip.classList.contains('next'))).toHaveLength(1);
    // What it does is said at the star the spares are for — and said to be that star's, not what this copy does today.
    expect(text(card(0).querySelector('.c-at'))).toBe('At ★★');
    expect(text(card(0).querySelector('.c-facts'))).toMatch(/^At ★★/);
    expect(text(card(0).querySelector('.c-facts'))).toContain(`+${partById('jammer').gives.reactor?.[1]}`);
    expect(card(0).classList.contains('owned')).toBe(true);
  });

  it('says "Adds a star" of the spare that completes the kit — bought with no place free on the bench', () => {
    const g = landing(
      'star',
      'jammer',
      garage({ slots: 1, benchSlots: KIT - 1, parts: [mod('jammer')], loose: spares('jammer', KIT - 1) }),
    );
    expect(g.loose.length).toBe(g.benchSlots);
    const { card } = drawn(g);
    expect(text(card(0).querySelector('.c-does'))).toBe('Adds a star');
    expect(card(0).querySelector('.c-does')?.classList.contains('t-go')).toBe(true);
    expect(card(0).querySelector('.c-pips')?.classList.contains('is-full')).toBe(true);
    expect(card(0).querySelector('button.c-buy')?.getAttribute('data-do')).toBe('buy');
    // A mod on the bench says so.
    const benched = landing('star', 'jammer', garage({ bench: [mod('jammer', 2)], loose: spares('jammer', KIT - 1) }));
    expect(text(drawn(benched).card(0).querySelector('.c-own'))).toBe('On bench ★★');
    expect(text(drawn(benched).card(0).querySelector('.c-at'))).toBe('At ★★★');
    // A mod that is not owned has no star to be "at": its numbers are what it does the moment it is bought.
    expect(drawn(garage()).card(0).querySelector('.c-at')).toBeNull();
  });

  it('dims the price of what cannot be afforded, and says on the button how much is missing', () => {
    const g = garage({ credits: 1 });
    const { card } = drawn(g);
    g.shop.forEach((id, i) => {
      const short = costOf(id as string) - g.credits;
      const button = card(i).querySelector<HTMLButtonElement>('button.c-buy');
      if (short > 0) {
        expect(card(i).classList.contains('dear'), id as string).toBe(true);
        expect(button?.disabled).toBe(true);
        // And what it would do, all the same: whether it is worth selling something for.
        expect(text(button)).toBe(`Need ◈ ${short} more${outcomeOf(g, id as string).text}`);
        expect(button?.getAttribute('data-do')).toBeNull();
      } else if (whyNot(g, i) === undefined) {
        expect(card(i).classList.contains('dear')).toBe(false);
        expect(button?.getAttribute('data-do')).toBe('buy');
      }
      // Whatever it costs, everything about it is still on the card.
      expect(text(card(i))).toContain(partById(id as string).name);
      expect(text(card(i).querySelector('.c-facts'))).not.toBe('');
    });
  });

  it('makes the button the way out when the bench is full: a spare sold, never one of the part being bought', () => {
    // A spare of the Winglets wants a place and there is none; a spare of the Air Brake is what can go.
    const g = landing(
      undefined,
      'winglets',
      garage({ slots: 2, benchSlots: 2, parts: [mod('winglets'), mod('air-brake')], loose: ['winglets', 'air-brake'] }),
    );
    expect(refusalOf(g, 3)).toEqual({ kind: 'room' });
    const { card } = drawn(g);
    expect(card(3).getAttribute('data-lands')).toBe('none');
    const way = wayOut(g, 'winglets');
    expect(way).toEqual({ kind: 'sell', index: 1, id: 'air-brake' });
    const button = card(3).querySelector('button.c-buy');
    expect(button?.getAttribute('data-do')).toBe('sell');
    expect(button?.getAttribute('data-k')).toBe('loose');
    expect(button?.getAttribute('data-i')).toBe('1');
    // It is a spare that goes, and the button says so: the mod of the same name is on the ship, and is not for sale here.
    expect(text(button)).toBe(`Sell spare+◈ ${costOf('air-brake')}Air Brakemakes room`);
    expect(button?.querySelector('em')?.innerHTML).toBe('Air Brake<br>makes room');
    expect(button?.getAttribute('aria-label')).toBe(`Sell a spare Air Brake for ${costOf('air-brake')} credits: makes room`);
    expect(card(3).querySelector('[data-do="buy"]')).toBeNull();
  });

  it('fits a mod off the bench to make room when a slot is free for it, and says so when nothing can be done from a card', () => {
    const held = { parts: [mod('winglets')], bench: [mod('gyro')], loose: [] as string[], benchSlots: 1 };
    const g = landing(undefined, 'winglets', garage({ ...held, slots: 2 }));
    expect(wayOut(g, 'winglets')).toEqual({ kind: 'fit', index: 0, id: 'gyro' });
    const button = drawn(g).card(3).querySelector('button.c-buy');
    expect(button?.getAttribute('data-do')).toBe('fit');
    expect(text(button)).toBe('Fit Gyromakes room');
    // The mod the spare is for is as good a thing to fit as any other: the star is added to it wherever it stands.
    const own = landing(undefined, 'winglets', garage({ parts: [mod('gyro')], bench: [mod('winglets')], loose: ['gyro'], benchSlots: 2, slots: 2 }));
    expect(wayOut(own, 'winglets')).toEqual({ kind: 'fit', index: 0, id: 'winglets' });
    // The ship full as well, and only built mods on the bench: which to part with is not a shop card's to choose.
    const stuck = landing(undefined, 'winglets', garage({ ...held, slots: 1 }));
    expect(wayOut(stuck, 'winglets')).toBeUndefined();
    const dead = drawn(stuck).card(3).querySelector<HTMLButtonElement>('button.c-buy');
    expect(dead?.disabled).toBe(true);
    expect(text(dead)).toBe('Bench is full');
  });

  it('chooses the spare to let go: nothing like it on offer, then the one that stands alone, then the cheaper', () => {
    const pair = garage({ shop: [null, null, null, null, 'jammer'], loose: ['emp', 'emp', 'gyro'] });
    expect(spareComponent(pair, 'jammer')).toEqual({ index: 2, id: 'gyro' });
    // Never the part being bought, even when it is all there is.
    const same = garage({ shop: ['jammer', null, null, null, null], loose: ['jammer'] });
    expect(spareComponent(same, 'jammer')).toBeUndefined();
    // One there is another of in this very shop is kept before one there is not.
    const offered = garage({ loose: ['afterburner', 'emp'] });
    expect(spareComponent(offered, 'jammer')?.id).toBe('emp');
  });

  it('says a mod has every star, and sells no more of it', () => {
    const g = garage({ parts: [mod('jammer', 3)] });
    expect(starsOf(g.parts[0]?.copies ?? 0)).toBe(3);
    expect(refusalOf(g, 0)).toEqual({ kind: 'maxed' });
    const { card } = drawn(g);
    expect(text(card(0).querySelector('.c-own'))).toBe('On ship ★★★');
    expect(card(0).getAttribute('data-lands')).toBe('done');
    expect(text(card(0).querySelector('button.c-buy'))).toBe('Has every star');
    expect(card(0).querySelector<HTMLButtonElement>('button.c-buy')?.disabled).toBe(true);
    expect(card(0).querySelector('.c-pips')).toBeNull();
  });

  it('leaves a place where a card was bought, saying where it went; and says so when all five are gone', () => {
    const g = garage({ shop: [null, 'fusion-drive', null, null, null] });
    const { cards, card, root } = drawn(g, { sold: new Map([[0, 'Jammer: fitted to your ship']]) });
    expect(cards).toHaveLength(SHOP_SIZE);
    expect(text(card(0))).toBe('SoldJammer: fitted to your ship');
    expect(text(card(2))).toBe('Sold');
    expect(root.querySelectorAll('[data-do="buy"]')).toHaveLength(1);
    expect(root.querySelector('.s-none')).toBeNull();
    const none = drawn(garage({ shop: [null, null, null, null, null] }));
    expect(text(none.root.querySelector('.s-none'))).toBe(`Nothing left on offer. Reroll for ${wordOf(SHOP_SIZE)} more.`);
  });

  it('keeps the money, the reroll, experience, the room there is and the way out in the bar', () => {
    const g = garage({ parts: [mod('gyro')], loose: ['gyro'] });
    const { root } = drawn(g);
    expect(text(root.querySelector('.s-cr'))).toBe('◈ 20');
    expect(root.querySelector('[data-do="reroll"]')).not.toBeNull();
    expect(root.querySelector('[data-do="buyxp"]')).not.toBeNull();
    expect(text(root.querySelector('.s-room'))).toBe('1/4 slots · bench 1/5');
    expect(root.querySelector('[data-do="closeshop"]')).not.toBeNull();
  });

  it('says how a set is counted as the sim counts it: the six on top of the four, and the bench with Reserves', () => {
    // It said "a step replaces the last" once the six came on top of the four, and "never the bench" to a racer holding Reserves.
    const g = garage();
    const plain = setRule(g);
    expect(plain).toContain('4 replaces 2; 6 adds to 4');
    expect(plain).toContain('never the bench');
    expect(plain).not.toMatch(/replaces the last/);
    const reserved = setRule({ augments: ['reserves'] });
    expect(reserved).toContain('with Reserves, the bench too');
    expect(reserved).not.toContain('never the bench');
  });

  it('says the rule under the cards until one is touched, and then that card\'s sentences: a bonus, never the only place', () => {
    const g = garage();
    expect(text(drawn(g).root.querySelector('.s-strip'))).toContain(RULE_LINE);
    // Not "touch a card for its set": the set is on the card. What the card does not say is how a set is counted.
    expect(text(drawn(g).root.querySelector('.s-strip'))).toContain(setRule(g));
    expect(text(drawn(g).root.querySelector('.s-strip'))).not.toMatch(/touch/i);
    const touched = drawn(g, { touched: 0 });
    const strip = text(touched.root.querySelector('.s-strip'));
    expect(strip).toContain(partText(partById('jammer'), 1));
    expect(strip).toContain('Aegis set');
    expect(touched.card(0).classList.contains('touched')).toBe(true);
    // The rule is said with the sim's number in it, in words.
    expect(RULE_LINE).toBe(`Buy a part and it fits. ${wordOf(KIT).charAt(0).toUpperCase()}${wordOf(KIT).slice(1)} spares add a star.`);
  });
});

describe("the step of a set, on the card", () => {
  const FACTIONS = Object.keys(FACTION_SETS) as Faction[];
  /** The numbers a phrase carries, in order: "twice" is a two. */
  const numbers = (phrase: string): number[] => (phrase.replace(/\btwice\b/g, '2').match(/\d+(\.\d+)?/g) ?? []).map(Number);
  /** The words in a phrase that name something, rather than join it up. */
  const names = (phrase: string): Set<string> =>
    new Set((phrase.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((word) => !['while', 'with', 'that', 'than', 'every', 'what'].includes(word)));

  it('says, short, every effect the long form says, with the same numbers', () => {
    for (const faction of FACTIONS) {
      FACTION_SETS[faction].forEach((effect, k) => {
        const facts = said(effect);
        // The card's line is the short forms of exactly the facts of the sentences, in their order — after the
        // level below, by its size, for a level that comes on top of it.
        const run = facts.map((fact) => fact.short).join(' · ');
        const adds = SET_ADDS[k] === true;
        expect(setShort(faction, k + 1).toLowerCase()).toBe(adds ? `${SET_SIZES[k - 1]}-set + ${run}`.toLowerCase() : run.toLowerCase());
        // One sentence a fact — and above the first level, one more: whether it is in place of the level below or on top of it.
        expect(setText(faction, k + 1).split('. ').length, `${faction} ${k + 1}`).toBe(facts.length + (k > 0 ? 1 : 0));
        if (k > 0) {
          const how = adds ? 'On top of' : 'In place of';
          expect(setText(faction, k + 1)).toMatch(new RegExp(`${how} the ${SET_SIZES[k - 1]}-piece bonus\\.$`));
        }
        for (const fact of facts) {
          const where = `${faction} ${k + 1} ${fact.key}: "${fact.short}" / "${fact.long}"`;
          expect(numbers(fact.short), where).toEqual(numbers(fact.long));
          // And it is about the same thing: a word that names it is in both.
          const shared = [...names(fact.short)].filter((word) => [...names(fact.long)].some((other) => other.startsWith(word.slice(0, 5))));
          expect(shared.length, where).toBeGreaterThan(0);
        }
      });
    }
  });

  it('is short enough for the narrowest card: four lines of one 110 px wide, the set and its count run in', () => {
    // The screen check (scripts/arena-ui-check.mjs) is the judge of fitting; this stops a step growing past it unseen.
    for (const faction of FACTIONS) {
      FACTION_SETS[faction].forEach((_, k) => expect(setShort(faction, k + 1).length, `${faction} ${k + 1}`).toBeLessThanOrEqual(84));
    }
  });

  it('is the step buying completes, lit; else the next; and of a set with every step, the last, which it has', () => {
    const last = SET_SIZES.length;
    expect(stepOf('drift', 1, true)).toMatchObject({ size: SET_SIZES[0], state: 'lift' });
    expect(stepOf('drift', 0, false)).toMatchObject({ size: SET_SIZES[0], state: 'next' });
    expect(stepOf('drift', 1, false)).toMatchObject({ size: SET_SIZES[1], state: 'next' });
    expect(stepOf('drift', last, true)).toMatchObject({ size: SET_SIZES[last - 1], state: 'lift' });
    expect(stepOf('drift', last, false)).toMatchObject({ size: SET_SIZES[last - 1], state: 'have' });
    // Its words are the set's, with nothing added: only spaces that keep a number with what it counts.
    expect(stepOf('aegis', 1, false).text.replace(/\u00a0/g, ' ')).toBe(setShort('aegis', 2));
  });

  it('is on the card of a mod of a set that has every step, saying what it has', () => {
    // Every Forge mod aboard: its last step is had, and a spare for one of them says so rather than nothing.
    const all = PARTS.filter((part) => part.faction === 'forge').map((part) => mod(part.id));
    const forge = { slots: all.length, parts: all };
    const g = garage({ ...forge, shop: ['salvage-rig', 'jammer', 'gyro', 'winglets', 'emp'] });
    const { card } = drawn(g);
    const top = SET_SIZES[SET_SIZES.length - 1];
    expect(text(card(0).querySelector('.c-tie'))).toBe(`Forge ${top}/${top}`);
    expect(card(0).querySelector('.c-set')?.classList.contains('have')).toBe(true);
    expect(text(card(0).querySelector('.c-step'))).toBe(setShort('forge', SET_SIZES.length));
  });
});

describe('where a purchase went, read off the garage before and after', () => {
  const before = garage({ parts: [mod('gyro')], bench: [mod('emp')] });

  it('is on the ship, or on the bench, as a new mod', () => {
    expect(arrivalOf(before, { ...before, parts: [...before.parts, mod('jammer')] }, 'jammer')).toEqual({ to: 'ship', stars: 1, starred: false });
    expect(arrivalOf(before, { ...before, bench: [...before.bench, mod('jammer')] }, 'jammer')).toEqual({ to: 'bench', stars: 1, starred: false });
    expect(arrivalText('jammer', { to: 'ship', stars: 1, starred: false })).toBe('Jammer: fitted to your ship');
    expect(arrivalText('jammer', { to: 'bench', stars: 1, starred: false })).toBe('Jammer: on the bench, no slot free');
  });

  it('is a star onto the mod that was there, wherever that is', () => {
    const held = { ...before, loose: spares('gyro', KIT - 1) };
    expect(arrivalOf(held, { ...held, parts: [mod('gyro', 2)], loose: [] }, 'gyro')).toEqual({ to: 'ship', stars: 2, starred: true });
    expect(arrivalOf(before, { ...before, bench: [mod('emp', 3)] }, 'emp')).toEqual({ to: 'bench', stars: 3, starred: true });
    expect(arrivalText('gyro', { to: 'ship', stars: 2, starred: true })).toBe('Gyro is now ★★');
  });

  it('is a spare that waits, and which of the kit it is', () => {
    expect(arrivalOf(before, { ...before, loose: ['gyro'] }, 'gyro')).toEqual({ to: 'wait', held: 1 });
    expect(arrivalText('gyro', { to: 'wait', held: 2 })).toBe(`Gyro: spare 2 of ${KIT}, on the bench`);
  });

  it('is nothing when nothing came of it', () => {
    expect(arrivalOf(before, before, 'jammer')).toBeUndefined();
    expect(arrivalOf(before, { ...before, credits: before.credits + 3 }, 'gyro')).toBeUndefined();
  });
});

describe('a card that cannot be bought says the first reason', () => {
  it('a mod with every star says so, whatever the money', () => {
    const g = garage({ credits: 0, parts: [mod('fusion-drive', 3)], shop: ['fusion-drive', null, null, null, null] });
    expect(whyNot(g, 0)).toMatch(/three stars/);
    expect(refusalOf(g, 0)).toEqual({ kind: 'maxed' });
    expect(drawn(g).card(0).textContent).not.toMatch(/Need/);
  });
});
