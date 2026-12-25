// Districts that come with the game, and their landmarks modelled in Blender (scripts/export_game_landmarks.py).
// Each model stands in for the extruded footprint of one OpenStreetMap building, and is drawn by the same facade
// shader as the rest of the city, so rooms light up at night and no extra draw calls are spent. If a model file is
// missing, the plain extrusions are used instead.
import { Matrix3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * `about` is the line under the name in the menu. `moor` is where boats set off: metres east and north of `home`, and heading.
 * Keys match DISTRICTS in geo.js. Models, if there are any, are in metres from `home`. `looks` gives the character of an area,
 * [west, east, south, north] in metres from home, to buildings between two heights.
 */
export const BUNDLED = {
  'West Bay': { about: 'Skyscrapers and the Corniche', moor: [-300, -620, .62], map: 'data/doha.json', models: 'models/landmarks.glb', home: { lat: 25.3175, lon: 51.5283 } },
  'Souq Waqif and Msheireb': { about: 'Old souq, fort and museums', map: 'data/msheireb.json', models: 'models/msheireb-landmarks.glb', home: { lat: 25.286921, lon: 51.527832 },
    looks: [{ look: 'mud', area: [215, 670, -125, 330], from: 0, to: 16 }, { look: 'pale', area: [-350, 215, -335, 200], from: 10, to: 100 }] },
  'Museums and the Corniche': { about: 'Islamic Art and National Museum', moor: [-230, 120, .8], map: 'data/museums.json', models: 'models/museums-landmarks.glb', home: { lat: 25.2953, lon: 51.5392 } },
  'The Pearl and Gewan Island': { about: 'Marina, canals and islands', moor: [250, 545, -.78], map: 'data/pearl.json', models: 'models/pearl-landmarks.glb', home: { lat: 25.364679, lon: 51.544022 },
    // Crystal Residence: the map has floors for only three of its blocks; published reports say six to seven storeys for all.
    raise: { to: 22, ids: [349, 350, 351, 352, 375, 377, 378, 379, 380, 381, 385].map((n) => 'way/1319896' + n) },
    looks: [{ look: 'riviera', area: [-900, 1950, -500, 2300], from: 0, to: 120 }, { look: 'venice', area: [-100, 330, 1180, 1640], from: 0, to: 40 },
      { look: 'pale', area: [-900, -370, 1280, 1700], from: 0, to: 40 }] },
  'Lusail': { about: 'Plaza towers and the stadium', map: 'data/lusail.json', models: 'models/lusail-landmarks.glb', home: { lat: 25.417545, lon: 51.50612 },
    names: { 'way/1100898654': 'Lusail Plaza Towers', 'relation/9489554': 'Lusail Stadium' },   // no English name in the map
    looks: [{ look: 'pale', area: [-2500, 3500, -4000, 1000], from: 0, to: 60 }] },
  'Hamad International Airport': { about: 'Terminal, runways and aircraft', map: 'data/airport.json', models: 'models/airport-landmarks.glb', home: { lat: 25.261305, lon: 51.613485 },
    // Placeholders that are plainly too tall: gatehouses at 30 m, and the low building round the mosque, which would bury its dome.
    raise: [{ to: 5, ids: ['way/212457703', 'way/212458157'] }, { to: 9, ids: ['way/288655200'] }, { to: 4, ids: ['way/767360278'] }],
    looks: [{ look: 'pale', area: [-2500, 2500, -2000, 4500], from: 0, to: 60 }] },
  'Aspire Zone and Aspire Park': { about: 'The Torch, stadium and lake', map: 'data/aspire.json', models: 'models/aspire-landmarks.glb', home: { lat: 25.262524, lon: 51.444747 },
    names: { 'way/770633250': 'The Torch (Aspire Tower)', 'way/770647025': null, 'way/770503863': null, 'way/770503864': null },   // null: more pieces of Villaggio, which is already a destination
    looks: [{ look: 'riviera', area: [-440, -30, -620, 30], from: 0, to: 20 }] },   // Villaggio
  'Katara Cultural Village': { about: 'Amphitheatre, mosques and beach', map: 'data/katara.json', models: 'models/katara-landmarks.glb', home: { lat: 25.360181, lon: 51.526437 },
    names: { 'relation/10670529': '21 High Street' },   // misspelt in the map
    looks: [{ look: 'mud', area: [-270, 200, -430, 180], from: 0, to: 14 }, { look: 'pale', area: [-400, -160, 90, 260], from: 14, to: 30 }] },
  'Old Doha Port and Mina District': { about: 'Pastel houses and cruise ship', map: 'data/old-doha-port.json', models: 'models/old-doha-port-landmarks.glb', home: { lat: 25.302055, lon: 51.551724 },
    looks: [{ look: 'venice', area: [-330, 420, -330, 330], from: 0, to: 20 }] },   // the pastel houses of the Mina District
  'West Walk': { about: 'Shops and cafes in Al Waab', map: 'data/west-walk.json', home: { lat: 25.251144, lon: 51.469788 },
    raise: { to: 20, ids: [1047374243, 1046525391, 1169316840, 1046542068, 1169316841, 1169316846, 1169316845, 1169316842, 1169316843, 1169316844].map((n) => 'way/' + n) },   // the main blocks: an estimate
    looks: [{ look: 'pale', area: [-200, 450, -330, 330], from: 15, to: 45 }] },
  // Tower 3 is the "Eye of Qatar": an oval drum on its side, modelled from photographs.
  'Qatar Airways Towers': { about: 'Airport Road and the Eye of Qatar', map: 'data/qatar-airways.json', models: 'models/qatar-airways-landmarks.glb', home: { lat: 25.26722, lon: 51.552681 }, names: { 'way/458166677': 'Eye of Qatar (Qatar Airways Tower 3)' } },
  // A desert, drawn by dunes.js instead of the city modules.
  'Inland Sea (Khor Al Adaid)': { about: 'Dune bashing and a desert camp', map: 'data/inland-sea.json', home: { lat: 24.654331, lon: 51.416791 } },
};
const BURJ_DOHA = 'way/1473564907';
const models = new Map();   // building id -> { home, parts: [{ geometry, matrix }] }
const extras = [];          // { home, geometry, matrix }: yachts and canopies, which replace nothing
const asked = new Map();    // file -> promise

/** Loads the models that belong to a map [west, south, east, north], once per visit. Never rejects: without models the city still works. */
export function loadLandmarks(bbox) {
  const here = ({ home: h }) => !Array.isArray(bbox) || (h.lon > bbox[0] && h.lon < bbox[2] && h.lat > bbox[1] && h.lat < bbox[3]);
  return Promise.all(Object.values(BUNDLED).filter((place) => place.models && here(place)).map((place) => {
    if (!asked.has(place.models)) asked.set(place.models, load(place));
    return asked.get(place.models);
  }));
}

async function load({ models: file, home }) {
  try {
    const { scene } = await new GLTFLoader().loadAsync(file);
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const id = o.userData.osm, part = { geometry: o.geometry, matrix: o.matrixWorld };
      if (id === 'extra') { extras.push({ home, ...part }); return; }
      if (!models.has(id)) models.set(id, { home, parts: [] });
      models.get(id).parts.push(part);
    });
  } catch (e) { console.warn('Landmark models not loaded:', e); asked.delete(file); }
}

/** Fits a parsed city to its landmarks and gives its districts their character. */
export function placeLandmarks(city) {
  placeBurjDoha(city);
  for (const { home, looks = [], raise, names = {} } of Object.values(BUNDLED)) {
    for (const b of city.buildings) if (b.id in names) b.name = names[b.id];
    for (const { to, ids } of [raise || []].flat()) for (const b of city.buildings) if (!b.heightKnown && ids.includes(b.id)) b.height = to;
    const [ox, oz] = offset(city, home);
    for (const { look, area: [w, e, s, n], from, to } of looks) for (const b of city.buildings) {
      const x = b.ring.reduce((t, p) => t + p[0], 0) / b.ring.length - ox, y = oz - b.ring.reduce((t, p) => t + p[1], 0) / b.ring.length;
      if (x > w && x < e && y > s && y < n && b.height >= from && b.height <= to) b.look = look;
    }
  }
  return city;
}

/**
 * OpenStreetMap has only the round plaza of Burj Doha (78 m across, no name or height). With the model at hand,
 * the plaza becomes paving and the building becomes the 45 m wide tower, so you can ride up to its walls.
 */
function placeBurjDoha(city) {
  const b = models.has(BURJ_DOHA) && city.buildings.find((q) => q.id === BURJ_DOHA);
  if (!b) return;
  const [ox, oz] = offset(city, BUNDLED['West Bay'].home), ring = Array.from({ length: 24 }, (_, i) => {
    const a = i / 24 * Math.PI * 2; return [ox + 4.5 + Math.cos(a) * 22.5, oz + 4.5 + Math.sin(a) * 22.5];
  });
  city.areas.push({ kind: 'paving', ring: b.ring, holes: [] });
  Object.assign(b, { name: b.name || 'Burj Doha', ring, holes: [], height: 238, heightKnown: true });
}

// The same projection as parseCity in geo.js.
const offset = ({ origin }, home) => [(home.lon - origin.lon) * 111320 * Math.cos(origin.lat * Math.PI / 180), (origin.lat - home.lat) * 110574];

/** Where boats set off in this city, if a good place has been chosen: { x, z, heading }. */
export function mooring(city) {
  for (const { home, moor } of Object.values(BUNDLED)) if (moor) {
    const b = city.bounds; const [ox, oz] = offset(city, home);
    if (ox > b.minX && ox < b.maxX && oz > b.minZ && oz < b.maxZ) return { x: ox + moor[0], z: oz - moor[1], heading: moor[2] };
  }
  return null;
}

/** Circles [x, z, r] that cover the boats lying at the quays, for other boats to bump into. */
export function mooredBoats(city) {
  const out = [], p = new Vector3();
  for (const { home, geometry: g, matrix } of extras) {
    const [ox, oz] = offset(city, home), b = city.bounds, e = matrix.elements;
    if (ox + e[12] < b.minX || ox + e[12] > b.maxX || oz + e[14] < b.minZ || oz + e[14] > b.maxZ) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox; if (min.y > 1) continue;   // hangs overhead
    const half = (max.z - min.z) / 2, n = Math.max(1, Math.round((max.x - min.x) / (half * 2)));
    for (let i = 0; i < n; i++) { p.set(min.x + (max.x - min.x) * (i + 0.5) / n, 0, 0).applyMatrix4(matrix); out.push([p.x + ox, p.z + oz, half]); }
  }
  return out;
}

/** Adds the model of building `id` to a facade buffer. Returns false if there is none. */
export function addLandmark(buf, id, city) {
  const model = city.origin && models.get(id); if (!model) return false;
  const [ox, oz] = offset(city, model.home);
  for (const part of model.parts) append(buf, part, ox, oz);
  return true;
}

/** Adds what stands on the map without being a building there. `bufferAt(x, z)` gives the facade buffer of a spot. */
export function addExtras(city, bufferAt) {
  if (!city.origin) return;
  const b = city.bounds;
  for (const e of extras) {
    const [ox, oz] = offset(city, e.home), x = ox + e.matrix.elements[12], z = oz + e.matrix.elements[14];
    if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) append(bufferAt(x, z), e, ox, oz);
  }
}

const at = new Vector3(), turn = new Matrix3();
function append(buf, { geometry, matrix }, ox, oz) {
  const { position: p, normal: n, uv, uv1, uv2, uv3 } = geometry.attributes, index = geometry.index, start = buf.count;
  turn.getNormalMatrix(matrix);
  // glTF turns v upside down, so every second value is read as 1 - v.
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i).applyMatrix4(matrix); const pos = [at.x + ox, at.y, at.z + oz];
    at.fromBufferAttribute(n, i).applyMatrix3(turn).normalize();
    buf.v(pos, [at.x, at.y, at.z], [1 - uv2.getY(i), uv3.getX(i), 1 - uv3.getY(i)], [uv.getX(i), 1 - uv.getY(i)], [Math.round(uv1.getX(i)), 1 - uv1.getY(i), Math.round(uv2.getX(i))]);
  }
  for (let i = 0; i < index.count; i += 3) buf.tri(start + index.getX(i), start + index.getX(i + 1), start + index.getX(i + 2));
}
