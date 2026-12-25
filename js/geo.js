// Turns OpenStreetMap data into the City object described in CONTRACT.md.
// Accepts GeoJSON (FeatureCollection) or raw Overpass JSON ("elements", from `out geom` or `out body; >; out skel`).

const M_LAT = 110574, M_LON = 111320;

// Drawn width in metres when OSM has no width or lanes tag.
const WIDTH = {
  motorway: 14, trunk: 13, primary: 11, secondary: 10, tertiary: 8.5, residential: 7, unclassified: 7,
  living_street: 6, service: 4.5, motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6,
  pedestrian: 6, cycleway: 3, footway: 2.4, path: 2.2, steps: 2.4, track: 3, busway: 5,
};
const FOOT = new Set(['pedestrian', 'cycleway', 'footway', 'path', 'steps', 'track', 'corridor']);
const SKIP = new Set(['proposed', 'construction', 'corridor', 'elevator', 'platform', 'raceway', 'razed', 'abandoned']);

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

// ---------- Overpass JSON -> GeoJSON features ----------
function overpassToFeatures(json) {
  const nodes = new Map(), out = [];
  for (const e of json.elements) if (e.type === 'node') nodes.set(e.id, [e.lon, e.lat]);
  const line = w => w.geometry ? w.geometry.filter(Boolean).map(p => [p.lon, p.lat])
    : (w.nodes || []).map(id => nodes.get(id)).filter(Boolean);
  const ways = new Map();
  for (const e of json.elements) if (e.type === 'way') ways.set(e.id, line(e));
  const closed = c => c.length > 3 && c[0][0] === c.at(-1)[0] && c[0][1] === c.at(-1)[1];

  for (const e of json.elements) {
    const t = e.tags; if (!t) continue;
    const properties = { ...t, id: `${e.type}/${e.id}` };
    if (e.type === 'node') out.push({ properties, geometry: { type: 'Point', coordinates: [e.lon, e.lat] } });
    if (e.type === 'way') {
      const c = ways.get(e.id); if (c.length < 2) continue;
      const poly = closed(c) && (!t.highway || t.area === 'yes') && t.natural !== 'coastline';
      out.push({ properties, geometry: poly ? { type: 'Polygon', coordinates: [c] } : { type: 'LineString', coordinates: c } });
    }
    if (e.type === 'relation' && t.type === 'multipolygon') {
      const rings = role => joinLines((e.members || []).filter(m => m.type === 'way' && (m.role || 'outer') === role)
        .map(m => m.geometry ? line(m) : ways.get(m.ref) || []).filter(c => c.length > 1)).filter(closed);
      const outer = rings('outer'), inner = rings('inner');
      if (outer.length) out.push({ properties, geometry: { type: 'MultiPolygon',
        coordinates: outer.map(o => [o, ...inner.filter(i => inside(i[0], o))]) } });
    }
  }
  return out;
}

// Join lines that share end points into longer chains.
function joinLines(lines) {
  const key = p => p[0].toFixed(7) + ',' + p[1].toFixed(7), pool = lines.map(l => l.slice()), done = [];
  while (pool.length) {
    let c = pool.pop(), grew = true;
    while (grew && key(c[0]) !== key(c.at(-1))) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const l = pool[i], a = key(l[0]), b = key(l.at(-1));
        if (a === key(c.at(-1))) c = c.concat(l.slice(1));
        else if (b === key(c[0])) c = l.concat(c.slice(1));
        else if (b === key(c.at(-1))) c = c.concat(l.slice().reverse().slice(1));
        else if (a === key(c[0])) c = l.slice().reverse().concat(c.slice(1));
        else continue;
        pool.splice(i, 1); grew = true; break;
      }
    }
    done.push(c);
  }
  return done;
}

export function inside(p, ring) {
  let r = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}

// ---------- coastline -> sea polygons ----------
// OSM draws coastlines with land on the left and sea on the right, so we follow each piece
// through the box and return along the box edge clockwise (in map terms) to the next piece.
function seaRings(lines, b) {
  const W = b.maxX - b.minX, H = b.maxZ - b.minZ, P = 2 * (W + H);
  const isIn = p => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ;
  const cross = (p, q) => { // where segment p(in)->q(out) leaves the box
    let t = 1;
    for (const [i, lo, hi] of [[0, b.minX, b.maxX], [1, b.minZ, b.maxZ]]) {
      const d = q[i] - p[i];
      if (d > 0 && q[i] > hi) t = Math.min(t, (hi - p[i]) / d);
      if (d < 0 && q[i] < lo) t = Math.min(t, (lo - p[i]) / d);
    }
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  // Distance clockwise round the box from the north-west corner (z grows southwards).
  const at = ([x, z]) => {
    const e = [[Math.abs(z - b.minZ), x - b.minX], [Math.abs(x - b.maxX), W + z - b.minZ],
      [Math.abs(z - b.maxZ), W + H + b.maxX - x], [Math.abs(x - b.minX), 2 * W + H + b.maxZ - z]];
    return e.sort((p, q) => p[0] - q[0])[0][1];
  };
  const corners = [[0, [b.minX, b.minZ]], [W, [b.maxX, b.minZ]], [W + H, [b.maxX, b.maxZ]], [2 * W + H, [b.minX, b.maxZ]]];
  const pieces = [], rings = [];
  for (const l of lines) {
    let cur = null;
    if (isIn(l[0])) cur = [l[0]];
    for (let i = 1; i < l.length; i++) {
      const p = l[i - 1], q = l[i];
      if (isIn(p) && isIn(q)) cur.push(q);
      else if (isIn(p)) { cur.push(cross(p, q)); pieces.push(cur); cur = null; }
      else if (isIn(q)) cur = [cross(q, p), q];
    }
    if (cur && cur.length > 2 && cur[0][0] === cur.at(-1)[0] && cur[0][1] === cur.at(-1)[1]) continue; // an island
    if (cur && cur.length > 1) pieces.push(cur);
  }
  const left = new Set(pieces);
  while (left.size) {
    const first = left.values().next().value, ring = []; let c = first;
    for (let guard = 0; guard < 500; guard++) {
      ring.push(...c); left.delete(c);
      const from = at(c.at(-1)), ahead = p => ((at(p[0]) - from) % P + P) % P;
      let next = first, best = ahead(first);
      for (const p of left) if (ahead(p) < best) { best = ahead(p); next = p; }
      for (const [d, p] of corners.map(([s, p]) => [((s - from) % P + P) % P, p]).sort((p, q) => p[0] - q[0])) if (d < best) ring.push(p);
      if (next === first) break;
      c = next;
    }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

// ---------- main entry ----------
export function parseCity(json) {
  if (typeof json === 'string') json = JSON.parse(json);
  const features = json?.elements ? overpassToFeatures(json) : json?.features;
  if (!Array.isArray(features)) throw new Error('This is not GeoJSON or Overpass JSON.');

  // Bounds: the file's own bbox, otherwise the middle 96% of road points (long roads stick out of extracts).
  let box = Array.isArray(json.bbox) && json.bbox.length === 4 ? json.bbox : null;
  if (!box) {
    const xs = [], ys = [];
    for (const f of features) {
      const g = f.geometry; if (!g) continue;
      const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates[0] : [];
      for (const p of pts) { xs.push(p[0]); ys.push(p[1]); }
    }
    if (!xs.length) throw new Error('No map shapes found in this file.');
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (a, t) => a[Math.floor((a.length - 1) * t)];
    box = [q(xs, .02), q(ys, .02), q(xs, .98), q(ys, .98)];
  }
  if (Math.abs(box[0]) > 180 || Math.abs(box[1]) > 90) throw new Error('Coordinates must be longitude and latitude (WGS84).');

  const origin = { lon: (box[0] + box[2]) / 2, lat: (box[1] + box[3]) / 2 };
  const kx = M_LON * Math.cos(origin.lat * Math.PI / 180);
  const xy = c => [(c[0] - origin.lon) * kx, -(c[1] - origin.lat) * M_LAT];
  const bounds = { minX: (box[0] - origin.lon) * kx, maxX: (box[2] - origin.lon) * kx,
    minZ: -(box[3] - origin.lat) * M_LAT, maxZ: -(box[1] - origin.lat) * M_LAT };
  if (Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) > 9000) throw new Error('This area is over 9 km wide. Export a smaller one.');

  const ringOf = c => {
    const r = c.map(xy).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > .05);
    if (r.length > 1 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < .05) r.pop();
    return r;
  };
  const roads = [], buildings = [], trees = [], areas = [], coast = [];

  const addTree = (p, t, row = false) => {
    const s = `${t.species || ''} ${t.genus || ''} ${t.taxon || ''} ${t.leaf_type || ''} ${t['species:en'] || ''}`.toLowerCase();
    const broad = /broad|ficus|acacia|azadirachta|neem|albizia|conocarpus|prosopis/.test(s) && !/palm|phoenix|washingtonia/.test(s);
    trees.push({ x: p[0], z: p[1], kind: broad ? 'broad' : 'palm', height: num(t.height) || (broad ? 6 : 8), row });
  };

  features.forEach((f, i) => {
    const g = f.geometry, t = f.properties || {}; if (!g?.coordinates) return;
    const id = String(t.id || f.id || t['@id'] || i);
    const name = (t['name:en'] || t.name || t['name:ar'] || '').split(';')[0].trim() || null;

    if (g.type === 'Point') { if (t.natural === 'tree') addTree(xy(g.coordinates), t); return; }

    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of lines) {
      const pts = ringOf([...l]); if (pts.length < 2) continue;
      if (t.natural === 'coastline') coast.push(l.map(xy));
      else if (t.natural === 'tree_row') { // a mapped row: OSM gives the line, so trees stand along it every 8 m
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
          for (let s = 0; s < d; s += 8) addTree([a[0] + (b[0] - a[0]) * s / d, a[1] + (b[1] - a[1]) * s / d], t, true);
        }
      } else if (t.aeroway === 'runway' || t.aeroway === 'taxiway') { // taxiway widths are rarely mapped: 23 m is the usual size for large aircraft
        const runway = t.aeroway === 'runway';
        roads.push({ id, kind: t.aeroway, name: runway ? `Runway ${t.ref || ''}`.trim() : null, nameAr: null, width: Math.min(60, num(t.width) || (runway ? 45 : 23)),
          bridge: false, tunnel: false, foot: true, oneway: false, pts });
      } else if (t.highway && !SKIP.has(t.highway)) {
        const lanes = num(t.lanes), base = WIDTH[t.highway] || 6;
        roads.push({ id, kind: t.highway, name, nameAr: t['name:ar'] || (/[\u0600-\u06ff]/.test(t.name || '') ? t.name : null),
          width: Math.min(28, num(t.width) || (lanes && !FOOT.has(t.highway) ? Math.max(4, lanes * 3.4) : base)),
          bridge: !!t.bridge && t.bridge !== 'no',
          tunnel: (!!t.tunnel && t.tunnel !== 'no') || t.indoor === 'yes' || num(t.layer) < 0,
          foot: FOOT.has(t.highway), oneway: t.oneway === 'yes', pts });
      }
    }

    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    polys.forEach((poly, k) => {
      const ring = ringOf(poly[0]), holes = poly.slice(1).map(ringOf).filter(h => h.length > 2);
      if (ring.length < 3) return;
      const part = t['building:part'] && t['building:part'] !== 'no';
      if ((t.building && t.building !== 'no') || part) {
        if (t.location === 'underground' || num(t.layer) < 0) return;
        const levels = num(t['building:levels']) ?? num(t.levels);
        const known = num(t.height) ?? num(t['building:height']) ?? (levels ? levels * 3.5 + 1 : null);
        // No height in OSM: a modest guess by building type, flagged so that it can be told apart.
        const guess = { roof: 4, kiosk: 3.5, house: 7.5, villa: 7.5, mosque: 10, apartments: 18, hotel: 40, office: 30, retail: 9 }[t.building] ?? 9;
        buildings.push({ id: id + (k ? '-' + k : ''), name, kind: t.building || 'part', ring, holes,
          height: Math.min(420, known || guess), heightKnown: !!known,
          minHeight: num(t.min_height) ?? (num(t['building:min_level']) || 0) * 3.5 });
      } else {
        const kind = t.natural === 'water' || t.natural === 'bay' || t.waterway || t.water || t.leisure === 'swimming_pool' ? 'water'
          : /^(park|garden|pitch|golf_course)$/.test(t.leisure) || /^(grass|recreation_ground|meadow|village_green)$/.test(t.landuse) || /^(grassland|scrub|wood)$/.test(t.natural) ? 'grass'
          : /^(beach|sand)$/.test(t.natural) ? 'sand'
          : t.highway || t.aeroway === 'apron' || t.amenity === 'parking' || t.place === 'square' || t.man_made === 'pier' ? 'paving' : null;
        if (kind) areas.push({ kind, ring, holes, full: !!t.derived && holes.length > 0 });   // full: a ready-made sea with islands, drawn as it is
      }
    });
  });

  // The bundled file ships its sea already closed (tagged `derived`), so don't fill it twice.
  if (!features.some(f => f.properties?.derived)) for (const ring of seaRings(joinLines(coast), bounds)) areas.push({ kind: 'water', ring, holes: [], sea: true });
  if (!roads.length) throw new Error('No streets (highway=…) found in this file.');

  const overpasses = liftFootbridges(roads);
  return { origin, bounds, roads, overpasses, buildings, trees, areas, spawn: pickSpawn(roads, buildings, bounds) };
}

// Start on a long named road close to the middle, facing along it.
function pickSpawn(roads, buildings, b) {
  let best = null, score = -1e9;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, half = Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
  for (const r of roads) {
    if (r.tunnel || r.bridge || r.kind === 'steps') continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], c = r.pts[i], d = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const x = (a[0] + c[0]) / 2, z = (a[1] + c[1]) / 2;
      const s = Math.min(d, 120) + (r.name ? 40 : 0) + (r.foot ? -30 : 0) - 90 * Math.hypot(x - cx, z - cz) / half;
      if (s > score && !buildings.some(q => inside([x, z], q.ring))) { score = s; best = { x, z, heading: Math.atan2(c[0] - a[0], -(c[1] - a[1])) }; }
    }
  }
  return best || { x: cx, z: cz, heading: 0 };
}

/** Takes the footbridges that cross a road out of `roads`: they hang over the traffic instead of being painted across it. */
function liftFootbridges(roads) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  const over = roads.filter(r => {
    if (!r.bridge || !r.foot || r.tunnel || r.kind === 'steps') return false;
    let L = 0; for (let i = 1; i < r.pts.length; i++) L += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
    return L > 15 && L < 400 && roads.some(q => !q.foot && !q.tunnel && !q.bridge && q.pts.some((d, k) => k && r.pts.some((b, i) => i && cross(r.pts[i - 1], b, q.pts[k - 1], d))));
  });
  for (const r of over) roads.splice(roads.indexOf(r), 1);
  return over;
}

// ---------- live queries, for when the page runs on a host that may call Overpass ----------
export const DISTRICTS = {
  'West Bay': [25.3160, 51.5240, 25.3260, 51.5340],
  'Souq Waqif and Msheireb': [25.2840, 51.5240, 25.2910, 51.5370],
  'Museums and the Corniche': [25.2838, 51.5330, 25.2992, 51.5525],
  'Katara Cultural Village': [25.3535, 51.5190, 25.3645, 51.5315],
  'The Pearl and Gewan Island': [25.3610, 51.5350, 25.3860, 51.5635],
  'Hamad International Airport': [25.2490, 51.5890, 25.2965, 51.6275],
  'Lusail': [25.3806, 51.4885, 25.4225, 51.5330],
  'Old Doha Port and Mina District': [25.2955, 51.5440, 25.3070, 51.5610],
  'West Walk': [25.2475, 51.4640, 25.2555, 51.4760],
  'Qatar Airways Towers': [25.2635, 51.5480, 25.2705, 51.5580],
  'Education City': [25.3090, 51.4300, 25.3210, 51.4450],
  'Aspire Zone and Aspire Park': [25.2535, 51.4282, 25.2700, 51.4530],
};

export function overpassQuery([s, w, n, e]) {
  return `[out:json][timeout:60][bbox:${s},${w},${n},${e}];
(
  way[highway];
  way[building]; relation[building][type=multipolygon];
  node[natural=tree]; way[natural=tree_row];
  way[natural~"^(water|coastline|beach)$"]; relation[natural=water];
  way[leisure~"^(park|garden|pitch)$"]; way[landuse=grass];
);
out geom;`;   // not `out tags geom`, which leaves out the outlines of multipolygons: stadiums, malls, courtyard blocks
}

export async function fetchOverpass(bbox) {
  const body = 'data=' + encodeURIComponent(overpassQuery(bbox));
  let last;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee']) {
    try {
      const r = await fetch(host + '/api/interpreter', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) throw new Error('Overpass answered ' + r.status);
      const j = await r.json();
      j.bbox = [bbox[1], bbox[0], bbox[3], bbox[2]];
      return j;
    } catch (e) { last = e; }
  }
  throw last;
}
