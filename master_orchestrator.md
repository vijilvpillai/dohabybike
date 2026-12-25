# Master Orchestrator: Doha 3D World
Coordinate all 21 sub-agents in `agents/` to build a georeferenced, photorealistic, mobile-ready 3D Doha scene via Blender MCP.

## Global Constraints
- Origin (0,0,0): one per district, listed in `schemas/districts.json`. For West Bay it is the Burj Doha base (25.3175° N, 51.5283° E).
- Scale: 1 Blender unit = 1 meter. Sea level Z = 0.0m, Corniche seawall Z = 2.5m.
- Budget per district scene: <= 28,000 triangles, <= 15 draw calls, single 1024x1024 PBR atlas.
- Export: one GLB per district, with Draco compression for Three.js mobile WebGL.

## Districts
The districts are up to 20 km apart, so each is a separate scene and only one is loaded at a time. Do not model them in one Blender scene at their real distances.

| District | Briefs | Origin | From Burj Doha (east, north, m) |
| --- | --- | --- | --- |
| West Bay | 01, 08, 10, 11 | Burj Doha | 0, 0 |
| Msheireb and Souq Waqif | 12 | M7 | -47, -3381 |
| The Pearl | 13 | Porto Arabia Tower 30 | 1582, 5217 |
| Lusail | 14 | Lusail Plaza | -2232, 11062 |
| Hamad International Airport | 15 | Main Terminal Building | 8572, -6214 |
| Aspire Zone and Aspire Park | 16 | The Torch | -8408, -6079 |
| Katara Cultural Village | 17 | Katara Amphitheatre | -187, 4719 |
| Qatar Airways Towers (Airport Road) | 18 | Qatar Airways Tower 3, the Eye of Qatar | 2453, -5560 |
| Museums and the Corniche | 22 | Museum of Islamic Art | 1097, -2455 |
| Old Doha Port and Mina District | 19 | Chabrat Al Mina | 2357, -1708 |
| West Walk | 20 | West Walk hotel | -5888, -7337 |
| Gewan Island | 21 | Crystal 3 | 906, 6640 |

- Briefs 02 to 07 and 09 supply shared vehicles, people, wildlife, terrain, transit, utilities and coast to any district that needs them. Their triangles count towards that district's budget.
- Extrude `footprint_en` to `height_m`, starting at `min_height_m` where given. Entries with `part: true` are pieces of a larger building.
- Name objects `<slug>_<osm id>` outside West Bay, and `WB_<osm id>` in West Bay.

## West Bay buildings
- Four briefs share the West Bay buildings: 01 landmark towers, 08 malls and hotels, 10 other towers, 11 mid-rise and infill.
- `schemas/west_bay_buildings.json` gives each building's footprint, height, position and owning brief. A building belongs to one brief only.
- Triangle limits: 01 <= 8,000; 08 <= 1,500; 10 <= 5,000; 11 <= 1,500. That is 16,000 in all, leaving 12,000 for the shared briefs.
- Merge the static buildings into one mesh on the shared atlas to stay within the draw call limit.
- Heights marked `estimate` are placeholders. Check them against photos before modelling.
