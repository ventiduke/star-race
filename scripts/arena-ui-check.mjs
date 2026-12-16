// Every screen of the arena game on three phones, measured.
//
//   npm run dev -- --port 5191 --strictPort        (in another shell)
//   node scripts/arena-ui-check.mjs [--url http://localhost:5191/star-race/] [--shots <dir>] [--json <file>]
//                                   [--only 844x390,667x375] [--scenes shops,dash] [--any-face] [--legacy]
//
// Opens every saved season as a player does: the page loads on the home screen,
// and its Continue is tapped. Drives the home screen (every group of looks, a
// thing that is locked and previewed, the drawing that stands in for the
// turntable, and a profile part-way along the pass; with a season in progress,
// Continue, previews of a paint, a badge, a plate and a tier of the pass, the
// sheet that asks before a season is given up, and the garage's Home and back), the garage, the shop in every state a
// card can be in, the route sheet, a race, its results, the dash's result, the
// augment choice (the newest augments offered too), the pass and the profile (from the screen a season starts from, and the
// contracts and the pass from the garage during a season), and the end of a season (as champion,
// cut, and in the middle; a reward worn from it; a reload on it), the settings (from both gears),
// the codex (from the settings, the shop and the pass), the reset that asks first, the question
// Race asks with credits unspent, and the first season's five coach marks under headless Chromium at
// 844x390, 667x375 and 740x320 — and once more at 844x390 with a notch and a
// home bar emulated — and fails (exit 1) on any of four things a phone cannot
// forgive:
//
//   primary   a button that moves the game on is not wholly on the screen
//   small     something tappable is under 44 px either way
//   clipped   an element's text is bigger than the box that cuts it off, or runs out of the button it is on
//   inset     words or a button are under the notch or the home bar
//
// What is allowed to break a rule is listed in ALLOW below, each with its
// reason; nothing else is. It needs Playwright, which this repository does not
// depend on (a global install is found by itself), so it is not part of
// `npm test`. Software GL draws the race slowly: nothing here judges motion.
//
// `--only` is the phones to look at and `--scenes` the scenes (setup, looks, home, homeover, end, fresh,
// augments, nine, levelup, shops, vault, late, cut, out, solo, dash, settings, coach): one phone at a time is
// how to run it on a slow machine. It stops at once, measuring nothing, when
// the game's own type has not loaded — a box that fits a fallback face says
// nothing about one that has to fit Barlow, and a dev server in a git worktree
// whose node_modules is a link serves no fonts; `--any-face` measures anyway.
//
// `--legacy` opens the saves the way the game before the storage module read
// them, which is how the "before" numbers of the change that added this script
// were taken.

// This file runs in Node, and hands functions to a page: it names the globals of both.
/* global process, console, window, document, getComputedStyle, SVGElement, localStorage, sessionStorage */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : (args[i + 1] ?? fallback);
};
const URL_BASE = flag('url', 'http://localhost:5191/star-race/');
const SHOTS = flag('shots', '');
const JSON_OUT = flag('json', '');
const LEGACY = args.includes('--legacy');
const ONLY = flag('only', '');
const SCENES = flag('scenes', '');
const ANY_FACE = args.includes('--any-face');

/** Playwright, wherever it is: beside the repository, or installed for the whole machine. */
function findPlaywright() {
  const roots = [here, '/'];
  try {
    roots.push(`${execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()}/`);
  } catch {
    // No npm: the two places already listed will have to do.
  }
  for (const root of roots) {
    try {
      return createRequire(root)('playwright');
    } catch {
      // Not here.
    }
  }
  throw new Error('Playwright is not installed: npm install -g playwright');
}
const { chromium } = findPlaywright();

/** The phones. A notch on both ends and a home bar, as an iPhone on its side has them. */
const NOTCH = { top: 0, right: 47, bottom: 21, left: 47 };
const PHONES = [
  { name: '844x390', width: 844, height: 390 },
  { name: '667x375', width: 667, height: 375 },
  { name: '740x320', width: 740, height: 320 },
  { name: '844x390-notch', width: 844, height: 390, inset: NOTCH },
].filter((phone) => ONLY === '' || ONLY.split(',').includes(phone.name));

/**
 * What may break a rule, and why. A selector, the rule it is excused from, and
 * the reason in a sentence: the list is meant to be short enough to read.
 */
const ALLOW = [
  { rule: 'small', selector: '.racer', why: 'the field rail: ten rows cannot be 44 px in a phone on its side; it becomes a sheet when the garage is re-laid' },
  { rule: 'small', selector: '.stat', why: 'six numbers and a tab in the height of a phone: 44 px wide rows, a little under it tall, until the garage is re-laid' },
  { rule: 'small', selector: '.set.league', why: 'as the stat rows: the same column' },
  { rule: 'small', selector: '.mod', why: 'a module is the size the hull gives it' },
  { rule: 'small', selector: '.lnk', why: 'a faction named in a sentence: the Factions tab is the 44 px way to the same thing' },
  { rule: 'clipped', selector: '.lnk', why: 'its tap area is made 44 px tall by an unseen box that stands out of it, and that box is all that spills' },
  { rule: 'clipped', selector: '.mod .nm, .cell .nm', why: 'a part name on a module is clamped to two lines; its full name is in the strip when tapped' },
  { rule: 'clipped', selector: '.arm *, .fork *', why: 'the route sheet is re-laid in a later stage' },
];

/** Measured inside the page. */
const AUDIT = ({ inset, allow, primary }) => {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const safe = { left: inset.left, top: inset.top, right: W - inset.right, bottom: H - inset.bottom };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let p = el; p !== null; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  /**
   * What of an element can be seen: its box, less whatever an ancestor that
   * scrolls or clips has cut away. Something scrolled out of a sheet's middle
   * is not on the screen, wherever its box says it is.
   */
  const seenBox = (el) => {
    const r = el.getBoundingClientRect();
    const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let p = el.parentElement; p !== null; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      box.left = Math.max(box.left, c.left);
      box.top = Math.max(box.top, c.top);
      box.right = Math.min(box.right, c.right);
      box.bottom = Math.min(box.bottom, c.bottom);
    }
    return box;
  };
  /** Whether the element is what a finger at its middle would touch. */
  const topmost = (el) => {
    const r = el.getBoundingClientRect();
    const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2));
    const y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
    const hit = document.elementFromPoint(x, y);
    return hit !== null && (el.contains(hit) || hit.contains(el));
  };
  const nameOf = (el) => {
    const chain = [];
    for (let p = el; p !== null && p !== document.body && chain.length < 3; p = p.parentElement) {
      const cls = typeof p.className === 'string' ? p.className.trim().split(/\s+/).filter((c) => c !== '' && c !== 'picked' && c !== 'on') : [];
      chain.unshift((p.id ? `#${p.id}` : '') + (cls.length > 0 ? `.${cls.join('.')}` : p.id ? '' : p.tagName.toLowerCase()));
    }
    return chain.join(' > ');
  };
  const textOf = (el) => (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '');
  // What the allow list let through is counted too: an entry that excuses nothing should go.
  const let_ = {};
  const excused = (rule, el) => {
    const by = allow.find((a) => a.rule === rule && el.matches(a.selector));
    if (by !== undefined) let_[`${rule} ${by.selector}`] = (let_[`${rule} ${by.selector}`] ?? 0) + 1;
    return by !== undefined;
  };
  const boxOf = (el) => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
  };

  // A button under a sheet is not one the player is being asked to press: the
  // way on is looked for in whatever is on top.
  const layer = ['#modal.on', '#shop.on', '#route.on', '#pre.on'].map((selector) => document.querySelector(selector)).find((el) => el !== null) ?? null;

  const all = [...document.querySelectorAll('#app *')].filter((el) => !(el instanceof SVGElement) && shown(el));
  const out = { primary: [], small: [], clipped: [], inset: [], allowed: let_, counted: { taps: 0, primary: 0 } };

  for (const el of all) {
    const r = el.getBoundingClientRect();
    const seen = seenBox(el);
    const tappable = el.matches('button, a, [data-do]');
    const top = topmost(el);

    if (el.matches(primary) && (layer === null || layer.contains(el))) {
      out.counted.primary += 1;
      const inside = r.left >= safe.left - 0.5 && r.top >= safe.top - 0.5 && r.right <= safe.right + 0.5 && r.bottom <= safe.bottom + 0.5;
      // All of it has to be there: a button half scrolled away is a button that is not on the screen.
      const whole = seen.right - seen.left >= r.width - 1 && seen.bottom - seen.top >= r.height - 1;
      if (!inside || !whole || !top) {
        out.primary.push({ el: nameOf(el), text: textOf(el), box: boxOf(el), why: !inside ? 'outside' : !whole ? 'scrolled away' : 'covered' });
      }
    }
    // Scrolled out of sight, or under something else: nothing more to hold it to.
    if (seen.right - seen.left < 1 || seen.bottom - seen.top < 1 || !top) continue;

    if (tappable) {
      out.counted.taps += 1;
      if ((r.width < 43.5 || r.height < 43.5) && !excused('small', el)) {
        out.small.push({ el: nameOf(el), text: textOf(el), size: `${Math.round(r.width)}x${Math.round(r.height)}` });
      }
    }

    const cs = getComputedStyle(el);
    const cuts = /hidden|clip/.test(cs.overflowX + cs.overflowY);
    // Cut off by its own box — or, on a button that cuts nothing, run out of it and printed over whatever is beside it.
    if ((cuts || tappable) && textOf(el) !== '' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) && !excused('clipped', el)) {
      out.clipped.push({
        el: nameOf(el),
        text: textOf(el),
        box: `${el.clientWidth}x${el.clientHeight}`,
        needs: `${el.scrollWidth}x${el.scrollHeight}`,
      });
    }

    if ((inset.left > 0 || inset.right > 0 || inset.top > 0 || inset.bottom > 0) && (tappable || ownText(el))) {
      const under = seen.left < safe.left - 1 || seen.right > safe.right + 1 || seen.top < safe.top - 1 || seen.bottom > safe.bottom + 1;
      if (under && !excused('inset', el)) out.inset.push({ el: nameOf(el), text: textOf(el), box: boxOf(el) });
    }
  }
  return out;
};

/** The buttons that move the game on. */
const PRIMARY = [
  '[data-primary]',
  '[data-do=start]',
  '[data-do=race]',
  '[data-do=continue]',
  '[data-do=new]',
  '[data-do=dashdone]',
  '[data-do=closeshop]',
  '[data-do=closeroute]',
  '[data-do=buy]',
  '#modal [data-do=augment]',
].join(', ');

const saves = JSON.parse(
  execFileSync('npx', ['tsx', resolve(here, 'arena-ui-saves.ts')], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
);
if (SHOTS !== '') mkdirSync(SHOTS, { recursive: true });

// Software GL, so the race draws with no GPU; and nothing asked of the network but the page itself.
const browser = await chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-component-update',
    '--disable-background-networking',
  ],
});

const report = [];
const errors = [];
/** The two families every screen is set in, as `document.fonts.load` is asked for them. */
const FACES = ['400 14px Barlow', '700 14px "Barlow Condensed"'];
let fontsSaid = false;
/**
 * How long anything is waited for. Software GL stands the 3D stage up in a
 * second on an idle machine and in most of a minute on a busy one, and a check
 * that fails because the machine was busy teaches people to run it again
 * instead of reading it.
 */
const WAIT = 90000;
/**
 * The first season's coach marks, and whether Race asks first with credits unspent. Every scene but the
 * one that is there to show them opens on a profile that has been through them: a mark laid beside the
 * Shop button is not what a scene about the bench is measuring, and a question before the race would
 * stop a scene that only wants to race. A scene's own profile is laid over this one.
 */
const COACHED = { v: 3, seen: ['shop', 'buy', 'step', 'race', 'renown'], settings: { nudge: false } };

/** A save as the game keeps it: a season, or (`_stands`) a season kept standing on a sheet. */
const runOf = (save) => {
  const kept = saves._stands?.[save];
  return kept === undefined ? { season: saves[save] } : { season: saves[kept.save], stand: kept.stand };
};

for (const phone of PHONES) {
  const inset = phone.inset ?? { top: 0, right: 0, bottom: 0, left: 0 };

  /** Every browser context a scene has opened: shut when the scene ends, however it ends. */
  const opened = [];
  /**
   * A page on a phone, opened as a player opens the game. With a save, the season is put where the game keeps it
   * before the page loads, so the page opens on the home screen with Continue — which is tapped, and the scene starts
   * where the season stands (the garage, or what it waits on) — or, for a season that has ended, on its own sheet.
   * `home: true` stays on the home screen instead.
   */
  const open = async (save, profile, { home: home_ = false } = {}) => {
    const context = await browser.newContext({
      viewport: { width: phone.width, height: phone.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    opened.push(context);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${phone.name} ${save}: ${String(error).slice(0, 300)}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${phone.name} ${save}: console: ${message.text().slice(0, 300)}`);
    });
    if (LEGACY) {
      await page.addInitScript((text) => {
        if (sessionStorage.getItem('once') === null) {
          localStorage.setItem('star-race.arena.v14', text);
          sessionStorage.setItem('once', '1');
        }
      }, JSON.stringify(saves[save]));
    }
    // A season to open on, as the game keeps it: once, before the game reads it (a reload later finds what the game kept).
    if (!LEGACY && save !== undefined) {
      await page.addInitScript((text) => {
        if (sessionStorage.getItem('ran') === null) {
          localStorage.setItem('star-race.run', text);
          sessionStorage.setItem('ran', '1');
        }
      }, JSON.stringify({ ...saves._run, ...runOf(save) }));
    }
    // A profile to open with: put where the game keeps it, once, before the game reads it.
    if (!LEGACY) {
      await page.addInitScript((text) => {
        if (sessionStorage.getItem('profiled') === null) {
          localStorage.setItem('star-race.profile.v1', text);
          sessionStorage.setItem('profiled', '1');
        }
      }, JSON.stringify({ ...COACHED, ...profile }));
    }
    if (phone.inset !== undefined) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: phone.inset });
    }
    await page.goto(`${URL_BASE}?q=low`);
    await page.waitForFunction(() => window.__arena !== undefined, undefined, { timeout: WAIT });
    if (!LEGACY && save !== undefined) {
      // Every load opens on the home screen; a season that has ended opens on its sheet.
      const over = runOf(save).season.over === true;
      await until(page, [over ? 'over' : 'setup']);
      if (!over) {
        const said = await page.evaluate(() => ({
          home: window.__arena.state().home,
          go: document.querySelector('#pre [data-primary]')?.getAttribute('data-do') ?? 'none',
        }));
        if (said.home === null || said.go !== 'resume') {
          errors.push(`${phone.name} ${save}: the home screen opened with ${said.home === null ? 'no season to continue' : 'a season'} and its big button is ${said.go}, not Continue`);
        } else if (!home_) {
          await page.locator('#pre [data-primary][data-do=resume]').click({ timeout: 10000 });
          await until(page, ['garage', 'dash', 'results', 'dashdone']);
        }
      }
    }
    // Nothing is measured in a fallback face: a box that fits Arial says nothing about one that has to fit Barlow.
    const missing = await page.evaluate(async (faces) => {
      const out = [];
      for (const face of faces) {
        try {
          if ((await document.fonts.load(face)).length === 0) out.push(face);
        } catch {
          out.push(face);
        }
      }
      await document.fonts.ready;
      return out;
    }, FACES);
    if (missing.length > 0 && !fontsSaid) {
      fontsSaid = true;
      const said =
        `the game's own type did not load (${missing.join('; ')}), so every screen ${ANY_FACE ? 'was' : 'would be'} measured in a fallback face. ` +
        'Where node_modules is a link to another folder, as in a git worktree, the dev server refuses to serve the fonts from it: ' +
        'start it with a config whose server.fs.allow names the real folder, or point --url at `vite preview` of a build.';
      if (!ANY_FACE) {
        // Six minutes of numbers about the wrong face are worse than none: say so now, and stop.
        console.log(`\nNOT RUN: ${said}\n(--any-face measures in whatever face there is.)`);
        await browser.close();
        process.exit(2);
      }
      errors.push(said);
    }
    await page.waitForTimeout(700);
    return page;
  };

  const snap = async (page, state) => {
    await page.waitForTimeout(250);
    if (SHOTS !== '') await page.screenshot({ path: `${SHOTS}/${phone.name}-${state}.png` });
    const found = await page.evaluate(AUDIT, { inset, allow: ALLOW, primary: PRIMARY });
    report.push({ phone: phone.name, state, ...found });
    const n = (list) => String(list.length).padStart(2);
    console.log(
      `${phone.name.padEnd(14)} ${state.padEnd(18)} primary ${n(found.primary)}  small ${n(found.small)}  clipped ${n(found.clipped)}  inset ${n(found.inset)}   (${found.counted.taps} tappable)`,
    );
  };

  // A tap that did not land leaves the wrong screen up to be measured and passed: it is an error, not a shrug.
  // (The game before this script had other buttons, so `--legacy` lets them go.)
  // `force` is for a thing marked as not to be had (`aria-disabled`): a finger can still land on it, and what happens then is looked at.
  const tap = async (page, selector, nth = 0, force = false) => {
    try {
      await page.locator(`${selector}:visible`).nth(nth).click({ timeout: 10000, force });
      await page.waitForTimeout(200);
      return true;
    } catch {
      if (!LEGACY) errors.push(`${phone.name}: nothing to tap at ${selector}${nth > 0 ? ` (${nth})` : ''}`);
      return false;
    }
  };
  /**
   * What each card in the open shop says buying it does, as the kind of thing it is: `ship` (fits now), `bench`
   * (a new mod with no slot), `wait` (a spare), `star` (the spare that adds one), `none` (no room), `done` (every
   * star). Held to what the scene was made to show.
   */
  const shows = async (page, state, want) => {
    // The card says it on its button, and in one word for a script.
    const said = await page.evaluate(() =>
      [...document.querySelectorAll('#shop .s-card:not(.sold)')].map((el) => el.getAttribute('data-lands') ?? '"?"'),
    );
    if (said.join(' ') !== want) errors.push(`${phone.name} ${state}: the cards say [${said.join(' ')}], and this scene is there to show [${want}]`);
  };
  const until = async (page, want, timeout = WAIT) => {
    await page.waitForFunction((m) => m.includes(window.__arena.state().mode), want, { timeout });
  };
  /** On the screen a season starts from: wait for the turntable, and for a frame of it. */
  const staged = async (page) => {
    await page.waitForFunction(() => window.__arena.state().stage === true && document.querySelector('#app.staged') !== null, undefined, { timeout: WAIT });
    await page.waitForTimeout(900);
  };
  /** Press Race, wait for the film, and go straight to the end of it. */
  const race = async (page) => {
    await tap(page, '[data-do=race]');
    await until(page, ['race']);
    await page.waitForTimeout(600);
  };
  const skip = async (page) => {
    await tap(page, '[data-do=skip]');
    await until(page, ['results']);
    await page.waitForTimeout(500);
  };

  const scenarios = {
    // No season kept and no seed asked for: the game opens on the screen a season starts from.
    async setup() {
      const page = await open(undefined);
      await until(page, ['setup']);
      await staged(page);
      await snap(page, 'new-season');
      // The season's nine rivals of the twelve, three on each hull.
      const grid = await page.evaluate(() => [...document.querySelectorAll('#pre .ps-gg')].map((group) => group.querySelectorAll('i').length));
      if (grid.join(' ') !== '3 3 3') errors.push(`${phone.name} setup: the grid shows [${grid.join(' ')}] rivals a hull, not three on each of three`);
      // The ship is a drawing until the turntable has been fetched, and for good where there is no WebGL:
      // the screen is measured that way too, by taking the turntable off it for a moment.
      const drawn = (on) =>
        page.evaluate((flat) => {
          document.querySelector('#app')?.classList.toggle('staged', !flat);
          document.querySelector('#pre .ps')?.classList.toggle('staged', !flat);
        }, on);
      await drawn(true);
      await snap(page, 'new-season-drawn');
      await drawn(false);
      for (const tab of ['trim', 'coat', 'badge', 'number']) {
        await tap(page, `[data-do=looktab][data-k=${tab}]`);
        await snap(page, `new-season-${tab}`);
      }
      // A thing that has to be earned is there, and is not put on: a tap previews it on the ship, and keeps nothing.
      await tap(page, '[data-do=looktab][data-k=paint]');
      await tap(page, '.sw.locked');
      const refused = await page.evaluate(() => ({
        paint: window.__arena.state().look.paint,
        preview: window.__arena.state().preview,
        kept: JSON.parse(localStorage.getItem('star-race.profile.v1') ?? '{}').look?.paint ?? 'cobalt',
        said: (document.querySelector('#pre .ps-peek')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      }));
      if (refused.paint !== 'cobalt' || refused.kept !== 'cobalt' || refused.preview === null || !/Tier \d+ of the pass/.test(refused.said)) {
        errors.push(`${phone.name} setup: a locked paint was tapped and the ship wears ${refused.paint} (kept: ${refused.kept}), the preview is ${refused.preview}, and beside the ship it says "${refused.said}"`);
      }
      await snap(page, 'new-season-locked');
      await tap(page, '#pre [data-do=unpreview]');
      await tap(page, '[data-do=pickhull]', 2);
      await tap(page, '[data-do=pickleague]', 2);
      // A sprint, and the pass while it is picked: its contracts are measured against a sprint.
      await tap(page, '[data-do=picklength][data-k=sprint]');
      await tap(page, '[data-do=pass]');
      await snap(page, 'new-season-sprint-pass');
      await tap(page, '#modal [data-do=close]');
      await tap(page, '[data-do=look][data-k="paint:sky"]');
      await snap(page, 'new-season-picked');
      await tap(page, '[data-do=start]');
      await until(page, ['garage']);
      const begun = await page.evaluate(() => {
        const state = window.__arena.state();
        return { hull: state.hull, league: state.league, length: state.length, choice: state.choice, paint: state.look.paint, pre: document.querySelector('#pre.on') !== null };
      });
      if (begun.length !== 'sprint' || begun.choice.length !== 'sprint') {
        errors.push(`${phone.name} setup: a sprint was picked and the season began as ${begun.length} (the screen had ${begun.choice.length})`);
      }
      if (begun.hull !== begun.choice.hull || begun.league !== begun.choice.league) {
        errors.push(`${phone.name} setup: started ${begun.hull}/${begun.league}, not the ${begun.choice.hull}/${begun.choice.league} that was picked`);
      }
      if (begun.paint !== 'sky' || begun.pre) errors.push(`${phone.name} setup: the season began in ${begun.paint}, not the sky that was put on${begun.pre ? ', and the screen it started from is still up' : ''}`);
      await snap(page, 'garage-started');
      await tap(page, '[data-do=hull]');
      await snap(page, 'garage-hull');
      await page.close();
    },
    // The same screen for somebody part-way along the pass, in a look they earned; the pass chip; and that look in a race.
    async looks() {
      const worn = { paint: 'orchid', trim: 'ink', finish: 'matte', pattern: 'split', emblem: 'delta', plate: 'block', number: '42' };
      // 3,300 Renown is tier eleven: what is worn above is all owned, and more than half of everything is still locked.
      const page = await open(undefined, { v: 2, renown: 3300, look: worn, setup: { hull: 'lantern', league: 'works' } });
      await until(page, ['setup']);
      await staged(page);
      const look = await page.evaluate(() => window.__arena.state().look);
      for (const [kind, key] of Object.entries(worn)) {
        if (look[kind] !== key) errors.push(`${phone.name} looks: the profile wears ${kind} ${key} and the screen opened in ${look[kind]}`);
      }
      await snap(page, 'pre-unlocked');
      for (const tab of ['trim', 'coat', 'badge', 'number']) {
        await page.evaluate((name) => window.__arena.lookTab(name), tab);
        await snap(page, `pre-unlocked-${tab}`);
      }
      await tap(page, '[data-do=pass]');
      // The pass: thirty tiers, exactly one of them next and in view; three contracts, each with a swap.
      const passed = await page.evaluate(() => {
        const next = document.querySelector('#modal .pt.next');
        const strip = document.querySelector('#modal .pt-strip');
        const box = next?.getBoundingClientRect();
        const view = strip?.getBoundingClientRect();
        return {
          tiles: document.querySelectorAll('#modal .pt').length,
          next: document.querySelectorAll('#modal .pt.next').length,
          seen: box !== undefined && view !== undefined && box.left >= view.left - 1 && box.right <= view.right + 1,
          swaps: document.querySelectorAll('#modal [data-do=swap]').length,
        };
      });
      if (passed.tiles !== 30 || passed.next !== 1 || !passed.seen || passed.swaps !== 3) {
        errors.push(`${phone.name} looks: the pass shows ${passed.tiles} tiers, ${passed.next} next (${passed.seen ? 'in view' : 'out of view'}), ${passed.swaps} swaps`);
      }
      await snap(page, 'pre-pass');
      await page.evaluate(() => {
        const body = document.querySelector('#modal .sh-body');
        if (body !== null) body.scrollTop = body.scrollHeight;
      });
      await tap(page, '#modal [data-do=swap]', 1);
      const swapped = await page.evaluate(() => document.querySelectorAll('#modal [data-do=swap]').length);
      if (swapped !== 0) errors.push(`${phone.name} looks: after the free swap ${swapped} swaps are still offered`);
      await snap(page, 'pre-pass-swapped');
      await tap(page, '#modal [data-do=profile]');
      await snap(page, 'pre-profile');
      await tap(page, '#modal [data-do=close]');
      // The records are one tap from the screen itself: the plate under the ship, which wears the title.
      await tap(page, '#pre [data-do=profile]');
      const plate = await page.evaluate(() => document.querySelector('#modal .sh-profile') !== null);
      if (!plate) errors.push(`${phone.name} looks: the plate under the ship did not open the records`);
      await snap(page, 'pre-profile-plate');
      await tap(page, '#modal [data-do=close]');
      // The look goes with the ship: the garage, the order in a race, and what the race said.
      await tap(page, '[data-do=start]');
      await until(page, ['garage']);
      await snap(page, 'garage-looked');
      await race(page);
      await page.evaluate(() => {
        window.__arena.hold(true);
        window.__arena.seek(0.4);
      });
      await page.waitForTimeout(2500);
      const tower = await page.evaluate(() => document.querySelectorAll('#hud .r-row.me .bdg').length);
      if (tower !== 1) errors.push(`${phone.name} looks: the player's badge is beside YOU in the order ${tower} times, not once`);
      await snap(page, 'race-looked');
      await page.evaluate(() => window.__arena.hold(false));
      await skip(page);
      await snap(page, 'results-looked');
      await page.close();
    },
    // The home screen with a season in progress: Continue saying where it stands, a locked paint, badge and plate
    // previewed on the ship, a tier of the pass tried on from its sheet, the pickers made the next season's, the sheet
    // that asks before a season is given up (kept, then given up: paid once), the garage's Home and back with nothing
    // lost, and a reload on the home screen.
    async home() {
      const page = await open('nine', undefined, { home: true });
      await staged(page);
      // What a button says, its lines apart.
      const at = await page.evaluate(() => {
        const lines = (el) => (el === null ? '' : [...el.children].map((line) => line.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim());
        return { home: window.__arena.state().home, go: lines(document.querySelector('#pre [data-primary]')), corner: lines(document.querySelector('#pre .ps-alt')) };
      });
      if (!/^Continue (Race|Solo run|Pacing lap)/.test(at.go) || !/Needle · Club/.test(at.go) || !/^New season/.test(at.corner)) {
        errors.push(`${phone.name} home: the big button says "${at.go}" and the corner "${at.corner}"`);
      }
      await snap(page, 'home-continue');
      // Locked looks, looked at: a paint, a badge and a plate, each on the ship, none worn.
      const worn = await page.evaluate(() => window.__arena.state().look);
      for (const [tab, state] of [['paint', 'home-preview-paint'], ['badge', 'home-preview-badge'], ['number', 'home-preview-plate']]) {
        await tap(page, `[data-do=looktab][data-k=${tab}]`);
        await tap(page, '#pre .sw.locked');
        const seen = await page.evaluate(() => ({ preview: window.__arena.state().preview, look: window.__arena.state().look, banner: document.querySelector('#pre .ps-peek') !== null }));
        if (seen.preview === null || !seen.banner || JSON.stringify(seen.look) !== JSON.stringify(worn)) {
          errors.push(`${phone.name} home: a locked ${tab} tapped: preview ${seen.preview}, said beside the ship ${seen.banner}, and the look ${JSON.stringify(seen.look)}`);
        }
        await snap(page, state);
      }
      // Without the turntable, the drawing wears the preview.
      await page.evaluate(() => {
        document.querySelector('#app')?.classList.remove('staged');
        document.querySelector('#pre .ps')?.classList.remove('staged');
      });
      await snap(page, 'home-preview-drawn');
      await page.evaluate(() => {
        document.querySelector('#app')?.classList.add('staged');
        document.querySelector('#pre .ps')?.classList.add('staged');
      });
      await tap(page, '#pre [data-do=unpreview]');
      // A tier of the pass not reached, tried on from the pass's sheet.
      await tap(page, '#pre [data-do=pass]');
      await tap(page, '#modal [data-do=preview]', 2);
      const tried = await page.evaluate(() => ({ preview: window.__arena.state().preview, sheet: window.__arena.state().sheet }));
      if (tried.preview === null || tried.sheet) errors.push(`${phone.name} home: a tier tapped on the pass left preview ${tried.preview} and the sheet ${tried.sheet ? 'up' : 'down'}`);
      await snap(page, 'home-preview-pass');
      // Another hull: the pickers are the next season's, the big button New season, and Continue in the corner.
      await tap(page, '[data-do=pickhull][data-k=anvil]');
      const next = await page.evaluate(() => ({
        go: document.querySelector('#pre [data-primary]')?.getAttribute('data-do'),
        corner: document.querySelector('#pre .ps-alt')?.getAttribute('data-do'),
        preview: window.__arena.state().preview,
      }));
      if (next.go !== 'start' || next.corner !== 'resume') errors.push(`${phone.name} home: another hull picked, and the big button is ${next.go} and the corner ${next.corner}`);
      await snap(page, 'home-next');
      // New season asks first, in numbers; Keep it changes nothing.
      const renown = await page.evaluate(() => JSON.parse(localStorage.getItem('star-race.profile.v1') ?? '{}').renown ?? 0);
      await tap(page, '#pre [data-primary]');
      const asked = await page.evaluate(() => (document.querySelector('#modal .sh-giveup')?.textContent ?? '').replace(/\s+/g, ' '));
      if (!/still to run/.test(asked) || !/\+[\d,]+ Renown/.test(asked)) errors.push(`${phone.name} home: New season over a season in progress says "${asked.slice(0, 200)}"`);
      await snap(page, 'home-giveup');
      await tap(page, '#modal [data-do=back]');
      // Continue from the corner: the season, where it was, in the look that is worn (the preview is gone).
      const kept = await page.evaluate(() => localStorage.getItem('star-race.run'));
      await tap(page, '#pre .ps-alt');
      await until(page, ['garage']);
      const back = await page.evaluate(() => ({ run: localStorage.getItem('star-race.run'), look: window.__arena.state().look, preview: window.__arena.state().preview, hull: window.__arena.state().hull }));
      if (back.run !== kept || back.preview !== null || back.hull !== 'needle' || JSON.stringify(back.look) !== JSON.stringify(worn)) {
        errors.push(`${phone.name} home: Continue came back to ${back.run === kept ? 'the same season' : 'another season'} on the ${back.hull}, preview ${back.preview}`);
      }
      // Home from the garage's bar, and back: nothing lost.
      const before = await page.evaluate(() => ({ round: window.__arena.state().round, credits: window.__arena.state().credits, parts: JSON.stringify(window.__arena.state().parts) }));
      await tap(page, '#top [data-do=home]');
      await until(page, ['setup']);
      await snap(page, 'home-from-garage');
      // A reload on the home screen comes back to it, with the season still to continue.
      await page.reload();
      await page.waitForFunction(() => window.__arena !== undefined, undefined, { timeout: WAIT });
      await until(page, ['setup']);
      const reloaded = await page.evaluate(() => window.__arena.state().home);
      if (reloaded === null) errors.push(`${phone.name} home: a reload on the home screen lost the season`);
      await tap(page, '#pre [data-primary][data-do=resume]');
      await until(page, ['garage']);
      const after = await page.evaluate(() => ({ round: window.__arena.state().round, credits: window.__arena.state().credits, parts: JSON.stringify(window.__arena.state().parts) }));
      if (JSON.stringify(after) !== JSON.stringify(before)) errors.push(`${phone.name} home: home and back changed the season: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
      await snap(page, 'garage-continued');
      // Given up for real: paid once, and a new season on what is picked.
      await tap(page, '#top [data-do=home]');
      await until(page, ['setup']);
      await tap(page, '#pre .ps-alt');
      await tap(page, '#modal [data-do=giveup]');
      await until(page, ['garage']);
      const given = await page.evaluate(() => ({
        renown: JSON.parse(localStorage.getItem('star-race.profile.v1') ?? '{}').renown ?? 0,
        round: window.__arena.state().round,
        credits: window.__arena.state().credits,
      }));
      if (!(given.renown > renown) || given.round !== 0) errors.push(`${phone.name} home: given up, Renown went ${renown} -> ${given.renown} and the new season is at round ${given.round}`);
      await snap(page, 'garage-after-giveup');
      await page.close();
    },
    // A season whose last race was run, kept on its results: the home screen continues it, and New season says it is
    // over — paid its final place, nothing given up — not that it is given up.
    async homeover() {
      const page = await open('sprintlast', undefined, { home: true });
      const home = await page.evaluate(() => window.__arena.state().home);
      if (home?.over !== true || home?.at !== 'results') errors.push(`${phone.name} homeover: the home screen says ${JSON.stringify(home)}`);
      await snap(page, 'homeover');
      await tap(page, '#pre .ps-alt');
      const asked = await page.evaluate(() => (document.querySelector('#modal .sh-giveup')?.textContent ?? '').replace(/\s+/g, ' '));
      if (!/This season is over/.test(asked) || /no final place|still to run/.test(asked) || !/\+[\d,]+ Renown/.test(asked)) {
        errors.push(`${phone.name} homeover: New season on a season that has ended says "${asked.slice(0, 200)}"`);
      }
      await snap(page, 'homeover-sheet');
      await tap(page, '#modal [data-do=back]');
      await tap(page, '#pre [data-primary][data-do=resume]');
      await until(page, ['results']);
      await page.close();
    },
    // The augment choice with the newest augments on it: three cards, each with its words whole.
    async augments() {
      for (const save of ['augbuild', 'augrule']) {
        const page = await open(save);
        const cards = await page.evaluate(() => document.querySelectorAll('#modal [data-do=augment]').length);
        if (cards !== 3) errors.push(`${phone.name} augments: ${save} shows ${cards} augments to choose from, not three`);
        await snap(page, `augment-${save}`);
        await page.close();
      }
    },
    async fresh() {
      const page = await open('fresh');
      await snap(page, 'garage-empty');
      // The season's contracts, from the garage: on the button with the hull and the league, listed in the strip, and the
      // pass from there — which, during a season, offers no swap.
      await tap(page, '[data-do=hull]');
      const listed = await page.evaluate(() => document.querySelectorAll('.inspect .gp-list li').length);
      if (listed !== 3) errors.push(`${phone.name} fresh: the garage's strip lists ${listed} contracts, not 3`);
      await snap(page, 'garage-contracts');
      await tap(page, '.inspect [data-do=pass]');
      const pass = await page.evaluate(() => ({
        rows: document.querySelectorAll('#modal .pc').length,
        swaps: document.querySelectorAll('#modal [data-do=swap]').length,
      }));
      if (pass.rows !== 3 || pass.swaps !== 0) errors.push(`${phone.name} fresh: the pass in a season shows ${pass.rows} contracts and ${pass.swaps} swaps (wanted 3 and none)`);
      await snap(page, 'garage-pass');
      await tap(page, '#modal [data-do=close]');
      await tap(page, '[data-do=hull]');
      await tap(page, '[data-do=bank]');
      await snap(page, 'garage-bank');
      await tap(page, '[data-do=openshop]');
      await snap(page, 'shop-fresh');
      await tap(page, '[data-do=closeshop]');
      await tap(page, '[data-do=openroute]');
      await snap(page, 'route-pacing');
      await tap(page, '[data-do=closeroute]');
      await race(page);
      await skip(page);
      await snap(page, 'results-pacing');
      await page.close();
    },
    async nine() {
      const page = await open('nine');
      await snap(page, 'garage-nine');
      await tap(page, '.mod.part');
      await snap(page, 'garage-part');
      await tap(page, '.mod.part');
      await tap(page, '.cell.loose');
      await snap(page, 'garage-loose');
      await tap(page, '.cell.loose');
      await tap(page, '.stat');
      await snap(page, 'garage-stat');
      await tap(page, '.stat');
      await tap(page, '[data-do=tab][data-k=sets]');
      await tap(page, '.set.league');
      await snap(page, 'garage-faction');
      await tap(page, '[data-do=tab][data-k=stats]');
      await tap(page, '.racer:not(.me)');
      await snap(page, 'garage-rival');
      await tap(page, '[data-do=back]');
      await tap(page, '[data-do=openshop]');
      await shows(page, 'shop', 'star wait done bench bench');
      await snap(page, 'shop');
      await tap(page, '.s-card .c-name', 1);
      await snap(page, 'shop-touched');
      await tap(page, '[data-do=closeshop]');
      await tap(page, '[data-do=openroute]');
      await snap(page, 'route-forks');
      await tap(page, '[data-do=closeroute]');
      await race(page);
      await page.evaluate(() => {
        window.__arena.hold(true);
        window.__arena.seek(0.4);
      });
      await page.waitForTimeout(2500);
      await snap(page, 'race');
      await page.evaluate(() => window.__arena.hold(false));
      await skip(page);
      // Every round's sheet says the three contracts, with how far each has got.
      const line = await page.evaluate(() => document.querySelectorAll('#modal .res-pacts span').length);
      if (line !== 3) errors.push(`${phone.name} nine: the results sheet says ${line} contracts, not 3`);
      await snap(page, 'results-race');
      await page.close();
    },
    async levelup() {
      const page = await open('levelup');
      await snap(page, 'garage-levelup');
      await page.close();
    },
    // The shop, once for each thing a card can say; and a purchase followed from the card to the slot it took.
    // Each save is there to show particular cards (`arena-ui-saves.ts`): what the five say buying them does is
    // read off the screen and held to that, so a save the rule has moved out from under fails here and is not
    // measured as something it no longer is.
    async shops() {
      for (const [save, state, says] of [
        ['poor', 'shop-unaffordable', 'ship ship ship ship ship'],
        ['shipfull', 'shop-shipfull', 'bench wait wait bench bench'],
        ['full', 'shop-benchfull', 'star none none none none'],
        ['wordy', 'shop-wordy', 'star ship wait ship ship'],
        ['vault', 'shop-vault', 'ship ship ship ship ship'],
        ['tempo', 'shop-tempo', 'ship ship ship ship ship'],
        ['sold', 'shop-empty', ''],
      ]) {
        const page = await open(save);
        await tap(page, '[data-do=openshop]');
        await shows(page, state, says);
        await snap(page, state);
        await page.close();
      }
      const page = await open('cards');
      await snap(page, 'garage-spares');
      await tap(page, '[data-do=openshop]');
      await shows(page, 'shop-cards', 'star ship wait ship ship');
      await snap(page, 'shop-cards');
      // One tap buys: the card is gone, the money with it, and its place says where the purchase went.
      const before = await page.evaluate(() => window.__arena.state().credits);
      await tap(page, '.s-card button[data-do=buy]', 0);
      const after = await page.evaluate(() => ({
        credits: window.__arena.state().credits,
        sold: document.querySelectorAll('#shop .s-card.sold em').length,
        heard: window.__arena.sound().heard.slice(-1)[0],
      }));
      if (!(after.credits < before) || after.sold !== 1 || after.heard !== 'buy') {
        errors.push(`${phone.name} shops: one tap on Buy did not buy (credits ${before} -> ${after.credits}, ${after.sold} places saying where it went, heard ${after.heard})`);
      }
      await snap(page, 'shop-bought');
      await tap(page, '[data-do=closeshop]');
      const lit = await page.evaluate(() => document.querySelectorAll('.mod.arrived, .cell.arrived').length);
      if (lit !== 1) errors.push(`${phone.name} shops: ${lit} places lit for one purchase when the shop was put away`);
      await snap(page, 'garage-arrived');
      await page.close();
    },
    // The vault: locked credits in the bank's strip, then a race that ends a stage, whose results say what went
    // into the vault and what came out of it. And a sprint's last race, called the final on the bar and the button.
    async vault() {
      const page = await open('bank');
      await tap(page, '[data-do=bank]');
      const strip = await page.evaluate(() => (document.querySelector('.inspect')?.textContent ?? '').replace(/\s+/g, ' '));
      if (!/Vault: ◈ 6 locked/.test(strip) || !/opens after race 4 at ×/.test(strip)) errors.push(`${phone.name} vault: the bank does not say what is locked and when it opens: "${strip.slice(0, 160)}"`);
      await snap(page, 'garage-vault');
      await tap(page, '[data-do=bank]');
      // A strip as tall as a part's on the same mid-sized ship: the bank's is not the only one that fills its room.
      await tap(page, '.mod.part');
      await snap(page, 'garage-vault-part');
      await tap(page, '.mod.part');
      await race(page);
      await skip(page);
      const said = await page.evaluate(() => (document.querySelector('#modal')?.textContent ?? '').replace(/\s+/g, ' '));
      if (!/into the vault/.test(said) || !/the vault opens/.test(said)) errors.push(`${phone.name} vault: the results do not say what went into the vault and what came out`);
      await snap(page, 'results-vault');
      await page.close();
      const sprint = await open('sprintfinal');
      const go = await sprint.evaluate(() => (document.querySelector('[data-do=race]')?.textContent ?? '').trim());
      if (go !== 'Race the final') errors.push(`${phone.name} vault: a sprint's last race says "${go}" on its button`);
      await snap(sprint, 'garage-sprint-final');
      await sprint.close();
    },
    async late() {
      const page = await open('r15');
      await snap(page, 'garage-final');
      await tap(page, '[data-do=augment], [data-do=augments]');
      await snap(page, 'garage-augment');
      await tap(page, '[data-do=openroute]');
      await snap(page, 'route-final');
      await tap(page, '[data-do=closeroute]');
      await race(page);
      await skip(page);
      await snap(page, 'results-final');
      await tap(page, '[data-do=continue]');
      await until(page, ['over']);
      await snap(page, 'season-over');
      // And round again: the season's end leads to the screen the next one starts from, with a circuit still on the stage.
      await tap(page, '[data-do=new]');
      await until(page, ['setup']);
      await staged(page);
      await snap(page, 'new-season-again');
      await page.close();
    },
    // The season's own sheet: as champion with two tiers and more gained, a thing worn from it, a reload on it (the
    // same sheet, nothing paid twice), New season wearing it; as a player cut at the first cut, the champion named;
    // and a first season that ended somewhere in the table.
    async end() {
      const page = await open('endchamp', { v: 2, renown: saves._pass.nearTwo });
      await until(page, ['over']);
      const read = () =>
        page.evaluate(() => ({
          title: (document.querySelector('#modal .sh-title')?.textContent ?? '').trim(),
          say: (document.querySelector('#modal .sh-say')?.textContent ?? '').replace(/\s+/g, ' '),
          cards: [...document.querySelectorAll('#modal .pr-card [data-do=wearit]')].map((button) => button.getAttribute('data-k')),
          crowned: document.querySelectorAll('#modal .ss-table li.champ').length,
          pass: window.__arena.state().pass,
          look: window.__arena.state().look,
        }));
      const first = await read();
      const tiers = first.cards.filter((id) => !id.startsWith('title:')).length;
      if (first.title !== 'Champion' || first.crowned !== 1 || tiers < 2) {
        errors.push(`${phone.name} end: the champion's sheet says "${first.title}", crowns ${first.crowned} rows and pictures ${tiers} tiers (wanted two at least)`);
      }
      await snap(page, 'season-champion');
      // One tap to wear the first thing it gave.
      const id = first.cards[0];
      await tap(page, '#modal .pr-card [data-do=wearit]');
      const worn = await read();
      const [kind, key] = id.split(':');
      if (worn.look[kind] !== key) errors.push(`${phone.name} end: Wear on ${id} left ${kind} as ${worn.look[kind]}`);
      await snap(page, 'season-worn');
      await page.evaluate(() => {
        const body = document.querySelector('#modal .sh-body');
        if (body !== null) body.scrollTop = body.scrollHeight;
      });
      await snap(page, 'season-champion-end');
      // A reload on the sheet: the same sheet, and the pass where it was.
      await page.reload();
      await page.waitForFunction(() => window.__arena !== undefined, undefined, { timeout: WAIT });
      await until(page, ['over']);
      await page.waitForTimeout(700);
      const again = await read();
      if (again.title !== first.title || JSON.stringify(again.pass) !== JSON.stringify(worn.pass) || again.look[kind] !== key) {
        errors.push(`${phone.name} end: after a reload the sheet says "${again.title}" at ${JSON.stringify(again.pass)}, not "${first.title}" at ${JSON.stringify(worn.pass)}, wearing ${again.look[kind]}`);
      }
      await tap(page, '[data-do=new]');
      await until(page, ['setup']);
      await staged(page);
      const next = await page.evaluate(() => window.__arena.state().look);
      if (next[kind] !== key) errors.push(`${phone.name} end: the next season's screen opened wearing ${kind} ${next[kind]}, not the ${key} put on`);
      await snap(page, 'new-season-worn');
      await page.close();

      const cut = await open('endcut');
      await until(cut, ['over']);
      const told = await cut.evaluate(() => ({
        title: (document.querySelector('#modal .sh-title')?.textContent ?? '').trim(),
        say: (document.querySelector('#modal .sh-say')?.textContent ?? '').replace(/\s+/g, ' '),
        crowned: (document.querySelector('#modal .ss-table li.champ')?.textContent ?? '').replace(/\s+/g, ' '),
      }));
      if (!/^Cut/.test(told.title) || !/won it/.test(told.say) || !/Champion/.test(told.crowned)) {
        errors.push(`${phone.name} end: a cut player's sheet says "${told.title}" / "${told.say}", and crowns "${told.crowned}"`);
      }
      await snap(cut, 'season-cut');
      await cut.close();

      const mid = await open('endmid');
      await until(mid, ['over']);
      await snap(mid, 'season-first');
      await mid.close();
    },
    async cut() {
      const page = await open('r7');
      await race(page);
      await skip(page);
      await snap(page, 'results-cut');
      await page.close();
    },
    async out() {
      const page = await open('r7out');
      await race(page);
      await skip(page);
      await snap(page, 'results-out');
      await page.close();
    },
    async solo() {
      const page = await open('solo');
      await race(page);
      await skip(page);
      await snap(page, 'results-solo');
      await page.close();
    },
    async dash() {
      const page = await open('r3');
      await race(page);
      await skip(page);
      await snap(page, 'results-stage-end');
      await tap(page, '[data-do=continue]');
      await until(page, ['dash']);
      await snap(page, 'dash-brief');
      // Flown for a part, if one is on offer, braking where the road wants it: a part is the reward whose sheet has
      // the most to say — where it went, by the rule of the day, or that it was paid out instead.
      await page.evaluate(() => {
        const part = window.__arena.dash().rewards.findIndex((reward) => reward.kind === 'part');
        if (part >= 0) window.__arena.aim(part);
        window.__arena.go();
      });
      for (let waited = 0; waited < WAIT; waited += 50) {
        const flying = await page.evaluate(() => {
          const mine = window.__arena.dash();
          if (mine !== undefined && window.__arena.state().mode === 'dash') window.__arena.press(mine.brake, mine.brake);
          return window.__arena.state().mode === 'dash';
        });
        if (!flying) break;
        await page.waitForTimeout(50);
      }
      await until(page, ['dashdone']);
      // A part taken has to be said to have gone somewhere: onto the ship, the bench, into a star, or into credits.
      const took = await page.evaluate(() => ({
        title: (document.querySelector('#modal .sh-title')?.textContent ?? '').trim(),
        said: (document.querySelector('#modal .sh-say')?.textContent ?? '').replace(/\s+/g, ' '),
      }));
      if (!/^[+—]/.test(took.title) && !/on your ship|on the bench|added a star|A spare for yours|paid out instead/.test(took.said)) {
        errors.push(`${phone.name} dash: took "${took.title}" and the sheet does not say where it went`);
      }
      await snap(page, 'dash-done');
      await tap(page, '[data-do=dashdone]');
      await page.waitForTimeout(500);
      await snap(page, 'augment');
      await page.close();
    },
    // The settings, from the gear on the screen a season starts from and from the garage's; the codex from the
    // settings, the shop and the pass; the reset, asked first, from before a season and from during one — and done.
    async settings() {
      const page = await open(undefined);
      await until(page, ['setup']);
      await staged(page);
      await tap(page, '#pre [data-do=settings]');
      await snap(page, 'settings-pre');
      // Each switch says what it is set to, and a tap sets it: kept, and in force.
      await tap(page, '#modal [data-k="rate:4"]');
      await tap(page, '#modal [data-k="camera:chase"]');
      await tap(page, '#modal [data-k="sound:off"]');
      const set = await page.evaluate(() => ({
        rate: window.__arena.state().rate,
        camera: window.__arena.state().camera,
        sound: window.__arena.sound().on,
        lit: [...document.querySelectorAll('#modal .st-opt.on')].map((el) => el.getAttribute('data-k')),
      }));
      if (set.rate !== 4 || set.camera !== 'chase' || set.sound !== false || !set.lit.includes('rate:4') || !set.lit.includes('sound:off')) {
        errors.push(`${phone.name} settings: after three taps the film is x${set.rate}, the camera ${set.camera}, sound ${set.sound ? 'on' : 'off'}, and the sheet lights ${set.lit.join(' ')}`);
      }
      await tap(page, '#modal [data-k="sound:on"]');
      await tap(page, '#modal [data-do=codex]');
      const words = await page.evaluate(() => document.querySelectorAll('#modal .cx-entry').length);
      if (words < 25) errors.push(`${phone.name} settings: the codex has ${words} words`);
      await snap(page, 'codex');
      await page.evaluate(() => {
        const body = document.querySelector('#modal .sh-body');
        if (body !== null) body.scrollTop = body.scrollHeight;
      });
      await snap(page, 'codex-end');
      await tap(page, '#modal [data-do=close]');
      await tap(page, '#modal [data-do=reset]');
      await snap(page, 'reset-pre');
      await tap(page, '#modal [data-do=back]');
      await tap(page, '#modal [data-do=close]');
      await page.close();

      // During a season: the gear in the garage's bar, a reset that names the season it would end, and the reset done.
      const mid = await open('nine', { renown: 1500, titles: ['club'] });
      await tap(mid, '#top [data-do=settings]');
      await snap(mid, 'settings-garage');
      await tap(mid, '#modal [data-do=reset]');
      const said = await mid.evaluate(() => (document.querySelector('#modal .st-lost')?.textContent ?? '').replace(/\s+/g, ' '));
      if (!/1,500 Renown/.test(said) || !/season being played/.test(said)) errors.push(`${phone.name} settings: the reset says "${said.slice(0, 160)}"`);
      await snap(mid, 'reset-garage');
      await tap(mid, '#modal [data-do=reset]');
      await until(mid, ['setup']);
      const after = await mid.evaluate(() => ({ pass: window.__arena.state().pass, run: localStorage.getItem('star-race.run') }));
      if (after.pass.tier !== 0 || after.run !== null) errors.push(`${phone.name} settings: after the reset the pass is at tier ${after.pass.tier} and a season is ${after.run === null ? 'not ' : ''}kept`);
      await staged(mid);
      await snap(mid, 'new-season-reset');
      await mid.close();

      // The codex from where its words are: the shop's bar, and the pass (at Renown).
      const shop = await open('fresh');
      await tap(shop, '[data-do=openshop]');
      await tap(shop, '#shop [data-do=codex]');
      await snap(shop, 'codex-shop');
      await tap(shop, '#modal [data-do=close]');
      await tap(shop, '[data-do=closeshop]');
      await tap(shop, '[data-do=hull]');
      await tap(shop, '.inspect [data-do=pass]');
      await tap(shop, '#modal [data-do=codex]');
      const focus = await shop.evaluate(() => {
        const el = document.querySelector('#modal .cx-entry.focus');
        const body = document.querySelector('#modal .sh-body');
        if (el === null || body === null) return 'none';
        const a = el.getBoundingClientRect();
        const b = body.getBoundingClientRect();
        return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 ? el.getAttribute('data-term') : `${el.getAttribute('data-term')} out of view`;
      });
      if (focus !== 'renown') errors.push(`${phone.name} settings: the codex from the pass opened at ${focus}, not Renown in view`);
      await snap(shop, 'codex-renown');
      await shop.close();
    },
    // The first season, taught: the five coach marks, each on its own screen; and the question Race asks with credits
    // unspent and the shop not opened, answered "never".
    async coach() {
      const fresh = { v: 3, seen: [], settings: { nudge: true } };
      const page = await open(undefined, fresh);
      await until(page, ['setup']);
      await page.evaluate(() => window.__arena.start(7));
      await until(page, ['garage']);
      const mark = () => page.evaluate(() => document.querySelector('#coach .coach')?.getAttribute('data-mark') ?? 'none');
      const expect = async (want, state) => {
        await page.waitForTimeout(300);
        const now = await mark();
        if (now !== want) errors.push(`${phone.name} coach: ${state} shows the ${now} mark, not ${want}`);
        await snap(page, state);
      };
      await expect('shop', 'coach-shop');
      // A finger goes through a mark: the Shop button is pressed with the mark beside it.
      await tap(page, '[data-do=openshop]');
      await expect('buy', 'coach-buy');
      await tap(page, '#shop [data-do=buy]');
      await expect('step', 'coach-step');
      await tap(page, '[data-do=closeshop]');
      await expect('race', 'coach-race');
      // Put away for good: Got it, and it is gone, and the strip's how-to line comes after it.
      await tap(page, '#coach [data-do=coach-x]');
      await expect('none', 'coach-done');
      const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('star-race.profile.v1') ?? '{}').seen ?? []);
      for (const one of ['shop', 'buy', 'step', 'race']) if (!seen.includes(one)) errors.push(`${phone.name} coach: the ${one} mark was said and is not remembered`);
      await page.close();

      // The Renown on a race's results: a race that scores, with every other mark put away.
      const raced = await open('nine', { v: 3, seen: ['shop', 'buy', 'step', 'race'], settings: { nudge: false } });
      await race(raced);
      await skip(raced);
      const renown = await raced.evaluate(() => document.querySelector('#coach .coach')?.getAttribute('data-mark') ?? 'none');
      if (renown !== 'renown') errors.push(`${phone.name} coach: a race's results show the ${renown} mark, not renown`);
      await snap(raced, 'coach-renown');
      await raced.close();

      // Race with credits that would buy something and the shop not opened: asked first.
      const asked = await open('fresh', { v: 3, settings: { nudge: true } });
      await tap(asked, '#deck [data-do=race]');
      const up = await asked.evaluate(() => document.querySelector('#modal .sh-nudge') !== null && window.__arena.state().mode === 'garage');
      if (!up) errors.push(`${phone.name} coach: Race with credits unspent and the shop unopened did not ask first`);
      await snap(asked, 'nudge');
      await tap(asked, '#modal [data-do=never]');
      await until(asked, ['race']);
      const off = await asked.evaluate(() => JSON.parse(localStorage.getItem('star-race.profile.v1') ?? '{}').settings?.nudge);
      if (off !== false) errors.push(`${phone.name} coach: "Don't ask again" left the question ${String(off)}`);
      await asked.close();
    },
  };

  const asked = SCENES === '' ? Object.keys(scenarios) : SCENES.split(',');
  for (const name of asked.filter((scene) => scenarios[scene] === undefined)) errors.push(`no scene called ${name}: there are ${Object.keys(scenarios).join(', ')}`);
  for (const [name, run] of Object.entries(scenarios)) {
    if (!asked.includes(name)) continue;
    try {
      await run();
    } catch (error) {
      errors.push(`${phone.name} ${name}: ${String(error).slice(0, 300)}`);
      console.log(`${phone.name} ${name}: FAILED TO RUN — ${String(error).slice(0, 200)}`);
    } finally {
      // A scene that failed part-way left its page open with a race still being drawn, and software GL
      // drawing five abandoned races is what makes the sixth time out.
      for (const context of opened.splice(0)) await context.close().catch(() => undefined);
    }
  }
}
await browser.close();

// One line per kind of thing that is wrong, however many screens it is wrong on.
const RULES = ['primary', 'small', 'clipped', 'inset'];
const totals = Object.fromEntries(RULES.map((rule) => [rule, 0]));
const kinds = Object.fromEntries(RULES.map((rule) => [rule, new Map()]));
for (const entry of report) {
  for (const rule of RULES) {
    totals[rule] += entry[rule].length;
    for (const found of entry[rule]) {
      const kind = kinds[rule].get(found.el) ?? { count: 0, where: new Set(), example: found };
      kind.count += 1;
      kind.where.add(`${entry.phone}/${entry.state}`);
      kinds[rule].set(found.el, kind);
    }
  }
}
console.log('');
for (const rule of RULES) {
  console.log(`${rule}: ${totals[rule]} in ${report.length} screens, ${kinds[rule].size} kinds`);
  for (const [el, kind] of [...kinds[rule]].sort((a, b) => b[1].count - a[1].count)) {
    const { example } = kind;
    const detail = example.size ?? (example.needs === undefined ? JSON.stringify(example.box) : `${example.box} needs ${example.needs}`);
    console.log(`  ${String(kind.count).padStart(3)}×  ${el}  [${detail}]  "${example.text}"  e.g. ${[...kind.where][0]}`);
  }
}
// What was let through, by the entry that let it: the cost of the allow list, in the open.
const allowed = new Map();
for (const entry of report) {
  for (const [key, n] of Object.entries(entry.allowed)) {
    const row = allowed.get(key) ?? { count: 0, screens: 0 };
    row.count += n;
    row.screens += 1;
    allowed.set(key, row);
  }
}
console.log('\nallowed:');
for (const a of ALLOW) {
  const row = allowed.get(`${a.rule} ${a.selector}`) ?? { count: 0, screens: 0 };
  console.log(`  ${String(row.count).padStart(4)}× in ${String(row.screens).padStart(3)} screens  ${a.rule.padEnd(7)} ${a.selector}  — ${a.why}`);
}
if (errors.length > 0) {
  // The same line a hundred times is one thing wrong, and it should not bury the others.
  const told = new Map();
  for (const error of errors) told.set(error, (told.get(error) ?? 0) + 1);
  console.log(`\n${errors.length} errors while driving the page:`);
  for (const [error, times] of told) console.log(`  ${times > 1 ? `${times}× ` : ''}${error}`);
}
if (JSON_OUT !== '') {
  writeFileSync(
    JSON_OUT,
    JSON.stringify(
      { totals, kinds: Object.fromEntries(RULES.map((rule) => [rule, kinds[rule].size])), allowed: Object.fromEntries(allowed), errors, report },
      null,
      1,
    ),
  );
}
const failed = RULES.some((rule) => totals[rule] > 0) || errors.length > 0;
console.log(failed ? '\nFAILED' : '\nok');
process.exit(failed ? 1 : 0);
