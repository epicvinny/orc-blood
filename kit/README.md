# kit: what games are made of

**What can't be guessed:**
- **Metres**, seconds, radians. `kit.degrees(30.0)` turns degrees into radians. These take degrees: the lens of `kit.camera(from, to, 50.0)`, `Follow.lens`, `FirstPerson.lens` and `ShotKey.lens`. The field `Camera.lens` itself is in radians.
- **Up is +y, ahead is -z, right is +x.** Yaw 0 looks ahead, and a positive yaw turns to the left.
- **Triangles run against the clock** seen from their front. The back isn't drawn.
- **A step is 1/60 s, always** (`kit.STEP`). A game never sees a clock. Chance comes from `kit.dice(seed, "name")`. So the same seed and the same keys give the same game.
- Sizes are whole sizes: `kit.block(middle, size)`. Only a radius is a half.
- Blood has no `+` for structs: `a.plus(b)`, `a.minus(b)`, `a.times(2.0)`.

Everything in `kit` is plain numbers: no graphics, files or network (`caps: []`). `kit/plain` turns a `kit.Picture` into the portable drawing command stream and WGSL shaders; games don't call it, and neither `kit` nor `kit/plain` is tied to the browser.

| File | What | In short |
|---|---|---|
| `vec.blood` | Places, directions, turns, soft step | `kit.vec3(0.0, 1.0, -5.0)`, `kit.way_of(yaw, tilt)`, `kit.turn_about(axis, angle)`, `kit.soft(0.0, 1.0, x)`. To stand a post square to a slope, `post.turn = kit.turn_from_to(kit.UP, normal)`. It takes the short way, chooses a fixed axis for opposite directions and gives no turn if either has no direction. |
| `solid.blood`, `apart.blood` | Ball, block, cylinder and capsule, turned any way, and ramps; touching, distance, rays, and balls that fly | `coin.touches(hero.body())`, `kit.ray(eye, way).first(level, 50.0)`, `ray.all(level, 80.0)`, `ray.all_spans(level, 80.0)`, `ray.at_height(0.0)`, `kit.ray(shot, way).first_ball(0.1, level, 0.5)`, `ray.all_balls(0.1, level, 0.5)` |
| `dungeon.blood` | Connected rooms, doors, corridors and spawn points from a seed | `let d = kit.dungeon(seed, kit.Plan {})`, `d.solids()`, `d.rooms[d.start].middle` |
| `prop.blood` | Loose objects and wind | `kit.Prop`, `kit.prop(at, radius)`, `crate.hold_toward(target, 14.0, 0.82)`, `crate.launch(velocity)`, `crate.wake()`, `crate.step(level)`, `crate.step_on(level, hills)`, `kit.PropHit`, `crate.topple(base, toward)`, `crate.seen_at(between)`, `crate.seen_turn(between)`, `kit.Vortex`, `wind.accel(at)` |
| `door.blood` | Hinged doors and drawers | `kit.HingeDoor`, `kit.hinge_door(hinge, wide, high, thick, yaw)`, `door.bolted()`, `door.sensed(name, USE, has_key)`, `door.use_by(feet, has_key)`, `door.step_by([hero])`, `door.save`, `door.load`, `door.toggle`, `door.unlock`, `door.force_open`, `door.step`, `door.solid`, `door.latch_at`, `door.is_open`, `kit.pull_door(door, angle, kg)`, `kit.pull_drawer(shut, travel, kg)`, `kit.Handle`, `handle.pull`, `handle.drop`, `handle.step`, `handle.open`, `handle.solid` |
| `collider.blood` | Static triangles and editable heightfields | `kit.mesh_collider(mesh, stone)`, `cave.ray(r, most)`, `cave.first_ball(r, radius, most)` |
| `harm.blood` | What has happened to a thing: burnt, wet, frozen | `harm: kit.Harm { burnt: 0.6, embers: 1.0 }` on a `kit.Thing`, see "Looks" |
| `zone.blood` | Places that notice who comes and goes | `finish.look(0, hero.body()) == .Entered` |
| `focus.blood` | Which thing the key means: looked at, in reach, nothing in between | `kit.Focus`, `kit.focus()`, `.within(wide)`, `.from_outside()`, `g.focus.look(g.things(), g.hero.at, g.eyes.ray(), g.level)`, `g.focus.deed(i)`, `g.focus.on()`, `meant.words(24)`, `s.all(g.things(), g.focus)` |
| `spread.blood` | Fire and electricity | `kit.SpreadField`, `kit.spread()`, `kit.NodeKind`, `kit.SpreadNode`, `field.add`, `field.ignite`, `field.extinguish`, `field.charge`, `field.remove`, `field.step`, `field.get`, `field.burning_at`, `field.shocked_at`, `field.all` |
| `sense.blood` | Sight, hearing and memory of the last known place | `eyes.sees(at, yaw, kit.prey(hero.at), level)`, `noise.reaches(at, level)`, `memory.level()` |
| `senses.blood` | What things say of themselves to `orc sense`: name, state, what one can do | `kit.Senses`, `kit.Sensed`, `kit.sensed("cellar door", at, high)`, `.is_now("closed")`, `.can("open", USE, 1.5)` |
| `walk.blood` | Walking and jumping with forgiveness, riding on what moves | `hero.step(want, i.pressed(JUMP), i.holds(JUMP), level)` |
| `stance.blood` | Crouch, crawl and squeeze through gaps | `kit.Posture`, `kit.Stance`, `kit.stance()`, `stance.fits`, `stance.fits_on`, `stance.step`, `stance.step_on`, `stance.eye_high()` |
| `vehicle.blood` | Driving on roads and hills | `kit.Vehicle`, `kit.VehicleHit`, `kit.vehicle(at, size)`, `car.step`, `car.step_on`, `car.body()`, `car.wheels()`, `car.seen_at`, `car.seen_turn` |
| `ways.blood` | One way round walls and up stairs for a whole crowd | `g.ways.lead_to(goal)`, `g.ways.from(at)`, `kit.apart_all(radius, places)` |
| `herd.blood` | A crowd that gathers round a goal and comes to rest there | `let go = g.herd.step(g.ways, places)`, `g.herd.looks(k)`, `g.herd.arrived(k)` |
| `wall_jump.blood` | Jump again after landing or from another wall that faces a different way. Only solids count, not mesh colliders or heightfields. | Keep `let jump = kit.wall_jump()` and call `jump.step(mut hero, i.pressed(JUMP), level)` after `hero.step` |
| `heap.blood` | Boxes that fall, tip, slide, stack and come to rest | `let h = kit.heap(300)`, `h.add(at, kit.Turn {}, size, 600.0)`, `h.free([crate])`, `h.step()`, `h.pose(crate, p.between)` |
| `ledge.blood` | Grab, shimmy, jump, climb and vault. Only solids count. Mesh colliders and heightfields have no rims here. | `kit.LedgeMode`, `kit.Ledge`, `kit.ledge()`, `ledge.active()`, `ledge.try_grab`, `ledge.step` |
| `impact.blood` | A hit that is felt: all stands still for a moment, and the camera shakes | `g.hit.lands(1.0)`, `let .Some(i) = g.hit.step(i) else { return }` |
| `slowmo.blood` | Slow motion that keeps the same step | `kit.slowmo(0.25, 12)`, `g.slow.step(i, want)`, `g.slow.between(p.between)`, `g.slow.time(p.between)` |
| `camera.blood` | A camera that stands, one beside a panel, and one that follows | `kit.camera_beside(from, to, 50.0, 0.5)`, `kit.follow(hero.at, level)`, `eye.step(hero.at, i.now.look_x, i.now.look_y, level)` |
| `inspect.blood` | Turn a thing in the hand and look closer | `kit.Inspect`, `kit.inspect(weight, flat)`, `view.step(i.now, held, home)`, `view.seen(p.between, p.calm)` |
| `first_person.blood` | `kit.FirstPerson` with smooth steps, head bob and hands | `kit.first_person(hero, level)`, `eye.step(hero, i.now.look_x, i.now.look_y, level)`, `eye.ray()` for aiming |
| `trail.blood` | Footprints and wheel tracks | `kit.Trail`, `kit.trail(64, 720)`, `tracks.coat(tag, steps)`, `tracks.stamp(at, way, tag, left)`, `tracks.step()`, `tracks.marks()`, `tracks.seen_by(eyes, at, yaw, level)` |
| `mesh.blood` | Box, ball, cylinder, plane, and own shapes, as triangles | `m.quad(a, b, c, d)` |
| `leaves.blood` | Hedges, bushes, treetops, ivy and grass out of real leaves | `kit.leaves_on(body, kit.Leaf { long: 0.2, many: 60.0 }, 7)` |
| `season.blood` | Leaves that come down from trees, and those that lie under them | `p.leaves_fall(..)`, `p.leaves_lie(..)`, `kit.falling(g.season)` |
| `wind.blood` | Wind in gusts, for plants and for their sound | `p.wind = kit.Wind { strong: 0.6 }`, `p.wind.at(ears, p.time)` |
| `clouds.blood` | Shadows of clouds that drift over the land | `p.cloud_shade = .Some(kit.CloudShade { much: 0.5 })` |
| `painted.blood` | A painted sky that the game brings | `kit.about("Meadow").sky("evening.jpg")`, `p.painted.yaw = kit.yaw_of(p.sun)` |
| `shots.blood` | Cuts, glides, looking around and chasing a moving target | `kit.shots()`, `director.play([kit.shot_cut(..), kit.shot_home(..)])`, `director.step_looking(cam, anchor, look_x, look_y)`, `director.chase(name, eye, target, lens, land_steps)`, `director.skip(20)`, `director.seen(cam, p.between, p.calm)` |
| `picture.blood` | What one picture shows | `p.solid(level[0], kit.rgb(0x6F9A57))`, `p.label(at, 3.0, gold, "Chest")`. For a lamp on a ship, `ship.point(socket)` stretches the local point by the ship's size, turns it and adds the ship's place. On a held thing the result is relative to the joint. |
| `panel3d.blood` | Buttons on a sign | `kit.Panel3d`, `kit.PanelHit`, `kit.PanelButton`, `kit.panel3d(at, turn, wide, high)`, `panel.button`, `panel.set_label`, `panel.set_enabled`, `panel.hit`, `panel.step`, `panel.draw` |
| `actor.blood` | A figure with a skeleton, a person or a fox: what it does in every step | `g.fox.play("Walk")`, `g.fox.step(at, way)`, `p.actor(g.fox)` |
| `daylight.blood` | Sun, moon, sky, horizon and shade by hour of the day | `p.daylight(g.hour, kit.Day {})`, `kit.daylight(hour, shape)` |
| `water.blood` | A sea whose waves come from its wind, the same for the rules and for the picture | `g.waves.go(g.water, seconds)` in each step, then `g.waves.at(raft)`: its `level`, `normal` and `flow`; `p.water = .Some(g.water)`; `kit.Water.calm()`, `.breeze()`, `.fresh()`, `.storm()`; `g.water.mix(wanted, 0.002)`. "Water that lifts things" below |
| `basin.blood`, `river.blood` | The ground that water lies in, so that waves get lower, turn and break at the shore, and rivers that run into it | `fn basin() -> kit.Basin { kit.basin(..).with(kit.river([..], 2.5)) }` in the game and `kit.Waves { basin: .. }` in its state. Then `here.depth`, `here.flow` and `here.kind` |
| `stir.blood` | Rings, wakes, splashes, and how the water slows and carries somebody who wades | `g.step_in.wade(mut g.waves, foot, 0.16)` in each step, `p.stirs = g.waves.stirs()` in draw, `p.splash(..)`, `here.pace()`, `here.carries()` |
| `afloat.blood` | Boats, rafts and barrels that the same waves lift, turn and carry off | `kit.afloat(at, kit.boat_hull(5.6, 1.5, 0.55), 190.0)`, `b.step(g.waves, g.water.wind)` in each step, `b.tie(..)` |
| `weather.blood` | Rain, snow, wind and storms | `kit.WeatherKind`, `kit.Weather`, `kit.weather(seed)`, `sky.set(kind, steps)`, `sky.step()`, `sky.apply(mut p, focus)` |
| `words.blood` | Text, boxes, bars, key tags, icons, images and pointer hit-testing fixed to corners, never to pixels; `width(size, text)` for a box that fits its words | `p.words.text(.TopLeft, 3.0, 3.0, 5.0, white, "Coins 2")`, `p.words.key(.BottomLeft, 3.0, 3.0, 3.5, "Q")`, `p.words.image(.TopLeft, 3.0, 3.0, 9.0, 9.0, "ui/badge.webp", 1.0)`, `kit.over(i.now, x, y, 11.4, 11.4)`, `p.words.tap(.Bottom, 0.0, 6.0, 40.0, 10.0, ASK, "Ask")` for a button, `p.words.field(..)` for a line to type into |
| `radar.blood` | Map and hit directions | `kit.Radar`, `radar.project(target, true)`, `kit.damage_angle(at, yaw, source)`, `kit.damage_offset(at, yaw, source, radius)` |
| `recipe.blood` | Sounds of your own out of numbers: a motor, a pan, a string | `.recipe("stone", kit.once(0.1).strike(kit.Strike { of: .Stone, hz: 900.0 }))` |
| `tempo.blood` | Notes in time, for your own music | `if g.tempo.step() is .Some(t) { .. }` |
| `sound.blood`, `tone.blood` | Play a sound once or hold a loop. Release it by leaving it out for a step, even while the sound device sleeps. | `s.play(.Hit, kit.How {})`, `s.hold(.Engine, kit.How { pitch: 1.2 })` |
| `heard.blood` | Sound through a wall or a partly open door | `kit.heard(ear, at, walls, open).from(kit.How { loud: 0.6 })` |
| `color.blood`, `dice.blood` | Colours, chance with a name | `kit.rgb(0xFFC928)`, `kit.dice(seed, "stones")` |
| `breath.blood` | Sprint until out of breath, then recover | `kit.breath(10.0)`, `breath.step(wants_to_run)`, `breath.share()` |
| `rail.blood` | Ladders, ropes and wires | `kit.Rail`, `kit.RailKind`, `kit.RailRider`, `kit.ladder`, `kit.rope`, `kit.rappel`, `kit.traverse_rail`, `kit.zipline`, `kit.rail_rider()`, `rider.grab_nearest`, `rider.active()`, `rider.rail_index()`, `rider.step`, `rider.release()` |
| `status.blood` | Timed effects | `kit.Statuses`, `kit.statuses()`, `fx.apply(kit.Effect { tag: 1, left: 60 })`, `fx.step()`, `fx.save("fx", mut s)`, `fx.load("fx", saved, 16, 600, 5.0)` |
| `skills.blood` | Skill and perk trees | `kit.SkillTree`, `kit.skill_tree(nodes)`, `tree.grant`, `tree.unlock`, `tree.rank`, `tree.refund`, `tree.reset_all`, `tree.save("tree", mut s)`, `tree.load("tree", saved, 99)` |
| `effects.blood` | Sparks, smoke, dust, trails | `p.burst(g.seed, "coin", at, age, kit.Burst {})` |
| `homing.blood` | Target lock and guided flight | `kit.LockOn`, `kit.lock_on(cone, range, seconds)`, `lock.step(aim, targets, level)`, `lock.clear()`, `kit.Missile`, `kit.missile(at, way, speed, rate, id)`, `shot.step(goal, level, radius)`, `shot.seen_at(t)`, `shot.seen_turn(t)` |
| `ballistics.blood` | Flight and zoom | `kit.Projectile`, `kit.projectile(at, velocity, radius)`, `shot.step`, `shot.step_on`, `shot.seen`, `kit.Scope`, `kit.scope(hip_lens, zoom_lens)`, `sight.step` |
| `game.blood` | What a game is: the trait `kit.Game` | see below |
| `press.blood` | Tell a tap from a hold or a pull | `kit.press()`, `g.press.step(i, USE, i.now.look_x, paused)` gives `kit.PressEvent` values in order |
| `prompt.blood` | Ordered action sequences and timed press or mash-or-hold prompts | `kit.combo([UP, DOWN], 30)`, `kit.press_prompt(USE, 90, false)`, `kit.struggle(USE, 180, 0.14, 0.25, true)`, `combo.step(i)`, `grab.step(i)`, `grab.time_left()` |
| `ease.blood` | Easing curves and shortest-arc turn interpolation | `kit.Ease.Out.at(t)`, `a.mix(b, kit.Ease.Smooth.at(t))`, `t0.mix(t1, k)` |
| `cues.blood` | Step-counted sequences of timed marks | `kit.cues(120, items)`, `seq.step()`, `seq.progress("pan", p.between)` |
| `lock.blood` | Interactive keypad, rotary dial, and lockpicking widgets | `kit.keypad("0451")`, `kit.dial_lock(40, [8, 32, 4])`, `kit.pin_lock(seed, "safe", 0.5, 3)` |
| `talk.blood` | People who talk: a written line for each answer, which a voice may say in other words | `kit.talk("baker")`, `g.baker.ask("bread", "Any bread left?", "One loaf.")`, `g.baker.step()`, `g.baker.says()`; to go up to them and leave: `g.baker.sensed(name, at, USE)`, `g.baker.meet()`, `g.baker.end()`, `g.baker.is_open()`, `g.baker.speaking()` |
| `save.blood` | What is there again at the next visit | `s.count("level", 3)`, `s.count("level", 1, 9) ?? 1` |
| `pack_grid.blood` | Rotating items in a bag | `kit.PackGrid`, `kit.pack_grid(cols, rows)`, `item.width()`, `item.height()`, `bag.fits`, `bag.place`, `bag.auto_place`, `bag.move_item`, `bag.remove`, `bag.at`, `bag.get`, `bag.items`, `bag.free_cells`, `bag.save`, `bag.load` |
| `inventory.blood` | Stacked items in a row of slots | `kit.Inventory`, `kit.inventory(12)`, `bag.add`, `bag.take`, `bag.take_at`, `bag.move_slot`, `bag.step_cursor`, `bag.select`, `bag.slot`, `bag.total`, `bag.has`, `bag.save`, `bag.load` |
| `check.blood` | Stops numbers that are infinite or none at all | nothing to call |

Each file begins with a short example.

## Sight in the dark

In `step`, use the lamps that still burn. Only lamps with `casts: true` check walls. Give the night some ambient light if guards should still see up close.

```blood
let light = kit.lit_at(hero.at.plus(kit.UP), 0.15, lamps, level)
let scale = if hidden { light * 0.3 } else { light }
let seen = eyes.sees(at, yaw, kit.Prey { at: hero.at, seen_scale: scale }, level)
```

`Prey.seen_scale` multiplies both sight distances. It defaults to 1, stops at 2 and hides the target for zero, negative or non-finite values.

## A game

For a game with many large meshes the page can take the first uploads in
parts, using less temporary memory. Keep the ordinary `orc_commands` export
and add this one in the game package (with the name of your game type).

```blood
@export("orc_batch")
pub fn orc_batch(h: u64, index: u32, mut out: [u8]) -> u32 {
    plain.batch<Play>(h, index, mut out)
}
```

Large fixed meshes can be made on workers while files arrive. Give consecutive ranges of the same `meshes` list. Keep `meshes` for the tools and other hosts. The page sends the uploads straight to the card and keeps only the description of each shape in the game. Each worker starts from the level alone. The kit passes level 2 to `meshes` for both high and cinema.

For two ranges, write `shape_range(level, part)` to give the first shape number and the list for that part. Add these exports in a file beside `web.blood`. Give zero parts to `opening_plan` at levels that should start as usual.

```blood
@export("orc_open_plan")
pub fn orc_open_plan(level: u32, mut out: [u8]) -> u32 {
    plain.opening_plan<Play>(2, mut out)
}
@export("orc_open_part")
pub fn orc_open_part(level: u32, part: u32) -> u64 {
    let (first, shapes) = shape_range(std.num.min(level, 2), part)
    plain.mesh_part<Play>(level, first, move shapes)
}
// Optional. A worker can read the libraries in moves() while building shapes.
@export("orc_open_bake")
pub fn orc_open_bake(bytes: [u8]) -> u64 { plain.move_part(bytes) }
@export("orc_open_read")
pub fn orc_open_read(h: u64, commands: u32, mut out: [u8]) -> u32 {
    plain.read_part(h, commands, mut out)
}
@export("orc_open_new")
pub fn orc_open_new(seed: u64, level: u32) -> u64 { plain.new_in_parts<Play>(seed, level) }
@export("orc_open_join")
pub fn orc_open_join(h: u64, heads: [u8]) { plain.join_parts<Play>(h, heads) }
```

For a large first picture, even one write can be many megabytes. Let the page take its bytes a few megabytes at a time. Keep `orc_commands` for small pictures and older hosts.

```blood
@export("orc_command_slice")
pub fn orc_command_slice(h: u64, offset: u32, mut out: [u8]) -> u32 {
    plain.command_slice<Play>(h, offset, mut out)
}
```

A struct called `Play` that implements `kit.Game`: `about`, `meshes`, `start`, `step`, `draw`, `state`, `numbers`, `auto`. A whole one, with a lift, a turning wheel and a player of its own that wins: [`example/game/game.blood`](example/game/game.blood). `web.blood` beside it holds the host exports ([cli/CONTRACT.md](../cli/CONTRACT.md)) used by the built-in browser runner, `orc`, or any other host; copy it as it is.

- **Move the solids first, then the walker, then the camera.** Keep the order of the list from step to step: the walker remembers by number what it stands on, and goes along with it. If you make the list anew, as with only what is near on a large map, tell the walker right after it: `hero.relists(old, new)`.
- **To put a walker's feet back exactly**, keep `hero.footing()` along with `hero.at` and `hero.steer.velocity`. Put back the place and speed first, then call `hero.stands_as(foot, solids, land)`. Both walkers must have the same settings, ground and list in the same order. A ground triangle is numbered after all the solids. Call `relists` before taking the footing if the list changed.
- **`draw` begins with an empty picture every time** and can't change the game.
- **The walker is a ball** of radius 0.4 m that stands on its feet. It goes up and down steps of up to 0.2 m (half its radius) by itself, stands still on slopes of up to 45 degrees, and doesn't feel a ceiling higher than 0.8 m.
- **Nothing is too thin or too fast (continuous collision detection / CCD)**: the walker, `kit.slide` and `kit.ray(..).first_ball` sweep the whole way as a sphere, so they pass through nothing that stands still, and no lift carries anybody through a wall. Only something that moves by itself more than a radius in a step (24 m/s) can jump over a walker that isn't standing on it.
- Rays and moving balls skip solids out of reach and take the first in the list on a tie.
- **Tight rooms**. Set `eye.lift = 1.5` on a follow camera before `eye.jump_to(feet, walls)`. When a wall comes close it moves over the right shoulder, rises by up to 1.5 metres and looks down. A low ceiling limits the rise. Use the same walls and ceilings in `step`, leaving out small loose things. The default is zero. The most it can rise is six metres.
- **The camera needs the solids at once**: `kit.follow(feet, level)`, and `eye.jump_to(feet, level)` after somebody was put elsewhere. So not even the first picture is behind a wall.
- **Camera shots don't know the walls**: `kit.shots()` takes no solids. The path of a shot and every glide (`glide_in`, `out`, `land`, `skip`) go straight through what stands there, and a glide between two opposite views swings round the subject in an arc. Lay them where there is room. Indoors, cut: `glide_in: 0`, `out: 0`, no `land`, `skip(0)`.
- **A glide back keeps the side on which it began to swing.** If the game's camera turns past the opposite side meanwhile, the view goes the long way round, more than half a turn. Hold the game's camera still during the glide, or cut.
- **Aiming with the arrow**: `.mouse(.Point).even()` in `about`, and in `step` `camera.ray_through(i.now.point_x, i.now.point_y, 1.0)`, with the camera that `draw` uses, goes through the arrow in a window of any shape. Without `.even()` `point_x` is -1 to 1 from edge to edge, and a step doesn't know how wide the window is. In a written play `point 1.2 0` is then a place, too. It isn't exact for a camera with an `aside`, as `kit.camera_beside` makes.
- **A finger**: `.touch()` in `about` says that everything that matters can be done with one. Then a phone doesn't read "This game needs a keyboard", the first finger is `Mouse0`, and with `.mouse(.Point)` a tap is already at its place in the first step in which it is held. After it the place stays where the finger left. If a mouse button was down first, a finger can aim as soon as it goes up. On a phone there is no second button, no wheel and no arrow that floats over something, so give a pause and a restart a place on the screen too. We tried it in a browser that plays a phone, and on no real one.
- **Modifier keys**: `ShiftLeft` and `ShiftRight` work directly alongside movement keys. By default the browser host ignores `Control*`, `Alt*` and `Meta*` (and any key pressed while one is held) so browser shortcuts keep working; prefer `ShiftLeft`, `KeyC`, `KeyQ` or `KeyE`. Add `.modifiers()` to `about` only when the game explicitly wants bound `Control*` or `Alt*` keys delivered in the browser, and avoid pairing `Control*` with `KeyW`, `KeyT` or `KeyN` (`Ctrl+W` closes the browser tab on Linux and Windows).
- **A number that is infinite or none** (0 / 0) never gets to the graphics card. What had it is left out of the picture, and `orc_problem` says what it was and in which step. A solid or a ray with such a number touches nothing.
- Jump forgiveness: a press counts up to 6 steps after an edge and 7 before landing (`hero.steer.late_steps`, `early_steps`). Letting go early makes a small hop.
- `kit.walls(13.0, 13.0, 2.4, 0.3)` is four walls round a room of that size inside; `kit.room` has the floor too, first in the list.
- **Tilted ground:** `kit.ramp(from, to, wide, thick)` is a block whose top goes from one place to the other, so lay `from` on the floor and `to` on the edge above. Any solid can be tilted: `kit.block(at, size).turned(kit.turn_about(kit.RIGHT, 0.3))` rises ahead, and `.facing(yaw)` turns that round to where it is to rise. `turned` puts its turn in place of the one before; the yaw comes after it. For a part of a ship leave the yaw at 0: `.moved_to(ship.at.plus(ship.turn.apply(there))).turned(ship.turn)`. Rays, `touches`, `bounds`, the walker, the camera and `p.solid` all go by it.
- Walkers keep their horizontal speed on ramps up to about 45 degrees. They slide down steeper faces and can follow a leaning wall along a banked floor.
- A capsule has two round ends. `kit.capsule(at, 0.3, 1.8)` stands upright, 0.3 metres in radius and 1.8 metres high including its ends. At a diameter or less it is a ball. A longer capsule draws as three things, all painted by the same `p.of` and `p.old`.
- **Boxes** up to 3 high are bars and marks and get round ends; dark ones from 5 high are panels, with an edge and depth. Everything else stays as it is.
- **Preparing signs before play.** A map or a row of shadowed boxes can make the browser compile shaders on the first key. To paint them behind the loading screen, write `fn signs(g: Play) -> kit.Words` using the same text, boxes and icons as in play. Leave out controls and images. Return `kit.Words.new()` when there is nothing to prepare. Put this optional export in a file of your own in `game/`.

```blood
@export("orc_first_words")
pub fn orc_first_words(h: u64, mut out: [u8]) -> u32 {
    plain.first_words<Play>(h, mut out, signs)
}
```

- **Icons and images:** `p.words.icon(corner, x, y, size, color, path)` draws a one-colour SVG path on a 100 by 100 field (only `MLHVCSQTAZ`, digits, space, comma, point and minus, up to 1,500 signs). `p.words.image(corner, x, y, w, h, file, dim)` draws a `.webp`, `.jpg` or `.png` below `assets/` fitted into a `w` by `h` box (`dim` 1.0 is full brightness; e.g. 0.35 dims and desaturates an unavailable skill). Every image file needs its line in `CREDITS.md`, and `orc see` waits until images have decoded and tells when an icon or image runs out of the picture.
- **Words that float:** `p.float_text(at, size, color, text)` puts words without a ground at a place in the world, for example the damage of a blow that rises for half a second. They stay where they are and count among the ten labels.
- **Labels over places in the world:** `p.label(at, size, color, text)` places words over a 3D point on a fitted dark ground, nearest first, moved up so they never overlap, ten at most, none behind the camera or off-screen.
- **Bars over places in the world**. `p.bar_at(at, 8.0, 1.2, health / limit, kit.rgb(0xDE623E))` puts a bar at a 3D point. The nearest sixteen make room for labels and each other. Like labels they show through walls, so check `kit.can_see` first if needed.
- **Pointer over a box (`kit.over` / `kit.over_at`):** in `step`, `kit.over(i.now, x, y, w, h)` checks whether the arrow is on a `.Middle` box of that place and size, and `kit.over_at(i.now, corner, x, y, w, h)` checks `.Middle`, `.Top` or `.Bottom`. Needs `.mouse(.Point).even()` in `about()`, and matches `kit.placed` in landscape windows (`width >= height`, where the shorter side is the height); left/right corners depend on window width and return `false`.
- **Text has size 4 or more**, 5 for what counts: 4 is 14 pixels in a picture 360 high. Few words, numbers first.
- **Reading a page**. `p.words.wrap(4.0, 64.0, note)` keeps blank lines and breaks long words between letters. With a font of your own it guesses 0.62 times the size per letter. `let total = p.words.paragraph(.Middle, 0.0, -18.0, 64.0, 4.0, kit.rgb(0xEFE8D8), note, page * 8, 8)` draws up to eight lines and gives the count for the whole note. Count pages from zero. Leave out the last two numbers for the first 100 lines. For a very long text call `wrap` once, keep the lines and draw a page of them with `text`.
- **Letters of your own**: `.font("NAME.ttf")` in `about`, one .ttf below `assets/`, for all of `p.words`. The kit's stand in for signs that it hasn't. `p.words.width` gives `.None` then, so give your boxes a width by hand. It needs its line in CREDITS.md, and many licences of fonts, the Open Font License too, want their whole text to go along: put it into CREDITS.md, which every published game shows. If its figures aren't equally wide, numbers that count jump. A file that is missing or broken is told by `orc see` and `orc check`, and the words are then in the kit's letters.
- `haze` is how far one sees, in metres; 0 is for ever.
- Set `p.haze_start` to leave this many metres clear before haze and low mist begin. The default is zero. Banks of fog keep their own positions.
- `Picture.film_contrast` (-0.8 to 0.8, default 0) changes the contrast of the temporal film. Positive values deepen shadows and lift highlights before the shoulder. Set exposure first. Use `vivid` for colour. `Picture.film_black` adds a neutral black point in linear light (0 to 0.02, default 0).
- With temporal film, `p.vivid` adds colour without moving the grey scale. Zero keeps the original colour. One doubles the difference from grey until the darkest channel reaches black.
- **Words don't hide what they are about** on a title or at the end: `p.camera = kit.camera_beside(from, to, 50.0, 0.5)` puts what it looks at in the middle of the right half, whatever the window's shape, and the left half is free for a panel. `own.mix(beside, k)` glides there from the game's camera.
- **Named scenes** for looking at a late fight, a boss or a full inventory without misusing seeds: override `fn scenes() -> Vec<str> { ["crowd", "boss"] }` and `fn scene(mut g: Self, name: str) { .. }` in `impl kit.Game` (at most 32 names, 1 to 64 characters, single spaces inside, no `#`). `scene` runs once right after `start` before the first step. Open or test one with `orc see --scene boss`, `orc speed --scene crowd`, `orc open --scene boss`, `orc play --auto --scene crowd`, or `scene crowd` at the top of a `.play` file. `orc check` runs every scene for a second and draws one picture (and emits a `LOOK` if a scene still matches the usual start). Published pages ignore `?scene=`, and saves skip active scenes — note that scene names and setup code stay in the published `game.wasm`, so do not put secret endings there.

- **Hits that are felt:** when a blow lands, all stands still for some hundredths of a second and the camera shakes. `hit: kit.Impact = kit.Impact.new()` in the struct, and then
  ```blood
  let .Some(i) = g.hit.step(i) else { return }   // the first line of `step`: `.None` while all stands still
  if struck { g.hit.lands(1.0) }                 // 0.3 a light blow, 3 steps; 1 a heavy one, 6 steps
  let eye = g.eye.seen(g.hit.between(p))         // in `draw`, for a camera that follows
  p.camera = g.hit.seen(eye, mut p)              // before anything that moves
  ```
  For a moving camera use `g.hit.between(p)` in place of `p.between`. It gives 1 while the game stands still. By the time `g.hit.seen` holds the rest of the picture, the camera is already in place.

  If a menu can also stop the action, save the game clock before the step and set `g.hit.stood = g.clock == before` afterwards, even when the rules return early. Call `g.hit.step(i)` each step so a menu can still read its keys. While `stood` is true, `seen` holds `p.between` at 1.

  What is pressed during the stop is pressed in the first step after it, so no roll and no second blow is lost, and the turn of the mouse isn't either. Count whatever is a rule, such as poison that hurts every half second, in the steps that go on, and not by the number of all steps. `p.time` goes on: sparks, dust and sound by it make the hit. For a player who wants less motion the shake is left out by itself and the stop stays.

- **Slow motion:** the world takes fewer steps, each still 1/60 s, so a jump is as high at quarter speed. The aim stays at full speed when the camera is called every host step, and only the walker or an enemy inside `.Some`. `slow: kit.slowmo(0.25, 12)` and `was: kit.Vec3` in the struct, and then
  ```blood
  if g.slow.step(i, want) is .Some(sim) {
      g.was = g.hero.at
      g.hero.step(wish, sim.pressed(JUMP), sim.holds(JUMP), g.level)
  }
  // every host step: the camera goes along with where the hero is seen, which glides, while hero.at moves only when the world does
  g.eye.step(g.was.mix(g.hero.at, g.slow.between(1.0)), i.now.look_x, i.now.look_y, g.level)

  // in draw: `b` for what steps inside .Some, and p.between for what steps every host step, as the camera does here
  let b = g.slow.between(p.between)
  let hero = g.was.mix(g.hero.at, b)
  p.camera = g.eye.seen(p.between)
  p.time = g.slow.time(p.between)
  ```
  At full speed `b` is `p.between` itself. A camera that steps inside `.Some`, too, is drawn with `b`; then the mouse turns it only when the world steps.
  Hold loops and set `s.mix` and `s.muffle` in every host step, outside `.Some`, with `kit.How { pitch: g.slow.pitch() }` for the loops: a loop ends in a step that doesn't hold it, and a channel opens again in one that says nothing. Sounds that play once may stay with the world.
  What is pressed on a skipped tick is pressed on the next one that runs, as with a hit. `g.slow.pitch()` is 1 at full speed and 0.625 at quarter speed, for `kit.How`. Breath and who is slowed stay with the game.

## Ladders and lines

Keep a `kit.rail_rider()` with a walker and a list such as `[kit.ladder(base, 4.0, normal), kit.zipline(top, end)]`. Call the rider every step, including the twelve steps after release when the hands cannot grab again.

```blood
if grab { let _ = rider.grab_nearest(mut hero, rails, 1.2) }
let riding = rider.active()
rider.step(mut hero, along, fast, jump_off, rails, level)
if !riding { hero.step(wish, jump, held, level) }
```

Positive input climbs or moves towards the far end. A zipline always runs downhill. The rider moves into place over several steps and lets go if a wall blocks the way. On a rope set its `normal` to the way the rider faces before calling `step` to jump off. The rider checks the way along the rail and across the ladder top.

## Footprints

Keep `tracks: kit.Trail` in the game, starting with `kit.trail(64, 720)` for up to 64 prints lasting 720 steps each. In `step`:

```blood
g.tracks.step()
if in_mud { g.tracks.coat(mud_tag, 4) }
if g.eyes.stepped {
    if g.tracks.stamp(g.hero.at, g.hero.steer.velocity, g.hero.ground_surface.tag, g.left) { g.left = !g.left }
}
if g.tracks.seen_by(g.guard_eyes, g.guard_at, g.guard_yaw, g.level) is .Some(mark) {
    g.memory.told(mark.at.plus(mark.way.times(2.0)), .Sight)
}
```

Draw `g.tracks.marks()` oldest first. `strength` fades both with age and with each stamp of the coat. After four stamps the ground tag returns. `clear()` wipes the prints and the coat.

## Finding a way

Give a crowd one `kit.Ways`. In `start`, make it with `kit.ways(level, 0.4)` from the fixed solids and the walkers' radius in metres. In each step, take all the places before moving anybody, so the first and the last see the same crowd.

When a door opens use `g.ways.remove_solid(index)`. To close it use `g.ways.replace_solid(index, door)` at the same index. Both return false on failure. For a new wall, `g.ways.add_solid(wall)` returns its new index or `.None`. Keep the collision list in step with the map, leaving other indices in place. Call `lead_to` again before asking for a way.

The grid stays where it was. Make a new map to extend it. Changes normally rebuild just the affected fields on demand. After more than 2048 old spots have accumulated, the map drops all cached spots.

```blood
g.ways.lead_to(g.hero.at)
let places = [w.at for w in g.pack]
let room = kit.apart_all(0.4, places)
for k in 0..g.pack.len() {
    let way = g.ways.from(places[k])
    g.pack[k].step(way.plus(room[k]).at_most(1.0), false, false, g.level)
}
```

`apart_all` answers for the whole crowd at once and looks only at who stands near. `kit.apart(k, 0.4, places)` gives the same for one of them, to the last bit, but looks at everybody: with a thousand walkers, asked for each, that is a million looks in every step.

**A crowd at a goal:** the lines above are right for a crowd on its way. Where it is to stop, for example round the hero, it would press on for ever, and pressed together it trembles: everybody answers at once to where the others stood. A `kit.Herd` in the game's state remembers who has arrived:

```blood
// in `start`: herd: kit.herd(0.4), and g.herd.stops = 1.4 when somebody stands at the goal
g.ways.lead_to(g.hero.at)
let go = g.herd.step(g.ways, [w.at for w in g.wolves])
for k in 0..g.wolves.len() {
    g.wolves[k].step(go[k], false, false, g.level)
    g.figures[k].step(g.wolves[k].at, g.herd.looks(k))
}
```

They press on as long as that brings them nearer, then stand, and go again when the goal moves away. `looks(k)` is where number `k` faces: where it goes, turning softly, and at rest as it came. Who has somebody close ahead slows down, so a dense crowd comes after a running hero more slowly than one of them alone, and falls behind. When the goal jumps far away, all set out at once, and the last of hundreds arrive much later than the first. Where they are to stay at the hero's heels at any price, the lines further up keep up better, but there they stand in each other and tremble. `arrived(k)` is true for who stands there: play its `Idle`. When one is gone, call `g.herd.leave(k)` together with taking it out of your list. `g.herd.save("herd", mut s)` and `load("herd", 200, s)` go into the game's save.

`from(at)` gives a level direction of length one, or zero at the goal and where there is no way. `far(at)` gives about how many metres on foot, or `.None` out of reach. The map counts out from the goal until `reach` (40 metres by default, at most 1000). It counts again when the goal changes cells or floors, or you change `reach`.

The map samples the ground every half metre (down to a quarter for narrow walkers). A place needs 1.6 m of headroom. It keeps up to four floors per cell, the lowest first. A gap or a ledge finer than a cell can escape it. Keep using the walker's collisions. It looks at up to 4096 cells each way round the middle of the level, in patches of 16 by 16 as they come into reach.

## Changing posture

Start with `kit.stance()`. Before walking choose `.Stand`, `.Crouch`, `.Crawl` or `.Squeeze`. Use the resulting speed and height, even if the change was blocked.

```blood
let pace = stance.step(mut hero, want, level)
hero.steer.speed = 6.0 * pace
hero.step(wish, jump && stance.now == .Stand, held, level)
eyes.high = stance.eye_high()
```

Use `step_on` with the same ground as the walker. A wider posture can move the walker a little away from a wall or up a slope. A crawler may get as far as a crouch under a low ceiling. In that case `stance.blocked` stays true.

## Ground and cover

For a slide down a slope use `gravity.on_plane(normal)`. It takes away the part across the surface and keeps the speed along it. The normal can have either sign and need not be one metre long. With no direction the vector stays as it was.

Give ice a tenth of the usual grip with `floor.of(kit.Surface { tag: 1, grip: 0.1 })`. The walker takes ten times as long to get up to speed and to stop. Grip defaults to 1. Negative or non-finite grip counts as 0. In the air only `hero.steer.air_grip` counts.

Somebody with weight speeds up, brakes and turns round each in their own time. Four numbers of `steer` take the place of `grip`, all 0 and off at first:

```blood
// a person who runs 4 m/s: there after 0.36 s, stops in 0.2 s and 0.4 m, runs the other way after 0.3 s
hero.steer.speed = 4.0
hero.steer.push = 11.0
hero.steer.brake = 20.0
hero.steer.against = 20.0
hero.steer.swerve = 5.0
```

`push` speeds up, in m/s². `brake` counts when nothing is wanted or `speed` has become less. `against` counts from the moment the wish points against the way until the new one is run. `swerve` turns the way he goes to the way he wants without costing speed: with 5 two thirds of a turn are done after a fifth of a second, with 10 after a tenth. With any of them he also keeps his speed in the air while nothing is wanted. `hero.steer.ahead(want, 0.3)` gives how far he will have gone in 0.3 seconds if he goes on wanting this, and how fast he is then, over open, level ground.

The game decides what `tag` and `bounce` mean. Both start at zero. For low rocks that stop feet but let arrows through, give those rocks tag 2 and build a second list once when laying out the level.

```blood
let cover: Vec<kit.Solid> = []
for s in level { if s.surface.tag != 2 { cover.push(s) } }
// Each step, walk among all the rocks and shoot only against cover.
hero.step(want, pressed, held, level)
if shot.first_ball(0.05, cover, far) is .Some(hit) {
    // hit.which counts in cover. A bounce of 1 keeps the speed.
    velocity = velocity.minus(hit.normal.times(2.0 * velocity.dot(hit.normal))).times(hit.surface.bounce)
}
```

For a spring pad with tag 3, after stepping check `if hero.on_ground() && hero.ground_surface.tag == 3`. Set `hero.steer.velocity.y = 12.0` and `hero.stands_on = .None` to launch the walker.

## Catching a ledge

Keep a `kit.ledge()` with the walker. Try a vault before walking spends the jump. In the air, the same call catches a rim near the top of a jump or on the way down.

```blood
if ledge.active() {
    ledge.step(mut hero, side, ahead, jump, drop, level)
} else if !ledge.try_grab(mut hero, wish, jump, level) {
    hero.step(wish, jump, held, level)
}
```

Use `grip_at` for the hands and face away from `wall_normal`. The feet ease into place after a catch. A rim that moves or vanishes is let go. Press forward to climb, or jump sideways or back to leave the rim.

## Driving

Start with `let car = kit.vehicle(at, kit.vec3(1.9, 1.3, 4.2))`. The place is under the middle of the chassis. The size gives width, height and length in metres. Brake to a stop and keep braking to reverse. The handbrake lets the tyres slide. Grip affects braking and sideways slip. A lift carries a car up, but a moving deck does not carry it sideways. The suspension can climb a low kerb, up to about half a metre for this car. A lower car needs a lower kerb. To stop this car, make a barrier at least 0.6 m high.

```blood
let hit = car.step(throttle, steer, handbrake, level)
if hit.bumped && hit.impact_speed > 6.0 { crashed = true }
```

For a mesh or heightfield add it last with `car.step_on`. Use `car.wheels()` to lay tracks. Draw a model with its origin at the bottom, at `car.seen_at(p.between)` with `car.seen_turn(p.between)`.

## Shores, rivers and boats

All of this goes with `kit.Water`, the sea that the rules know: see "Water that lifts things" below.

**Shores and rivers:** tell the water what it lies in, and the rules and the picture know it.

```blood
fn basin() -> kit.Basin {                                           // in `impl kit.Game`; asked for once
    kit.basin(kit.vec3(-200.0, 0.0, -200.0), 2.0, 201, 201, LEVEL, { x, z => ground(x, z) }).with(brook())
}
waves: kit.Waves { basin: Play.basin() }                            // in start
fn brook() -> kit.River {                                           // cuts from bank to bank, one after the other downstream
    kit.river([
        kit.RiverCut { at: kit.vec3(0.0, 12.0, -80.0), wide: 5.0, deep: 0.6 }
        kit.RiverCut { at: kit.vec3(4.0, 11.2, -60.0), wide: 3.5, deep: 0.8 }
        kit.RiverCut { at: kit.vec3(3.0, 7.0, -52.0), wide: 3.0, deep: 0.3 }
    ], 2.5)                                                         // cubic metres of water a second
}
```

- `here.depth` is now how much water stands over the ground, `here.kind` is `.Sea`, `.River` or `.Dry`. The waves get lower where it is shallow, and low ones come in to the shore, break and run up the beach. What they reach stays wet.
- The corner, the metres between two points and how many there are along x and z: 2 m is right for a shore that one walks on. Beyond its edges the ground goes on as it is there, so let the edges lie in deep water or far inland.
- The same water goes through each cut of a river: it runs fast where it is narrow or shallow, is slow in a pool, and turns white where it falls. Lay the ground under it, `deep` metres below the height of the cut. Where it ends at the level of the sea it takes its waves, without a step.
- From measured numbers or from a simulation of your own, `kit.river_of(cuts, across, cells)` takes height, depth, current and foam for each point.
  To follow a measured current more closely, use `river.charted(0, drift)` and name its pictures in `fn river_maps() -> Vec<kit.RiverMap>`.
  Put one `kit.Drift { beat, first, second }` at each cut. The beat advances by one between alternating lines.
  Each line keeps its speed in metres per second until its share reaches zero. Use positive speeds and set `uneven` to zero.
  The rules and the ribbon include the same lift over a long drop, up to 17 cm. Near the eye the ribbon rounds crests within 5 cm of the surveyed triangles. Cell depths measure from the surface to the bed. Use negative depths on dry ground. At a falling sheet, subtract `RiverPoint.lift` from `cell.deep` to get the thickness of water above the air gap.
  The file layout is below.
  Bubbles from each wet cell travel with the current into the rows below, fading faster in slow water. A dry row stops the trail. This changes only the picture. Set `river_foam` to zero for clear water and `riffles` to zero to keep just the measured surface and wakes.

**Water round the camera.** Alongside `waters`, give the game
`fn tides() -> bool { true }` to let waves run up the shore and the
current part round solid things. Supply the ground in `basin`. The
picture looks down at that ground, river cuts and solid triangles,
including planted copies. A deck over 40 cm clear lets water through.
These obstacles stay put. For a moving body use `p.stirs`, or
`p.hollows` for a boat. With `p.ripples`, the two pushes in each step
also part the water and leave a wake. Mark the same bodies' stirs
`local` so they do not push twice. Where the water breaks it carries foam and
air downstream, even after the rush is over. A charted current already
includes a steady fall and its foam. Only a change from that current
adds lift, slope, speed, foam or air. A receding wave leaves a wet
line that fades as the grains dry.

The square is 40 m across. It has 288 cells across at cinema, 224 at
high and 160 at medium. Low leaves it out. It follows the eye in
strips of about a metre to reuse the bed. The last four metres fade
back to the waves and river. Give `p.time` in seconds, including the
part of a step drawn. A first view or a cut warms up 100 steps.
A quiet inland reach can start straight from its chart. The water
runs on the card and leaves the answers of `Waves.at` alone.
Run `node tools/test-tide.mjs` in the engine to test the card.

**What goes through water:** each foot, swimmer and keel gets a `kit.Wake`.

For a body that stays in a stream, call `g.waves.part(at, speed, wide, here)`
after `go` each step. Supply its speed over the ground, width in metres
and the local `WaterSpot`. Even at rest the body parts a running stream.
`Waves.at` includes the bow and hollow until the next `go`. The usual
`p.stirs` draws them and the two diverging crests. With tides enabled
the current carries away the foam.

```blood
let struck = g.steps.wade(mut g.waves, foot, 0.16)                   // in each step: its lowest point, and metres across
if struck > 1.2 { g.splashed = foot ; g.splashed_at = g.clock }     // it has just come down in the water, so many metres a second fast
g.man.steer.speed = 4.4 * here.pace()                                // the deeper, the slower; here.carries() is how the current takes it along
p.stirs = g.waves.stirs()                                            // in draw
p.splash(g.seed, g.splashed, since, 1.0)                             // drops and mist, `since` in seconds
```

- If you already have `let here = g.waves.at(foot)` this step, use `g.steps.wade_in(mut g.waves, foot, 0.16, here)` to share that sample.
- It leaves rings that run out, and many of them make a wake. `g.waves.stir(place, 0.5, 0.08, 0.6)` is one by hand, for a stone that falls in: metres wide, metres high, and how much foam stays for a while. There are 64 at most, each for 4 s. They lift what swims, too.

**A moving patch of ripples.** With `waters()` and `clusters()` on, keep a `kit.Ripples {}` in the game. Call
`r.step(tick, centre, flow, [left, right], weights)` once each game step, then set `p.ripples = .Some(r.clone())`.
A `kit.Plough` gives position, speed over ground, radius in metres and strength of an impact on that step.
Leave its radius at zero when clear of the water. Pass `true` last to `wade` for these bodies so their rings only draw outside the patch.
The two grids have cells of 2.5 and 1.25 cm and move with the current. A new view can replay the last 64 steps.
For each grid give `kit.RippleWeights` the acceleration per metre of height at each offset from (0,0) to (6,6),
row by row with the shorter distance second. Include the centre. The weighted sum over all reflections should vanish for flat water.
Choose stable weights for 60 steps per second. The picture adds at most 1.9 cm to the water height.

**Lit cards and spray.** Return three PNG names from `Game.light_sheets()`. The first holds light from right, left and above in RGB,
with coverage in alpha. The second holds light from below, in front and behind, with glints in alpha. Use linear values and
straight alpha in both. The third holds motion to the next frame in red and green. Half means still, one means
`LightStrip.motion` cells right or down. The motion picture may be smaller with the same proportions.
Push a `kit.LitCard` into `p.lit_cards` with a strip, a position, width and height in metres and a fractional frame starting at zero.
Cells run across, then down. A negative width mirrors the strip. Use `floor` for a soft cut at a given height.
For flying drops push a `kit.Spray` into `p.sprays` with age in seconds and up to 60 drops. A steady source can add mist and wind.
Set `bursts: true` to throw groups of drops from a steady source. Set `crown` to a height in metres to use
the last 16 of the 60 places for a torn rim. It opens once on impact or follows a steady source.
For a wave hitting a wall, use `bursts: true` without `steady`. Give `speed` the direction of the spray,
`crown` its height and `lift` the takeoff speed of the highest drops. They leave no rings on a moving crest.

`Water.rain` from zero to one wets exposed tops and sides. Water runs down nearby stone.
On layered ground the blue height
channel decides where water collects. Flat hollows darken first, then reflect the sky through expanding rings.
The wetting uses the same texture reads as dry ground and needs no extra pass.
For water that stays after the rain, give a ground mesh with `.Layers` a `basins` entry for each corner.
Use the depth in metres to the lip, from 0 to 1, with zero on the banks. Alongside `p.water`, set
`p.puddles = .Some(1.0)` for full pools. Keep the fill in the game and lower it to zero to dry out
the top 3 cm. Only marked hollows fill this way. The height picture shapes the rim. Rings follow
`Water.rain` and stop as soon as it clears. Leave `p.puddles` out for the height picture alone.
Set `p.sea_spray = true` for rain to strike the sea and wind above 11 m/s to tear spray off crests.
For falling rain, give a `.Rain` emitter the width of the drop in metres (try `size: 0.0015`)
and the exposure time in seconds (`trail: 0.02`). Set `collide: true` for small crowns on solid surfaces.
On water and solids the rim rises 3 to 8 mm and lasts 30 ms. A single jet follows it for 60 ms.
It uses the water's rain and wind on high and cinema when the eye is within 14 m above sea level.
Allow up to 256 of each kind in one picture. Spray alone needs no files. Cards draw in the order supplied.
When leaving out distant sources in draw, use `let eye = p.inspection ?? p.camera` after setting the game camera.
This includes the free camera used by tools. Keep setting `p.camera` as usual.

**What swims:**

```blood
g.boat = kit.afloat(at, kit.boat_hull(5.6, 1.5, 0.55), 190.0)        // in start: long, wide, high, and kilograms. Or kit.box_hull(size)
g.boat.tie(post, kit.vec3(0.0, 0.3, -2.6), 2.0)                      // a rope, to a place at its bow; its front is -z
g.boat.step(g.waves, g.water.wind)                                   // in each step
p.add(kit.Thing { shape: .Model(0), at: g.boat.seen_at(p.between), turn: g.boat.seen_turn(p.between) })
p.hollows.push(g.boat.hollow(p.between))                             // no water is drawn inside it
```

- It lies as deep as its weight of water, pitches and rolls with the waves, drifts with wind and current, and rights itself unless it is pushed over too far. `g.boat.push(place, shove)` is a blow or a weight, in kilograms times metres a second.
- The hull displaces water even upside down. A capsized boat can stay afloat with its keel up. If it takes on water, the game can add that weight to `g.boat.kg`.

### Choosing water

Start with `kit.Water.calm()`, `.breeze()`, `.fresh()` or `.storm()`. Each returns a whole `kit.Water`. To go from a breeze to a rainy storm, change it in small steps and give the painter the same water and time.

```blood
let storm = kit.Water { rain: 0.85, ..kit.Water.storm() }
g.water = g.water.mix(storm, 0.002)
g.waves.go(g.water, g.clock.to_f32() * kit.STEP)
let here = g.waves.at(g.man.at)
```

`here.level` is the surface in metres, `here.depth` its height over the bed, `here.flow` metres a second, `here.normal` up from the surface. `here.kind` is `.Dry`, `.River` or `.Sea`. `here.tint` gives the deep colour before lighting. `here.wet` runs from 0 on dry land to 1 under water. A wet bank can still be `.Dry`. To tell whether a boot is in it, check both the kind and the boot's height against `here.level`.

| What to set on `kit.Water` | What changes |
|---|---|
| `level`, `seed` | Height at rest in metres and the arrangement of the waves. Keep the seed while changing weather. Make the basin for that level. |
| `wind`, `fetch` | A horizontal vector in metres a second and the metres of open water the wind came over. Zero wind and zero swell give a mirror. |
| `high`, `chop`, `straight` | Multiply wave height by 0 to 4. Turn crests from round at 0 to pointed at 1.15. Use 0.3 for waves going many ways or 3 for long ranks. |
| `swell`, `swell_way`, `swell_long` | Old waves from afar, their height in metres, travel direction and spacing from 8 to 200 m. |
| `shore`, `period`, `run_up` | Multiply surf height by 0 to 4. Breakers are 3.5 seconds apart in a breeze, slower in a storm. By default they climb 0.28 of the wave height, at most 0.9 m. |
| `damp`, `edge` | Wet another 0.07 m above the run or the local level of a river. Sand dries behind each breaker and the wet line on nearby posts follows the long waves. Let the cuts reach the dry ground to show wet banks. Fade the picture over 0.12 m of depth. For no wet strip use `run_up: 0.0, damp: 0.0`. |
| `color`, `bed_tint`, `absorbs`, `glow` | Deep colour, tint of wet stones, light lost per metre of red, green and blue (0.69 takes half), and low sun through the crests. Use white for a bed already painted wet. |
| `river_bed` | Optional tint for the ground under a river. Set it to `.Some(kit.rgb(0xB8C5B0))` for clearer water over green stones. It fades to `bed_tint` at the mouth. |
| `dive` | Off by default. A submerged camera sees light fade through water, a moving window into the air and the bed below. Within two metres above water it also sees reflected sunlight under low overhangs and on the sides of posts in the sea. `net` sets its strength. |
| `foam`, `foam_color`, `foam_lasts` | Wind foam from 0 to 4 times the usual share, colour of froth and seconds to about a third of the old foam. The streaks disappear after three times `foam_lasts`, at most 20 seconds. River cells and wakes carry their own foam. |
| `mirrors`, `land`, `net` | Reflection strength, share of the reflection taken by land in the picture, and strength of the sun's moving pattern on the bed. Each runs from 0 to 1. |
| `gusts`, `rain` | Patches of wind and rings from rain, each from 0 to 1. Gusts leave smooth lanes between groups of waves and break up distant reflections. Draw falling rain separately. |
| `bank_shade` | Between 0 and 1, how much of the surrounding light takes the tint of the bed in water less than 1.35 m deep. White leaves the light alone. |
| `surf_foam`, `river_foam`, `riffles` | Foam at the beach, foam in rapids, and small ripples on the stream. Each runs from 0 to 4, with 1 the usual amount. They leave the rules and the wakes alone. |

### Linear river maps

For a 1024 by 128 strip, give 512 cuts with 64 cells each. Sample the centres of texels 0, 2, 4 and so on in each direction.

```blood
fn river_maps() -> Vec<kit.RiverMap> {
    [kit.RiverMap { file: "rapids.bin", along: 1024, across: 128, tile: 512 }]
}
```

Store the pictures in that order in a single file under `assets/`, with no header or padding.
Columns run downstream, rows start at the left bank. Both lengths are multiples of 128 up to 8192.
The square tile side is a multiple of 256 up to 4096. Each byte picture has four linear channels
and eight sizes, largest first, halving the dimensions each time. Keep all sizes of one picture together.
Do not apply a colour transfer function, multiply by alpha or compress the blocks.

| Picture | Size | Channels in order |
|---|---|---|
| Current | along by across | (downstream speed + 2) / 10, (speed to the right + 4) / 8, foam / 1.5, air / 1.5 |
| Relief | along by across | slope downstream and across, square root of unrest in metres / 0.40, depth in metres / 2.5 |
| Drift | half of both dimensions, one size only | seconds and transverse metres from the first line, then the same for the second line. Four little-endian half floats |
| Lace | tile | coverage rank, bubbles, clump rank, height |
| Heaps | tile | two slopes centred at half, height rank, drops |
| Ripples | half a tile | two slopes centred at half, height, spare |

Encode each relief slope `s` as `0.5 + 0.5 * sign(s) * sqrt(abs(s) / 2.5)`.
Clamp the byte channels to zero through one, multiply by 255 and round. Speeds are metres per second.
All water shares the first map's lace and heaps. A game without maps makes both at start.

For a spring or pool use slow cuts and a deep, wide bed. For a fall lower successive cuts and narrow them. A cut normally lies square to the line between the previous and next centres. Where one bank widens suddenly, give `RiverCut.down` the horizontal direction downstream, square to the measured cut. Keep neighbouring cuts from crossing. In `kit.river_of` a `RiverCell` gives the height over the cut, depth, speed downstream and to the right, foam and local wave height (`over`, `deep`, `along`, `aside`, `white`, `uneven`). A negative speed makes an eddy. End at sea level for a mouth without a step.

In a game using temporal reconstruction, `p.display.water = .Some(3)` chooses Cinema for the sheet and reflections. Use 0, 1 or 2 for low, medium or high. Map sizes follow the opening level, so changing detail while walking needs no new maps. Neither the picture size nor this choice changes what floats.

## Ground made of triangles

Build a collider once from numbers in the game. Keep it alongside the list of solids for walls, lifts and other things that move. The collider uses world coordinates, in metres. Drawing it is up to the game. Reading a model from a file in a step would make a replay depend on that file.

```blood
let stone = kit.Surface { tag: 4 }
let .Some(cave) = kit.mesh_collider(mesh, stone) else { .. }
let .Some(hills) = kit.heightfield(origin, 1.0, cols, rows, heights, stone) else { .. }
if hills.sample(x, z) is .Some(h) { height = h.at.y }
if cave.ray(shot, 30.0) is .Some(h) { triangle = h.which }
if cave.first_ball(shot, 0.1, 30.0) is .Some(h) { contact = h.at }
hero.step_on(want, pressed, held, solids, hills)
let moved = kit.slide_on(middle, radius, go, velocity, solids, cave)
```

- A mesh collider keeps the triangle numbers in the order of the mesh's indices. A tree of boxes skips whole groups of triangles at once. Set the surface of one triangle with `cave.set_surface(i, ice)`. It returns false for a missing triangle. The coordinates and indices must be valid. A triangle with no area is left out.
- In a heightfield, `cols` and `rows` count vertices. Both must be at least two. The heights go from left to right along +x, then to the next row along +z. They are relative to the origin's height. The spacing in both directions must be positive. Each cell has a diagonal from its corner with least x and z to the one with greatest x and z. A sample gives the point on the triangle and the normal there, or nothing outside the grid.
- `hills.cols()` and `hills.rows()` count vertices. `hills.height_at(col, row)` reads a height relative to the origin. `hills.set_height(col, row, height)` returns false for a missing vertex or a bad height.
- In `step`, `hills.dent(at, 3.0, 0.9, 0.15)` lowers the centre 0.9 m and raises a lip up to 0.15 m in the outer quarter of a 3 m radius. It uses x and z and returns true if any height changed. For footprints, use cells no wider than the print's radius. Repeated dents add up, so check `height_at` before digging deeper.
- `hills.mesh(low, high)` builds the same triangles in world coordinates. Draw at the origin with unit scale. Colours blend from low at half a metre below the origin to high from the origin up. Keep the mesh in the game. Rebuild it in `step` when `dent` returns true or a height changes. For a shape in `.Own(0)`, call `p.update_mesh(0, mesh)` in every `draw` after the first change, even if some frames are skipped. See **Changing a mesh** for the size limit and the word the game has to say.
- A ray sees the front, as with `hits_triangle`. A swept ball sees either side. Hits at the same distance go to the triangle with the lower number. When walking or sliding, a solid wins a tie with a triangle. Keep the order of moving solids steady between steps.
- On static ground, `hero.stands_on` and `moved.ground` count triangles starting at `solids.len()`. Read `hero.ground_surface` while on the ground to get the tag and grip without indexing the list of solids.

Ground that rises under a walker by more than `hero.radius` (0.4 m by default) can leave the walker below the surface. After `dent` or `set_height`, lift any buried feet before the next `step_on`. On flat ground this is enough.

```blood
if hills.sample(hero.at.x, hero.at.z) is .Some(s) && hero.at.y < s.at.y { hero.at = s.at }
```

On a steep rim, part of the walker's ball can still be inside the slope. Instead, lower the ball from clear air above the new surface. Here 2 m clears the lip and the walker's radius.

```blood
if hills.sample(hero.at.x, hero.at.z) is .Some(s) && hero.at.y < s.at.y {
    let start = s.at.plus(kit.UP.times(2.0))
    if hills.first_ball(kit.ray(start, kit.UP.times(-1.0)), hero.radius, 2.0) is .Some(hit) {
        hero.at.y = start.y - hit.far - hero.radius
    }
}
```

## Loose objects

Each prop meets the level as a ball. For boxes that stack, use `kit.heap`. For a crate made with `kit.prop(at, 0.35)`:

```blood
if holding {
    crate.hold_toward(aim, 14.0, 0.82)
    if throwing {
        crate.launch(ahead.times(22.0))
        holding = false
    }
}
let hit = crate.step(level)
```

For a grip that feels the weight, set `crate.kg` above zero. A heavy object follows more slowly.
Letting go right after picking it up drops it. Only `launch` gives it the full throw.
`hit.impact_speed` is the hardest blow this step, in metres per second. Use `step_on` for hills.
A held prop pressed against a wall reports only the first blow. Call `wake` when the floor
moves or you change the speed. To ride a lift, move the prop with it in the game.
To tip a standing log, call `topple` instead of `step` each step. Put the pivot half the log's
thickness above the floor. Its centre stops level with the pivot.

Move a vortex by its `base`. Apply the wind before stepping a loose prop:

```blood
let wind = kit.Vortex { base: centre }
let push = wind.accel(crate.at)
if push != (kit.Vec3 {}) {
    crate.wake()
    crate.velocity = crate.velocity.plus(push.times(kit.STEP))
}
```


For debris that can fly past the eye, limit its size only in `draw`. At `at = crate.seen_at(p.between)`,
use `let depth = at.minus(p.camera.at).dot(p.camera.ahead)`. Cap the drawing scale at
`(depth - 0.12).max(0.0) / 0.95` and leave it out at zero. Its collision radius stays the same.

## Hinged doors

The hinge is at floor level. At zero yaw the door extends along +x. Start with `kit.hinge_door(jamb, 1.2, 2.2, 0.12, 0.0)`. In each step keep the same slot in the collision list.

```blood
if use_door { let _ = door.toggle(feet) }
if kick { let _ = door.force_open(feet, 12.0, 5.0) }
door.step()
level[slot] = door.solid()
```

A locked door needs `unlock()` or enough damage to spend a positive `lock_hp`. A zero stop on one side lets it swing only the other way. `is_open()` means more than 0.25 radians from shut.

### Moving it by hand

For a shut, unlocked door use `let .Some(handle) = kit.pull_door(door, kit.degrees(90.0), 32.0) else { return }`. Keep this handle in the game and use its solid for the moving leaf. For a drawer use `kit.pull_drawer(shut, travel, kg)`, with the solid where it starts and the vector to the open end. Give a weight over 0 and up to 1000 kg, a door 0.1 to 4 m wide with a swing of 0.01 radians to half a turn, or a slide of 0.01 to 4 m. Both give `.None` for a bad stroke or weight.

A pull adds a share of the whole stroke. Use `handle.pull(1.0)` to open all the way or `handle.pull(-1.0)` to shut. Call `handle.drop()` to leave it where it is. Call `let blocked = handle.step([hero])` each step. If a walker blocks the way it returns `true` and ends the pull. The handle stays put until the next pull. It checks only the walkers' balls. A ball of radius 0.4 m reaches 0.8 m above the feet, so a higher drawer can pass over it. For a wall or a chest in the way, give the handle a shorter stroke. Replace the old solid with `handle.solid()`. The share open, `handle.open()`, runs from 0 to 1.

### Looking at a thing in the hand

Keep `view: kit.Inspect` in the game. Start with `kit.inspect(0.5, true)`. Weight runs from 0 for light to 1 for heavy. Set the second argument for flat things to tip them a little away from the light. Call `g.view.step(i.now, i.holds(TURN), i.pressed(HOME))` each step. Use `.Look` for the mouse. Turn while held and use the wheel to zoom. Home puts it back by the short way. In draw, `let (turn, zoom) = g.view.seen(p.between, p.calm)` gives the turn relative to the camera and the scale from 0.5 to 2.6. Place the thing ahead of `p.camera.at` and turn it by `turn.then(p.camera.turned_as())`. While holding it, leave the look out of the camera's step or the room will turn too.

## Doors, things to take, people
A game with a key for "use" says the same thing in three places: what the key does, what the hint promises, and what `orc sense` tells. Write it once. One function of the game lists what is here and what one can do with it now; `kit.Focus` chooses the one that is meant, and all three go by that.

```blood
// in the game: `focus: kit.Focus = kit.focus()`, `cellar: kit.HingeDoor`, `baker: kit.Talk`, `has_key: bool`
fn Play.things(g: Play) -> Vec<kit.Sensed> {
    let all = [g.cellar.sensed("cellar door", USE, g.has_key), g.baker.sensed("baker", BAKER, USE, .Some(LEAVE))]
    if !g.has_key { all.push(kit.sensed("brass key", KEY, 0.1).can("take", USE, 1.4)) }     // name, foot, height; verb, key, reach
    // in a talk nothing else can be done, but all of it is still there to be seen
    if g.baker.is_open() { for t in mut all { if t.name != "baker" { t.cans = [] } } }
    all
}

// in `step`, first: the key does what the last picture promised
match g.focus.deed(i) {
    .Does(d) => {
        if d.name == "cellar door" { let _ = g.cellar.use_by(g.hero.at, g.has_key) }        // .Opens, .Shuts, .Locked
        if d.name == "brass key" { g.has_key = true }
        if d.verb == "talk" { g.baker.meet() }
    }
    .Lacks(d) => g.note = "It needs ${d.lacks}."
    .Nothing => {}
}
if i.pressed(LEAVE) { g.baker.end() }
// in `step`, last, when all have moved, and at the end of `start` and `load`
let _ = g.cellar.step_by([g.hero])
g.level[CELLAR] = g.cellar.solid()
g.focus.look(g.things(), g.hero.at, g.eyes.ray(), g.level)

// in `draw`: place and words from here, the look is yours
if g.focus.on() is .Some(m) { p.words.text(.Bottom, 0.0, 10.0, 4.5, WHITE, m.words(24)) }
// in `impl kit.Game for Play`
fn senses(g: Self, mut s: kit.Senses) { s.me(g.hero.at, g.eyes.yaw) ; s.all(g.things(), g.focus) }
```

A whole small game with a door, a key under a cup and somebody who knows about it is `door-key-person`. It lies in the engine's own repository, with the skill, among its `examples`; a game doesn't bring it along.

- **Which one is meant:** in reach, at most 35 degrees beside the middle of the view, nothing in between, and of those the one nearest to the middle. The chosen one stays until another is 5 degrees nearer, so the hint doesn't tremble. `kit.focus().within(kit.degrees(18.0))`, set in `start`, is stricter: take that when the game is played on a phone held upright too, for its picture shows no more to each side, and a hint shouldn't speak of somebody who isn't in it.
- **Give it all walls that hide, doors too.** The solid that a thing is made of doesn't hide it. So the place of a notice is on the wall and not in it. Ground made of triangles and hills aren't looked at.
- **Seen from outside:** `kit.focus().from_outside()` and `kit.ray(g.hero.at.plus(kit.UP.times(1.5)), kit.way_of(g.hero_yaw, 0.0))`. Then the way the hero faces counts, not the camera, and not how high or low a thing lies.
- **Reach** is measured as one stands, from the feet to the eyes: a coin on the floor before you is near, a bell on the gallery isn't.
- **Several verbs:** each has its own key, `.can("open", USE, 1.5).can("listen", HEAR, 1.0)`. Of two on one key the first that can be done counts.
- **Broad things:** `.broad(1.2)`, so that somebody who looks at the corner means them too. Doors have it already.
- **Touch and gamepad** need nothing of their own: `.thumbs([USE])` gives a finger the key. So that a finger or a mouse can tap the hint itself, lay a button over it: `p.words.tap(.Bottom, 0.0, 8.0, 60.0, 8.5, USE, m.words(24))`.
- **The words:** `m.words(24)` is "open cellar door", or "open" where that is longer than 24 letters, or "needs a key" from `.cannot("open", USE, 1.5, "a key")`: name what is missing, not a sentence. 24 letters of size 4.5 fit on a phone held upright. Which key somebody has set for an action the game can't know, so say it once at the beginning, if at all.
- **While somebody reads or has a menu open** give `look` an empty list, and nothing is meant.
- **A thing to take** needs nothing of the kit: it is in the list as long as it lies there. Without room in the bag: `.cannot("take", USE, 1.4, "room in the bag")`.
- **A secret** has `.hidden()`: nobody is told of it, no hint shows it, and `Focus` never chooses it. Take that away when it is found.
- **Doors**, `kit.hinge_door(jamb, 1.0, 2.1, 0.06, 0.0).bolted()` for a locked one, are "closed", "opening", "open", "closing", "blocked" or "locked". A locked one says "closed" and that one can open it until `use_by` has tried it: nothing tells more than the player knows. One that is used while it moves turns round. `step_by` waits for whoever stands in its way, so it never goes through anybody. For people who aren't walkers give it `kit.walker(at)`. Draw the leaf from `door.solid()`, or as a model from `door.hinge`, and the frame as a thing of its own: then `orc sense` knows that the leaf is this door.
- **People** are "silent", and in a talk "listening", "thinking" or "speaking". `meet` and `end` make a talk; `g.baker.ends_beyond(far, 3.0)` ends it when the player has walked off. Whoever leaves before the answer has asked nothing. What others overhear is `kit.Noise`, in `sense.blood`.
- **Saves:** `g.cellar.save("cellar", mut s)` and `g.cellar.load("cellar", s)`, the same for `kit.Talk`. `Focus` needs none: call `look` at the end of `load`.
- **The model, the sound and every rule of the story are yours.** `use_by` says what happened, `door.slammed` when it falls shut.

## Locks

`kit.keypad`, `kit.dial_lock`, and `kit.pin_lock` are a 3x4 keypad, the dial of a safe, and a lockpick. They need no actions beyond the directions, use, and back. Step one and draw it only while it is open.

```blood
// in `start`:
let pad = kit.keypad("0451")

// in `step`:
let outcome = g.pad.step(i.pressed(LEFT), i.pressed(RIGHT), i.pressed(UP), i.pressed(DOWN), i.pressed(USE), i.pressed(BACK), i.now)
match outcome {
    .Opened => { g.pad_open = false ; s.play(.Win, kit.How {}) }
    .Wrong => s.play(.Hit, kit.How { pitch: 0.6 })
    _ => {}
}
// the dial of a safe, `kit.dial_lock(40, [8, 32, 4])`: right to 8, left to 32, right to 4, with use at each
let outcome = g.dial.step(i.axis(LEFT, RIGHT), i.pressed(USE))
// a lockpick, `kit.pin_lock(seed, "cellar door", 0.5, 3)`: steer the pick, then hold use
let outcome = g.pin.step(i.axis(LEFT, RIGHT), i.holds(USE))

// in `draw`:
if g.pad_open { g.pad.draw(mut p.words) }
```

- **Mouse and finger** need `.mouse(.Point).even()` in `about()`, `.touch()` for a finger, and a window that isn't higher than wide. For the keypad it is enough to put `"Mouse0"` among the keys of `USE`. When it is opened again, call `g.pad.reset()`.
- The dial and the lockpick know no pointer. Give `Mouse0` an action of its own, `CLICK`, and make a direction and a press out of it. The keypad then takes `i.pressed(USE) || i.pressed(CLICK)`:

```blood
// the dial: hold beside the number to turn that way, tap the number to take it
let on_number = kit.over(i.now, 0.0, -0.5, 14.0, 12.0)
let turn = if i.holds(CLICK) && !on_number { if i.now.point_x < 0.0 { -1.0f32 } else { 1.0 } } else { i.axis(LEFT, RIGHT) }
let outcome = g.dial.step(turn, i.pressed(USE) || (i.pressed(CLICK) && on_number))
// the lockpick: drag along its track, hold below it to turn the lock
let on_track = kit.over(i.now, 0.0, -5.5, 46.0, 12.0)
let steer = if i.holds(CLICK) && on_track { (i.now.point_x / 0.33 - g.pin.pick) * 20.0 } else { i.axis(LEFT, RIGHT) }
let outcome = g.pin.step(steer, i.holds(USE) || (i.holds(CLICK) && !on_track))
```

- Whoever turns the dial past a number goes round once more: the last turn has to be the right way. A slower dial, `i.axis(LEFT, RIGHT) * 0.5`, is easier to stop.
- `dial.closeness` says how far the next number is, for a click or a tremble that lets a player feel it. The drawing shows neither that nor where the lockpick would open the lock. `pin.picks_left` is 0 when all are broken.

## People who talk

A person has a written line for each answer, and that line is what the game stands on. A voice from outside, an AI model, may say it in other words. All of it is text for the screen, nothing is spoken aloud. If there is no voice, or it is late, the written line is said, so every game with people can be played by everybody. A new game has a pretended voice: `orc open`, `orc play` and `orc see` use it. It needs no key, no net and no money, and says the written line with "(pretended)" behind it. A real one speaks only in `orc open`, on your own computer, see "A real voice" below. A published game has the written lines.

```blood
// in the game: `baker: kit.Talk`, and in `start`: `baker: kit.talk("baker")`
// in `step`
if i.pressed(ASK) { g.baker.ask("bread", "Is there any bread left?", "One loaf. It is yesterday's.") }
g.baker.step()                                               // once in every step, after `ask`
if g.baker.says() is .Some(line) { g.shown = line }          // the answer, in the one step in which it comes

// in `impl kit.Game for Play`; without these two no voice hears the question
fn told(mut g: Self, text: str) { g.baker.told(text) }
fn asks(g: Self) -> str { g.baker.question() }
```

- **The game decides, the voice only finds the words.** What an answer changes, a door that opens or a price, belongs beside `ask`, where you know it. Never read it out of the line that comes back: with another voice, or with none, it is another one.
- **Names** of people, of moments and of what somebody remembers have letters, digits, `_` and `.` only, 1 to 64 of them, and no `-`: `kit.talk("old_baker")`. Another one stops the game with a sentence.
- `ask(moment, said, line)`: the moment's name, what the player says, and the written line. The line can't be left out: without it the game stops and says so. `said` is cut after 200 letters, and a line may have 600.
- An answer takes 0.7 seconds at least and 9 at most. While `g.baker.waiting()` is true let the person do something: look up, wipe the counter. Whoever asks again meanwhile gets the answer to the new question only.
- `g.baker.line()` is the last answer until the next one comes, for a line that stays on the screen. Give it room: a voice may say more than you did.
- `g.baker.remember("paid")` is something that the person knows from now on, eight things at most, and `forget` takes it back.
- A whole small game with one person, her card and a play is `talking-person`. It lies in the engine's own repository, with the skill, among its `examples`; a game doesn't bring it along.
- **Several people:** each has a name and a `kit.Talk` of their own. Call `told` of each, and put what they ask one behind the other: `"${g.baker.question()}${g.smith.question()}"`.
- **Saves:** `g.baker.save("baker", mut s)` and `g.baker.load("baker", s)`, also in the middle of a question, which is then asked again.
- **Plays:** the pretended voice answers after a second, and so a play is the same every time. `voice silent` at the top of a play lets nobody answer, and then `tell answer baker 1 Two loaves today.` is the answer to the baker's first question, `tell answer baker 1` one without words. `voice none` gives the written lines after 0.7 seconds, as online. Try it with that, too: a game has to be good with the written lines alone. No rule may hang on `g.baker.voiced()`, which says whether the last line came from a voice.

### A line to type into

Beside your ready questions the player may ask anything in their own words, where somebody is there to answer:

```blood
// in `step`, before `g.baker.step()`; one question at a time, whether typed or ready
if g.baker.left() { g.near = false }                       // Escape, or the cross beside the line
if g.baker.typed() is .Some(words) {
    g.baker.ask_free("talk", words, "Say that again?")
} else if i.pressed(BREAD) && !g.baker.waiting() {
    g.baker.ask("bread", "Any bread left?", "One loaf.")
}

// in `draw`
p.words.field(.Bottom, 0.0, 4.0, 90.0, 4.0, g.baker, "Ask the baker anything")
```

The card needs a moment for it that is free. It has no `express`, for what the player says is answered and nothing of yours:
```json
"talk": { "free": true, "may": ["The shop is hers, and was her mother's before.", "She has a son, Tom, who drives the cart."] }
```

- **Hand `words` on as they are.** Don't sort them, don't count them as asked before, don't answer some yourself: somebody who gets a ready line for a real question feels unheard. Every sentence goes to the voice whole, 200 letters at most.
- **`may` is all that this person openly knows**, up to 24 sentences: name, work, family, the place, what they like. What isn't there they don't know, so somebody without a son on the card has none. Several free moments are possible, `"talk"` and later `"talk_trusts"`, when they would say more by then.
- **The third text is for when no answer comes**: "Say that again?", never something that could pass for one. `g.baker.lost()` is true then, so you can show it differently.
- **Nothing in the game may hang on it**, neither on what was typed nor on what was answered. What has to happen hangs on a ready question.
- `g.baker.hears()` says whether somebody is there. The line shows itself only then: in `orc open`, with a real voice or the pretended one. In a published game there is nobody, and no more in the middle of a game when the day's limit is reached; then the ready questions are all there is, so a game must be whole with them alone. The pretended voice can't answer what is typed, and says so.
- **A way out, always:** Escape and the cross are the engine's. A typed question under way is let go by itself; a ready one goes on. Give a ready goodbye as well.
- Draw the line also while the person thinks. Whoever types keeps it then, and Enter sends nothing until the answer was said. Enter goes into the line if the game has no action on it, and so does a click. While it has the keys the game gets none.
- **On a phone** the keyboard takes half of the picture, and all that is fixed to the bottom moves up above it. `g.baker.typing()` is true meanwhile: leave out what isn't needed. We tried it in a browser that plays a phone, and on no real one.
- Ready questions for a mouse and a finger: `p.words.tap(.Bottom, 0.0, 17.0, 90.0, 8.5, ASK, "Any bread left?")` makes that place a button for the action `ASK`; draw its text there yourself. Lay them lower when `g.baker.hears()` is false, or a published game has a gap where the line was. With `.touch()` in `about` the game can be played on a phone.
- In a play: `type baker How old are you?` and `leave baker`.

### A real voice

Two kinds of files in `talk/`, beside `game/`. They never go into the game, its page or what `orc publish` makes.

`talk/settings.json` says who speaks. This is the one line to change for another gateway or model: the first word is the gateway, the rest is the model as that gateway calls it.
```json
{"voice": "neon/glm-5-4", "reserve": "neon/glm-5-3-flash"}
```
`"pretend"` needs nothing. `neon`, `vercel`, `openrouter`, `cloudflare`, `openai`, `anthropic` and `gemini` need your own key, `ollama` and `lmstudio` are models on your own computer and cost nothing. `reserve` may be left out. **Only Neon was ever used for real, in another game of ours. The others are made after their public documentation and tried against stand-ins, never against the real thing:** `orc talk try` finds out in a minute.

`talk/baker.json` is the card of `kit.talk("baker")`, with a moment for each that the game asks for:
```json
{
  "speaks": "A baker, 60, up since three. Short sentences, friendly, a little deaf.",
  "samples": ["Fresh at six, gone by eight."],
  "moments": {
    "bread": {
      "express": "One loaf is left, and it is from yesterday.",
      "may": ["It costs two coins."],
      "never": ["cellar"],
      "mood": "Glad of the company."
    }
  },
  "remembers": {"paid": "The player paid twice for the bread."}
}
```
- `express` is what your written line means: the voice has to get it across. `may` are the only facts it may add. `never` are words that must not come up yet: an answer with one of them is thrown away. `samples` show how this person talks, and in which language.
- **What a person hides doesn't belong into a moment where it is still hidden.** A model can't be talked out of what it was never told. But it is no safe: whoever can program can ask for any moment of a card.
- `orc check` reads the cards, and looks whether every moment that your kept plays ask for is on them.
- They remember the last eight things that were said, as far as there is room, until the game begins anew or the page is loaded again. An answer that never came isn't among them.
- An answer that is too long, has stage directions, an address or a forbidden word, or falls out of its role is thrown away and asked for once more, and then the written line is said. No filter finds everything: what may never happen must not hang on it.

**What a person has to do, and no agent for them:** it is their key and their money. An agent asks before it runs `orc talk try --yes` or `orc talk limit`, shows the two sums that `orc talk try` names, the usual one and the very worst, and waits for the answer. It never gives that yes by itself.

The person makes a key at the gateway, best one for this alone with a limit of its own and no automatic refill. Then, in a terminal:
```sh
orc talk key neon      # asks for it, shows nothing and keeps it outside every game
orc talk try           # says what trying costs, asks, and then says price, speed and whether the limit for an answer holds
orc open               # and now they talk; each answer's cost stands in the terminal
```
- Neon, Vercel and OpenRouter have price lists that `orc talk try` reads. For the others look at the gateway's own page and add `--price 1.40,4.40`, dollars for a million tokens in and out.
- `orc talk` shows what is missing. All games together may spend 1 dollar a day on voices; `orc talk limit 3` changes that. The dearest possible answer is counted before it is asked for and never given back, so a day's limit ends earlier than the money: what the gateway really charges is less. There are two calls at most for one question, and in doubt nobody is asked and the written line is said. Every question carries the limit for its answer. A model that goes past it is cut off and not asked again; it then counts as much as it can have cost at most, for some gateways go on charging after one hangs up. That can be more than your limit for the day, and then no voice that costs money is asked any more that day.
- Never ask a person for their key, never write one into a file of the game, and never behind a command.
- A game from somebody else can't use your key before you said yes to it with `orc talk try`. It is asked anew when its voice changes, and when another folder takes its place. The yes holds for the folder: if you bring somebody else's changes into it, look at them first.
- What a player types goes to the gateway and the maker of the model, and some keep it for up to 30 days. Say so before somebody else plays, say that an AI speaks (in the EU that is a duty), and look whether their terms allow your players' age. Gemini's don't allow a game that people under 18 are likely to play. Cloudflare keeps talks in its logs; orc asks it with each question not to.
- `orc publish` refuses a game with a real voice for now. With `"voice": "pretend"` everybody hears your written lines.

## Others, over a line

A game that many play at once says so, and hands on what its host brings. The package `net` does the work; `engine/net/README.md` has the whole way, the server and an example.

To dress a walker whose keys you don't have, keep a `kit.WalkView.new()` for each. Once a step, after the line has filled in the places between messages, call `let seen = view.step(walker, yaw)`. Use `seen.body`, `seen.wish` and `kit.way_of(seen.yaw, 0.0)` for his figure alone. The pace comes from his speed and small corrections in place fade away. Six identical places in a row after the last one bring him to rest. On first sight or a jump of more than three metres `seen.put` says to start the picture here. Keep the original walker for the rules.

```blood
fn online() -> bool { true }
fn wire(mut g: Self, how: kit.Wire) { g.us.wire(how) }                         // alone, a server is there, or the line broke
fn from_server(mut g: Self, bytes: [u8]) { g.us.hear(bytes) }                 // between two steps, an input like a key
fn to_server(mut g: Self, mut out: std.bytes.Bytes) { g.us.say(mut out) }     // after each step, kit.MOST_MESSAGE bytes at most
```

Without `fn online` a game has nothing of it, and nothing to pay.

## A bag with a grid

Start with `kit.pack_grid(8, 5)`. Each side holds 1 to 16 cells. The bag holds up to 128 items. A pointer or cursor picks a cell starting at (0, 0) in the top left.

```blood
let id = bag.auto_place(kind, 3, 2, 1)
if bag.at(col, row) is .Some(item) {
    let moved = bag.move_item(item.id, item.col, item.row, !item.rotated)
}
```

The first fit goes across each row before trying a quarter turn. A blocked move leaves the bag untouched. Use `bag.save(mut s, "bag")` and check `bag.load(saved, "bag")` before accepting the save. The game supplies the bag size. A damaged save or an item that no longer fits leaves the old bag in place.

## A bag of stacked slots

Start with `kit.inventory(12)` for up to 256 slots. Item 0 is empty. `add` fills matching stacks that still have room, then empty slots, and gives back what did not fit. `take` is all or nothing. Names, icons, prices and how the slots are drawn stay with the game.

```blood
let bag = kit.inventory(12)
bag.step_cursor(4, if i.pressed(RIGHT) { 1 } else if i.pressed(LEFT) { -1 } else { 0 },
    if i.pressed(DOWN) { 1 } else if i.pressed(UP) { -1 } else { 0 })
if i.pressed(CLICK) && kit.over(i.now, sx, sy, 10.0, 10.0) { let _ = bag.select(idx) }
if bought && bag.take(COIN, 5) { let _ = bag.add(POTION, 1, 10) }
```

Keys and a pad move the cursor; a click or a tap on a `.Middle` box selects a slot, with `.mouse(.Point).even()` in `about`. Save with `bag.save("bag", mut s)` and restore with `bag.load("bag", saved, 16, 99)`. A damaged save leaves the bag empty. So does one with more slots than the bag has, with a stack above the last number or an item above the one before it: once somebody has saves of your game, never make the bag smaller and never lower those two.

## Saves

`orc play` tries a save in memory. Its second run writes once a second and at the end. Fresh games try the last save and up to twelve damaged copies. LOOK means the game writes something different after reading its save. A trap or a refusal of its own save fails the play. No player's save is read or changed.
What is to be there again at the next visit: how far somebody got, a best time, what was opened. Three things, and the page does the rest:
```blood
kit.about("Three Moons").saves("three-moons", 1)      // a name for the save that stays when the game is renamed, and the version of its values

// in `impl kit.Game for Play`
fn save(g: Self, mut s: kit.Save) {
    s.count("level", g.level.to_i64())
    s.number("best", g.best)
    for i in 0..g.gates.len() { s.flag("gate.$i", g.gates[i]) }
}
fn load(mut g: Self, s: kit.Saved) -> bool {          // once, after `start`, before the first step
    g.level = (s.count("level", 1, 9) ?? 1).to_u32()  // the smallest and the largest that the game can bear
    g.best = s.number("best", 0.0, 9999.0) ?? 0.0
    for i in 0..g.gates.len() { g.gates[i] = s.flag("gate.$i") ?? false }
    true                                              // false: of no use, begin as if there were none
}
```
One best score is one line in each of the three. Also `counts("times", g.times)`, whole numbers in a row, read with how many there may be and their limits, `s.counts("times", 12, 0, 99999)`, all of them or `.None`; `text("name", "Grom")`, read with the most letters it may have, and `place("hero", g.at)`, read with how far from 0 it may be. A number comes back to the bit.
- **Never trust a save.** It lies in the player's browser and may be old or written by somebody else. A value that is missing, isn't a number or lies outside your limits is `.None`, so say with `??` what then. Choose limits that the game can really bear: whoever is at a place inside a wall, or has a level that isn't there, can't play.
- **`save` is asked about once a second.** What it says then is what is kept. For checkpoints keep the values of the last checkpoint in the game, and write those.
- **What changes together is written together:** a chest that is open, and what was in it.
- **After a restart write the new beginning,** or a reload brings the old game back: a save without any value never wipes out an older one. And `g = Play.start(..)` forgets the best time too, so carry over what is to last.
- **Keep what was decided, not what it can be told from:** `won`, and not "the last enemy is dead".
- A new value needs no new version. Raise it when a value means something else, and look at `s.version()` in `load`. A save from a newer version than the game's is refused.
- Written plays and all of `orc` begin without a save. `?seed=1` behind the game's address begins without one too, and leaves it as it is. For a unit test: `let text = r.save()` of one `kit.run<Play>(1, 1)`, and `r.load(std.bytes.of_str(text))` of another.
- Each player's browser has its own, and nothing is sent anywhere. The page keeps two copies by turns, so a writing that breaks costs nothing. When the game is played in two tabs, the one that was played last goes on, and the other stops and offers to go on from there.
- **Progress as a link:** `.saves("three-moons", 1).save_link()` gives Controls a button that copies all of the save as one link, for another device, as a copy, or to show somebody. Whoever opens it looks at it or takes it over, and their own progress stays beside it. No server sees it. Keep the save short (a few hundred letters fit into any chat, 30,000 signs are the most), and nothing in it that isn't for others. A stranger can write such a link by hand, so the limits in `load` matter twice.
- A save that stops the game in its first ten seconds, twice in a row, is put aside. That isn't done while a file is missing or the graphics card reports a fault, because then it may not be the save: so publish a game with all its files.
- A save that makes the game hang is found only if it does so while it is read, in the first picture or in the first step. One that hangs it later stays: so check in `load` whatever a loop in `step` counts on.

## Fire and electricity

Start with `kit.spread()`. Add up to 256 solids with `field.add(.Flammable, crate, 4.0)` (four seconds of fuel), `.Water` or `.Metal`. Keep the returned ids. A full field or bad bounds give `.None`. Removed nodes keep their slots with `active` false. So 256 is the most over the whole life of a field: start a new one with each level, and leave out of it what comes and goes all the time.

```blood
if spark { let _ = field.ignite(wood) }
if live { let _ = field.charge(pool, 1) }
let burnt = field.step()
if field.shocked_at(feet) { hurt = true }
```

Fire takes `ignite_time` seconds to catch. Water puts it out. Electricity crosses all connected water and metal in one step. The default gap is 0.25 m. Use the burnt ids to clear obstacles.

## Timed effects

Keep `fx: kit.Statuses` in the game, starting with `kit.statuses()`. In each step:

```blood
if chilled { g.fx.apply(kit.Effect { tag: cold, left: 90, strength: 0.4 }) }
g.hero.steer.speed = speed * (1.0 - g.fx.strength(cold))
let ended = g.fx.step()
if ended.contains(cold) { g.warm = true }
```

`.Refresh` keeps the longer time and stronger effect, `.Stack` adds both up to the new limits, and `.Ignore` leaves a running effect alone. Up to 64 tags can run together. Save with `g.fx.save("fx", mut s)`, restore with `g.fx.load("fx", s, 64, 90, 1.0)` for at most 64 tags, 90 steps and strength 1. A prefix is a field name up to 52 bytes long.

## Skill trees

Keep `tree: kit.SkillTree` in the game, made once in `start` from the nodes that never change. Spend points, then ask whether a node can unlock:

```blood
let tree = kit.skill_tree([
    kit.SkillNode { id: SWIFT, cost: 1, max_rank: 3 },
    kit.SkillNode { id: DASH, cost: 2, need: [SWIFT] },
    kit.SkillNode { id: BLINK, cost: 3, need: [DASH] },
])
tree.grant(4)
if i.pressed(UNLOCK) && tree.unlock(g.cursor_node) { s.play(.Pass, kit.How {}) }
let speed_bonus = 1.0 + tree.rank(SWIFT).to_f32() * 0.1
```

A node needs every `need` id already unlocked, and every `excludes` id still at rank 0. `refund` gives the cost back unless a child would be left without its parent. `reset_all` returns every spent point. At most 256 nodes, first id wins if two share one. Save with `tree.save("tree", mut s)` and restore with `tree.load("tree", saved, 99)`. A save that unlocks a child without its parent, two peers that shut each other out, a rank above `max_rank`, or more ranks than there are nodes is thrown away: ranks and points are 0 then.

Once somebody has saves of your game, **add new nodes only at the end of the list**. An older save then keeps its ranks and points, and the new nodes begin at 0. Ranks are kept by place, so never reorder nodes or take one out, and don't lower a `max_rank` or add a `need` or `excludes` to an old node: a rank would go to another node, or the whole save be thrown away.

## Controls on the live page

Open **Controls** in the bottom right corner with a click, Tab and Enter, or Select on a standard gamepad. Play pauses. Choose a key or button beside an action and press its replacement. A key replaces the whole list for that action. Two actions can share a key. Escape cancels a change or closes the panel. On a pad, move with the directions, choose with South and go back with East. Reset restores the game's choices. The button lies over the game's display, and `orc see` doesn't show it: keep the outermost place in `.BottomRight` free.

- The left stick and D-pad stand for the arrows or WASD. South stands for Space, Start for begin, East for restart and the right trigger for Mouse0. In a look game the right stick turns the view.
- Text size and high contrast affect the game's words. Leave room around them for larger letters. Reduce motion starts as the player's system has it. `kit.Impact` then doesn't shake. Hand `p.calm` on to `eye.seen(p.between, p.calm)` and `eye.hand` of a `kit.FirstPerson`: head and hands no longer move with the walking. And to `director.seen(cam, p.between, p.calm)` of `kit.shots()`: each shot stands still where it would end, and every glide is a cut. For your own effects ask for it in `draw`: `if !p.calm { p.camera.at = p.camera.at.plus(shake) }`. Leave out what shakes, sways or jerks, and keep what one needs to play. `step` can't know it, so plays stay the same.
- This browser keeps settings by game name when it can. A written play still says which actions to hold. The tools use none of the player's choices.

### A tap or a hold

Keep one `kit.Press` per action. Start it with `kit.press()`. In each step read `g.press.step(i, USE, i.now.look_x, paused)` in order. A quick release gives `.Tap`. After `after` steps down (14 by default) or a pull of `slack` radians (0.0088 by default) it gives `.Hold`, then `.Pull(much)` for signed travel, even in the same step. Pass the pull only for something that can be pulled, otherwise zero. Where the mouse also turns the view, pass zero travel until `.Hold` or raise `slack`. With `slack` at zero or less any motion counts. With `after` at zero the first step gives `.Hold`. In a game with a visible pointer `look_x` stays zero: there pass how far `i.now.point_x` moved since the last step, and set `slack` in the same measure. Leave out the last two arguments for a key alone. Pass `true` when pausing. A pause or a bad number cancels a tap and gives `.LetGo` once if already holding, as a release would.

### A press just before an action is ready

Keep `dash: kit.EarlyPress = kit.EarlyPress {}` in the game. Call it once each step, even while waiting.

```blood
if g.dash.step(i.pressed(DASH), g.rest == 0, 4) { g.dash_now() }
```

The dash can start on the press or in the next four steps. It starts only once. Another press starts the wait over. Use `pressed` so holding the key doesn't keep asking. Set `g.dash.left = 0` to forget the press.

### Combos and timed prompts

`kit.combo` watches for an ordered list of action indices, with at most that many steps between presses. `kit.press_prompt` waits for one press. `kit.struggle` fills a bar by mashing, or by holding when `hold_ok` is true. Draw the key and the bar yourself (`p.words.key`, `p.words.bar`); the kit only says `.Won`, `.Lost` or `.Active`.

```blood
let secret = kit.combo([UP, UP, DOWN, DOWN, LEFT, RIGHT], 30)
let grab = kit.struggle(USE, 180, 0.14, 0.25, true)
if g.secret.step(i) { g.god_mode = !g.god_mode }
match g.grab.step(i) {
    .Won => { g.grabbed = false }
    .Lost => { g.grabbed = false }
    .Active => {}
}
```

## Radar and hits

Set `rotate: false` for north up or `round: false` for a square map. Offsets point right and down. From `.TopRight` the first coordinate counts left. A blip beyond range has `clamped` set even when you pass `false` to keep its full offset.

```blood
let radar = kit.Radar { origin: at, yaw, range: 50.0, radius: 10.0 }
let b = radar.project(goal, true)
if b.valid { p.words.box(.TopRight, 13.5 - b.dx, 13.5 + b.dy, 1.0, 1.0, 0.5, ink) }
let (x, y) = kit.damage_offset(at, yaw, attacker, 15.0)
p.words.box(.Middle, x, y, 2.0, 2.0, 1.0, ink)
```

`kit.damage_angle` gives the same direction in radians, positive right from ahead.

## Buttons on a sign

The front of a panel faces +z before turning. Buttons use fractions of the board, right and down from the top left. A bad rectangle or a 33rd button returns `std.u32.MAX`.

```blood
let panel = kit.panel3d(at, turn, 0.8, 0.5)
let call = panel.button(0.1, 0.1, 0.8, 0.4, "Call")
```

In each step compare `panel.step(aim, 3.0, level, press, prev, next)` with `.Some(call)`. Aim with a ray from the eyes or `camera.ray_through`. When the ray misses, the keys move focus. Keys work at any distance, so call `step` only while the player stands at the panel. Draw with `panel.draw(mut p)`.

## Several fingers

`.thumbs([JUMP, FIRE])` puts a stick (when actions use the directions of the pad) and a key for each of these actions on a phone's screen, the first the largest, six at most. The stick takes every finger that comes down on the left half below the top. A game that aims there gives each of its directions a key, too, as `.thumbs([RIGHT, LEFT, FIRE])`: then no stick comes, and the whole picture beside the keys takes aim. A key shows its action's name, so call it `jump` and not `key_3`. With `.mouse(.Look)` a finger beside them turns the view. While the stick and keys are up, Controls sits on the right edge below the top corner. Keep words out of its way (18 to 30 units down) and out of the lower corners. Give `begin` (in a `.mouse(.Look)` title that begins on a click) and a restart a key, too. `.touch()` may stand beside it: a finger beside the stick and keys aims and is `Mouse0`, also while another thumb plays. `orc see` doesn't show the stick and the keys. The stick and a key were tried on one real phone, the finger that turns the view only in a browser that plays a phone.

## A notch, a home bar and a crash

The page sees to these, and a game does nothing for them. On a phone the picture goes on behind the notch and the home bar, and words at an edge, the stick, the keys and Controls move in. So a word at an edge may lie further in than `orc see` shows, and one in `.Middle` doesn't move with it: fix what belongs together to the same corner. A game with `.mouse(.Point)` or `.touch()` has its whole picture clear of them, so that `kit.over_at` is right. We tried it in a browser that plays a phone, and on no real one.

A published game that crashes, or loses the graphics card, begins again by itself from its last save, twice in a row at most. So write `save` for a longer game: without one it begins at its beginning. `orc open` stops at the first crash and says why.

## Things that fall and stack

Boxes that fall, tip, slide, bump into each other, stack and come to rest: crates, bricks, rubble, a bridge that gives way. The same on every run. `kit.heap(300)` holds at most so many bodies that move at once.

```blood
// in `start`: 12 crates in three layers, 0.6 m wide, 120 kg a cubic metre. They stand fast until they are loosened
let h = kit.heap(300)
let crates: Vec<u32> = []
for k in 0..12u32 {
    let at = kit.vec3((k % 4).to_f32() * 0.62, 0.3 + 0.6 * (k / 4).to_f32(), -6.0)
    crates.push(h.add(at, kit.Turn {}, kit.vec3(0.6, 0.6, 0.6), 120.0))
}

// in `step`, once in each: what happens to them, then the step, then what struck what
if struck { for c in crates { if h.free([c]) is .Some(body) { h.push(body, shot, way.times(40.0)) } } }
h.step()
for hit in h.hits { if hit.push > 20.0 { s.play(.Hit, kit.How { loud: (hit.push / 200.0).min(1.0), at: .Some(hit.at) }) } }

// in `draw`
for c in crates {
    let (at, turn) = h.pose(c, p.between)
    p.add(kit.Thing { shape: .Box, at, turn, size: kit.vec3(0.6, 0.6, 0.6), color: kit.rgb(0x9A7448), stuff: .Wood })
}
```

- **A part is one box; a body is one or several that move as one.** `add` puts a part into the world, where it stands fast and others land on it. `free([a, b])` makes one body of them. `free([b])` later breaks `b` out again, and both keep their speed. It gives `.None` when there is no room, or when the parts don't all belong to the same body.
- **Keep parts, not bodies:** a part's number stays, `h.parts[c].body` is its body now, and `kit.HEAP_WORLD` means that it stands fast.
- `push` is an impulse at a place, in newton seconds: 40 give a crate of 26 kg about 1.5 m/s. `launch` sets speed and spin. `feels(part, grip, bounce)` says how much it rubs and bounces.
- The floor is level, at y = 0; `lay_floor(.Some(-3.0))` or `.None` changes that. Walls, tables and steps are parts that are never loosened. It knows nothing of `kit.Solid`, colliders or the walker: add boxes for what they should bump into, and give the walker solids of your own where a pile blocks the way.
- What lies still falls asleep and costs next to nothing. It wakes when something strikes it or when what it lies on moves away. `take(part)` removes one, `settle(body)` makes a sleeping body part of the world.
- `h.hits` is for sound and dust: what struck what (`kit.HEAP_FLOOR` is the floor), where, how fast and how hard. `h.presses()` tells what weighs on what, `h.ray(from, way, most)` which part a shot meets.
- Some hundred bodies in one place, not a whole level. Only boxes: a barrel is a box here, or two turned by 45 degrees in one body, each with half the weight. Nothing is joined by hinges or ropes. Two thin plates that meet faster than about 12 m/s may pass through each other.
- A slab that leans less than two degrees past its edge may fall asleep there.

## Looking around during a shot

Set `look_yaw_limit` and `look_tilt_limit` on a shot in radians before playing it. Use `director.step_looking(cam, anchor, i.now.look_x, i.now.look_y)` in place of `step`. Positive input looks right and up.

To follow a moving point call `director.chase("ride", eye, target, 45.0, 20)` instead each step. Keep the same name for a smooth move. When the ride is over go on with `step`: the camera glides back over the last number, here 20 steps. `director.skip(0)` cuts back at once. In both cases draw with `director.seen(cam, p.between, p.calm)`.

## Figures

### What moves in a play

The ten views normally leave out words, signs and bars. Give `--words` to keep them in the scene.

`orc bones --play NAME` runs without a browser. A full `orc check` uses the same judgement on every kept play. Use `orc see NAME --around --at STEP --studio --bones` to look from ten directions. Choose `--actor 1` for the second actor, `--near hand.L` for a joint, `--beside Walk` for a recording, or `--film --for 1s` to see what leads up to a fault. The studio floor marks the origin. Check a slope again with the scenery on.

The text gives the worst example in each direction per joint, rule and continuous track, with a count across that track. For a slide it also says when the foot was planted for that particular example. `--json` gives the whole list in `faults`. Each track has peak deviations in degrees for every joint, height differences and the measured strides. Tracks follow the actor number and file in the picture. An absence, a file change or a jump of more than a body length starts a new one. Keep the order of actors stable. The main cue is sampled alone at its own time, before the other layers, aiming and foot placement. A large change can be quite deliberate.

Judge the gait on level ground first. Foot targets and their normals give local contact planes. Without targets the origin gives a flat floor. The tool measures a planted sole relative to the solid under the walker, including its turn. Use the full list in the same order in `treads` or `treads_on`. For a body moved by `step`, call `man.supported_by(walker, solids)` after it. With no matching solid only the movement in `walker.rides` is taken out. The footprint ends at a change of support, recording or stance, a lifted sole in either pose or a heel over 10 cm above its resting height. A mesh fitted to a body part includes its armour. Samples on the carried meshes can miss narrow contacts. The recorded height, bend and gait ranges are guides for ordinary walking and running, including 94 to 99 percent of standing height over a stride and about 30 percent flight in a run. The two fastest rows, at 5 and 6 m/s, are estimates. See `figure/gait.blood` for the table and tolerances. Figures need names identifying two hands, two feet and a head. Missing links and groups without individual skeletons are reported as unchecked.

The comparison with the recording leaves out joints under a limb layer, loose cloth and fingers closing on a grip. The judge compares fast turns with the recorded motion in the same direction. On a hand holding a model it tests up to 16 points of skin at each fingertip against the triangles. If every pad misses by at least 5 mm, the hand has lost its grip. With only one fingertip to measure, penetration over 3 mm also gets a fault. This needs a closed grip with faces pointing out. Thin details can fall between samples. During a handover the object has yet to reach the hand.

Each landing is timed separately. A foot released before half its expected support has passed gets a short landing. For planned steps a gap longer than 1.4 times the gait's flight at this pace gets a long flight. The expected times come from `Actor.step_timing`, including the change of rate when braking. A jump, a fall or a different gait breaks the comparison. Two changes of step within a quarter second can themselves be a fault. Old games without times need `orc upgrade`.

For `Actor.led` use the recording itself as the guide for pose and cadence. Allow for the local slope under each shoe and for motion between takes. The time on each foot and the longest flight come from the marks of the recording with the greatest share in the feet, at its actual playback speed. A flight beyond that length rounded up to whole steps is long. Only the anchors that still bear weight count, even if a foot that has let go is still fading out. The frame of support uses the complete list of solids.

The score adds up the relative excess at each bad step times the standing height as a fraction of the screen, divided by 60 for seconds. A figure outside the view adds nothing. This estimates visibility without testing what hides it. The worst measurement keeps its own step. Earlier games give every figure full weight until `orc upgrade`.

A full `orc check` shows up to ten new or worse movement faults, each with the command to see it. The full list is in `.orc/check/bones.json`. After reviewing the pictures, `orc check --accept-bones` keeps the faults in `plays/bones-kept.json` if all plays ran and the other checks passed. Keep that file with the plays. Ordinary checks leave it alone. Each stretch covers one actor, file, joint, rule and direction in one play. Any step outside the stretch or further beyond the limit fails the check. Without the file, or with only old counts in it, every fault is new. `orc bones --play NAME` still reports every fault.

To allow an intentional fault, give `plays/bones.json` an array like this. Copy the six identifying fields from `faults`, choose the furthest value to allow in the same units and say why. The example lowers the floor for one actor's turn. The original floor still applies to every other play, actor, file, joint and rule. A measurement beyond the new limit counts again.

```json
[
  { "play": "race", "actor": 0, "file": "doll.glb", "joint": "hips", "rule": "turn height", "side": "low", "limit": 0.78, "reason": "Ducks under a branch on the bend" }
]
```

For a recorded play the figure viewer takes the final matrices from the engine after blending, foot placement, aiming and posing. `figure.Body.review` measures one actor of one file for consecutive steps, in sixtieths of a second. Each `figure.Sample` pairs the final model-space places with the recording alone. Give the actor's transform in `world`, its origin at the feet in `root`, and carried objects as world transforms and mesh indices. Start a fresh track after a cut. Missing links are listed separately in `figure.Review.missing`. This work belongs to the tools and adds no measurement loop to a running game.

To share captured clips, name the files together in `fn figures() -> Vec<str> { ["guard.glb", "far.glb", "steps.glb"] }`. Add `fn moves() -> Vec<(str, str)> { [("guard.glb", "steps.glb"), ("far.glb", "steps.glb")] }` beside it. Each pair gives a figure and a file from `orc retarget` (see `docs/models.md`). Only the figure can be an actor. It waits for all its files. Clip names must be unique on that figure. The animated joints must agree in name, rest pose and parent. Credit the moves file too.

Models with a skeleton that move: a person, a fox. What is stiff in itself, a golem or a robot, needs none: it is models that hang on each other, see "An opponent of stone or metal" in `docs/looks.md` of the engine. Any ordinary `.glb` will do, whatever its size and its joints' names. Name the file, keep an actor in the game, tell it in every step what it does, and draw it:
```blood
// in `impl kit.Game for Play`; the files lie in assets/
fn figures() -> Vec<str> { ["fox.glb"] }

// in the struct `fox: kit.Actor`, and in `start`: 0.7 m tall, whatever the file's units are, with its feet at `place`
fox: kit.actor("fox.glb", 0.7, place),

// in EVERY `step`, after the game's own rules, also when it is won or lost: who isn't stepped stands frozen
g.fox.play(if g.fast { "Run" } else { "Walk" })              // the same clip goes on, another fades in
if near { g.fox.look("neck", g.ball) } else { g.fox.look_away("neck") }
g.fox.step(g.at, g.way)                                      // last: where its feet are, and which way it goes

// in `draw`
p.actor(g.fox)
p.held(g.man, "hand.R", kit.Thing { shape: .Model(0), at: kit.vec3(0.0, -0.1, 0.0) })    // a sword: it turns with the hand
p.hangs(g.man, "hand.L", kit.Thing { shape: .Model(1), at: kit.vec3(0.0, -0.2, 0.0) })   // a lantern: it stays upright
p.lamp_on(g.man, "hand.L", kit.Lamp { at: kit.vec3(0.0, -0.2, 0.0), color: kit.rgb(0xFFB040), reach: 7.0, bright: 2.0 })   // and its light
```
- To pass something from one joint to another, draw it once. In `p.held(g.man, "hand.R", tool, .Some(kit.Handover { joint: "belt", at: hook, turn: laid, part: k, via: kit.vec3(0.2, 0.0, 0.0) }))`, 0 puts it on the belt at `hook` with the turn `laid`. At 1 it is in the hand at the place and turn of `tool`. Halfway, it goes 20 cm to the figure's right of the straight path. The painter takes both joints from the same pose. Give it the fraction at `p.between`. To put the tool back, run that fraction down again. To keep the tool on the hand as it turns, set `part` to 1 and give the turn its own fraction in `turned: .Some(u)`.
- **On his back:** `p.worn(g.man, "chest", "hips", kit.Thing { shape: .Model(1), at: kit.vec3(0.0, -0.2, 0.25) })` straps a shield, a pack or a quiver to the first joint and lays it along the line to the second. Where his back bends out between them it gives way. A back bends at several joints. Held by the chest alone a shield stands off it as soon as he leans. When he takes it from there into his hand, give the `kit.Handover` the same second joint, `along: "hips"`.
- **Off the ground:** `g.man.clears("hand.R", kit.vec3(0.0, -0.1, -1.1), 0.08)` keeps the end of a sword that is 1.1 m long 8 cm above the ground. Where the clip would have it lower the hand turns up, and only so far. It lasts until `stop_clearing("hand.R")`.
  To keep the shaft off the legs too, give a fourth argument such as `.Some(kit.Shaft { root: "upper.R", radius: 0.03 })`. A small turn at the shoulder takes the segment from `start` (the hand by default) to the end away from the `Avoid` capsules set in `with_soft`. Both ends use the axes of `p.held`.
  Set `Shaft.extra` to one more `Avoid` for a load on the other arm. It applies only to this clearance.
- When leaving led steps for an action already turning fast, call `actor.brisk_entry()` after the first step. It brings the new pose in early while the old stride runs out over the same quarter second.
- **At a barrel's end:** a muzzle flash, a tracer and a laser have to stay at the gun while the arm swings, and the rules never know where a joint is. `p.sprite_on(g.man, "hand.R", kit.Sprite { look: .Spark, at: kit.vec3(0.0, 0.05, -0.6), tail: kit.vec3(0.0, 0.05, -0.45), size: 0.15, color: kit.rgb(0xFFD080), bright: 6.0 })` is a flash 60 cm ahead of the hand, by the axes of `p.held`. `p.line_on(g.man, "hand.R", barrel, g.hit, 0.02, kit.rgb(0xFF3020), 4.0)` is a line of light from there to a place in the world; where a shot hits is worked out in `step` as always, from the game's own numbers, so the barrel and that place may be a few centimetres apart. `p.tether(from, to, width, color, bright)` joins two ends, each `kit.End { at }` in the world or `kit.at_joint(g.man, "belt", at)`. `p.lamp_held` is `p.lamp_on` for a light that turns with the hand, on a gun. All of them show once the figure's file is there.
- **`orc model assets/fox.glb` first:** it draws the figure, and on a second sheet each clip at 12 moments with the second under each (`--clip Walk` one clip larger), and tells the names of its clips and joints. Look at both sheets. A name that isn't in the file stops the game at the next picture, with those that are: so draw every actor with `p.actor`, also one that lives for a moment, and run `orc play`. `orc check` finds it before that, where the name stands as plain text in the call. For `stride`, `point` and `stop_point`, run the play. **Every figure needs its line in CREDITS.md**, as every model, picture, font and sound: `- assets/fox.glb: WHO MADE IT, WHERE FROM, LICENCE`.
- **Tell it once in `start` as well,** `play` and `step` with a way: until its first step an actor stands as the file has it at rest, often with its arms out, and looks ahead. A game that begins again with `g = Play.start(..)` shows that for a picture, too.
- `play` goes on where a clip was while that is still fading out, and else begins at its start.
- To draw fewer triangles at a distance, register both files in `figures` and keep just one actor. In `draw`, `let far = g.fox.shown_as("far.glb")` gives the same step, turn and fade on the other model. Call `p.actor(far)` and use `far` for what it holds too. Both files need matching joints, clips and timing.
- With no way at all, `kit.Vec3 {}`, it stays turned as it is. It turns round by itself, not at once.
- For steps that keep up by themselves, use `g.fox.stride("Walk", 1.54, 0.8, 0.3)` in place of `play`. From `orc model` take the heights a second, seconds in a round and the second a foot lands. Look at the sheets and pick the same foot in Walk and Run so they stay in step while one fades into the other. With height 0 give metres a second instead. `step` counts the ground covered, even when pushed or slowed. Use `jump_to` for a jump to another place.
- On a bend, `stride` keeps a low sole on its print as far as the leg can reach. It looks for two steps half a round apart, with the other foot down on the second. A long shove can pull a foot off its print.
- **Pace by hand:** `g.fox.pace = speed / (1.54 * 0.7)`. The 1.54 is how fast the clip's feet go, in heights a second: `orc model` tells it for each clip. The 0.7 is how tall the actor is; with 0, which leaves it as large as in its file, take the height there. A clip looks right near the speed it was made for, and like slow motion far below it. It is near for a walk and rougher for a run: look from the side at a play that walks at once, `orc see walk --strip 12 --for 1s --from 0,1,5 --to 0,0.5,0 --lens 25`: the foot that is down has to stay at one place. `pace` counts for `play` and `act`.
- A file without a clip for standing: `stay("Walk", 0.85)` stands as the clip has it at that second. `orc model` names the best second for each clip, one with all feet down. Many walks have none, a leg would hang in the air; then `stay_between("Walk", 0.67, 1.7)` stands halfway between two steps, and `orc model` names those two. With neither of them take a file that has a clip for standing. A clip without a name is called `clip 1`, `clip 2`.
- `play_once("Jump")` plays one time and stays at its end: call it in every step while the jump lasts. After a pause it begins anew; `again("Jump")` begins anew in the middle of it, so call that in one step only.
- **A blow by the rule's own count:** `g.man.act("Slam", g.since)` in every step of the blow, where `since` counts its steps from 0. At step 30 the clip shows what it has at half a second, so set the step in which it hurts by what `orc model` shows there. 0 begins it anew, also in the middle of itself; the same count again holds it. `pace` 0.5 makes it half as fast, for the same blow from somebody twice as large. `play_once` and `again` don't know `pace`.
- **Only an arm, over what the rest does:** `play_on("shoulder.R", "Carry")` until `stop_on("shoulder.R")`. `play_on_once("shoulder.R", "Wave")` goes by itself, and one call is enough. It is that joint and all that hangs on it: take one that the clip moves, for the left arm stands still in a wave of the right. `orc model` tells the uppermost joints that a clip moves; what hangs on them goes along, and may move by itself, too. To trigger sounds or one-time gameplay actions on a limb clip (such as refilling ammo at the end of a reload), check `g.man.passes_on("shoulder.R", "Reload", 1.2, [1.2])` after `step`: it is true in the single step the clip crosses each second, and never after `stop_on`. `g.man.done_once("Jump", 0.6)` and `g.man.done_on_once("shoulder.R", "Reload", 1.2)` tell whether a one-shot clip has reached `long` seconds and stay true until it is restarted, replaced on that joint, or stopped with `stop_on`.
- **Light behind a blade.** Call `p.sweep(g.man, "hand.R", kit.vec3(0.0, 0.0, -0.3), kit.vec3(0.0, 0.0, -1.1), kit.rgb(0xFFE0A8), 1.0)` in `draw`. The two places are the ends of the edge in metres from the joint, in the same axes as `held`. The last number is brightness. The newest body clip gives the path over the last 0.09 seconds at its current speed. Light starts at 5 m/s at the tip and reaches full strength at 9. When the blade slows down, what is already there fades within those 0.09 seconds. Turning or running alone leaves none.
- **What is held** is any thing; `.Model(0)` is the first `.model(..)` of `about`, for figures have a list of their own. It has its place in metres from the joint, by the figure's axes: ahead is -z, its right +x, up +y. With `p.held` these turn with the joint from how it is at rest, so in a figure that rests with its arms out they lean when the arms hang down. With `p.hangs` they turn only as the figure does.
- Somewhere else at once, after a fall or at the start of a round: `g.fox.jump_to(place)`. If the very next `step` has a way, it looks there at once, too; else it turns round as ever when it goes.
- **Moments in a clip (animation events):** after `g.man.step(..)`, `g.man.passes("Strike", 0.9, [0.48])` is true in the single step in which that clip crosses 0.48 s — for the moment a blow lands, a cue, a spark or a sound (not only footsteps, see Sound below). It is a moment, not a window.
- **How long a jump or a blow lasts is the game's own rule,** a number of steps, never the file's: the game doesn't know the file, and goes the same way before it has come. Nor does it know where a hand is. Let shots start from places of its own, and touch things with a `Walker` or a solid of its own, which the figure only follows.
- `g.fox.point("shoulder.R", "hand.R", ball)` turns the arm so the hand points at the ball. It keeps the bend of the elbow. Call again when the ball moves, and `g.fox.stop_point("shoulder.R")` to let go.
- For steps, call `g.fox.ground(floors.view_of())` before `g.fox.step`. It keeps the nearest 32 solids by their bounds. Ramps and other tilted solids count as they lie. For ground that is no solid, such as a hill, add up to four planes with `g.fox.slope(place, up)`. The next `ground` replaces the whole set, so `ground([])` clears it. Call again as the fox moves. Only the picture bends the legs and lowers the hips. Move the actor and check collisions as before.
- To put a hand at a place, use `g.fox.reach("upperarm.L", "hand.L", place)`. Give the joint where the limb starts and the joint at its end. It bends near the middle and stretches softly when the place is too far. With `g.fox.bend("upperarm.L", way)` choose which way the elbow points in the actor's axes (ahead is -z). Zero lets the clip decide.
- To hold a tool in two hands, attach it with `p.held` and use `g.fox.reach_on("upperarm.L", "hand.L", "hand.R", kit.vec3(0.0, 0.0, -0.3))` in the step. The offset is in metres along the same axes as the thing in the right hand. The other hand follows after clips, looks and reaches in the world. The joint it follows must be outside its own arm. The reach stays until `g.fox.stop_reach("upperarm.L")`. Use the joint names from your file. A fifth argument `.Some(k)` to `reach_on` gives the share on this step, from 0 to 1. Leave it out for the usual fade. A sixth argument `.Some(direction)` turns the elbow direction with the joint you reach for. It replaces the direction from `bend`.
- **Faces and blendshapes (morph targets):** `g.fox.shape("Smile", 1.0)` sets a target by its name (`orc model` lists `shapes:`; `0.0` is rest, `1.0` full, clamped to `-4..4`), and `g.fox.clear_shape("Smile")` hands it back to the clips or rest from the next step on. Set for the first time, it starts at full weight from that step on (for a soft fade-in, pass a growing number each step); later changes glide smoothly between steps, and `jump_to` leaves shapes alone. Up to 64 active shapes at once (`Actor.odd()` stops more or non-finite weights), and the graphics card draws the 8 strongest targets on each mesh.

### What hangs from a moving joint

```blood
let bird = kit.actor("bird.glb", 1.2, perch).with_soft([kit.Soft { joint: "tassel" }])
// bird.file_name() gives the current file without building a pose.
```

Name the first joint of each loose chain, down to its last joint or a fork. Use separate branches. A link takes its length from the next joint and the last from the skin below it. A bare end takes the preceding length or 10 cm. The joint turns in place. Things held there go along.

Call `step` or `treads` as usual. Each link hangs under gravity with a lag on starting, turning and stopping. The painter blends the responses of 10 and 35 cm pendulums by length, after hands and feet are placed. `damping` (0 to 2, default 0.65) is a share of critical damping. `air` (0 to 10, default 1) scales drag and the picture's wind. Gusts follow this actor's steps. `most` (0 to pi, default 1.4 radians) bounds the swing from rest on the moving parent. `keep` (0 to 1, default 0) blends the recorded turn back in after that limit.

`halt` freezes the swing with the pose so a held impact stays sharp. A new actor and `jump_to` start at rest. On a camera cut call `bird.settle()` in the step that cuts. Drawing never advances the swing. A change of view with `shown_as` keeps it.

For a wide flap set `out` in the resting file's axes, e.g. `kit.vec3(0.0, 0.0, 1.0)` toward +z. Supply a second list to `with_soft` such as `[kit.Avoid { from: "upper", to: "lower", radius: 0.1 }]`. Each protects a capsule between two posed joints, in metres. Allow for thickness in the radius. A flap spans the capsules across its width, so give only the nearby limbs it covers. A cord with zero `out` ignores them. The tip of each link also tries to stay above the flat ground at the actor's feet. The turn limit still wins. These are joint limits, not tests against individual triangles.

Where a limb would pass through the attachment itself, a loose fastening can ride up. Set `slide` to its travel in metres (default 0). Only the first joint can slide, against the direction of the first link. Use this for a broad fold that can gather above a bent limb.

### Somebody on two legs, with weight
`play` and `stride` show a clip, and the clip was made for going straight on at one speed. `with_legs` gives an actor feet that find their own steps: a foot that is down stays where it is to the millimetre, and where it comes down next is planned from where he will be then. So starts, stops, bows, turning on the spot, going aside and backwards, stairs and hills need no clip of their own. It takes a figure on two legs with a clip for standing, a walk and a run.
```blood
// in `start`: `long`, `left` and the speed of each clip from `orc model`, or as `orc make` tells them
man: kit.actor("guard.glb", 1.8, place).with_legs(kit.Legs { rest: "Idle", air: "Air", aloft: 0.5, gaits: [
    kit.Gait { clip: "Walk", speed: 1.8, long: 1.0, down: 0.56 }
    kit.Gait { clip: "Run", speed: 4.4, long: 0.7, down: 0.30, apart: 0.10, lean: 0.15 }
] })

// in EVERY `step`, in place of `play`, `stride` and `step`, after the walker: what he was told, and which way he looks
g.hero.step(want, i.pressed(JUMP), i.holds(JUMP), level.view_of())
g.man.treads(g.hero, want, if want.length() > 0.1 { want } else { kit.Vec3 {} }, level)
for f in g.man.footfalls() { s.play(.Step, 0.4 * f.hard, 1.0) }
```
- **Give the walker weight first,** see "Ground and cover". Feet follow what the walker does; one that is at full speed within a step gives feet that hop after it.
- **On a hill** that is no solid, `g.man.treads_on(g.hero, want, way, level, land)` with the same ground as `step_on`. No `ground` and no `slope`.
- **Somebody who looks elsewhere than he goes,** a guard with his shield up: give `treads` the way he looks. His hips turn towards where he goes as far as his back lets them, his chest stays, and backwards he walks backwards.
- **How he stands:** `g.man.stance(0.3, 0.3, 0.1)` is 30 cm between his feet, the left one 30 cm ahead, and 10 cm low in his knees. He steps into it. A fourth number moves both feet ahead under him, or back below 0: with the places that the balls of his feet have in the clip that he waits in, no blow that begins there has to shift them. The fifth is how far the toes of the foot behind point outwards, in radians: some 0.6 for somebody at ease.
- **A blow** is an `act` in the same step, before `treads`: then the clip has all of him, its feet lie on the ground as it is there, and after it he finds his own again. What only arms and chest do, `play_on("chest", "Wave")` lays over his going, and `stay_on("chest", "Guard", 0.6)` holds them as the clip has it at that second.
- **What carries him,** and nobody knows how far: a step aside, a lunge that ends at somebody's body, a blow that throws him back. `g.man.act("Dodge", g.since) ; g.man.afoot()`, and the clip has all of him but his legs, while his feet step after the walker. It goes with `play_once` and `stay`, too: a guard who waits with his weapon up, on any slope. Where the game knows how far it carries him, say so in each of these steps: `g.man.bound_for(g.from.plus(way.times(2.9)), seconds_left)`. Then one foot goes there at once and the other when its leg is stretched, and both are down where it ends. By themselves they plan as if he went on for ever.
- **When a blow lands** and all stands still for a few steps, call `g.man.halt()` in place of `treads`, and of `step` for an actor without legs. Without either he would tremble in the pictures between two steps.
- **In the air** `air` shows from its begin, where his feet leave the ground, over its middle, where he is highest, to its end, where he reaches for the ground: by how fast he rises or falls, so one clip does for every height. `leaps` are two more for who leaps out of a run, with the left knee ahead and with the right one. His feet are down in the step in which he lands, and the faster he fell the deeper he goes into his knees.
- **A camera** that follows `kit.vec3(hero.at.x, man.place().y, hero.at.z)` doesn't hop on a stair: `place` is where his body is, on an even line from step to step.
- **How he goes** is in the numbers of `Gait`. `down` is the part of a round for which a foot stands: some 0.6 in a walk, 0.25 to 0.35 in a run, below a half both are in the air at times. `rounds` are his rounds a second at that speed, where the clip's own don't suit. `apart` is how far his two feet go beside each other, `behind` how much further behind him than ahead they stand. `lean` and `low` are how far he leans ahead and how much deeper he is in his knees than the clip has him. `bob` is how much further his hips go up and down with each step, and `turn` how soon he is round at that speed, where that isn't as `Legs` says. `follow` and `turn` in `Legs` say how soon body and front follow the walker, `lean` and `give` there how much he answers a push.
- Each of them costs some 0.03 ms of processor time a picture, so it is for those who are near: the hero and a few others. For a crowd see below.

### Choosing a moment by motion

Give `kit.MotionSet.new()` one `.add(clip_number, group, frames)` per recording. Check the result. It needs at least two finite `kit.MotionFrame`s, one per thirtieth of a second, root, left foot, right foot and hips in the same space in metres, yaw in radians. Record the travel even when the clip plays in place. Keep the set once in the game, a `kit.MotionPlayer.new()` per actor.

After each step of the walker call `player.step(set, query, group, changed, weights)`. Give one group at a time, for example one for going freely and another for going with a shield. Set `changed` when the wish changes. It searches then and every tenth of a second. A missing group gives `None`. Otherwise `pick.clip` and `pick.frame` name the recording and sample, `pick.part` is the fraction of a sample and `pick.jump` asks for a new transition. Start a fresh player after a teleport.

In `kit.MotionQuery`, all axes are those of the root now. Give the places and unit fronts on level ground 0.2 seconds ago and 0.2, 0.4 and 0.6 seconds ahead. Give both feet and their speeds, and the speed of the hips, in metres and metres a second. A planted foot has zero speed. `kit.MotionWeights {}` prices travel, facing, feet, speed of the feet and hips by their spread. The past has half weight and a change costs one extra by default. A tie keeps going, then favours the first sample in file order. Only the game decides where and when.

After `step` or `treads`, `actor.cut_to(clip, at, jump, rate, seconds)` shows just this body clip at this second (f64), with the usual limbs, gaze and ground. Use `pick.at()` for `at`. Pass `pick.jump` for a change of time inside a clip. A different clip always makes a cut. Keep calling it every step, including when the resting clip is wanted. Skip it for a step and the ordinary clips show again. On a pause use `halt` alone. For a hit at a fixed time the rules still decide which step it lands on. On planned legs, give an optional last argument after `twist`, `.Some([left, right])`. Each vector corrects one foot of the clip in metres. Use x for right, negative z for ahead and y for the least clearance of heel and toes above the ground. Supply the pair at each step. The correction fades as the plan takes over.

At a cut the old recording stops playing. Each joint keeps its offset and speed and loses both smoothly over 0.15 to 0.35 seconds (default 0.16). `rate` gives how fast the clip goes, normally 1.0, or 0.0 for a held pose. It tells the painter where to measure speed, while you still give `at`. This needs no previous picture, including at a change of model. A second change starts on the way through the first, even if neither picture was drawn.

For the long first or last step of a run, ask for `actor.step_out(true, 0.5, 0.35)` before each `treads` in that step. The ball of the left foot aims 0.5 m ahead of the body at contact, the right 0.35 m behind it. Use `false` to lead with the right. The foot on the ground stays there while it bears the weight. The same checks for reach, walls and ground apply.

A recording may already carry the body forward as the runner sets off. In `kit.Legs`, `push: 0.0` leaves the forward push to the recording, `push: 1.0` adds the whole planned push. Both keep the lean into bends and over hills. Before `treads`, `actor.lean_by(0.12)` asks for a further 0.12 radians forward. The same spring takes up the weight and lets go of it when asked for 0 again.

For a sharp change of course at a run, `pivots: true` in `kit.Legs` brings the outside foot down earlier and lets it bear the turn while that leg can reach. In a reversal either planted foot can take the weight.

On a figure with legs keep a `kit.MotionWalk.new()` instead of the bare player. Call `walk.choose(actor, set, walker, wish, group)` after `treads`. It takes the past from the last twelve steps, the foot places from the plan and the path ahead from the same steering and springs. Give the resulting `pick` to `actor.cut_to(name, pick.at(), pick.jump, pick.rate, 0.16, pick.twist)`. It fits the pace by at most 15 percent and steers the hips by at most 30 degrees. For a straight repeating stride pass `true` as the fourth argument to `set.add`, including a last sample with the first pose one stride further along. The search sees across the seam.

### When the recordings lead

With `treads` the body goes after the walker and finds its own steps. With good recordings of starts, turns and stops it can be the other way round. `actor.led(set, walker, wish, way, groups, leading, solids, land)` takes the place of `treads` in a step. The body goes the way that the recorded person went, with that weight, and is only drawn to the walker, half of what is between them in 0.3 seconds. So he falls ahead before his first step. When he turns round on the run he runs on, plants a foot and pushes off the other way while the walker has long turned. Rules, hits and cameras stay with `g.hero`.

```blood
// in start, for each recording: a number, its clip, its samples, and whether it goes round and round
let _ = set.leads(7, "Run", frames, true)
// then what belongs together, and which moments tell one from another
let _ = set.group(kit.MotionGroup { number: TURNS, stays: 0.35, glimpses: [
    kit.MotionGlimpse { at: -0.2, place: 1.0, speed: 1.0 }, kit.MotionGlimpse { at: 0.5, place: 1.0, speed: 1.0 }, kit.MotionGlimpse { at: 1.0, place: 1.0, front: 1.0 } ] }, [11, 12, 13])

// in each step after the walker
g.man.led(g.set, g.hero, wish, way, [LOOPS, STARTS], kit.Leading { moves: wish.length() > 0.1, anew }, g.solids, g.land)
```

The samples are those of `add`, with the joints at the balls of his feet. Name the groups that fit what he does now: starts while he speeds up, turns when his way ahead bends sharply, stops and rest without a wish. Set `anew` in the step in which that changes. He looks for a better moment in every third step and whenever wish or groups change. What plays goes on unless another is cheaper by the `stays` of its group, where a difference as large as the recordings usually have among each other costs 1. A new recording comes over him in `fade` seconds and the earlier ones go on beneath it.

A foot stays where it came down until the recording lifts it, he is 35 cm away or has turned 45 degrees against it. If you know from the recording when each foot stands, give `leads` a `kit.MotionMark` for each sample. `even` in it is 1 where the clip may keep up with the walker and 0 where a start or a turn has a time of its own. Without marks slow and low counts as standing.

`Leading` holds the rest: `fade` and `sudden` for how a new one comes, `ahead` to begin it a little later than it fits, `half` and `half_at_rest` for how he is drawn, `tip` for a further lean from the hips up, `banks` for one into a bend, `high` for feet that go higher, as through water or snow. `actor.leads()` lists what has him now, and `actor.turns_yet()` how far it will still turn him, for a game that lets a turn end before it asks for something else.

At rest he sets a foot right that stands more than 5 cm beside its place, one after the other.

Do his arms hold something that the recordings know nothing of? Lay a clip over them that repeats and is in time with his feet: `g.man.stride_on("upperarm.R", "CarriesSword", 0.667, 0.1)` in each step. The clip has one round in 0.667 seconds and his left foot down at second 0.1 of it. `stop_on` ends it.

Does he go sideways or back with his front to an enemy? Give `led` such recordings and lay the guard over all above his hips. `g.man.play_on("back.1", "Guard")` and then `g.man.square_on("back.1", "chest", ahead)` keep his chest and shield that way, whatever his hips do. The joints between share the turn.

Call `led` in some steps and `treads`, `act` or `step` in others as you like. What he did before goes on for a quarter of a second beneath what he does now. The feet keep a shared footprint in the world and lift to change places.

Why did it take that moment? Give `fn reasons(g: Play, mut r: kit.Reasons) { r.walk(g.hero.man, g.hero.walk, g.steps, g.names) }` in `impl kit.Game`, with the names of the clips by their numbers, and for an actor who is led `r.led(g.hero.man, g.steps, g.hero.walker)` with the walker that `led` was given. `orc trace` then says what each choice cost by part, and what it beat. `r.chose(actor, "what next", ways)` tells any other choice, the one taken first. Only that tool asks, so it costs the game nothing.

### Thousands of walkers

Keep the hero as an actor. For people repeating one walk or idle clip, declare the file as a figure and name the loop. Each pair gets a number starting at zero.

```blood
fn figures() -> Vec<str> { ["guard.glb"] }
fn crowds() -> Vec<(str, str)> { [("guard.glb", "Walk")] }
// in draw, after choosing the camera
let people = [kit.Person { at: w.at, yaw: kit.yaw_of(w.way), phase: w.distance / 1.3 } for w in g.guards]
p.crowd(0, move people)
```

Use the distance one full round of the walk covers in place of 1.3 metres. Offset each phase a little. Give someone who stands still a phase with both feet down. A turn of 0 faces -z. As for an actor, the file faces +z. Set `tall` in metres (default 1.8, including anything carried) and `color` for a tint. Interpolate the place and distance with `p.between` for smooth movement. The game decides where people go, for example with `Ways` and `apart_all`.

Use at most four pairs, one list each per picture, at most 20,000 people in all. Use an opaque figure with one skinned mesh and one part, 6 to 6,000 vertices, at most 2,000 triangles, no morphs. Keep it centred above the origin and use a loop that walks in place. Prefer a few hundred triangles, painted at the corners or with a colour texture. The nearer figures use the full material. The middle and far rings use matte colour and moving normals. Put lamps in the picture separately.

The painter samples each loop sixteen times and makes a sheet of views on the graphics card. Up close, up to 128 people use ordinary actors. Beyond them, the card moves the vertices for up to 1,536 people and blends into two triangles per distant person. How many heights fit in the picture decides where the rings meet. A packed crowd brings the boundaries closer. Only the two nearer rings throw shadows. The far silhouettes look a little wider and brighter and turn in steps. Below a sixty-fourth of the picture height they use the nearest of the sixteen poses. Check the transition at play size, particularly through a telescope. The limits bound work, without guaranteeing a frame rate.

For passers-by on a level street call `kit.bystanders(mut g.people, camera, 2.4, 20.0, g.tick, g.seed)` in `step` with a persistent `Vec<kit.Person>`. This considers one person each step, by index. Someone out of sight behind or far away can reappear outside a side ahead and face inwards. Supply the game's camera, a fixed maximum width divided by height, the reach in metres, a step count and a seed. Keep walking them yourself. For wider screens, mirrors or long visible shadows, check the margin. Use this only for scenery, on clear ground, away from walls. See `kit/example/march` in the engine checkout.

## Sound
`step` has a third argument, `mut s: kit.Sound`. One line where it happens:
```blood
s.play(.Pass, kit.How {})                                           // once, in the step in which it begins
s.play(.Hit, kit.How { loud: 0.8, at: .Some(rock), reach: 200.0 })  // at a place in the world, heard 200 m far
s.hold(.Engine, kit.How { loud: 0.5, pitch: 0.7 + speed / 60.0 })   // a loop: in EVERY step in which it is to be heard
```
- Once: `Boost`, `Pass`, `Near` (something just missed), `Hit`, `Break`, `Win`, `Lose`, `Step`, `Jump`, `Land`, `Click`. Loops: `Engine`, `Wind`, `Sea`.
- **`play` belongs behind a condition that is true for one step**: `if hero.steer.jumped { .. }`, a count that has just grown, or for a landing `if !stood && hero.on_ground() { .. }` with `let stood = hero.on_ground()` before `hero.step`. Without one it sounds sixty times a second.
- Footsteps: `orc model` says for each clip when a foot comes down, in seconds of the clip. After `g.man.step(..)`: `if g.man.passes("Walk", 0.8, [0.3, 0.7]) { s.play(.Step, kit.How { at: .Some(g.at) }) }`; the 0.8 is how long the clip is. Whoever stops sets a foot down, too, and no clip passes there: one quieter `.Step` in the step in which the walk ends. A play only counts sounds, so look at one of these moments: `orc see win --at 7.6s`, or a strip from there, `--strip 12 --at 7.6s --for 1s`.
- For a motor behind a wall, take the camera's place as `ear` (`let ear = g.eye.seen(1.0).at` for a follow camera). Call `s.hold(.Engine, kit.heard(ear, at, walls, open).from(kit.How { loud: 0.6 }))` every step. One ray decides. Give it the walls and shut doors. Leave out posts and furniture, and the motor's own box or it will muffle itself. As `open` goes from 0 to 1, a nearby door lets through 30 to 60 percent of the level and raises the cutoff from 700 to 2600 Hz. A clear ray leaves the sound alone. The page glides between steps.
- To stop a sound early, give its source a number. Start it with `s.play(.Hit, kit.How { who: .Some(7) })`. Later, `s.hush(7)` fades out all earlier plays with that number, even in the same step. Other sources, notes and loops keep going.
- Several loops of one name: give each a number, `who: .Some(k)`. Without it hold them in the same order each step, the lasting ones first: the page tells them apart by it.
- The same sound twice in a step is heard once, the louder one, unless each has a `who` of its own. Each `s.note` is heard. More than 64 in a step is a fault.
- Hand it on as `mut s` where a part of the game asks by itself. It never changes a play.
- `about` changes one, `.retune(.Hit, kit.Tone { like: .Hit, pitch: 0.8, body: 0.9 })`, or adds one, `.sound("gate", kit.Tone { like: .Pass, bright: 0.8 })`, which is then `.Own(0)`. `like` has to be said each time, and a loop stays a loop. A `Tone` has `pitch`, `long`, `bright`, `body`, `rough`, `room` and `seed`.
- **Files of your own**, .wav or .mp3 below `assets/`: `.sound_file("gate", "gate.wav")`, and for a loop `.loop_file("rain", "rain.wav")`. They are `.Own(k)` too, counted together with `.sound(..)` in the order in which they stand. Take a .wav for loops: many an .mp3 begins with a short silence. A long loop such as music is too big for that, so give an .mp3 a tenth of a second more before (its end) and behind (its beginning), and say which part goes round: `.loop_part("music", "music.mp3", 0.12, 55.38)`, from 0.12 s on, 55.38 s long. ffmpeg makes such a file from a loop of 55.38 s: `ffmpeg -stream_loop 2 -i loop.wav -ss 55.26 -t 55.62 -c:a libmp3lame -q:a 2 music.mp3`. Hold music in every step, on the title and after the end too, with a small `loud`. One piece is enough: a minute in stereo takes 23 MB of memory, and two parts of one file take it twice. A file sounds the same each time, so give steps from one a `pitch` of their own. **Each needs its line in CREDITS.md** before `orc publish` takes the game: `- assets/rain.wav: WHO MADE IT, WHERE FROM, LICENCE`. If you don't know, don't guess: ask whoever brought the file, or take it out.
- **Sounds of your own out of numbers** (`recipe.blood`), for whatever the kit's don't have:
  ```blood
  .recipe("motor", kit.loop_of(2.0).hum(kit.Hum { hz: 58.0, rich: 0.75 }).rush(kit.Rush { hz: 260.0, beat: 58.0 }))
  .recipe("spit", kit.once(0.07).grains(kit.Grains { many: 7, over: 0.035, hz: 1800.0, to: 6500.0, long: 0.007, noise: 0.75 }))
  ```
  `kit.once(seconds)` is played, `kit.loop_of(seconds)` is held and has no seam. Lay over each other: `slide` (a tone that glides), `air` (a burst of noise), `strike` (wood, metal, stone, glass, a string), `grains` (up to 20,000 tiny ones), and what goes on: `hum` and `rush`. All come out equally loud, `.loud(0.5)` goes from there. A deep one needs fewer numbers: `.rate(.Half)` with nothing above 5000 Hz, `.rate(.Quarter)` above 2000. They are `.Own(k)` as well, counted with the others. Things that fall, boil or roll are hundreds of tiny ones, never one long noise: that sounds like a leaking pipe.
- **A sound that answers the game:** hold it and let its numbers follow, in every step. Nothing jumps, the page glides. `below` and `above` (Hz) take away the bright or the dark, `ring` lets one pitch ring out (a bowl that fills: `ring: 260.0 * (5.0f32).pow(full)`), `side` is left and right, `fade_in` and `fade_out` are seconds. A motor is two sounds, its hum by its speed and its breath by its load:
  ```blood
  s.hold(.Own(MOTOR), kit.How { loud: 0.4, pitch: 0.75 + 1.9 * turns, below: 500.0 + 3500.0 * turns })
  s.hold(.Own(LOAD), kit.How { loud: 0.45 * load, pitch: 0.75 + 1.9 * turns, below: 900.0 + 8000.0 * load })
  ```
- **Many small ones:** `s.scatter(.Own(SPIT), 2.0 + 24.0 * heat, kit.How { loud: 0.4 }, kit.Spread { pitch: 0.6, loud: 0.8, side: 0.3 })` in every step strews so many a second (240 at most), unevenly, and the same in every play.
- **Music:** `s.note` is heard each time, as high as it says, and keeps the beat however unevenly pictures come. `kit.tempo(92.0, 4)` says when: 92 beats a minute, four parts each. In every step `if g.tempo.step() is .Some(t) { if t.part == 0 { s.note(.Own(BASS), kit.How { late: t.late, pitch: kit.semitones(-5.0), long: 0.4 }) } }`. `t` has `bar`, `beat`, `part`, `count` and `late`. Let it follow the game: more instruments when more goes on, another speed. `.preload` the instruments, or the first notes are missing. `late` (seconds, up to 0.1) is also for what happens between two steps.
- The whole of it in one file, with a motor, a pan, a bowl and a band: `live-sound.blood` among the examples of the skill `orc-blood`.
- **A signal in a crowd.** In `about`, give a one-shot sound priority with `.priority("bell", 2)`. At 24 voices, dialogue comes first, then higher priorities (0 to 255, default 0), then louder sounds. Priority counts only above 0.02 loudness after distance falloff. A tie goes to the newer sound. Loops take none of these places.
- **Muffled sound.** In each step under water, call `s.muffle(.Sfx, 650.0)` and `s.muffle(.Ambient, 500.0)` to soften high sounds and keep speech clear. The cutoff is in Hz, from 200 to 20000. The last call per channel counts. Leave it out to open the channel again.
- **Mixer channels, speech priority and ducking:** assign any sound in `about` with `.channel("music", .Music)`, `.channel("radio", .Dialogue)` or `.channel("rain", .Ambient)` (default `.Sfx`; works for kit sounds too, in any order). Set a channel's loudness in `step` with `s.mix(.Music, g.music)` (`0.0` to `1.0`): like `hold`, it applies to the step that calls it, and a step without one means `1.0`, so restarting a game leaves no channel turned down. Voices on `.Dialogue` are never cut off by other channels at the 24-voice cap, and while any `.Dialogue` voice is audible (`level * dialogue_mix > 0.02`), `music` and `ambient` smoothly step back and recover once speech ends, identically in live playback and `orc see --film --sound`.
- The host sees to the rest: in the built-in browser runner, sound begins with the first key or click, is asked to be heard on an iPhone also with its switch on silent (never tried on a real one), a hidden page is silent, and M mutes once the game has asked for a sound, unless it uses M itself. For a critical cue that must not be dropped if it decodes late (such as spoken dialogue from a file), add `.preload("radio")` in `about`: the host loads and reads it behind the loading page. Keep preloaded sounds few so first load stays fast. On a live page, `window.orcSound.stats()` counts requested, started, late-dropped and unavailable cues.
- **You can't hear it, so measure it:** `orc sound` lists every sound with its length, loudness and tones and finds faults, `orc sound hit` also draws it, and `orc check` makes them all once. In a play: `expect sound.hit >= 1`.

## Flight and zoom

Use `kit.scope(70.0, 16.0)` for a lens that narrows over ten steps. Pass the result of `breath.step(hold)` as `steady`. The sway settles and returns over ten steps. Aim from the eyes after they move.

```blood
let (x, y) = sight.step(aiming, steady, i.now.look_x, i.now.look_y)
eyes.lens = sight.lens
eyes.step(hero, x, y, level)
```

Start a moving shot with `kit.projectile(at, velocity, radius)`. Call `shot.step(wind, level)` or `shot.step_on(wind, level, land)` until it hits or runs out of life. Let it begin in the open, at the eyes rather than at a muzzle that may stick in a wall: with a radius it leaves a solid it begins in. Wind is in metres per second. Draw at `shot.seen(p.between)`.

## Guided flight

Keep a `kit.LockOn {}` and stable target indices. A new candidate starts the timer. Losing sight drains it. In `step`:

```blood
let locked = g.lock.step(aim, targets, level)
if fire && locked is .Some(id) {
    g.shots.push(kit.missile(muzzle, aim.way, 24.0, 2.0, id))
}
for shot in mut g.shots {
    let goal: Option<kit.Vec3> = if shot.target < targets.len() { .Some(targets[shot.target]) } else { .None }
    if shot.step(goal, level, 0.1) is .Some(hit) { g.blast = .Some(hit.at) }
}
```

Pass `.None` for straight flight. Remove inactive shots after handling impacts and fuel expiry. In `draw`, use `seen_at`, `seen_turn` and `p.trail(shot.trail, 0.1, ink, 1.0)`.

## What things say of themselves
`orc sense` tells in words what the player has before them, in every game. It knows a thing by the name of its file (`birch_a.glb` is a birch) and a shape of your own by `mesh.called("bridge")` in `meshes`. A box is only a box to it. What a thing is, what state it is in and what one can do with it, only the game can say:

```blood
fn senses(g: Self, mut s: kit.Senses) {
    s.me(g.hero.at, g.eye.yaw)
    let door = kit.sensed("cellar door", DOOR, 2.0).is_now(if g.open { "open" } else { "closed" })
    s.thing(if g.key { door.can("open", USE, 1.5) } else { door.cannot("open", USE, 1.5, "a key") })
    s.thing(kit.sensed("loose stone", STONE, 0.4).hidden())
}
```

Then `orc sense walk --do "open cellar door"` walks there, turns to it, presses the key of `USE` and says what changed.

- **Never say more than the player could know.** A locked door is "closed" until somebody has tried it. What they aren't to know gets `.hidden()`: only `orc sense --all` tells it, for tests.
- `at` is the foot of the thing, where it is drawn. Each name is there once: "left lever", "right lever".
- The verb is one word, and the last number is from how near it works, in metres: over the floor, and up or down only what is missing between feet and eyes, foot and top. So a bell on a gallery is out of reach. Use the same rule in `step`, best in one function that both ask, or the text says what isn't so.
- Say what matters for the rules, and not each stone. Nobody asks in a step or for a picture, so it costs a player nothing, and it can't change the game.
- It is for whoever builds and tests the game. For somebody IN the game who sees and hears, take `kit.Eyes` and `kit.Noise` in `sense.blood`.
- Glass, crowds, signs, marks on things, what a monitor shows and what has a painter of its own aren't told, and a figure counts as a slim box. `orc sense` says so each time under "Not sure here". Leaves count as closed: of what stands behind a bush it says "at most 60 % of it behind birch, not sure".

## Checks
```sh
node tools/test-packages.mjs kit plain # with the pinned compiler
node kit/plain/make-shader.mjs --check
kit/example/build.sh                   # puts the example together as a game's folder and builds it for the browser runner
node kit/example/play.mjs              # after it: plays it without a screen, and reads every drawing command;
                                       # with --write FILE.play it puts down what its own player pressed
```

## Looks

**Looking at the light.** Take a still twice at the same size, level and step. Use `orc see --at 1s --no-words --out usual.png`, then `orc see --at 1s --truth --samples 16 --out still.png --compare usual.png` to see how much the light differs (a difference is expected). Start small on a processor. Add `?truth=64` to the address from `orc open` (`&truth=64` after another option) and press F8 to stop play, hide the words and watch the picture gather. Press F8 again to play on. Only the development page offers this. The number is paths per visible point, 1 to 4096, by default 4 for `see` and 128 for `?truth`. More paths help with grain. No strip or film.

The first surface is the plain painter's own, with the same pose, wind, cutouts and material. A path sees the sun, the sky and the lamps and visits up to two more surfaces. Indexed opaque meshes and cutouts block rays. Extra instances of those same meshes sent for shadows can stand outside the picture. A mesh without a visible example of its material is left out. Read `drawn.truth.shadowTriangles` for the extra count. At later hits the path sees the face normal, a smaller colour sheet and the vertex material. Glass, water, particles, haze and the finish stay with the usual painter. Use the still to look for missing shadows and bounced light within these limits. It cannot prove the lighting is right. The JSON field `drawn.truth` gives the actual sample count, size, mesh counts and limits.

For planted copies and clustered models the photo reads the lists that the card selected for that frame. `drawn.truth.indirectTriangles` counts the triangles in those indirect draws before adding shadow casters. The lists stay on the card during play.

In a game with local light, paths take the place of the bounce and mirror passes. They sample the main lamps. Extra lamps in the spatial grid and offscreen proxy boxes do not participate.

In a game with temporal scaling, a photo uses the current view down to its fraction of a pixel. It gathers light without the earlier frames or motion blur. Fine edges may therefore differ from a moving view. Play resumes with the game's own light history.

**Rays for another painter.** `plain.ray_tree(faces)` takes a slice of `plain.RayTriangle { a, b, c, id }` with three points in metres and a u32 of your own. It returns `.None` for empty input, non-finite points or centres, or more than 2,796,202 faces. Keep the result for as long as the mesh stays put. In a host with storage buffers, bind `nodes` and `triangles` at group 0, bindings 0 and 1, read only, with their exact byte lengths. They take 32 bytes per box (twice the number of groups of four faces, less one) and 48 per triangle. Append your shader to `plain.RAYS_WGSL`. `ray_hit(origin, unit_direction, near, far)` returns `found`, distance `t` in [near, far), `id` and weights `uv` of b and c. Both sides count. A miss has t equal to far.

For moving corners keep the triangle order. With `plain.RAYS_REFIT_WGSL`, make the box buffer writable and bind one uniform u32 at binding 2. For each row, deepest first, set it to the row's first index (one less than a power of two) and dispatch `refit` in groups of 64 covering that row. Use distinct uniform offsets if recording together. This also builds all boxes from scratch. Sort again after large changes of neighbourhood. These are building blocks for a painter, with no new commands for the game to send.
**Daylight exposure.** With temporal rendering and `p.display.adapt` on, set `p.day_meter = .Some(kit.DayMeter { stops: 0.5 })` to keep a fire or a change of surface from adjusting the whole picture. Supply 0 to 2.5 stops above `p.exposure`. One stop doubles the light. The reading follows changes at 0.2 stops per second of picture time and starts afresh on a cut. Add `room: .Some(kit.block(middle, size))` to fade back to ordinary automatic exposure over the first metre inside that solid. The final camera determines the distance, including a free camera. Leave the meter out at night or wherever the eye should adapt to the picture itself.

**Local light.** Say `fn indirect() -> bool { true }` in the game's impl and set `p.indirect = .Some(kit.Indirect {})`. On solid surfaces this replaces the usual corner shade with a visibility mask and light from nearby parts of the picture. The mask gathers one sample per two pixels on each axis, or per three when both inner dimensions reach 960. The blend checks depth and normals at every pixel. Set `corners` and `bounce` separately from 0 to 2 (1 as given). Leave out `p.indirect` for the usual picture. It reads depth and normals even on low. It looks along four spokes on low and medium, six on high and eight on cinema. It follows the host level or, with temporal reconstruction, the chosen light level. Set `cinema: true` only to force eight spokes on every level.

Set `mirrors` from 0 to 2 for nearby reflections on smooth solid surfaces. Roughness widens the reflection and above 0.72 only the reflection of the surroundings remains. Where a ray misses the picture, the field and the reflection of the surroundings remain. Leaves and distant crowd forms take no rays. Glass, sprites and the sea come later and stay out of these reflections.

With `mirrors`, the nearest light boxes in each direction colour the reflection of the sky and ground, also behind the eye. This small map is shared by all surfaces, so the outline is approximate. The eye sees past a box it is inside. Boxes fade out between 18 and 32 metres. A reflection picture of your own still takes its chosen share.

**Larger groups of lamps.** Set `many_lamps: true` in `kit.Indirect` to raise the selection limit to 512. The strongest keep their highlights and the usual shadow budget. With temporal reconstruction the light level picks 4, 10, 14 or 16 for this group. The rest light solid objects within about 50 metres horizontally and 24 vertically, fading at the edge. Every five metres a cluster keeps two sources and a broad light for the others. Four neighbouring clusters share a point. The same field stays on the card until a lamp, its rank or the camera cell changes. The extra lamps use estimated diffuse colour. They cast no shadows and can light through walls. Give lamps near a wall priority and `casts: true`.

For light from behind the camera give `blocks: [kit.LightBlock { at, size, color: kit.rgb(0x908478) }]` to `kit.Indirect`. World axes, whole sizes in metres. Give the bare colour of each wall, floor or crown. A crown can have `cover: 0.6`. Keep up to 48 near the eye, even those out of sight. A field of probes follows the eye and samples them in six directions, with sunlight, shade and nearby lamps. Each probe keeps the distance to a wall in each direction. With `corners`, the upward ray shades the ground under a roof or crown even when `bounce` and `mirrors` are zero. A narrow object between the rays can still leak light. These boxes never show or change the rules.

For damp flagstones give one box `damp: 0.9` (0 dry to 1 soaked). Put its top at the height of the floor. With `mirrors` on, upward-facing solid surfaces within four centimetres of that top darken and take soft reflections, fading out at the edges. Use `cover: 0.0` if you already have a box for the ground. Only solid things in the picture give a detailed reflection. Sprites come later. This costs no extra pass.

A game fills `kit.Picture` and never paints. What it gets without asking: sunlight with soft shadows (`packages/sun`), automatic half-resolution screen-space ambient occlusion / SSAO (`packages/lens`: darkens corners, folds and the ground under things in ambient and diffuse lamp light, and to a lesser extent direct sunlight; off on low and on the two lowest steps of medium), the sky mirrored in what is smooth, light that may be brighter than white with a tone curve that brings it to the screen, glow around whatever is bright, clouds, worn edges on boxes and cylinders, a little unevenness in every plain colour, smooth edges. So leave out painted shadows and stand-in lights, and don't fill large surfaces with full-strength or pure white colours: `0xE9E4D8` looks better than `0xFFFFFF`.

**Models.** Name them in `about`: `kit.about("Moon Race").model("ship.glb").model("ring.glb")`, files below `assets/`, and draw them with `p.add(kit.Thing { shape: .Model(0), at, turn })`. `color` tints a model, `size` stretches it. A file that is missing or broken stops the game with its name. A missing model used only for planting is reported by the page and skips just those copies. `orc publish` takes the game only with a line in CREDITS.md for each file, and `orc check` prints the line to write: `- assets/ship.glb: WHO MADE IT, WHERE FROM, LICENCE`.
- With many models or sounds (some hundreds), split the fluent chain every ~200 calls (`let a = kit.about("Game").model(..)` then `a = a.model(..)`) or use `.add_models(["a.glb", "b.glb"])`, so Blood does not hit its expression nesting ceiling. Positional `.Model(n)` and `.Own(n)` indices stay the same.
- **Large games begin sooner** when what isn't needed at once comes while one plays: `.later(["cave.glb", "troll.glb"])` in `about`, models and figures by their files, the soonest needed first. All others are waited for before the first picture, as without it. Is one needed before it is here, the game stands still until it is, says "Loading", and goes on where it was: there is never a hole in the picture, and a play comes out the same. It only helps when `draw` leaves out what is far away or in another room, for a picture waits for every model it holds, also for one behind the camera. Numbers stay as they are. With `orc_spare` from the starter in `game/web.blood`, `orc check` suggests a list when the first picture leaves at least 10 MB unused. Check the order against your own route. `orc publish` reports the packed startup size beside the full folder size.
- Metres, +y up, **front to -z**, the origin where the game puts it: the foot of a tree, the middle of a ship. glTF 2.0 in one `.glb`, triangles with indices and normals.
- One file is one stiff thing, except a figure. What moves by itself, such as a wheel, is a file of its own with its pivot in the origin.
- Materials with colour, metal, roughness and emission; colours in the corners multiply the material's. Emission 1 in the file is 4 here, so it glows.
- Pictures inside the file, PNG or JPEG: colour, normal, roughness and metal (closed-in places in red), emission. Up to 512, 1024 and 2048 a side are shown on low, medium and high. Closed-in places are read from that same picture, not from one of their own. They are decoded on another thread; until then the material's plain colour stands there.
- For an optional larger version use `orc pack art/wall.glb --out built-wall`. Copy the model and its `surfaces/` into `assets/`. The preview comes first, then the card takes compressed sizes as the object fills more of the screen. Keep the original outside the game. See [Pictures in blocks](../docs/packed-pictures.md).
- Refused with a reason: node matrices, compressed meshes, cameras, lights, every extension but `KHR_materials_specular`. A file with bones stands stiff as a model; what is to move with them is a figure.
- **Glass:** a material with `alphaMode` `BLEND`; its alpha says how much it covers, 0.15 for clear glass and 0.6 for dark. One sees what is behind it, and it mirrors the sky, most at a flat angle. Use one thin layer facing outwards, roughness near 0.05. Panes are drawn farthest first by the middle of each mesh. Give overlapping panes separate things. The triangles within one mesh keep their order. A material with `MASK` cuts holes wherever texture, vertex and material alpha multiplied together fall below `alphaCutoff` (0.5 by default), including in shadows. A sheet with `doubleSided: true` shows both sides, each lit from its own side.
- As a rule up to 15,000 triangles for the hero, 3,000 for a thing, 500 for what stands there a hundred times, 150,000 in a picture, each counted once. The number that `orc check` tells is up to four times as large, because shadows draw everything again. All copies of one model are one draw for each material with pictures, and one for all the others together.

**Figures** (how to move one stands above) have the same light, shadows and materials as models, with these differences:
- Files of others do as they are: any units, for `tall` in metres sets the size, and the feet stand on the actor's place. The front in the file is +z, as glTF has it, and not -z as for a model; `front` on the actor is for files made another way: `orc model` reads it from the feet and gives the line to write, for example `fox.front = kit.vec3(0.0, 0.0, -1.0)`. Without it such a figure walks backwards.
- Glass (`BLEND`) is painted with other panes, ordered by the middle of the pose. Use it for visors and lenses. Figures also show holes with `MASK`. Both sides of every triangle are drawn, and `doubleSided` turns the normal towards the side you see.
- `color` tints the whole figure, `glow` is for its glowing parts as in a model, and what glows lights what is near it.
- What a hand holds is a thing like any other, with its own size in metres.
- However many figures there are of one file, each of its parts, a mesh with one material, is one draw. Each figure is posed anew in every picture, so a crowd costs the processor and not only the graphics card. Small ones, lower than about 7 % of the picture, share a pose if they only play the same clip at the same moment: a far crowd costs less than half.

**Layers on a model or figure.** To darken a rock where it is wet and let moss take hold on its upper side, add this to the game's impl. It works with ordinary or packed pictures.

```blood
    fn surface_layers() -> Vec<kit.SurfaceLayer> {
        [
            kit.SurfaceLayer { file: "rock.glb", kind: .Moss, slope: 0.8, hollows: 0.35, parallax: 0.005 },
            kit.SurfaceLayer { file: "rock.glb", kind: .Wet, amount: 0.35, height: 0.1, rise: -2.0 }
        ]
    }
```

- Name a file from models or figures. Optionally give the exact `material` name. The first layer touches the base. Up to three may match one material. The file must have pictures. Glass keeps its own light.
- Choose `.Moss`, `.Dust`, `.Rust` or `.Snow` for deposits, `.Wet` or `.Varnish` for a clear reflection, `.Cloth` for a grazing sheen, `.Leaf` for backlighting or `.Mail` for linked highlights on metal. The clear reflection takes the sun and sky. Lamps light the base. Set `tint` with `kit.rgb`, `rough` from 0 to 1 or leave it negative for the usual finish, and `relief` from 0 to 2 for the normal.
- `amount`, `hollows` and `mask` run from 0 to 1. The latter two favour dark red and high alpha in the material data. `slope` runs from -1 under an overhang to 1 on the top. Zero ignores the slope. A positive `rise` starts the layer above `height` in world metres. A negative one puts it below. The transition is one metre divided by the absolute rise. Zero ignores height.
- For dye under a polish use `kind: .Stain, tint: kit.rgb(0x853A21), mask: 1.0`. White in the alpha channel of the material data applies the full tint, black leaves the colour alone. The tint multiplies the base in linear light. Stain keeps the normal, roughness, metal and reflections. It ignores `rough` and `relief`.
- Only the bottom layer sets `parallax` and `detail`. Close relief shifts the lookup on High and above. It uses red occlusion as an estimate of height, in metres of relief up to 0.04. Leave it off on cutouts and atlases. It never changes a silhouette or collision.
- Use `.Grain, detail: 3.0` to mix in smaller colour and slopes, three repeats across one tile. Use this **only** for pictures that repeat cleanly, or the four padded tiles of a layered ground mesh. The tiles keep their own borders. Low omits this detail, Medium takes one example, higher levels blend three translated examples to break up repeats. The detail fades as it gets finer than a pixel. Use a decal for an individual mark.
- A material can keep its baked colours and use a repeating scan in the coordinates of the object. Put `kind: .Grain, atlas: true, detail: 6.0` on one packed ground model. Start another model’s list with `kind: .Grain, tile: 5, metres: 0.58, amount: 0.7`. Instances share the same textures even when the ground itself is off screen. Give the first layer of the selected material these fields. The [nine-tile layout](../docs/packed-pictures.md#shared-tiles) replaces the usual four squares when enabled.
- Leave the list empty to keep the ordinary shaders and layouts. In `orc speed --prices` look for `close relief`, `material layers`, `texture grain` and `measured tiles`. These costs overlap. Removing the layers also removes their contribution to the light.

**Marks on solids.** Say `fn decals() -> bool { true }` in `impl kit.Game`, then try `p.decal(kit.Decal { at: kit.Vec3 {}, kind: .Footprint, size: kit.vec3(0.22, 0.25, 0.34), color: kit.rgb(0x453224) })`. The box projects onto opaque surfaces inside it. Splashes, footprints, treads and puddles fade on steep sides. Give the whole width, depth of projection and length in metres. A side of zero or less leaves no mark. Neither does one that has faded away, and one outside the picture costs next to nothing. A wet floor doesn't mirror marks. Turn its up towards the surface normal with `turn`. Keep the depth small to avoid marking the other side of a wall. A mark still shows with the eye inside the box. Only the sun and sky light a mark, so it can look almost black in a room lit by lamps. The box marks figures too, so keep it shallow where people walk.

Choose `.Splat`, `.Footprint`, `.Tread`, `.Scorch`, `.Crack` or `.Puddle`. Set `seed` for variation and `fade` from 1 to 0 as a mark wears away. Keep and age marks in the game. Draw at most 2048 per picture, oldest first. To avoid a pause when the first mark appears, put one out of sight in the opening picture.

**Surfaces** of a thing without a file: `rough` (0 a mirror, 1 chalk), `metal`, and `glow` (1 is as bright as white in the sun, from 3 on it spills over). In a model `glow` is for its glowing parts: 0 as made, 1 twice as bright, -1 off. `casts: false` for what throws no shadow, such as a flame. `shaded: false` for what no shadow of others falls on: clouds made as a shape, for with sharp shadows on it a sea of clouds looks like snow. A coloured glow keeps its colour up to about 2; then it gets paler, as a real light does, and with 6 red is pink. 0.5 to 1 for a sign or a stone that shines, 1.4 to 2 for embers and lamps, 3 and more for what is to dazzle.

**Pictures on an own shape.** Say `fn mapped_meshes() -> bool { true }` in the game's impl. Name the model with `.model("sheet.glb")`. Its first material must be on a mesh and have two pictures, base colour and metallic-roughness. They are shared with the shape. The second is read as data, with the channels described below. Give both pictures at least two pixels across.

- `m.mapping = .Some(.Foliage(0))` takes the pictures of model 0. Use `m.mapped(at, normal, light, kit.vec3(u, v, 0.0))` for every corner. The top left is (0, 0), the bottom right (1, 1). Both sides take light by the normal you give. Alpha below half makes a hole in the picture and its shadows. The smaller sizes keep close to the same share covered across the whole picture. Leave a margin round each leaf in a sheet. The four data channels are the normal to the right and up (half means level), occlusion (1 open) and roughness.
- `m.mapping = .Some(.Layers(0, 3.0))` lays four tiles on the shape's x and z axes. Each repeats about every 3 metres here. Put them two by two in each picture, in reading order. Wrap a sixteenth of each tile's side round every edge inside its square. The data channels are slopes to the right and up, height (half at the surface) and roughness. Give `m.mapped` the shares of the first three as its last argument, all non-negative, together at most 1. The last tile gets the rest. Higher spots show through first. Give the corner the colour to see from far away.
- For thin ribbons in `Foliage`, call `m.blade_edge(i, offset)` on each corner. Give the signed offset in metres from the midrib in the shape's x and z plane, zero at the point. Mark the first mesh before any updates. The edges spread by up to 14 mm each as the stroke falls below two pixels. Light and slope soften with the share the original blade covers. Use `blown` for the taper's bend, from 0 to 1.
- `p.pushers.push((foot, 0.48f32))` parts marked blades within 48 cm of a foot. Give up to two world positions and positive radii in metres each picture. As the foot passes, the tips lift back up. The bend mark pins roots in place. The previous picture keeps its own feet for motion.
- Set `m.first_tile = .Some(kit.rgb(0x808080))` on `Layers` if the first tile averages middle grey and should take the corner paint up close. Give the actual mean colour with all channels above zero. Each channel can gain up to 31.875 times its original light. The other three tiles keep their colours.
- For a wall or an overhang, set `m.triplanar = true` on a `Layers` mesh at the start. Supply one repeating picture across the whole square without padding. Give its width in metres and the same data channels as above. The slopes blend over the three axes of the shape. Give `mapped` a last argument of `kit.Vec3 {}` for full roughness or `kit.vec3(0.6, 0.0, 0.0)` to lower it by 60 percent. With `first_tile` give the mean colour of the whole picture.
- `light` is linear, as for `painted`. The thing's own colour tints both kinds. Use `rough: 1.0` for the roughness in the picture. Neither takes harm. Keep the mapping unchanged in `update_mesh`. Wind works as before.
- On `.Foliage` a corner may tell more: `m.leaf(corner, open, thin)`. `open` is the share of the sky that it sees past its own plant, 0 to 1, and `thin` how much light goes through it, 0 for wood and about 0.2 for a needle. A part of the sun goes on from leaf to leaf by it, so the dark side of a crown stays green. Call it for every corner or for none: the others count as open and thin. Such a mesh takes the whole slope of its picture on both sides, and its depth stays green and dark without the grey of the mirrored sky. Bake `open` where the plant is made: along some thirty ways from each leaf, how much green lies before the sky.

**Planted shapes.** Give the graphics card copies of own meshes once, after start and before any scene. Leave them out of `draw`. Each frame the card finds which ones fit in the picture. Even a tree behind the eye can shade the ground.

```blood
fn clusters() -> bool { true }
fn planted(g: Self) -> Vec<kit.Cluster> {
    [kit.Cluster { thing: kit.Thing { shape: .Own(0), at: kit.vec3(0.0, 0.0, -28.0) },
        middle: .Some((1, 0.025)), far: .Some((2, 0.09)), shade: 60.0 }]
}
```

Here meshes 1 and 2 show the same shape more cheaply. Give each its error in world metres after scaling, in increasing order. It takes over below one pixel at the near side of the bounding sphere. For a tuft use `fade: .Some((12.0, 24.0))` to lower it gradually on its own y axis. Both fade and shade are distances in horizontal metres. A `fade` also saves memory on the card: room is kept only for as many copies as can stand that near to one eye, not for all of them. Copies with `grow` keep room for all. For a fixed scene with still occluders only, `occlusion: true` tests the previous picture's depth after the camera has stood still. Leave it off with moving occluders.

For a large planting give `fn plant_parts(g: Self) -> Option<kit.PlantParts>`. Return `.None` to use `planted` as above. With `.Some(kit.PlantParts { parts: 40, room: 200000 })` the renderer asks `fn planted_part(g: Self, part: u32) -> Vec<kit.Cluster>` for parts 0 through 39 in order. It packs them into one list at the first picture. Use only fixed data that stays the same through a change of scene and steps of play. Give all copies with an assembly in part zero so the renderer can count the nearby pieces together.

Give `room` in copies for the whole list, allowing a little extra. Name every model number in `models` so its file comes from the start. If one is missing the renderer keeps the copies for the ordinary retry. Set `near: true` for casters with `.Near`, `crowns: true` for crowns and `occlusion: true` if the copies use occlusion. Leave those fields out otherwise.

For a sparse layer beyond the near blades, give a copy `grow: .Some((8.0, 14.0))` and `fade: .Some((20.0, 38.0))`. It rises from its foot between 8 and 14 m, then sinks between 20 and 38 m. Finish growing before or at the start of the fade. Leave `crown` at zero. In draw, `p.grow_range` multiplies both pairs of distances for copies with `grow`. It starts at 1. Use 0 to hide the layer. The shadow distance stays in metres.

Use plain, non-glowing, unharmed own shapes, fixed in size and geometry. A `.Model` with one solid part is also allowed, with no wind, opening or extra levels. Its file is requested from the start even if named in `.later`. A file that arrives after the first picture adds its own copies then. `orc check` fails if any are still missing after loading. Wind and mapped pictures work. Only mapped leaves can open. Main eye and sunlight only, no monitors, mirrors, lamp shadows or per-copy inspection. Up to 800,000 copies and 128 MiB of places on the card (80 bytes per copy per shape and again for casters). Requires compute and indexed indirect draws. Reported instances and triangles cover direct draws only.

With outdoor shadows use `shadow_range: .Near` on blades that cast only in the first square. Other copies of that mesh may still cast further. The cached `.Ridge` map needs fixed ground, so leave its casters in the ordinary draw list.

**A whole from pieces.** A tree that holds from half a metre has too many triangles for one mesh. Give its limbs as meshes of their own, each with up to three shapes, and say once where they sit:

```blood
fn assemblies(g: Self) -> Vec<kit.Assembly> {
    [kit.Assembly { within: 24.0, pieces: [
        kit.Piece { shape: 4, middle: .Some((5, 0.006)) },                                // the stem
        kit.Piece { shape: 6, middle: .Some((7, 0.003)), far: .Some((8, 0.008)), at: kit.vec3(0.1, 2.0, 0.0), bend: 0.2, sway: 0.08, open: 0.6 },
    ] }]
}
```

A copy with `assembly: .Some(0)` comes apart nearer than `within` metres on the ground, twice as far if it is twice as large. Its own `shape`, `middle` and `far` take over beyond that, so let them show the same pieces. The card picks a shape for each piece by itself: the errors are metres of the piece at size 1 and grow with the copy. `at`, `turn` and `size` lie in the axes of the whole. `bend` says how far the piece goes along when the whole leans, as for `m.blown`, and `sway` how far its own tips go, in metres. `open` is the share of the sky that the rest of the whole leaves it, for a `.Foliage` mesh. With `until` a piece is gone beyond so many metres, and with `casts: false` it throws no shadow. Pieces throw their shadow into the first square of the sun alone, each in its cheapest shape. Into the wider squares the copy throws that of its own `middle`, near or far, so let that one be light. The engine makes room for as many pieces as can stand near one eye; on a very tall picture, where more of the finest would show, the next shape takes what is over. A copy with an assembly cannot `fade` or `grow`, and one that `opens` needs `.Foliage` meshes throughout.

For a distant upright tree, set `crown` to its local height and give the last mesh a `.Foliage` sheet. Bake 64 views in an eight by eight square in a quarter of a sheet (four species). Put the mesh flat on xy about the centre of the tree in units of one height. Give it coordinates in the top left tile of its quarter. The view index uses the octahedral map of the direction to the eye in local x, z, y order, with up at the centre. Red and green store the normal as for foliage, blue is distance towards the eye in heights times 192 plus 128, alpha is roughness. Give the mesh enough corners for this depth to change its shape. Its shadow still uses the middle mesh. A tree that nobody can come near may have the picture as its only shape from the start, with `casts: false` and without `middle` and `far`. That saves two thirds of its room on the card.

**Dense solids.** Run `orc model rock.glb --clusters stone.glb` and use the new model as usual, with `clusters()` on. Give it one node, one indexed opaque part with normals and no animation. The tool keeps a common border between groups and bounds how far the surface can move in metres. Many distinct corners along seams can leave few points to combine.

Give each copy its own place, turn and size. In `planted` use `kit.Cluster { thing: kit.Thing { shape: .Model(0), at: kit.AHEAD }, shade: 60.0 }`. Leave `middle` and `far` empty. A single dispatch chooses detail for all the solids that share a planting. Ordinary copies in `draw` share a dispatch too. The tolerance for each copy is one internal pixel on high and cinema, two on medium or three on low. Each sun square uses one of its own texels. Openings, harm, mirrors and lamp shadows keep the full mesh.

The main camera skips groups outside the picture. New files also let it omit groups facing away unless the material has two sides. With a depth pass, `fn cluster_depth() -> bool { true }` tests groups against the last picture while the camera stands still. A second test against the new depth recovers groups uncovered by a moving object before the light is drawn. A camera change or resize skips the old depth. The separate `occlusion` switch on a whole planted copy still requires fixed occluders.

Each page holds up to 128 triangles with byte indices and a table of shared points. An ordinary host can still read the original geometry. The card keeps the tree and reserves eight bytes per page per copy for each view, including another camera list and four bytes per group per copy for the second test when enabled. Each storage buffer is limited to 128 MiB. Trees from older files keep working with their original indices.

**Many small round things:** a `p.ball` has 224, 960 or 2,208 triangles on low, medium and high. For a hundred apples put `kit.ball_mesh(10)` into `meshes` and draw it as `.Own(0)`: 80 triangles each.

**What it is made of:** `stuff` on a thing, or `p.of(.Stone)` right after `p.box(..)` and the like: `Stone`, `Brick`, `Tile`, `Wood`, `Metal`, `Rust`, `Sand`, `Earth`, `Grass`, `Snow`, `Cloth`, `Limestone` (pale and even, for paving and columns; also by the name sandstone), `Leaves` (treetops, bushes, hedges: green all round, while `Grass` is ground, green on top and earth on its sides). Cracks, joints, boards and scratches are worked out in metres; `color` stays the colour. In a model the material's name does it: anything with `stone`, `brick`, `wood`, `rust`, `steel` and so on in it, as long as the material has no pictures. On the low level the finest layers and the relief are left out. A `match` over `kit.Stuff` should have a line `_ => ..`: later versions bring more names.

`Limestone` and `Leaves` are more than that: the engine brings real pictures of them, made with Bloodshot, and lays them on every box, ball, column, own shape and material of that name, two metres and one metre large, without a seam. There is nothing to load or to name. Equal things side by side show the same spots; `seed: 1`, `seed: 2` and so on give each another part of the picture, so keep the number with the thing. `p.pictured = false` brings the worked-out patterns back.

**Harm:** what has happened to a thing: burnt, wet, frozen. The game says once that it uses it, in `impl kit.Game` like `figures`, and sets it anew in every `draw`, from numbers that it keeps:
```blood
fn harms() -> bool { true }
// in draw
p.add(kit.Thing { shape: .Model(0), at, harm: kit.Harm { burnt: g.burnt, embers: g.embers, from: kit.vec3(0.0, -0.5, 0.0), reach: 1.2 } })
```
- `burnt` goes from 0 over brown and black to charcoal at 1, from the place `from` as far as `reach` metres, both in the thing's own axes. Leave `reach` out and it burns everywhere at once. A fire that spreads has a `reach` that grows from 0.01: `reach: std.f32.max(0.01, g.fire_age * 0.4)`. Below 0 nothing burns yet, and 0 is everywhere. `embers` lets what is burnt glow. It lights nothing: put a `kit.Lamp` beside it, and flames and smoke as sprites.
- `wet` from 0 to 1 soaks into wood and hide, runs down in the grain and hangs in drops on metal and tusk; `frost` from 0 to 1 begins on edges, on tips and on what looks up. Rain that puts out a fire: `embers` down while `wet` goes up.
- **Name the materials** of a model: wood, iron or steel, hide or leather or cord, tusk or bone or horn, reed or straw, stone or clay. Each burns in its own way. Without a name, what the file says is metal takes it as metal and all else as wood, whose grain runs upwards in the file. In a material without any picture only the names of `stuff` count (wood, metal, stone, cloth and so on); hide and tusk burn like wood there.
- It is the look alone. Nothing spreads by itself, nothing in the game changes, and figures, glass and cutouts don't take it.
- Its shaders are made beside the game, from the second picture on, so the game doesn't wait for them when the first thing burns. In the first second or two a thing may still be drawn unharmed; what the very first picture shows harmed is waited for. Without `harms` a game has nothing of all this to load, and a thing with `harm` is an error that says what to write. What a figure holds is drawn unharmed then, without that error.
- With `p.painted_light` it is lit like everything else. Leaves of trees with seasons don't take it.
- One picture shows at most about 4,000 harmed parts; more than that are drawn unharmed. A model has a part for each material with pictures.

**Plants:** a hedge that is only a box with a pattern has the outline of a box. Make a rough body and grow leaves on it, both in `meshes`: `let body = ..` and `kit.leaves_on(body, kit.Leaf { long: 0.25, many: 60.0 }, 7)`. Draw the body with `stuff: .Leaves` in a dark green, the leaves at the same place with `stuff: .Leaves`, `thin: true`, `color: kit.rgb(0xFFFFFF)` and `casts: false`: the body throws the shadow, and the sun shines through the leaves. `kit.ivy_along(mut m, path, out, leaf, seed)` grows ivy along a wall, `kit.tuft(..)` grass in a joint or on a meadow. A leaf is two triangles (`fine: true` makes it four, rounder, for what stands right in front of the camera), and one call grows at most 200,000 of them. So make a second mesh for what is far away, with leaves twice as long and a fifth as many, and make a long hedge out of several pieces, so that those out of sight cost less.

**Weather.** Start with `let sky = kit.weather(seed)`. Set `sky.set(.Storm, kit.steps_of(15.0))` once and call `sky.step()` every step. `sky.thunder` lasts one step. Use `.Clear`, `.Overcast`, `.Rain`, `.Storm`, `.Snow` or `.Blizzard`. In draw, after daylight and the camera, use `let at = p.camera.at` and `sky.apply(mut p, at)`. Set `sky.ground_level` to the height of the floor. `apply` keeps a wet floor and wind already set. Clouds dim the sun and stars and soften shadows. Over a painted sky set `p.painted.mix = 1.0 - sky.cloudy`, or one sees neither the clouds nor the lightning. Calm pictures have fewer drops or flakes and no flash. Rain and snow fall through roofs, so indoors skip `apply` or set `rain` and `snow` to zero on a copy. From the first drops a wet floor costs what the section 'What these two cost' describes.

For rain alone use `p.precipitation(seed, .Rain, at, kit.vec3(16.0, 10.0, 16.0), 400, sky.wind, kit.rgb(0xBECFE0))`. The box may follow the camera.

**Wind:** `p.wind = kit.Wind { way: kit.vec3(0.9, 0.0, -0.4), strong: 0.6 }` lets gusts run through everything that has a `sway`: so many metres its loosest twig goes when `strong` is 1. 0.1 to 0.15 for grass and ferns, 0.25 for an oak, 0.6 for a birch. Shadows of the sun and of lamps sway along. What sways little sways fast, as on real plants: grass 1.4 times a second, a tree with 0.25 half as often, one with 0.5 every three and a half seconds. Each plant and each branch has a time of its own, and the graphics card works it out, not the game. Which part moves how much stands in the shape:
- `kit.tuft(..)` says it by itself. `kit.leaves_on(..)` and `kit.ivy_along(..)` don't: they stand still.
- An own shape: `m.blown(corner, bend, loose, cluster, flutter)`. `bend` is how far the corner goes along when the whole plant leans, 0 at the ground and 1 at the farthest tip. `loose` is how much it swings with its own branch, 0 where that leaves the trunk; `cluster` is the branch's number, below 64. `flutter` is for the tips of leaves. All but the number go from 0 to 1.
- A model **without pictures**: `TEXCOORD_0.x` is `bend`, `TEXCOORD_0.y` the cluster's number plus `loose` (up to 0.98), and the fourth of `COLOR_0` is 1 minus `flutter`. What hangs on something shares at least one corner with it exactly: the same place, and the same bend, looseness, cluster and flutter. A leaf that begins in the middle of a twig's triangle moves otherwise than the twig does there, and slips off it. With pictures it says the first two in `TEXCOORD_1`, its leaves flutter by themselves, and one that shines stands still.
- Leaves in a model: a material called `thin_leaves` lets the sun through and gets no pattern.
- The game asks how strong it blows somewhere: `wind.at(place, p.time)`, for the sound of it or for leaves that fly. It never changes the rules by itself.

**Trees and seasons:** `orc make` grows trees out of numbers (`docs/models.md`, "A tree"). One number from 0 to 1 is their year: 0 midwinter, 0.25 buds, 0.5 summer, 0.8 the height of autumn, 1 is 0 again.
```blood
p.add(kit.Thing { shape: .Model(OAK), at: oak.at, sway: 0.25, season: g.season })
let trees = [kit.Shed { at: oak.at, reach: 7.5, low: 2.5, high: 12.0, season: g.season }]     // where leaves come from
p.leaves_fall(g.seed, trees, kit.Thing { shape: .Model(LEAF), at: kit.Vec3 {} }, 300, { (x: f32, z: f32) -> f32 => g.height(x, z) })
p.leaves_lie(g.seed, trees, kit.Thing { shape: .Model(LITTER), at: kit.Vec3 {} }, 300, { (x: f32, z: f32) -> f32 => g.height(x, z) })
```
- Leaves turn one by one, the outer and upper ones first, come loose, turn and drift with the wind down to the ground, more of them when a gust goes through the crown. Under the tree a carpet grows, and in spring it is gone. All of it is worked out from `season`, `p.time` and the seed: the same play gives the same leaves, and nothing has to be kept.
- Name all three files in `about`, `.model("oak.glb").model("oak_leaf.glb").model("oak_litter.glb")`, and give each its line in CREDITS.md. Without `p.wind = kit.Wind { strong: 0.5 }` nothing sways, and leaves fall straight.
- Only the tree gets `season`. The leaf and the patch are autumn's already.
- `season` is yours to move: a day a minute, one step for each level, or a place on the way. Move it slowly, a whole year in 20 seconds at the fastest. A thing that says nothing of it has summer, 0.5, and is what it always was.
- The last numbers of both calls are the most leaves and patches in one picture. Trees further away than 48 metres shed none. Give all trees that shed in one list.
- `rich` in `Shed` is how richly a tree sheds. 1, as one of a wood, is what it has without it. An oak that stands alone in a meadow looks thin so: give it `rich: 12.0` and let both calls have more, 1500 say. That is up to twelve times the leaves in the air and up to four times the carpet.
- A file may have several forms of the same thing, one of them shown by distance: mesh nodes called `form_0`, `form_28` and `form_70`, from so many metres on. Trees have them already, and any other model may. A thing twice as large changes twice as far away.

**Shadows while one walks:** how far the sharpest shadows reach is chosen by what stands near, in big steps, and in a wood one would see them change. `p.shadow_reach = 14.0` holds it, metres, 4 to 64.

**Long views outdoors.** In the game use

```blood
fn shadows(level: u32) -> kit.Shadows {
    if level == 0 { .Low } else if level == 1 { .Medium } else { .High }
}
```

- Choose once when opening the game. Leave it out for `.Usual`, the shadows above. `.Off` keeps the lights and skips their maps. `.Cinema` is also a choice for the shadows alone.
- For a slowly moving landscape set `p.hold_shadows = true` and advance `p.time` in seconds. High and Cinema keep the two outer squares for up to two further pictures within 16 ms. Their centres stay fixed in the world. A camera jump, new sun direction, wind or reach draws them again. The closest square updates every picture. Leave this off for fast distant casters.
- High and Cinema also look along the first 6.8 cm of a sun ray for contact shadows within 12 metres. They need the depth pass before the light, so this part is off on a low picture and in games with monitors. It only sees the nearest surfaces in the main view.
- Outdoor lamp shadows use one depth array. Low holds two lamps with 192 pixels per side, Medium four with 256, High six with 320 and Cinema eight with 384. Among the casting lamps chosen for the picture, apparent reach decides which get maps. Keep a flame's place, reach and clearance fixed and vary its brightness. Brightness alone never makes a page dirty.
- The sun looks straight down its own rays onto squares centred on the camera, independent of where it faces. Their half widths are 9, 36 and 144 metres. `p.shadow_reach` sets the first, the others follow at four and sixteen times that. The first two run on Low (768 pixels across) and Medium (1280). High (1536) and Cinema (2048) have all three. Where squares meet, the painter blends them. On Medium and up, the farther the caster, the softer the edge.
- A thing with `casts: false` casts nothing. Leave `shadow_range` at `.All` for a tree. Use `.Near` for little things like grass that only the first square needs. Use `.Ridge` for still ground, such as a mesh built from heights. It shades all three squares and beyond, up to about 1.5 km from the centre, from a layer of its own. Keep its shape and place still and the painter keeps this layer across frames. A change of sun, a different set of hills, a new shape or crossing a 128 m cell draws it again. Moving leaves and figures never go on it. A ridge casts no lamp shadow. With `.Usual` the painter ignores `shadow_range`.

**Old stone:** `stuff: .Limestone` with `old: true` (or `p.old()` after `p.of(.Limestone)`) is pale stone that has stood outside for long, with rain streaks, lichen, dirt in its corners and moss on what looks up. Without `old` it is the same stone, kept clean. Old limestone is worked out by the shader and asks for no picture.

**A corner's own colour:** `m.painted(at, normal, kit.rgb(0x4F7233).light())` instead of `m.corner(at, normal)`; it is multiplied with the thing's `color`.

**A round length along a line.** For a cable with two bends use `m.tube([a, b, c, d], 0.02, kit.rgb(0x686564).light())`. Give the radius in metres and optionally the number of sides last (six by default, at least three). Each bend shares one ring. The two ends are flat. Leave room for the radius inside each bend and avoid turns straight back. Repeated points are skipped. A line without length or a radius of zero adds nothing.

**A helper for an own shape** is a `fn` beside the one that builds it, not a closure in a `let`, which cannot use the local values of the function around it: `priv fn at(first: u32, wide: u64, row: u64, col: u64) -> u32 { first + (row * wide + col).to_u32() }`, called as `m.join(at(first, wide, r, c), ..)`. More in `../docs/blood.md`, point 14.

**Changing a mesh:** Say `fn meshes_change() -> bool { true }` in `impl kit.Game` and reserve a place in `meshes` (an empty `kit.Mesh.new()` works). Once a shape changes, give its current mesh in **every** `draw`, even if it goes back to its starting shape. Steps can pass without a draw, and a picture may be skipped while a file loads. Keep the mesh in the game and change collision in `step`.

`p.update_mesh(0, m)` replaces `.Own(0)` before shadows and reflections. The last change in a picture wins. An empty mesh hides it. To skip sending the same bytes to the card again, use `p.update_mesh(0, m, version)`. Give each different shape at that index a different nonzero `u64` number, including after a restart. Zero or no number always sends it.

Keep meshes small (65536 corners at most). In one WebAssembly run, building a moving grid of 4096 corners and writing the drawing commands took 5 ms on average over 30 draws, 39 ms on the first draw. This excludes the graphics card.

**Which mesh is which:** `.Own(3)` is the fourth in `meshes`: its number is its place. New ones go to the end, because one put in the middle moves all others. There may be hundreds, and one with nothing in it does no harm: it isn't drawn. What costs time is how many different ones are in one picture, for each is a draw of its own, and how many triangles they have.

**A painted sky:** `.sky("evening.jpg")` in `about` shows a picture of your own in place of the engine's sky, and nothing else has to be done. It is a PNG or a JPEG below `assets/` that goes once round: four times as wide as it is high, from the horizon at its lower edge to straight up (4096 by 1024 is best), or twice as wide, with the horizon in its middle. Below the horizon only the colour of the air is shown, so the lower half of such a picture is never seen. Its left and right edges have to meet. It needs its line in CREDITS.md. What lies far off fades into the colours that the picture has at its horizon, on every side its own, so `p.haze` fits, and smooth things mirror it.
- `p.painted.yaw = kit.yaw_of(p.sun)` puts the middle of the picture where the sun is. The engine draws no sun into it: paint it, or its glow, there.
- **It is one hour of one day.** It doesn't follow `p.daylight`, and it lights nothing: choose `sun`, `sun_color`, `sky`, `horizon` and `shade` to go with it. Over a day fade it out, `p.painted.mix = d.day`, so that evening and night are the engine's own, or name up to four pictures and choose one with `p.painted.map`. While it is there one sees neither `clouds` nor `stars`.
- `bright` 1 makes its white as bright as a white wall in the sun. On the card a picture of 4096 by 1024 takes 22 MB. Medium shows 2048 across, low 1024.

**Shadows of clouds:** `p.cloud_shade = .Some(kit.CloudShade { much: 0.45, large: 70.0, fast: 5.0 })` lets them drift over ground, plants, figures, water and the haze. `much` is the share of the land in shade, `large` how wide a cloud is in metres, `fast` how many metres a second they go, and `dark` how much of the sun they keep away, 0.65 if you say nothing. They go where `p.wind` blows, or along `way`. They follow the sun, down slopes and up trees. By default they are independent of the clouds in the sky. Things with `shaded: false` stay in the sun.

**On the card.** Say `fn emitters() -> bool { true }` in the game, then for example
`p.emit(kit.Emitter { kind: .Rain, at: kit.Vec3 {}, from_eye: true, box: kit.vec3(20.0, 12.0, 20.0), wrap: true, count: 8000, speed: kit.vec3(0.0, -9.0, 0.0), trail: 0.03, size: 0.01, collide: true })` in draw. Up to 256 sources and a million motes in a picture. The card gets one 112-byte row per live source. No list of positions crosses to the game. For one burst set `age` in seconds. Without it the source runs continuously at `p.time`. For replay give each its own fixed seed. Width, box lengths and curl in metres, speed and spread in metres a second. Wind follows `p.wind`.

- Pollen, Spark and Flame add light. For a flame use one per tongue, `at` at the foot and `grow` for height divided by width. A lamp is separate, so a dying spark never switches it off.
- By default `at` is a place in the world. With `from_eye: true` it is an offset from the final camera in world axes, even in a free view. With `wrap` the box follows the eye while the drops keep their paths in the world.
- Rain, Snow, Leaf, Smoke and Dust use order-independent blending at half size. Heat bends the light behind a source and stays off in calm pictures. For a volume of weather use `wrap` with three positive box lengths. Contacts sample visible depth over the last 90 ms of a raindrop's path and 34 ms for other kinds. No unseen floor, off-screen collision or persistent puddle. These are effects only.
- Use `p.sprites` for a handful of exact paths. The soft target and its resolve cost a pass even with a single puff, and many wide, overlapping puffs can cost more than thousands of sparks.

**Lit fog.** Say `fn fog() -> bool { true }` and in draw set `p.fog = .Some(kit.Fog { reach: 48.0, dust: 0.001, banks: [kit.FogBank { at: kit.UP, radii: kit.vec3(15.0, 1.0, 5.0), density: 0.06 }] })`. Place up to eight soft banks in world metres. To part the mist around a walker, set `fog.clear = .Some(kit.See { at: feet.plus(kit.UP), wide: 3.0 })`. The opening is a sphere in metres, with a soft rim. It affects only the banks, leaving the dust and light shafts alone. Density and dust are extinction per metre. Set dust to zero for the banks alone. Set sun or lamps to zero to leave out that light. The main eye sees shafts where the sun and selected lamps shine between shadows. Use this in place of beams. Mist for the far hills can stay. Three passes only when in use. The grid ends at reach, so use the shortest distance that covers what matters. A small shaft or lamp far away may spread across a cell.

**Scattering sky.** The sky and fog follow the level of the game. To choose separately set `p.air_level` to `.Some(0)` for low, 1 for medium, 2 for high or 3 for the most detail. Higher values use 3. Say `fn atmosphere() -> bool { true }` in the game and `p.atmosphere = true` in draw. For a day and night also set `p.daylight(hour, kit.Day {})`. The sky and its reflection follow the same light as the ground. `p.haze` sets the long view and `mist`, `mist_high` and `mist_level` the air between hills. For a ground view under broken cloud try `p.cloud_height = 900.0` (metres above zero) and `p.cloud_shade = .Some(kit.CloudShade { much: 0.5, large: 420.0 })`. The cloud volume and its shadow share the large folds. The shadow uses the middle of the layer and leaves out fine detail. Without that setting, `p.clouds` controls cover and there is no shadow. Set it to zero to clear both. A painted sky takes precedence. Use the ordinary sky for space or above the clouds. The tables are made on first use, so start with the sky on if it will be wanted soon.

**Painted light:** `p.painted_light = true` lights things as a painter lays it on: a warm side, a cool side and a soft edge between them. It pays where matt things fill the picture and the light costs the card most (`orc speed` says so), as in a meadow, a wood or a toy village, and what it costs is gloss, fine relief, the grain of plain paint and the darkest corners: between blades of grass and under animals it gets lighter. Leave it off for wet stone, leather and rooms that live from deep shade.
- What is smooth, wet or metal keeps the usual light, and so do glass, water and sprites. Shadows, clouds and haze work as before. Lamps light painted things with their colour and shadow, but without the bright gleam on the ground below them.
- It is off unless a game asks, and changes nothing but the picture. It has shaders of its own. A game whose first picture asks for it opens with them. If a later picture is the first to ask, or the picture of a loaded save, they are made beside the game, which can take several seconds on somebody's first visit: until all are there it goes on in the light it had, and then it changes in one picture. After that it may change from one picture to the next. `orc see` and films always show the light that was asked for. Compare both with `orc see` before you choose.

**Water:** `p.sea = .Some(kit.Sea { level: -1.0 })` is a sea up to the horizon, with waves, foam where something stands in it, the sky and the sun on it. `clear` says how far down one sees the ground, and `foam` (0 to 2, default 1.0) controls shore foam (`0.0` for a calm brook or pond). It is only a picture: whoever falls in is the game's business.

**Water that lifts things:** `kit.Water` is a sea that the rules know as well as the picture does. Its waves come from its wind, and one function says where the surface is, for both.

```blood
g.water = kit.Water { level: -1.0, wind: kit.vec3(7.0, 0.0, -4.0) }   // metres a second, and where it blows to
g.waves.go(g.water, g.clock.to_f32() * kit.STEP)                    // once in each step; `waves: kit.Waves` in the game, `kit.Waves {}` in start
let here = g.waves.at(g.raft.at)                                    // here.level, here.normal, here.flow
p.water = .Some(g.water)                                            // in draw
p.time = (g.clock.to_f32() - 1.0 + p.between) * kit.STEP            // the moment between the last two steps that the picture shows
```

- Say `fn waters() -> bool { true }` in `impl kit.Game`, or the picture has none and the game is told so. A game that doesn't say it carries nothing of it.
- If the shape of the land rules out the sea in some views, `fn sea_visible(camera: kit.Camera, aspect: f32) -> bool` can return `false` there. This skips the open sheet, wet shore and wave maps. Rivers, wakes and `Waves.at` keep working. Allow for the corners of the picture, the highest tides and the whole surf. When in doubt return `true`, the default.
- `kit.Water.calm()`, `breeze()`, `fresh()` and `storm()` are ready ones, from 0.15 m to 3.8 m high. `wind` and `fetch`, the metres of open water before it, make the waves; `high`, `chop` and `straight` change them by hand, and `swell` adds old waves from far away. `foam`, `gusts`, `color`, `absorbs`, `glow` and `mirrors` are only for the eye.
- Let the weather turn slowly: `g.water = g.water.mix(kit.Water.storm(), 0.002)` in each step. No wave jumps: each keeps its length and way and only gets higher or lower.
- The answer comes only from the settings and the time, to the bit, so a game may ask for any place at any moment. One costs about as much as a ray through a level. `here.flow` is how the water itself moves, up and down too.
- Waves from `WAVES_FROM` (0.38 m) lift things and the sheet. At `WAVES_FULL` (0.52 m) the rules carry all the energy. Four shorter bands share the rest. The card transforms them on grids of 256 cells at cinema and 128 below. `Water.sea().strength` is the spectral scale including gravity squared. Foam lies where the waves break.
- `p.time` has to be the moment that the picture shows, as above, or the water is seen a little before or behind what swims in it.
- From below it isn't drawn, and it needs the eye above its level.

**Main camera targets for new passes.** In `impl kit.Game`, ask for the ones you will read with `fn frame_targets() -> kit.FrameTargets { kit.FrameTargets { pyramid: true, normal_rough: true, motion: true, history: true } }`. Each defaults to false. This alone does not change the colours on screen. See `kit/plain/frame_targets.blood` and the host contract for sizes, channels and the point at which each picture is ready. Keep things and actors in the same order between draws for motion. Give each thing a stable seed. A change of order can look like a jump. The surface is the geometric one before bumps, wetness and decals. The waves of `kit.Water` tell their motion. Glass, particles and distant crowd cards leave none.

**Speed (dynamic resolution):** played in a live host (such as the built-in browser runner) on `medium` without `?level=`, the kit scales internal 3D rendering height live across eight steps capped at up to 432p to 1760p (beginning on the third step, up to 680p, alongside shadow/lamp detail and SSAO from that step upward), richer while the graphics card has room to spare and cheaper when pictures come too late (`pace.blood`). HUD words (`p.words`) stay sharp at screen resolution, and it changes only the picture, never the game. Whoever puts `?level=low`, `medium` or `high` into the address gets that fixed level and nothing else, and so do `orc see`, `orc check` and `orc speed`. On a live page, `window.orcTook` exposes `{ between, work }` (milliseconds since the previous picture, and milliseconds until the card reported it done; set with `?level=` too; for looking, may change).

**Mirrors:** smooth metal and glass mirror the sky with its clouds or nebula and the ground's colour. Inside a closed hall, ship or cave, name a 2:1 picture of all round in `about`: `.reflection("hall.jpg")` (PNG or JPEG below `assets/`, ahead in its middle and straight up along its top, with a line in CREDITS.md), and choose it in `draw`: `p.reflect = .Some(kit.Reflect { map: 0 })` (with `mix`, `bright` and `yaw`). Without `p.reflect`, or with `mix: 0.0`, mirrors show the sky again. Only a wet floor mirrors moving things live, see below.

**Lamps:** what glows lights what is near it, by itself, so a gate, a flame or a lamp in a model needs nothing more. The light grows with the size of what glows: a small lantern that is to light the ground needs a lamp beside it. `p.lamp(at, color, reach, bright)` is for light without a body; reach in metres. With `bright` 1 its light has half its greatest strength 2.5 m away, with 2 at 3.6 m and with 4 at 5 m; it ends at `reach`, so make that at least twice as far. More than `bright` 1 makes the lit ground wider, hardly brighter in its middle. In a figure's hand it is `p.lamp_on(g.man, "hand.L", kit.Lamp { .. })`, because only the picture knows where the hand is; its `at` is by the same axes as in `p.hangs`. Put it 0.2 m further out from the body than the lantern, or the outer side of the arm stays dark. The sixteen lights that count most for what the camera sees are used, twelve on the medium level and four on low. They throw no shadow unless they are told to.

**What the camera can't see** isn't painted: neither in the picture nor in a wet floor's mirror, and you do nothing for it. Figures are tested in their pose, except those with changes of shape (morph targets), which are always drawn. It goes by whole things: a level that is one large mesh is always painted whole, so make it out of pieces of a room's or a street corner's size. Whatever you put into the picture still throws its shadow and its light from behind the camera, so leave that in: what is too far away for its shadow to fall near the camera is left out of the shadows by itself. `orc see` says how many things were in sight, `5/220 things in sight`.

**A light that must not go out:** many things that glow near the camera can push a lamp out of those four on the low level, a red warning light too. `priority: true` on a `kit.Lamp` keeps it: lamps with priority come before everything else, and of more of them than there is room for, those that count most for what the camera sees. A lamp with `casts: true` has priority by itself. A lamp whose reach lies wholly behind the camera keeps no priority place, so torches in another room don't push out what is seen. For the other side, `lights: false` on a `kit.Thing` or a `kit.Actor` keeps its glow and its bloom, and lets it light nothing: panels, signs and screens that are only to be seen. A glowing model is up to six lights; with `lights: false` it is none. `orc see` shows how many lights were kept, how many were left out, and whether any with priority were left out.

**Lamps that throw shadows:** `p.lamps.push(kit.Lamp { at, color: kit.rgb(0xFFA048), reach: 5.0, bright: 1.5, casts: true })`. A flame in a room looks real only with them: the pillar beside it darkens the wall. At most two such lamps on the low level, eight on the medium one and twelve on high; any more light without shadows. **A lamp's light goes through whatever has `casts: false`, walls too,** so a lamp near a wall also lights the next room: put a dark box with `casts` behind the wall. Give `casts` to those that stand nearest to something. What is nearer to the lamp than `clear`, 0.15 m and never more than half of `reach`, throws none, so that a lantern's own glass and handle don't darken the room: make it larger if they are. A thing with `casts: false` throws none here either; use that for floors, outer walls and flames. Let a lamp stand still if it can. Its `bright` and `color` may flicker for nothing, but when it moves, all of its shadows are drawn again, and when something moves in its light, that side is. Seen by `orc see --level medium`, for low shows only two.

**Wet floor:** `p.wet = .Some(kit.Wet { level: 0.0, much: 0.45 })` lays water on the flat floor at that height: damp stone that mirrors softly, and puddles that mirror sharply. `much` goes from 0, dry, over 0.3, damp with a few puddles, to 1, all under water. Nothing has to be done to the floor itself, but only what lies within 3 cm of `level` and looks up is wet, so steps and slopes stay dry, and there is one such height in a picture. Things, figures and the sky are mirrored; sprites and glass are not, so a flame should be a shape with `glow` and not only a sprite. On the low level, and while the kit keeps the picture cheap because pictures come too late, the floor is as wet but mirrors only the sky. It is only a picture: whether one slips is the game's business.

**Light beams:** `p.beams = .Some(kit.Beams { much: 0.15, reach: 18.0 })` makes the air dusty where the sun or the moon shines into it, so that beams stand below a hole in a roof, a window or treetops. `much` 0.1 is a clean hall, 0.15 one with a fire in it, 0.4 thick smoke. From 0.2 on a whole room looks as if milk were in it. `reach` is how far from the eye they are looked for: as short as the room is long, for the same few looks are spread over it. They follow `sun` and `sun_color`, and stand only where that light has something that throws a shadow round it: a roof of boxes with holes, never one large picture of a sky. Without sunlight there are none, and they cost nothing. The air outside the room is lit as well, so any gap shows as a bright blue line, mostly along the foot of a wall: lay a dark box under the floor that ends behind the walls. The light of lamps doesn't show in them, and they aren't mirrored in a wet floor.

**What these two cost:** a wet floor paints all that stands on it a second time at half the size, and beams look for the sun many times for every fourth pixel. Together they can take a large part of a picture's time, most on a slow graphics card. So use them where they are seen, and not in every scene.

**Memory in steady play:** a picture asks the memory for a fixed number of short lists, about 120 in a plain scene, however many things stand in it and however long somebody plays. It isn't none, and a test in `kit/plain` holds the limit. What your own `step` and `draw` ask for comes on top: a text put together for `p.words` is one request each, and a list that `step` only adds to grows until the game runs out of memory. Take out what is over.
**Electric arcs.** `p.arc(g.seed, "wire", a, b, kit.Arc { forks: 2 })` joins two places with sparks. Set `rate` to zero to keep one shape. With `p.calm` there are at most two shapes a second. If bolts fill a large part of the picture, set `rate` to 3 or less. The game decides what gets a shock.

**Sparks, smoke, dust, trails:** `p.burst`, `p.stream`, `p.trail`, `p.ring`, `p.motes`, and `p.debris` for thousands of tumbling pieces of one shape, all in `effects.blood`. They are worked out from an age or from `p.time` and a named seed, so there is nothing to keep, and the rules can't depend on them.

**Live monitors.** With `fn monitors() -> bool { true }` in `impl kit.Game`, `p.screen(kit.Screen { at: kit.vec3(0.0, 1.5, -3.0), camera: kit.camera(kit.vec3(8.0, 3.0, 0.0), kit.vec3(8.0, 1.0, -4.0), 50.0), scanlines: 0.25 })` shows opaque things, figures and sky, without other screens. Place it like a sign. The camera uses `wide / high` (0.8 by 0.45 metres by default). Set `tint` and `glow` for a coloured or brighter display. The nearest four facing you within `reach` (25 m) and in view are drawn, in picture order for a tie. Each costs another view at 256, 384 or 512 pixels per side. Its camera shares the main view's lamps (up to 16), sun shadows and level of detail. A distant room can lose lamps and lie beyond the sun's shadow maps. Set `p.shadow_reach` (4 to 64 metres) to extend their reach. Only the members of a crowd nearest the player appear. For a remote camera use `p.actor`. The monitor shows no glass, signs, particles or marks from `p.decal`. Where the sea would be it shows the bottom or the sky, and wet floors look dry. Wet floors do not reflect the monitor. It casts no light of its own. Use `p.lamp` to light the room around it. Up close, edges in the feed can look stepped. To prepare the shader before play, put a screen in the first picture, even out of view.

**In-world text:** `p.sign(kit.Sign { at, turn, wide: 0.6, high: 0.2, color: kit.rgb(0xE6F5FF), back: .Some(kit.rgb(0x0B1520)), glow: 1.2, text: "101.3 kPa" })` puts a depth-tested text surface in 3D space, for cockpit gauges, airlock readouts and panel labels. At rest (`Turn {}`) it stands upright facing `+z` with right along `+x` and up along `+y`; set `at` a few millimetres in front of its panel. Opaque geometry in front of it occludes it cleanly, and every character uses the same tabular advance width so live numeric readouts never jitter. `size: 0.0` fits the text inside `wide` and `high`. Printable ASCII (32..126), newlines and `°` are drawn; any other character shows as `?`. More than 16,000 letters and panels in one picture stops the game. `back` isn't lit by the room's light, so a pale one shines in a dark hall; a sign below the sea's surface is drawn over the water without its colour, and signs aren't mirrored in a wet floor.

**Screen filters.** Say `fn filters() -> bool { true }` in `impl kit.Game`. In `draw`, set `p.filter = .Some(kit.ScreenFilter { vignette: 0.8, vignette_color: kit.rgb(0x901818), desaturate: 0.5 })` for red edges and faded colours. Each strength runs from 0 to 1. Use `tint_mix` to wash the whole picture in `tint`. Set `night_vision` to brighten dim light in that colour (white gives green night vision), or `raindrops` for drops on the lens. They run with `p.time`. With `p.calm` they stay still and bend light less, and night vision has no grain. Words and boxes keep their colours. Leave `Picture.filter` at `.None` for the usual picture.

**Light and air:** `sun` (where it stands), `sun_color`, `sky` (straight up), `horizon`, `shade` (how much light comes from everywhere: 0.15 in space, 0.45 on a clear day, 0.8 under clouds at noon), `haze`, `clouds`, `exposure`, `bloom`, `vivid` (1: darker darks and fuller colours), and mist that lies low: `mist`, `mist_level`, `mist_high`. Below `mist_level` it gets thicker still, up to 20 times: put the level on the lowest ground one sees. In space: `stars: 1.0`, `nebula: 0.7` with `nebula_color`, dark `sky` and `horizon`. A night on the ground: `shade: 0.3`, `sun_color` 0x4A5F8C as the moon, `sky` 0x060A18, `horizon` 0x141D33, `stars: 0.7`, and lamps for what matters. In a closed room `sun_color` 0x000000: then the sun's shadows aren't worked out at all, and `sky` and `horizon` are the colour of the room's own dim light, not of the sky outside.

The texture allowance is 250 MB on Low, 450 MB on Medium, 750 MB on High and 1000 MB on Cinema. This is a limit on what the game keeps, with no memory set aside up front.
When model and figure textures exceed the graphics budget, the least recently seen files keep only a copy up to 64 pixels across. Returning to a room brings the full textures back automatically. If a file can't be loaded then, its small copy stays, the game goes on, and it is tried again later.
If the current picture alone goes over budget, the largest textures lose detail first, down to 512 pixels on the long side. A page at default quality may retry once at low before play if the card runs out of memory. It never restarts in play or with an explicit level.

### Draw at one size and show at another

A game opts in with `fn temporal() -> bool { true }` in its Game implementation. The three existing level numbers keep their meaning. Cinema is 3. Use `?level=cinema`, `level cinema` in a play or `orc see --level cinema`. A game without the opt-in still gets high for 3.

The four rows of `kit.LEVELS` give the scale, budget, and quality choices for each part. `kit.level(n)` clamps an index. Low uses 42–50 percent of each dimension, medium 50–59, high 60–67, cinema 67–80. Tools and named levels use the upper end, with one exception. On a live `?level=cinema` page the row stays at cinema and the scale follows the card's timestamps between 67 and 80. Two costly pictures can lower it. A run of 120 inexpensive ones can raise it one point. Without timestamps it stays at 80. A live page without a level starts on medium. After thirty usable measurements (six for warm-up) the painter chooses a row. It changes scale within the row after sustained pressure or spare time. `p.measured` tells draw which row it chose, with no change to simulation. The choice of meshes, shadow map allocation and some textures at opening still depend on the starting level.

In draw, `p.display.preset = .Some(2)` selects high, `p.display.scale = .Some(75)` asks for 75 percent (42 through 100). Set any of `shadow`, `light`, `foliage`, `textures`, `water` the same way. Read `p.display.chosen(p.measured ?? level)` when placing things. A panel following the automatic scale can show `p.measured_scale ?? chosen.scale`. Use `chosen.scale` alone when the player sets a scale or switches to another preset. Use `p.display.adapt = false` for a fixed exposure, `sharpen = false` for an unsharpened picture, `p.bloom = 0.0` for no glow. Set `p.display.focus` in metres only for a title or conversation. Leave it zero during play. Motion blur is off unless `blur` is true and the player permits motion. The painter needs motion vectors and adds that request itself. The labels and words stay at full size. Before a still or the start of a strip or film, `orc see` draws up to sixteen preceding steps, one cycle of the jitter. It never advances beyond the requested step for history. Check one while walking.

Set an actor's `wet_height` in metres above its origin and `wetness` from 0 to 1 to darken and smooth its surface below that height. Decrease `wetness` as the actor dries.
