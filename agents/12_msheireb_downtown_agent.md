# Sub-Agent 12: Msheireb Downtown & Souq Waqif
Build the `msheireb` district scene. Origin: M7. Buildings: `schemas/districts/msheireb_buildings.json` (269 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Park Hyatt | 70 | -4, -297 | |
| Mandarin Oriental | 40 | -191, -78 | Courtyard block |
| M7 | 25 | 0, 0 | |
| The National Archive | 25 | 189, 101 | |
| Fanar Qatar Islamic Cultural Center | 25 to the main roof | 790, 227 | The spiral minaret rises well above this. Take its height from photos. |
| Heritage houses: Bin Jelmood, Company, Mohammed Bin Jassim, Radwani | 5 to 8 | 84,22; 137,43; 183,-56; 184,49 | Low courtyard houses |
| Falcon Souq | 15 | 279, 173 | |
| Al Koot Fort | 4.5 | 319, -36 | |

## Character
- Msheireb: tight, shaded streets; pale stone blocks with deep openings, screens and colonnades; flat roofs with solar panels. Add the tram as one instanced model.
- Souq Waqif, to the east: mud-plaster walls, exposed timber beams, narrow lanes. Merge it into blocks and put beams and doors in the atlas.

## Rules
- Budget split: landmarks <= 6,000 tris, Msheireb blocks <= 5,000, Souq Waqif <= 5,000. The rest is for ground and props.
- Keep courtyards open: use `holes_en`.
