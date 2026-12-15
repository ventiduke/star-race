/**
 * The arithmetic the balance tools share, and nothing else: a mean with its
 * standard error, a share with its, a paired difference, and a fold that adds
 * one season's sums into a running total.
 *
 * Pure. Every tool folds its seasons **in season order**, because the totals
 * are sums of floats and a sum is not the same sum in another order: that is
 * what makes a run on four cores print what a run on one prints.
 */

/** An estimate: what was measured, how sure, and over how many. `se` is one standard error. */
export interface Est {
  readonly mean: number;
  readonly se: number;
  readonly n: number;
}

/** The mean of some numbers and its standard error. With fewer than two, nothing is known about the error: it is NaN. */
export function meanSe(xs: readonly number[]): Est {
  const n = xs.length;
  if (n === 0) return { mean: NaN, se: NaN, n };
  let sum = 0;
  for (const x of xs) sum += x;
  const mean = sum / n;
  if (n < 2) return { mean, se: NaN, n };
  let squares = 0;
  for (const x of xs) squares += (x - mean) * (x - mean);
  return { mean, se: Math.sqrt(squares / (n - 1) / n), n };
}

/** How often something happened, of how many chances, and the binomial standard error of that. */
export function share(times: number, of: number): Est {
  if (of <= 0) return { mean: NaN, se: NaN, n: 0 };
  const p = times / of;
  return { mean: p, se: Math.sqrt((p * (1 - p)) / of), n: of };
}

/**
 * The same seasons under two sets of numbers: the mean of `now - base`,
 * season by season, and the standard error of that difference. Far tighter
 * than comparing two means, because the seeds' own luck cancels.
 */
export function paired(base: readonly number[], now: readonly number[]): Est {
  if (base.length !== now.length) throw new Error(`paired: ${base.length} seasons against ${now.length}`);
  return meanSe(now.map((x, i) => x - (base[i] as number)));
}

/** How far apart two estimates are, in standard errors of the difference. Unknown errors count as none; an estimate that is missing is not apart from anything. */
export function sigmas(a: Est, b: Est): number {
  if (a.mean === null || b.mean === null || Number.isNaN(a.mean) || Number.isNaN(b.mean)) return 0;
  const known = (se: number): number => (se === null || Number.isNaN(se) ? 0 : se);
  const se = Math.sqrt(known(a.se) ** 2 + known(b.se) ** 2);
  const gap = Math.abs(a.mean - b.mean);
  return se === 0 ? (gap === 0 ? 0 : Infinity) : gap / se;
}

/**
 * How far apart two **shares** are, in standard errors of their difference — the error worked out
 * from the two together, as if nothing had moved between them (the pooled share), and not from each
 * alone. A share that came out 0 of 40 has no standard error of its own, and nothing is not how sure
 * forty seasons can be: held against 7% of 200 by `sigmas` it reads as four standard errors apart,
 * and it is under two.
 */
export function shareSigmas(a: Est, b: Est): number {
  if (a.mean === null || b.mean === null || Number.isNaN(a.mean) || Number.isNaN(b.mean)) return 0;
  if (!(a.n > 0) || !(b.n > 0)) return sigmas(a, b);
  const pooled = (a.mean * a.n + b.mean * b.n) / (a.n + b.n);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.n + 1 / b.n));
  const gap = Math.abs(a.mean - b.mean);
  return se === 0 ? (gap === 0 ? 0 : Infinity) : gap / se;
}

/** Sums: a number, a list of them, or a table of them by name, as deep as it likes. */
export type Sums = number | Sums[] | { [key: string]: Sums };

/**
 * Add one season's sums into the running ones, leaf by leaf, and hand the
 * running ones back. A key or an index the total has not seen is taken as it
 * comes. The total is changed in place; what is added is not touched.
 */
export function addInto<T extends Sums>(total: T | undefined, more: T): T {
  if (typeof more === 'number') return (((total as number | undefined) ?? 0) + more) as T;
  if (Array.isArray(more)) {
    const into = (total as Sums[] | undefined) ?? [];
    more.forEach((item, i) => {
      into[i] = addInto(into[i], item);
    });
    return into as T;
  }
  const into = (total as { [key: string]: Sums } | undefined) ?? {};
  for (const key of Object.keys(more)) into[key] = addInto(into[key], (more as { [key: string]: Sums })[key] as Sums);
  return into as T;
}

/** Every season's sums, added in the order given. */
export function foldSums<T extends Sums>(seasons: readonly T[]): T | undefined {
  let total: T | undefined;
  for (const season of seasons) total = addInto(total, season);
  return total;
}

/**
 * Records that arrive in any order, handed on in season order. `push` takes
 * one whenever it is ready; `take` is called with each as soon as every one
 * before it has been.
 */
export function inOrder<R>(from: number, take: (record: R, index: number) => void): (index: number, record: R) => void {
  const waiting = new Map<number, R>();
  let next = from;
  return (index, record) => {
    waiting.set(index, record);
    while (waiting.has(next)) {
      take(waiting.get(next) as R, next);
      waiting.delete(next);
      next += 1;
    }
  };
}

/** The seeds every arena tool plays: season `index` of any run is the same season in every tool. */
export const seedOf = (index: number): number => 1000 + index * 7919;

// --- Saying it ----------------------------------------------------------------

/** Not a number worth printing: NaN, or the null that NaN becomes on its way through a JSON file. */
export const missing = (x: number | null | undefined): boolean => x === null || x === undefined || Number.isNaN(x);
export const pct = (x: number, digits = 0): string => (missing(x) ? '—' : `${(100 * x).toFixed(digits)}%`);
export const num = (x: number, digits = 2): string => (missing(x) ? '—' : x.toFixed(digits));
/** A value and its standard error: `1.24 ±0.14`. */
export const pm = (est: Est, digits = 2): string => `${num(est.mean, digits)} ±${missing(est.se) ? '?' : est.se.toFixed(digits)}`;
export const pmPct = (est: Est, digits = 0): string =>
  `${pct(est.mean, digits)} ±${missing(est.se) ? '?' : (100 * est.se).toFixed(Math.max(1, digits))}`;
/** A signed difference and its error: `+0.31 ±0.08`. */
export const delta = (est: Est, digits = 2): string =>
  missing(est.mean) ? '—' : `${est.mean >= 0 ? '+' : ''}${num(est.mean, digits)} ±${missing(est.se) ? '?' : est.se.toFixed(digits)}`;

/** A table as text: columns as wide as what is in them, the first to the left and the rest to the right. */
export function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const width = head.map((h, c) => Math.max(h.length, ...rows.map((row) => (row[c] ?? '').length)));
  const line = (cells: readonly string[]): string =>
    cells.map((cell, c) => (c === 0 ? cell.padEnd(width[c] as number) : cell.padStart(width[c] as number))).join('  ');
  return [line(head), line(width.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}
