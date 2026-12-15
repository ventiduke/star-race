import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { blocksIn, DESIGN_FILE, renderTables, withTables } from '../../scripts/design-tables';

// DESIGN.md is the source of truth, and its tables of numbers are written from
// the code (`npm run design-tables`). A number changed in tuning.ts, parts.ts
// or augments.ts without the tables written again fails here, with the block
// that is out of date named.
describe('DESIGN.md tables', () => {
  const text = readFileSync(DESIGN_FILE, 'utf8');
  const committed = blocksIn(text);
  const fresh = renderTables();

  it('holds a block for every table the script renders, and none it does not', () => {
    expect(Object.keys(committed).sort()).toEqual(Object.keys(fresh).sort());
  });

  for (const name of Object.keys(fresh)) {
    it(`has the ${name} table the code says (run \`npm run design-tables\` if not)`, () => {
      expect(committed[name]).toBe(fresh[name]);
    });
  }

  it('is unchanged by writing the tables again', () => {
    expect(withTables(text)).toBe(text);
  });

  it('names every part, set and augment in its tables', () => {
    expect(fresh.parts).toContain('**Racing Line**');
    expect(fresh.sets?.split('\n')).toHaveLength(2 + 6);
    expect(fresh.augments).toContain('**Cadence**');
    expect(fresh.hulls).toContain('**Anvil**');
  });
});
