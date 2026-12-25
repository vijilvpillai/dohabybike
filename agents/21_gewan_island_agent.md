# Sub-Agent 21: Gewan Island
Build the `gewan` district scene, the island beside The Pearl. Origin: the building mapped as Crystal 3. Buildings: `schemas/districts/gewan_buildings.json` (18 entries). East and north are metres from the origin.

## Landmarks
| Feature | Height (m) | East, north | Notes |
| --- | --- | --- | --- |
| Crystal Residence | 22 (from floors) for Crystal 3 | 0, 0 | Published reports describe 15 mixed-use buildings of six to seven storeys |
| Crystal Walkway | not mapped | between the Crystal buildings | Canopied, climate-controlled promenade about 450 m long. The signature feature: model the canopy from photos |
| Beach villas | estimate only | along the northern shore | Merge into one or two repeated designs |

## Character
- Take the island shape and beaches from the OpenStreetMap coastline and `natural=beach` ways. They are not in the register.
- A bridge links the island to The Pearl.

## Rules
- Budget split: Crystal Residence and walkway <= 8,000 tris, villas <= 5,000, shore, beaches and water <= 5,000.
- 16 of these buildings are also in The Pearl's register, because the two boxes overlap. They belong here: brief 13 leaves them out.
- 15 of the 18 heights are estimates.
