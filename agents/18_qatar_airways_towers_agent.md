# Sub-Agent 18: Qatar Airways Towers ("Eye Tower")
Build the `qatar-airways` district scene on Al Matar Street (Airport Road), near the old airport. Origin: Qatar Airways Tower 3. Buildings: `schemas/districts/qatar-airways_buildings.json` (264 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| **Qatar Airways Tower 3, the "Eye Tower"** | 35 (9 floors) | 0, 0 | The user confirmed this is the Eye Tower. way/458166677 |
| Qatar Airways Tower 2 | 30 | 165, -110 | way/160033662 |
| Hyatt Regency Oryx Doha | 35 | 129, 142 | |
| Unnamed neighbours | 30 to 50 | 54,42; 24,65; 79,20; 116,-14; 93,-80 | |

## Eye Tower
- The map shows only a plain rectangle, about 46 x 106 m, with its long side running north-west to south-east. It says nothing about the eye shape.
- **Get photos from the user before modelling the eye.** Do not guess which face it is on or what it looks like. Until then, build the plain extrusion as a placeholder and mark it unverified.
- Budget once the shape is known: <= 1,500 tris.

## Rules
- Budget split: Qatar Airways towers <= 2,500 tris in all, close neighbours <= 1,500, other buildings <= 6,000, roads and props <= 5,000. This is a small district and should finish well under 28,000.
- 240 of the 264 heights are estimates. Merge the low-rise blocks.
