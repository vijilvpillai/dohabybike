// Things with a face of their own on top of the plain map: footbridges over roads, railings on bridges over water,
// Woqod petrol stations and Tea Time outlets. Everything is merged into two meshes, plus one small sign texture per brand.
//
// The world is flat, so a footbridge is scenery that you ride under, and a road bridge stays at street level.
// Where things are comes from OpenStreetMap. Bridge heights, pumps and signs are drawn from photographs, not measured.
import * as THREE from 'three';

const DECK = 5.6;   // clear height under a footbridge, m

/** Collects coloured geometry into one buffer. */
class Heap {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  add(g, color) {
    const o = this.p.length / 3, a = g.attributes, k = new THREE.Color(color);
    for (let j = 0; j < a.position.count; j++) { this.p.push(a.position.getX(j), a.position.getY(j), a.position.getZ(j)); this.n.push(a.normal.getX(j), a.normal.getY(j), a.normal.getZ(j)); this.c.push(k.r, k.g, k.b); }
    if (g.index) for (const q of g.index.array) this.i.push(o + q); else for (let j = 0; j < a.position.count; j++) this.i.push(o + j);
    g.dispose();
  }
  /** A box from (x0, y0, z0) to its far corner, turned by `m`. */
  box(m, x, y, z, w, h, d, color) { this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(m), color); }
  beam(m, a, b, t, color) { const v = b.clone().sub(a), L = v.length(); this.add(new THREE.BoxGeometry(t, L, t).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).applyMatrix4(m), color); }
  mesh(material, name) {
    if (!this.i.length) { material.dispose(); return null; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, material); m.name = name; return m;
  }
}
const frame = (x, z, ux, uz) => new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-uz, 0, ux)).setPosition(x, 0, z);   // local x runs along (ux, uz)
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

// ---------------------------------------------------------------- brands

const WOQOD = ['way/618346531', 'way/1032371122', 'way/1032371123', 'way/1112405074'];
const TEA = [{ id: 'way/1223202651' }, { lat: 25.26337, lon: 51.43026 }];   // the second is a point in the map, without a building of its own
const BLUE = '#2450c8', GREEN = '#2fa53c', RAIL = '#22357c';

/** Names and shapes the brand sites before the city is built. */
export function prepareExtras(city) {
  for (const b of city.buildings) {
    if (WOQOD.includes(b.id)) Object.assign(b, { name: 'Woqod petrol station', kind: 'roof', height: 6.4, minHeight: 0, drawn: true });
    if (b.id === TEA[0].id) Object.assign(b, { name: 'Tea Time', kind: 'kiosk' }, b.heightKnown ? {} : { height: 5 });   // a single kiosk: the usual guess of 9 m would make it a tower
  }
  const o = city.origin, b = city.bounds, { lat, lon } = TEA[1], x = (lon - o.lon) * 111320 * Math.cos(o.lat * Math.PI / 180), z = -(lat - o.lat) * 110574;
  if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
    const home = city.buildings.find((q) => inside(q.ring, x, z));
    if (home) { // the shop is one corner of a larger block: the corner closest to the mapped point, 12 m by 9 m
      if (!home.heightKnown) home.height = 6.2;
      const R = home.ring, n = R.length; let k = 0; R.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(R[k][0] - x, R[k][1] - z)) k = i; });
      const P = R[k], to = (q, far) => { const L = Math.hypot(q[0] - P[0], q[1] - P[1]), t = Math.min(far, L) / L; return [(q[0] - P[0]) * t, (q[1] - P[1]) * t]; }, u = to(R[(k + 1) % n], 12), w = to(R[(k + n - 1) % n], 9);
      home.name ||= 'Tea Time'; city.tea = { ring: [P, [P[0] + u[0], P[1] + u[1]], [P[0] + u[0] + w[0], P[1] + u[1] + w[1]], [P[0] + w[0], P[1] + w[1]]], height: home.height };
    }
    else { const ring = [[x - 5, z - 3.5], [x + 5, z - 3.5], [x + 5, z + 3.5], [x - 5, z + 3.5]]; city.buildings.push({ id: 'extra/tea-time', name: 'Tea Time', kind: 'kiosk', ring, holes: [], height: 5, heightKnown: false, minHeight: 0 }); }
  }
  return city;
}

// Tea Time's front, after a photograph of an outlet in Doha: glossy black, Sadu weaving in glowing dots, white lettering.
const ARABIC = '"Geeza Pro","Noto Kufi Arabic","Noto Sans Arabic","Segoe UI",Arial,sans-serif';
function sadu(c, x, y, d, seed) { // four stepped lobes round a crossing, with a yellow thread running through
  const dot = (u, v, color) => { c.fillStyle = color; c.beginPath(); c.arc(x + (u + v * .34) * d, y + (v + u * .22) * d, d * .4, 0, 7); c.fill(); };
  for (let u = -7; u <= 7; u++) for (let v = -7; v <= 7; v++) {
    const a = Math.abs(u), b = Math.abs(v); if (a < 1 || b < 1 || a + b > 9 || (a > 5 && b % 2) || (b > 5 && a % 2)) continue;
    const q = Math.abs(Math.sin(u * 12.9 + v * 78.2 + seed) * 43758.5) % 1, mid = Math.abs(u - v) < 2;
    dot(u, v, mid && q > .35 ? '#ffd24a' : q > .72 ? '#ff7a2c' : q > .5 ? '#f2452a' : '#d9232b');
  }
  for (let k = -12; k <= 12; k++) dot(k, k * .95, '#ffe14d');
}
function emblem(c, x, y, h) {
  c.save(); c.translate(x, y); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = h * .035; c.lineCap = 'round';
  c.beginPath(); c.ellipse(0, 0, h * .31, h * .46, 0, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(-h * .05, -h * .3); c.quadraticCurveTo(h * .02, -h * .38, h * .06, -h * .28); c.bezierCurveTo(-h * .12, -h * .12, h * .2, h * .02, h * .1, h * .28); c.lineTo(-h * .12, h * .28); c.bezierCurveTo(-h * .2, h * .02, h * .1, -h * .1, -h * .05, -h * .3); c.stroke();
  c.beginPath(); c.moveTo(h * .1, -h * .02); c.quadraticCurveTo(h * .24, -h * .06, h * .2, -h * .22); c.moveTo(-h * .12, h * .02); c.quadraticCurveTo(-h * .26, h * .1, -h * .15, h * .2); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'top'; c.font = `600 ${h * .27}px Georgia,"Times New Roman",serif`; c.fillText('TeaTime', 0, h * .54); c.restore();
}
function teaPicture(kind, w, h, high) { // `w` and `h` in metres
  const el = document.createElement('canvas'), H = high ? 384 : 192, W = Math.round(Math.min(high ? 2048 : 1024, Math.max(H, H * w / h))); el.width = W; el.height = H; const c = el.getContext('2d'), k = H / 384, U = W / k;
  c.scale(k, k);
  if (kind === 'front') {
    const g = c.createLinearGradient(0, 0, U, 384); g.addColorStop(0, '#17181a'); g.addColorStop(.5, '#0a0a0b'); g.addColorStop(1, '#1b1c1f'); c.fillStyle = g; c.fillRect(0, 0, U, 384);
    c.fillStyle = '#ffffff0d'; for (let x = 150; x < U; x += 150) c.fillRect(x, 0, 2, 384);                 // joints of the panels
    const side = U > 620 ? 205 : 0, mid = (U - side) / 2, n = U > 900 ? 3 : 2, d = U < 450 ? 5.2 : 7.4;
    for (let i = 0; i < n; i++) sadu(c, mid + (i - (n - 1) / 2) * Math.min(d * 30, (U - side) / n), 122 + (n > 2 && i === 1 ? 26 : 0), d, i * 7);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; let f = 104; c.font = `700 ${f}px ${ARABIC}`; f = Math.min(f, f * (U - side) * .8 / c.measureText('وقت الشاي').width); c.font = `700 ${f}px ${ARABIC}`; c.shadowColor = '#ffffffaa'; c.shadowBlur = 14 * k; c.fillText('وقت الشاي', mid, 300); c.shadowBlur = 0;
    if (side) emblem(c, U - 118, 210, 160);
  } else { // glass with a warm room behind it
    const g = c.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#8a5526'); g.addColorStop(.35, '#d99a4e'); g.addColorStop(.75, '#7d4b22'); g.addColorStop(1, '#2a1a10'); c.fillStyle = g; c.fillRect(0, 0, U, 384);
    c.fillStyle = '#5a3517'; for (let y = 8; y < 74; y += 15) c.fillRect(0, y, U, 6);                         // slatted ceiling
    for (let x = 70; x < U; x += 130) { c.fillStyle = '#15100c'; c.fillRect(x - 1, 60, 3, 44); c.beginPath(); c.moveTo(x - 26, 122); c.lineTo(x + 26, 122); c.lineTo(x + 7, 100); c.lineTo(x - 7, 100); c.fill(); c.fillStyle = '#fff0c4'; c.fillRect(x - 18, 122, 36, 6); }
    c.fillStyle = '#2b1a10'; c.fillRect(0, 262, U, 70); c.fillStyle = '#c9803a'; c.fillRect(0, 256, U, 8);     // counter
    c.fillStyle = '#ffffff30'; for (let x = 10, i = 0; x < U; x += 14, i++) for (let y = 150; y < 250; y += 14) if ((i * 7 + y) % 5 < 2 && x % 260 < 80) c.fillRect(x, y, 8, 8);
    c.fillStyle = '#0c0c0d'; const n = Math.max(2, Math.round(U / 230)); for (let i = 0; i <= n; i++) c.fillRect(i * U / n - 7, 0, 14, 384); c.fillRect(0, 0, U, 10); c.fillRect(0, 366, U, 18);
    emblem(c, U / n / 2, 180, 120);
  }
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = high ? 8 : 2; return new THREE.MeshBasicMaterial({ map: t });
}

function signs(high) {
  const make = (w, h, paint, clear = false) => { const el = document.createElement('canvas'), k = high ? 1 : .5; el.width = w * k; el.height = h * k; const c = el.getContext('2d'); c.scale(k, k); paint(c, w, h); const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = high ? 8 : 2; return new THREE.MeshBasicMaterial({ map: t, transparent: clear }); };
  const F = '"Readex Pro",Arial,sans-serif', text = (c, t, x, y, size, font = F, color = '#fff') => { c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${size}px ${font}`; c.fillText(t, x, y); };
  const flower = (c, x, y, r) => { // five green petals with white veins
    for (let i = 0; i < 5; i++) { c.save(); c.translate(x, y); c.rotate(i * Math.PI * .4 + .06); c.beginPath(); c.moveTo(0, 0); c.lineTo(-r * .34, -r * .42); c.quadraticCurveTo(-r * .16, -r * .78, 0, -r); c.quadraticCurveTo(r * .16, -r * .78, r * .34, -r * .42); c.closePath(); c.fillStyle = i % 2 ? '#58b530' : '#3f9f2c'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = r * .05; c.stroke(); for (const q of [-.16, 0, .16]) { c.beginPath(); c.moveTo(0, 0); c.lineTo(r * q, -r * .62); c.lineWidth = r * .03; c.stroke(); } c.restore(); }
    const g = c.createRadialGradient(x, y, 0, x, y, r * .4); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * .4, 0, 7); c.fill();
  };
  return {
    name: make(640, 128, (c) => { text(c, 'WOQOD', 240, 68, 92); flower(c, 540, 66, 56); }, true),
    badge: make(512, 256, (c) => { c.beginPath(); c.ellipse(256, 128, 246, 118, 0, 0, 7); c.fillStyle = GREEN; c.fill(); c.beginPath(); c.ellipse(256, 128, 224, 98, 0, 0, 7); c.fillStyle = BLUE; c.fill(); text(c, 'WOQOD', 122, 132, 43); flower(c, 256, 126, 46); text(c, 'وقود', 384, 126, 68, ARABIC); }, true),
    pylon: make(256, 1152, (c, w, h) => {
      const stone = c.createLinearGradient(0, 0, w, 0); stone.addColorStop(0, '#c9ab90'); stone.addColorStop(1, '#a98d76'); c.fillStyle = stone; c.fillRect(0, 0, w, h);
      const shield = (y0, y1, top) => { c.fillStyle = BLUE; c.beginPath(); if (top) { c.moveTo(0, 0); c.lineTo(w, 0); } else { c.moveTo(w / 2, y0 - 54); c.lineTo(w, y0); } c.lineTo(w, y1); c.lineTo(w / 2, y1 + 60); c.lineTo(0, y1); if (!top) c.lineTo(0, y0); c.fill(); };
      shield(0, 370, true); shield(480, 640); flower(c, w / 2, 135, 92); text(c, 'وقود', w / 2, 262, 92, ARABIC); text(c, 'WOQOD', w / 2, 338, 60);
      ['٢٤ ساعة', 'متجر', 'صراف آلي'].forEach((t, i) => text(c, t, w / 2, 492 + i * 62, 40, ARABIC));
      c.strokeStyle = '#1b2c6b'; c.lineWidth = 4; for (const y of [760, 850]) { c.beginPath(); c.moveTo(w / 2, y - 60); c.lineTo(w - 14, y); c.lineTo(w / 2, y + 62); c.lineTo(14, y); c.closePath(); c.moveTo(14, y); c.lineTo(14, y + 60); c.lineTo(w / 2, y + 122); c.lineTo(w - 14, y + 60); c.lineTo(w - 14, y); c.stroke(); }
      c.fillStyle = '#1b2f86'; c.fillRect(0, h - 46, w, 46);
    }),
    sidra: make(320, 512, (c, w, h) => { c.fillStyle = '#e8461c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 5; i++) { c.save(); c.translate(80, 150); c.rotate(i * 1.257); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, -30, 11, 28, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = '#ffb13b'; c.beginPath(); c.arc(80, 150, 8, 0, 7); c.fill(); c.fillStyle = '#5fb336'; c.beginPath(); c.arc(98, 226, 22, 0, 7); c.fill(); text(c, 'سدرة', 212, 138, 74, ARABIC, '#b9d92b'); text(c, 'Sidra', 212, 214, 62, F, '#b9d92b'); ['مأكولات طازجة', 'مخبز', 'تسلية'].forEach((t, i) => text(c, t, w / 2 + 30, 310 + i * 52, 34, ARABIC)); }),
  };
}

// ---------------------------------------------------------------- build

/** `surfaces` answers what lies at a point. Returns { meshes, walls, posts, counts, setNight }. */
export function buildExtras(city, surfaces, high) {
  const solid = new Heap(), glow = new Heap(), walls = [], posts = [], signMeshes = [], material = signs(high), used = new Set(), lit = [], counts = { footbridges: 0, railings: 0, woqod: 0, tea: 0 };
  const under = (x, z) => surfaces.surfaceAt(x, z), blocked = (x, z) => under(x, z).type === 'asphalt' || under(x, z).type === 'water' || city.buildings.some((b) => Math.abs(b.ring[0][0] - x) < 200 && Math.abs(b.ring[0][1] - z) < 200 && inside(b.ring, x, z));
  const sign = (kind, m, x, y, z, w, h, turn = 0) => { used.add(kind); const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(turn).translate(x, y, z).applyMatrix4(m), material[kind]); s.name = 'sign'; signMeshes.push(s); };
  const GREY = '#7f8488', DARK = '#4b4f54', PALE = '#c9ccce';

  for (const r of city.overpasses || []) {
    counts.footbridges++; const P = r.pts, W = 1.9;
    for (let i = 1; i < P.length; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az); if (L < .5) continue; const m = frame(ax, az, (bx - ax) / L, (bz - az) / L), y = DECK;
      solid.box(m, L / 2, y + .3, 0, L + .4, .6, W * 2 + .3, GREY); solid.box(m, L / 2, y + 3.35, 0, L + .8, .3, W * 2 + .7, DARK);
      const n = Math.max(1, Math.round(L / 3.4)), s = L / n;
      for (const e of [-1, 1]) {
        solid.box(m, L / 2, y + .95, W * e, L, .7, .08, PALE); solid.box(m, L / 2, y + 1.36, W * e, L, .08, .14, DARK);
        for (let k = 0; k < n; k++) { solid.beam(m, v3(k * s, y + .6, W * e), v3((k + .5) * s, y + 3.2, W * e), .16, GREY); solid.beam(m, v3((k + .5) * s, y + 3.2, W * e), v3((k + 1) * s, y + .6, W * e), .16, GREY); }
      }
      glow.box(m, L / 2, y + 3.17, 0, L, .05, .22, '#ffe9c4');
      for (let q = 0, k = Math.floor(L / 26); q <= k; q++) { // columns, only where they stand clear of the traffic
        if (!k || !q) continue; const t = q / (k + 1) * L, x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L; if (blocked(x, z)) continue;
        solid.add(new THREE.CylinderGeometry(.45, .5, y, 14).translate(t, y / 2, 0).applyMatrix4(m), PALE); posts.push([x, z, .5]);
      }
    }
    for (const [p, q] of [[P[0], P[1]], [P.at(-1), P.at(-2)]]) { // a tower with a lift, and a covered stair down beside the road
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L; let m, at;
      const fits = [0, 2.2, -2, 4.4, -4, 6.5].some((d) => { m = frame(p[0] + ux * d, p[1] + uz * d, ux, uz); at = (x, z) => { const t = v3(x, 0, z).applyMatrix4(m); return [t.x, t.z]; }; return ![[-4, -2], [-4, 2], [-.2, 2], [-.2, -2], [-2, 0]].some(([x, z]) => blocked(...at(x, z))); });
      if (!fits) continue; counts.towers = (counts.towers || 0) + 1;
      solid.box(m, -2.1, 4.9, 0, 4.4, 9.8, 4.6, GREY); solid.box(m, -2.1, 9.95, 0, 4.9, .3, 5.1, DARK); for (const e of [-1, 1]) for (let k = 0; k < 8; k++) solid.box(m, -2.1, 1.2 + k * 1.1, 2.33 * e, 3.6, .12, .06, DARK); solid.box(m, -4.33, 1.2, 0, .06, 2.4, 1.6, '#20262b');
      const c = [[-4.3, -2.3], [.1, -2.3], [.1, 2.3], [-4.3, 2.3]].map(([x, z]) => at(x, z)); walls.push({ ring: c });
      for (const e of [1, -1]) {
        if ([4, 7, 10, 13].some((d) => blocked(...at(-2.1, d * e)))) continue;
        solid.beam(m, v3(-2.1, DECK + .2, 2.3 * e), v3(-2.1, .1, 13.5 * e), .32, DARK); for (const x of [-3.2, -1]) { solid.beam(m, v3(x, DECK + 1.2, 2.3 * e), v3(x, 1.1, 13.5 * e), .1, PALE); solid.beam(m, v3(x, DECK + .1, 2.3 * e), v3(x, .05, 13.5 * e), .2, GREY); }
        for (let k = 0; k < 16; k++) { const t = (k + .5) / 16; solid.box(m, -2.1, (DECK + .2) * (1 - t) + .08, (2.3 + 11.2 * t) * e, 2.1, .1, .62, PALE); }
        walls.push({ ring: [[-3.3, 2.3 * e], [-.9, 2.3 * e], [-.9, 13.6 * e], [-3.3, 13.6 * e]].map(([x, z]) => at(x, z)) }); break;
      }
    }
  }

  // Railings along the edges of bridges, wherever there is water beside them.
  for (const r of city.roads) {
    if (!r.bridge || r.tunnel || r.kind === 'steps' || /runway|taxiway/.test(r.kind)) continue; let any = false; const w = r.width / 2 + (r.foot ? .12 : .35);
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue; const ux = (bx - ax) / L, uz = (bz - az) / L, m = frame(ax, az, ux, uz), n = Math.max(1, Math.round(L / 3)), s = L / n;
      for (const e of [-1, 1]) for (let k = 0; k < n; k++) {
        const t = (k + .5) * s, x = ax + ux * t - uz * (w + 1.2) * e, z = az + uz * t + ux * (w + 1.2) * e; if (under(x, z).type !== 'water') continue; any = true;
        if (r.foot) { solid.box(m, t, 1.05, w * e, s, .07, .07, PALE); solid.box(m, t, .6, w * e, s, .035, .035, PALE); solid.box(m, k * s, .53, w * e, .06, 1.06, .06, GREY); }
        else { solid.box(m, t, .42, w * e, s, .84, .28, '#cfc7b8'); solid.box(m, t, 1.08, w * e, s, .07, .07, GREY); solid.box(m, k * s + .1, .95, w * e, .07, .3, .07, GREY); }
        walls.push({ ring: [[t - s / 2, (w - .1) * e], [t + s / 2, (w - .1) * e], [t + s / 2, (w + .12) * e], [t - s / 2, (w + .12) * e]].map(([a, b]) => { const q = v3(a, 0, b).applyMatrix4(m); return [q.x, q.z]; }) });
      }
    }
    if (any) counts.railings++;
  }

  // The longest side of a footprint gives a site its direction.
  const axis = (ring) => { let best = null; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!best || L > best.L) best = { L, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L }; }); const { ux, uz } = best; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (const p of ring) { const u = p[0] * ux + p[1] * uz, w = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); } const u = (u0 + u1) / 2, w = (w0 + w1) / 2; return { m: frame(u * ux - w * uz, u * uz + w * ux, ux, uz), a: (u1 - u0) / 2, b: (w1 - w0) / 2 }; };
  /**
   * A Woqod station after a photograph of one: a thin curved canopy, deepest in the middle of its long sides and running
   * out to sharp corners, on stone-coloured columns; pumps behind blue rails; a tall pylon and the orange Sidra shop sign.
   */
  function station(q) {
    const { m, a: a0, b: b0 } = axis(q.ring), a = a0 + 1, b = b0 + .6, n = high ? 28 : 16, low = (t) => 5.15 + .55 * Math.abs(t) ** 3, deep = (t) => .16 + 1.5 * (1 - Math.abs(t) ** 2.4), STONE = '#c4a992';
    const strip = (pts, color) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(2), 3)); g.computeVertexNormals(); g.applyMatrix4(m); solid.add(g, color); };
    const rib = (p, r, s, t) => [p, r, s, p, s, t];
    for (let i = 0; i < n; i++) {
      const t0 = i / n * 2 - 1, t1 = (i + 1) / n * 2 - 1, x0 = t0 * a, x1 = t1 * a, l0 = low(t0), l1 = low(t1), h0 = l0 + deep(t0), h1 = l1 + deep(t1);
      strip([rib([x0, l0, b], [x1, l1, b], [x1, h1, b], [x0, h0, b])], BLUE); strip([rib([x1, l1, -b], [x0, l0, -b], [x0, h0, -b], [x1, h1, -b])], BLUE);
      strip([rib([x0, l0, -b], [x1, l1, -b], [x1, l1, b], [x0, l0, b])], '#d5d2cc'); strip([rib([x0, h0, b], [x1, h1, b], [x1, h1, -b], [x0, h0, -b])], '#c9ccce');
      for (const e of [-1, 1]) { solid.beam(m, v3(x0, l0, b * e), v3(x1, l1, b * e), .2, GREEN); solid.beam(m, v3(x0, h0, b * e), v3(x1, h1, b * e), .2, GREEN); }
    }
    for (const e of [-1, 1]) {
      solid.box(m, a * e, low(1) + .08, 0, .22, .24, b * 2, GREEN);
      const w = Math.min(5.4, a * .75); sign('name', m, a * .34 * e, low(.34) + deep(.34) / 2, (b + .05) * e, w, w / 5, e < 0 ? Math.PI : 0);
      const o = Math.min(4.6, b * 1.1); sign('badge', m, (a + .16) * e, low(1) + .35, 0, o, o / 2, Math.PI / 2 * e);
    }
    const nx = Math.max(1, Math.round(a0 * 2 / 9)), rows = b0 > 6 ? [-b0 * .48, b0 * .48] : [0];
    for (const z of rows) for (let i = 0; i < nx; i++) {
      const x = (i - (nx - 1) / 2) * (a0 * 2 / nx), top = low(x / a);
      solid.box(m, x, .1, z, 5, .2, 1.3, '#cfc8ba'); solid.box(m, x, top / 2, z, .5, top, .5, STONE); solid.box(m, x, 2.6, z, .54, .5, .54, '#ffc42e');
      for (const d of [-1.25, 1.25]) { // dispenser, dark head with a display, hose
        solid.box(m, x + d, .85, z, .75, 1.3, .55, '#b9bec2'); solid.box(m, x + d, 1.75, z, .8, .5, .6, '#24282d'); solid.box(m, x + d, 2.06, z, .85, .12, .65, RAIL);
        for (const e of [-1, 1]) { glow.box(m, x + d, 1.76, z + .31 * e, .42, .22, .02, '#9fd8e6'); solid.beam(m, v3(x + d + .32, 1.55, z + .33 * e), v3(x + d + .22, .55, z + .42 * e), .045, '#15171a'); solid.box(m, x + d + .3, 1.25, z + .34 * e, .1, .3, .12, GREEN); }
      }
      for (const e of [-1, 1]) { for (const k of [-.55, .55]) solid.box(m, x + 2.75 * e, .5, z + k, .11, 1, .11, RAIL); solid.box(m, x + 2.75 * e, .98, z, .11, .11, 1.2, RAIL); solid.box(m, x + 2.75 * e, .55, z, .08, .08, 1.1, RAIL); }
      for (const d of [-2.5, -1.25, 0, 1.25, 2.5]) { const p = v3(x + d, 0, z).applyMatrix4(m); posts.push([p.x, p.z, .66]); }
    }
    for (let x = -a * .8; x <= a * .8; x += 4) for (let z = -b * .7; z <= b * .71; z += Math.max(3, b * .7)) glow.box(m, x, low(x / a) - .04, z, .55, .05, .55, '#fff6e6');

    // Pylon and shop sign, on open ground beside the canopy and close to the street. One pair per site.
    if (q.id === WOQOD[2]) return;
    const spots = []; for (const d of [3.5, 6, 9, 13]) for (const e of [1, -1]) for (const f of [1, -1]) for (const k of [1, .5, 0]) spots.push([(a + d) * e, b * k * f, d], [a * k * f, (b + d) * e, d]);
    const clear = (x, z, w) => [[-w, 0], [0, 0], [w, 0], [0, .8], [0, -.8]].every(([u, v]) => { const p = v3(x + u, 0, z + v).applyMatrix4(m); return !blocked(p.x, p.z); });
    const street = ([x, z, d]) => { let k = 25; for (let i = 0; i < 12; i++) for (const s of [4, 8, 14]) { const p = v3(x + Math.cos(i * .524) * s, 0, z + Math.sin(i * .524) * s).applyMatrix4(m); if (s < k && under(p.x, p.z).type === 'asphalt') k = s; } return k + d * .6; };
    const open = spots.filter(([x, z]) => clear(x, z, 1.7)).sort((p, r) => street(p) - street(r)), tall = open[0], shop = tall && open.find((p) => { const d = Math.hypot(p[0] - tall[0], p[1] - tall[1]); return d > 4.5 && d < 16; });
    const board = (kind, [x, z], w, h, arch, d, side) => {
      const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.quadraticCurveTo(0, h + arch * 2, -w / 2, h); s.closePath();
      const M = m.clone().multiply(new THREE.Matrix4().makeTranslation(x, .1, z)).multiply(new THREE.Matrix4().makeRotationY(Math.abs(x) > a ? Math.PI / 2 : 0));
      solid.add(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -d / 2).applyMatrix4(M), side); used.add(kind);
      for (const e of [0, Math.PI]) { const g = new THREE.ShapeGeometry(s, 8), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / (h + arch)); const o = new THREE.Mesh(g.translate(0, 0, d / 2 + .02).rotateY(e).applyMatrix4(M), material[kind]); o.name = 'sign'; signMeshes.push(o); }
      for (const k of [-w * .3, 0, w * .3]) { const p = v3(k, 0, 0).applyMatrix4(M); posts.push([p.x, p.z, w * .22]); }
    };
    if (tall) { board('pylon', tall, 2.1, 9, .35, .55, STONE); counts.pylons = (counts.pylons || 0) + 1; }
    if (shop) board('sidra', shop, 2.5, 3.7, .25, .3, '#c93a14');
  }
  for (const q of city.buildings) {
    if (WOQOD.includes(q.id)) {
      counts.woqod++; station(q);
    }
  }
  const teas = city.buildings.filter((b) => b.id === TEA[0].id || b.id === 'extra/tea-time').map((b) => b); if (city.tea) teas.push(city.tea);
  for (const q of teas) {
    counts.tea++; const { m, a, b } = axis(q.ring), H = q.height + .5, y0 = 2.85, lean = .85, BLACK = '#0d0d0f';
    const far = (x, z) => { for (let d = 2; d < 40; d += 2) { const p = v3(x * (a + d) / a, 0, z * (b + d) / b).applyMatrix4(m); if (under(p.x, p.z).type === 'asphalt') return d; } return 99; };
    const sides = [[0, b, 0, a], [a, 0, Math.PI / 2, b], [0, -b, Math.PI, a], [-a, 0, -Math.PI / 2, b]].map(([x, z, turn, half], i) => ({ turn, half, deep: i % 2 ? a : b, road: far(x, z) })), street = [...sides].sort((p, r) => p.road - r.road)[0];
    for (const f of sides) { // in each side's own frame: x along the wall, z outwards
      const M = m.clone().multiply(new THREE.Matrix4().makeRotationY(f.turn)), h = f.half, d = f.deep;
      const quad = (kind, x0, x1, X0, X1, ya, yb, za, zb) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x0, ya, za, x1, ya, za, X1, yb, zb, X0, yb, zb], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); g.applyMatrix4(M); const mat = teaPicture(kind, X1 - X0, yb - ya, high); lit.push(mat); const o = new THREE.Mesh(g, mat); o.name = 'sign'; signMeshes.push(o); };
      quad('front', -h - .16, h + .16, -h - lean, h + lean, y0, H, d + .16, d + lean);          // the upper box leans out over the pavement
      quad('glass', -h + .45, h - .45, -h + .45, h - .45, .18, y0, d + .09, d + .09);
      for (const e of [-1, 1]) solid.box(M, (h - .15) * e, y0 / 2, d - .1, .62, y0, .5, BLACK);
      solid.box(M, 0, .09, d + .06, h * 2, .18, .16, '#2a2b2e'); glow.box(M, 0, y0 - .03, d + .12, h * 1.8, .04, .1, '#ffdca0');
    }
    solid.box(m, 0, H - .06, 0, (a + lean) * 2, .1, (b + lean) * 2, BLACK);
    { // a row of black bollards with glowing red tops along the street side
      const M = m.clone().multiply(new THREE.Matrix4().makeRotationY(street.turn)), n = Math.max(3, Math.floor(street.half * 2 / 1.5));
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 1.5, z = street.deep + 2.3, p = v3(x, 0, z).applyMatrix4(M); if (Math.abs(x) < .8 || blocked(p.x, p.z)) continue; solid.box(M, x, .42, z, .2, .84, .2, BLACK); glow.box(M, x, .93, z, .16, .18, .16, i % 3 ? '#ff4a26' : '#ffae3a'); solid.box(M, x, 1.05, z, .22, .06, .22, BLACK); posts.push([p.x, p.z, .16]); }
    }
  }

  const meshes = [solid.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .1 }), 'extras'), glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), 'extra lights'), ...signMeshes].filter(Boolean);
  if (meshes[0]?.name === 'extras') meshes[0].castShadow = meshes[0].receiveShadow = true;
  for (const k in material) if (!used.has(k)) { material[k].map.dispose(); material[k].dispose(); }
  const lights = meshes.find((m) => m.name === 'extra lights');
  return { meshes, walls, posts, counts, setNight(v) { lights?.material.color.setScalar(.7 + v * 1.7); for (const k of used) material[k].color.setScalar(1.6 - .35 * v); for (const t of lit) t.color.setScalar(1.75 - .3 * v); } };
}
