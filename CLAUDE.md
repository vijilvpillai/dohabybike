# Doha by bike

A 3D riding game set in West Bay, Doha: plain ES modules and three.js, with the city generated in code from OpenStreetMap data. No build step, no `package.json`, no test suite.

There are two parts to the work:

1. **The game** (this repo), which runs today.
2. **The Blender asset plan** (`master_orchestrator.md`, `agents/`, `schemas/`, `scripts/`), which describes photorealistic scenes of twelve Doha districts to be modelled through Blender MCP and exported as GLB. Landmarks from West Bay, Msheireb, The Pearl, Lusail, the airport, Aspire Zone, Katara and Old Doha Port are in the game.

## Run and check

```bash
python3 -m http.server 8000
```

Open http://localhost:8000. It must be served over HTTP, and needs internet access for three.js (jsDelivr, version pinned in the import map in `index.html`) and the font.

- `http://localhost:8000/#test` loads everything but does not start the animation loop. Drive it from the console with `window.ride` (defined at the end of `js/main.js`): `ride.step(1/60, 120); ride.draw()`, `ride.night(0..1)`, `ride.cam(0..2)`, `ride.choose('car', 'casual')`.
- Some logic modules import neither three.js nor the DOM, so they can be checked in Node: `bike-physics.js`, `city-query.js`, `geo.js`, `life-graph.js`, `jobs.js`, `car-physics.js`, `dune-field.js`, `signals.js`. Keep them that way.
- Check visual changes by day, sunset and night, and in the touch/low-quality path as well as on desktop.

## Code map

| Files in `js/` | Role |
| --- | --- |
| `main.js` | App shell: renderer, film pass, camera, input, HUD, minimap, deliveries, engine sound, main loop |
| `geo.js` | GeoJSON or Overpass JSON to the `city` object (`roads`, `buildings`, `trees`, `areas`, `bounds`, `spawn`) |
| `city.js` | Assembles the city from the `city-*.js` modules; its header lists what each one does |
| `city-query.js`, `city-street-field.js` | Collision, surface type and kerb height |
| `bike.js`, `bike-physics.js`, `*-mesh.js`, `bike-parts.js` | Player vehicles: one physics model, one mesh module per vehicle |
| `car-physics.js` | The electric car: pedals, regeneration, drive modes, axle loads, tyres and springs |
| `car-cabin.js` | The inside of the car: dashboard, steering wheel and hands, mirrors, centre screen |
| `attractions.js`, `city-extras.js` | Sights that search finds from anywhere; footbridges, railings, Woqod stations and Tea Time |
| `dune-field.js`, `dunes.js` | The Inland Sea desert: heights and shoreline; drawing, camp, wheel spray and destinations |
| `signals.js` | Traffic lights: what they show, which lanes obey them, and who crosses on red |
| `sea.js`, `boat-mesh.js` | Where boats can sail, shore collisions and sights from the water; the yacht and dhow |
| `traffic.js`, `people.js`, `life-*.js` | Traffic and pedestrians, imported after the city is on screen |
| `landmarks.js` | Bundled districts and their landmark models from Blender |
| `jobs.js`, `streets.js`, `outfits.js`, `plates.js`, `sfx.js`, `sky.js`, `photo.js` | Delivery rules, street picker, outfits, number plates, sounds, sky and light, photo textures |

`data/` holds one bundled map per district (`doha.json` is West Bay; its sea takes in the whole bay from the airport to Lusail, and `sea_near` keeps the smaller shoreline that `build_west_bay.py` uses); `photo/` holds textures in `-l` and `-s` sizes, colour (`-c-`) and relief (`-n-`).

## Conventions

- **Axes:** metres, x east, z **south**, y up. Heading 0 is north, clockwise positive. Vehicle meshes face -Z.
- **Origin:** the centre of the map's bounding box (25.321° N, 51.529° E for the bundled map), so it changes when another district is loaded.
- **Flat ground:** except in the desert, all ground layers sit at y = 0 and are ordered by `renderOrder`, not height offsets (see `city-ground.js`). Only kerbs and pavements are raised.
- **Quality:** touch devices get `quality: 'low'` and no film pass. New visuals need a cheap version for this path.
- **Performance:** instance or merge repeated geometry, and avoid allocating in per-frame code. The city's `dispose()` must free whatever `buildCity` creates, because maps can be swapped at runtime.
- **Boats:** vehicles with `boat: true` in `bike.js` use the same physics in the world of `sea.js`, which is all grip and has shores for walls. They sail in the largest open water, or in the water at `moor` in `BUNDLED` if that is set (The Pearl uses its marina). Bridges and piers block them.
- **Collisions:** three circles per vehicle (front, rear, middle). Without the middle one, building corners slip between the other two and pin the vehicle.
- **Car:** `bike-physics.js` calls `car-physics.js` (`model` in the tuning) in place of its pedals and tyres, and still does walls, hills and jumps. The car's figures are in `DRIVE_MODES`, `REGEN` and `VEHICLES.car`. Letting go of the pedal slows it to a stop. It has a screen (`#dash`) in place of the speedometer. No car maker's name or logo.
- **Driver's seat:** the car's first camera sits in `car-cabin.js`, built when first used; the outside is hidden meanwhile. The mirrors share one small picture of the road behind, drawn every third frame after the main one, on computers only. It is the first thing dropped when frames are slow.
- **Cameras:** the camera button cycles own view, following and from above; the bird's-eye view has a button of its own (`setBird`). All are in `CAMS` in `main.js`. The bird's-eye one stands `zoom` metres above the ground, or above the tallest tower within 320 m, and goes straight overhead when a tower would hide the vehicle, unless the user has tilted it by dragging (`tiltBack`). In the other views dragging up looks up (`lookUp`). Traffic, people and scenery are then placed around the vehicle, not the camera.
- **Traffic lights:** the lamps are drawn by `signalMaterial` in `city-street-props.js` and worked out again by `light()` in `signals.js`. The cycle is written in both, so change both. Traffic obeys them (`lamp` in `life-drive.js`). Most lights have a camera pole; a car or motorbike that crosses on red and goes 5 m into the junction gets a challan (`caught` in `main.js`): QR 6,000 and 7 points, the reported fine in Qatar. The record is kept in `localStorage` under `doha-challans`.
- **Attractions:** `ATTRACTIONS` gives each sight its `place` (a key of `BUNDLED`) and position. It must lie on that map, or within 400 m of its edge. `goSee` in `main.js` loads the map if needed.
- **Bridges:** the ground is flat, so `geo.js` moves footbridges that cross a road into `overpasses`, and `city-extras.js` hangs them over it. You cannot ride on them. Road flyovers stay at street level. Bridges over water get railings that stop vehicles.
- **Real brands:** Woqod (with Sidra), Tea Time and Snoonu are drawn after photographs the user supplied, with lettering made on canvases, not logo files. Buildings flagged `drawn` get their shape from `city-extras.js` instead of `city-buildings.js`.
- **Tea Time:** the shopfront in `city-extras.js` follows the user's photo of a Doha outlet. In a large mapped block it takes only the corner closest to the mapped point. Its size is an estimate.
- **Desert:** a map with `"dunes": true` (`data/inland-sea.json`) goes to `buildDunes` instead of `parseCity` and `buildCity`. The result has `hilly`, which turns on slopes and jumps, and its city has `wild`, which turns off traffic, people, streets and deliveries. The shoreline and dune field are mapped; dune heights, dune shapes and the camp are made up, and the menu says so.
- **Menus:** phones show four buttons (vehicle, camera, bird's eye, menu); everything else is a tile in the menu (`TILE` in `main.js`). Keep technical options inside the folded sections, and touch targets at 44 px or more.
- **Large maps:** `areaAt` in `city-query.js` runs thousands of times while riding, so keep it cheap. Time any change to ground or street furniture on Lusail, the largest map (about 1.3 s to build).
- **Randomness:** place generated scenery with the seeded `rng` and `hashId` from `city-util.js`, not `Math.random()`.
- **Data honesty:** names and mapped heights come from OSM; estimated heights are flagged `heightKnown: false`. Do not present invented data as mapped.
- **Credits:** keep the OpenStreetMap (ODbL), Poly Haven and ambientCG credits visible.
- **Style:** two-space indent, semicolons, single quotes, a short header comment saying what the module is for, and plain-English comments that explain why.
- Some comments mention `CONTRACT.md`. It is not in the repo; the return value of `parseCity` in `geo.js` is the reference for those shapes.

## Blender asset plan

Twenty-two briefs in `agents/` split up the work across twelve separate district scenes: West Bay, the museums, Msheireb, The Pearl, Lusail, Hamad International Airport, Aspire Zone, Katara, the Qatar Airways Towers, Old Doha Port, West Walk and Gewan Island. Read `master_orchestrator.md` and the relevant `agents/NN_*.md` before modelling anything. The constraints below are copied from the orchestrator, so change both together.

`schemas/west_bay_buildings.json` lists all 85 buildings in the bundled map, each with its footprint, height, position and the brief that owns it. It was generated from `data/doha.json`, so it goes stale if the map changes. Its positions are local metres east and north of the plan's origin, not UTM.

`schemas/districts.json` gives each district's bounding box, origin and offset from Burj Doha. The other registers are in `schemas/districts/`, each in local metres from its own origin. They came from OpenStreetMap, and most of their heights are estimates (`"height_source": "estimate"`).

### What is built

All twelve districts have a first pass and are rideable. West Walk has no modelled landmarks yet: nothing reliable describes their shapes. `scripts/build_west_bay.py` builds it from the map and register, in a Blender scene called `WestBay` that it clears and rebuilds each time, so change the script rather than editing that scene by hand. To rebuild and export `blender/west_bay.blend` and `models/west_bay.glb`:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/export_west_bay.py
```

- Heights used: sea 0, land and seawall 2.5, roads 2.8. Building heights are measured from the land.
- One atlas material. Facades are full-width atlas strips that repeat along `u`, so a wall is one quad per 28 floors or fewer.
- Facade styles outside brief 01 are stand-ins, stored on each object as `facade: unverified`.
- `scripts/build_msheireb.py` builds the `Msheireb` scene with the same tools. Its landmarks are the Fanar minaret, Al Koot Fort, four minarets and the clock tower.
- `scripts/build_pearl.py` builds the `Pearl` scene, which covers briefs 13 and 21: the Kempinski, the 45 shades of the Crystal Walkway, and yachts at the mapped finger piers. Repeated things are linked copies, so the GLB stores each shape once. They are exported as `extra`: they replace no building.
- `scripts/build_lusail.py` builds the `Lusail` scene: the four Plaza towers, Katara Towers, the stadium and the Marina Twin Towers.
- `scripts/build_airport.py` builds the `Airport` scene: terminal, concourses, control tower, mosque, and generic aircraft on some of the mapped stands (`stands` in `data/airport.json`).
- `scripts/build_aspire.py` builds the `Aspire` scene: The Torch, Khalifa Stadium, the Aspire Dome, three minarets and the arches of the two lake bridges.
- `scripts/build_katara.py` builds the `Katara` scene: the amphitheatre, both mosques, the pigeon towers, the gift-box children's mall and the beach lighthouse.
- `scripts/build_old_doha_port.py` builds the `OldDohaPort` scene: the cruise terminal, the fish market, a generic cruise ship and dhows. `scripts/build_plain_district.py` builds `WestWalk` from its map alone.
- `scripts/build_museums.py` builds the `Museums` scene: the Museum of Islamic Art and the National Museum. Tier sizes and the single discs are estimates. With the mapped trees and streets the Blender scene is about 39,000 triangles, over the plan's 28,000; the game only uses the two models (7,212).
- `scripts/build_qatar_airways.py` builds the `QatarAirways` scene. Its landmark is Tower 3, known as the Eye of Qatar (2015, E2 Architects), modelled from published photographs. No dimensions are published: its heights are scaled from the photos. Its back repeats the front at the user's request; no photo shows it.
- Render in background Blender. Rendering through the MCP connection timed out.

### Global constraints

- One scene, one origin and one GLB per district. The West Bay origin is the base of Burj Doha, 25.3175° N, 51.5283° E.
- 1 Blender unit = 1 metre. Sea level Z = 0.0, Corniche seawall Z = 2.5.
- Each district scene: at most 28,000 triangles, 15 draw calls and one 1024x1024 PBR atlas. Target is 60 fps on mobile.
- Export: GLB with Draco compression, for three.js on mobile.

### Briefs

| Brief | Covers | Triangle limit |
| --- | --- | --- |
| 01 skyscrapers | Landmark towers at real dimensions | 8,000 in all; Burj Doha 1,420; Tornado Tower 1,280 |
| 02 vehicles | Dhows, Karwa buses, taxis, SUVs | 300 each |
| 03 people | Corniche pedestrians, instanced | 150 each |
| 04 wildlife | Seagulls and falcons; camels | 60; 250 |
| 05 terrain | Bay water, embankment, roadbed (Z = 2.8), dunes | none given |
| 06 metro | Red Line viaducts, stations, trains | none given |
| 07 utilities | Pumping stations, intakes, piping | none given |
| 08 malls | Malls, hotels, exhibition centre | 1,500 in all |
| 09 beach | Beach, piers, seawall, palms, shallow water | none given |
| 10 West Bay towers | The 24 other towers in the map | 5,000 in all; 300 each |
| 11 West Bay infill | Mid-rise, civic, parking, low blocks | 1,500 in all; 80 each |
| 12 Msheireb | Msheireb Downtown, Souq Waqif | whole district |
| 13 Pearl | Porto Arabia, Viva Bahriya, Qanat Quartier | whole district |
| 14 Lusail | Lusail Plaza, Marina, Katara Towers, stadium | whole district |
| 15 airport | Terminal, concourses, control tower, airfield | whole district |
| 16 Aspire | The Torch, Khalifa Stadium, Aspire Park | whole district |
| 17 Katara | Katara Cultural Village and beach | whole district |
| 18 Qatar Airways | Tower 3 (the Eye of Qatar), Tower 2, Airport Road | whole district |
| 19 Old Doha Port | Mina District, cruise terminal, fish market | whole district |
| 20 West Walk | Al Waab boulevard | whole district |
| 21 Gewan Island | Crystal Residence and walkway, villas | whole district |
| 22 Museums | Museum of Islamic Art, National Museum, Corniche | whole district |

Briefs 12 to 22 each split the 28,000 for their own district. In West Bay, the four building briefs (01, 08, 10, 11) may use 16,000 triangles between them, leaving 12,000 for the rest. Limits for vehicles, people and wildlife are per asset, so keep a running total. Merge the static buildings into one mesh on the shared atlas to stay within 15 draw calls.

### Bringing assets into the game

- **Position (West Bay):** the plan's origin is at about **x = -70.4, z = +387.0** in game space with the bundled map. So a register position (east, north) becomes x = east - 70.4, z = 387.0 - north. For any other map, use the projection in `parseCity`. Blender's Z-up, Y-north becomes the game's axes through the standard glTF Y-up export.
- **Height:** the game's ground and sea are both at y = 0. Game exports are therefore built with `LAND = 0`, not the 2.5 m of the Blender scene.
- **Adding a district:** save its map as `data/<slug>.json` (Overpass `out geom`, with a `bbox`), export its landmark models, then add both to `BUNDLED` in `js/landmarks.js` under the same name as in `DISTRICTS` (`geo.js`). The menu then offers "Ride here". `looks` there gives an area its own walls and roofs (`mud`, `pale`, `riviera`, `venice`, all in `design()` in `city-buildings.js`), `raise` corrects placeholder heights, and `names` names landmarks the map leaves unnamed. For a coast with islands, put a ready-made sea in the map as one `natural=water` multipolygon tagged `derived`, with the islands as inner rings: the sea that `geo.js` works out from coastlines floods islands. Piers go in as footways 2.4 m wide, or the sea would cover them.
- **Loading:** `js/landmarks.js` loads the model files whose home lies inside the map, and adds them to the game's own facade buffers, so they get its lit windows and cost no extra draw calls. Rebuild them with `scripts/export_game_landmarks.py`, run like `export_west_bay.py`; add ` -- msheireb`, ` -- pearl`, ` -- lusail`, ` -- airport`, ` -- aspire`, ` -- katara`, ` -- old-doha-port` ` -- qatar-airways` or ` -- museums` for those districts. They are uncompressed, so no Draco decoder is needed. If one fails to load, the game extrudes those buildings as before.
- **Why only landmarks:** the other towers in `models/west_bay.glb` are plain extrusions of the same outlines, and the game's facade shader draws those better. Give a tower its own shape in `build_west_bay.py` first, then add it to `LOOK` in the export script.
- **Duplicates:** the game already extrudes OSM buildings, including every building in the register. Hide the extruded version when adding a model, but keep its collision footprint. Traffic, pedestrians, palms and a sea wall exist too.
- **Other districts:** every district in the plan is bundled. `DISTRICTS` in `geo.js` also lists Education City, which loads live. Never place one district's models inside another's map.
- **Airfields:** `geo.js` turns `aeroway` runways and taxiways into wide paths (`isAirfield` in `city-util.js`), which traffic, walkers and street furniture skip, and aprons into paving.
- **Overpass queries** must end in `out geom`. With `out tags geom`, multipolygon buildings such as stadiums and malls arrive without outlines.
- **Budget:** the plan's limits apply to the exported scene. The existing game was not built to them.
- **Compression:** `scripts/draco_compressor.sh` expects `doha_west_bay_skyline.gltf` in the current folder and `gltf-pipeline` on the PATH.

Before running Blender work, inspect the open scene and do not delete or overwrite existing objects without asking.
