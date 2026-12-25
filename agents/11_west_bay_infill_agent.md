# Sub-Agent 11: West Bay Mid-Rise, Civic & Infill
Fill in the blocks between the towers so the district reads as continuous from street level. Work from the 41 entries with `"brief": "11"` in `schemas/west_bay_buildings.json`.

## Scope
- **Parking structures:** the three multi-storey blocks at 25.5 to 32.5 m (way/26108702, way/767600392, way/299890060) and Qatar Gas Parking. Open decks as dark horizontal bands in the atlas.
- **Civic and office:** Ministry of Education and Higher Education, Public Prosecution (the low block at -383, 738), Gulf Organization for Industrial Consulting, QIMC Towers, Qatar Petroleum, Al Mirqab Tower, Msheireb Enrichment Centre.
- **Transport and utility:** West Bay Central Bus Station, Qatar Cool district cooling plant. Agree the bus station with brief 06 and the plant with brief 07 so neither is built twice.
- **Podiums:** Al Shahad Towers. The map holds only its 15 m podium.
- **Everything else in the list:** unnamed low-rise blocks.

## Rules
- Extrude `footprint_en` to `height_m` with a flat roof and parapet drawn in the atlas.
- Budget: <= 80 tris per building, <= 1,500 for the whole brief. Skip footprints under 100 m2 unless they stand on a visible street corner.
- 32 of the 41 heights are placeholders (`"height_source": "estimate"`). Check these against photos first, starting with Al Mirqab Tower: 9 m is almost certainly far too low for a building named a tower. List every height you change and its source.
- Use a small shared set of facade panels: sandstone, white render, tinted glass, parking deck.
- Name objects `WB_<osm id>`. Leave unnamed buildings unnamed.
