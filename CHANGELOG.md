# Changes

One number for the whole engine: packages, kit, `orc`, starters and guide. Below 1.0.0 the middle number goes up when something **breaks**, and the last one for everything else.

For agents who bring a game to a newer version: `orc upgrade` in the game's folder shows the parts of this file that the game has not seen. Under **Breaks** stands for each point what it was, what it is now, and what to change in `game/`. Do these one after the other, the oldest version first, and run `orc check` after each.

For those who change the engine: whoever changes something that a game notices writes it under "Unreleased", in the same commit. The parts are **Breaks**, **New** and **Mended**, one line for each thing.

## Unreleased

- A river is clear. The bed shows through two or three metres of water, and a deep pool goes dark where it used to glow green. Short ripples carry the mirrored sky in soft lines, and between banks it has the colour of the higher sky.

- The four tiles of a layered ground lie at the size that each scan has in the world, for a tile width of 2.8 metres.

- Gusts pull long, low sheets of spray off breaking crests. Their torn edges drift with the wind.

- Sky light reaches fine spray in shade. A passing fold no longer reveals the edge of the mist.

- Rain darkens upright surfaces as well as the ground. Up close, water runs down stone.

- Mark the hollows in layered ground with `Mesh.basins`. Set `Picture.puddles` to let water rise in them and linger after rain.

- Distant crowns no longer darken where their surface lies further from the eye. The renderer was reading depth as shade as well.
- `orc pack --cut-grid 4` keeps the covered area of each cutout on a four by four sheet as the picture gets smaller. A thin shape no longer disappears to make room for a thick one beside it.
- A `.Stain` surface layer tints a material through its mask, leaving relief and reflections alone. Games that match every `kit.Finish` must add a `.Stain` arm.

- Copies of a solid made with `orc model --clusters` now choose their detail separately, including planted copies. Each sun square chooses by its own texel size. New trees use byte indices within a page. Existing trees still work.
- Use `Picture.haze_start` for clear air in front of distant haze and low mist. A value of zero keeps the usual reach.
- `Picture.film_contrast` adjusts the slope of the temporal film around middle grey. It defaults to zero. `Picture.film_black` adds a neutral black point in linear light (0 to 0.02, default 0).

- A fall hangs in long threads with dark glass between them, crisp beside the eye and softer from nine metres on. Until now it was one grey veil.
- River foam seen from close by has crisp edges, holes and dark water between its strands. The open shutter and the soft edge that stand for detail within a pixel far away had turned it to milk in front of a player who wades. Each stretch of a river turns its rafts of foam over in its own time, so the water no longer boils in one rhythm.
- The clear lip of a short river drop shows only at a real drop, carries threads of air and is no longer a green sheet. Milk in returning water takes the colour of the sky.
- A river follows one mirrored ray instead of three and gathers up and down at its end. The picture stays and the river costs a fifth less.
- A walker stuck between two walls has no speed left. Until now a part of it stayed, and a figure that goes by it walked on the spot.
- Thin rain can be seen again. A drop narrower than one sample of the veil keeps more light than it covers, because it gathers the bright sky.
- A storm wave runs up a beach as one rounded front: the drawn height of the simulated water follows the depth of still water instead of the moving waterline, which had left rows of teeth half a metre high.
- The strands on a river fade smoothly as fresh foam replaces them. Long ripples stay over the bed through a bend.

- At dusk and after dark the light scattered by river foam and submerged bubbles follows the dimming sky.

- A short river drop runs clear over the lip before breaking into streaks.

- Quiet shallows reflect more of the sky. In a pool the white gathers over shelves.

- Short ripples soften the view through a river. Only longer waves shift the bed, by less in shallow water.

- River reflections follow the crests of the ribbon up close. The film of foam shades its own edges and leaves strings of bubbles where the current slows.

- A storm wave runs up a beach as one rounded front: the drawn height of the simulated water follows the depth of still water instead of the moving waterline, which had left rows of teeth half a metre high.
- River foam is seen through an open shutter of a sixtieth of a second and lies in softer, larger strands. The water between them carries its bubbles, and ripples no longer draw hatching where a current fans out.
- At twilight the sea loses the purple cast where warm and blue sky mix. Moonlit foam and reflections share a brightness limit set by the light on the water.

- A clear sea shows the bed farther from shore. Stones lose contrast with the light lost on the way down and back up.

- In a light wind the sea keeps the shape of a distant bank and stretches its reflection towards the eye.

- Strong wind tips the tops of waves forward and tears foam into streaks. Old foam fades over three times `Water.foam_lasts`, up to 20 seconds.

- Close ripples break up the reflection of clouds at sea. Only breaking waves at least 15 cm high let air lighten the water beneath their foam.

- Charted rivers round the crests of nearby standing waves. Where the sheet leaps clear of a long drop the rules now include its rise, up to 17 cm. No change to the map is needed.
- Small waves only wet the foot of a bank. Breakers spread a thin clear film with patches of white on the stones.

- A second view of the same nearby water reuses the first. Moving the patch uploads obstacles only when the list changes.

- Waves advance through their earlier phases at a camera cut. The wash runs up a bank and drains, leaving broken foam on wet ground.

- Nearby crests draw with softer corners. The water still advances with the full height of each wave.

- With tides on, each moving body in `Ripples.step` parts the water and leaves a wake carried by the current.

- A damaged column of nearby water returns to its chart before it can spread a bad number or a speed over 12 metres a second.

- River pools show the dark bank and the last flecks of drifting foam. Thin falls let the rock show through. Spray extends the wet band on a river bank to 1.45 times `Water.damp`.
- Charted rivers round the crests of nearby standing waves. Where the sheet leaps clear of a long drop, the water level and depth include its rise of up to 17 cm in both the rules and `River.points`. No change to the map is needed.
- A current turning round a bank no longer stretches sea foam into finer and finer threads as time passes.

- Short waves soften the sea's reflection more along the view than across it. Distant banks keep their outline, the bed fades past the shallows and foam trails downwind from breaking crests.
- River pools show the dark bank behind drifting patches of foam. Suspended bubbles give the returning current a pale green tint. Thin falls let the rock show through. Spray extends the wet band on a river bank to 1.45 times `Water.damp`.
- Charted rivers round the crests of nearby standing waves. Where the sheet leaps clear of a long drop, the water level and depth include its rise of up to 17 cm in both the rules and `River.points`. The painter leaves the air gap (`RiverPoint.lift`) out of the water thickness. No change to the map is needed.
- Mist spreads along the surface and takes its colour from the sky.

- Thin rain keeps its coverage below one pixel. It softens close to the eye and opens into a small crown on contact.

- Set `Picture.sea_spray` on high or cinema for small crowns in rain and spray from breaking waves in strong wind.

- A `Spray` can throw drops in `bursts` or raise a torn `crown` around a moving source or a single impact.

- `Picture.inspection` gives draw the free camera for culling. `Wake.wade_in` shares a water sample. Cards and spray outside the view skip the pass.
- **Breaks** Lit cards used to be sorted by distance. Supply overlapping cards in drawing order, furthest first.

- A steady `Spray` carries its mist with the wind in torn wisps, throws short streaks, and is left out beyond 54 m of the last camera.
- Strands of foam swing in long bends and no longer fold into loops. Where foam heaps up, its lumps are nearly round.
- Nearby water follows the measured current of a river with a map. Smooth whirls bend the strands of foam, and the filter counts how much a shearing current squeezes them.
- Running water draws its foam into strands along the current. A long fall leaps clear of the rock in straight threads, and waves narrower than a pixel blur what they mirror.
- `River.charted` takes measured flow, relief and drift from linear maps. The rules follow the triangles of the near ribbon.
- The reflected sun softens under high cloud.
- Floating hulls average short waves over their length when taking the pressure and speed of the water. A point in the water still feels every wave.
- **Breaks**. Wind seas have a new directional spectrum. Waves from 0.38 m lift bodies, with four shorter bands drawn by compute. Recheck boats and swimming in saved plays. No change to game code is needed.
- With `fn tides() -> bool { true }`, nearby water runs over the bed,
  around solid shapes and past a moving body. It takes its edges from
  the same wind and rivers as play. Low keeps the ordinary water.
  Breaking water carries fresh foam, older lace and air with the current.
- Actors can show a wet surface below a given height through `wet_height` and `wetness`.

- A moving patch of ripples can follow two objects through a current. Lit cards take light from six sides, with motion between frames. Droplets and mist share a draw.
  A river keeps its chart at rest, and the wash leaves damp sand.
- Offshore whitecaps form at compressing crests in winds above about 6 m/s. They drift, fade over 0.2 to 4 seconds and start with the same history in still pictures as in play. Breakers run up the beach in patches.

- Cinema waits until a packed picture needs more than 2048 pixels across before loading its largest level, saving up to 16 MiB per map.
- `Mesh.tube` makes a round length with flat ends along a line, sharing the corners at each bend.
- Water under a high veil of cloud mirrors a broad dim halo in place of the sharp sun. On an overcast day no white threads run over the sea and the river any more.
- A hand that goes only a part of the way to its goal now passes outside the body. Before, an arm that hung opposite its goal could fall round to the other side in one step.
- Figures that share a moves file keep one set of sample arrays. A game opening in parts may also give `orc_open_bake` to read those files on the workers.

- Games can build large fixed meshes while files load and the driver compiles pipelines. The optional `orc_open_` exports are in `kit/README.md`. In `orc speed --start --json`, workers report `opening part` and `opening file`.

- The page keeps the compute pipeline when a change in size gives it new buffers or textures.

- With diving on at the start, both views of the water surface are ready before the camera gets there.
- `Actor.brisk_entry()` takes up an already turning clip earlier when leaving led steps. A toe follows its lifted heel as it leaves the ground.

- `Actor.clears` can also turn a branch to keep a held segment away from the actor's `Avoid` capsules and an optional extra stop on the other arm.

- `Actor.cut_to` can take a pair of foot corrections for a travelling clip. The ground under the shifted heel and toes counts on a slope too.

- When `Actor.led` gives way to a planned walk or a single clip, the foot that changes places lifts and a shared footprint stays on the ground. The same applies on the way back.

- A fifth argument to `Actor.reach_on`, `.Some(k)`, times the grip to a handover. The elbow can follow the same joint. Use `Handover.turned` to finish turning a tool once the hand has it.

- Games can export `orc_command_slice` to give the page even one large first upload with only a few megabytes of temporary room in the game.
- Put a still with the game's name in `assets/orc-title.jpg` to show it with the loading line until the game begins. Leave buttons out of the picture. The page keeps the ordinary title if the file is absent or unreadable.
- `Game.plant_parts` and `planted_part` let a large planting give its copies a part at a time. The renderer can keep one list of packed rows without keeping every copy beside it.
- `Game.assemblies()` builds a planted shape near the eye from pieces of its own, a tree from its limbs for instance. Each piece has up to three shapes, its own place, turn and share of the sky, and sways with the whole. Its pieces throw sharp shadows close by, and further off the one shape stands and shades as before.

- Leaves shade each other and the ground below them nearly in full again. With most of that shade gone a meadow looked flat, and its darkest tenth was twice as light as in the valley it was held against.
- Grass and sprays that say nothing of their leaves give back their own green instead of a pale veil, and the gaps between blades stay deep. A game that had darkened its paint for the veil may lighten it again.
- On leaves with `Mesh.leaf` the sun and lamps mirror no more at a glancing angle than the sky does, so a low sun no longer lines a crown with white. A part of the sun comes through to the dark side of a crown: bushes against the sun are green and not black. Leaves told to be `thin` get lighter by it.
- Leaves with `Mesh.leaf` lose their mirror where a point of the screen holds many of them. Whole sprays no longer flash white against a low sun.
- Planted copies that end with `fade` take room on the card only for those that can be near one eye at once. In a valley with 444,529 such tufts their lists went from 97 to 6 MB. What is free again gives every square of sunlight its own list, which saves it the casters of the others.
- A copy with `crown` may be its picture from the start, if it throws no shadow. When planted copies ask for too much room, the message says how much.
- `Mesh.leaf(corner, open, thin)` tells how much of the sky a leaf sees past its own plant and how much light goes through it. The depth of such a plant mirrors less sky, its leaves are read a little sharper, and the rim of a round twig no longer counts as the back of a leaf.
- The play judge knows the ground under both feet of an actor whom his recordings lead. It took the level of his body for it, and on a slope found feet in the ground that stood on it.
- `orc bones --play` compares a led walk with its own recording, allows for blends and slopes, and checks for a loose landing, too long a flight or two quick changes of step. Loose cloth and fingers closing on a grip no longer count as bad turns.
- Somebody whom his recordings lead and who has come to rest sets a foot right that stands beside its place, one after the other.
- On a descent the swinging foot follows the ground as soon as it clears the edge. The share of bend in `Legs.give` applies to slopes as well.
- On a slope a foot that has just landed bears the runner before it lifts again. With little `Legs.give` its leg counted as stretched at once, and he floated for a few steps.
- During a pivot a swinging heel gives the standing shin room to pass. The foot carrying the weight stays put.
- A reaching arm swings into place without a change of roll throwing the elbow across the body. A swinging heel stays clear of the hip and the knee returns to its recorded bend as a step ends.

- `orc bones FILE.glb --play PLAY --posture MEASURES.json` checks the final pose of a runner after each step, including the planted feet and, when given, the swing of the arms against the legs.
### Breaks

- Temporal film now honours `Picture.vivid` for saturation. Set it to zero for the old colour. Grain is weaker and absent from the sky. Nearby surfaces hide more sky at their edges and in cracks. Thin materials now take light through their pigment from the sky even in shade. No change to game code is required.
- Short waves on a river now catch their own reflections and broaden the sheen in the distance. Check the strength of `riffles` in quiet reaches. Set it to zero to keep only the measured slopes and wakes.

- Clear water between the rafts now shows the river bed through the moving crests. Air scatters light just under the foam. Check the colour of `river_bed` in the shallows.

- Rivers and breaking waves carry patches of foam that thin at the edges and take their light from the scene. Check the old strengths of `river_foam` and `surf_foam`. No change to existing cuts or cells is needed.

- With local light and `mirrors`, nearby light boxes now show in the reflection of the sky and ground. Check the colours on smooth metal. Leave a box's `cover` at zero for a damp floor that should add no silhouette.

- Mapped foliage lets more sky through to the ground and catches light from below. It keeps the sun's shadow without a second contact shadow on each blade. With local light, roofs and nearby surfaces share the shade. Check painted roots and reduce any extra fill there.
- Water looks different. Rapids turn round stones, gusts break up distant reflections and receding waves leave foam and a drying strip. With `Water.dive`, reflected sunlight also reaches the sides of posts. No change to game code.

- `orc check` compares movement faults by actor, joint, rule, direction and stretch of steps. The old counts in `plays/bones-kept.json` leave every fault new. Review the pictures and run `orc check --accept-bones` to keep the stretches. The check lists up to ten new or worse faults with the command to see each one.
- `Actor.cut_to` takes 0.15 to 0.35 seconds to settle, formerly 0.1 to 0.2. The default is still 0.16. Shorter requests settle sooner within those 0.15 seconds. An interruption carries on from the pose already on its way. Check short changes in play. Calls and the time of the incoming clip stay the same.

- A full `orc check` used to let a kept play pass with bad final poses. It now runs the play judge at every step. Run `orc bones --play NAME` to find the worst step. Fix the movement, or name an intentional exception with its reason in `plays/bones.json`. Games with figures need the current `orc_inspect` export.

### New

- `Waves.part` raises a bow wave and parts the current around a moving or standing body. Nearby simulated water carries the foam downstream.

- `kit.WalkView` turns another walker's place, speed and facing into a smooth step for his figure when his keys are unknown.
- `actor.led(..)` lets recordings lead a body, in place of `treads`. It goes the way of the recorded person and is softly drawn to the walker, so it falls into a run, and runs on and plants a foot before it turns round. `MotionSet.leads` and `MotionSet.group` take the recordings, several blend at once, and a foot stays where it came down. Actors without it are as before. See "When the recordings lead" in the kit guide.

- `p.worn(actor, "chest", "hips", thing)` straps a shield or a pack to one joint and lays it along the line to another, so it stays at a back that bends. `kit.Handover` has `along` for the same.

- `actor.square_on(joint, to, way)` after `play_on` lets a chest look where its clip looks, or any other way, however the hips are turned below it. So somebody steps aside behind a shield that stays ahead.

- `kit.Leading` has `banks`, a lean into a bend for somebody whom his recordings lead, and `high` for feet that go higher through water or snow. The knee of a leg that is all but straight no longer rolls about it.

- `orc retarget` takes `"arms": "bends"` in its plan. Elbows then bend as far as in the capture. Without it the hands stay where they are from the hips, and somebody with shorter arms has to stretch them.

- `actor.clears(joint, end, over)` keeps the end of what a hand holds off the ground, such as the point of a sword in a deep step.

- `actor.stride_on(joint, clip, long, land)` lays a repeated clip over an arm and keeps it in time with the feet of somebody whom his recordings lead.

- `orc bones --play` and `orc check` rank faults by the time, size of the error and height on screen at each bad step. Earlier games give every figure the same weight until `orc upgrade`.

- `orc check` shows ten movement faults and keeps the full list in `.orc/check/bones.json`. After review, `orc check --accept-bones` sets the count each play may have. Without a kept count it may have none.
- `orc speed --start` opens the live page twice. It times the first picture and first smooth second. Use `--json` for individual files, memory, worker and pipeline times.
- The live page prepares its first render pipelines in parallel while files arrive. It still takes every file in order before play.
- Large scenes release meshes as they load. With the optional `orc_batch` export the page can take these commands in smaller parts. See the kit guide.
- At low internal resolutions the temporal filter holds still, thin highlights between samples while nearby pixels still support them.

- `orc see PLAY --around --near JOINT` marks close views blocked by something nearer. The cameras keep their places in a film.

- The ten views of `orc see PLAY --around` leave out words, bars and signs. Give `--words` to see them again.

- The play judge has a regression test for the directions in which fingers close on either hand and a toe bends.

- Pose inspection also follows the people in a crowd who have a live skeleton. It leaves the baked meshes and flat cards alone.

- `orc bones --play NAME` checks every actor after posing. For each deliberate exception give a bound and a reason in `plays/bones.json`. See the figures chapter of the kit guide.

- The figure viewer can measure a track of final poses against the joints, the ground, the carried meshes and the original recording. It reports coverage where a skeleton has no fingers or other links.
- Games can skip the sea and its wave maps behind solid ground with `Game.sea_visible`. Rivers keep flowing there.
- Currents part into steep ripples, strings of foam and sheltered pools. Foam forms where the flow converges and thins over the following seconds.
- The wet edge follows individual stones on a beach. Only nearby surfaces are shaded for light returning from below.

- `Mesh.triplanar` wraps the colour and slopes of a single repeating picture around a tiled shape.
- Set `Water.dive` for cameras that go under water. It adds moving light on low overhangs and the view from below the local surface. Gusts break up the short waves in lanes, and a nearby post can interrupt a distant reflection.
- River foam gathers under a ledge and follows the current beyond a rapid. Raised waves catch patches of sky between reflected banks and the bed keeps its own tint in shallow water.
- Narrow gaps between boards and overlapping leaves keep more of their contact shade. Cinema still samples every direction in the three nearest rings.
- Glow uses four samples per step back up the pyramid, keeping the same soft spread even on odd sizes.

- A live temporal game at `?level=cinema` follows the card's timestamps within the cinema row. Show the automatic percentage with `Picture.measured_scale` or see the actual one in `?stats`. Explicit scales and tools keep their fixed sizes.

- Temporal pictures use a cubic history filter, keep fine lines across short changes in coverage and sample surfaces at the size shown. No game changes needed.
- `MotionSet.add` takes `exclude` seconds: the last moments of a recording that is not looped are played to their end but are never chosen as a new search target (the default 0 keeps the old behaviour).
- `Mesh.triplanar` wraps the colour and slopes of a single repeating picture around a tiled shape.
- Set `Water.dive` for cameras that go under water. It adds moving light on low overhangs and the view from below the local surface. Gusts break up the short waves in lanes, and a nearby post can interrupt a distant reflection.
- River foam follows the current beyond a rapid. Waves over a ledge break up reflected banks and the bed keeps its own tint in shallow water.
- `orc retarget` turns a capture whose root is already turned at its first key back by that heading: the pose looks ahead at the first key, the path begins in the direction the take begins with, and the turn counts from zero (a start that re-faces, a turn on the run, a spin).
- `orc retarget` also carries collar bones, the upper arm, thigh and forearm twist joints, a second back joint and the three joints of each finger of both hands when the source and the figure name them alike.

- The blade shader avoids a name reserved by the graphics card.

- `Picture.pushers` bends marked foliage under up to two passing feet. Roots stay in place.

- The first tile shares existing inputs so tiled surfaces fit the fragment stage limit.

- `Mesh.first_tile` lets the nearest layer of a tiled surface follow the colours painted at the corners.

- `Mesh.blade_edge` keeps narrow ribbons of foliage visible at a distance, including their shadows and motion.
- `orc bones FILE.glb --play PLAY --posture MEASURES.json` checks the final pose of a runner after each step, including the planted feet and, when given, the swing of the arms against the legs.
- `orc see PLAY --around` follows an actor from ten sides as sheets or a film. Look closer with `--near`, alone with `--studio`, under the skin with `--bones`, or next to a recording with `--beside`.

- A tool can read all posed actors and what they carry at a step without painting it. See mode 3 of `orc_inspect`.
- A `twist` or `roll` joint that ends beside a knee no longer keeps the walker from finding the hip.

- `Actor.file_name()` lets the painter check the joints of a figure and what it carries without posing it again.

- A short hanging link no longer swings up when only the far end of a limb moves beyond its reach.

- Start with `MotionSet.new()`, `MotionPlayer.new()` and `MotionWalk.new()` so a game needs no private fields.
- `kit.MotionWalk` follows the walker and its planned feet through a recording, including across the seam of a stride.
- A `kit.MotionPlayer` can find the next pose in a shared set of recordings by the path, feet and hips.
- `Actor.cut_to` carries the offset and speed of each joint into a new clip, even if no picture was drawn at the cut.

- Open sea triangles share sunlight. Shadow edges, the shore and rivers keep samples at each pixel.
- Sea triangles share raised corners across four rows. Slowly varying gusts and roughness travel with the sheet. Storms keep their full crest density.

### New

- A game is built once on a computer: the same files in another folder, and a change that was taken back, are there at once. Several commands that need the same build wait for one. `ORC_BUILDS` names one folder for several `ORC_HOME`s.
- `orc see`, `play`, `sense`, `sound`, `marks`, `model` and `bones` build without the linker's last optimizing: some 3 seconds after a changed line in a large game instead of 20, and the same game to the bit. `orc check`, `open`, `speed` and `publish` use the full build as before.
- `orc check` doesn't do again what passed before with the very same files, in this folder or another one: it says "as before" beside it. `--anew` does everything. It also says how long each part took.
- Plays share their world: several with the same seed and level, and both games of one play, begin as copies of one. `orc play a b c` runs them side by side. Named scenes in `orc check` share the world, the shaders and the pipelines too, which makes a check of a large game several times faster.
- A step, or loading, is called endless by the processor's time that it used itself and not by the clock. So nothing fails because the computer is busy.
- The browser of the tools keeps what the driver made of a game's shaders, in `ORC_BUILDS` or `ORC_HOME`, and has all pipelines of a picture made side by side. The second `orc see` of a large game begins in a third of the time. A page that is slow on a busy computer gets more time before it is called stuck.
- `orc pose` shows a figure of a play, a mark or a clip from ten sides in one picture, in a bare studio, with the height of its hips, its knees, its trunk, its speed and its feet as curves below it. Without a time it takes the moment that looks worst. `--beside` puts another version of the game, a clip or a recording in step with it, and `--over` lays it on top.
- `orc pose PLAY --film FILE.mp4 --at-ref 1.0 --at 1s` lays a film of somebody else beside the play, each moment beside the same moment: a film that plays once as fast as it was and once slowly, and a sheet of ten moments. `--crop` takes a part of the other film. The camera goes softly along with the figure and doesn't turn with it.
- `orc trace` and `orc pose` tell of an actor who is led by its recordings (`Actor.led`): which one has it from when, at which second, with which share and how fast, how far its body is from the walker, which foot stands, and why one was let go. In `Game.reasons`, `r.led(actor, set, walker)` says what the recording that was taken cost by part, and what the others would have.
- `orc trace` and `orc pose` also list which keys were down when.
- `orc pose` shows movements without a skin on the figure of the game that they fit, and as bones where there is none. Before, the studio stayed empty.
- Films of `orc see --film` say how their colours are coded. Before, every player showed those that were drawn without a graphics card with black shadows and burnt lights.
- `orc pose --open` is a page with every play, mark, figure and movement of the game to choose from, each seen from all sides at any speed. It stays open while you work: what changes in the folder is taken anew at the same step, and the version before can be laid beside the new one.
- The sheets and the page of `orc pose` show below the curves which clip leads, and what the game says of itself meanwhile: its words, flags and counts as bars, such as `does: walks | strikes | guards`.
- `orc trace MARK --line` says what the server changed in a game with others: who jumped because of a message, when and by how much, and how long it was silent. At each step with a message a twin of the game goes the same step without it.
- From eight scenes on `orc check` draws them in two browsers at once. What it says and in which order stays the same. Plays and browsers go on side by side only as far as they fit into the free memory.
- A unit test that has no answer within its seconds goes again by itself, up to twice. If it still has none, `orc check` ends with `DOESN'T COUNT` and exit code 2, for a full computer says nothing about the game.
- `orc compare [A [B]]` lays two versions of a game side by side, each a commit or a folder: ten scenes through the same cameras from three distances, and all kept plays with the same keys. What changed most comes first, in words: fine edges, outlines of things that are gone or new, lumps, brightness and hue, height of the hips, sliding feet, feet that are let go as soon as they landed. It warns where detail melted or somebody moves worse than before. Pictures are kept, so the next time only the new version is drawn.
- `orc compare` says when most places went the same way: `the game as a whole became less green (18 of 30 views, by 2.4 on average) and darker`. That happens when several changes add up that are right by themselves. A green picture that loses its green is called less green, and no longer redder.
- `orc speed --against VERSION` says whether a game got slower. Both versions stand still at the same moment and are drawn in turns, and the card's own clock times each pass. A difference comes with the span in which it surely lies and with the passes that made it. Where nothing can be told it says "can't tell". `--passes` shows where the time of a picture goes. Both name the other programs that used the card and the processor meanwhile.
- `orc upgrade --yes --unchecked` brings a newer engine in and leaves the check to you, for a game that is put together from several parts and checked at the end.
- `orc speed PLAY --walk` says why a picture came late: files that came in, pipelines that were made, uploads, garbage, the card, or other programs.
- The tools' browser gives the card's times unrounded. Passes shorter than a tenth of a millisecond counted as nothing.
- When a play falls in the middle of a step or while it is drawn, `orc play`, `orc check` and `orc see` name the line in the source, its text, the functions on the way there, and what each was called with: `game/bag.blood:41: an index past the end of a list .. in game.Bag.take: b.slots[i]`, `(b: 12 long, i: 12)`. That takes two small builds, and only then.
- A page no longer draws a game whose engine draws differently, as after a change of one and not of the other. It says which passages of the contract this page doesn't know, and which `orc` to use. A newer page draws an older game as before. `ORC_OTHER_ENGINE=1` draws all the same.
- `orc trace PLAY` says why a figure stands as it does: how high its hips are after each part of its making, which part took how much, and what that part went by. `Game.reasons` lets a game tell its choices, with `Reasons.walk` for the moment of a recording and what it beat.
- On a page of `orc open` or `orc serve` with `?stats`, F8 keeps the last seconds of play: every input since the game began, what came over the line, a picture, and with a second F8 a word about it. A game that falls there is kept by itself. `orc marks` lists them and says whether the game still does the same. `orc see mark-3`, `orc play mark-3` and every other command that takes a play takes one. `--as-played` uses the build that was played.
- `Actor.step_out` gives the first or last step a leading foot and a reach. The back foot presses off its toes, then the front one carries the stop without sliding.
- `kit.Legs.push` sets the share of a forward push to add to a recording. `Actor.lean_by` adjusts the lean under a load without changing the feet.
- `Picture.held` can pass one thing between two joints along an arc with `kit.Handover`.
- A figure can let a branch hang from its moving parent after the feet and hands are in place.
- `Actor.with_soft` lets chains swing with starts, turns, stops and wind, even between steps. Use `settle` on a camera cut.
- Hanging links can rest against the ground and wide flaps can clear named limbs with `kit.Avoid`.
- A raised limb keeps lifting a flap even as it passes the height of the attachment.
- Set `Soft.slide` in metres to let the top of a fold ride up over a bent limb.

- The movement reader takes joint keys from BVH and glTF 2.0, including binary files and stepped keys.
- `orc retarget` fits captured movements to another body, keeps hands and feet within reach and gives the ground path separately.
- Figures with the same joints can share files of clips through `Game.moves`.
- With `Picture.hold_shadows`, High and Cinema can reuse the outer sun squares for up to two pictures within 16 ms. The nearest square always follows the current picture.

- With temporal rendering, `Picture.day_meter` can follow a daylight reading even beside bright lamps. An optional room restores automatic exposure as the camera enters.
- `orc pack --gzip` optionally stores smaller level files while keeping the same blocks on the card.
- Planted shapes can rise beyond the near grass and fade into the ground further away. Set `Cluster.grow` before `fade` and scale both distances with `Picture.grow_range`.
- A game can give `orc_first_words` a sample of the map, bars and signs that follow its title. The page paints them behind the loading screen. `orc speed --walk` waits for the same signs at the requested step before starting its clock.

- The scattering sky skips cloud folds where the ray cannot see them. Cinema uses twelve samples through the deck.
- `orc speed PLAY --walk` follows a play for up to a minute. It reports the slowest hundredth and thousandth, the worst interval and its moment, and estimated missed refreshes. `--json` includes each picture and its card time.
- The browser host can time several pictures in flight. It keeps the gaps between passes separate from the shader prices.
- Rooted flames spread over their fuel. Their tips curl away in the wind and fade without extra particles.
- `kit.Fog.clear` lets a moving point part banks of mist without using a bank or clearing dust from the whole view.
- The high veil lets through a little less blue sky between the clouds. Near folds on the underside move with the base.
- Fine folds fade into the cloud base where a shallow view would show stripes.
- At high and cinema the scattering sky shows rounded cloud tops above a level base, with the thin veil behind them. The same wind still carries their shadows.
- One `kit.LightBlock` can have a `damp` top. It softens reflections on a small floor using the same indirect light passes.

- Foam in rapids filters each fold as it moves. Changes in speed no longer stretch the pattern with elapsed time or distance downstream.
- `Water.river_bed` tints river stones separately, fading to `bed_tint` at the mouth. Foam follows the height of a fall as well as its length.
- Short waves with less than 1/256 history use the frame's fresh detail filter.
- The wet mark on boots and posts follows the run of the breaker at the shore.
- Rivers darken wet earth, posts and stones up to `Water.damp` above their local level. Set it to zero to skip this draw.
- `orc pack --max` can leave out large levels. A single packed ground atlas can lend its colour and relief to models in metres with `SurfaceLayer.tile`.
- ETC2 packing tests both block directions and keeps the closer colour of a four-bit and a five-bit pair.
- `orc bones` compares peak angular jerk to a stop from that joint's usual speed limit at the same sampling rate.
- A walker's `footing()` and `stands_as(foot, solids, land)` keep the ground and the timing of jumps across a correction.

- `orc serve --server-port N` chooses the game's port beside the page's `--port`. The server only binds a datagram socket with `--udp`. A port given to the native server then holds for both protocols.

- `net.Fields.restores()` and `net.Exact.restores()` tell a game when to put a view or a correction back into a body. `net.snapshot` lets tests compare the whole state of a player to the bit.
- `Actor.shown_as(file)` draws the same pose on another model. One actor can now walk for several levels of detail.
- `orc bones` measures speed through the last key even when the clip ends between thirtieths of a second.
- `orc bones` draws the recent paths of hands and weapon points, reports the peak angular jerk of each clip in `--json`, and checks a foot on its print with `--plant` and both wrists on a shaft with `--grip`.
- `orc bones --allow-speed "Spin on hips up to 980 because the dancer turns on ice"` allows a measured turn up to that many degrees a second for this joint and clip. It reports the exception and its reason.
- Games can tune the shade cast by the banks, foam on the beach and in rapids, and ripples on a stream independently of the open sea.

- Set `RiverCut.down` where a survey gives the direction of the current across a fall or through a bend, even when the middle of the bed moves sideways.

- Water reports the wetness of a bank and its deep colour. A game can set the time between breakers, their run up a beach, the wet strip, the soft edge and the tint of the bed.

- Leaves cast short contact shade. With light boxes, `Indirect.corners` also darkens sheltered ground under a roof or crown.
- Light probes look farther ahead and check for walls on the way to each surface. A picture without boxes needs no probe textures.
- Local light follows the outdoor sun, the camera's subpixel shift and the chosen light level, including cinema.
- Nearby solid objects now darken the ground between them with `Indirect.corners`.
- `kit.Water` is a sea that the rules know as well as the picture does, in a game that says `fn waters() -> bool { true }`. Its waves come from a wind in metres a second, as measured at sea; `g.waves.at(place)` says how high it stands, which way is up on it and how it runs, and `p.water = .Some(g.water)` draws the same surface, with foam where the waves break, gusts, the ground below and what it mirrors. `kit.Water.calm()`, `breeze()`, `fresh()` and `storm()` are ready ones, and `mix` goes from one to another without a jump. `p.sea` stays as it was.
- The main camera can supply depth ranges, surface normals and roughness, motion of solid things and figures, and the last linear picture to other passes. Ask with `frame_targets`.

- That water can have ground and rivers: `fn basin() -> kit.Basin` in the game. Then its waves get lower over shallow ground, break at the shore and run up the beach, a river runs fast where it is narrow and white where it falls, and `g.waves.at(place)` knows the depth and the current.
- What goes through that water leaves rings and a wake (`kit.Wake`, `p.stirs`), throws up drops (`p.splash`), and is slowed and carried by it. `kit.afloat` is a boat, a raft or a barrel that swims on the same waves, with a hull, a weight and a rope.
- `orc bones FILE.glb` looks at how a figure that is built like a person moves, 60 moments a second, and says the worst first what people can't do: an elbow or a knee that bends the wrong way, a shoulder, wrist, hip, back or neck turned too far, a joint too fast or that turns over at once, and a hand, a forearm, a weapon or a shield that goes into the own body, or a sword through the shield. Of a blow it says when the point of the weapon is fastest, and whether that is before the figure and within reach, whether the edge leads, or the point in a thrust, whether hips and chest drive the arm, and whether both feet carry it. A strip shows skeleton and volumes from two sides, red where something is wrong. Limits are published ranges of healthy adults.
- `.Turn("leg.L.foot", 0.0, 90.0, 0.0)` turns heel and knee of that leg with the toes. So a figure can turn round on its feet in an act: turn the hips by as much, and `.Put` the feet where it steps.
- `holds: [carve.Carry { .. }]` in a figure's `carve.Figure`: what it carries in the game, for `orc bones`. `orc make` writes it into the file; `orc move` refuses it. For files from elsewhere say it behind the command, with `--holds`.
- `p.float_text(at, size, color, text)`: words at a place in the world without a ground, such as what a blow took. They stay where they are, also when they cover each other.
- `kit.Water` is a sea that the rules know as well as the picture does, in a game that says `fn waters() -> bool { true }`. Its waves come from a wind in metres a second, as measured at sea; `g.waves.at(place)` says how high it stands, which way is up on it and how it runs, and `p.water = .Some(g.water)` draws the same surface, with foam where the waves break, gusts, the ground below and what it mirrors. `kit.Water.calm()`, `breeze()`, `fresh()` and `storm()` are ready ones, and `mix` goes from one to another without a jump. `p.sea` stays as it was.
- Before a temporal shot, including each still of a strip, the tool draws up to sixteen preceding steps.

- Automatic scaling leaves room for slow pictures and responds to repeated overruns even when the average fits.

- Changing the inside scale keeps temporal samples and exposure until the camera cuts or the screen size changes.

- Temporal pictures build history gradually after a cut. Moving edges discard mixed depths and water can refuse the sky or ground behind it. Changing the inside scale reuses both full-size pictures.

- Games can opt into temporal scaling and film with four quality levels, live adjustment and separate controls for the parts of a picture.

- Choose cinema with the usual level option. The live page can give a game card times. The whole picture measurement reports time per group and the slowest sampled picture.

- The main camera can supply depth ranges, surface normals and roughness, motion of solid things and figures, and the last linear picture to other passes. Ask with `frame_targets`.
- The picture packing tests measure the two axes of a normal separately from colour and masks, in BC5 and EAC RG.

- A game can give a pictured material up to three surface layers. Moss, dust, rust and snow gather on selected parts. Clear wet and varnish layers reflect over the base. Cloth, leaves and mail take the light differently. Fine pigment and normals use a second scale, including on ground tiles.

- Packed models and figures can bring in sharper pictures as they get nearer. Pass `?no-surfaces` to keep the small previews.

- Run `orc pack` on a model, PNG or JPEG for a small preview and all the sizes in BC or ETC2 blocks. See [Pictures in blocks](docs/packed-pictures.md).
- `orc see --truth` gathers a still from the visible kit surfaces. In `orc open` add `?truth=64` to the address and use F8 to stop and gather or to play on.
- Stills include extra shadow casters of a known mesh, use the slope of the triangle to start rays and take sunlight through leaves.
- A still follows the camera's subpixel shift, gathers without motion blur and keeps the game's moving light history separate.
- Large stills gather in short passes. Their running averages no longer have to fit in a single storage binding.
- A still can show water on the first picture after opening the game or changing the window size.
- Stills read back the triangles and planted copies selected on the card, including matching shadow casters.
- A still replaces the painter's local bounce and reflections with the light along its paths.

- `orc see --json` reports whether a card or software drew a still or strip, including when the browser fell back to software.
- A painter can build a triangle tree once with `plain.ray_tree`, update bounds on the card and look for hits in a shader. Nothing in the usual picture asks for a tree.
- `Indirect.many_lamps` shares up to 512 lights across nearby surfaces. The strongest keep the usual shadow slots.
- Smooth solid surfaces can reflect the current picture with `Indirect.mirrors`.
- Reflections use the shared roughness and leave out leaves and distant crowd forms.
- `Game.indirect` lets nearby surfaces return light and shade one another, with coarse boxes for what is outside the picture.

- Picture.emit sends a source of sparks, fire, smoke, dust or weather to the card. It needs no state in the game.
- An emitter with `from_eye: true` can follow the camera even when a tool changes the view.
- A game can light a grid of fog with the sun, lamps and their shadows and place banks of mist near the ground.
- Games can opt into scattering tables for sky and mirrors with sun, moon, stars and a moving cloud layer tied to the shadows on the ground.
- Planted copies with Near shadows cast only in the first outdoor square. The cached ground map never takes them.
- A planted shape can also be a solid model. Planted copies share the frame's depth ranges and use their roots to recover last frame's wind. A turning crown leaves its motion invalid.
- `Game.clusters()` lets the card choose groups of a packed mesh and select planted shapes for the main camera and sun. An upright tree can use 64 views with normals and depth. Hosts need commands 32 through 34.
- A solid group may move by up to two pixels on medium and three on low. High keeps a one pixel limit.
- With still occluders a game can use `cluster_depth()` to skip hidden groups of a solid model after the camera stands still.
- On shallow sheets the model tool checks corners and crossing edges between cuts. Independent changes no longer have to add up.
- On a shallow mesh, groups follow its two long axes. Where all triangles face the same way along the short axis the height range bounds the error across levels.
- The error of a simplified group uses the thickness of a patch where its projection stays unbroken. Flat surfaces can now use fewer triangles up close.
- `orc model FILE.glb --clusters NEW.glb` adds cheaper groups with shared borders to one solid mesh.
- Outdoor shadows keep lamp pages steady while the light flickers. High and Cinema can use the depth before the light to catch fine shadows close to a surface.
- A game can choose outdoor shadows with `Game.shadows(level)`. The sun keeps its detail through turns, blends the maps at their edges and can keep a separate map of distant ground. See `ShadowRange` in the kit.
- Own meshes can share pictures with a model for two-sided foliage or four ground layers blended by height. See `mapped_meshes` in the kit.
- `orc speed --size` accepts wide screens up to 5120 pixels across, with the same limit on the total number of pixels. `orc speed --prices --whole` times a whole picture on the card and samples the game's step and draw without going through each shader and item.
- **A game for many.** The new package `net` holds a server's zone, a page's player and the messages between them: what one does oneself is there at once and is put right only when it was wrong, and others are shown as soon as their message is there. Orders are repeated until they are confirmed, so a lost message costs nothing. `serve` is the server program around it, all in Blood, for 127.0.0.1 only. `orc serve` builds it, starts it and opens a window for each player. Start with `engine/net/README.md`.
- For such a game `kit.Game` has `fn online()`, `fn wire`, `fn from_server` and `fn to_server`, the contract `orc_wire`, `orc_receive` and `orc_send`, and a play the order `wire 80ms jitter 20ms loss 5%`. A game without `fn online` has nothing to change and costs what it did.
- Run `node tools/check-all.mjs` for seven checks of the engine. Use `--fast` for a shorter run.
- `orc open --window` opens the game in a Chrome window of its own, for when it can't start in your browser: WebGPU is switched on there also where Chrome holds it back, as it often does on Linux. It has its own profile, reaches nothing but this computer, and your browser stays as it is. When a game can't start, `orc open` says why and offers it.
- Games should run on more older Android phones, in Chrome 146 or newer: where the browser finds no chip for all of WebGPU, the page asks for WebGPU's compatibility mode and draws the same picture there. Nobody has tried it on a real older phone yet. Some of those chips can't draw games with figures or crowds; then the page says so. Not in a page made with `--one-file`.

- A walker can have weight. `push`, `brake`, `against` and `swerve` in `hero.steer` say how it speeds up, brakes, turns round and runs a bow, each by its own number in place of `grip`; all are 0 and off at first, and then it walks as before, to the bit. `hero.steer.ahead(want, seconds)` says where it will be. See "Ground and cover" in `engine/kit/README.md`.

- Somebody on two legs can find his own steps. `kit.actor(..).with_legs(kit.Legs { .. })` takes a clip for standing, a walk and a run, and `man.treads(walker, want, way, solids)` in place of `play` and `step` plans each foot: one that is down stays to the millimetre, starts, stops, bows, turns on the spot, steps aside and backwards, leaps and landings, hills and stairs need no clips of their own, and he leans and gives in his knees as his speed changes. `man.footfalls()` tells each step for its sound, `man.stance(..)` how he stands, and `man.stay_on(joint, clip, second)` holds an arm or the chest as a clip has it. An `act` stands on the ground as it is under each foot, `man.afoot()` after it leaves his feet to him while the clip has the rest, for a step aside or a blow that throws him back, with `man.bound_for(place, seconds)` they are where it ends, and `man.halt()` holds any actor still for the moment in which a blow lands. See "Somebody on two legs, with weight" in `engine/kit/README.md`.
- `.High(much)` in a `.GoWith` of `orc make` says how high the feet go: 1 as they do by themselves, 2 for a runner who throws his heels up to his seat, 0.6 for somebody who shuffles. No knee folds further than people's do, however high.

### Mended
- Wind stretches spray along breaking crests. A single `Spray` with `bursts` throws a fan in the direction of travel without leaving rings in the air.
- `Water.rain` darkens and smooths exposed surfaces. Rain gathers in low spots of layered ground and rings disturb the reflected sky.
- A raindrop raises a low rim for 30 ms and then a single jet. The light it covers falls with its size on screen.
- Wind draws spray mist out into thin folds. They take their light from the sky and fade into the surface behind them.
- A burst of spray leaves thin, sky-lit threads. Drops share their light over the distance they fly in a sixtieth of a second and fade at solid surfaces.

- Keep the bubbles over shallow stones sparse as a low crest passes.

- Nearby water reuses its bed through small camera movements and solves a smaller square.

- A breaking wave sends a thin bore up the bank. The return flow takes loose grains down the slope.

- Small waves wet exposed stones without breaking. The thin film drains and the upper edge dries first.

- Shore foam and the wet sheen leave the inside of a hull and high decks dry.

- Layered ground skips texture reads where even the highest point of a tile would stay buried.
- A tall inspection view keeps room on either side for the whole stride, even when a runner turns across the camera.
- A limb laid over a recording and fingers holding a model keep their anatomical checks. For a grip the play judge measures the gap or depth against the held surface in millimetres.
- For a body led by a recording the pose reader times support from the marks of that recording at the rate it actually plays. It reads the two anchors even during a fade.
- The pose reader reports how long the gait bears weight at the current pace and which feet support the actor at each step.
- The play judge times each landing and each flight against the gait at that pace. It catches a foot let go early even when the whole stride looks right.
- A slide in the play report now says at which step the foot came down. The count alongside it includes all examples across that track.
- The play judge measures a foot against the solid beneath it, including a turn of that solid. With no matching solid it uses the distance the walker was carried. Use `Actor.supported_by` after a manual step. Actors following a walker already keep the support.
- Shallow rivers show the colours of the stones. Absorption follows the bent light path to the visible bed and back through the surface.

- The play judge releases a foot when the recorded sole lifts, the heel rises, a new step starts or the clip changes. A long action can no longer drag an old footprint through the next one.
- Rivets, edges and other curves smaller than a pixel sparkled in the sun. They now get as dull as all their sides together would look.
- Planted foliage uses up to 2× anisotropic filtering across its narrow cards. Materials lending their pictures retain their own filter.

- Mapped ground and leaves that face up keep more of the sky when a nearby branch hides the sun. The branch still blocks the direct light.
- Packed cutouts take one anisotropic sample on the lower levels and two on the highest, the same in the picture, depth and shadows. Leaves seen at a slant keep their gaps. The filtering of solid surfaces stays the same.

- Fine ground grain keeps the broad slopes and the height at the edge of each material.

- Nearby ground grain takes one extra pair of samples per contributing material. A game using only shared tiles skips the coating and parallax calculations.

- A capture waits for the remaining picture sizes even if the last draw finished an upload.
- Large pictures share indirect light across three pixels on each axis. The final blend still checks depth and normals at every pixel.

- Outdoor sun maps skip planted shapes that fall outside each square, keeping the same branches in overlapping shadows.

- Small clustered models copy their visible triangles in parallel even when all their groups fit in a single wave.

- When a game asks for a sound up front, the page opens a suspended device during loading. The first key or click still starts playback. A browser that refuses the device early gets another try then.
- Diffuse light in shade takes the colours of the sky and horizon once. The sky overhead no longer tints all sides a second time.
- Upright leaf cards with smoothed normals no longer catch a nearby lamp as if every blade were flat on the ground.

- The page reuses render target descriptions and keeps unchanged lines of the last sign when just one number moves.
- On uneven ground the hips take the weight of a two-foot landing gradually. The knees take the last fifth at contact. A lifting foot no longer pulls the hips down as if it were standing.
- The sun skips work behind a ridge and on fully lit patches. Contact uses a slightly wider footprint and a single bounds check.
- Outdoor High and Cinema keep contact at the feet of objects even in shade. Depth gaps over twelve centimetres do not count.

- High branches now leave more sky light on the ground than a caster touching it, using the same depth samples as the soft edge.

- On a clear day, nearby outdoor shadows now dim sky light on matt surfaces. A distant ridge still leaves the sky open.
- Rough leaves and layered ground keep their colour near a lamp. The broad reflection now follows the limit on diffuse light. Smooth highlights are unchanged.
- When a bar appears or disappears, the page keeps the unchanged labels and boxes that follow it in place.

- Packed picture requests follow the bytes used by planted draws even when the command buffer is reused for fewer copies.

- Planted shapes can stream packed pictures. Their requests follow all compute and draw commands.

- `orc speed --prices` can time a shared tile in metres and the layers over it separately.
- Packed pictures follow live changes to the texture setting in a temporal game, including the filter when the size stays the same.
- Cinema can keep 1000 MB of model and figure textures from the first load. This avoids loading a file twice when it fits at that level.

- When a label moves, the page leaves the styles of unchanged words and boxes alone.

- Drawing into the same texture layer again reuses its view on the card.

- A quality menu now sees the same measured level as the picture behind it.

- A page playing with others keeps at most two pictures on their way to the graphics card. A busy card no longer gets a long queue of old pictures while the players fight. Orders still go out every step.
- A walker who stood on a stone was carried to another solid when a game made its list of solids anew with other things before the stone, as a large map does that only keeps what is near. Call `walker.relists(old, new)` after each new list: it finds the stone again. A game whose list keeps its order needs nothing.
- `orc make` and `orc move` keep the length of an `.Act` that ends between thirtieths of a second. Before, it ended up to one game step early or late and might miss its last pose. Make the figure again to get the change.
- A late model now adds its own planted copies when it arrives. Other copies stay visible. `orc check` reports a short planting or a missing indirect draw, even in the first picture.
- A distant crown casts with its branches whichever way the camera turns. Looking away no longer brings back all its fine twigs in the sun map. Distant crowns keep their history while the eye stays put.
- Planted shapes clear only the draws they can use. Even with many other meshes, each picture sends one small list of counts and reuses space for the drawing commands.
- A floating hull displaces water along its own tilted sides, even when it capsizes. A box floats just as deep upside down.

- The water comes up to the sides of a pointed hull and a long wake still shows water between its threads of foam.

- Water looks up threads of foam only where it breaks and follows reflections along a line in the picture. Smaller maps keep the same set of short waves.

- A waterfall keeps its foam and motion when seen from below. Its depth in the picture follows its slope.

- Foam follows back eddies without a jump. Dry river cells leave the ground and its motion visible.

- A running step throws a fan of drops that fall under gravity. Old wakes leave the picture after four seconds even in still water.

- Fine waves keep their shape when walking with temporal reconstruction, including at a shallow viewing angle.

- Water follows the selected detail for waves, reflections and shadows. The sea and rivers now receive the same outdoor shadows as the ground.

- Movement beyond a lamp's reach no longer redraws shadows at the corners of its maps.
- Outdoor sun maps skip tall things whose full reach, including wind, lies outside the light's view.
- Planted shapes and compact solids no longer read an empty corner shade picture when indirect light is on.

- The time for indirect light now appears under timer 7, separate from compute work on timer 5.

- Walls used for bounced light no longer darken nearby surfaces when corner shade is off. Dark surfaces show more of the light returned to them.
- The height of the cloud layer and the detail of the water can be set independently.
- A cluster of flames keeps a tall core while smaller tongues curl away from it.
- Fog and lit particles follow the same overlapping shadows and distant ground as the surfaces.
- At night the scattering sky shows fewer, fainter stars. The ordinary sky is unchanged.
- Thin overcast moves with the lower clouds and fades into the distant haze.
- Sky and fog now follow changes of the display preset unless the picture overrides their level.
- The first lamp that casts a shadow can now light a scene with planted shapes without taking their buffer numbers.
- A packed solid keeps its cheaper groups and its own motion even when another shape comes first.
- Wet ground now darkens along the waterline even when the bank faces a bright sky.

- Waves slow down all the way to the shore, including when it lies between two points of the ground.

- A game no longer gives up when the browser has no graphics card for a moment, as after a crash. The page asks again for about five seconds, says which of three things it found (the browser keeps the card to itself, draws without it, or finds none) and what helps, has a button, and tries once more by itself after two minutes. When the browser then draws the game in software only, a line over the game says why it is slow. A game that is already online gets this with its next `orc publish`.
- Empty-hand walk and run on two legs swing the upper arms further, so they no longer hang when the same-side leg steps ahead. The chest of every two-legged figure rolls a little more against the hips, also when it holds something. A figure that you made before moves as it did until you run `orc make` or `orc move` for it again.
- Who runs on two legs (`.Trot` in `orc make`) does it as 28 measured runners did at 2.5 to 4.5 m/s: the steps get longer with the speed, the foot stands shorter, the heel goes up behind and comes ahead low, and the knee bends by 94 to 119 degrees. Before, the feet hardly left the ground. A figure that you made before runs as it did until you run `orc make` or `orc move` for it again.
- What a figure holds (`p.held`, `p.hangs`) costs the processor hardly anything any more, where that figure is in the picture, too. It was posed anew for each thing in its hands.
- Small files that an orc left beside Blood's cache when it was killed while writing them are cleared away by the next tidying.
- `cloudy` in `kit.Day` takes light away at every height of the sun. Under a low sun and at night it made the ground brighter. Noon with the usual `peak` looks the same; where the sun stays lower, a cloudy noon is darker now. A game without `cloudy` looks as before.

## 0.11.1 (2026-12-31)

### Mended

- `orc sense --do` writes only inside the game's own folder, also when a file there is a link. The same goes for every other command that writes into a game: `check`, `play`, `see`, `sound`, `model`, `publish`, `upgrade`. A path that you name yourself with `--out` or `--write` may lie anywhere, as before.
- `orc upgrade --back` puts back only what an upgrade changes, and stops when the notes of the last one name anything else.
- Control signs in a game's names and words are shown as `?` in the terminal.
- `kit.SkillTree`: a save from before the game got more nodes keeps its ranks and points, and the new nodes begin at 0. Before, `load` threw all of it away. Add new nodes only at the end of the list.
- `kit.SlowMo`: at full speed `between` is the picture's own share of a step. Before, it was always 0, and whoever drew with it was one step late and jerked on fast screens. In slow motion the picture no longer goes back or hops at an even speed, setting `rate` to 1 ends slow motion, and `ramp_steps` also holds after `rate` was changed. The guide says how a camera glides along, and where loops, `mix` and `muffle` belong.
- `kit.Combo`: a press too many at the beginning no longer spoils the sequence: up, up, up, down, down, left, right fires for up, up, down, down, left, right. Of several actions pressed in one step, as by a key that two actions share, the wanted one counts. Before, that was a wrong press.
- `kit.Inventory`: up and down stay in their column when the last row isn't full. The guide says which later changes to a bag make old saves come back empty.
- `Heightfield.mesh`: the outermost points of a slope are lit like the rest. Before, they had half its steepness, and the ground had a seam of light round its edge.
- `kit.Harm`: a `reach` below 0 means the fire has reached nothing yet, so one that spreads can start there. 0 is still everywhere at once, so let it go on from 0.01, or the whole thing is burnt for one picture. In 0.11.0 all below 0.0001 was everywhere.
- `hawthorn_wood` burns like wood, not like horn, and `furniture_oak` not like fur: `kit.Harm` no longer finds hide, horn, bone, cord and the like in the middle of another word in a material's name.
- `Picture.mend_meshes`, `mend_screens`, `mend_decals` and `mend_filter` are not for games, and their comments say so now. The kit alone calls them. They stop being public in 0.12.0, so please don't use them.

## 0.11.0 (2026-12-31)

### New

- `orc sense` says in words what the player has before them: what is in sight, how far, which way, behind what, what the screen says and what was heard. It needs no browser. `orc sense walk --do "go birch"` goes on with the player's own keys, says what changed and writes it into `plays/walk.play`, an ordinary play. It says where, what and in which state. Colour, light, surfaces, movement and beauty still need `orc see`.
- `harm` on a `kit.Thing`: `kit.Harm { burnt, embers, wet, frost, from, reach }` makes a model or shape look burnt, wet or frozen, without a picture for it. Glass, cutouts, leaves with seasons and figures don't take it. Names of materials such as `larch_wood`, `iron`, `hide` or `tusk` say how each part takes it (`engine/kit/README.md`, "Harm"). A game that uses it says `fn harms() -> bool { true }` in `impl kit.Game`. It only changes the look: when and where something burns or rains is the game's.
- `fn senses` in `impl kit.Game` lets things say what they are, their state and what one can do with them: `s.thing(kit.sensed("cellar door", DOOR, 2.0).is_now("closed").can("open", USE, 1.5))`. Then `orc sense --do "open cellar door"` goes there and does it. A game without it plays as before. `game/web.blood` has one export more, `orc_senses`: `orc upgrade` shows it.
- `kit.Focus` chooses which thing the key means: the one the player looks at, in reach, with nothing in between. One list, `fn Play.things(g: Play) -> Vec<kit.Sensed>`, then serves the key (`g.focus.deed(i)`), the hint on the screen (`g.focus.on()`, `m.words(24)`) and `orc sense` (`s.all(g.things(), g.focus)`), so none of them says what another doesn't do. See "Doors, things to take, people" in `engine/kit/README.md`.
- `kit.HingeDoor` says what it is and what one can do with it: `g.cellar.sensed("cellar door", USE, g.has_key)`. `use_by` does just that, turns a moving door round, and finds out that one is locked. `step_by([g.hero])` never goes through anybody: the door waits. `save` and `load` keep it. `toggle` and `step` are as they were.
- `kit.Talk` has a beginning and an end: `meet`, `end`, `is_open`, `speaking`, and `ends_beyond` for whoever walks off. `g.baker.sensed("baker", BAKER, USE)` tells whether they are silent, listening, thinking or speaking. Without `meet` everything, saves too, is as it was.
- `mesh.called("bridge")` names a shape of your own for `orc sense` and `orc speed --prices`, which said `shape 0` before.
- The player may type to the people in a game. `p.words.field(..)` shows the line, `g.baker.typed()` gives the words, and `g.baker.ask_free("talk", words, "Say that again?")` hands them on whole; the card has a moment with `"free": true` and all that this person openly knows. The line is there only while somebody can answer, so not in a published game. Escape and a cross leave it, and on a phone it keeps above the keyboard. In a play: `type baker How old are you?` and `leave baker`.
- `p.words.tap(..)` makes a place on the screen a button for an action, for a mouse and for a finger.
- `carve.Figure { like: .Cat, .. }`: a figure on four legs walks and trots like a cat, with its steps, paws and shoulder blades. The legs of the walk were measured on films of real cats. Without the word every figure goes as before.
- The marching example `kit/example/march` looks richer. Six kinds of soldiers lead the column, drawn one by one in front of the crowd. Their cloaks hang, grass and stones cover the ground beside the road, and the salute of the troops there runs down the lines as a wave of fire. This costs some speed: on an integrated graphics chip (Radeon 610M, 1920 x 1080, medium quality) it ran at 27 pictures a second over the army, 33 before, at 27 among the soldiers, 28 before, and at 36 at the gate, 35 before. At high quality it was 12 to 15.
- In `about`, `.priority("hit", 2)` keeps a quiet one-shot sound ahead of louder ones at the 24-voice limit. Dialogue still comes first.
- `Picture.update_mesh` replaces a shape from `meshes` before shadows, in a game that says `fn meshes_change() -> bool { true }`. Give its current shape in every `draw` after a change. A version number lets the painter skip repeated uploads.
- `Picture.filter` takes a `kit.ScreenFilter` for coloured edges, desaturation, a tint, night vision and drops on the lens, in a game that says `fn filters() -> bool { true }`. Words and boxes stay clear.
- Use `Picture.decal` to lay footprints, tyre tracks, splashes, scorch marks, cracks and puddles across uneven surfaces, in a game that says `fn decals() -> bool { true }`.
- `s.muffle(.Sfx, 650.0)` cuts high frequencies on one channel for this step, in play and in films. Leave it out to hear the full range again.
- `s.hush(who)` ends sounds started with `s.play` and that number in `kit.How.who`. Other voices of the same sound keep playing.
- `Picture.screen` shows another camera on a monitor in the world, in a game that says `fn monitors() -> bool { true }`.
- A game carries only the parts it asks for. Without its word (`harms`, `meshes_change`, `decals`, `monitors`, `filters`) a game has none of a part's shaders and next to nothing of its program, and a picture that uses it anyway says which line to write.
- `Heightfield.set_height` and `Heightfield.dent` change the ground during play. `Heightfield.mesh` makes matching triangles.
- `kit.SkillTree` spends points on a branching skill tree. Ranks, exclusions and refunds are checked, and a save that breaks those is refused.
- `kit.SlowMo` skips world steps for slow motion, each still 1/60 s, so a jump is as high. What is pressed on a skipped tick is not lost.
- `kit.Combo` matches an ordered sequence of actions. `kit.Prompt` is a timed press or a mash-or-hold struggle.
- `Ray.all`, `Ray.all_spans` and `Ray.all_balls` hit every solid along a ray, nearest first. `all_spans` also gives how thick each solid is, so a shot can lose power as it goes through a wall.
- `kit.Inventory` stacks items in a row of slots. `add` fills matching stacks then empty ones, `take` is all or nothing, and `step_cursor` wraps across a grid.
- `kit.Prop` bounces, rolls and comes to rest. Hold it in the air, throw it or let it fall about a hinge. `kit.Vortex` draws things into a rising wind.

### Mended

- A text with one of the two rare line-end signs in it (U+2028, U+2029), which pasted text can bring along, no longer stops the page. It becomes a space.
- `orc make` and `orc move` say FAIL to a figure whose skin is torn to pieces. Before, that was a remark beside a PASS.
- `orc move --onto` with a still four-legged model: its belly now goes with the trunk and no longer with the thighs, the rump not with the thigh either, and the flank up to the withers with the shoulder blade. In a walk the skin tore out in points between the legs. Run the command once more for a model you made before. Upright figures, snakes and files with a skeleton stay as they are.

## 0.10.0 (2026-12-31)

### New

- `kit.Talk` is for people who talk. `g.baker.ask("bread", "Any bread left?", "One loaf.")` asks, `g.baker.says()` gives the answer. Each answer has a written line, and a voice from outside may say it in other words. In a new game that voice only pretends, in `orc open`, `orc play` and `orc see`, without a key, the net or money; a published game says the written lines. New in `kit.Game` are `told` and `asks`, in a play `voice silent` and `tell answer ..`, and in the contract `orc_tell` and `orc_asks` (`engine/kit/README.md`, "People who talk"). A game without them notices nothing.
- In `orc open` the people in a game can speak with a real voice, on your own computer and with your own key: an AI model that finds the words. The answers are text, nothing is spoken aloud. One line in `talk/settings.json` names gateway and model (`"voice": "neon/glm-5-4"`), a card in `talk/` says who somebody is and what they may tell. `orc talk` says what is missing, keeps a key outside every game, and holds a limit for the day over all games. `orc talk try` tries a voice once: it names what that costs, usually and at the very worst, asks, and only then lets this game speak with it (`engine/kit/README.md`, "A real voice"). Only Neon was ever used for real, the other gateways only against stand-ins. `orc publish` refuses a real voice for now.
- `Words.wrap` breaks text into lines. `Words.paragraph` draws a page and counts the lines in the whole text.
- `kit.Stance` checks room above and beside a walker before standing up or coming out of a narrow gap.
- `kit.Weather` blends six skies, wets the ground and gives a cue for thunder. `Picture.precipitation` draws rain or snow around a place.
- `kit.pull_door` and `kit.pull_drawer` let a hand move a door or a drawer, a heavy one more slowly. A walker in the way stops it.
- `kit.Projectile` falls and drifts with the wind. `kit.Scope` changes the lens, look speed and sway together.
- `Follow.lift` lets a camera rise and look down in tight rooms, as far as the ceiling allows.
- `kit.SpreadField` passes fire between flammable solids and carries a charge through water and metal. Water puts out fire.
- `kit.Vehicle` drives, brakes, reverses and slides on roads and hills. A hit gives the speed into the wall.
- `kit.Press` tells a tap from a hold or a pull on the same key.
- `kit.Ledge` lets a walker catch a rim, move along it, jump away, pull up or vault a low fence.
- `kit.inspect` turns and enlarges a thing in the hand. Weight changes how far it turns after letting go.
- `Picture.arc` draws a bolt between two points with up to four forks. It changes more slowly in calm pictures.
- `kit.RailRider` moves a walker up ladders and ropes, down a rappel or zipline, or across an overhead bar.
- `Shots.step_looking` lets the player look around within a shot. `Shots.chase` tracks a moving subject until the game takes the camera back.
- `kit.heard` lowers a sound and takes off its high notes when there is a wall in the way. A door can let some through.
- `orc see --match TARGET.jpg` says in numbers how far the mood of the game's picture is from a picture that you name, such as a photo or one picture of a film: brightness, shadows, contrast, warmth, colours, sky and what is far away, the biggest difference first, each with the setting that most likely moves it and a value to try. `--json` has all of it under `match`. It compares mood and not content, and it doesn't judge whether the picture looks good. It remembers the first picture of a view in a few numbers, and says LOST when near things have sunk into the dark, lie under haze or have lost their colour, or when the figure hardly stands out: then a readable picture matters more than a nearer one. The target is never copied, uploaded or packed ("A target look" in `engine/docs/looks.md`). For the present values of the settings a game needs the kit of this version; without them the hints only say which way.
- `orc see --inspect --json` tells the settings of light and air, too, under `inspect.look`.

### Mended

- In the marching example the guards now plant their boots, hold their pikes as their arms swing and pass through the open gate. The troops beside the road salute in a wave.
- On a phone, `.thumbs` no longer brings a stick when each direction has a key of its own there. The stick took every finger on the left half of the screen, so a game that aims with one couldn't hit anything there. A game that wants stick and direction keys together leaves one direction out of `.thumbs`.
- A walker who crouches on a ladder or a rappel stays on it.
- The shadows of trees with a year cost the graphics card less than half as much in autumn and winter, and look the same.
- `orc make` and `orc move` say so when a hand that slides along what it holds, such as the shaft of a hammer in a fast blow, leaves it between two moments of the clip. Before, only a hand that held on at one place was looked at.
- `orc` works in a folder on a disk that has no hard links, such as an exFAT drive. Before, every command that builds stopped there with `EISDIR: illegal operation on a directory, link`.

## 0.9.1 (2026-12-31)

### Mended

- Painted light has shaders of its own. A game without `p.painted_light` pays nothing for it any more. One that asks in its first picture opens with them. If a later picture is the first to ask, they are made beside the game, which goes on in the light it had until all are there. `orc see` and films wait for them.

## 0.9.0 (2026-12-31)

### Breaks

- A model with pictures that has a second set of picture places (`TEXCOORD_1`) stood still in the wind, also with `sway` on its thing. Now that set says how it moves, as `TEXCOORD_0` does for a model without pictures. If yours holds something else, a second layout for example, leave `sway` out of the thing in `game/`. Things without `sway` and figures stay as they were.

### New

- `orc make` grows trees out of numbers. `models/oak.blood` is one function, `pub fn oak() -> carve.Tree { carve.Tree { seed: 7, high: 13.0, wide: 16.0 } }`, and `orc make oak` writes the tree with roots, bark and leaves, one leaf that falls, and a patch of them for the ground. Another kind of tree is other numbers and other pictures (`engine/docs/models.md`, "A tree").
- Trees have a year: `season` on a thing goes from 0, midwinter, over 0.25, buds, and 0.5, summer, to 0.8, the height of autumn. Leaves turn and come loose one by one. `p.leaves_fall` lets them drift down with the wind to the game's own ground, more of them in a gust, and `p.leaves_lie` lets a carpet grow (`engine/kit/README.md`, "Trees and seasons"). `rich` in `kit.Shed` lets a tree that stands alone shed more. The same play gives the same leaves. A thing that says nothing of it has summer and is the same as before, to the byte.
- A model may bring coarser forms of itself for far away: nodes called `form_0`, `form_28` and so on, from so many metres on. They share their pictures, and the kit shows the right one.
- Models with pictures sway in the wind, too, if they say in `TEXCOORD_1` what a model without pictures says in `TEXCOORD_0`.
- `p.shadow_reach` holds how far the sharpest shadows reach, for a game in which one walks through a wood or a town.
- `kit.heap` lets boxes fall, tip, slide, bump into each other, stack and come to rest, the same on every run: crates, bricks, a bridge that gives way. Several boxes can move as one body and break apart later. `h.hits` tells what struck what, for sound and dust (`engine/kit/README.md`, "Things that fall and stack").
- `orc move` takes a `.glb` without a skeleton, too: `points` in the lines, as in `orc make`, say where its joints go, and orc gives the skin its weights. It draws the model over a grid in metres to read the points from, and turns, scales and grounds it when `fn still` says so. See "A still file" in the models guide. Files with a skeleton come out as before, byte for byte.
- `p.painted_light = true` lights matt things as a painter does, with a warm side, a cool side and a soft edge. It saves the graphics card work in scenes full of grass, trees and animals, and gives up gloss, fine relief and the darkest corners for it. Lamps keep their colour and shadows on painted things, but not their gleam on the ground. Off unless a game asks (`engine/kit/README.md`, "Painted light").
- `Picture.bar_at` places a bar over a point in the world and keeps it clear of names and other bars.

### Mended

- The page that says why a game can't start gives the advice that helps on that device. An iPhone or iPad is told to update to version 26, where it was sent to Chrome, which draws with the same engine there; a phone is no longer told to update a graphics driver. A game that is already online gets it with the next `orc publish`.
- A sound with `ring` above what a headset can carry no longer starts its filter out of range there.
- `orc model` and `orc move` no longer say that skin folds over where it doesn't: that came for figures whose skin lies turned in the file, as many programs write it, and a real fold could be missed there.

## 0.8.0 (2026-12-31)

### New

- `kit.Panel3d` draws buttons on a sign and lets a player aim at them or move focus with keys.
- A painted sky in one line: `.sky("evening.jpg")` in `about` shows a picture that the game brings, and `p.haze` fades into its colours at the horizon. `p.painted` turns, exchanges, brightens or fades it. It doesn't change with `p.daylight` (`engine/kit/README.md`, "A painted sky"). A game without one looks the same, point for point.
- `kit.HingeDoor` swings away from the visitor, takes a key or a kick and keeps the collision box on its hinge.

### Mended

- Every game has less to download: its program no longer carries a decoder for WebP that nothing could use. The arena's is about 750 KB packed instead of 970. Models hold PNG and JPEG as before, with the same pictures to the byte, and one with WebP pictures is refused with the same words. A PNG inside a model takes about 7% longer to unpack and up to 9 MB more memory for a moment. `orc upgrade` brings it; nothing to change in `game/`.
- A picture no longer asks the memory for a list for each thing in it. With 61 things it was about 184 requests a picture and is now 118, and with 600 boxes 147. The pictures stay the same. Nothing to change in `game/`.

## 0.7.0 (2026-12-31)

### New

- Games on phones and after a crash: two fingers no longer zoom the page over buttons and panels, and words at the edges, stick, keys and buttons keep clear of a notch and the home bar, with the picture going on behind them. A game that aims (`.mouse(.Point)` or `.touch()`) has its whole picture clear of them instead, so its own buttons stay where a finger finds them. After a lost graphics card or a crash a published game begins again by itself, from its save if it has one, twice in a row at most; `orc open` still stops at once and says why. A page whose files are gone because the game was uploaded anew loads itself again, once for each upload. Nothing to change in `game/`; `orc publish` once more brings it to a game that is online.
- When a game asks for a sound, the page asks the browser, where it has `navigator.audioSession`, to play it also with a phone's silent switch on. Whether it does is up to the browser. Other music on that phone may stop meanwhile.
- Saves are kept in two copies by turns, each with a check sum, so a writing that breaks costs no progress. Saves from before are read as they are. A second tab no longer writes over the first in silence: the one played last goes on, the other stops and offers to go on from there. Nothing to change in `game/`.
- `.saves("three-moons", 1).save_link()`: a button in Controls copies the player's progress as one link, to look at or to take over on another device. It stands behind the `#` and goes to no server. Without `.save_link()` everything is as before.
- Live sound out of the game's own numbers, without recordings. `.recipe("motor", kit.loop_of(2.0).hum(..).rush(..))` in `about` makes a sound (`kit/recipe.blood`); `kit.How` has `side`, `below`, `above`, `ring`, `narrow`, `fade_in`, `fade_out`, `late`, `long` and `who`, and a held sound follows them without a jump; `s.note` and `kit.tempo` play music in time, `s.scatter` strews many little sounds (`engine/kit/README.md`, "Sound"). Games that use none of it sound as before.
- `Picture.crowd` draws walking figures in three rings, with shared motion on the graphics card beyond the nearest actors. `kit.bystanders` brings offscreen passers-by round to a street ahead. See "Thousands of walkers" in the kit guide and `kit/example/march`.
- `kit.herd(radius)`: a crowd that gathers round a goal and comes to rest. `Ways.from` with `kit.apart` or `kit.apart_all`, as the guide had it, is right on the way, but pressed together at a goal the walkers tremble for ever and stand in each other. A herd in the game's state remembers who has arrived: `let go = g.herd.step(g.ways, places)`, `g.herd.looks(k)`, `g.herd.arrived(k)` (`engine/kit/README.md`, "A crowd at a goal"). `apart` and `apart_all` stay as they are, and so do games that use them.
- `Ways.remove_solid`, `replace_solid` and `add_solid` update nearby parts of the crowd map when a door opens, a floor breaks or a wall moves.
- Shadows of clouds that drift over the land: `p.cloud_shade = .Some(kit.CloudShade { much: 0.45 })`, on ground, plants, figures, crowds, water, smoke, beams and haze, with the wind and by the sun. A game that doesn't set it looks the same, point for point.
- `kit.Keypad`, `kit.DialLock` and `kit.PinLock` (`kit/lock.blood`): a keypad, the dial of a safe and a lockpick, each with its step and its drawing. They play with the directions, use and back, on keys or a gamepad. The keypad takes a mouse or a finger by itself; how the other two do stands in `kit/README.md` under "Locks". Games that do not use them stay as before.
- `kit.PackGrid` fits, moves and rotates rectangular items in a bag. Saves keep item ids and reject overlaps.
- `kit.LockOn` follows a visible target in an aim cone. `kit.Missile` limits each turn, sweeps the flight path for hits and keeps a short trail.
- `kit.Statuses` keeps timed effects by tag. Refresh, stack or ignore them, save the time and strength left and get the tags that end each step.
- `kit.Trail` keeps up to 512 footprints or wheel tracks. A coat wears off with each stamp, and `seen_by` finds the newest print in sight.
- `kit.Radar` places targets on round or square maps. `kit.damage_angle` and `kit.damage_offset` point to the source of a hit.
- `kit.lit_at` estimates light for game rules. `Prey.seen_scale` changes how far eyes see a target, even behind them. It defaults to 1.
- `kit.EarlyPress` remembers one press for a few steps until the action is ready.
- `kit.turn_from_to(from, to)` takes the shortest turn from one direction to another in space.
- `velocity.on_plane(normal)` gives the part of a velocity along a slope or wall.
- `thing.point(local)` gives the place of a point on a thing as it stretches, turns and moves.
- Optional browser-host checks in Firefox and WebKit (Safari's engine) on Linux x86-64, beside Chrome: `orc doctor --install --engines` fetches pinned headless builds into `ORC_HOME` only when asked, and `npm run test:engines --prefix cli` (split into `start`, `input`, `touch`, `sound`, `saves` and `layout`, no window) checks `cli/web/` up to the clear no-WebGPU player screen where headless Linux builds have no WebGPU. `orc` and existing tests work without them as before.

### Mended

- On a very low screen the page that says why a game stopped can be scrolled. Before, its link to the lower quality could lie out of reach.
- A game that ended gives the browser's sound device and its sounds back.
- `orc see --film --sound`: a loop now comes in as quickly as in the browser. In films it took about four times as long.
- The example warrior's leap and fall: in the leap both arms swing the hammer up to the chest on the way through the air, where they held it still, and it sinks a moment after the feet land. In the fall the palm meets the ground, not the fist. Its test asks for each of these.
- The kit's guide told games to use `p.aspect` and `p.shadow_reach`. `kit.Picture` has neither, so a game that did so didn't build. Both paragraphs are gone. What is behind the camera the kit has left out by itself since 0.4.0.

## 0.6.0 (2026-12-30)

### New

- Wind in plants: `p.wind = kit.Wind { strong: 0.6 }` and `sway` on a `kit.Thing` move grass, bushes and trees in gusts on the graphics card, along with their shadows from the sun and from lamps. `kit.tuft`, `Mesh.blown` and models without textures mark which part moves how much (`engine/kit/README.md`, "Wind"); models with textures stand still. `wind.at(place, p.time)` tells a game how strong the wind is at a place, for sound or loose leaves. Without `sway` no plant moves, and a game has to change nothing. A shadow-casting lamp redraws any side that holds a swaying plant.
- A material named `thin_leaves` in a model without textures lets sunlight through, like `thin: true` on a thing.
- `kit.apart_all(radius, places)` keeps a whole crowd from standing in each other with one call per step. For each walker it gives the same answer as `kit.apart(k, radius, places)` to the last bit, by looking only at neighbours. Use it for more than a few dozen; a game that keeps `apart` plays as before.

### Mended

- Big crowds of far figures cost the processor less. Figures lower than about 7% of the picture (about 75 of 1080 points) that only play one clip share their pose with all others in the same sixtieth of a second of it: 2,000 light figures take 4.5 to 4.7 ms instead of 10.4 to 11.3 ms on the processor on our computer; with 200 and fewer we measured no clear gain. Whoever turns on a foot, looks somewhere, reaches, stands on steps or slopes, changes its shape or leaves a blade trail (`p.sweep`) is posed as before. Nothing to change in `game/`.
- `orc make` and `orc move` tell all that is wrong with the movements in one run: every wrong name or number in the keys once, and every arm or leg that is too short at its worst moment, clip after clip. Before, each run told only the first. Their numbers have three digits, and the highest and lowest speeds they name for a gait work when entered.
- The example warrior walks, leaps and falls more like a person carrying a heavy hammer: the hammer rides with the body in the walk instead of bobbing at every step, drops with the crouch and stays below the visor in the leap, and in the fall one hand lets go first to catch the ground before the back lands.
- `orc see --film`: if the browser ends on its own while filming, `orc` saves the pictures taken so far and names the film instead of saying `orc itself broke`.

## 0.5.1 (2026-12-30)

### Mended

- The example warrior strikes more like a person: at the hit the arms reach ahead instead of hanging at the ribs, the upper hand slides down the shaft until just before it, and the body sinks a little longer after it. Its test now asks for that.
- `orc move`: while clips stay from the source, the list of which joints are arms keeps the source's arms beside the new ones. Before, a figure that named only one arm made the check silent about the other.

## 0.5.0 (2026-12-30)

### New

- `kit.dungeon(seed, plan)` makes rooms, doors, corridors and places to spawn. Draw and walk on the same blocks from `d.solids()`. Set `plan.floor` for the next floor.
- `kit.Eyes` checks a view cone and line of sight. Walls halve the range of a `kit.Noise`. A `kit.Memory` remembers a sighting, noise or warning until it fades.
- `kit.first_person(hero, level)` makes a `kit.FirstPerson` camera for a walker. It reports footfalls and landings. `eye.ray()` keeps the same aim with head bob on or off.
- `kit.breath(seconds)` limits sprint time. After running out, a walker has to recover 35% before sprinting again.
- `kit.Ease` and `Turn.mix` (`kit/ease.blood`): easing curves (`Linear`, `Smooth`, `In`, `Out`, `InOut`) for `Vec3.mix`, `Camera.mix`, `Color.mix` and shortest-arc `Turn.mix`. Games that do not use them stay as before.
- `kit.cues(long, items)`: deterministic timed `Mark` sequences counted in integer steps (`step`, `advance`, `active`, `progress`, `seek`, `snapshot`, `restore` and `cues_loop`). Games that do not use them stay as before.
- `kit.wall_jump()` lets a walker jump off a wall, keeping speed along it. Another jump needs a landing or a different solid facing another way. Keep the solids in the same order.
- `kit.shots()`: camera shot queue over the game's camera with cut or glide transitions (`shot_cut`, `shot_glide`, `shot_path`, `shot_home`), a smooth path through all keys, `skip`, `hold`, and anchor-tracked hand-back without a jump. Shots and glides go through walls, so cut indoors. Games that do not use it stay as before.
- `kit.daylight(hour, kit.Day {})` and `p.daylight(hour, kit.Day {})`: sun, moon, sky, horizon, shade and stars from one hour (0 to 24), with dawn and dusk apart, optional compass turn, peak height, night ember glow and overcast sky; leaves `p.beams`, `p.reflect`, `p.wet` and `p.sea` untouched, and glides `sun` smoothly to the moon while `sun_color` stays black between -1 and -6 degrees so shadows, `p.beams`, glints and horizon haze hand over cleanly. Games that do not call it stay as before.
- `.thumbs([JUMP, FIRE])`: a stick and keys for these actions on a phone's screen, for several fingers, and with `.mouse(.Look)` a finger beside them turns the view. The stick and a key were tried on one real phone, the finger that turns the view only in a browser that plays a phone. Without `.thumbs(..)` everything is as before.
- `orc play`, `orc see`, `orc check`, `orc speed` and `orc open` take the last build when no file of the game's packages changed since. That leaves out a few seconds of Blood each time.
- `kit.shots()` and `kit.FirstPerson` follow Reduce motion. Hand `p.calm` on: `director.seen(cam, p.between, p.calm)`, `eye.seen(p.between, p.calm)` and `eye.hand(p.camera, p.between, p.calm, thing)`. Shots then stand still and cut in place of gliding, and head and hands no longer move with the walking.

### Mended

- The guide says when to leave `.Whip` out: in a blow that is lifted over the head it crowds the arms before the face. There hips and chest go ahead with keys of their own.
- The sky, high clouds and mirror reflections now blend smoothly over `p.stars` from `0` to `0.25` instead of switching in one step as soon as `stars` rises above `0`. A game with `stars` between `0` and `0.25` looks different; pictures with `stars == 0` or `stars >= 0.25` stay equal to the pixel.
- Walkers, sliding balls, following cameras and rays spend less time among many solids. They skip the exact test for solids beyond the whole trip, keeping the order of the list.
- A mouse click leaves a finger's press alone. With `.touch()` a finger can aim again after the tab was hidden or a mouse button went up unseen. Escape also drops clicks the game has not seen yet.
- A moving camera could tremble while a hit held the game still. Use `eye.seen(hit.between(p))` in place of `eye.seen(p.between)` before `hit.seen`.
- A loop released while the sound device sleeps now ends. `window.orcSound.stats()` counts loops the device could not buffer and sounds still waiting when the game stops as unavailable.
- `orc move` leaves a figure its feet when clips stay from the source file. It named only those that the new clips hold: after a new wave of the hand `orc model` said that it had no feet, `Walk` lost its steps, and nobody looked at how it walks.
- `orc check` and `orc open` say with a `LOOK` when an action waits for a key that doesn't exist, such as `"Spacebar"` or `"Shift"`, and which one was most likely meant. Before, only the person at the keyboard found out, for plays hold actions and not keys.
- `orc make` says what to mend by what is wrong, in the shape, in bones by hand, or in lines and moves; for stretched, squeezed or folded skin at a stiff part it names the `zone` first.
- On the live page, the button for reduced motion could say the old choice for a moment after the system's changed. Now it changes together with the game.
- `orc play --auto --write FILE` says so when the game wasn't won: the play then expects `state = lost` or `playing`.
- `orc publish --one-file` speaks of a surface that was left out only where the game may want it: not of old limestone, and not because of models made of something else.
- The skill said that there is no open landscape: hills are there, only an endless one isn't. It also names now what an agent wants to know while planning: crowds, hits, saves, later loading, cameras, senses, rooms from a seed, the hour of the day, pictures in the display and named scenes. And the guides say that only arms hold something in a gait, and where the button Controls lies.
- Blood's advice names commands that work here (`orc blood map`).
- `orc model` gives no pace for a fall.

## 0.4.0 (2026-12-30)

### Breaks

- `orc make` and `orc move`: whoever stands upright on two legs walks and runs with another trunk. Walking, the chest follows the hips a quarter of a round later; running, the shoulders turn much further than the hips; the head looks ahead. Free arms bend at the elbow, go further back than ahead, and bring the hand in before the body. Who holds something with both hands keeps the shoulders steadier in a run. A model that is made already stays as it is. If you make one again whose `.GoWith` turns chest, hips, neck or arms, look at its walk and run: your `.Turn` adds to these movements now.
- `orc make` and `orc move`: an `.Act` that turns a shoulder blade by `.Turn` is refused with words. Before, that did nothing.
- An exhaustive match on `carve.Do` needs a case for `.Whip(f32)`.
- An exhaustive match on `kit.Form` needs a case for `.Capsule { radius, half }`. The straight part is twice `half` long.

### New

- `orc make`, `orc move` and `orc model` say more about the arms of a figure: a joint that turns over from one moment to the next, a hand turned further than people can, and an arm that swings ahead together with the leg of its side. Which joints are arms stands in the file, in `extras` of its skin beside `feet`; one made before says nothing of its arms until it is made again.
- `orc make` and `orc move`: `.Whip(seconds)` gives a blow in an `.Act` weight with one word: in the key where it is lifted, and `.Whip(0.0)` where it hits. What a hand holds stays where and when its keys say, and the body goes ahead under it: the hips first, then the chest. An arm that holds and carries nothing goes ahead as well, so a blow with the bare hand hits by that much before its key.
- `orc move`: an `.Arm` line may name the joint of the collarbone in the file as `blade`. It then turns with the shoulder, which goes the same way as on a figure that `orc make` makes.
- `orc speed --prices`: measures the GPU cost of each marked shader part (`// part: NAME => REPLACEMENT` ... `// end: NAME`) and the costliest drawn shapes, models, and figures on one frozen steady picture using paired ABBA WebGPU timestamp queries against a whole-vs-whole noise floor. Below-noise numbers are suppressed in both text and `--json`. `orc_draw_stats` now also reports drawn `items` (`name`, slot-0 vertex `buffers`, `instances`, `triangles`) for games using `plain`.
- `orc see --inspect [--json]` and `orc see --debug lights,bounds,solids|all`: opt-in read-only scene inspection (placed camera with ground footprint, rendering flags, drawn things including held items, animated actor bounds, ranked lights with exact shadow-slot assignments, optional `p.debug_solid(s)` / `p.debug_solids(list)` collision solids, and main-view top triangle contributors) plus 3D-projected X-ray debug overlays (capture skipped on ordinary frames and live play). Did you change `game/web.blood` yourself, then add `orc_inspect` from `.orc/upgrade/game/web.blood`.
- `p.words.image(corner, x, y, w, h, file, dim)` and `p.words.icon(corner, x, y, size, color, path)` draw asset images (`.webp`, `.jpg`, `.png` below `assets/`, including inside `--one-file` builds, with `dim` 1.0 full to 0.0 darkened) and safe 100x100 SVG paths in the display. The page reuses DOM elements across frames instead of rebuilding `#words` on every text change, and `orc see` waits for images to decode and reports icons or images that run past the picture's edge. Without these calls old games behave as before.
- `p.label(at, size, color, text)` places world-space labels on fitted dark grounds, nearest first (stable across small camera moves), stacked without overlap, at most ten, dropping behind-camera and off-screen points. `kit.over(i.now, x, y, w, h)` and `kit.over_at(i.now, corner, x, y, w, h)` test deterministically in `step` whether the pointer is over a `.Middle`, `.Top`, or `.Bottom` box (needs `.mouse(.Point).even()`, landscape `width >= height`). Without these calls old games behave as before.
- `Picture.see` opens a round view through solid things marked `opens: true` in front of a point. Their shadows and reflections stay whole.
- Fixed medium now lights at most 864 lines and restores contrast as the picture grows to the screen. High stops drawing extra lines above 1440 and always covers the screen. The automatic pace keeps its steps.
- Solid models and figures with normal maps can skip the surface patterns. A lamp out of reach and the sun behind a solid face take less work. Nothing to change in a game.
- Named scenes for looking, measuring and testing: override `fn scenes() -> Vec<str>` and `fn scene(mut g: Self, name: str)` in `impl kit.Game`, then run `orc see --scene NAME`, `orc speed --scene NAME`, `orc open --scene NAME`, `orc play --auto --scene NAME`, or put `scene NAME` at the top of a `.play` file. `orc check` runs each scene for a second and draws one picture (emitting a `LOOK` if it still matches the start); published pages ignore `?scene=`. A game made before gets it with `orc upgrade`. Did you change `game/web.blood` yourself, then add the export `orc_scene` from `.orc/upgrade/game/web.blood`.
- `p.sweep(actor, joint, base, tip, color, bright)` draws light along a swinging blade from the clip itself. It fades as the blade slows down. `orc check` checks the joint.
- `kit.ways(level, 0.4)` finds a way to one goal for a crowd of walkers. `lead_to` counts once for everybody, `from` gives a direction and `far` a distance on foot. `kit.apart` keeps the walkers apart.
- Hits that are felt: `kit.Impact.new()` gives a hit that stops everything for 2 to 8 steps when a blow lands and shakes the camera, and what is pressed meanwhile counts afterwards. `g.hit.lands(1.0)`, `let .Some(i) = g.hit.step(i) else { return }` and `p.camera = g.hit.seen(eye, mut p)`.
- `actor.act("Slam", g.since)`: a clip that is played once and follows the game's own count of steps, with `pace`. `orc check` knows the clip's name.
- `orc see --compare BASELINE.png [--diff-out DIFF.png] [--threshold N]` and `orc check --compare-shots DIR [--threshold N]` compare rendered screenshots against immutable PNG baselines (validating headers and dimensions before decode, rejecting path/symlink aliases and filename collisions, reporting unrounded changed-pixel fraction and max channel delta, and optionally writing amplified visual diff PNGs).
- Live performance and memory diagnostics in the browser: `window.orcStats()` returns a detached snapshot (`fps`, `between`, `work`, `stepMs`, `drawMs`, `passes`, `draws`, `instances`, `triangles`, `lights`, and live GPU/WASM/pending `memory` plus header-estimated `heaviestModels` for loaded `.glb` files) with zero extra WASM calls on ordinary frames, and `?stats` displays a non-interactive top-right overlay updated at most every 250 ms.
- **Controls on the live page.** Use a standard gamepad, change the keys and buttons, enlarge the words, give them a dark backing or reduce motion. Reduce motion starts as the player's system has it: `kit.Impact` then stops shaking, and `p.calm` tells a game's own `draw`. A game made before gets it with `orc upgrade`; did you change `game/web.blood` yourself, then add `orc_calm` from `.orc/upgrade/game/web.blood`. The browser remembers these choices for each game. Written plays still use action names.
- **A save is tried in `orc play`.** The second run writes it, and new games try it whole and damaged. A trap names the change. LOOK if reading and writing again changes it.
- **A game can save and go on.** `.saves("three-moons", 1)` in `about`, and `fn save(g: Self, mut s: kit.Save)` and `fn load(mut g: Self, s: kit.Saved) -> bool` in `impl kit.Game for Play`: values with names, `s.count("level", 3)`, read back with their limits, `s.count("level", 1, 9) ?? 1`. The page keeps them in the player's browser. A save that is broken, too new or stops the game is put aside, and the game begins. Plays and all of `orc` begin without one. A game without them is as before. `engine/kit/README.md`, "Saves". `orc upgrade` brings the two new exports; did you change `game/web.blood` yourself, then add `orc_save` and `orc_load` from `.orc/upgrade/game/web.blood`.
- Audio mixer channels (`.channel("name", .Music | .Dialogue | .Ambient)` in `about()`, default `.Sfx`), per-step channel loudness (`s.mix(channel, loud)`, `0.0..1.0`, defaulting to `1.0` when omitted), dialogue eviction protection at the 24-voice cap, and automatic ducking of `music` and `ambient` while audible dialogue plays — mirrored identically in live playback and `orc see --film --sound`. Games without channels sound as before.
- `kit.Actor` places feet on steps and ramps with `ground` and `slope`. `reach` and `reach_on` bring a hand to a place or a tool, `bend` guides the elbow and `stop_reach` lets go.
- `kit.Actor`: `actor.shape(name, weight)` and `actor.clear_shape(name)` drive `.glb` morph targets deterministically from `step` (interpolated between steps, up to 64 active targets, 8 strongest drawn per mesh, finite weights checked in `Actor.odd()`, unknown names reported with what the file has). `actor.passes_on(joint, clip, long, seconds)` checks timestamp crossings on limb layers (`play_on` / `play_on_once`), and `actor.done_once(clip, long)` / `actor.done_on_once(joint, clip, long)` check whether a one-shot clip has reached `long` seconds. `orc check --quick` validates plain-text shape, `passes_on`, `done_once`, and `done_on_once` names against `.glb` figures.
- When the picture itself needs more texture memory than the budget, the largest textures lose detail first. If the graphics card runs out of memory before the first picture at the default level, the page tries once at low. Choosing a level rules out a restart, as does starting play.
- `hero.step_on` and `kit.slide_on` move among solids and over static triangles or a heightfield together.
- `kit.heightfield` gives ground height, surface normals and hits from a grid of heights. A ray looks only at the cells below its way, so a long look over a large field costs little.
- `kit.mesh_collider(mesh, surface)` searches a tree of boxes for the first triangle a ray or a flying ball hits.
- Shared `kit` helpers: `kit.soft(from, to, x)` smooth step, `Ray.at_height(y)` horizontal-plane ray intersection, `Words.key(corner, x, y, size, name)` centered HUD key cap, and `Sea.foam` (`0.0` to `2.0`, default `1.0`) for controlling shore foam on brooks, ponds, and surf. Without setting `Sea.foam`, existing pictures stay the same.
- `solid.of(kit.Surface { tag: 1, grip: 0.1 })` changes the grip under a walker. Rays and swept balls report `hit.surface` with the tag, grip and bounce for game rules.
- `kit.capsule(at, radius, height)` gives a solid with round ends that can face any way.
- Walkers follow the wall in a corridor that climbs and leans, and can walk along a low ceiling on a rising floor.
- `kit.ramp(from, to, wide, thick)`: a block to walk up, whose top goes from one place to the other. And any solid can be tilted, `solid.turned(turn)`: rays, `first_ball`, `touches`, `bounds`, the walker, the camera and `p.solid` go by it. Solids without a turn are reckoned as before, to the last digit. `kit/README.md`, "Tilted ground".
- Model and figure textures make room on the graphics card when over budget, while a game loads as well. Returning to a room restores them from the same files. If such a file can't be loaded then, its small copy stays, the game goes on, and it is tried again later. No game changes needed.
- `orc publish` shows how much loads before the first picture beside the size of the whole folder. The 30 MB warning follows the first picture. For models and figures of 10 MB or more together that the first picture can do without, `orc check` suggests a list for `.later`.
- `.later(["cave.glb", "troll.glb"])` in `about`: these models and figures load while one plays, and the game begins without them. Is one needed before it is here, the game stands still for it and goes on where it was, never with a hole in the picture. Plays and `orc see` come out as before. Without it a game waits for all its files, as before. Did you change `game/web.blood` yourself, then add the export `orc_waits` from `.orc/upgrade/game/web.blood`.
- What the camera can't see is no longer painted, neither in the picture nor in the mirror of a wet floor, and what is too far away to throw a shadow into the sun's shadow maps isn't drawn into them. Figures are tested in their pose, except those with morph targets. Things behind the camera still light and throw shadows, and pictures look as before. Nothing to change in `game/`. `orc see` says how many things were in sight; with `--json` it is `drawn.things`.
- `orc see` reports GPU and WASM memory weight (`drawn.memory` in `--json`: `textureBytes`, `screenBytes` for render targets and shadow maps, `bufferBytes`, `wasmBytes`, `peakWaitingBytes` for the largest command-stream hand-over, and header-estimated `heaviestModels` for loaded `.glb` files), `orc check` emits a `LOOK` hint when estimated model weight exceeds initial GPU thresholds on any quality level, and `docs/looks.md` notes the unpacked GPU cost of 1024 and 2048 pictures.
- `orc make` and `orc move` say when the clang of this computer has a known fault, and which version mends it.
- [A hammer in both hands](carve/example/warrior.md) shows how one hand slides down the shaft as a figure strikes and both let go as it falls.
- More figures made of formulas, with the game that moves them, in [carve/example](carve/example/README.md): a dock crane, a snake and a cat. And a practice yard in `kit/example/yard`, with a crowd that finds its way, hits that are felt and named scenes.
- `game/web.blood` has seven exports more: `orc_scene`, `orc_spare`, `orc_waits`, `orc_calm`, `orc_inspect`, `orc_save` and `orc_load`. `orc upgrade` brings them. Did you change that file yourself, then take them over from `.orc/upgrade/game/web.blood`; without them the game runs as before.

### Mended

- `orc make` and `orc move`: a hand that holds something turns its arm the same way walking, running, at rest and in an `.Act`. Before, that hung on how the arm hung or swung just then, and the hand slipped off while one faded into the other. A `.Turn` of the upper arm or forearm before its `.Hold`, once needed against that, changes nothing any more.
- `orc make` and `orc move`: when a hand is turned about the length of its forearm, the forearm takes half of it, and the skin at the wrist is no longer wrung alone. The hand lies as before.
- `orc make` and `orc move`: an arm whose elbow was bent backward, or that was turned over, no longer flips within one moment when its hand takes hold or lets go in an `.Act`.
- `orc make` and `orc move`: a shoulder that goes along with its hand moves round the inner end of its collarbone and as far as that is long, no longer straight and by the length of the arm.
- Smooth metal no longer picks up a second blue tint from the sky. So in a game made before, gold looks warmer and a bright blade darker: look at your metal after `orc upgrade`. A joint stretching the skin across a fold could make white specks there.
- Plain-language out-of-memory errors in the browser and tools: WASM memory exhaustion (trap code 7 at 512 MB or above, failed `blood_alloc`, worker OOM, or JS buffer allocation failure) and WebGPU `GPUOutOfMemoryError` (deduplicated after the first error) show a clear player message with a clickable link to reopen in lower quality (preserving `seed` and other query parameters) or advice to close other tabs on `low`, while `orc play`, `orc see`, and `orc check` report live memory bytes and the heaviest loaded `.glb` model. `device.lost` keeps its base wording and adds the lower-quality suggestion only when live GPU bytes are at or above the level threshold.
- Figures respect `MASK` and light the back of a `doubleSided` material from its own side.
- Figures now show glass (`BLEND`) in the same pass as panes on models.
- On models, `MASK` cuts holes in the surface and its shadow at the file’s alpha cutoff.
- A model material with `doubleSided: true` shows both sides, in the picture and in the mirror.
- Glass panes on models are painted from far to near as the camera turns, even when the nearer one came first in the picture.
- A line that breaks off for a moment cost a game that file, and often the game: now a file is asked for twice more, after one and after three seconds. What the host says isn't there is asked for once, as before.
- After loading, up to four workers kept the memory they had needed for the largest pictures, 60 MB each and more, for as long as the page was open. Now they end after ten seconds without work.
- A game's sound files that nobody preloads were fetched all at once and took a slow line from its models. Now they come one after the other, and one that is played before its turn comes at once.
- A thing with a `size` below 0 and a mesh that doesn't stand round its middle could lose the shadow that a lamp with `casts: true` throws of it.
- `orc doctor` now lists `orc move` among the commands that need clang 16 or newer.
- `orc check` stops a game that takes longer than 15 seconds to return from `orc_about` and names the call that took too long.
- If a figure seems to face away from +z, `orc move` now suggests checking the source model before exporting it again. Turning the actor only changes playback.
- `orc check` holds the names in `stride`, `point` and `stop_point` against the figure's file, too. `stride("walk", ..)` for a clip called `Walk` was only told when the game stopped there.
- For stretched or squeezed skin, `orc move` now suggests turning the joint less or adjusting the source model's skin weights.
- When a gait is too fast or too slow, `orc move` now suggests checking the source model's units before changing the speed.
- `orc move` reads nodes that are placed with a matrix, as some programs write them, and writes them as place, turn and size. Only a slanted one is refused.
- `orc move`: a clip that is replaced takes its numbers out of the file. Before, the file grew with every run over a clip of the same name.
- `orc move`: a `blade` that isn't the joint its leg hangs on, or that hangs on no joint of the back, is refused with the names of both. Before, the leg moved oddly.
- `orc move`: legs whose hips lie in one place, as a spider's may, count as pairs of their own by where their feet stand. Before, they all stepped at once.
- When there are more than eight clips, `orc move` shows new and replaced clips first. The order in the file stays the same.
- On Windows the program built by `orc make` no longer gets the user's name, home or search path. It uses its own folder for temporary files. On all systems it no longer gets Node's coverage folder.
- `orc model` and `orc make` draw a figure without feet, such as a bird, so high on the sheet of its clips that nothing of it vanishes in the ground, and say by how much: `raised` in `--json`.
- The sea, and what a wet floor mirrors, threw their pixels away before they were done. Some versions of Safari can make bright dots of any colour of that on an iPhone or a Mac. Now they do it last. Nothing to change in `game/`; in shaders of your own, too, `discard` belongs behind the last loop.
- `orc make` and `orc move`: in an `.Act`, the shoulder blade of a front leg goes up with a paw that is lifted, as it does in a walk. Before, it only slid ahead and back. A model that is made already stays as it is.
- `orc make`: on a figure that stands upright, skin on the inside of one leg, such as a knee guard, no longer goes partly with the other leg where nothing is between the two. Before, it was drawn into a ridge when the knees were far apart. A robe or the seat of trousers still goes with both. A model that is made already stays as it is.
- `docs/models.md` says what ends a `.Leap`: the first key without it. And in which order a `.Turn` with more than one number goes: about z, then y, then x.
- Guides (`kit/README.md`, `cli/CONTRACT.md`, `skills/orc-blood/`): document built-in half-res SSAO, dynamic internal resolution scaling (capped at up to `432p`–`1760p` on live `medium` pages), swept-sphere continuous collision detection (CCD), `Actor.passes` animation-event moments, lamp shadows/priority and joint attachments, `orc speed`, `orc check --save-shots` / `.play` `see` checkpoints, `orc publish --one-file` per-asset breakdown, `window.orcSound.stats()`, and `window.orcTook`.
- A game whose models have very heavy shapes could still end with a trap while it loaded: only decoded pictures were counted, and the shapes waited in its memory for the first picture. Now everything that waits counts, and it goes to the graphics card from 24 MB on instead of 96. With many large pictures a game needs about half as much memory while it loads. A game has it once this `orc` publishes it again.
- `orc upgrade` left the old `package.lock` in a game that has no record of it (begun before 0.1.0, or with a record made by hand), and then blamed the network. Now it changes a list that nobody touched. One that was changed in the game still stays, and `orc` says what to do with it.

## 0.3.0 (2026-12-29)

### Breaks

- **Blood 0.0.26 instead of 0.0.23.** Run `orc doctor --install` once, then `orc upgrade --yes` in the game's folder: it changes `workspace.blood` and `package.lock` by itself. Most games need nothing else. In `game/`, change only what is there of these:
  - `std.bytes.Writer` is gone. Use a `Vec<u8>`: `Vec.new<u8>()` instead of `std.bytes.Writer.new()`, `.push(v)` instead of `.push_u8(v)`, and leave `.into_vec()` out.
  - `{ FULL }` in a pattern was compared with a `const FULL` of that name. Now it is a new name that takes any value, and with `is` nothing tells you. Write `{ FULL: FULL }`. Patterns such as `.Some(FULL)` and `{ left: FULL }` compare as before.
  - `impl<T> Trait for Thing` where `Thing` has no `T` is refused. Leave the `<T>` out.
  - `.sin()` and `.cos()` of an `f32` are more exact: about one value in six is another one in its last digit. If a play in `plays/` ends differently for it, play it again with `orc play` and write down what is true now.

### New

- `orc make`: a shape with `fn figure` says where the lines through its body run (`.Back`, `.Neck`, `.Leg`, `.Arm`, `.Follow`, `.Swim`, `.Stiff`) and gets a skeleton, skin weights, and movements with feet that stay on their prints — walk and trot (run on two legs, and on six or more) on two, four, six, or eight legs, gallop on four legs, and `.Swim` waves for snakes, fish, and beating wings, with the `stride` line told also for figures without feet. `docs/models.md`, "A figure that walks" and "More legs, a gallop, and none at all".
- `orc make`: `.Act` (at most 30 seconds) for blows, leaps, coils, falls, and machines as poses in time (`.Turn`, `.Curl` on `.Follow`, `.Swim`, or `.Stiff` lines, `.Put`, `.Hold`, `.Free`, `.Elbow`, `.Late`, `.Body`, `.Crouch`, `.Sit`, `.Leap`, `.Lean`, `.Stand`, with `comes: .Soft`, `.Hard`, `.Over`, `.Even`, `.Through`, and shoulders that follow a held hand), `.Rest` for standing and breathing, `.GoWith` and `.RestWith` for carried weapons or folded parts (`.Swing` lets them heave in step), and `.Follow` for tails, ears, chains, and ropes that swing after. `docs/models.md`, "Blows, leaps, and things that open".
- `orc move NAME --onto FILE.glb`: puts movements written with `impl carve.Moves` (`figure` with `joints: [..]` in place of `points`, optional `blade` for four-legged shoulder blades, `.Swim` lines of two or more non-upright joints, plus `clips` and `pose`) onto an existing `.glb` with a skeleton, writes a new `assets/NAME.glb` without touching `FILE.glb`, keeps existing clips (replacing any of the same name and saying so), keeps `asset` copyright, author and licence fields (`copyright`, `extras`, `extensions`), refuses skeletons stretched unevenly above their joints, tells the `stride` line also for figures with no feet, and checks the result with `orc model`. `docs/models.md`, "A file with a skeleton of its own: orc move".
- `orc make` and `orc model` say in words what is wrong with how a figure moves, with the clip, the joint, the second, and how much: a foot or hand that slides or slips, a foot that hangs or goes into the ground, skin that is stretched, squeezed, folded, or too coarse, a jump or jolt where a round begins anew, or a clip whose speed is not the one its feet go. Each is a `LOOK` hint and changes no verdict. `orc model` reads the feet that `orc make` names instead of guessing, and says nothing of feet for a snake or machine.
- `kit.Actor`: `actor.stride(clip, rate, round, lands)` keeps steps matched to the ground covered, stays in step while fading between clips (such as Walk and Run), and keeps low soles on their prints through turns (`orc make` and `orc move` print the exact call; for any other figure `orc model` tells its three numbers). `actor.point(joint, tip, place)` and `actor.stop_point(joint)` point a limb at a place in the world and let go.
- `orc sound` and `orc check` emit a `LOOK` hint when a game preloads more than 8 cues or more than 10 MB of sound files behind the loading page.
- One expression can hold some 500 calls in a chain, as in `kit.about(..).model(..).model(..)`. Before, Blood refused it from about 190 on.

### Mended

- A game made for another Blood than this orc's: `orc check`, `orc see` and the others say so and name `orc upgrade`. Before, they spoke of the network. And an `orc upgrade` that goes back because the game doesn't pass with the new Blood says what is wrong and what to change.

## 0.2.2 (2026-12-29)

### New

- `orc see` says how many lights a picture had, how many the level had room for, and whether any with `priority: true` were left out; with `--json` it is `drawn.lights`. A game made before gets it with `orc upgrade`. Did you change `game/web.blood` yourself, then add the export `orc_draw_stats` from `.orc/upgrade/game/web.blood`.

## 0.2.1 (2026-12-29)

### Mended

- `orc new` now allows a folder that holds only what `npx skills add` puts there (`skills-lock.json` and the agent's skill folder), while still refusing folders with any other files.

## 0.2.0 (2026-12-29)

With contributions from [dnh33](https://github.com/dnh33) ([#2](https://github.com/TheOrcDev/orc-blood/pull/2), [#3](https://github.com/TheOrcDev/orc-blood/pull/3)) and [BriyanPatel](https://github.com/BriyanPatel) ([#4](https://github.com/TheOrcDev/orc-blood/pull/4)).

### New

- `About.add_models(["a.glb", "b.glb"])` adds several models in one call in order, without deep fluent chaining.
- `orc publish --one-file` now reports per-asset raw, compressed, and embedded sizes, compression (`gzip` or `none`), and observed usage (`startup`, `replay`, `both`, or `unknown`) in both `--json` (`assets` and `summary`) and text output, while keeping unrequested user assets embedded for safety.
- `orc model --measure FILE.glb FILE.glb` only measures, many models at once and in a moment, without the engine and without a browser. It says that nobody has seen them.
- `orc see` names words that run out of the box they begin in, or out of the picture, and by how much. It measures them where they are drawn, with the real letters.
- Lamps can throw shadows: `casts: true` on a `kit.Lamp`, and `clear` for what is too near to it to throw one. A lamp with `casts: true` has priority by itself so decorative glow can't push it out. Without it a lamp lights as before.
- A wet floor that mirrors what stands on it, with puddles: `p.wet = .Some(kit.Wet { level: 0.0, much: 0.4 })`. On the low level it mirrors only the sky.
- Beams of sunlight or moonlight in dusty air: `p.beams = .Some(kit.Beams { much: 0.15, reach: 18.0 })`.
- `orc make NAME` makes a model out of a shape written as formulas, `models/NAME.blood`: triangles, baked pictures, joints and movements. It needs clang 16 or newer, and no other program. `docs/models.md` is its guide; `docs/looks.md` says when to take it and when `sculpt.mjs`. It runs what lies in `models/` as programs, without rights to files, programs or the network: still not in a game that you don't trust. It writes only over its own models.
- Models of `orc make` weigh about half of what the same pictures weigh as plain JPEGs: they are written in passes from coarse to fine, with codes made for each, and the shape in fewer bytes.
- `docs/looks.md` has the numbers of a closed hall by night.
- `orc publish` packs the game and its models, and the page unpacks them: a smaller download from any host, without settings. What is packed and can't be opened again, or is over 512 MB then, keeps a game from being published: nobody could say whether something private is in it.
- `orc speed` measures how many pictures a second this computer's own graphics card draws and how much of the processor the game takes (on a Mac, leaving out what other programs disturbed). Loads the real card fully: ask the person first, and never run it on a stranger's game.
- `orc see --film --sound` mixes synchronized game audio offline at 48 kHz stereo (Opus track) directly on the deterministic replay clock, with optional `--sound-events FILE` JSON output. Without `--sound`, `--film` stays single-track and silent.
- `priority: true` on a `kit.Lamp`: things that glow can't push it out of the lights that a level has room for, four on low. `lights: false` on a `kit.Thing` or a `kit.Actor`: it glows and blooms and lights nothing, so it takes no lamp's place. Without them every picture is as before.
- Sparks, flashes and lines of light that stay at a figure's joint while it walks, turns and swings its arm: `p.sprite_on(g.man, "hand.R", sprite)` for a muzzle flash, `p.line_on(g.man, "hand.R", barrel, to, width, color, bright)` for a tracer or a laser, `p.tether(from, to, ..)` between two ends with `kit.at_joint(..)`, and `p.lamp_held(..)` for a light that turns with the hand. `orc check` knows their joint names.
- Baked interior reflection maps for smooth metal and glass: `.reflection("hall.jpg")` in `about` (2:1 PNG or JPEG below `assets/`) and `p.reflect = .Some(kit.Reflect { map: 0, mix: 1.0, bright: 1.0, yaw: 0.0 })` in `draw`. Without `p.reflect`, mirrors show the sky as before.
- Depth-tested in-world text surfaces for cockpit readouts and control panels: `p.sign(kit.Sign { at, turn, wide, high, size, color, back, glow, text })`, using a deterministic built-in monospaced SDF font with tabular digit widths. Games without `p.sign` are unchanged.
- `orc check --tests` looks only at types, rules and the game's own unit tests, without a picture and without the plays: for tuning a game's numbers.
- Kept `.play` scripts may add `see [LABEL]` or `see at TIME [LABEL]` render checkpoints: `orc check` renders those moments in the same headless WebGPU browser, checks shader/GPU/blank-frame errors with an exact `orc see` repro command, and with `--save-shots` saves PNGs under `.orc/check/`. Plays without `see` behave identically.
- `.mouse(.Point).even()`: `point_x` has the same measure as `point_y`, and `camera.ray_through(i.now.point_x, i.now.point_y, 1.0)` goes exactly through the arrow in a window of any shape. Without `.even()` everything is as before.
- `.touch()`: a game that can be played with one finger says so. A phone then begins it without the notice about a keyboard, and a tap with `.mouse(.Point)` counts where it lands. More fingers than one are passed over. Tried in a browser that plays a phone, and on no real phone yet. Without `.touch()` everything is as before.
- `.modifiers()`: opts a game into receiving bound `Control*` or `Alt*` keys (and bound keys held with them) in the browser while keeping unbound shortcuts and `Meta*` browser-owned. Without `.modifiers()` everything is as before, and `orc check` and `orc open` now emit `LOOK` hints when a game binds `Control*`, `Alt*` or `Meta*` or pairs `Control*` with `KeyW`/`KeyT`/`KeyN`.
- `.font("NAME.ttf")`: letters of the game's own for its words, from a .ttf in `assets/`, with a line in CREDITS.md as for every file. Without `.font(..)` everything is as before.
- `p.words.width(5.0, "text")` tells how wide a text comes out, so that a box can be made to fit it: `p.words.width(5.0, says) ?? 60.0`. Before, games could only guess, and words ran out of their boxes.
- `shaded: false` on a `kit.Thing`: the shadows of others don't fall on it. For a sea of clouds below the game, which looked like snow with the sharp shadows of what floats above it. Without it everything is as before.
- `docs/looks.md` shows how an opponent of stone or metal is made that moves, a golem, a statue or a robot: stiff parts that hang on each other, sculpted with Node alone. `AGENTS.md` of a game, `orc model --help` and the kit's README lead there. It says plainly that people and animals can't be made this way.
- `.preload("NAME")` in `about`: loads and decodes named sounds behind the loading page before the game begins, so critical cues play on the step requested instead of dropping when decoded late. Without `.preload(..)` everything is as before.

### Mended

- Sounds dropped as late, unavailable, overwritten while loading or cleared when the tab hides are now counted on `window.orcSound.stats()` instead of disappearing in silence, and a hidden tab clears pending late cues so stale speech never plays after returning.

- Declaring more than 24 actions in `about()` now reports the count, the 24-action limit, and action #25 by name in `orc check` and `orc play` (and names duplicate or invalid action names), instead of trapping inside `orc_about` with a generic assert failure.
- `orc check` now gives a targeted split-chain hint when a long `kit.about(..).model(..)` chain hits Blood's `nesting exceeds maximum resolve depth` limit, and `docs/blood.md` and `kit/README.md` document the split-chain pattern.
- `orc publish --one-file` tells of the engine's surfaces that it leaves out only where the game may want one.
- `CREDITS.md` of both starters says that "nothing by others" is about the game's own files, and Sun Court's says which ten models have pictures in them.
- Without JavaScript a game's page says what is missing. Before, it stayed black.
- "Click to begin" is true in a game that looks with the mouse: the first click takes the mouse and, where the action `begin` has `Mouse0` among its keys, also begins. Before, it took a second click. After Escape a click only takes the mouse back, as before, and so does the first one in every other game.
- Two buttons of the mouse at once: each one is held for as long as it is down, in any order. Before, the second one was lost, and the first one could stay held after both were up. What was held also ends when the page gives the mouse back or its tab is hidden.
- A game with many large pictures could end with a trap while it loaded, most of all on `high`: all of them waited in the game's memory for the first picture. Now the page hands them to the graphics card on the way. `orc play` and `orc check`, which have no card, let them go.
- `orc upgrade` says, where it finds nothing to do, that a newer orc may be out and how to get it.
- `orc play --auto --write` also keeps `wait` lines that you put behind the end of the play, and what you expect after them, and it looks at the file before it builds the game.
- `orc check` writes the numbers of a failed unit test as one writes them, 1.5 and 999 instead of 1.50000000e+00 and 9.99000000e+02.
- `orc check`, `orc play` and `orc publish` give loading a game's files 60 seconds of its own and say so when that isn't enough, with the file it was at. Until now it counted as a part of the first step, so that large models on a busy computer were called a loop that never ends after 15 seconds. A step still has its 15 seconds.
- With `sun_color` 0x000000, as in a closed room, the sun's shadows are no longer drawn and looked up for nothing.
- Water isn't worked out any more for the pixels where something stands before it. A game with a sea looks the same and leaves the graphics card more room.
- `orc check` shows mistakes of form first, and says when names that are missing elsewhere may only follow from them: one wrong bracket could stand in the middle of thirty other messages.
- A model with a normal picture could show bright and black blotches where a lamp only grazed it: there its own shape decides now, as it does for the relief of a stuff.
- `AGENTS.md` of a game says that files are read one at a time, because many agents' tools cut a long output off, and a file above 30 KB in parts.
- `docs/blood.md` and `kit/README.md` show how a small helper for an own shape is written: as a `fn` beside it, because a closure kept in a `let` cannot use the local values of the function around it.
- `AGENTS.md` of a game says how a failed unit test shows its values, and what to tell a person about a game that looks with the mouse: click the picture first, and Escape gives the mouse back.
- `docs/looks.md` says when words need a dark box behind them: over anything bright or busy. Before, it told games to use none at all, and white words on clouds could hardly be read.
- `engine/art/sculpt.mjs` names the bounds of a model as they are in the file. Before, they missed the rounded corners by a few hundredths of a millimetre, and a material's name with letters such as ö put the data off the step of four bytes that glTF asks for. Shapes and pictures stay the same.
- `kit/README.md` says how many own shapes a game may have (hundreds), and that an empty one does no harm.

## 0.1.1 (2026-12-28)

**Still an early version: experimental, not stable yet, and its graphics are still growing.**

This version is about looks, and `orc` now also runs on Windows. We made a game of our own look better, and what we learned from it is in the engine now. Nothing in `game/` has to be changed. What is made of `.Limestone` or `.Leaves` looks different by itself, see Mended, which also names the way back. Leaves, mist, old stone and fuller colours come only when a game asks for them.

What we have not tried is the same as for 0.1.0 below, with two differences: the normal map seen from very near is mended, and Windows is tried on one computer. We ourselves still test on Linux. Many leaves and baked models cost more to draw, and how fast that is on ordinary computers we don't know either.

### New
- Pictures of surfaces that the engine brings along: `.Limestone` and `.Leaves`. A game asks for them as for every stuff, `p.of(.Limestone)` after `p.box(..)`, and has no file to load. `seed: 1` and so on in a `kit.Thing` lets equal things look different.
- Low mist: `p.mist` (0 none, 1 so thick that one sees about 10 m at its level), `p.mist_level` (the height at which it lies, in metres) and `p.mist_high` (so many metres higher about a third is left). None unless a game asks.
- Colours in the corners of own shapes: `m.painted(at, normal, kit.rgb(0x4F7233).light())` instead of `m.corner(at, normal)`, times the thing's `color`.
- Hedges, bushes, treetops, ivy and grass out of real leaves: `kit.leaves_on(body, kit.Leaf { .. }, 7)`, `kit.ivy_along` and `kit.tuft` make shapes for `meshes`. Draw them with `stuff: .Leaves, thin: true`, and the sun shines through.
- Limestone that has stood outside for long: `old: true` in a `kit.Thing`, or `p.old()` after `p.of(.Limestone)`. Rain streaks, lichen, dirt in its corners and moss on what looks up.
- Darker darks and fuller colours: `p.vivid = 1.0` in `draw`. 0, exactly as before, unless a game asks. Shade gets darker and bluer with it, dark skin and dark wood nearly black: so raise `p.shade` by about 0.1 and take a less blue `p.sky`, and look at your darkest scene with `orc see`.
- Every game brings the sculptor along: `engine/art/sculpt.mjs` makes models from formulas and bakes colour, relief, roughness, metal and dirt into one `.glb`, with Node only and in seconds. `node engine/art/milestone.mjs` in a game's folder is a whole example. Nothing in a game changes by itself.
- A guide to looks, `engine/docs/looks.md`: what gives a beginner's work away, how large and how rich things should be, how to sculpt and bake them, numbers for light and air, and how to look and mend. `AGENTS.md` of a game leads to it.
- `orc` runs on Windows 10 and 11 (x86-64), with the same commands. It is tried on one computer with Windows 11, where Slipstream has also been played in Brave. Its tools lie in `%LOCALAPPDATA%\orc-blood`.
- A new game has a `.gitattributes`, so that Git on Windows leaves every file as it is. A folder that has one already counts as not empty for `orc new`. In an older game that is also worked on with Windows, write the two lines `* text=auto eol=lf` and `/engine/** -text` into that file.
- What Blood keeps of its builds stays below 5 GB, or what `ORC_CACHE_GB` or `~/.config/orc-blood/cache-gb` says: after a build, `orc` removes what belongs to deleted folders and then what was not used for longest. `orc doctor` says how much it is, and `orc doctor --clean` clears it. What 0.1.0 has left there counts only from the next build of its game on, and what belongs to games you have deleted since stays. To be rid of that, delete the folder `cache` in `~/.local/share/orc-blood` once, while no `orc` runs: the next build of each game makes its part anew and takes longer. On Windows this is untried.

### Mended
- `orc doctor` notices when a computer has no Git, and says how to get it. Until now it passed, and the first build then blamed the network.
- `AGENTS.md` of a game says how a win is recorded with `auto()`, and what to tell a person who has never used a terminal. The agent also tells them what `orc check` did not check, above all when the unit tests could not run.
- `orc doctor --install` names no percentage when the server doesn't say how much is coming, and says how much room the tools take on the disk.
- `orc check` says it when Git changed the ends of the lines in `engine/`, once for all files, and no longer calls each of them changed by hand.
- `orc publish` also finds the folder of somebody whose name has letters beyond a to z.
- `orc new` takes a `.GITIGNORE` in capitals for what it is on Windows and most Macs, the same file as `.gitignore`, and doesn't write over it.
- The relief of a model's pictures no longer drops out in whole triangles when one looks at it from very near.
- `.Limestone` and `.Leaves` look like real stone and real leaves instead of a worked-out pattern. You see it in every game that uses them, also on a model or a figure whose material has such a name (`limestone`, `sandstone`, `leaves`, `hedge` and so on) and no pictures of its own. Nothing has to be changed. For the old look: `p.pictured = false` in `draw`, which brings the patterns back for the whole picture.

## 0.1.0 (2026-12-27)

**Early version. ORC BLOOD is experimental and not stable yet, and its graphics are still growing.** Not stable means: things may change from one version to the next, also how the same game looks. This file then says what changed, and `orc upgrade` brings a game along.

This is the first version. With it a coding agent can make a small 3D game, and you play it in your browser.

What we have not tried, and what is rough:
- **The whole way on a Mac**, from the clone to the open game as README.md describes it. Parts of it ran before this version on a single Mac, with an M4: `orc doctor`, the tests, and both games. We work and test on Linux. Windows isn't supported.
- **Firefox.** All our tests run in Chromium. In Safari 26.5 on a Mac, Slipstream has been played, with picture and sound as they should be; more than that is not tried there. Games need WebGPU, and a current Chrome or Edge is the safest choice.
- **Phones and tablets.** There is no touch control, so the two games can't be played there, and no gamepad either.
- **Speed** on ordinary computers. The tests draw in software, and that says nothing about it.
- **How good a game becomes** when an agent works alone from one sentence. That is not shown yet, so look at it, play it, and say what should be different.
- **A model with a normal map, seen from very near.** At about a metre, for some models already at two, whole triangles can lose their relief. That is not mended in this version.

### New
- The kit that games are made of: models, figures that move by the clips in their file, light and shadows, sounds and music, words and bars on the screen, walking and jumping, simple solids, a camera that follows. `kit/README.md` shows it with a whole small game.
- The command `orc`, which begins a game, checks it, plays it, takes pictures of it, measures its sounds and models, and makes the finished folder. `orc help` names everything.
- Two games to play and to build on: `space` (Slipstream) and `arena` (Sun Court).
- For agents: a skill in `skills/orc-blood/`, `llms.txt`, a guide to the language, and an `AGENTS.md` in every new game.
- The engine has a version. `orc --version` and `orc doctor` say it, `orc new` writes it into the game, and `orc check` says how the engine in a game stands to this one.
- `orc upgrade` brings a newer engine into a game. It shows first what would change, runs `orc check` afterwards, and goes back if that fails.

### Breaks
Only for a game begun before the engine had a version (`orc check` says "from before 0.1.0"). `orc upgrade` works for it too. Its `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` stay as they are when they differ, because nobody can say who changed them: the new text lies in `.orc/upgrade/`.
- `step` takes a third thing, what is to be heard. In `game/game.blood`, in `impl kit.Game for Play`, it was `fn step(mut g: Self, i: kit.Input)` and is `fn step(mut g: Self, i: kit.Input, mut s: kit.Sound)`. A game without sounds leaves `s` alone.
- The folder `assets/engine/` belongs to the engine. A game could have files of its own in it, and now `orc check` refuses that and nothing in it is loaded. Give the folder another name, and change that name wherever `game/` asks for the files.
- `orc play` and `orc check` also notice a missing file that only the very last picture of a play asks for. A play that passed before can fail for that: put the file there, or take its name out of the game.
