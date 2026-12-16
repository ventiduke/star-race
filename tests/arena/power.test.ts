// @vitest-environment jsdom
// Nothing the pass gives is power. A look, a tier, a title, a contract: none
// of them reaches a race, and every hull and every league is open to a
// profile that has earned nothing.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PASS_TIERS, TITLES, type Look } from '../../src/arena/meta/cosmetics';
import { renownFor } from '../../src/arena/meta/pass';
import { defaultProfile, migrateProfile, unlocksOf, withLook, type Profile } from '../../src/arena/meta/profile';
import { LEAGUE_IDS } from '../../src/arena/sim/brain';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import { chooseFor, dashDue, fieldOf, endStage, newDash, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { lookFor, setPlayerTitle } from '../../src/arena/ui/looks';
import { liveryOf } from '../../src/arena/meta/cosmetics';
import { mountPreseason } from '../../src/arena/ui/preseason';
import { passOf } from '../../src/arena/meta/pass';
import { setPlayerLook } from '../../src/render3d/livery';

const ROOT = resolve(__dirname, '../..');

/** Every file a module imports, followed to the end: relative imports only, which is all the sim has. */
function reach(start: string): Set<string> {
  const seen = new Set<string>();
  const todo = [start];
  while (todo.length > 0) {
    const file = todo.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) {
      const base = resolve(dirname(file), match[1] as string);
      for (const candidate of [`${base}.ts`, join(base, 'index.ts'), base]) {
        try {
          readFileSync(candidate);
          todo.push(candidate);
          break;
        } catch {
          // Not this one.
        }
      }
    }
  }
  return seen;
}

/** A season flown to its end as the shell flies one, the player's shopping done by a scripted racer. */
function fly(seed: number, league: 'rookie' | 'club' | 'works'): Season {
  let season: Season = newSeason(seed, { league, style: 'racer' });
  for (let guard = 0; guard < 80 && !season.over; guard += 1) {
    if (dashDue(season)) season = endStage(season, takesOf(finishDash(newDash(season)))).season;
    else if (season.offer !== undefined) season = chooseFor(season);
    else season = playRound(season, undefined, true).season;
  }
  return season;
}

describe('nothing the pass gives is power', () => {
  it('cannot reach a race: nothing the simulation runs imports the pass, a screen, the shell or the renderer', () => {
    const sim = join(ROOT, 'src/arena/sim');
    for (const file of readdirSync(sim).filter((name) => name.endsWith('.ts'))) {
      for (const reached of reach(join(sim, file))) {
        const path = relative(ROOT, reached);
        expect(path, `${file} reaches ${path}`).not.toMatch(/^src\/(arena\/(meta|ui|app)|render3d|render)\//);
        expect(path, `${file} reaches ${path}`).not.toMatch(/main\.ts$/);
      }
    }
  });

  it('flies the same seasons, to the last number, whatever the player wears and has earned', () => {
    const plain = defaultProfile();
    const decked = migrateProfile({ renown: renownFor(30) + 5000, titles: TITLES.map((title) => title.key) });
    const loud: Partial<Look> = { paint: 'magenta', trim: 'ink', finish: 'metal', pattern: 'chevron', number: '99', title: 'champion' };
    const worn = withLook(decked, loud);
    expect(worn.look).not.toEqual(plain.look);
    const flights = [plain, worn].map((profile) => {
      // Dressed as the shell dresses the player's ship, then flown.
      setPlayerLook(lookFor('anvil', liveryOf(profile.look)));
      setPlayerTitle(profile.look.title);
      return LEAGUE_IDS.map((league) => JSON.stringify(fly(4242, league)));
    });
    expect(flights[1]).toEqual(flights[0]);
  });

  it('leaves every hull and every league open to a profile that has earned nothing', () => {
    document.body.innerHTML = '<div id="pre"></div>';
    const root = document.getElementById('pre') as HTMLElement;
    const picked: string[] = [];
    const pre = mountPreseason(root, {
      onHull: (hull) => picked.push(`hull:${hull}`),
      onLeague: (league) => picked.push(`league:${league}`),
      onLength: (length) => picked.push(`length:${length}`),
      onLook: () => undefined,
      onPreview: (id) => picked.push(`preview:${String(id)}`),
      onStart: () => undefined,
      onResume: () => undefined,
      onPass: () => undefined,
      onProfile: () => undefined,
      onSettings: () => undefined,
      onTurn: () => undefined,
    });
    const fresh: Profile = defaultProfile();
    pre.show({ choice: fresh.setup, look: fresh.look, unlocks: unlocksOf(fresh), pass: passOf(0), next: PASS_TIERS[0], staged: false, rivals: fieldOf(1) });
    for (const hull of HULL_IDS) {
      const button = root.querySelector<HTMLElement>(`[data-do="pickhull"][data-k="${hull}"]`);
      expect(button, hull).not.toBeNull();
      expect(button?.getAttribute('aria-disabled')).toBeNull();
      expect(button?.classList.contains('locked')).toBe(false);
      button?.click();
    }
    for (const league of LEAGUE_IDS) {
      const button = root.querySelector<HTMLElement>(`[data-do="pickleague"][data-k="${league}"]`);
      expect(button, league).not.toBeNull();
      expect(button?.getAttribute('aria-disabled')).toBeNull();
      expect(button?.classList.contains('locked')).toBe(false);
      button?.click();
    }
    expect(picked).toEqual([...HULL_IDS.map((hull) => `hull:${hull}`), ...LEAGUE_IDS.map((league) => `league:${league}`)]);
  });
});
