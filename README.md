# Star Race

Auto-chess meets racing, in a phone's browser held in landscape. Between races
you buy parts from a shop of five cards and fit them to your ship; then ten
ships fly the circuit on their own, all on screen at once, and you watch what
your build did. A season is sixteen races in four stages (or a nine-race
sprint), with a solo run in every stage, a dash flown by hand at a stage's end,
and a cut that sends the bottom of the table home. The question every screen
has to answer: **can you see what happened, and can you tell what to change?**

Played at <https://ventiduke.github.io/star-race/>. The older game it replaced
is kept at `classic.html` for comparison.

## Running it

```
npm ci
npm run dev          # the game at http://localhost:5173/ (Vite)
npm test             # the suite: vitest, headless, deterministic
npm run typecheck && npm run lint && npm run build
```

`?seed=7` in the address starts a known season with no screen before it.

## Where things are

| | |
| --- | --- |
| `DESIGN.md` | The game's rules: the source of truth. Its tables of parts, abilities, sets, hulls, augments, money, shop odds, season shape and leagues are written from the code by `npm run design-tables`, and a test fails if they drift. |
| `CLAUDE.md` | How to work here: conventions, commands, the balance tools, how to look at the game without a GPU. |
| `BACKLOG.md` | What was done, change by change, with what was measured and what is still wrong. |
| `src/arena/sim` | The rules: pure and deterministic — a race is `runRace(layout, entrants, seed)` in `race.ts`, a season `newSeason` and `playRound` in `season.ts`, and nothing reads a clock or a page. Every number is in `tuning.ts`, `parts.ts` and `augments.ts`. |
| `src/arena/meta` | The Pass: Renown, tiers, looks, contracts. It reads a finished season and changes no race. |
| `src/arena/app`, `src/arena/ui` | Storage, the shell, and the screens. |
| `src/render3d` | The race in 3D (three.js), drawn from the race's film. |
| `tests/arena` | The arena game's tests. |
| `scripts/arena-*.ts` | The balance tools: `arena:census`, `arena:worth`, `arena:ladder`, `arena:sweep`, `arena:report`, `arena:check`. |
| `balance/baseline.json` | What the balance tools last measured; the same as tables at `/star-race/design/balance.html`. |
| `src/sim`, `src/ui`, `src/main.ts` | The classic game, kept so the two can be compared. |
