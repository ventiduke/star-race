# Star Race — how to work in this repo

Read this first. `DESIGN.md` is the source of truth for the game's rules.
`BACKLOG.md` holds the next tasks, one per agent session. `PLAN.md` is the
original project plan and is background only.

**There are two games in this repository, and only one is being worked on.**
The **arena game** (`src/arena`, served at `/star-race/`) is the game.
`DESIGN.md` describes it. The **classic game** (`src/sim`, `src/ui`,
`src/main.ts`, served at `classic.html`) is what it replaced on 2026-12-12; it
still builds, still passes its tests and is kept so the two can be compared,
and its rules are in `DESIGN-classic.md`. Do not add to the classic game
unless the owner asks. The arena game borrows three things from it and nothing
else: the track geometry (`src/sim/track.ts`), the seeded RNG (`src/sim/rng.ts`)
and the 3D renderer (`src/render3d`).

## What this is

Auto-chess meets racing. The player builds a ship between races; the ship flies
the circuit on its own, ten at once, and every ship is on screen the whole
time. It is made to be held in landscape. Parts instead of units, classes instead of traits, a
shop with rerolls and interest, and a cut that makes saving a risk. The bar it
has to clear is the owner's: **can you see what happened, and can you tell
what to change?**

The 2026 vertical slice is finished and is **not** what is being built now. Its
code sits in `legacy/` (last commit `543ac1e`) and carries nothing forward but
its engineering conventions. `DESIGN.md` is the game as built; the wider design
is `design/catalogue/framework.md`.

## The two rules everything depends on

1. **The simulation is pure and deterministic.**
   `simulate(track, shipBuild, playerInputs, seed) → outcome`. No rendering,
   no timers, no `Date`, no `Math.random` outside the seeded RNG. Tests run
   thousands of races headless.
2. **The race advances on a fixed integer tick.** Speed, heat, shields and
   hazards all update per tick. Real time never enters the sim; `main.ts`
   converts wall-clock time into whole ticks.

## Layout

```
src/arena/     THE GAME.
  sim/         PURE, by the same lint rule as src/sim. tuning.ts, parts.ts and
               augments.ts hold every number; effect.ts is the one shape of what
               anything gives a ship (a part, a set, an augment, a hull) and how it
               adds up; describe.ts writes every card's words from those numbers;
               hulls.ts the three hulls; build.ts adds a ship up; circuit.ts is
               the ring, how it grows, and the forks dealt onto it after each cut;
               strip.ts the straight a solo run is flown on; dash.ts the forking road
               that is steered by hand, a tick at a time; race.ts is a race; route.ts
               what a way round is worth to a ship; garage.ts the shop; season.ts
               the season, the solo runs, the dashes and the simulator; grant.ts
               what a racer is handed (credits, points, experience, a part); bots.ts
               the rivals and their styles; brain.ts how a rival shops, which augment
               it takes and how it flies, league by league; debrief.ts what a race
               said; summary.ts the plain record of a season the pass reads.
  meta/        THE PASS. PURE, by the same lint rule as the sim, and it reads the
               sim's record of a season (`summaryOf`) and nothing else. numbers.ts
               holds what Renown is paid for and what a tier costs; renown.ts pays
               a season; pass.ts is the tiers; cosmetics.ts the catalogue of looks
               and which tier gives each; contracts.ts the contracts and their
               deck; profile.ts the profile and `applySeason`, the one function
               that pays; colour.ts how far apart two colours are. The screens
               that show it are in ui/ (pass.ts, summary.ts).
  app/         What the shell stands on, none of it a screen. store.ts is the ONLY
               code that touches localStorage: the season (`star-race.run`, with a
               version inside, the season's number and where the season stands;
               a season that is over is kept, for its sheet, until New season)
               and the profile (`star-race.profile.v1`, migrated, never dropped:
               settings, hints seen, `setup` — the hull and the league last chosen
               for a season — and everything the pass keeps). profile.ts is the
               door to meta/profile.ts; seasonEnd.ts runs a season that is over
               to its end (a cut player's too) and pays it, once, for its sheet;
               run.ts is pure, and so are venue.ts, which names where each stage
               of a season is flown, and roadside.ts, which says where each stretch
               is and where a gravity well's hole stands; stageLoader.ts fetches the 3D stage when there is
               something to watch on it and not before — a race, or the turntable of
               the screen a season starts from (stageKit.ts is the only file that
               names three.js); device.ts is full screen, the
               home screen and the wake lock.
  ui/          The one-screen garage, shop.ts (five whole cards side by side, a Buy
               button on each: nothing about an offer is said only in a panel),
               the route screen, the race HUD, sheet.ts (the one thing laid over
               the game: results.ts and dash.ts describe their sheets as data),
               preseason.ts (the home screen, which is the screen a season starts
               from, in `#pre`: three hulls, three leagues, the look — paint,
               trim, coat, badge, number — with what is locked shown locked and
               previewed on a tap, the pass as a chip, Start, or Continue and
               New season with a season in progress; the
               ship in its middle is the 3D turntable under the screen, and a
               drawing until that arrives), pass.ts (the pass on sheets: the
               "+N Renown" of a round, a reward pictured as it will look with a
               Wear button, the pass sheet — thirty tiers to slide, contracts, the
               swap — and the profile sheet — records, titles), summary.ts (the
               season's own sheet when it ends), setup.ts (a league in words: `leagueLine`
               the sentence, `leagueFacts` the few words a button has room for),
               looks.ts (the player's `ShipLook` from a hull and the profile's
               look; `badgeOf(id)` and `titleOf(id)` for a list), dash.ts (the
               dash, drawn flat on a canvas of its own), and audio.ts: every sound,
               synthesised, no files. tokens.css holds every size, gap and colour;
               sheets.css, shop.css, preseason.css and pass.css are written on it,
               arena.css is the rest.
  main.ts      Home screen (the new-season screen; Continue with a season in
               progress) → garage → race → results → the season's sheet,
               and a cursor through a film. Imports nothing from three.
tests/arena/   The arena game's tests.
src/sim/       The classic game's rules. PURE. No DOM, no Date, no Math.random,
               no imports from render/ or ui/.
src/render/    2D canvas drawing: the corner map, and the flat fallback view (?view=2d).
src/render3d/  The race in three dimensions (three.js): ships, circuit, sky, cameras.
               Reads the film, never writes it. `Stage` in stage.ts is the whole API.
src/ui/        Controls and readouts: the garage panel, the broadcast HUD (hud.ts,
               readout.ts, story.ts), the end-of-heat debrief (debrief.ts), style.css.
src/main.ts    Fixed timestep: input → sim → render.
tests/sim/     Determinism and the properties everything later stands on.
legacy/        The finished 2026 slice. Nothing imports it; delete when ready.
design/        The design rounds, the catalogue, and the framework.
```

## Conventions (these are enforced or reviewed, not optional)

- `src/sim`, `src/arena/sim` and `src/arena/meta` import nothing from `render`,
  `render3d`, `ui`, `app` or `main.ts`, and nothing nondeterministic. ESLint enforces this
  (`eslint.config.js`, the simulation-boundary block). A violation is a lint
  error, not a review comment.
- The classic game's visual stages (S1, S2) were judged by eye, so they carry
  determinism tests and little else. The suite grows when the economy does, where the
  answers are numbers rather than feel.
- Balance numbers live in one place: `src/arena/sim/tuning.ts`, the part
  table in `src/arena/sim/parts.ts` and the augments in
  `src/arena/sim/augments.ts` (the classic game's are in
  `src/sim/tuning.ts`). The pass's are in `src/arena/meta/numbers.ts`, with
  what a contract pays beside the contract and what a league multiplies by in
  `LEAGUES`. Never inline a tuning constant. `tests/arena/pacing.test.ts` flies
  twelve seasons and holds the pass to its pace: a change to how a season goes
  can fail it, and `npm run arena:renown` is how the numbers are found again.
- Commit messages describe the player-visible change first, the code change
  second. Example: `Shields now absorb gamma bursts fully; add shieldAbsorb to hazards.ts`.
- Update `DESIGN.md` in the same PR as any rule change. The doc is the source
  of truth, not the code. Its tables of numbers — parts, abilities, sets, hulls,
  augments, money, the shop's odds, the season's shape, the leagues — are
  written from the code between `<!-- table:NAME -->` markers by
  `npm run design-tables`, and `tests/arena/design-tables.test.ts` fails when
  a committed table differs from the code: change a number, run it, commit
  both. Prose and measured tables around them are still written by hand.
- `main` is always playable. Nothing merges red.
- Scope guard: anything not in the current backlog item goes in `DESIGN.md`
  under "Later" and stays there until an item takes it up.

## Commands

```
npm run dev          # Vite dev server
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # vitest run
npm run build        # vite build → dist/ (base path /star-race/)
npm run mechanics-page   # design/catalogue/ → public/design/mechanics.html
npm run design-tables    # DESIGN.md's tables of numbers, written again from the code (--check: exit 1 if stale)
npm run arena:digest     # whole seasons, hashed: the proof a refactor changed no result
npm run arena:census     # whole seasons: titles, head to head, the rivals race by race, what is flown
npm run arena:worth      # what each part, star, set step and augment is worth in a full field, with errors
npm run arena:ladder     # scripted players of rising skill in the seat: how far each gets
npm run arena:renown     # the same players, read by the pass: Renown a season, contracts, seasons to tier 30
npm run arena:sweep -- WIDE_CHANCE=0.08,0.12,0.16    # the same seasons under other numbers; no file edited
npm run arena:report     # all of it → balance/baseline.json and public/design/balance.html
npm run arena:check      # a fresh run against the baseline; exit 1 if anything moved beyond the noise
npm run arena:balance    # the older text report: roads, dashes and solo runs by style
npm run balance          # the classic game: whole seasons, policy against policy
```

**The balance tools.** Every `arena:` tool but `digest` and `balance` takes
`--help`, `--seasons N`, `--from N`, `--jobs N`, `--json FILE` and
`--set NAME=value`. Season `i` is seed `1000 + 7919·i` in all of them, so two
runs with the same `--from` and `--seasons` are about the same seasons.

- **Cores.** Seasons are flown in child processes, one a core, and added up in
  season order, so the output is the same whatever `--jobs` is
  (`scripts/arena/pool.ts`). 200 census seasons: 48 s on one core, 25 s on two and 18 s
  on four, measured on a machine busy with other work.
- **Changing a number for a run.** `--set WIDE_CHANCE=0.1`,
  `--set RIVAL_WEIGHTS.styles.racer.rerolls=3`,
  `--set PARTS.ion-thruster.gives.speed=[16,26,40]`: any `export const` of
  `tuning.ts`, `parts.ts` or `augments.ts`, with dots to reach into a table.
  Nothing in the repository is edited and the sim's constants stay constants:
  the override is made in the *text* of a temporary copy of the sim, and the
  seasons are flown from the copy (`scripts/arena/overrides.ts`, `mirror.ts`).
  `arena:sweep` is that, for a list of values, with every difference taken
  season against the same season.
  The season's schedule is one table, `STAGES`, and `ROUNDS`, `CUT_AFTER`,
  `CUT_COUNT`, `FORKS_BY_STAGE` and the rest are worked out from it: override
  the table (`--set STAGES.1.cut=2`): a name worked out from it is refused,
  because set on its own it would change nothing that is flown, or (`ROUNDS`)
  end a season the table has not ended.
- **The baseline.** `balance/baseline.json` is what `arena:report` last
  measured, and `public/design/balance.html` is the same as tables (served at
  `/star-race/design/balance.html`). A change meant to move the balance fails
  `arena:check`; run `arena:report` again and commit both files — the diff of
  the baseline is the balance review. `arena:check` is a script, not part of
  `npm test`: it takes a minute and is meant to fail when the balance is
  meant to move.
- **Where it lives.** `scripts/arena/`: `census.ts`, `worth.ts`, `ladder.ts`
  (one season in, one record out, pure), `stats.ts` (means, standard errors,
  folding), `overrides.ts`, `mirror.ts`, `pool.ts`, `page.ts`, `baseline.ts`,
  `renown.ts` (the pass's reading), `tasks.ts` and `worker.ts` (what a child
  process flies), `cli.ts` and `say.ts` (the flags and the text).
  Their pure parts are tested in `tests/arena/tools.test.ts`.

**Previews.** Every open pull request is built to
`/star-race/preview/<number>/`, listed at `/star-race/preview/`, and rebuilt on
every push. Pages gives a repository one deployment, so a preview cannot be its
own site — it is a folder inside this one, which is why each deploy rebuilds
main *and* every open PR. Stateless on purpose: a preview cannot outlive its
pull request. `BASE_PATH` is what makes it work, because Vite bakes the base
into every asset URL at build time, so a preview has to be built for where it
will be served from.

It deploys when **CI finishes**, not on the push. The obvious trigger is
`pull_request` and it builds perfectly well, but the deployment is then
attributed to the PR's branch and the `github-pages` environment only accepts
the default branch — the job fails with no log at all. A `workflow_run` always
runs as the default branch. One consequence: a change to this workflow only
takes effect once it is **on main**, so the pull request that introduces one
cannot preview itself.

Previews skip pull requests from forks. Building a branch runs that branch's
`npm ci`, and this job holds a token that can publish — so only branches in this
repository, which only the owner can push.

The **track builder** is a second page of the same site: `/star-race/builder.html`,
or `builder.html` under `npm run dev`. Pieces from a catalogue into sectors, the
loop closed for you when it is open, and TypeScript out at the bottom to paste
into `src/sim/track.ts`. `design/track-model.md` is the model it is built on.

**Looking at it without a GPU.** The stage draws under headless Chromium with
software GL (`--use-angle=swiftshader --enable-unsafe-swiftshader`), slowly but
correctly. `window.__arena` is there for a script: `state()`, `seek(share)`,
`hold(bool)`, `camera('pack' | 'chase')`, and `ticksOf(kind)` with
`seekTick(tick)` to go and look at a particular wreck or shot, and
`ticksNear(kind)` for when the player's ship comes up to a well, a storm or a
dock; `venue(name)` stages every race from then on at one of the four places a
season is flown (`app/venue.ts`), to look at any sky under any race, and
`state().venue` says where the race on the stage is; `sound()` says
whether sound is on and how loud it is this instant, which is as near as a
script gets to hearing it; `dash()` says what the player's ship is doing in a
dash, `aim(reward)` and `go()` choose a reward and start it, and `press(left,
right)` and `release()` hold its two buttons for a script; `open(season)` puts a
whole season in place, which is how a script reaches a particular screen;
`sound().heard` is the last few sounds a tap made; `state()` also says whether
the 3D `stage` has arrived, whether a `sheet` is up and whether the screen is
being kept `awake`. **Every load opens on the home screen** — the screen a
season starts from (`ui/preseason.ts`) — unless the season saved has ended (its
sheet) or the address names a seed; `app/run.ts`'s `bootOf` decides. `state().mode` is
`'setup'` while it is up: `setup()` puts it up as "New season" does (a season
in progress is kept, to continue, as the garage's Home keeps it),
`choose({ hull, league })` picks either or both by id, and `start(seed?)` is
its Start button — with a seed, a known season; with a season in progress it is
New season, which asks first on a sheet (`#modal [data-do=giveup]` gives it up
and pays it, once; `[data-do=back]` keeps it). With a season in progress
`state().home` says where it stands (`{ at, race, rounds, lap, hull, league,
length, place, left }`, `Home` in `app/run.ts`; null with none), the big button
is `#pre [data-primary][data-do=resume]` and `continue()` is it, picking the
season up exactly where it was left; `home()` is the garage's Home
(`#top [data-do=home]`). `state().hull` and `.league`
are what the season being played was started with, and `.choice` what the
screen has picked (it opens on the profile's `setup`, and on Rookie the first
time). The look: `state().look` is what the player's ship wears, as the
profile keeps it (`{ paint, trim, finish, pattern, emblem, plate, number,
title }`, all keys of `meta/cosmetics.ts`), in any mode; on that screen
`wear('paint:sky')` puts a thing on by its id as a tap on it would — `true` if
it is now worn, `false` and nothing worn changed if it is not owned, which is
then previewed on the ship as a tap on it does (`state().preview` is the id
previewed, or null; `#pre [data-do=unpreview]` is Back to yours; a tier tapped
on the pass from that screen, `#modal [data-do=preview]`, previews too) — and
`wear({ number: 42 })` sets the number; `lookTab('paint' | 'trim' | 'coat' |
'badge' | 'number')` opens a group of looks and `state().lookTab` says which is
open; `turn(angle)` holds the ship on its turntable at an angle in radians
and `turn()` lets it go; `state().pass` is where the pass stands. The pass,
the profile and the season's own sheet are sheets: a script taps them
(`[data-do=pass]` on that screen, then `#modal [data-do=swap]`,
`[data-do=profile]`, `[data-do=wearit][data-k="paint:bronze"]`,
`[data-do=new]`), and `state().mode` is `'over'` while the season's sheet is
up — a reload there comes back to it. To open the
game on a particular profile — some tiers reached, a look worn — a script
writes `localStorage['star-race.profile.v1']` before the page loads
(`{ v: 2, renown: 3300, look: {…}, setup: {…} }`: anything missing takes its
default, and a look that is not owned at that Renown is not worn), which is
how `arena-ui-check`'s `looks` scene does it. `state()` has the player's `credits` and fitted `parts` and no more of
the garage: the bench and the spares are read from the run the page keeps
(`localStorage['star-race.run']`). To open the game on a saved season as a
player would, a script writes that key before the page loads (`{ v, season }`,
`v` being `RUN_VERSION`, which `arena-ui-saves.ts` prints as `_run`) and taps
Continue — which is how `arena-ui-check` opens every save. `?seed=7` starts a known season with no
screen before it, on the stock hull and league whoever opens it
(`?seed=7&hull=anvil&league=works` names them), or picks it up where it was
left. The classic page has `window.__race` with `state()`,
`setCamera(mode)`, `seek(share)` and `hold(bool)`. `?track=halo` flies the pacing lap on any circuit
whose name contains the word, which is how a new track gets looked at without
playing a season to reach it. Frame rate cannot be judged this way; say so.

**Every screen, on three phones.** `node scripts/arena-ui-check.mjs` opens every
saved season as a player does (the home screen, then Continue) and drives the
home screen (every group of looks, a locked thing tapped and previewed, the
drawing that stands in for the turntable, a season started from it — in the
`home` scene, a season in progress: Continue, a locked paint, badge and plate
previewed, a tier of the pass tried on, the pickers made the next season's, the
sheet that asks before giving a season up, kept and then given up, the
garage's Home and back, a reload on it — and, in
the `looks` scene, a profile at tier eleven, the pass — thirty tiers, one next,
the swap — and the profile, and that look followed into the garage, a race and
its results), the end of a season (the `end` scene: as champion with two tiers
and more gained, a reward worn from it, a reload on it, New season wearing it;
cut, with the champion named; and in the middle of the table), the garage,
the shop in every
state a card can be in — fits now, to the bench, a spare, the spare that adds
a star, no room and its way out, every star, cannot be afforded, all sold —
and one purchase from the card to the slot it took, the route sheet, a race,
its results, the dash's result, the
augment choice and the end of a season, the settings from both gears, the
codex, the reset that asks first, the first season's five coach marks and the
question Race asks with credits unspent at 844x390, 667x375 and 740x320 — and at
844x390 with a notch and a home bar emulated — from seasons it makes itself
(`scripts/arena-ui-saves.ts`; each shop scene is held to the cards its save is
there to show; every scene but `coach` opens on a profile that has had the
coach marks and does not ask before a race), and fails on four things: a button that moves
the game on not wholly on the screen; anything tappable under 44 px; text bigger
than the box that cuts it; words or a button under the notch or the home bar.
What may break a rule is the short `ALLOW` list at the top of the script, each
entry with its reason. `--shots <dir>` keeps a screenshot of every state: look
at them. It wants a dev server on port 5191 (`npm run dev -- --port 5191
--strictPort`) and Playwright, which the repository does not depend on — a
global install is found by itself — so it is not part of `npm test`; run it
after any change to `src/arena/ui`. It takes about six minutes on an idle
machine, and waits up to ninety seconds for the stage on a busy one: there, run
it a phone at a time (`--only 667x375`) or a scene at a time (`--scenes
shops,dash`). It also fails if a tap it makes finds nothing to tap. And it
stops at once, measuring nothing (exit 2), if the game's own type did
not load — which is what happens in a git worktree whose `node_modules` is a
link: Vite will not serve the font files from outside the project, the page
falls back to Arial with nothing said, and every box is measured wrong (the
same is true of anything looked at by eye on that server). There,
start the server with a small config that sets `server.fs.allow` to the
worktree and the real `node_modules`, or check a `vite preview` of a build;
`--any-face` measures in the fallback face all the same.
`node scripts/arena-icons.mjs` renders `public/icons` again from the mark.

Before reporting a task done: `npm run typecheck && npm run lint && npm test`.
Before opening a PR, also `npm run build`, or use the `deploy-checker`
subagent.

## Subagents (`.claude/agents/`)

- `sim-engineer`: implements changes in `src/arena/sim` with tests in `tests/arena`.
- `balance-analyst`: read-only; runs the arena balance tools and reports what they say.
- `deploy-checker`: read-only; confirms typecheck, tests and Pages build pass.

## Working style

- One backlog item per session. Small enough to finish in one sitting.
- Measure before tuning. A claim about balance should come with the seeded
  runs behind it, and findings belong in `BACKLOG.md` where the next session
  will read them.
- Work in a branch or worktree, open a PR with a short summary the owner can
  read on a phone: what changed for the player, what changed in code, which
  tests were added.
- Work on a branch and open a PR. Merging it is allowed once CI is green — the
  owner granted that on 2026-09-13 — but `main` must never go red, so never
  merge on a red or pending check. Do not force-push. Do not `rm -rf`.
- If a task needs a rule change not covered by `DESIGN.md`, stop and ask.

## Branches, and the force-push trap

**The owner should turn on Settings → General → "Automatically delete head
branches".** It is one checkbox and it closes this whole section. Everything
below is why, and what to do until then.

_Observed 2026-12-12: it looks to be on. After #76 and #77 were squash-merged,
`git ls-remote --heads origin` showed only `main` both times, and the next push
of the same branch name went up as a new branch with no force. Check with
`ls-remote` before believing either this note or the section below._

A session is handed a branch **name**, and the same name comes back session
after session. PRs here are squash-merged, so the merge puts a *different*
commit on `main` carrying the same tree — the branch's own commit is never an
ancestor of `main` again. The branch is left behind pointing at dead history,
and the next session, starting correctly from the current `main`, finds its push
rejected as a non-fast-forward. From there the only ways out are to force-push
or to delete the branch, and a session under time pressure picks the first. That
is how a repo with a "do not force-push" rule collected three force-pushes in
two days.

**An agent session cannot delete the remote branch itself.** Verified
2026-09-15: this sandbox's git proxy refuses a delete refspec, reporting `fatal:
the remote end hung up unexpectedly` followed by a cheerful `Everything
up-to-date`, and the branch is still there afterwards. The GitHub MCP server has
`create_branch` and no delete. So do not "clean up the branch" and assume it
worked — if you try at all, check with `git ls-remote --heads origin` and
believe that, not the push output.

Which leaves, in order:

1. **The repo setting**, so no branch is ever left behind. Owner, one click,
   permanent.
2. **The owner deleting merged branches** from the PR page ("Delete branch") or
   from a real machine.
3. Only when neither has happened and the branch genuinely cannot be deleted: a
   `--force-with-lease`, and **only** after proving the remote tip is
   already-merged history — `git diff --stat <remote-tip> <squash commit on
   main>` must come back empty. Say it out loud in the reply. Never force past a
   push rejection you have not diagnosed.

A rejection whose cause is *not* case 3 — a branch carrying work nobody merged —
means something else is pushing to it, and the answer is to merge or rebase onto
it, never to overwrite it.

## Design rounds (`design/`)

The slice is done; the next job is finding the game. `design/BRIEF.md` is the
question, `design/PROCESS.md` says how a round runs, `design/LEDGER.md` is
every idea ever considered and its fate. Rounds live under `design/rounds/`
and are append-only: never overwrite a round folder or edit an earlier ledger
section. `npm run design-page -- --round N` renders a round into
`public/design/`, which the Pages site serves at `/star-race/design/`.

Running a round, and the two things that have gone wrong doing it:

- **Pass the round as an object**: `Workflow({ name: 'framework-round', args:
{ round: 2 } })`. A string like `"round 2"` is not parsed, the script falls
  back to round 1, and the append-only guard stops it — harmless, but it wastes
  a launch.
- **The owner is rarely at the desk.** A round has to run start to finish
  without a permission dialog, so everything it needs is allowed in
  `.claude/settings.json` (committed, so it works on any machine — not
  `settings.local.json`). Prefer Edit and Write over shelling out to an
  interpreter to rewrite files: interpreter calls are the one thing that should
  keep prompting, and using them for edits turns a quiet run into a stalled one.

## Milestones

See `BACKLOG.md`. S1 to S7 and V1 were the classic game's, and are done or
closed. The arena game's items are A1 onward, at the bottom of the file.
