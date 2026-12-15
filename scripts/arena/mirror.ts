/**
 * A copy of the simulation with some of its numbers changed, on disk, to fly
 * seasons from. See `overrides.ts` for why an override is a copy and not a
 * switch.
 *
 * The copy holds `src/sim`, `src/arena/sim`, `src/arena/meta` and
 * `scripts/arena` — the sim, the two classic files it borrows, the pass that
 * reads a season's summary, and the tools' own per-season code — and nothing
 * else. It lives under the system's temporary directory and is
 * removed when the run is over; the repository is only ever read.
 */

import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { NUMBER_FILES, patchAll, type Override } from './overrides';

/** The root of the tree this file is in: the repository, or a mirror of it. */
export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const COPIED = ['src/sim', 'src/arena/sim', 'src/arena/meta', 'scripts/arena'] as const;

export interface Mirror {
  /** Where the copy is. */
  readonly root: string;
  /** What each override replaced, in the order they were given. */
  readonly was: readonly string[];
  /** Take the copy away again. */
  readonly remove: () => void;
}

/** Read the three number files and apply the overrides to their text: what `mirrorWith` would write, and nothing written. */
export function patchedNumbers(overrides: readonly Override[], root: string = ROOT): { sources: Record<string, string>; was: string[] } {
  const sources: Record<string, string> = {};
  for (const name of NUMBER_FILES) sources[name] = readFileSync(join(root, name), 'utf8');
  return patchAll(sources, overrides);
}

/** Make the copy. Throws, having written nothing, if any override does not fit. */
export function mirrorWith(overrides: readonly Override[]): Mirror {
  const patched = patchedNumbers(overrides);
  const root = mkdtempSync(join(tmpdir(), 'arena-numbers-'));
  for (const dir of COPIED) cpSync(join(ROOT, dir), join(root, dir), { recursive: true });
  for (const name of NUMBER_FILES) writeFileSync(join(root, name), patched.sources[name] as string);
  // So that Node reads the copy as the repository's own modules are read, and finds tsx to read them with.
  writeFileSync(join(root, 'package.json'), '{ "type": "module", "private": true }\n');
  cpSync(join(ROOT, 'tsconfig.json'), join(root, 'tsconfig.json'));
  const modules = join(root, 'node_modules');
  symlinkSync(join(ROOT, 'node_modules'), modules, 'dir');
  return {
    root,
    was: patched.was,
    remove: () => {
      // The link first and by itself, so that nothing that follows it is ever asked to delete.
      unlinkSync(modules);
      rmSync(root, { recursive: true });
    },
  };
}
