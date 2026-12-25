# Sub-Agent 15: Hamad International Airport
Build the `airport` district scene. Origin: Main Terminal Building. Buildings: `schemas/districts/airport_buildings.json` (551 entries). East and north are metres from the origin.

## Landmarks
| Feature | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Main Terminal Building | 15 in the map | 0, 0 | Wave-shaped metal roof. Take the crest height from photos |
| Concourses A, B, C | 15 | -282,-94; 278,129; -270,686 | |
| Concourses D, E | 15 | -694,806; -47,1063 | Opened in 2025 |
| Control tower | 85 | -440, 1492 | Crescent-shaped, glazed cab on top. Some reports say 90 m |
| Emiri Terminal | estimate only | 736, -679 | |
| Airport Mosque | estimate only | 142, -347 | Dome and minaret |
| Maintenance hangar | estimate only | -1017, 2942 | |
| Cargo centre | estimate only | -328, 1758 | |

## Airfield
- Runway 16R/34L: 4,250 x 60 m, from (-2388, 3275) to (-810, -661).
- Runway 16L/34R: 4,850 x 60 m, from (-461, 3843) to (1339, -646).
- Draw runways, taxiways and stands as flat quads with markings in the atlas.
- Parked aircraft: one wide-body and one narrow-body model (<= 400 tris each), instanced at the gates. Ground vehicles <= 60 tris each.

## Rules
- Budget split: terminal and concourses <= 9,000 tris, tower and other landmarks <= 3,000, support buildings <= 4,000, aircraft and vehicles <= 7,000. Instances count towards the total.
- 541 of the 551 heights are estimates. Most are service buildings: merge or drop the ones that cannot be seen from the terminal road.
- Model only what is visible from public areas. Leave out security layouts and interiors.
