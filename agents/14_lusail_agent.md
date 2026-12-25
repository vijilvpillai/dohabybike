# Sub-Agent 14: Lusail
Build the `lusail` district scene, from the Marina to Lusail Plaza and the stadium. Origin: the midpoint of the four Lusail Plaza towers. Buildings: `schemas/districts/lusail_buildings.json` (557 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Lusail Plaza Towers, tall pair | 301 | 89,-49; 60,86 | Unnamed in the map. Foster + Partners; aluminium-clad |
| Lusail Plaza Towers, lower pair | 215 | -88,55; -61,-92 | Same design, shorter |
| Katara Towers | 211 | 2551, -3110 | Two curved arms, like crossed swords. The map outline covers the whole crescent: do not extrude it to full height |
| Manarat Lusail | 150 | 2148, -3436 | |
| Burj Al Fardan | 120 (from floors) | 1546, -3306 | |
| Lusail Stadium | 30 in the map | -1583, 359 | Golden bowl. 30 m looks too low; check it |
| Place Vendome | 20 | 1444, -1469 | In the map twice (relation/9491264 and way/684110547). Build it once |
| Marina Twin Towers | estimate only | 1724, -3357 | Stacked-block towers. Find the real height |

## Character
- Lusail Boulevard: wide, tree-lined avenue leading to the plaza. Marina promenade along the water.
- The light rail tram is one instanced model, shared with brief 06.

## Rules
- Budget split: landmarks <= 12,000 tris, other buildings <= 9,000. The rest is for ground, water and props.
- 476 of the 557 heights are estimates, so check any building seen from the Boulevard or Marina against photos.
