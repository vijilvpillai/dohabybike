# Sub-Agent 22: Museums and the Corniche
Build the `museums` district scene. Origin: the Museum of Islamic Art, 25.2953° N, 51.5392° E. Buildings: `schemas/districts/museums_buildings.json` (454 entries), in metres east and north of the origin.

## Landmarks
| Building | Shape | Status |
| --- | --- | --- |
| Museum of Islamic Art (relation/10671567) | I. M. Pei, cream limestone: blocks that step back and turn from square to octagon, up to a tower with eye-like openings; an education wing to the north-east | Built, 334 triangles |
| National Museum of Qatar (way/680315530) | Jean Nouvel, 2019: a ring of interlocking sand-coloured discs, like a desert rose | Built, 6,878 triangles |

## Rules
- Built by `scripts/build_museums.py`. Outlines are mapped; the sizes of the tiers and every single disc are estimates.
- The scene's trees and streets take it over the usual 28,000 triangles. Thin them before exporting the whole scene.
