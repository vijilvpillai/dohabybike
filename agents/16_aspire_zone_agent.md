# Sub-Agent 16: Aspire Zone, Aspire Park & The Torch
Build the `aspire` district scene. Origin: Aspire Tower (The Torch). Buildings: `schemas/districts/aspire_buildings.json` (782 entries). East and north are metres from the origin.

## Landmarks
| Feature | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Aspire Tower (The Torch) | 300 | 0, 0 | Flared base, narrow waist, wider top with observation pod. The map says 318 m; 300 m is the more widely published figure |
| Khalifa International Stadium | estimate only | 358, 127 | Bowl with two arches. Find the real height |
| Aspire Dome | estimate only | -84, 401 | Large shallow dome |
| Villaggio Mall | 10 | -218, -291 | Long low mall, pitched roofs |
| Hyatt Plaza | estimate only | -687, -631 | |

## Aspire Park
- The park spans about east -1300 to -465, north -970 to 780, west of the tower.
- Aspire Lake spans about east -966 to -709, north -334 to -43. Take the outline from OpenStreetMap way/151612951.
- Rolling lawns, winding paths, the arched lake bridge, and trees as instanced cards (reuse the palm and broadleaf models from brief 09).

## Rules
- Budget split: The Torch <= 1,500 tris, stadium <= 3,000, dome and malls <= 3,500, park and lake <= 6,000, houses <= 8,000.
- Most of the 782 entries are villas. Build them as merged blocks, about 10 tris each, and drop those far from the park.
