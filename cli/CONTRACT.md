# What a game exports

Any host that speaks this contract — today the built-in WebGPU browser runner, `orc see`, `orc play` and `orc check` — can run any game that exports these functions. Contract version **1**. This file is the one place where it is written down. A native desktop or other host (none ships in `orc` yet) is meant to run the same games without changing game code by calling these exports and playing the same drawing command stream and WGSL shaders.

**The game never sees a clock.** The host calls `orc_step` sixty times for each second of game time, and drawing changes nothing. So the same seed and the same input give the same numbers and the same picture.

For the built-in browser runner and `orc`, a game builds to one WebAssembly module without imports:

```sh
blood build game --release --emit cdylib --target wasm32-unknown-unknown -o game.wasm    # orc does this for you
```

Blood drops the `@export`s of a fetched package, so they stand in a small entry file in the game's own package, `game/web.blood`. `orc new` brings it.

## Optional compute and indirect drawing

Games with `Game.clusters()` or `Game.waters()` can also send these little-endian word commands using the same lengths and object numbers as `render.Commands`.

| Code | Words after the length | Where |
|---|---|---|
| 32 | object, shader, bindings in order | Make a compute pipeline and one group outside a pass. Entry point `cs`, layout from WGSL. A binding is a whole buffer, or a texture view with bit 31 set on its number. Free this object before the resources it uses. |
| 33 | object, x, y, z | Run that many workgroups in their own timed compute pass outside render passes. Finish writes before later reads. |
| 34 | argument buffer, byte offset | Inside a render pass, issue one indexed indirect draw. Read five aligned words (indices, copies, first index, signed base vertex, zero). The buffer needs usage 0x100. |

The software browser runs the same commands. A host missing one must refuse the stream. A native host can use Vulkan draw-indexed-indirect or D3D12 ExecuteIndirect, with storage-to-indirect and storage-to-vertex barriers. Neither multi-draw nor nonzero first instance is needed. The draw count includes indirect calls. `indirect` counts these separately when present. Instance and triangle totals and item rankings count direct submissions only, avoiding synchronous card reads. With `speed --prices --whole`, `computeMs` is the median sum of compute pass timestamps in the accepted controls when present.

## How the calls work

- `h` is the game: a `std.hot` box, `u64` in Blood and `BigInt` in JavaScript.
- A slice is two arguments: where it begins and how many items it has.
- A function with `out` returns the full length. If that is more than `out` holds, nothing was written and nothing was used up; the host calls again with more room.
- A trap (overflow, a bad index) ends the game. The tools report the step and the input that led to it.

## Every game has these

| Export | What |
|---|---|
| `orc_abi() -> u32` | `1`, the version of this contract |
| `orc_about(out: [u8]) -> u32` | JSON, see below: the game's name, its actions and what the mouse does |
| `orc_new(seed: u64, level: u32) -> u64` | A new game. `level` is the picture quality: 0 low, 1 medium, 2 high, 3 cinema (high for older kit games) |
| `orc_step(h, held: u32, look_x: f32, look_y: f32, point_x: f32, point_y: f32, wheel: f32)` | One step of 1/60 second |
| `orc_draw(h, width: u32, height: u32, between: f32)` | Writes the commands for one picture. `between`, 0 to 1, is how far the screen is from the last step but one to the last one; the tools always give 1 |
| `orc_commands(h, out: [u8]) -> u32` | The command stream, with the codes of `commands.blood` in the engine's package `render` |
| `orc_clear(h)` | Empties the stream. The host calls it once it has played it, after a picture and also between two files or jobs when what they bring is large |
| `orc_numbers(h, out: [u8]) -> u32` | What the game says about itself, see below |
| `orc_camera(h, out: [f32]) -> u32` | 11 numbers: eye x y z, ahead x y z (length 1), up x y z, the lens up and down in radians, the near distance. The free camera while one is set |
| `orc_problem(h, out: [u8]) -> u32` | Why the game can't go on, in a sentence. Nothing while it can |
| `orc_free(h)` | Ends the game and gives its memory back |

### Actions

```json
{"name": "Three Moons", "mouse": "none", "actions": [{"name": "thrust", "keys": ["Space", "KeyW"]}, {"name": "restart", "keys": ["KeyR"]}]}
```

- Up to 24 actions. Bit `i` of `held` is on while action `i` is held. A tap shorter than a step is held for one step. What is newly pressed the game finds out itself, from the step before.
- `keys` are the browser's `KeyboardEvent.code`, or `Mouse0`, `Mouse1`, `Mouse2` for the mouse's buttons. The page uses the keys, written plays use the names. `ShiftLeft` and `ShiftRight` work directly; by default the page ignores `ControlLeft`, `ControlRight`, `AltLeft`, `AltRight`, `MetaLeft`, `MetaRight` and any key pressed while one is held so browser shortcuts stay intact.
- `"modifiers": true`: lets the page deliver bound `Control*` or `Alt*` keys (and other bound keys pressed while one is held) to the game. Unbound shortcuts (`Ctrl+R`, `Ctrl+L`, `F5`, `F12`) and all `Meta*` combinations stay browser/OS-owned. Avoid binding `Control*` alongside `KeyW`, `KeyT` or `KeyN` because normal browser tabs still close or open tabs on `Ctrl+W`/`Ctrl+T`/`Ctrl+N`. Without the entry nothing changes.
- `mouse`: `none`; `look`, then the page takes the mouse and `look_x`, `look_y` are the radians it turned in this step, right and up; `point`, then `point_x`, `point_y` are where it is, -1 to 1, right and up.
- `"even": true` beside `point`: `point_x` has the same measure as `point_y`, halves of the picture's height, so in a window 16 to 9 it goes from -1.78 to 1.78. Without the entry nothing changes.
- `"touch": true`: one finger is enough for this game. The page then doesn't say on a phone that it needs a keyboard, the first finger is `Mouse0`, and `point_x`, `point_y` are where it is before `Mouse0` counts as held. Other fingers are passed over. Without the entry nothing changes.
- `"thumbs": [1, 2]`: a stick and keys on the screen, for several fingers, while fingers play. The stick is there when an action that uses a direction of the pad has no key here, and appears where a thumb comes down on the lower left. The numbers are the actions that get a key, each once, six at most, the first the largest; a key shows its action's name. With `mouse` `look` a finger beside them turns the view; else it is what it is without the entry. The page then doesn't say on a phone that it needs a keyboard. Without the entry nothing changes.
- `"font": "NAME.ttf"`: the letters for the texts of `orc_words`, a .ttf below `assets/`, named as `orc_want` names files. The page has it before the first picture, or begins with its own letters when it doesn't come. Its own also stand in for signs that the file hasn't. Without the entry nothing changes.
- `"later": true`: some of the game's files may come while one plays. Then `orc_waits` has to be there, and without it the game is refused. Without the entry nothing changes.
- `"saves": "three-moons"`: the game keeps something between two visits, under this name: 1 to 64 small letters, digits and `-`. It then has `orc_save` and `orc_load`, see "Saves". Without the entry nothing is kept, and the page never looks for a save.
- `"link": true` beside `saves`: the player can take their progress along as a link, see "Saves". Without the entry nothing changes, and such a link is passed over.
- `"online": true`: others play in it, over a line to a server. It then has `orc_wire`, `orc_receive` and `orc_send`, see "Others, over a line". Without the entry nothing changes, and the page never looks for a server.
- `"scenes": ["crowd", "boss"]`: optional list of named scenes for looking, measuring and testing. At most 32 unique names, each 1 to 64 printable characters with single spaces inside, no space at either end and no `#`. Without the entry nothing changes.
- `wheel` is in notches, up is positive.
- Starting again is an action of the game, so that a written play can test it.

### Numbers

One `name value` a line, always in the same order:

```
state playing
score 3
ship.x 12.5
```

- The first line is `state`, one of `playing`, `won`, `lost`, `menu`.
- Names are letters, digits, `_` and `.`. Values are numbers with at most four decimals, never with an exponent, or `true`, `false` or one word.
- A number that is infinite or none at all goes to `orc_problem`.

### Pictures

The stream's shaders are WGSL, with the entry points `vs` and `fs`.

## A game may have these

The tools look whether they are there.

| Export | What |
|---|---|
| `orc_auto(h, out: [f32]) -> u32` | What the game's own simple player would do next: 6 numbers, the arguments of `orc_step` in their order. `orc play --auto` hands them to `orc_step` |
| `orc_scene(h, name: [u8])` | Sets up one of the named scenes from `orc_about`. Called once right after `orc_new`, before the first step, picture or file load. A published page ignores `?scene=`, and hosts save nothing while a scene is active (`game.scene` in the browser runner) |
| `orc_free_camera(h, x, y, z, to_x, to_y, to_z, lens: f32)` | Draws from there until it is called with `lens` 0. The lens is in radians, up and down, as in `orc_camera`. Only for looking: it never changes the numbers |
| `orc_took(h, between: f32, work: f32)` | How long pictures really take, told by the page once a picture: milliseconds since the picture before, and milliseconds from handing a picture to the graphics card until it was done (the latest one known, 0 before the first). The game may make its picture cheaper or richer by it, never its numbers. Not told after a pause (a hidden page, or 1500 milliseconds and more between two pictures), and skipped for a named `?level=` except for live cinema with `liveScale` below. Of the tools only `orc play` calls it, in its second run, to see that the numbers stay the same. On a live page, the browser runner also sets `window.orcTook = { between, work }` on every non-paused visible frame (with `?level=` too; for looking, may change) |
| `orc_calm(h, on: u32)` | 1: the player wants less motion, by the button on the page or by their system's own setting; 0: no longer. The page tells it before a picture, when it changed. The picture may leave out what shakes; the numbers never follow it. Of the tools only `orc play` calls it, in its second run, to see that. Without this export the page has no button for it |
| `orc_words(h, out: [u8]) -> u32` | Text and boxes on top of the picture, see below |
| `orc_first_words(h, out: [u8]) -> u32` | Optional. A sample of the next view’s signs, in `orc_words` form. Only `text`, `box` and `icon` lines. Empty means none. It reads the game without advancing a step. The page paints the sample under the loading screen and restores the opening view before taking input. `speed --walk` does the same before measuring, at the requested starting step. Other hosts may ignore it. |
| `orc_draw_stats(h, out: [u8]) -> u32` | JSON of what the last `orc_draw` drew, for `orc see`, `orc speed --prices`, and live `?stats` / `window.orcStats()` (for example `{"lights": {"selected": 4, "total": 5, "rejected": 1, "prioritySelected": 1, "priorityRejected": 0, "cap": 4}, "things": {"total": 5, "seen": 5}, "items": [{"name": "box", "buffers": [1000], "instances": 3, "triangles": 36}]}`). Optional `scale` is the whole percentage of each screen dimension used inside the last picture, from 1 to 100. For static copies, optional `"planted": {"total": 10, "ready": 8}` counts the requested population and how many copies have reached the drawing lists, before culling. Both are whole numbers with `0 <= ready <= total`. The tools check that every copy is ready and at least one indirect draw was submitted once all files have settled. All fields are optional, and reading it never changes the game (`items` lists each placed shape/model/figure and its slot-0 vertex buffers; `orc speed --prices` ranks and covers items by nonzero draws actually submitted across all passes in the frozen command stream). On a live page, `window.orcStats()` returns a detached `{ fps, between, work, stepMs, drawMs, passes, draws, instances, triangles, lights, memory: { textureBytes, screenBytes, bufferBytes, wasmBytes, waitingBytes, peakWaitingBytes, heaviestModels } }` snapshot (`waitingBytes` is `max(command bytes, retained job-result bytes)` sampled immediately before `draw()` at panel cadence when `?stats` is active or live on demand; `peakWaitingBytes` is the largest `Host.run` hand-over); adding `?stats` to the URL shows a non-interactive top-right overlay updated at most every 250 ms |
| `orc_inspect(h, mode: u32, out: [u8]) -> u32` | Opt-in read-only scene snapshot for `orc see --inspect` and `--debug`. `mode` 1 arms capture for the next `orc_draw` (recording placed camera, flags, things including held items, animated actors, ranked lights with exact shadow slots, optional `debug_solids`, top triangle contributors, and under `look` the light and air as the game set them, for `orc see --match`: `sun`, `sunColor`, `sky`, `horizon` (colours as RRGGBBAA), `shade`, `vivid`, `exposure`, `clouds`, `stars`, `haze`, `mist`, `painted`); `mode` 2 reads the captured JSON without changing the game or GPU state; `mode` 0 disarms capture and clears the cached JSON |
| `orc_senses(h, out: [u8]) -> u32` | JSON of what the game's things say of themselves, for `orc sense`: `{"me": [x, y, z], "yaw": 0, "things": [{"name": "cellar door", "at": [x, y, z], "high": 2, "state": "closed", "secret": false, "can": [{"verb": "open", "action": 7, "reach": 1.5, "lacks": ""}]}]}`. `me` and `yaw` are who plays, and may be missing together: then the camera counts. `at` is a thing's foot, `high` its height in metres, `action` a number of `orc_about`, and `lacks` says what is missing while it can't be done, as a noun: `a key`. `secret` is what the player isn't to know. Two more are optional, and absent means unknown, not false: `near` in a verb, true or false, whether it could be done from here: in reach, before the player, nothing in between and no menu open; and `meant`, true on at most one thing: the key acts on it now. With `wrong`, a sentence, the game says that something in it is no good. Only tools ask, never a step or a picture, and it may not change the game |
| `orc_want(h, i: u32, out: [u8]) -> u32` | The path of the `i`-th file it needs, below `assets/`; nothing when there are no more. A path that begins with `engine/` is one of the engine's own files: `engine/surfaces/NAME.glb` is a picture of a surface that comes with the package `plain`. It may ask at any time, also for one more after it gave nothing. The page holds the first step and the first picture back until all it asks for at once has been answered and its jobs are done. When nothing at all arrives for 20 seconds, it begins with what is there. A path may be asked for again under a new number to restore textures |
| `orc_file(h, i: u32, ok: u32, bytes: [u8])` | That file. `ok` is 0 when it didn't come. In the tools it comes before the next step |
| `orc_spare(h, out: [u8]) -> u32` | Optional JSON array of model and figure file names the picture at this step does not use (paths as for `orc_want`). For suggestions in `orc check` only. Reading it never changes the game |
| `orc_waits(h) -> u32` | How many files the last `orc_draw` lacked that may come later; that picture has no commands that draw. As long as it isn't 0, the page makes no step, keeps the picture before, draws again at every turn and says "Loading" after a moment. After 20 seconds in which nothing at all arrives it stops the game with a sentence. The tools bring every file before the next step and draw such a picture again, so nothing of it is ever seen in a play or by `orc see` |
| `orc_job(h, out: [u8]) -> u32` | Work for another thread, one job at a time; nothing when there is none |
| `orc_run_job(job: [u8], out: [u8]) -> u32` | Does it. Called in an instance that knows nothing of the game |
| `orc_job_done(h, result: [u8])` | Its result. In the tools: at once, in order, before the next step |
| `orc_batch(h, index: u32, out: [u8]) -> u32` | Optional. While loading, the host may take large uploads as complete streams. Starting at index 0, their bytes in order must equal `orc_commands` exactly. No pass may cross a boundary. Give the length even if the room is too small, and zero after the last batch. Up to 4096 nonempty batches. All stay unchanged until the one `orc_clear` for the whole set. |
| `orc_command_slice(h, offset: u32, out: [u8]) -> u32` | Optional. Starting at byte `offset` of `orc_commands`, copy as much as fits and return the number **copied**. Give zero at or past the end. Until `orc_clear` the bytes stay the same. A slice may end inside a command. Join the slices before reading the stream. |
| `orc_sounds(out: [u8]) -> u32` | The sounds there are, see below. Needs no running game |
| `orc_sound(i: u32, out: [f32]) -> u32` | The samples of the `i`-th one, a minute at most. Needs no running game: the page calls it in a worker of its own |
| `orc_heard(h, out: [u8]) -> u32` | What the last step asked to be heard. It stays until the next step, and reading it changes nothing |
| `orc_save(h, out: [u8]) -> u32` | What is to be there again at the next visit, see below. Nothing when there is nothing to keep. Reading it changes nothing |
| `orc_load(h, bytes: [u8]) -> u32` | The same back, once, before the first step. 1: taken. 0: refused, and then the host goes on with a new game that hears nothing of it |
| `orc_asks(h, out: [u8]) -> u32` | What the game wants from outside, see "Words from outside". Nothing when it wants nothing. Reading it changes nothing |
| `orc_tell(h, text: [u8])` | Words from outside, between two steps. They are an input of the step that follows |
| `orc_wire(h, how: u32, delay: f32, jitter: f32, loss: f32)` | The line of a game for many, between two steps, when it changes. 0: there is no server, and the game makes all of it itself, as if behind a line with this delay and jitter one way, in milliseconds, and so much lost, 0 to 1. 1: a server is there, and nothing was said yet. 2: the line is broken |
| `orc_receive(h, bytes: [u8])` | One message from the server, between two steps. It is an input of the step that follows |
| `orc_send(h, out: [u8]) -> u32` | The message to the server after the last step, or nothing. It stays until the next step, and reading it changes nothing |

A game has all three for sound or none of them. One without is silent. It has both for saves or neither, and both for words from outside. It has all three for a line or none.

### Opening in parts

A game may give all five exports below. The ordinary `orc_new` must still work alone. Both ways must give the same game, files, order of shapes and picture.

1. `orc_open_plan(level: u32, out: [u8]) -> u32` gives nothing for the ordinary start, or JSON such as `{"parts":2,"files":["tree.glb"]}`. Give 1 to 256 independent parts. The optional files are early requests below `assets/`. Give only files wanted before play. They still come through `orc_want` and `orc_file`.
2. `orc_open_part(level: u32, part: u32) -> u64` builds part 0 through `parts - 1` in any order, each in an instance that knows nothing of the game. Its number belongs to that instance.
3. `orc_open_read(number: u64, commands: u32, out: [u8]) -> u32` gives a description when `commands` is 0, then a complete stream of uploads when 1. The usual size rule applies. The worker frees the part once the uploads fit.
4. `orc_open_new(seed: u64, level: u32) -> u64` starts while the workers run. The host takes the initial commands and clears them so the driver can compile the pipelines.
5. `orc_open_join(h: u64, heads: [u8])` receives the descriptions in part order, each preceded by its length as a little-endian u32. The host sends the resulting commands and the parts' uploads in order before delivering files. Only the game reads the descriptions.

Optionally give `orc_open_bake(bytes: [u8]) -> u64` and list a subset of `files` under `bake`. A worker may prepare such a file during the opening. Its number is read with `orc_open_read` as above, with an empty upload stream. The host passes the description to `orc_file` with `ok = 2` only for these results. Always accept the original file with `ok = 1` as well. A file that never came still has `ok = 0`.

### Sound

`orc_sounds` gives JSON, in the order of `orc_sound`: `[{"name": "pass", "loops": false, "vary": 0}]`. A name begins with a small letter and has only small letters, digits, `_` and `-`; each comes once. `vary` is how far the pitch may differ from one time to the next, 0.03 for three hundredths. One that comes from a file has `"file": "rain.wav"`, too: a .wav or .mp3 below `assets/`, named as `orc_want` names files. The host fetches it once the game stands and reads it itself, and `orc_sound` gives nothing for it. A loop from a file may have `"from": 0.12, "long": 55.38`: only that part goes round, both in seconds, `long` 0.2 at least, and the file has a tenth of a second more of the same before and behind it. A sound that must be ready from the first moment may have `"preload": true`: the page fetches and reads it behind the loading page before the game begins, instead of waiting for the first sound. A sound may name its mixer channel with `"channel"`: `"sfx"` (the default when left out), `"music"`, `"dialogue"` or `"ambient"`. A one-shot sound can also give its `priority`, a whole number from 0 (the default) to 255. `orc publish` wants a line in the game's CREDITS.md for each sound, model, picture and font in `assets/`. The samples are 32-bit numbers from -1 to 1, 48,000 a second or as many as `"rate"` says (8000 to 48000, not for a file), one channel. With fewer the host takes away what lies above four tenths of them, for a browser would play a mirror picture there. A loop has to go on at its beginning without a seam. After the sounds there may be some `{"name": "hit", "wrong": "loop"}`: what the game's `about` asks of a sound and can't be, `loop` (one that goes on made into one that sounds once, or the other way), `own` (one of the game's own retuned), `like` (built on one of the game's own), `preload` (`about` asks to preload a sound that isn't there), `channel` (`about` puts a sound on a channel that isn't there), or `priority` (no one-shot sound of that name). The page passes them over, `orc sound` and `orc check` tell them.

`orc_heard` gives one thing a line. The host reads it after every step:

```
play NAME LOUD PITCH                once
play NAME LOUD PITCH X Y Z REACH    at a place in the world, and how far it is heard, in metres, 1 or more
hold NAME LOUD PITCH                a loop; it fades out after a step that doesn't hold it. A place may follow, too
note NAME LOUD PITCH                like play, for music and for many little ones: each is heard, see below. A place may follow, too
hush WHO                            end earlier play sounds with this number, a whole number from 0 to 4294967295
mix CHANNEL LOUD                    loudness for sfx, music, dialogue or ambient in this step (0 to 1; 1 when left out)
muffle CHANNEL HZ                   low-pass cutoff for that channel in Hz (200 to 20000; 20000 when left out)
wrong NAME WHY                      number: one of its numbers is infinite or none (NAME is mix.CHANNEL for a bad mix);
                                    play: a loop was played; hold: one that sounds once was held; none: there is no such
                                    sound; many: it was one more than a step may ask for; note: a loop was played as a
                                    note; extra: `late` or `long` for a loop, or `who` for a note
```

Behind its numbers a `play`, `note` or `hold` may say more, each as `word=number`, in any order. Without one nothing is different, and the host builds nothing for it:

| | |
|---|---|
| `side=` | -1 left to 1 right, added to the side its place gives it |
| `below=` `above=` | Hz, 20 to 20000: only what lies below, or above, gets through (12 dB an octave). With a place the lower of `below` and what distance leaves counts |
| `ring=` `narrow=` | A resonance: a peak of 18 dB at so many Hz (20 to 20000), and its Q, 0.5 to 30 (6 when left out) |
| `in=` `out=` | Seconds, 0 to 10, of a fade at the beginning, and at the end or once a loop isn't held any more |
| `late=` | Not for a loop: seconds after the step's beginning, 0 to 0.1 |
| `long=` | Not for a loop: seconds until it fades away, 0.01 to 60 |
| `who=` | A whole number from 0 to 4294967295. Tells loops apart regardless of order and marks `play` sounds that `hush` can end |

- What is held may change all of these from step to step, and the host glides there within some hundredths of a second, never in a jump.
- A `note` is not merged with others of its name, its pitch is exactly the one it says (`vary` is for `play`), and it keeps the game's time: the host starts it 0.025 s after its step should have been, so pictures that take none, one or two steps leave a beat even. At most 32 notes are heard at once, counted apart from the 24; the faintest goes first. One whose samples aren't there yet is left out.

- `LOUD` is 0 to 1, `PITCH` 0.1 to 4, 1 as made.
- `muffle` takes the last cutoff for each channel in a step. Omit it to open the channel. It takes no place among the 64 sounds, does not wake audio and does not count in `sound.NAME`. The kit clamps the cutoff and reports a non-finite value as `wrong muffle.CHANNEL number`. Both live and in a film the cutoff follows its target with a time constant of 0.05 seconds, up to 0.49 times the sample rate.
- `mix` holds for the step that writes it (last line for a channel in a step counts, and a step without one means 1), so restarting a game leaves no channel turned down. A `mix` line alone does not count in `sound.NAME` and does not wake or mute sound.
- The page passes over a name that doesn't exist and a `wrong` line. The tools call both a fault, and a line that hasn't this form.
- `hush` fades out every earlier `play` with that `who`, including sounds still loading or waiting to begin. Within a step it cancels matching plays before it. A later play starts as usual. It leaves notes, loops and sounds without a number alone. It takes no voice and does not wake audio.
- The same name and owner played twice in a step are heard once, the louder one. At most 24 one-shot sounds are heard at once. Keep `dialogue` ahead of every other channel, then higher priority ahead of lower, then louder ahead of fainter. Priority counts only above 0.02 loudness after distance falloff. On a tie the oldest goes first. A new sound that finds no place isn't started and counts as dropped in `window.orcSound.stats()`. Loops don't count toward the 24. Notes have separate places and ignore this priority.
- While any `dialogue` voice (one-shot or held) is audible (`level * dialogue_mix > 0.02`), the host smoothly ducks `music` and `ambient`, and brings them back up once no audible `dialogue` remains. Live playback and offline film mixing (`orc see --film --sound`) apply the same channels, priority and ducking.
- Where the browser knows `navigator.audioSession` (an iPhone), the host says `playback` while a game that asked for a sound is on, visible and not muted, so the phone's silent switch leaves it alone. The host says when sound may begin: after the first key or click, never in a hidden page, and not while it is muted. Once the game has asked for a sound, M mutes and unmutes, and the page remembers it. In a game that has `KeyM` in one of its actions, M is the game's, and there is no other way to mute it. Nothing of that comes back to the game. On a live page, `window.orcSound.stats()` counts how many sounds were asked for, started, dropped as late or unavailable.
- In plays, `sound.NAME` is how often the game asked to begin a sound so far, after combining duplicates in a step counting each note, and each new loop start: it follows `orc_heard`, never the browser's sound device, so plays stay the same on every computer. So no number of the game may begin with `sound.`.

### Saves

UTF-8, at most 200 KiB. The kit writes and reads it (`kit/save.blood`): a head, one `name value` a line, and how many there were:

```
orc-save 1 2
level 3
best 12.5
end 2
```

- `1` is this form and `2` the version in the game's `.saves("three-moons", 2)`. The kit refuses what is cut off, has another form, comes from a newer version or has a name twice.
- `wrong NAME WHY` in place of all that: the game's progress can't be kept as it is. `number`: that number is infinite or none; `name`: a name with other signs than letters, digits, `_` and `.`; `twice`; `many`: more than 4096; `sign`: a text with a line end or a sign that can't be seen; `large`; `about`: `about` has no `.saves`. The host keeps the older save, and the game goes on.
- **A save is never to be trusted.** Whatever it is, the host begins a game: `orc_load` may answer 0 or end in a trap, and then it takes a new instance and never gives it that save.
- The browser runner keeps it in the player's browser (`localStorage`): it looks once a second, and when the page is hidden or left, and writes when something changed. There are two copies, `orc save three-moons a` and `b`, written by turns, each with a number that goes up and a check sum in its first line (`orc-kept 1 NUMBER CRC32`), so a writing that breaks leaves the one before. A copy that isn't whole is passed over. One without that line under `orc save three-moons`, from an `orc` before there were two, is read as it is. A page from such an older `orc` doesn't know the two copies. Nothing is written for a game that gives nothing, and the older save stays. What was refused lies under `orc save three-moons refused`, the last one only. So does a save that ended the game within its first ten seconds, or held the page for ever in its first picture or step, twice in a row.
- Of several tabs with the same game only one goes on keeping: as soon as another has written, a page stops, says so and offers to go on from there.
- With `"link": true` Controls has a button that copies the player's progress as a link: the page's address and `#save=` with the save's name and the save, packed with gzip, in base64url, 30,000 signs at most. What stands behind a `#` goes to no server. Whoever opens it is asked whether to look at it (nothing is kept meanwhile), to take it over (their own lies under `orc save three-moons before`, and Controls brings it back), or to play their own game. **It may be written by a stranger:** the page limits what it unpacks to, tries it in a game of its own first, and takes it out of the address before that. `orc_load` has the last word, as with any save.
- `?seed=` begins that game from its beginning: nothing is read and nothing written. The tools never read or write one, so plays stay the same.

### Words from outside

For people in a game who talk (`kit/talk.blood`). The game never reaches out itself. After each step the host reads `orc_asks`, one question a line, 16 at most:

```json
{"who": "baker", "id": 3, "moment": "bread", "said": "Any bread left?", "line": "One loaf.", "knows": ["paid"]}
```

- `who`, `moment` and each of `knows` are names: 1 to 64 letters, digits, `_` and `.`. `id` is the number of the question. `said` is what the player said, `line` what the person says without a voice.
- The same line means the same question: the host asks it once. When it is gone, nobody waits for its answer any more, and what still comes reaches nobody. When it still stands there after its answer, the game began anew in that step, and it is asked once more.
- An answer goes in just before a step, once, with 600 letters at most: `orc_tell` with `answer WHO ID WORDS`, on one line. Without words there is nothing to say, and the game takes its own line. The game trusts none of it, and passes over what is late or not meant for it. In the kit the two are `kit.Game.asks` and `kit.Game.told`; `told()` of the page's own game object is something else, the numbers that plays read.
- `"free": true` stands in a question that the player typed. `line` is then what the person says when no answer comes, and no answer to it.
- **Before every step** the host tells `hears on`, `hears typing` or `hears off`: whether somebody is there who can answer what is typed, and whether the player is typing just now. Behind it, for the same step, may come `typed WHO WORDS`, one line of 200 signs at most, and `left WHO`, when the player left the line with Escape or its cross. A game begins without anybody who hears.
- The numbers of a person's questions only grow. A smaller one means that the game began anew, and nobody remembers the talk before.
- `wrong WHY` never comes to the host: the kit makes a sentence of it for `orc_problem`.
- Who answers is the host's affair. The tools have a pretended voice, which answers 60 steps after the question with the game's own line and "(pretended)", so a play is the same every time. `voice silent` in a play lets nobody answer, and `tell answer WHO ID WORDS` is then an answer of its own; `voice none` is as on a published page. `type WHO WORDS` and `leave WHO` are the player's; the pretended voice says that it can't answer what was typed. On a published page nobody speaks, and each question gets an answer without words at once.
- Under `orc open` a real voice may answer. The page then sends `who`, `moment`, `said`, `knows`, a random name for this talk and the question's `id` to `orc-talk` on the same address, with the token of this run in the head `x-orc-talk`; `unsaid` is the `id` of the question before, when the player walked away from it, for its answer may have come and was never heard. It gets `{"text": ".."}` or `{"why": ".."}`. Key, model, cards and limits stay in `orc`: `line` isn't sent, and nothing else that comes is read. The page waits 8.5 seconds, the server part ends after 7.5.

### Others, over a line

For a game that says `"online": true`. What the messages mean is between the game and its server; the engine's package `net` writes and reads them on both sides. The host only carries them.

- A message has 1 to 1100 bytes, both ways. It arrives whole or not at all, perhaps twice, perhaps after a later one. The host never repeats one: the next one says what counts then. So a line that never loses anything, such as a WebSocket, does as well as one that does, and the quicker one is the better one.
- Before each step the host hands over everything that came since the last one, in the order in which it came (`orc_receive`), and a change of the line before that (`orc_wire`). After the step it takes the message that goes out (`orc_send`) and sends it at once, before the picture. One that can't leave within three steps or so is thrown away.
- A game begins alone, without `orc_wire` having been called. `orc_wire` 1 may come at any time, and again after each 2. The host goes on trying to open a broken line, and never tells the game 0 once there was a server.
- **Nothing that comes over the line is to be trusted**, by the game no more than by the server. The game passes over what makes no sense.
- The built-in browser runner opens a WebTransport (datagrams) if the server has one and the browser can, else a WebSocket with binary messages. It reads the server's address from the page itself (`<script type="application/json" id="orc-server">`: `web`, a `ws:` or `wss:` address; `fast`, an `https:` address for WebTransport; `sum`, the SHA-256 of that one's certificate in base64, for a short-lived one that nobody signed), never from the page's own address. At most 64 messages wait for a step; a hidden page makes none, and gets the newest when it is seen again.
- Another host, such as a native one, may carry the same messages as UDP datagrams, one in each.
- The tools have no server. In `orc play` and `orc see` the game is alone, and `wire 80ms jitter 20ms loss 5%` in a play is `orc_wire` 0 with these numbers: so a play on a bad line is the same every time.

### Text, boxes, icons and images

UTF-8, one thing a line, drawn in this order, later ones on top:

```
box CORNER X Y W H ROUND RRGGBBAA
text CORNER X Y SIZE RRGGBBAA the words, to the end of the line
icon CORNER X Y SIZE RRGGBBAA PATH
image CORNER X Y W H FILE [DIM]
field CORNER X Y W SIZE WHO the hint, to the end of the line
tap CORNER X Y W H ACTION what it does, to the end of the line
```

- `CORNER` is `tl t tr l c r bl b br`: top left, top middle, and so on to bottom right.
- All lengths are in hundredths of the picture's shorter side, never in pixels.
- `X` and `Y` go inwards from that corner or edge; from a middle they go right and down. The same point of the box, text, icon or image is put there: `tr` puts its top right corner, `c` its middle.
- `SIZE` is the height of the line or the side of an icon; `W` and `H` are the width and height of a box or image. Colours are sRGB with alpha.
- `PATH` is SVG path data on a 100 x 100 field (`fill-rule="evenodd"`): only the letters `MLHVCSQTAZ` (upper or lower), digits, space, comma, point and minus, at most 1,500 signs. Other signs are refused (`kit.Words.icon` leaves them out and reports a problem).
- `FILE` is an image below `assets/` matching `[a-z0-9_/-]+\.(webp|jpg|png)`, with an optional `DIM` from `0` to `1` (`1` full, omitted means `1`, e.g. `0.35` to darken and desaturate unavailable skills). The page draws it as a reused `<img>` (`alt=""`), leaves a missing or unreadable file blank after noting it once, and serves it from inside the page in a one-file build.
- `field` is a line to type into for `WHO`, a person who talks. The page lays its own over the picture, `SIZE` times 2 high and at least 44 pixels, with letters of 16 pixels at least and a cross at its end; beside the words stands "AI answers" when that is so. It is there only while somebody hears, whatever the game writes, and always whole on the picture, at least 240 pixels wide. The hint has 60 signs at most. The first one counts. None of its keys reaches the game. While it has the keys all that is fixed to the bottom keeps above a phone's keyboard.
- `tap` makes a place a button for the action with this number, 0 to 31 as in `orc_about`. A click or a finger there is a press of that action. It shows nothing; the words are for those who have the screen read to them.
- The page sets texts as plain text, icons as an SVG `<path>` via `createElementNS`, and images as `<img>`, never as HTML. Older hosts that do not know `icon`, `image`, `field` or `tap` lines refuse them in `orc_words`.

### On a phone, and after a fall

The built-in browser runner sees to this by itself, and a game isn't told of it:

- The picture has the size of its place on the page. It goes on behind a notch and the home bar, and words at an edge move in by as much; words fixed to a middle stay over the same point of the picture. In a game with `mouse` `point` or with `touch` the whole picture lies clear of them, so `point_x`, `point_y` and the words keep one measure.
- A browser that has WebGPU and gives no graphics card is asked again for about five seconds before `orc_new` is called at all. Then the page says what it found, and loads itself once more after two minutes.
- When the graphics card is lost, or the game ends in a trap or a problem after its first step, a published page calls `orc_new` again and gives the new game its save (`orc_load`), at most twice in a row; a minute of play clears the count. Without a save the game begins at its beginning. Then, or when the save itself is to blame, the page says that the game stopped. Under `orc open` it says so at once.
- When a model, a font, a sound of the beginning or the game itself is gone (404 or 410) and the page that is now at the address names other files than this one, the page is loaded again, once for each upload. In the middle of play only when the game has a save that was kept.

### What was played, for whoever makes the game

With `?stats` in its address the built-in browser runner writes down all that goes into the game from its first step on: the input of each step, `orc_tell`, `orc_wire`, `orc_receive` and the save. Nothing of it reaches the game, and without `?stats` nobody writes. F8 hands it over with a picture, unless an action of the game has that key or `?truth` is there. Under `orc open` and `orc serve` it goes to `orc-mark` on the same address and lies in `.orc/marks/` as a play; from any other host the browser saves it as a file. The same calls in the same order give the same game to the bit, and a sum of `orc_numbers` for each second shows whether they did.
### Reading final poses

For a close view of a joint, the built-in host samples the centre of the main eye's reverse depth (texture 50) before putting the bones on top. An opaque surface closer than the chosen joint, allowing a little for the skin, marks the view as blocked. The cameras stay in order even in films. A host without access to this depth reports it as unavailable.

Mode 0xfffffffe of `orc_inspect` hides in-world signs until mode 0 and returns 1. An older kit can return zero and take this for a studio request. In that case send mode 0 before drawing. For the ten views leave out the separate words and bars as well unless asked for them.

For inspection pictures only, mode 4 plus the actor index asks for a bare studio with this actor and its loads until mode 0. Hide the words separately. The flat floor marks the actor origin and may differ from the actual ground. Mode 0xffffffff takes a UTF-8 clip name in the byte buffer. Until mode 0 it replaces the comparison clip of mode 3 at its own cue time if playing, otherwise at the dominant cue time. A clip length of zero means there was no recording to show.

Mode 3 of `orc_inspect` poses every actor of the current step at 1, without drawing. If it returns zero while `orc_waits` is positive, supply the missing files and ask again at the same step. Older hosts can leave it out. The page and tools read it in `web/poses.js`.

Little endian, counts are u32, numbers f32, strings a byte count then UTF-8. Matrices have three rows of four numbers, translation last in each row. The header holds three counts, version 5, crowd lists and actors. Readers also take versions 1 to 4. Individual actors from the near ring of a crowd follow the explicit actors. Baked meshes and flat cards have no live skeleton. In picture order each actor has

- File string and node count. Zero nodes means the pose failed and ends this actor.
- World x y z at the feet, yaw, scale, file bottom and height, then from version 2 the standing height as a fraction of screen height (0 outside the picture, at most 1).
- From version 3 the supporting solid's index plus one as a count, centre xyz, turn xyzw including yaw, and movement xyz of the support under the walker in this step. A zero count means use only the movement. It too is zero on fixed ground.
- From version 4 a gait number as a count (zero without a reference), the usual support on the left, on the right and the longest flight in seconds at this pace, then two numbers (1 bearing weight, 0 lifted), left and right.
- From version 5 the count of active limb layers, followed by the root node index of each (u32, starting at zero).
- A matrix from file to world.
- A count, 0 or 1. With legs, 1 and three numbers (share on own feet, weight of planting, share aloft), then left and right foot with a target xyz, up xyz, beat, flat and sink.
- Strongest body clip string, second, length, share and still flag as four numbers. For each node in file order its name, parent index plus one (zero for a root), final matrix and clip matrix, both in model space. Without a clip the second matrix is rest.
- A count of 1 before each thing it holds, ending with 0. From version 5 a count of 1 during a handover, 0 otherwise. Joint and model strings (empty for a shape), world xyz, quaternion xyzw, size xyz. This includes the journey between two joints.

Mode 2^30 + N gives how the pose of actor N came about, for `orc trace` (`studio/making.js`). Nothing is written down for it unless it is asked, and asking changes no number. In the same encoding:

- Version 1, file string, scale.
- A count of clips: name, second, length, share, once, still. A count of cuts that still fade: from, to, seconds ago, seconds long.
- A count of pairs (string, number): why it is low in its knees.
- The count of stages, the count of nodes, and for each stage its name, a count of pairs that it went by, and a matrix for each node in the axes of the figure.

Mode 2^29 gives what the game says about its choices (`Game.reasons`): version 1, and a count of file string, world xyz, what it is about, steps ago, and a count of ways, the one taken first, each a name with a count of pairs (part, cost).

## What `orc sense` says
`orc sense --json` has every statement of its text as data, for programs that use or check it. These names stay.

Every place has `far` (metres over the floor), `turn` (degrees to the right of where one looks) and `up` (metres above the feet). Shares are of 1.

| Field | What it is |
|---|---|
| `game`, `step`, `seconds`, `state`, `you` | Which game and moment. `you`: `at`, `looking` (degrees: 0 along -z, called north, and 90 along +x), `tilt` |
| `known` | `false`: the game draws in a way of its own, and nothing is known of what is in sight |
| `inSight` | One for each name: `name`, `many`, and of the nearest of them `at`, `far`, `turn`, `up`, `hidden` (its share that something stands before, 0 up to a quarter), `behind` (names, two at most), `hiddenSure`, `runsOut` (of the picture), `underPanel` (its share under a panel of the screen). `share` is that of all of them in the picture, and `shareSure`. What says something of itself has `state` and `can`: `verb`, `action`, `reach`, `inReach` (measured from the places alone), `near` (the game's own word, if it has one: also looked at, nothing in between and no menu open), and `lacks` while something is missing; and `meant: true`, if the game says that the key acts on it now |
| `small`, `shapes` | How many things are too small or far to be made out. `shapes` without a name: their `share`, and `kinds` with `name` and `share` |
| `screen` | Words on the screen: `says`, and `where` the middle of the text lies, about: `top left`, `top` .. `bottom right` |
| `typing` | Only while a line to type into is there (`field` in `orc_words`): `who` one can type to, and the `hint` in it. The place of a button (`tap`) shows nothing, so nothing here says it |
| `before` | Seen earlier and not in sight now: `name`, `at`, place, and `perhaps`: leaves or a figure alone stand before it, so it may be in sight |
| `heard` | Sounds of the last second: `name`, and a place if they have one |
| `odd` | `what`: `nothing under it` (with `gap` metres down to `over`) or `before the eyes` (with `share`), `name`, place, `sure` |
| `keys`, `mouse` | What the player can press |
| `notSure`, `unknown` | Sentences: what isn't sure in this moment, and what can never be known from here. `unknown` is always there |
| `did` | With `--do`, for each order: `order`, `done`, `note`, `seconds`, `changed` (`thing` and `state`, or `says`, or `heard` and `times`), `fresh` (names that came into sight). `written`: the play |
| `found`, `map`, `tries` | With `--find`, `--map` and `--try`. A try has the `key`, what it `moves` and `turns`, what one would have `seen` or heard, and with `--all` the numbers that `changed` |
| `everything` | With `--all`, and nowhere else: what no player could know. `numbers`, `things` with `secret`, `unread`, and `drawn` with `size`, `gap`, `over`, `sunk`, `hidden`, `behind`, `sure` |

A `false` in a field that ends with `Sure`, or in `sure`, means that the number is a guess: at most so much, or about.

## A game's folder

```
workspace.blood    the compiler's version and the members
game/              the package `game`: package.blood, game.blood, web.blood (the exports)
engine/            copies of the engine's packages; `orc new` puts them there, nobody edits them
assets/            files the game asks for
talk/              who speaks for its people, and their cards; only for a real voice, and never published
plays/             written plays, one FILE.play each
AGENTS.md
```

A starter in this repository is the same without `engine/`.

### Optional main camera attachments

These are ordinary commands. They require no new host operation. A native Vulkan or D3D12 host can use the same passes and sampled attachment views, with transitions between draws and barriers between mip levels. It can also use compute reduction, descriptor indexing or hardware ray queries when available. None is assumed by this stream. Software drawing runs the same shaders.

- `FRAME_DEPTH` is the main reverse depth (Depth32, near 1, sky 0). After depth, `PYRAMID` holds min and max in RG16Float, starting at half size rounded down, ending at 1 by 1. Odd reductions overlap. Allow for half precision before using it for rejection.
- `NORMAL_ROUGH` has the base roughness, the foliage flag and the two signed octahedral components of the world normal (the lens layout). Both this and `MOTION` are RGBA16Float, the size of depth. Add motion.xy to the current top-left UV to look into the last picture. Motion.z is the reverse depth expected there. Only unpainted sky clears z to −1 and w to zero. A surface over sky or ground can write four zeros to refuse history, or a weight in w from zero to one. Ignore the velocity if w is zero or the frame was cut. Coverage is for opaque geometry, including cutouts. A figure uses the last joints and the current morph. Distant crowd cards have no motion.
- `HISTORY` has the last linear HDR light and reverse depth in alpha. Check `p.shared.valid` before reading. A resize or a camera cut starts over. Read before `keep_frame`, which runs after transparencies and before glow. Only the main eye owns this history.

### Temporal pictures

The optional boolean `temporal` in the description says that this game can resolve successive jittered pictures. Quality 3 selects cinema. The host still supplies the final screen dimensions. The kit keeps two screen-size linear HDR pictures with reverse depth in alpha, distinct from the optional inner-size raw light history. A first picture or a camera cut has no history weight. The same passes run in software. Before a still or the beginning of a strip or film the tool draws up to sixteen preceding steps. It uses the actual inputs of those steps and never steps solely to fill history at the beginning. Speed measurements do not do this.

The optional boolean `liveScale` together with `temporal` lets a live `?level=cinema` page send `orc_took` the elapsed GPU milliseconds from first pass to last for each completed measurement. Read asynchronously. If timestamps are unavailable, keep the last scale. Keep the row fixed and vary only the scale from 67 to 80 percent. An explicit scale takes precedence. Written plays, strips and timed runs never use this feedback.

On a live page with no fixed level, prefer the sum of GPU pass durations in milliseconds as the work argument of `orc_took` for these games. Read timestamps asynchronously, skip unavailable samples and use queue completion time on devices without queries. Never send wall time into a written play. Timer 3 groups the scaler, film and glow in the default painter, timer 4 the requested depth ranges and raw light copy. A native host can keep a ring of timestamp buffers and read older completed frames. The timer totals exclude the time between passes and the desktop compositor.

### Timing a moving play

For a moving view use `orc speed PLAY --walk --at 1s --json`. It takes up to 60 seconds from that step, with fixed 60 Hz input and interpolated pictures. The first view settles before counting. A play that ends early gives only the steps it ran. The verdict says whether the measurement ran, with no minimum speed implied.

The tool browser has vsync off. To avoid bursts of submissions when several answers arrive together, the walk starts a 6 ms timer alongside each draw. The next frame waits for both the timer and room in the three-picture queue. The remaining timer wait (`delay`) counts in the next interval, even when it runs late. Use ordinary `orc speed` for unrestricted throughput. A real window follows the screen's animation callbacks.

Each entry in `frames` is one picture. Times are milliseconds from the start of the walk (`at`) or durations. `step` counts from the beginning of the play. `between` measures the interval between starts in the browser. The previous picture's `files`, `own` (including `game`, step and draw) and `wait` for a free place in the queue precede this picture's `callback` delay. `gpu` spans this picture's first pass through its last. `groups` sums individual pass times by timer. `cardBetween` measures the interval between the ends of successive pictures on the card. `returned` measures the interval between answers in the page. The clocks have different origins. Never subtract one clock's reading from the other.

`peak` gives the longest single pass (numbered from one), its timer and duration. `traffic` counts commands in this picture for texture creation and writes, writes above mip zero, pipelines and shaders that it makes, and the padded bytes of buffer writes. `given` names the files that came in before this picture, and `memory` is the size of the game's memory in bytes. It excludes background uploads outside the command stream.

The browser intervals decide the top-level shares and worst moment. The same cutoffs are reported separately for time on the card (`spans`) and intervals between completed pictures (`completions`). `missed120` counts empty refresh intervals on a 120 Hz grid starting at the first card completion. This estimates what would have been ready for a screen, before the compositor. To measure presentation itself, use a window at the screen rate and count actual presentations or dropped frames. A native host can pair presentation feedback with timestamp queries in Vulkan or D3D12.

## Optional compressed pictures

A model made by `orc pack` carries small PNGs. The normal texture and group commands create complete, drawable resources for them. In a game with such models, the kit appends **42 (surface)** after the passes, once per packed material or material reading a shared atlas. This is a replayable hint of 32 words following the opcode and length, 33 with a shared atlas, or 34 with temporal pictures. A host that skips it draws the PNGs.

- Words 0 through 3 are group id, layout id, optional uniform buffer id (zero if absent), and the estimated longest extent on screen in pixels, zero when out of sight.
- With 34 words, word 33 is the current texture level (0 through 3), plus 4 for a shared atlas. In that case read word 32 as below, otherwise it is zero. This choice is the same for the whole picture. Apply it to the size cap, sampler and pool on the next submission. Shorter hints use the host level.
- Four records of seven words follow in binding order, base colour, normal, material data and emission. Each gives the texture id of the preview and the 24 bytes of the PNG hint described in [Pictures in blocks](../docs/packed-pictures.md), or 24 zero bytes for an ordinary map. In the command only, the fourth byte of the base colour hint is 1 for an alpha cutout and zero otherwise. It stays zero on disk and in every other slot. The sampler is linear and repeats at binding 4. When present, the uniform goes at 5. Retain the preview group. Drop all associated requests and resources on free, including when the same number is reused.
- With 33 words the layout also carries atlas colour at binding 6, relief at 7 and a sampler at 8. Word 32 gives the group number to borrow from, zero when unused. Gather the hints first. Use the maximum of the source and borrowed screen sizes. Bind the source’s current views 0 and 2 and sampler 4 for every reader, including after a change of size. Drop these bindings before freeing the source. A reader never needs to copy the texture or download the same blocks again. The initial groups use a white pixel in both extra slots.
- A level file with the exact number of block bytes is raw. A shorter file starting with 1f 8b is gzip. Limit expansion to the expected number of bytes, and reject any other size. The block layout and the PNG hint stay the same.
- Start at the first size up to 256 and fetch finer sizes, one at a time, when the projected size calls for them. Use one supported family. Upload whole physical blocks even where the logical size is below four. Change the group only between submissions. Its previous views must remain valid for all outstanding commands. Recover the normal's positive z from xy when the texture supplies only two channels.
- The built-in page caps at 512, 1024, 2048 and 4096 on levels 0 to 3, with 2, 4, 8 and 16 times anisotropy. Packed cutouts take 1, 1, 1 and 2, the same in all passes, including depth and shadows. A borrowed atlas keeps the full setting. The pool counts blocks and the previous allocation during a change against 250, 450, 750 and 1250 MB less other sampled textures. In play it sends at most 512 KiB of new blocks per picture and eases in a sharper level over eight pictures. The tools wait for the requested sizes before capturing or timing a fixed view. With `?no-surfaces` the previews stay. A failed delivery reports the missing file and keeps the last complete material.
- A Vulkan host could use sparse images where supported, and a D3D12 host reserved resources and tile mappings. Neither is required. Ordinary sampled textures with copies of the retained mip levels work on WebGPU. A native host must honour the same block layout and give the game no access to download timing.
