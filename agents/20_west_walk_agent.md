# Sub-Agent 20: West Walk
Build the `west-walk` district scene in Al Waab, about 3 km from Aspire Zone. Origin: the West Walk hotel. Buildings: `schemas/districts/west-walk_buildings.json` (95 entries). East and north are metres from the origin.

## Landmarks
| Building | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Hotel | estimate only | 0, 0 | relation/15818187. The map says "West Walk Retaj Hotel"; Visit Qatar says Hilton Garden Inn. Check the current sign |
| Largest block | estimate only | 149, 109 | way/1047374243, unnamed |
| Other blocks along the boulevard | estimate only | -10,98; -74,51; 28,-111; 61,-210 | Unnamed |

## Character
- A pedestrian boulevard of shops, restaurants and cafes at street level, with flats and offices above. Traditional Qatari motifs on modern buildings.
- Street life matters more than height here: awnings, terraces, trees and signs as instanced props. Use no real shop logos.

## Rules
- Budget split: boulevard blocks <= 7,000 tris, surrounding villas <= 2,000, street furniture and trees <= 7,000.
- **None of the 95 buildings has a mapped height.** The hotel is a 40 m placeholder and the rest are 9 m, which is surely too low for the main blocks. Find floor counts first.
