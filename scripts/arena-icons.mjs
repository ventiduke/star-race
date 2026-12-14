// The game's icons, drawn from its own mark and rendered to the sizes a phone asks for.
//
//   node scripts/arena-icons.mjs
//
// The mark is the garage's ship diagram in small: the nine-slot hull with a
// module in every slot, each in the colour of a part type. It is written here
// as SVG (public/icons/mark.svg is the copy a browser can use directly) and
// rendered with Playwright — which this repository does not depend on, so this
// is run by hand when the mark changes, and its output is committed.

/* global console */

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../public/icons');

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

// The hull of a nine-slot ship, nose to the right, in cells: as ui/garage.ts draws it.
const HULL = [
  [2.32, 0],
  [1.5, -0.5],
  [0.62, -1.5],
  [-2.56, -1.5],
  [-2.72, -0.56],
  [-1.56, -0.5],
  [-1.56, 0.5],
  [-2.72, 0.56],
  [-2.56, 1.5],
  [0.62, 1.5],
  [1.5, 0.5],
];
// A module in every slot, and the part type each is coloured for.
const DRIVE = '#f5a623';
const AERO = '#38d9ff';
const BULWARK = '#5bd38c';
const ARMS = '#ff5a5a';
const TECH = '#b48cff';
const NAV = '#f2e86d';
const MODULES = [
  [0, 0, TECH],
  [-1, -1, AERO],
  [-1, 1, AERO],
  [1, 0, ARMS],
  [-1, 0, DRIVE],
  [-2, -1, BULWARK],
  [-2, 1, BULWARK],
  [0, -1, NAV],
  [0, 1, DRIVE],
];

/** The mark on a square of `size`, the ship `share` of its width across. */
function markSvg(size, share) {
  const cell = (size * share) / 5.2;
  // The drawing runs from -2.78 to 2.42 cells: its middle is a little behind the core.
  const ox = size / 2 + 0.18 * cell;
  const oy = size / 2;
  const at = (x, y) => `${(ox + x * cell).toFixed(1)},${(oy + y * cell).toFixed(1)}`;
  const flames = [-0.22, 0.22]
    .map((y) => `<polygon points="${at(-1.56, y - 0.13)} ${at(-1.56, y + 0.13)} ${at(-2.1, y)}" fill="${AERO}" opacity="0.85"/>`)
    .join('');
  const modules = MODULES.map(([x, y, colour]) => {
    const w = 0.84 * cell;
    const h = 0.8 * cell;
    const left = ox + x * cell - w / 2;
    const top = oy + y * cell - h / 2;
    return (
      `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#18202b"/>` +
      `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${(0.2 * cell).toFixed(1)}" fill="${colour}"/>`
    );
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="46%" r="60%">
      <stop offset="0" stop-color="#12283a"/>
      <stop offset="1" stop-color="#06090f"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#glow)"/>
  ${flames}
  <polygon points="${HULL.map(([x, y]) => at(x, y)).join(' ')}" fill="#0f2233" stroke="#1e88e5" stroke-width="${(0.06 * cell).toFixed(1)}" stroke-linejoin="round"/>
  ${modules}
</svg>
`;
}

writeFileSync(resolve(out, 'mark.svg'), markSvg(512, 0.8));

const { chromium } = findPlaywright();
const browser = await chromium.launch({ args: ['--disable-component-update', '--disable-background-networking'] });
/** A maskable icon is cropped to a circle by some launchers: the ship keeps to the middle of it. */
const ICONS = [
  { file: 'icon-192.png', size: 192, share: 0.8 },
  { file: 'icon-512.png', size: 512, share: 0.8 },
  { file: 'icon-maskable-512.png', size: 512, share: 0.58 },
  { file: 'apple-touch-icon.png', size: 180, share: 0.76 },
];
for (const icon of ICONS) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;background:#06090f}svg{display:block}</style>${markSvg(icon.size, icon.share)}`);
  await page.screenshot({ path: resolve(out, icon.file), omitBackground: false });
  await page.close();
  console.log(icon.file);
}
await browser.close();
