/**
 * The same seasons under different numbers, without editing a file.
 *
 * Every number the arena game is balanced on is an `export const` in
 * `tuning.ts`, `parts.ts` or `augments.ts`, and the simulation reads them as
 * constants — which is what keeps a race fast and the sim impossible to
 * reconfigure by accident. So an override does not reach into a running sim.
 * It is a **change to the text of those three files, made in a copy**: this
 * module finds the number by name in the source, with the TypeScript parser,
 * and writes another in its place; `mirror.ts` puts the result in a temporary
 * copy of the sim, and the seasons are flown from there in child processes.
 * The working tree is never written to, there is nothing to put back when a
 * run is interrupted, and a number that is derived from another (`DT` from
 * `TICK_HZ`, `COPIES_FOR` from `KIT`) follows it, because the expression that
 * derives it is still there.
 *
 * An override is written `NAME=value`, or `NAME.path.to.it=value` to reach
 * inside a table. The value is JSON. A step of the path is a key of an
 * object, an index into a list, or — in a list of things with an `id` — the id:
 *
 *   WIDE_CHANCE=0.1
 *   SOLO_PRIZE=[0,0,0,0,0]
 *   SHOP_ODDS.3=[0.8,0.2,0]
 *   RIVAL_WEIGHTS.styles.racer.rerolls=3
 *   PARTS.ion-thruster.gives.speed=[16,26,40]
 */

import ts from 'typescript';

export type Json = number | string | boolean | null | Json[] | { [key: string]: Json };

export interface Override {
  /** `NAME` or `NAME.step.step`. */
  readonly path: string;
  readonly value: Json;
}

/** The three files a number may live in, relative to the root of the repository. */
export const NUMBER_FILES = ['src/arena/sim/tuning.ts', 'src/arena/sim/parts.ts', 'src/arena/sim/augments.ts'] as const;

const PATH = /^[A-Z][A-Z0-9_]*(\.[A-Za-z0-9_-]+)*$/;

/** `NAME.path=json` as an override. Throws on anything else, saying what was wrong with it. */
export function parseOverride(spec: string): Override {
  const at = spec.indexOf('=');
  if (at < 0) throw new Error(`"${spec}" is not NAME=value`);
  const path = spec.slice(0, at).trim();
  if (!PATH.test(path)) throw new Error(`"${path}" is not the name of a number: write NAME or NAME.key.key`);
  const text = spec.slice(at + 1).trim();
  try {
    return { path, value: JSON.parse(text) as Json };
  } catch {
    throw new Error(`"${text}" (the value of ${path}) is not JSON: a number, true, false, or a [list]`);
  }
}

/** Split on the commas that are not inside brackets, braces or quotes: `1,[2,3],4` is three values. */
function splitValues(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
    if (quoted) continue;
    if (c === '[' || c === '{') depth += 1;
    if (c === ']' || c === '}') depth -= 1;
    if (c === ',' && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/** `NAME=a,b,c` as one name and the values to try for it, in the order written. */
export function parseSweep(spec: string): { path: string; values: Json[] } {
  const at = spec.indexOf('=');
  if (at < 0) throw new Error(`"${spec}" is not NAME=value,value`);
  const path = spec.slice(0, at).trim();
  const values = splitValues(spec.slice(at + 1)).map((text) => parseOverride(`${path}=${text}`).value);
  if (values.length === 0) throw new Error(`"${spec}" names no values to try`);
  return { path, values };
}

/** Every way of taking one value from each list, the first list slowest: the arms of a sweep over one or two names. */
export function armsOf(sweeps: readonly { path: string; values: readonly Json[] }[]): Override[][] {
  let arms: Override[][] = [[]];
  for (const sweep of sweeps) {
    arms = arms.flatMap((arm) => sweep.values.map((value) => [...arm, { path: sweep.path, value }]));
  }
  return arms;
}

export const sayOverride = (override: Override): string => `${override.path}=${JSON.stringify(override.value)}`;

const unwrap = (node: ts.Expression): ts.Expression => {
  let now = node;
  while (
    ts.isAsExpression(now) ||
    ts.isSatisfiesExpression(now) ||
    ts.isParenthesizedExpression(now) ||
    ts.isTypeAssertionExpression(now)
  ) {
    now = now.expression;
  }
  return now;
};

const nameOf = (name: ts.PropertyName): string | undefined =>
  ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : undefined;

/** The step of a path, taken into an object or a list. Undefined when it is not there. */
function step(node: ts.Expression, key: string): ts.Expression | undefined {
  const here = unwrap(node);
  if (ts.isObjectLiteralExpression(here)) {
    for (const property of here.properties) {
      if (ts.isPropertyAssignment(property) && nameOf(property.name) === key) return property.initializer;
    }
    return undefined;
  }
  if (ts.isArrayLiteralExpression(here)) {
    if (/^\d+$/.test(key)) return here.elements[Number(key)];
    // A list of things with an id: the one with this id.
    return here.elements.find((element) => {
      const id = step(element, 'id');
      return id !== undefined && ts.isStringLiteralLike(unwrap(id)) && (unwrap(id) as ts.StringLiteralLike).text === key;
    });
  }
  return undefined;
}

/** Why this value cannot stand where that expression stood, or nothing if it can. */
function misfit(node: ts.Expression, value: Json): string | undefined {
  const here = unwrap(node);
  const kind = Array.isArray(value) ? 'list' : value === null ? 'null' : typeof value;
  if (ts.isArrayLiteralExpression(here)) {
    if (!Array.isArray(value)) return `it is a list, and ${JSON.stringify(value)} is not`;
    if (value.length !== here.elements.length) return `it has ${here.elements.length} entries, and ${JSON.stringify(value)} has ${value.length}`;
    return undefined;
  }
  if (ts.isObjectLiteralExpression(here)) return kind === 'object' ? undefined : `it is a table, and ${JSON.stringify(value)} is not`;
  if (here.kind === ts.SyntaxKind.TrueKeyword || here.kind === ts.SyntaxKind.FalseKeyword) {
    return kind === 'boolean' ? undefined : `it is true or false, and ${JSON.stringify(value)} is neither`;
  }
  if (ts.isStringLiteralLike(here)) return kind === 'string' ? undefined : `it is text, and ${JSON.stringify(value)} is not`;
  // A number, or an expression that makes one (`1 / TICK_HZ`, `-2.6`, `KIT * 2`).
  return kind === 'number' ? undefined : `it is a number, and ${JSON.stringify(value)} is not`;
}

export interface Patched {
  readonly source: string;
  /** What stood there before, as it was written. */
  readonly was: string;
}

/**
 * The text of one source file with one number changed. Undefined when the
 * file exports nothing by the override's name; throws when it does and the
 * rest of the path leads nowhere, or the value is the wrong shape for what is
 * there — a sweep that silently ran the stock game would be worse than none.
 */
/** The table the season's shape is read from, and the names it is worked out through. */
const SCHEDULE = 'STAGES';
/** The tables a season's shape is read from: the full season's, and the sprint's. Either may be set. */
const SCHEDULES: ReadonlySet<string> = new Set([SCHEDULE, 'SPRINT_STAGES']);
const SCHEDULE_NAMES: ReadonlySet<string> = new Set([...SCHEDULES, 'STAGE_ENDS', 'GROWING', 'FULL_SEASON', 'SEASON_SHAPES']);

/** Whether an export's value is worked out from the season's table. */
function readsSchedule(node: ts.Node): boolean {
  if (ts.isIdentifier(node) && SCHEDULE_NAMES.has(node.text)) return true;
  return ts.forEachChild(node, (child) => (readsSchedule(child) ? true : undefined)) === true;
}

export function patchSource(source: string, override: Override): Patched | undefined {
  const [root, ...steps] = override.path.split('.') as [string, ...string[]];
  const file = ts.createSourceFile('numbers.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let found: ts.Expression | undefined;
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) !== true) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === root) found = declaration.initializer;
    }
  }
  if (found === undefined) return undefined;
  // The season's shape is one table, and `ROUNDS`, `CUT_AFTER`, `CUT_COUNT` and the rest are worked out from it:
  // one of those set on its own would leave the table — which is what the season reads — as it was, or (`ROUNDS`)
  // end a season the table has not ended. The table is what is set.
  if (!SCHEDULES.has(root) && readsSchedule(found)) {
    throw new Error(`${root} is worked out from ${SCHEDULE}: set a column of it instead, e.g. ${SCHEDULE}.1.cut=2`);
  }
  let node = found;
  const walked = [root];
  for (const key of steps) {
    const next = step(node, key);
    if (next === undefined) throw new Error(`${walked.join('.')} has no "${key}"`);
    node = next;
    walked.push(key);
  }
  const wrong = misfit(node, override.value);
  if (wrong !== undefined) throw new Error(`${override.path} cannot be ${JSON.stringify(override.value)}: ${wrong}`);
  const target = unwrap(node);
  return {
    source: source.slice(0, target.getStart(file)) + JSON.stringify(override.value) + source.slice(target.getEnd()),
    was: target.getText(file),
  };
}

/**
 * Every override applied, in order, to the files it belongs in. `sources` is
 * the text of each of `NUMBER_FILES` by name; what comes back has the same
 * names, and `was` says what each override replaced. A name none of the files
 * exports is an error.
 */
export function patchAll(
  sources: Readonly<Record<string, string>>,
  overrides: readonly Override[],
): { sources: Record<string, string>; was: string[] } {
  const now: Record<string, string> = { ...sources };
  const was: string[] = [];
  for (const override of overrides) {
    let done = false;
    for (const name of Object.keys(now)) {
      const patched = patchSource(now[name] as string, override);
      if (patched === undefined) continue;
      now[name] = patched.source;
      was.push(patched.was);
      done = true;
      break;
    }
    if (!done) {
      throw new Error(`Nothing called ${override.path.split('.')[0]} is exported by ${Object.keys(sources).join(', ')}`);
    }
  }
  return { sources: now, was };
}
