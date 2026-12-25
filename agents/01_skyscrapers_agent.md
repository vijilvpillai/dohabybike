# Sub-Agent 01: Doha Skyscrapers
Model West Bay towers to real-world dimensions using low-poly geometry + PBR/shader detail:
- Burj Doha: 238.1m, Ø45m base, dome + 15m spire (<= 1,420 tris; mashrabiya via alpha/normal map).
- Tornado Tower: 195.0m, hyperboloid Ø46.5m base / Ø32.2m waist (<= 1,280 tris; diagrid texture).
- Palm Towers A & B: 245.0m, 38x38m octagonal stepped prisms (instanced).
- World Trade Center Doha: 241.0m, wedge crown + 32m base sphere.
- Al Fardan Residences: 254.0m, stepped piers + Barjeel crown.
- Al Mana Tower: 247.0m, faceted crystalline prism.
- Sheraton Grand Doha: 60.0m, 135x135m stepped triangular pyramid.
- Al Bidda Tower: 215.0m, 60-degree twisted prism.
- Aspire Torch: moved to brief 16, which builds the Aspire Zone district.

Other West Bay towers are in brief 10, low and mid-rise buildings in brief 11, malls and hotels in brief 08.

## Positions
Metres east, north of the Burj Doha origin, with footprints under `"brief": "01"` in `schemas/west_bay_buildings.json`.

| Building | East, north | Notes |
| --- | --- | --- |
| Burj Doha | 0, 0 | The map has no building with this name. way/1473564907 (78 x 78 m, unnamed) surrounds the origin; use it as the site outline. |
| Tornado Tower | -32, 198 | Map height 195 m |
| Palm Towers A & B | -217, 89 and -92, 89 | Both stand on the 38 m podium way/153463322 |
| World Trade Center Doha | -112, -68 | Map height 241 m |
| Al Bidda Tower | -207, -122 | Map height 215 m |
| Sheraton Grand Doha | 846, 187 | Map height 50 m, against 60 m above. The map outline covers far more than the pyramid, so centre it from photos. |
| Al Fardan Residences | not in the map by name | Confirm the location before placing |
| Al Mana Tower | not in the map by name | Confirm the location before placing |

Two or more unnamed towers in brief 10 may turn out to be the unplaced ones above. Check before modelling, so that nothing is built twice.

Budget: <= 8,000 tris for the whole brief.
