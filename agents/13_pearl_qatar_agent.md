# Sub-Agent 13: The Pearl
Build the `pearl` district scene. Origin: Porto Arabia Tower 30. Buildings: `schemas/districts/pearl_buildings.json` (692 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Abraj Bay Towers 2, 3, 4 | 170 | -732,963; -646,999; -507,1110 | One shared mesh design |
| Hilton Doha The Pearl | 150 | -418, 1126 | |
| Porto Arabia Towers 1 to 31 | 110 | ring around the marina | A few instanced variants |
| Viva Bahriya and neighbouring towers | 110 | east bay | A few instanced variants |
| St. Regis | 45 | 9, 510 | |
| Souq Al Medina | 30 | 759, 589 | |
| Marsa Malaz Kempinski | 22 (from floors) | 573, 1247 | Domed palace on its own island |

The map gives almost every tower exactly 110 m, which looks like a rounded figure. Vary roof shapes, not heights, unless a source gives a better number.

## Character
- Porto Arabia: circular marina, Mediterranean-style towers in warm stone, low townhouses along the quay.
- Qanat Quartier: pastel canal houses with small bridges.
- Yachts: one or two instanced models (<= 200 tris each).
- Take the island and marina shoreline from the OpenStreetMap coastline. It is not in the register.

## Rules
- Leave out the 16 buildings that are also in `gewan_buildings.json`: Gewan Island is brief 21.
- Budget split: towers <= 9,000 tris, low-rise <= 8,000, water, quays and yachts <= 5,000. The rest is for props.
- The full set of plain extrusions is about 13,000 tris, so simplify footprints of low-rise buildings and merge terraces.
