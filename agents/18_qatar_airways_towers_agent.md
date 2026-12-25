# Sub-Agent 18: Qatar Airways Towers (Eye of Qatar)
Build the `qatar-airways` district scene on Al Matar Street (Airport Road), near the old airport. Origin: Qatar Airways Tower 3. Buildings: `schemas/districts/qatar-airways_buildings.json` (264 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| **Qatar Airways Tower 3, the Eye of Qatar** | 35 (9 floors) | 0, 0 | The user confirmed which building it is. way/458166677 |
| Qatar Airways Tower 2 | 30 | 165, -110 | way/160033662 |
| Hyatt Regency Oryx Doha | 35 | 129, 142 | |
| Unnamed neighbours | 30 to 50 | 54,42; 24,65; 79,20; 116,-14; 93,-80 | |

## Eye of Qatar (Tower 3)
- Built by `scripts/build_qatar_airways.py` from published photographs (Arthur Best Consulting Engineers, Blue Wave, Time Out Doha). Architect: E2 Architects, 2015.
- An oval drum clad in blue ribs lies on its side across sloping stone ends. Its raked face looks south-west over Airport Road: pale ribs over gold, green (upper left), red (top) and blue (right) panels round a golden glass iris, with a slit from the iris to the south-east end. Three rows of windows and an open lattice at the north-west end, a perforated stone fin behind, dark glass and three hooped doors below.
- No dimensions are published. The oval is taken as the mapped length (105 x 37 m) and its top as 45 m, scaled from the photos; the map says 35 m. The back mirrors the front, as the user asked; no photo shows it.
- 4,372 triangles: over the 2,500 planned for the towers, but the district stays under 28,000.

## Rules
- Budget split: Qatar Airways towers <= 2,500 tris in all, close neighbours <= 1,500, other buildings <= 6,000, roads and props <= 5,000. This is a small district and should finish well under 28,000.
- 240 of the 264 heights are estimates. Merge the low-rise blocks.
