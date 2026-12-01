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
| Left mouse | Attack, chop, mine, eat/drink selected item, place a structure |
| Right mouse | Aim the bow or pistol |
| E | Interact: pick up, open doors and containers, talk, drink or fill bottles at water |
| 1–8 / wheel | Hotbar |
| F | Quick heal |
| B | Build mode (needs the Building Hammer selected) · R rotate · G snapping · X demolish |
| Tab/I, O, K, J, M | Inventory, crafting, skills, journal, map |
| V | Camera distance · F5 quick save · Esc pause |

## Features

**World**
- 2 km × 2 km procedural world streamed in 64 m chunks, with three terrain LOD levels (skirts hide seams), vegetation LOD rings, time-sliced loading and frustum culling.
- Hills, northern mountains with snow, a river valley, a lake, forests, and dry plains.
- Highway and secondary roads with a concrete bridge over the river, plus abandoned cars and trucks you can search.
- Towns (Millbrook, Ashford, Pinecrest, Southgate Ruins), farmhouses and wilderness cabins, a gas station, a pharmacy, a ranger station, a military checkpoint, a quarry and a radio tower.
- Buildings you can walk into, with opening doors, windows, furniture and lootable cabinets, fridges, shelves and crates. Loot refills every three in-game days.
- Day/night cycle (24 real minutes per day), sun and moon shadows, a stars shader, PMREM sky reflections on the water, clouds, fog, rain and thunderstorms with lightning, and wind-animated trees and grass.

**Survival**
- Health, hunger, thirst, stamina and body temperature. Temperature depends on time of day, altitude, rain, clothing, shelter and nearby fires.
- Bleeding, sickness (from dirty water, raw meat and infected bites) and a Well Fed buff, with warnings at 25% before any need starts hurting.
- Food spoilage: perishables go fresh → stale (2/3 food value) → spoiled (half value, may sicken) → spoiled food, shown as a dot on the icon. Storage boxes keep food twice as long, stacks merge by count-weighted freshness, and spoiled food doubles crop growth as planter fertilizer.
- Resources are real 3D objects. Trees fall when chopped and leave stumps, rocks and iron ore can be mined, scrap piles salvaged, and berries, fibre, mushrooms, sticks and stones picked up. Everything respawns over time.
- Water bottles: fill them at the river, then boil the water at a campfire.

**Crafting & progression**
- 65 items: tools in two tiers, melee weapons, a bow and arrows, a pistol and ammo, armour for four slots, food, medicine and blueprints.
- 33 recipes across hand crafting, campfire, workbench, forge and advanced workbench, plus a timed crafting queue.
- XP and levels with seven skills (Strength, Endurance, Survivalist, Gatherer, Craftsman, Marksman, Vitality). Some recipes need a Craftsman level or a blueprint found as loot.
- NPCs: Marcus (quest giver), Rosa (trader who buys and sells for scrap) and Doc Ellis (healer).
- A ten-quest storyline with a compass marker, map marker and journal.

**Base building**
- 25 buildables: wood, stone and metal foundations and walls, doorways, windows, doors, floors and ceilings, roofs, stairs, fences, spike barricades, campfire, workbench, forge, advanced workbench, storage boxes, bed, rain collector, planter and torch post.
- Green/red placement preview, socket snapping (foundations to foundations, walls to edges, floors and roofs on walls, doors in doorways), free placement with a grid, rotation, collision checks, material costs, a construction animation and demolish with a 50% refund.
- Beds set your respawn point and let you sleep through the night. Planters grow potatoes and berries. Rain collectors fill bottles.
- Infected attack structures that block their path, and every fourth night is a **Horde Night** (radio warning the evening before).

**Creatures**
- Infected (shamblers, fast runners at night, armoured brutes), wolf packs, deer that run away and tire, and wild boars that fight back. Creatures notice you by sight and sound (crouch to stay quiet) and drop loot.
- Perception runs at about 8 Hz per creature with a line-of-sight check (walls hide you, noise does not), a short reaction delay, and separate thresholds for starting and giving up a chase. Creatures that lose you go to your last known position and search. When one stops making progress it plans a route around buildings with grid A*, and gives up after repeated failures.

**Persistence**
- Versioned save format with step-by-step migrations, validation before writing, a rolling backup that loads automatically if the main save is damaged, and refusal to load or overwrite a save from a newer version. Saves to `localStorage`: player state, inventory, skills, quests, time and weather, every placed structure (including storage contents and crops), depleted resources, searched containers, door states and dropped bags. Autosaves every 90 s and when you sleep.

**Feel & accessibility**
- Frame-rate-independent camera and movement smoothing, trauma-based camera shake (summed sines, decayed in real time), and short hit-stop on melee impacts.
- Settings for camera shake strength, reduced lightning flashing, render distance, shadow quality, difficulty, sensitivity and invert Y.
- F3 frame-time overlay showing average and 95th-percentile frame time in ms, draw calls, triangles, chunks and creatures.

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
  pathfind.js    grid A* (8-way, no corner cutting, octile heuristic, expansion cap)
  save.js        versioned save format, migrations, validation, backup
  store.js       safe localStorage wrapper
  models.js      low-poly vertex-coloured models
  textures.js    procedural canvas textures and materials
  fx.js          particles, arrows, falling trees, smoke
  audio.js       procedural WebAudio sound effects and ambience
  data.js        items, recipes, buildables, loot tables, skills, quests, trades
```
