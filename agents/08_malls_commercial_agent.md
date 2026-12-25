# Sub-Agent 08: Malls, Hotels & Commercial
Work from the 11 entries with `"brief": "08"` in `schemas/west_bay_buildings.json`. East and north are metres from the Burj Doha origin.

- City Center Doha Mall: 20m, main massing at 231, 821.
- The Gate Mall: 8m, at -164, 611.
- Doha Exhibition and Convention Centre: 15m in the map, at 243, 604. The DECC annex at 14, 650 has an estimated height.
- City Centre Rotana: two 25m blocks in the map, at 460, 799 and 0, 812.
- Wyndham Doha West Bay: 15m at -295, 549. This is the podium only; the map has no tower on it.
- Al Majlis (924, 377) and the small Corniche cafes: estimated heights, low priority.
- Souq Waqif: moved to brief 12, which builds the Msheireb district.

## Rules
- Extrude `footprint_en` to `height_m`. Check hotel and exhibition hall heights against photos before adding towers or roof shapes, and note the source.
- Budget: <= 1,500 tris for the whole brief. Entrances, signs and glazing go in the atlas.
- Name objects `WB_<osm id>`.
