# ORC BLOOD workflow, CLI reference, and `.play` scripts

Run everything through `orc` — never invoke `blood` directly. `orc` pins Blood 0.0.26, LLVM (`clang`/`wasm-ld`), Playwright, and headless Chrome in one folder (`~/.local/share/orc-blood`, `%LOCALAPPDATA%\orc-blood`, or `ORC_HOME`), handles wasm32 workarounds, and serializes parallel builds.

Every command prints concise text by default or JSON with `--json`. Exit codes: `0` pass, `1` fail, `2` not judged (bad flags, missing tool, or play without `expect`).

## Making a starter your own

`orc new my-game --from space` (or `--from arena`) copies a complete working game with models and passing plays. Before changing its rules into another game:

1. Forget and remove starter plays: `orc play --forget plays/*.play`, then delete those `.play` files. Never edit `plays/kept.json` by hand — a deleted play still listed there fails `orc check`.
2. Keep `game/web.blood` and `game/package.blood`. Replace the other `game/*.blood` files a bit at a time while keeping `orc check --quick` green.
3. Delete unused starter files from `assets/` and remove their lines under "What it began from" in `CREDITS.md` (keep lines for any asset you keep).
4. Write `auto()` in `game/game.blood` and record `plays/win.play` with `orc play --auto --write plays/win.play`, then append `expect` lines (plus `wait 3s` if the end screen settles later). Also write `plays/lose.play` and a restart check.

## Command reference

### `orc doctor [--install [--again]] [--engines] [--clean] [--json]`
Checks prerequisites and installs pinned Blood 0.0.26, LLVM, Playwright, and headless Chrome into one folder (480 MB download, ~1 GB unpacked; Windows: 950 MB / 1.2 GB) and smoke-tests them. `--engines` optionally checks (and with `--install` fetches, 236 MB on Linux x86-64) pinned headless Firefox and WebKit (Safari's engine) builds into the same folder for `cli/web/` host checks (`npm run test:engines --prefix cli`); `orc` works without them and never fetches them unless asked. `--clean` prunes build caches from deleted projects. System `clang` 16+ is only needed for `orc make`, `orc move`, and `game/*_tests.blood` native unit tests.

### `orc new NAME --from space|arena [--json]`
Creates a game folder outside the `orc-blood` repo (`NAME` must be empty except dotfiles like `.git` or `.claude`, and what `npx skills add` places there). Copies `engine/` (kit, docs, `engine/art/sculpt.mjs`), starter `game/`, `assets/`, `plays/`, `CREDITS.md`, and `AGENTS.md`.

### `orc check [--quick | --tests] [--anew] [--save-shots] [--compare-shots DIR [--threshold N]] [--json]`
Checks types, folder rules, missing files, shaders, figure clip/joint string literals, sounds, unit tests, and every kept play in `plays/kept.json`. Kept plays may include `see [LABEL]` or `see at TIME [LABEL]` lines to render and check those replay moments in WebGPU. Emits a `LOOK` hint (without failing) when loaded `.glb` models exceed safe decoded GPU memory limits on any quality level.
- `--quick`: types, folder rules, and clip/joint names in seconds (inner loop).
- `--tests`: `--quick` plus native unit tests (for tuning numbers).
- `--save-shots`: keep PNG screenshots of checked replay `see` checkpoints in `.orc/check/` (full `orc check` only; cannot be combined with `--quick` or `--tests`).
- `--compare-shots DIR [--threshold N]`: compare checked replay `see` checkpoints against baseline PNGs in `DIR` (cannot alias `.orc/check/`); writes amplified `diff-*.png` into `.orc/check/` on mismatch and fails on missing, invalid, mismatched-size, zero-checkpoint, or over-threshold comparisons.
- Always ends by listing what it did **not** check — report that honestly to the user.

### `orc see [PLAY] [options]`
Renders screenshots, strips, or `.webm` films headlessly into `.orc/see/` (software WebGPU: for looks and errors, never for FPS benchmarks). Reports light counts and how many things the camera sees (`drawn.lights`, `drawn.things` with `--json`) for games exporting `orc_draw_stats`, and memory weight (`drawn.memory` with `textureBytes` for sampled pictures, `screenBytes` for render targets/shadows/reflections, `bufferBytes`, `wasmBytes`, `peakWaitingBytes` as the largest command-stream hand-over, and `heaviestModels` as header-based estimates for loaded `.glb` files using `skins` as a figure heuristic and excluding morph-target storage).
- **Batch moments and cameras in one run** (one browser startup):
  ```sh
  orc see win --at 3s --at 16s --from eyes --from 26,16,22 --to 0,1,-6 --size 1440x810
  ```
- `--strip 12 --at 7.6s --for 1s`: 12-frame contact sheet (great for footsteps, swings, impacts).
- `--film --at 0s --for 5s --level low`: 30 fps `.webm` film (`--sound` mixes synchronized game audio; partial file stays playable if stopped early).
- `--no-words`: hide HUD overlay. `--level low|medium|high`. `--seed N` (when no play is given). `--out FILE`.
- `--inspect`: capture a read-only scene snapshot (`camera` with `groundFootprint`, `flags`, `things` including held items, animated `actors`, ranked `lamps` with `selected`/`rejected`/`shadowSlot`, optional `solids` from `p.debug_solid`, and main-view `topTriangles`) into `--json` and text output; capture is opt-in and skipped on ordinary frames.
- `--debug lights,bounds,solids|all`: draw 3D-projected X-ray debug wireframes, light reach rings, and a top-left legend onto the rendered PNG (emptiness and `--compare` inspect the clean rendered pixels before the overlay).
- `--compare BASELINE.png [--diff-out DIFF.png] [--threshold N]`: compare a single rendered screenshot against a baseline PNG (rejects aliasing baseline/output/diff paths), reporting changed-pixel fraction and max channel delta in text and `--json`, optionally writing an amplified diff PNG, and failing when unrounded diff fraction exceeds `--threshold` (default `0`).
- `--match TARGET.jpg`: say in numbers how far the picture's **mood** is from a target picture on this computer (`.png`, `.jpg`, `.webp`; any size, any scene): brightness, shadow depth, contrast, warmth of light and shade, tint, fullness and spread of colours, sky, light on the ground, clarity far away. The biggest difference comes first, each with the setting that most likely moves it, its value now and one to try. In `--json` under `match`: `near`, `distance` (1 or less is near), `differences` (`what`, `area`, `game`, `target`, `off`, `says`, `settings` with `name`, `how`, `now`, `try`), `areas`, `notes`, `before` (the distance `last` time and at `first`), `lost` (what the near part or the figure has lost since the first picture of this view: `what`, `first`, `now`, `says`, `fix`; when there is any, stop and give it back) and `readable` (those numbers). "Not near" is no failure. It compares mood, not content, and a person's eye decides; the target is never copied, uploaded or packed. See "A target look" in `engine/docs/looks.md`.

### `orc sense [PLAY] [--do ORDER]... [--write FILE] [--at TIME] [--find NAME] [--map] [--try] [--near METRES] [--all] [--json]`
Says in words what the player has before them, with no browser and no picture: every thing in sight with metres, degrees left or right, its share of the picture and what hides it; what was seen before; the words on the screen; what was heard; what stands in the air. Every game drawn by the kit can be asked. A game that has `fn senses` (`engine/kit/README.md`, "What things say of themselves") also tells the state of its things and what one can do with them.
- **Ask it where, what, in which state, and what changed.** Colour, light, surfaces, movement and beauty need a picture: `orc see`. "In sight" means that nothing stands before it, and not that a person can make it out. Things without a name of their own are only "shapes".
- `--do ORDER` goes on with the player's own keys, says what changed, and writes it into the play you name, `plays/walk.play` for `orc sense walk --do ..`. That is an ordinary play: add `expect` lines, and it is a test. It writes on only in a play that `orc sense` began; for another one give `--write FILE`. An order is a line of a play (`hold ahead 2s look 30 0`), or `look round`, `face NAME`, `go NAME`, `go X,Z`, or what one can do with a thing in its own words, `open cellar door`. After it has done something with a thing it waits until that rests, four seconds at the most. An order that can't be done ends with code 1, says why, and nothing after it is tried.
- `--find NAME`: every one seen so far, with its place. `--map`: what was seen so far, from above, in letters. `--try`: presses each key for half a second, says what changed and takes it back.
- What isn't sure says so: "about", "at most", "not sure". Leaves have holes that it doesn't know, and a figure is a slim box for it. The last line of every answer says what it can't know at all (`unknown` in `--json`), also when all is well.
- `--json` has every statement of the text as data: `inSight`, `before`, `screen`, `heard`, `odd`, `small`, `shapes`, `you`, `notSure`, `did`. The names are listed in `cli/CONTRACT.md` of the engine's repository, "What `orc sense` says".
- `--all` is **not for searching**. It also tells what no player could know: all numbers, secrets, and what stands behind a wall, under EVERYTHING, in `--json` under `everything`. Whoever has seen that can no longer say whether the game can be played. Take it in a test, or when something is wrong and you know what you look for. To find something as a player would: `--do "look round"`, `--find`, `--map`.

### `orc play FILE... [--watch NAMES] [--every TIME] [--json]`
Runs `.play` scripts twice to verify determinism and checks every `expect` line. Passing plays are added to `plays/kept.json` and re-run by `orc check`.
- `orc play --auto [--for TIME] [--seed N] [--level ...] [--write FILE]`: drives the game via `auto()` and optionally writes a `.play` file (preserving trailing `expect` and `wait` lines on re-record).
- `orc play --forget FILE...`: removes plays from `plays/kept.json`.
- `--watch score,hero.x,sound.pass`: prints tracked `numbers` and sound start counts every second (or `--every`).
- When the game falls in a step or while it is drawn, `orc play`, `orc check` and `orc see` name the line, its text, the functions on the way there and what each was called with. That takes two small builds.

#### A moment that somebody marked
Whoever plays a page of `orc open` with `?stats` behind the address presses F8 when something is wrong, and F8 again to write a word about it. Ask for that instead of guessing which moment they mean.
- `orc marks` lists them, the newest first. `orc marks mark-3` shows one: its picture, the word, the numbers, slow pictures, and whether this game still does the very same. When a game falls there, its last step is kept by itself.
- `orc see mark-3 --strip 12` shows the marked seconds, `--at -2s` a moment two seconds before the key. `orc play mark-3 --watch hero.x --every 0.1s` prints numbers on the way.
- `--as-played` takes the build that was played. Look at a fault with it first, and without it after you mended the game.

### `orc pose PLAY|MARK|FILE.glb` · a figure from all sides
For how a figure stands, walks or strikes, take this before `orc see`: it needs no scene and shows ten sides at once, in a few seconds.
- `orc pose win --at 2s` is one moment from ten sides. Without a time it takes the one with the lowest hips. `orc pose win --from 1.8s --to 2.4s --sides "left,front"` puts moments beside each other.
- The dashed line is how high the hips are when it stands. The number beside the yellow mark says how high they are now, in red below 80 %. In the curves the dashed line is the clip alone: what lies between the two, the game added itself.
- Green rings are feet that stand, orange ones where a foot is going.
- `--beside ../before` shows the same moments of another copy of the game in a row below, `--beside RunF` a clip of the game, `--beside FILE.bvh` a recording. `--over` lays it on the figure.
- `--bones`, `--axes`, `--path`, `--clip-too`, `--ghosts 5`, `--near handR`, `--plain`.
- `orc pose --open` is a page for a person: every play, mark, figure and movement of the game on the left, and each of these on a key. It stays while you work, and takes what changed in the folder anew at the same step. N lays the version before the change beside it. `--port 4175` keeps its address the same. It runs until Ctrl+C, so start it in the background.
- Below the curves stand which clip leads and what the game says in `numbers` meanwhile: words, flags and counts as bars with their value. So one sees which order, blow or state a strange step belongs to.
- `orc pose win --film other.mp4 --at-ref 1.0 --at 1s --for 3s` lays a film of somebody else beside the play: its second 1.0 stands beside second 1 of the play, and so on. It writes `.orc/pose/film.webm`, once as fast as it was and once three times as slow, and `.orc/pose/film.png`, ten moments below each other, for whoever can't watch a film. Which key went down at which step stands in the answer, and in that of `orc trace`. `--crop 0,100,318,554` takes a part of the other film, `--sides right` is the side from which it shows him. With `--beside ../before` the other version goes along, too.
- An actor who is led by its recordings has a yellow ring where the walker is, and a curve of how far that is from its body. The rows below say which recording leads, and where a foot was let go though the recording has it down.
- `--json` has the curves as numbers, and `strange`: the steps at which the hips are lowest, a standing knee is deepest and the hips jump most.

### `orc compare [A [B]]` · did anything get worse
Run it before you hand a version over. A change that helps one place often spoils another one that nobody looks at.
- `orc compare` alone takes the last commit and the game as it lies here. `orc compare HEAD~3`, `orc compare v1 v2` and `orc compare ../yesterday` take commits and folders. Nothing in the repository changes.
- It draws the first ten scenes that both have (`.scenes(..)` in `about`) through the same three cameras: the game's own, one low before the player, and one from above. Then it plays the kept plays in both and follows the player and whoever comes near.
- What changed most comes first, in words, and in the same order as pairs in `.orc/compare/places-1.png` and `moves-1.png`, with the part that changed most beside them, closer. Look at those pictures. `--json` names both pictures of each pair in full size.
- `outlines of things: 12 % gone` means that something large no longer stands where it stood. Finer or coarser surfaces don't count there.
- `LOOK the game as a whole became less green (18 of 30 views ..)` tells of several changes that are right by themselves and add up. Nobody notices it in one picture of the newer version.
- `LOOK` also stands where fine edges melted into lumps, where somebody is lower in the hips than before, where standing feet slide more, and where a foot is let go as soon as it landed. If a change was meant, go on. Else `orc trace` says which part of a pose did it, and `git diff` which file.
- Pictures are kept by what they were drawn from, so the second time only the new version costs something. `--places wood,shore`, `--plays win`, or `none` of one of them, is quicker.

### `orc trace PLAY|MARK` · why it stands like this
When a pose is wrong, this says which part of its making did it, so you mend that one and no other.
- `orc trace mark-3 --line`, for a mark of a game with others: at each step at which something came from the server, a twin of the game goes the same step without it. So it tells who jumped because of a message, when and how far, which numbers were mended unseen, and how long the server was silent. Half a minute for a mark of 15 seconds.
- `orc trace win --from 1.8s --to 2.4s` gives the step with the lowest hips and a sentence such as `low in the knees -16.9 (the push 18.7 at 12 m/s2, asked for 6 steps before)`. Below it stands a table: the clip alone, and what each part added or took, in centimetres. `--at 2s` is one step with all its parts and both feet.
- For an actor who is led by its recordings (`Actor.led`) it says first which of them had it from when, at which second, and how fast it went; how far the body was from the walker; and each foot that was let go though the recording has it down, with the reason: too far from it, turned too far round it, or the hips would have had to go too low. In the table, `l` and `r` are such feet.
- The parts come in this order: the blend of clips, limbs over it, what is left of a cut, low in the knees (gait, hill and push), turned hips, leaning, the clip's own feet on the ground, down for a short leg, left foot, right foot, looking, reaching, and what hangs.
- It also lists the words, flags and whole numbers of the game that changed in these steps, and what was chosen. For that the game says its choices in `fn reasons(g: Game, mut r: kit.Reasons)`, such as `r.walk(g.hero.man, g.hero.walk, g.steps, g.names)`.
- `--who` takes another figure, and `--json` has every step with every part.

#### `.play` syntax
```text
# comments start with #
seed 7
level medium                            # low, medium (default) or high
voice silent                            # nobody answers for people who talk (kit.Talk); `none`: their written lines at once, as online; without this line a pretended voice
wait 2s                                 # 60 steps = 1s (60 and 1s are equal)
tap restart                             # press an action for 1 step, release for 1
hold ahead+right 60                     # hold one or more actions
hold ahead 60 look 90 0                 # turn view: degrees right and up over the hold
wait 30 point 0.5 -0.2                  # move pointer during wait or hold (for .mouse(.Point))
until state = won within 60s hold ahead # hold until condition holds or timeout
expect state = won
expect score >= 3
expect sound.pass >= 3                  # how many times sound "pass" started
type baker How old are you?             # the player types to somebody who talks; `leave baker`: Escape, or the cross beside the line
tell answer baker 1 One loaf.           # with voice silent: the answer to the baker's first question
see mid                                 # render checkpoint at this step during orc check
see at 3s finish                        # render checkpoint at 3s during orc check
```

### `orc speed [PLAY] [--at TIME]... [--level low|medium|high] [--scene NAME] [--size 1920x1080] [--least 60] [--seed N] [--prices | --walk | --against VERSION | --passes] [--json]`
Measures pictures per second, slowest frame (`p99` frame interval), median frame work (`own` ms, including `step`, `draw`, and `words`), and CPU share at 60 fps on this computer's real graphics card without a window (always at a fixed level). With a play, measures at `--at` moments (or 25%, 50%, and 75% by default); `--seed` and `--scene` are only for runs without `PLAY` (a play sets its own); `--least 60` fails if any moment drops below that rate. **Loads this computer's real graphics card fully: ask the person first, and never run it on a stranger's game.**
- `--prices`: freezes one settled steady picture (default `1s` without a play, or play midpoint with a play; at most one `--at`, not with `--least`) and runs paired ABBA WebGPU timestamp-query ablations across marked WGSL shader parts (`// part: NAME => REPLACEMENT` ... `// end: NAME`) and the costliest drawn shapes, models, and figures (`orc_draw_stats.items`). Suppresses below-noise deltas in both text and `--json`.
- `--against VERSION`: is it slower than before? VERSION is a commit, or a folder with a game. Both versions stand still at the same moment and are drawn in turns on the card (A B B A, then B A A B, ten rounds), and the card's own clock times every pass. The answer is `slower`, `quicker`, `the same` or `can't tell`, with the span in which the difference surely lies, the passes that made it by the file of their shader, and the game's own work beside it. It names the programs that used the card and the processor meanwhile. Several `--scene` go together; one scene takes some seconds. Both versions have to fit on the card at once.
- `--passes`: the same for this game alone, to see where the time of a picture goes.
- `--walk`: one play in real time. Late pictures are told with their cause: files that came in, pipelines that were made, uploads, garbage, the card, or other programs.

### `orc talk [try | key GATEWAY | limit DOLLARS] [--json]`
Who speaks for the people in a game (`kit.Talk`). Without a word it shows the voice of `talk/settings.json`, what is missing for it, the cards, and what was spent today. `key`, `limit` and the yes to `try` belong to a person: a real voice costs their money. Never ask for a key, never write one into a file or behind a command. `orc talk try` without `--yes` only says what trying would cost, usually and at the very worst, and asks nobody anything: show both sums to the person, and run it with `--yes` only after they said yes to them. Never give that yes yourself. Everything works without all this, with the pretended voice.

### `orc sound [NAME...] [--json]`
Synthesizes and measures every game sound (duration, peak, loudness, low/mid/high balance, laptop speaker clarity, clipping/silence/ticks). Emits a `LOOK` hint when a game preloads more than 8 cues or more than 10 MB of sound files behind the loading page. Passing sound names also writes `.png` waveform/spectrum plots and `.wav` files into `.orc/sound/`.

### `orc make NAME [--draft] [--size 1024] [--triangles 9000] [--json]`
Makes `assets/NAME.glb` out of the shape in `models/NAME.blood` (including animated figures and machines via `fn figure`) and judges it as `orc model` does, including movement checks and the exact `actor.stride(...)` line. Needs `clang` 16+. Guide: `engine/docs/models.md`. It builds what lies in `models/` into a program and runs it: never in a stranger's game. It writes only over models it made itself.

### `orc retarget PLAN.json --onto FILE.glb --out MOVES.glb [--json]`

Fit the named takes from BVH and glTF to a two-legged figure. See `engine/docs/models.md` for a plan and the joint names. The output is a separate file. Its clips stay in place and each has a ground path in `extras.path`. Credit the sources.

### `orc move NAME --onto FILE.glb [--json]`
Applies movements written with `impl carve.Moves` in `models/NAME.blood` (`joints: [...]` in place of `points`, including `.Swim` lines of 2+ non-upright joints, optional `blade`, `clips`, `pose`) onto an existing rigged `FILE.glb` (facing `+z`, in metres) and writes a new `assets/NAME.glb` without touching `FILE.glb`. Keeps existing clips (replacing same-name clips and reporting it), keeps `asset` copyright/author/licence fields (`copyright`, `extras`, `extensions`), refuses skeletons stretched unevenly above their joints, prints the `stride` line also for legless figures, and runs `orc model` with movement checks on the output. A `FILE.glb` **without a skeleton** gets one: its lines have `points` in metres, as in `orc make`, `fn still` says how tall it is and which way it faces in the file, and its skin weights are worked out from its shape. Without `models/NAME.blood` it only draws `.orc/see/points-NAME.png`, the model over a grid to read the points from (verdict FAIL: nothing has moved yet). See "A still file" in `engine/docs/models.md`. Needs `clang` 16+. Never run in a stranger's game.

### `orc model FILE.glb [--clip NAME | --quick] [--out SHEET.png] [--json]`
Measures a `.glb` model or skeleton figure (metres, facing, triangles, holes, normals, textures) and renders an 8-view + 4-silhouette sheet into `.orc/see/`. For figures, also prints clip names, joints, foot speed (`pace`), `stay` / `stay_between` timestamps, footstep times, a 12-frame clip sheet, and movement `LOOK` hints (foot or hand that slides or slips, foot that hangs or goes into the ground, skin stretched, squeezed, folded or too coarse, jump or jolt where a round begins anew).
- `orc model --measure FILE1.glb FILE2.glb --json`: fast geometry-only check (no render, no skeleton files).

### `orc bones FILE.glb [--clip NAME | --quick] [--holds "THING.glb on JOINT at X,Y,Z .."] [--allow-speed "..."] [--plant "..."] [--grip "..."] [--tall 1.8] [--out STRIP.png] [--json]`
Judges how a figure that is built like a person moves, every clip at 60 moments a second, the worst first with clip, second, joint, amount and what to change: joints beyond what people can do, too fast, or turning over at once; a hand, forearm, shin, weapon or shield that goes into the own body, and how deep, and a sword that goes through the shield; and of a blow where its point is fastest, whether that is ahead and within reach, whether the edge leads, whether hips and chest drive the arm in that order, and whether both feet carry it. Exit code 1 if anything is wrong, 2 when it isn't a person (hands, feet and head are found by the names of their joints). Run it after every change to a blow. The strip in `.orc/see/` shows skeleton and volumes from the right and from ahead, red where something is wrong.
- Gold paths show the last tenth of a second of each hand and weapon point. Compare peak angular jerk per clip to `stop_from_limit` in `--json`, a stop from that joint's speed limit in one sample. For an exceptional spin, `--allow-speed "Spin on hips up to 980 because the dancer turns on ice"` records the speed and reason. Other joints, clips and faults still count.
- Check a foot against its print with `--plant "Step on leg.L.foot from 0.2 to 0.5"` or two wrists against a shaft with `--grip "Chop on haft from 0 to 1 with hand.L at 0,0,0 and hand.R at 0,-0.3,0"`. Give seconds and metres. This checks the clip alone, with room for a hundredth of the figure's height.
- **Say what it carries,** or a weapon that goes through the chest stays unseen: a figure of `orc make` in its own file, `holds: [carve.Carry { model: "sword", on: "arm.R.hand", at: (0.03, -0.07, -0.03), edge: (0.0, -1.0, 0.0), clips: ["Cut"] }]` in `carve.Figure`, with the very numbers of the game's `p.held`; any other file with `--holds "sword.glb on arm.R.hand at 0.03,-0.07,-0.03 edge 0,-1,0 in Cut"`; a weapon that is a part of the figure with `--holds "on haft edge 0,-1,0"`.

### `orc open [--no-browser | --window]`
Serves the game in the built-in WebGPU browser runner and rebuilds live on file save (`Ctrl+C` stops it). Do not run `orc open` yourself and leave it hanging — give the exact `orc open /full/path/to/game` line as the last line of your answer to the user.
- **The game can't start in the person's browser:** the page asks for the graphics card again for about five seconds, says what it found, and tries once more after two minutes; `orc open` prints the reason. `orc open --window` opens the game in a Chrome window of orc's own, with WebGPU switched on where Chrome holds it back (often on Linux). It has its own profile, reaches only this computer and leaves the person's browser alone. Chrome calls that switch one for one's own development: **ask the person first**, and never change their browser's settings.
- **Live-page browser diagnostics:** `window.orcSound.stats()` returns `{ requested, started, droppedLate, unavailable, preloaded, byName, recentDrops }`; `window.orcTook` exposes `{ between, work }` (milliseconds since the previous picture, and milliseconds until the card reported it done; set on non-paused visible frames, with `?level=` too; for looking, may change); `window.orcStats()` returns a detached performance and memory snapshot (`fps`, `between`, `work`, `stepMs`, `drawMs`, `passes`, `draws`, `instances`, `triangles`, `lights`, and `memory` with `textureBytes`, `screenBytes`, `bufferBytes`, `wasmBytes`, `waitingBytes`, `peakWaitingBytes`, and `heaviestModels`); `?stats` shows a non-interactive top-right overlay updated at most every 250 ms. Out-of-memory stops (WASM heap exhaustion or `GPUOutOfMemoryError`) show a plain player message with a clickable lower-quality link (or close-other-tabs advice on `low`), while `orc play`/`orc see`/`orc check` report live memory bytes and the heaviest loaded `.glb` model.

### `orc serve [--players 2] [--seats 16] [--delay MS] [--jitter MS] [--loss PERCENT] [--port N] [--no-browser] [--seconds N] [--json]`
For a game that others play in (`fn online`, `engine/net/README.md`): builds `server/main.blood` as a program of this computer, starts it on 127.0.0.1 and opens a window for each player, side by side. Like `orc open` it is for a person and stays until `Ctrl+C`; for a look of your own take `--no-browser --seconds 20 --json`. `--delay`, `--jitter` and `--loss` make the line that bad, one way. `window.orcWire()` in a page returns `{ kind, state, sent, got, left, tries, numbers }`. Runs the game's server as a program: never in a stranger's game.

### `orc publish [--out FOLDER] [--one-file [--out FILE.html]] [--json]`
Runs full `orc check`, bundles the game + built-in WebGPU browser runner + `licences.html` into `publish/` (or a single double-clickable `publish.html` with `--one-file`), and smoke-opens it once. Puts nothing online. The folder report shows the packed size before the first picture (`startup.bytes`) and the whole folder (`bytes`). With `--one-file`, the page downloads in full, text output lists the largest five embedded files (`input -> embedded`, compression, observed usage), and `--json` includes the full `assets` and `summary` (raw `inputBytes`, `compressedBytes`, `embeddedBytes`, compression `gzip` or `none`, and observed usage `startup`, `replay`, `both`, or `unknown`).
- Requires a `CREDITS.md` line for every file (or folder) under `assets/`:
  ```text
  - assets/ship.glb: Author Name, Source URL or "made here", MIT
  ```

### `orc upgrade [--yes [--keep]] [--anyway] [--back] [--json]`
Updates a game's vendored `engine/`, pinned Blood version, and `AGENTS.md` from the local `orc-blood` checkout (run `git -C orc-blood pull` first). Without `--yes`, previews changes and breaking notes from `CHANGELOG.md`. With `--yes`, upgrades, runs `orc check`, and automatically rolls back on failure (use `--keep` to fix breaking changes in `game/`).

### `orc blood guide|show|map ...`
Read-only access to Blood's built-in docs and live symbol tables inside a game folder (`orc blood guide list`, `orc blood guide std`, `orc blood map --sig 'kit.*'`, `orc blood show NAME`).
