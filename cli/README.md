# orc

The one command of ORC BLOOD. It is written in Node, without packages. It brings what it works with itself: Blood, clang and the linker, and Playwright with Chrome's build without a window, which draws in software.

```sh
node cli/orc.mjs doctor --install    # once: 480 MB to fetch, about 1 GB on the disk after the first game (Windows: 950 MB and 1.2 GB)
npm install -g ./cli                # once, if you like: then it is just `orc`; keep this folder
orc help
```

Every command answers in short text, or in JSON with `--json`. The exit code is 0 for pass, 1 for fail, and 2 when nothing was judged. Each problem says what is wrong, where, and what to do.

| Where | What |
|---|---|
| `lib/visit.mjs` | Opens a published folder like somebody who has never been there |
| `lib/version.mjs`, `lib/upgrade.mjs` | Which engine this is, and how a game gets to it |
| `lib/cache.mjs` | Keeps what Blood keeps below a limit, also while others build |
| `lib/talk.mjs`, `lib/voices.mjs`, `lib/door.mjs`, `lib/cards.mjs`, `lib/gateways.mjs`, `lib/purse.mjs` | A real voice for people who talk: the command, what is missing for it, the one door to it, cards, gateways, and the keys and the money |
| `lib/open.mjs` | Serves a game for a person's own browser, and builds again when a file changes |
| `lib/room.mjs` | How many plays and browsers go on at once: as many as fit into the memory that is free |
| `lib/builds.mjs`, `lib/known.mjs` | What one folder built or checked is known in all others: finished modules, and the steps of a check that passed, each under one sum of all that it depends on |
| `lib/marks.mjs`, `web/diary.js`, `web/marks.js` | `orc marks`: what somebody kept with F8 while they played, and the page's side of it |
| `lib/pose.mjs`, `lib/takes.mjs`, `studio/` | `orc pose`: takes what figures do out of a play or a clip as numbers, and a small page of its own draws them from all sides |
| `lib/pose-film.mjs`, `studio/film.js` | `orc pose --film`: a figure beside a film of somebody else, each moment beside the same moment |
| `lib/pose-page.mjs` | `orc pose --open`: the page that stays, with all plays and movements to choose from, and everything taken anew when it changes |
| `lib/against.mjs`, `lib/company.mjs`, `lib/hitches.mjs` | `orc speed --against` and `--passes`, and why pictures of a walk came late: two versions in turns by the card's own clock, who else used the computer meanwhile, and the causes |
| `lib/fall.mjs`, `lib/sources.mjs`, `lib/wasm-code.mjs` | Where a play fell: the line, the functions on the way there, and what each was called with |
| `lib/agree.mjs` | Whether the engine in a game and this page say the same about pictures |
| `lib/compare-games.mjs`, `lib/versions.mjs`, `lib/looks.mjs`, `lib/movements.mjs` | `orc compare`: two versions out of folders or git, what their pictures are like in numbers, and how their figures move |
| `lib/trace.mjs`, `studio/making.js`, `lib/leading.mjs`, `lib/mended.mjs` | `orc trace`: what each part of a pose's making did, which recordings lead a body and why a foot was let go, what the game says about its choices, and with `--line` what each message of a server changed |
| `lib/bones.mjs`, `lib/bones-picture.mjs` | `orc bones`: gives a figure and what it carries to the judge in `figure/judge.blood`, and draws the strip of what that saw |
| `viewer/` | The two games that show a model or a figure for `orc model`, and answer for `orc bones` |
| `CONTRACT.md` | What a game exports so that this command, the browser runner, or any other host can run it |
| `orc.mjs`, `lib/` | The commands |
| `web/` | The built-in WebGPU browser runner, which plays the drawing command stream. `game.js` and `play.js` run in Node too |
| `tests/` | `npm test --prefix cli`; `tests/fresh.sh` tries everything on a bare Linux; `tests/engines/` checks `cli/web/` in optional Firefox and WebKit on Linux |

Everything it brings, and everything it keeps, lies in one folder: `~/.local/share/orc-blood`, on Windows `%LOCALAPPDATA%\orc-blood`, or what `ORC_HOME` names. Each part is one file from its maker, pinned by SHA-256 in `lib/tools.mjs`. To be rid of it, delete that folder.

Optional browser-host checks in Firefox and WebKit (Safari's engine) on Linux x86-64 stay off until asked: `orc doctor --install --engines` fetches both into `ORC_HOME` as external tools (236 MB download; never packed into this repo or any game), and `npm run test:engines --prefix cli` (or `node cli/tests/engines/run.mjs --part touch`) checks start, input, touch, sound, saves and layout without a window or a graphics card. Neither headless Linux build exposes WebGPU without a graphics card, so drawing is not checked there and `start` verifies the player's clear no-WebGPU screen. On rolling Linux distributions whose system `libicu` or `libxml2` is newer than Ubuntu 24.04, point `ORC_WEBKIT_LIBS` (or `$ORC_HOME/webkit-libs`) at a folder holding the libraries WebKit asks for.

What Blood keeps of its builds there, 80 to 330 MB for each folder it works in, stays below 5 GB: after a build, `orc` removes first what belongs to deleted folders and then what was not used for longest. `ORC_CACHE_GB` sets another limit in GB, or `off`; one line in `~/.config/orc-blood/cache-gb` does the same for all your shells. Only what `orc` had made ever goes: Blood used without it keeps its cache elsewhere, and is left alone also if it works in this one. `orc doctor` says how much it is and what could go; `orc doctor --clean` removes that at once. Whatever goes comes back with the next build of its game, which is slower that once.

A finished module lies in `builds/` there, under one sum of all that it is made from. So the same files in another folder or worktree, and a change that was taken back, need neither Blood nor the linker. Of several commands that ask for the same module at the same time one builds it and the others wait. 500 MB are kept, and what was not taken for longest goes first. Beside them lie the versions of `orc compare` (400 MB, the last two in any case), its pictures (250 MB), and the browser's own shaders (96 MB for each page that is open at the same time). `ORC_BUILDS` names another folder for them, so that several `ORC_HOME`s on one computer share it. `orc publish` always builds anew.

Commands that only look or try (`see`, `play`, `sense`, `sound`, `marks`, `model`, `bones`) take a quick build as long as the full one isn't there. The linker optimizes the full one once more over all its parts, which after each changed line is most of the work. Without that a large game is built in 3 seconds instead of 20. It plays the same to the bit, a fifth slower. `check`, `open`, `serve`, `speed` and `publish` use the full one.

Linux on x86-64, Macs with Apple silicon, and Windows on x86-64.

On Windows `orc make`, `orc move` and a game's own unit tests need two things that `orc` doesn't bring: clang 16 or newer (`winget install LLVM.LLVM`) and "Desktop development with C++" from Visual Studio's installer. All else works without them. `lib/move.mjs` says what is different there with files that several programs use, and `tests/windows.mjs` what a test has to do differently.
