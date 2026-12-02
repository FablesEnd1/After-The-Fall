# After the Fall

A fully 3D, third-person open-world survival game that runs in a desktop browser (Three.js / WebGL).

Six months after the collapse, you wake up near **Haven**, a small survivor camp. Gather, craft, build a
base, survive the nights and the infected, and work through a ten-quest storyline that ends with
repairing the radio tower on the northern mountain.

## Running

The game uses ES modules, so it must be served over HTTP (opening `index.html` from disk won't work):

```bash
cd after-the-fall
python3 -m http.server 8000
# then open http://localhost:8000
```

Any static file server works. Three.js is vendored in `vendor/` so no internet connection is needed.

## Controls

| Input | Action |
|---|---|
| Mouse | Look around (click the game to capture the mouse) |
| W A S D | Move · Shift sprint · Space jump/swim up · C or Ctrl crouch · Z walk toggle |
| Left mouse | Attack (hold and release for a heavy attack), chop, mine, eat, cast a fishing line, place a structure |
| Right mouse | Block with melee (time it to parry) · aim ranged weapons (the rifle zooms) |
| Q | Dodge roll |
| E | Interact: pick up, open doors and containers, talk, drink or fill bottles at water |
| 1–8 / wheel | Hotbar |
| F | Quick heal |
| B | Build mode (needs the Building Hammer selected) · R rotate · G snapping · X demolish |
| Tab/I, O, K, J, M | Inventory, crafting, skills, journal, map |
| Vehicles | E to inspect or drive · W/S throttle · A/D steer · Space handbrake · H horn · E exit |
| V | Camera distance · F3 frame time · F5 quick save · Esc pause |

## Features

**World & art**
- 2 km × 2 km procedural world streamed in 64 m chunks, with three terrain detail levels, vegetation LOD rings, time-sliced loading and frustum culling.
- Per-pixel splat-blended terrain: painted, tileable grass, dirt, rock, sand and snow textures, blended by slope, height and noise, with triplanar rock on cliffs.
- Leaf-card trees (oak, birch, pine, dead) with bark textures, soft canopy lighting and wind. Textured grass cards are tinted to match the ground, and ivy grows on abandoned houses.
- Post-processing: HDR with MSAA, bloom, ACES tone mapping, colour grading, vignette, film grain, a low-health desaturation effect and an underwater tint.
- Procedural sun-lit clouds and a day/night cycle with shadows, stars, fog, rain, storms and lightning. Water reflects the sky.
- Skinned human characters (one continuous mesh on a bone skeleton) with sculpted heads, hair styles, hands and layered clothing. Infected have glowing eyes and grimy clothes, and raiders wear masks and carry rifles or pistols.
- Keyframed animation with smooth blending: wind-up, strike and follow-through on melee swings, two-handed chops, stride-matched walking and running, and eating, hammering, gathering and dodge-roll clips.
- Four seasons of five days each: autumn turns oaks red and birches gold, winter strips the trees and lays snow on the ground (rain becomes snowfall), and the thaw brings it back. Seasons change the temperature and crop growth.
- Wildlife built as skinned meshes on real skeletons (spine, neck, head, tail, three-segment legs): white-tailed deer with antlers, wolves, boars with tusks, bears and rabbits. Legs use inverse kinematics with planted feet and species-specific walk, trot, gallop and hop gaits; animals graze, look around, twitch their ears, flag their tails, lunge, charge and rear up to attack.
- Articulated hands with a palm, knuckles, three-segment fingers and a thumb, which close into a grip around held tools and weapons.
- Extruded sedan and pickup models with glass, chrome, rims and working lights.
- Towns, cabins, two-storey motels with outside staircases and balconies, a gas station, pharmacy, ranger station, military checkpoint, quarry, radio tower, three raider camps and Bunker 7. Houses have framed windows, chimneys, porches and furniture you can search.

**Survival**
- Health, hunger, thirst, stamina and temperature, with early warnings at 25%.
- Bleeding, sickness and a Well Fed buff.
- Food spoilage (fresh, stale, spoiled), storage that slows it, and spoiled food as fertilizer.
- Resources are 3D objects that respawn over time. Trees fall when chopped.
- Fishing: cast, wait for a bite, and reel in perch, trout, rare catfish or junk.

**Combat**
- Light and heavy (hold-to-charge) melee attacks. Heavy attacks stagger enemies.
- Blocking, with parries that stun attackers when timed well. Dodge roll with brief invulnerability.
- Bow, crossbow, pistol, shotgun (spread) and a scoped hunting rifle.
- Infected (shamblers, runners, brutes), raiders who keep their distance, strafe and shoot, wolf packs, territorial bears, boars that fight back, and deer and rabbits that run away.
- Creature perception runs at about 8 Hz with line of sight, a short reaction delay and hysteresis. Creatures search your last known position and use grid A* to get around buildings.

**Vehicles**
- Repair abandoned cars and pickups with engine parts, refuel them with gas cans, then drive.
- Arcade physics over terrain and bridges: off-road slowdown, crash damage, running over infected, headlights, horn, trunk storage and spinning wheels.
- Five upgrades: off-road tires, long-range tank, tuned engine, bull bar and roof lights.
- Vehicles you move stay where you park them.

**World events & Haven**
- Supply airdrops: a plane flies over, the crate parachutes down trailing red smoke, and infected or raiders contest it.
- Distress calls from 8 named survivors. Rescued survivors move to Haven and add a service: a mechanic, a gunsmith, a hunter with trade stock, a farmer, cook and medic who fill a daily supply crate, a scout who reveals the map, and an engineer who teaches building and grants skill points.
- A companion: any rescued survivor can travel with you. They fight with a rifle or machete, can be downed and revived, give a role perk (healing, extra hides, fuel savings and more), and comment on what happens.
- A bounty board at Haven with new contracts every dawn: hunting, culling, raiders, deliveries, airdrops and rescues.
- 16 lore notes in buildings that piece together what happened. Locations are discovered by visiting them, and the map has fog of war.
- 25 achievements and lifetime statistics.

**Progression & building**
- 89 items and 52 recipes across hand crafting, campfire, workbench, forge and advanced workbench. 7 skills, blueprints, a 10-quest storyline and two traders.
- 25 buildables with a placement preview, socket snapping, collision checks, construction animation and demolish. Horde nights test your defences.

**Interface**
- A consistent dark field-kit UI with hand-drawn SVG icons for every item and structure.
- Segmented health with a damage trail, compact food, water and temperature meters, and a stamina bar that appears only when you're using it.
- A compass with multiple markers, plus a polished inventory, crafting, skills, journal (quests, notes, Haven, records and achievements), map, trade, bounty, vehicle and dialogue screens.

**Haven settlement**
- Reputation tiers (Newcomer to Hero of Haven) earned by donating, rescuing survivors, bounties, quests and resident requests. Higher tiers give trader discounts and gifts from Marcus.
- A stockpile that takes food, materials and medicine, and six upgrade projects that get built in the camp and change play: watchtowers with armed guards, a vegetable garden, an infirmary, a workshop (forge and advanced bench), a generator with floodlights (a bigger safe zone that horde nights avoid), and a radio room (more airdrops and distress calls).
- Residents keep a daily routine: breakfast, work, lunch, evenings by the fire and sleep in the tents. They help build projects and post item requests.

**Bunker 7**
- A sealed military bunker under the north-eastern hills: fuel and start the generator to restore power, open the armory, read the terminal and logs, and kill the Warden in containment for the prototype case.

**Persistence**
- Versioned, validated saves with migrations and an automatic backup.
- Saves cover the world, structures, vehicles, Haven survivors, the companion, bounties, notes, discoveries and achievements.

## Tests

```bash
npm install   # once, so the tests can import three
npm test      # node tests/run.mjs, no browser or GPU needed
```

The suite follows the verification steps in the [gamedev agent skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills):
every referenced item exists, every craftable item can be reached from gatherable resources, needs pacing against the
24-minute day, spoilage tiers and stack merging, save round trip, damaged-save fallback to the backup, refusing a
newer save, v1→v2 migration, camera lag at 30 vs 144 fps, and A* matching Dijkstra's cost on 50 random grids without
cutting corners.

## Code layout

```
src/
  main.js        bootstrap
  game.js        game loop, survival, interaction, crafting, containers, save/load
  worldgen.js    terrain height function, river, lake, roads, building lots, locations
  world.js       chunk streaming, terrain LOD meshes, roads, instanced vegetation, resource nodes, water
  structures.js  procedural buildings, interiors, doors, loot containers, camp, tower, bridges, vehicles
  building.js    base building system (sockets, preview, validation, persistence)
  player.js      player controller, third-person camera with collision, combat
  character.js   procedural humanoid rig and animations, held items
  enemies.js     infected and animal AI, spawning, horde nights
  env.js         sky, sun/moon, lighting, fog, clouds, rain, lightning
  systems.js     inventory, skills, quests, NPCs, interactables, events
  ui.js          HUD, inventory/crafting/skills/journal/map, storage, dialogs, build menu
  collision.js   spatial-hash oriented-box collision, ramps, raycasts
  vehicles.js    car models, repair/fuel/upgrades, driving physics
  events.js      airdrops, distress calls, Haven survivors, bounties, discovery
  companion.js   follower AI, perks, revive, barks
  settlement.js  Haven reputation, donations, upgrade projects, resident schedules and requests
  dungeon.js     Bunker 7 entrance, interior, generator, blast door, the Warden
  animals.js     skinned wildlife meshes, skeletons and IK gaits
  achievements.js achievements and statistics
  art.js         tileable noise, painted textures, terrain splat & triplanar materials
  trees.js       leaf-card tree geometry and foliage materials
  post.js        bloom and colour-grading post-processing
  icons.js       SVG item and structure icons
  pathfind.js    grid A* (8-way, no corner cutting, octile heuristic, expansion cap)
  save.js        versioned save format, migrations, validation, backup
  store.js       safe localStorage wrapper
  models.js      low-poly vertex-coloured models
  textures.js    procedural canvas textures and materials
  fx.js          particles, arrows, falling trees, smoke
  audio.js       procedural WebAudio sound effects and ambience
  data.js        items, recipes, buildables, loot tables, skills, quests, trades
```
