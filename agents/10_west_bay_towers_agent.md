# Sub-Agent 10: Other West Bay Towers
Model the 24 West Bay towers that brief 01 does not cover, plus the Bridge Towers podium. Work from the entries with `"brief": "10"` in `schemas/west_bay_buildings.json`.

## Towers
East and north are metres from the Burj Doha origin. Heights are from OpenStreetMap.

| Building | Height (m) | East, north | OSM id |
| --- | --- | --- | --- |
| Al Faisal Tower | 227 | -199, 892 | way/153463301 |
| Unnamed | 227 | -272, 225 | way/337864779 |
| Navigation Tower | 209 | -124, 441 | way/153463373 |
| Unnamed twin, west (on the Bridge Towers podium) | 208 | -227, 764 | way/299542431 |
| Unnamed twin, east (on the Bridge Towers podium) | 208 | -141, 765 | way/684479382 |
| Unnamed | 200 | 548, 751 | way/153463328 |
| North Oil Qatar | 190 | -282, 59 | way/539720306 |
| Woqod Tower | 172 | 182, 373 | way/153463379 |
| Ministry of Endowment and Islamic Affairs | 155 | 94, 201 | way/299890059 |
| Public Prosecution | 150 | 94, 79 | way/769010418 |
| Unnamed | 130 | 235, 445 | way/875854372 |
| Unnamed | 125 | -379, 865 | way/299542432 |
| State Audit Bureau | 120 | -318, 200 | way/490600989 |
| Ministry of Municipality, Planning Affairs | 119 | 580, 939 | way/312365035 |
| Unnamed | 117 | 207, 284 | way/299890058 |
| Unnamed | 110 | -381, 920 | way/490597731 |
| Unnamed | 110 | -292, -65 | way/539720304 |
| Al Reem Tower | 100 | -209, 941 | way/200584144 |
| Al Wusail | 100 | -390, 337 | way/539846093 |
| Adagio Premium ApartHotel | 95 | -379, 788 | way/299542429 |
| National Planning Council | 85 | -220, 258 | way/490600990 |
| Public Works Authority (Ashghal) | 71 | 344, 371 | way/299890057 |
| Ministry of Justice | 71 | 393, 467 | way/299890062 |
| Qatar General Electricity & Water Corporation | 67 | 390, 413 | way/299890061 |

## Rules
- Extrude `footprint_en` to `height_m`. Do not substitute a box for the real footprint.
- Budget: <= 300 tris per tower, <= 5,000 for the whole brief.
- Spend triangles on the silhouette (setbacks, crown, sloped top). Windows, mullions and fins go in the atlas and normal map.
- Shape crowns and facades from reference photos. With no reference, keep a plain extrusion and list the building as unverified; do not invent a crown.
- Give the twins one shared mesh design. Start both at the podium roof (10 m) and keep their tops at 208 m.
- Name objects `WB_<osm id>`, for example `WB_way_153463301`. Leave unnamed buildings unnamed; do not guess names.
