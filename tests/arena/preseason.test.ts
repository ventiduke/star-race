// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  CATALOGUE,
  DEFAULT_LOOK,
  INK,
  PAINTS,
  PASS_TIERS,
  itemOf,
  itemsOf,
  liveryOf,
  type Look,
} from '../../src/arena/meta/cosmetics';
import { passOf, renownFor } from '../../src/arena/meta/pass';
import {
  defaultProfile,
  unlocksOf,
  withLook,
  type Profile,
} from '../../src/arena/meta/profile';
import { leagueTimes } from '../../src/arena/meta/renown';
import { LEAGUE_IDS } from '../../src/arena/sim/brain';
import { HULL_IDS, HULL_NAME, type HullId } from '../../src/arena/sim/hulls';
import { fieldOf, newSeason, RIVALS } from '../../src/arena/sim/season';
import { hullText } from '../../src/arena/sim/describe';
import { FIELD, HULL_TRAITS, LEAGUES, SEASON_SHAPES } from '../../src/arena/sim/tuning';
import { badgeOf, lookFor } from '../../src/arena/ui/looks';
import {
  HULL_SHAPE,
  LOOK_TABS,
  flatShip,
  mountPreseason,
  preseasonHtml,
  tabOf,
  takenNumbers,
  type LookTab,
  type PreFace,
} from '../../src/arena/ui/preseason';
import { seasonSheet } from '../../src/arena/ui/summary';
import { leagueFacts } from '../../src/arena/ui/setup';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { cssOf, lookKey, lookOf, setPlayerLook } from '../../src/render3d/livery';

/** What the shell hands the screen, out of a profile. */
const faceOf = (profile: Profile, change: Partial<PreFace> = {}): PreFace => ({
  choice: profile.setup,
  look: profile.look,
  unlocks: unlocksOf(profile),
  pass: passOf(profile.renown),
  next: PASS_TIERS[passOf(profile.renown).tier],
  staged: false,
  rivals: fieldOf(7),
  ...change,
});

/**
 * The screen on a page, with a shell behind it that does what the real one
 * does — keeps what is worn in a profile (`withLook`) and hands the screen its
 * face again — and writes down everything it was told.
 */
function stand(start: Profile = defaultProfile(), change: Partial<PreFace> = {}) {
  document.body.innerHTML = '<div id="pre"></div>';
  const root = document.getElementById('pre') as HTMLElement;
  const calls: string[] = [];
  const held: { profile: Profile; preview: string | undefined } = { profile: start, preview: undefined };
  const again = (): void => pre.show(faceOf(held.profile, { ...change, preview: held.preview }));
  const pre = mountPreseason(root, {
    onHull: (hull) => {
      calls.push(`hull(${hull})`);
      held.profile = {
        ...held.profile,
        setup: { ...held.profile.setup, hull: hull as HullId },
      };
      again();
    },
    onLeague: (league) => calls.push(`league(${league})`),
    onLength: (length) => calls.push(`length(${length})`),
    onLook: (change) => {
      calls.push(`look(${JSON.stringify(change)})`);
      held.profile = withLook(held.profile, change);
      held.preview = undefined;
      again();
    },
    onPreview: (id) => {
      calls.push(`preview(${String(id)})`);
      held.preview = id;
      again();
    },
    onStart: () => calls.push('start'),
    onResume: () => calls.push('resume'),
    onPass: () => calls.push('pass'),
    onProfile: () => calls.push('profile'),
    onSettings: () => calls.push('settings'),
    onTurn: (by) => calls.push(`turn(${by === undefined ? 'let go' : by.toFixed(2)})`),
  });
  again();
  const all = (selector: string): HTMLElement[] => [
    ...root.querySelectorAll<HTMLElement>(selector),
  ];
  const tap = (selector: string): void => {
    const hit = root.querySelector<HTMLElement>(selector);
    if (hit === null) throw new Error(`nothing matches ${selector}`);
    hit.click();
  };
  return { pre, root, calls, held, all, tap };
}

/** A profile that has walked the pass to a tier. */
const atTier = (tier: number): Profile => ({
  ...defaultProfile(),
  renown: renownFor(tier),
});

afterEach(() => setPlayerLook(undefined));

describe('the screen a season starts from', () => {
  it('shows every hull with its rule and every league with what its rivals do, all at once, and one Start', () => {
    const { root, all } = stand();
    const hulls = all('[data-do="pickhull"]');
    expect(hulls.map((hull) => hull.dataset['k'])).toEqual([...HULL_IDS]);
    for (const hull of hulls) {
      const id = hull.dataset['k'] as HullId;
      expect(hull.querySelector('b')?.textContent).toBe(HULL_NAME[id]);
      expect(hull.querySelector('i')?.textContent).toBe(HULL_TRAITS[id].name);
      // The rule itself, on the card: nothing is behind a tap.
      expect(hull.querySelector('em')?.textContent).toBe(hullText(id));
      expect(hull.getAttribute('aria-pressed')).toBe(
        String(id === defaultProfile().setup.hull),
      );
    }
    const leagues = all('[data-do="pickleague"]');
    expect(leagues.map((league) => league.dataset['k'])).toEqual([...LEAGUE_IDS]);
    for (const league of leagues) {
      const id = league.dataset['k'] as (typeof LEAGUE_IDS)[number];
      expect(league.querySelector('b')?.textContent).toBe(LEAGUES[id].name);
      expect(
        [...league.querySelectorAll('em span')].map((fact) => fact.textContent),
      ).toEqual([...leagueFacts(id)]);
      // What a league pays in Renown is on it too.
      expect(league.querySelector('.lg-h i')?.textContent).toBe(
        `×${leagueTimes(id)} Renown`,
      );
      expect(league.classList.contains('on')).toBe(id === defaultProfile().setup.league);
    }
    // Whose facts they are is said once, beside them.
    expect(root.querySelector('.ps-leagues h3')?.textContent).toBe('LeagueRivals');
    // Beside the league, the length: each says how many races it is, and the full season is lit the first time.
    const lengths = all('[data-do="picklength"]');
    expect(lengths.map((length) => length.dataset['k'])).toEqual(['full', 'sprint']);
    expect(
      lengths.map((length) => length.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      `Full ${SEASON_SHAPES.full.rounds} races`,
      `Sprint ${SEASON_SHAPES.sprint.rounds} races`,
    ]);
    expect(lengths.map((length) => length.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ]);
    expect(lengths[1]?.getAttribute('aria-label')).toContain('one cut, one dash');
    // One way on, and it says what is about to be started.
    const starts = all('[data-do="start"]');
    expect(starts).toHaveLength(1);
    expect(all('[data-primary]')).toEqual(starts);
    expect(starts[0]?.textContent).toContain('Start season');
    expect(starts[0]?.textContent).toContain(
      `${HULL_NAME.needle} · ${LEAGUES[defaultProfile().setup.league].name}`,
    );
  });

  it("says who is on the grid: the season's nine rivals, three under each hull", () => {
    const { all } = stand();
    const groups = all('.ps-gg');
    expect(groups).toHaveLength(HULL_IDS.length);
    const field = fieldOf(7);
    HULL_IDS.forEach((hull, i) => {
      const tags = [...(groups[i]?.querySelectorAll('i') ?? [])].map(
        (tag) => tag.textContent,
      );
      expect(tags).toEqual(
        field.filter((rival) => rival.hull === hull).map((rival) => lookOf(rival.id).tag),
      );
      expect(tags).toHaveLength(3);
    });
    expect(all('.ps-gg i')).toHaveLength(9);
    // It is the grid of the season Start will begin: another seed, another nine.
    const other = [1, 2, 3, 4, 5]
      .map((seed) => fieldOf(seed))
      .find((f) => f.map((r) => r.id).join() !== field.map((r) => r.id).join());
    expect(other).toBeDefined();
    const shown = (rivals: readonly { id: string }[]): string[] =>
      rivals.map((rival) => lookOf(rival.id).tag);
    const again = stand();
    again.pre.show(faceOf(defaultProfile(), { rivals: other ?? [] }));
    expect(
      again
        .all('.ps-gg i')
        .map((tag) => tag.textContent)
        .sort(),
    ).toEqual(shown(other ?? []).sort());
    expect(
      newSeason(7)
        .racers.filter((racer) => !racer.isPlayer)
        .map((racer) => racer.id),
    ).toEqual(field.map((rival) => rival.id));
  });

  it('reports a hull, a league, Start, the pass and the profile to the shell, and nothing else', () => {
    const { calls, tap } = stand();
    tap('[data-do="pickhull"][data-k="anvil"]');
    tap('[data-do="pickleague"][data-k="works"]');
    tap('[data-do="picklength"][data-k="sprint"]');
    tap('[data-do="pass"]');
    tap('[data-do="profile"]');
    tap('[data-do="start"]');
    expect(calls).toEqual([
      'hull(anvil)',
      'league(works)',
      'length(sprint)',
      'pass',
      'profile',
      'start',
    ]);
  });

  it('is one tap from the records: the plate under the ship, with the title worn on it', () => {
    const fresh = stand();
    const plate = fresh.root.querySelector('.ps-plate');
    expect(plate?.tagName).toBe('BUTTON');
    expect(plate?.getAttribute('data-do')).toBe('profile');
    expect(plate?.querySelector('em')?.textContent).toBe('RookieRecords ›');
    const titled = stand({
      ...defaultProfile(),
      titles: ['champion'],
      look: { ...defaultProfile().look, title: 'champion' },
    });
    expect(titled.root.querySelector('.ps-plate em')?.textContent).toBe(
      'ChampionRecords ›',
    );
  });

  it('shows where the pass stands, and the next thing it gives', () => {
    const fresh = stand();
    expect(fresh.root.querySelector('.ps-pass .pp-t b')?.textContent).toBe('Tier 0');
    expect(fresh.root.querySelector('.ps-pass em')?.textContent).toBe(
      'Next · Bronze paint',
    );
    const along = stand({ ...defaultProfile(), renown: renownFor(2) + 50 });
    expect(along.root.querySelector('.ps-pass .pp-t b')?.textContent).toBe('Tier 2');
    expect(along.root.querySelector('.ps-pass em')?.textContent).toBe(
      'Next · Spark badge',
    );
    // The bar is how far along the next tier is.
    const width = Number.parseFloat(
      along.root.querySelector<HTMLElement>('.ps-pass s')?.style.width ?? '0',
    );
    expect(width).toBeGreaterThan(0);
    expect(width).toBeLessThan(100);
    const done = stand({ ...defaultProfile(), renown: renownFor(30) + 10 });
    expect(done.root.querySelector('.ps-pass em')?.textContent).toMatch(/^Lap 1 · 10\//);
  });
});

describe('what the ship wears', () => {
  it('offers every thing of every kind somewhere, each group one tap away, and every tab shows what is worn', () => {
    const { pre, all, tap } = stand(atTier(30));
    const seen = new Set<string>();
    expect(all('.ps-tab').map((tab) => tab.dataset['k'])).toEqual([...LOOK_TABS]);
    for (const tab of LOOK_TABS) {
      tap(`[data-do="looktab"][data-k="${tab}"]`);
      expect(pre.tab).toBe(tab);
      expect(all('.ps-tab.on').map((on) => on.dataset['k'])).toEqual([tab]);
      for (const swatch of all('[data-do="look"]')) {
        seen.add(swatch.dataset['k'] ?? '');
        expect(tabOf(itemOf(swatch.dataset['k'] ?? '')?.kind ?? 'title')).toBe(tab);
      }
      // All five tabs are on screen whichever is open: the look can be read off them.
      expect(all('.ps-tab .tw')).toHaveLength(LOOK_TABS.length);
    }
    // Everything that is not a title is there to be worn.
    expect([...seen].sort()).toEqual(
      CATALOGUE.filter((item) => item.kind !== 'title')
        .map((item) => item.id)
        .sort(),
    );
    // And the number: stepped, not typed.
    tap('[data-do="looktab"][data-k="number"]');
    expect(all('[data-do="number"]').map((step) => step.dataset['k'])).toEqual([
      '-10',
      '-1',
      '1',
      '10',
    ]);
  });

  it('marks what is worn, and names it', () => {
    const worn: Look = { ...DEFAULT_LOOK, paint: 'heather', trim: 'white', number: '42' };
    const { root, all, tap } = stand({ ...defaultProfile(), look: worn });
    expect(all('.sw.on').map((on) => on.dataset['k'])).toEqual(['paint:heather']);
    expect(root.querySelector('.ps-kind[data-kind="paint"] b')?.textContent).toBe(
      'Heather',
    );
    tap('[data-do="looktab"][data-k="trim"]');
    expect(all('.sw.on').map((on) => on.dataset['k'])).toEqual(['trim:white']);
    tap('[data-do="looktab"][data-k="coat"]');
    expect(all('.sw.on').map((on) => on.dataset['k'])).toEqual([
      'pattern:stripe',
      'finish:satin',
    ]);
    // The plate under the ship says the number, the hull and its rule, and the title worn, which is the way to the records.
    expect(root.querySelector('.ps-plate')?.textContent).toBe(
      `42${HULL_NAME.needle}${HULL_TRAITS.needle.name}RookieRecords ›`,
    );
    expect(root.querySelector('.ps-tab[data-k="number"] .num')?.textContent).toBe('42');
  });

  it('puts on a thing that is owned: the shell is told, keeps it, and the screen shows it', () => {
    const { calls, held, all, tap, root } = stand();
    tap('[data-do="look"][data-k="paint:sky"]');
    expect(calls).toEqual(['look({"paint":"sky"})']);
    expect(held.profile.look.paint).toBe('sky');
    expect(all('.sw.on').map((on) => on.dataset['k'])).toEqual(['paint:sky']);
    // The drawing of the ship is in the new paint.
    expect(root.querySelector('.ps-flat rect')?.getAttribute('fill')).toBe('#3cc3ff');
  });

  it('shows a thing that has to be earned, padlocked, with the tier that gives it — and will not put it on, only preview it', () => {
    const { calls, held, all, tap, root, pre } = stand();
    const cssOfPaint = (key: string): string => cssOf(liveryOf({ ...held.profile.look, paint: key } as Look).primary);
    const locked = all('.sw.locked');
    // Three paints are free; nine are not.
    expect(locked).toHaveLength(PAINTS.filter((paint) => !paint.free).length);
    for (const swatch of locked) {
      const id = swatch.dataset['k'] ?? '';
      // Not disabled: a tap on it is a preview.
      expect(swatch.getAttribute('aria-disabled')).toBeNull();
      expect(swatch.getAttribute('aria-label')).toMatch(/locked: Tier \d+\. Tap to preview it on your ship$/);
      expect(swatch.querySelector('.ps-lock')).not.toBeNull();
      // How it unlocks, on the swatch itself.
      expect(swatch.querySelector('.lk i')?.textContent).toBe(
        unlocksOf(held.profile).hint(id),
      );
      expect(swatch.querySelector('.lk i')?.textContent).toMatch(/^Tier \d+$/);
      // And it is still shown as the colour it is.
      expect(swatch.querySelector<HTMLElement>('.chip')?.style.background).not.toBe('');
    }
    const before = held.profile;
    tap('[data-do="look"][data-k="paint:bronze"]');
    expect(calls).toEqual(['preview(paint:bronze)']);
    // Nothing worn changed, and nothing was kept.
    expect(held.profile).toBe(before);
    expect(all('.sw.on').map((on) => on.dataset['k'])).toEqual(['paint:cobalt']);
    expect(all('.sw.peek').map((on) => on.dataset['k'])).toEqual(['paint:bronze']);
    // The heading names it, padlocked, as a preview; beside the ship, its name, the padlock and what unlocks it.
    expect(root.querySelector('.ps-kind[data-kind="paint"] b.pv')?.textContent).toBe('Bronze');
    const peek = root.querySelector('.ps-stand .ps-peek');
    expect(peek?.querySelector('.ps-lock')).not.toBeNull();
    expect(peek?.querySelector('b')?.textContent).toBe('Bronze paint');
    expect(peek?.querySelector('i')?.textContent).toBe('Tier 1 of the pass · you: tier 0');
    // The ship in the middle wears it: the drawing is in bronze.
    const bronze = cssOfPaint('bronze');
    expect(root.querySelector('.ps-flat rect')?.getAttribute('fill')).toBe(bronze);
    // A plain way back.
    tap('.ps-peek [data-do="unpreview"]');
    expect(calls.at(-1)).toBe('preview(undefined)');
    expect(root.querySelector('.ps-peek')).toBeNull();
    expect(root.querySelector('.ps-flat rect')?.getAttribute('fill')).not.toBe(bronze);
    // A second tap on the one previewed goes back too.
    tap('[data-do="look"][data-k="paint:bronze"]');
    tap('[data-do="look"][data-k="paint:bronze"]');
    expect(calls.slice(-2)).toEqual(['preview(paint:bronze)', 'preview(undefined)']);
    // A script that tries the same is refused the same way, and previews it, in its own group.
    expect(pre.wear('emblem:nova')).toBe(false);
    expect(pre.tab).toBe('badge');
    expect(held.preview).toBe('emblem:nova');
    expect(held.profile).toBe(before);
    // Something owned put on ends the preview.
    expect(pre.wear('paint:sky')).toBe(true);
    expect(held.profile.look.paint).toBe('sky');
    expect(held.preview).toBeUndefined();
    // A title is not worn here, and a thing this game does not have is nothing.
    expect(pre.wear('title:champion')).toBe(false);
    expect(pre.wear('paint:nope')).toBe(false);
  });

  it('unlocks with the pass: at a tier, what that tier gives can be put on and what the next gives cannot', () => {
    const { held, pre, all } = stand(atTier(1));
    expect(all('.sw.locked').map((swatch) => swatch.dataset['k'])).not.toContain(
      'paint:bronze',
    );
    expect(pre.wear('paint:bronze')).toBe(true);
    expect(held.profile.look.paint).toBe('bronze');
    expect(pre.wear('pattern:split')).toBe(false);
    expect(held.profile.look.pattern).toBe('stripe');
  });

  it('steps the number past every number a rival flies', () => {
    const taken = takenNumbers();
    expect(taken).toHaveLength(RIVALS.length);
    const { held, tap } = stand({
      ...defaultProfile(),
      look: { ...DEFAULT_LOOK, number: '04' },
    });
    tap('[data-do="looktab"][data-k="number"]');
    // 05 is Delune's.
    expect(taken).toContain('05');
    tap('[data-do="number"][data-k="1"]');
    expect(held.profile.look.number).toBe('06');
    tap('[data-do="number"][data-k="-1"]');
    expect(held.profile.look.number).toBe('04');
    tap('[data-do="number"][data-k="10"]');
    expect(held.profile.look.number).toBe('14');
    for (let i = 0; i < 120; i += 1) {
      tap('[data-do="number"][data-k="1"]');
      expect(taken).not.toContain(held.profile.look.number);
    }
  });

  it('says when a trim cannot be seen: with no pattern to lay it, or on a paint too near it', () => {
    const solid = stand({
      ...defaultProfile(),
      look: { ...DEFAULT_LOOK, pattern: 'solid' },
    });
    solid.tap('[data-do="looktab"][data-k="trim"]');
    expect(solid.root.querySelector('.ps-kind[data-kind="trim"] i')?.textContent).toBe(
      'shows with a pattern',
    );
    const near = stand({
      ...defaultProfile(),
      look: { ...DEFAULT_LOOK, paint: 'sky', trim: 'ice' },
    });
    near.tap('[data-do="looktab"][data-k="trim"]');
    expect(near.root.querySelector('.ps-kind[data-kind="trim"] i')?.textContent).toBe(
      'too near this paint to see',
    );
    const plain = stand();
    plain.tap('[data-do="looktab"][data-k="trim"]');
    expect(plain.root.querySelector('.ps-kind[data-kind="trim"] i')).toBeNull();
  });

  it('turns the ship under a finger, and lets it go', () => {
    const { root, calls } = stand();
    const ship = root.querySelector('.ps-stand') as HTMLElement;
    const at = (type: string, x: number): void => {
      ship.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x }));
    };
    at('pointerdown', 100);
    at('pointermove', 150);
    at('pointerup', 150);
    expect(calls).toEqual(['turn(0.00)', 'turn(0.60)', 'turn(let go)']);
    // A finger anywhere else turns nothing.
    (root.querySelector('.ps-hulls') as HTMLElement).dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, clientX: 5 }),
    );
    expect(calls).toHaveLength(3);
  });

  it('keeps the group that is open when something in it is put on, and forgets everything when it is put away', () => {
    const { pre, tap, root } = stand();
    tap('[data-do="looktab"][data-k="badge"]');
    tap('[data-do="look"][data-k="emblem:chevron"]');
    expect(pre.tab).toBe('badge');
    expect(root.querySelector('.ps-kind[data-kind="emblem"] b')?.textContent).toBe(
      'Chevron',
    );
    pre.hide();
    expect(pre.isOpen).toBe(false);
    expect(root.innerHTML).toBe('');
    expect(root.classList.contains('on')).toBe(false);
    expect(pre.stand()).toBeUndefined();
    pre.open('nonsense' as LookTab);
    expect(pre.tab).toBe('paint');
  });
});

describe('the look, from the screen to the ship', () => {
  it('is what the stage is handed: paint, trim, finish, pattern, badge, plate and number, on the hull that was picked', () => {
    let profile = atTier(30);
    const { pre, held } = stand(profile);
    for (const id of [
      'paint:lagoon',
      'trim:gilt',
      'finish:metal',
      'pattern:band',
      'emblem:nova',
      'plate:outline',
    ])
      expect(pre.wear(id), id).toBe(true);
    profile = withLook(held.profile, { number: '42' });
    for (const hull of HULL_IDS) {
      // What main's `dress` does with the profile's look.
      setPlayerLook(lookFor(hull, liveryOf(profile.look)));
      const ship = lookOf('player');
      expect(ship.primary).toBe(itemOf('paint:lagoon')?.colour);
      expect(ship.accent).toBe(itemOf('trim:gilt')?.colour);
      expect(ship.body).toBe('metal');
      expect(ship.pattern).toBe('band');
      expect(ship.mark).toBe(itemOf('emblem:nova')?.path);
      expect(ship.plate).toBe('outline');
      expect(ship.number).toBe('42');
      // Still the player, on the hull's own chassis.
      expect(ship.tag).toBe('YOU');
      expect(ship.chassis).toBe(lookFor(hull).chassis);
    }
  });

  it('is a different model for every single thing that can be changed', () => {
    const keys = new Set<string>();
    const key = (look: Look): string => lookKey(lookFor('needle', liveryOf(look)));
    keys.add(key(DEFAULT_LOOK));
    let count = 1;
    for (const kind of [
      'paint',
      'trim',
      'finish',
      'pattern',
      'emblem',
      'plate',
    ] as const) {
      for (const item of itemsOf(kind)) {
        if (DEFAULT_LOOK[kind] === item.key) continue;
        keys.add(key({ ...DEFAULT_LOOK, [kind]: item.key }));
        count += 1;
      }
    }
    keys.add(key({ ...DEFAULT_LOOK, number: '08' }));
    expect(keys.size).toBe(count + 1);
  });

  it('writes on a pale paint in dark, and on every other in white as it always was', () => {
    expect(liveryOf(DEFAULT_LOOK).ink).toBe(INK.light);
    expect(liveryOf({ ...DEFAULT_LOOK, paint: 'sky' }).ink).toBe(INK.dark);
    expect(liveryOf({ ...DEFAULT_LOOK, paint: 'orchid' }).ink).toBe(INK.dark);
    expect(liveryOf({ ...DEFAULT_LOOK, paint: 'lagoon' }).ink).toBe(INK.light);
    // The fresh profile's ship is the game's own to the renderer: white lettering is what is not said.
    expect(lookKey(lookFor('needle', liveryOf(DEFAULT_LOOK)))).toBe(
      lookKey({ ...lookFor('needle', liveryOf(DEFAULT_LOOK)), ink: 0xffffff }),
    );
  });
});

describe('the look, wherever the player is named', () => {
  it("puts the player's badge before their name, and nobody else's before theirs", () => {
    // Nothing chosen and nothing said: the game's own look has no badge of the wearer's own.
    expect(badgeOf('player')).toBe('');
    setPlayerLook(lookFor('needle', liveryOf({ ...DEFAULT_LOOK, emblem: 'comet' })));
    expect(badgeOf('player')).toContain(`d="${itemOf('emblem:comet')?.path}"`);
    for (const rival of RIVALS) expect(badgeOf(rival.id), rival.name).toBe('');
    // No badge is no picture.
    setPlayerLook(lookFor('needle', liveryOf({ ...DEFAULT_LOOK, emblem: 'none' })));
    expect(badgeOf('player')).toBe('');
  });

  it('is in the table a season ends on, and in the field beside the garage', () => {
    setPlayerLook(
      lookFor(
        'anvil',
        liveryOf({
          ...DEFAULT_LOOK,
          paint: 'heather',
          emblem: 'chevron',
          plate: 'slant',
          number: '42',
        }),
      ),
    );
    const table = document.createElement('div');
    table.innerHTML = sheetHtml(
      seasonSheet({
        final: newSeason(5),
        applied: undefined,
        look: DEFAULT_LOOK,
        animate: false,
      }),
    );
    const rows = [...table.querySelectorAll<HTMLElement>('.res-order li')];
    expect(rows).toHaveLength(FIELD);
    expect(
      rows
        .filter((row) => row.querySelector('.bdg') !== null)
        .map((row) => row.className.trim()),
    ).toEqual(['me']);
    // The row is the paint's colour, as every row is its racer's.
    expect(
      table.querySelector<HTMLElement>('.res-order li.me')?.style.getPropertyValue('--c'),
    ).toBe('#a596c3');
  });
});

describe('the ship as a drawing, until the turntable arrives', () => {
  const page = (html: string): HTMLElement => {
    const root = document.createElement('div');
    root.innerHTML = html;
    return root;
  };

  it('draws each hull in the paint, with the trim laid on by the pattern, the badge and the number', () => {
    const look: Look = {
      ...DEFAULT_LOOK,
      paint: 'lagoon',
      trim: 'gilt',
      pattern: 'chevron',
      emblem: 'nova',
      plate: 'outline',
      number: '42',
    };
    for (const hull of HULL_IDS) {
      const svg = page(flatShip(hull, look));
      expect(svg.querySelector('clipPath path')?.getAttribute('d')).toBe(
        HULL_SHAPE[hull],
      );
      expect(svg.querySelector('g[clip-path] rect')?.getAttribute('fill')).toBe(
        '#007896',
      );
      expect(svg.querySelector('g[clip-path] g')?.getAttribute('fill')).toBe('#f5c542');
      expect(svg.querySelectorAll('g[clip-path] g path')).toHaveLength(2);
      expect(svg.innerHTML).toContain(`d="${itemOf('emblem:nova')?.path}"`);
      const number = svg.querySelector('text');
      expect(number?.textContent).toBe('42');
      // An outlined number is its outline.
      expect(number?.getAttribute('fill')).toBe('none');
    }
    // A solid hull has nothing laid on it, and no badge is no badge.
    const bare = page(
      flatShip('needle', { ...DEFAULT_LOOK, pattern: 'solid', emblem: 'none' }),
    );
    expect(bare.querySelector('g[clip-path] g')?.children).toHaveLength(0);
    expect(bare.querySelectorAll('path')).toHaveLength(2);
    // The Anvil's stripe runs down each of its two hulls.
    expect(
      page(flatShip('anvil', DEFAULT_LOOK)).querySelectorAll('g[clip-path] g rect'),
    ).toHaveLength(2);
    expect(
      page(flatShip('needle', DEFAULT_LOOK)).querySelectorAll('g[clip-path] g rect'),
    ).toHaveLength(1);
  });

  it('steps aside when the turntable is on the screen', () => {
    const profile = defaultProfile();
    expect(
      page(preseasonHtml(faceOf(profile), { tab: 'paint' }))
        .querySelector('.ps')
        ?.classList.contains('staged'),
    ).toBe(false);
    expect(
      page(preseasonHtml(faceOf(profile, { staged: true }), { tab: 'paint' }))
        .querySelector('.ps')
        ?.classList.contains('staged'),
    ).toBe(true);
    // It is there either way: the screen is whole before the stage has been fetched.
    expect(
      page(
        preseasonHtml(faceOf(profile, { staged: true }), { tab: 'paint' }),
      ).querySelector('.ps-flat'),
    ).not.toBeNull();
  });
});
