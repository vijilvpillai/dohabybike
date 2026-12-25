// A motor yacht and a wooden dhow. Same axes as bike-mesh.js: forward is -Z, the waterline is y = 0.
import * as THREE from 'three';
import { PartKit, vec, tube, bentTube, ball, box, loft } from './bike-parts.js';
import { vehicleMaterials, lampSwitch } from './moto-mesh.js';

const STEEL = '#cfd4d8', GLASS = '#16242e', TEAK = '#b98a5a', MAROON = '#8a1538', WHITE = '#f6f5f1';

function surface(position, index) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/** Hull from stations [z, half beam, deck height, half beam at the chine, chine height, keel height], bow first. Returns its sides, bottom, transom and deck. */
function hull(stations) {
  const strip = (p, q) => { // p and q give two edges along the boat; each strip keeps its own vertices, so the chine stays sharp
    const pos = [], idx = []; stations.forEach((s, i) => { pos.push(...p(s), ...q(s)); if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }); return surface(pos, idx);
  };
  const L = ([z, w, h]) => [-w, h, z], R = ([z, w, h]) => [w, h, z], l = ([z, , , b, c]) => [-b, c, z], r = ([z, , , b, c]) => [b, c, z], k = ([z, , , , , d]) => [0, d, z];
  const e = stations[stations.length - 1], back = [L(e), l(e), k(e), r(e), R(e)];
  return { sides: [strip(L, l), strip(r, R)], bottom: [strip(l, k), strip(k, r)], transom: surface(back.flat(), [0, 1, 4, 1, 3, 4, 1, 2, 3]), deck: strip((s) => { const p = R(s); return [p[0] * .97, p[1] - .06, p[2]]; }, (s) => { const p = L(s); return [p[0] * .97, p[1] - .06, p[2]]; }) };
}
// Side outline [forward, up] pushed out to a width.
function slab(points, width, bevel = .06) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  return g.translate(0, 0, -(width / 2 - bevel)).rotateY(Math.PI / 2);
}
function person(f, x, y, z, cloth, head = '#c98f63', cap = '#ffffff') { // seated
  f(loft([{ y, rx: .24, rz: .2 }, { y: y + .3, rx: .22, rz: .17 }, { y: y + .56, rx: .25, rz: .15 }, { y: y + .66, rx: .09, rz: .09 }], 12).translate(x, 0, z), cloth, 'matte');
  f(box(x - .1, y + .05, z - .25, .15, .15, .5), cloth, 'matte'); f(box(x + .1, y + .05, z - .25, .15, .15, .5), cloth, 'matte');
  f(ball(x, y + .8, z, .115, .14, .125), head, 'matte'); f(ball(x, y + .86, z + .02, .13, .11, .14), cap, 'matte');
}
function flag(f, x, y, z, h = 1.5) { // the Qatari flag on a short staff
  f(tube(vec(x, y, z), vec(x, y + h, z + .25), .025, .018, 6), STEEL, 'gloss');
  f(box(x, y + h - .27, z + .43, .012, .44, .32), '#ffffff', 'matte'); f(box(x, y + h - .27, z + .98, .012, .44, .8), MAROON, 'matte');
}

function wakeTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  for (let y = 0; y < 256; y++) { // a V of foam that widens and thins out astern
    const t = y / 256, half = 10 + 50 * t, a = (1 - t) ** 1.4;
    for (const s of [-1, 1]) { const x = 64 + s * half, q = g.createLinearGradient(x - 9, 0, x + 9, 0); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.5, `rgba(255,255,255,${.85 * a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - 9, y, 18, 1); }
    g.fillStyle = `rgba(255,255,255,${.42 * a * a})`; g.fillRect(64 - half * .62, y, half * 1.24, 1);
  }
  for (let i = 0; i < 700; i++) { const t = Math.random() ** 1.6, half = 8 + 46 * t; g.fillStyle = `rgba(255,255,255,${.5 * (1 - t)})`; g.beginPath(); g.arc(64 + (Math.random() * 2 - 1) * half, t * 256, .6 + Math.random() * 1.6, 0, 7); g.fill(); }   // flecks of foam
  return new THREE.CanvasTexture(c);
}

function boat(name, { length, beam, swell }, make) {
  const kit = new PartKit(), object = new THREE.Group(); object.name = name;
  const body = kit.bone(object), crew = kit.bone(body), f = (g, c, b = 'gloss') => kit.add(body, g, c, b), onCrew = (g, c, b) => kit.add(crew, g, c, b);
  make(f, onCrew);
  const materials = vehicleMaterials(), { meshes, skeleton } = kit.build(object, materials), lamps = lampSwitch(materials);
  for (const m of [meshes.matte, meshes.gloss]) if (m) m.castShadow = m.receiveShadow = true;
  const map = wakeTexture(), foam = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, fog: true });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), foam); wake.position.set(0, .05, -length * .3); wake.scale.set(beam * 3.2, 1, length * 2.4); wake.renderOrder = 4; object.add(wake);
  let t = 0, pitch = 0, speed = 0;
  function pose(state, dt, snap) {
    t += dt; const go = snap ? 1 : 1 - Math.exp(-1.6 * dt), v = Math.min(1, Math.max(0, Math.abs(state.speed) / 14));
    speed += (v - speed) * go; pitch += ((state.pedalling ? .03 : 0) + v * .028 - state.braking * .02 - pitch) * go;
    object.position.set(state.x, state.y, state.z); object.rotation.y = -state.heading;
    const calm = 1 - speed * .45; // she rides the swell at rest and settles as she gathers way
    body.position.y = Math.sin(t * 1.05) * .07 * swell * calm; body.rotation.set(pitch + Math.sin(t * .83 + 1) * .014 * swell * calm, 0, -state.lean + Math.sin(t * .67) * .02 * swell * calm);
    foam.opacity = Math.min(.9, speed * 1.7); wake.scale.z = length * (1.1 + speed * 1.9); map.offset.y = (t * speed * .12) % .02;
  }
  return { object, pose, hide: [crew], setLights: lamps.set, dispose() { for (const m of Object.values(meshes)) m.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); wake.geometry.dispose(); foam.dispose(); map.dispose(); skeleton.dispose(); object.removeFromParent(); } };
}

export function createYachtMesh(outfit) {
  const stripe = outfit?.colors?.car && outfit.uniform !== false && outfit.colors.car !== '#f1efe9' ? outfit.colors.car : MAROON;
  return boat('yacht', { length: 15.4, beam: 4.3, swell: 1 }, (f, crew) => {
    const S = [[-7.7, .05, 2.05, .02, 1.35, 1.0], [-6.6, .72, 1.95, .34, .8, .05], [-5, 1.36, 1.82, .92, .38, -.4], [-2.6, 1.86, 1.66, 1.55, .16, -.68], [0, 2.08, 1.54, 1.82, .08, -.76], [4, 2.12, 1.45, 1.88, .05, -.7], [7, 2.04, 1.4, 1.82, .05, -.6]], H = hull(S);
    for (const g of H.sides) f(g, WHITE); for (const g of H.bottom) f(g, '#20262c'); f(H.transom, WHITE); f(H.deck, TEAK, 'matte');
    for (const s of [-1, 1]) {
      const line = (k, y, r, c) => f(bentTube(S.map(([z, w, h, b, c0]) => vec(s * (b + (w - b) * k + .012), c0 + (h - c0) * k + y, z)), r, 40, 6), c);
      line(1, .02, .06, STEEL); line(.62, 0, .05, stripe); line(.5, 0, .025, stripe);
      const rail = S.slice(0, 5).map(([z, w, h]) => vec(s * w * .93, h + .72, z + (z < -7 ? .25 : 0))); f(bentTube(rail, .022, 30, 6), STEEL); // bow rail
      for (const [z, w, h] of S.slice(1, 5)) f(tube(vec(s * w * .93, h, z), vec(s * w * .93, h + .72, z), .018, .018, 6), STEEL);
      f(box(s * 1.42, 2.25, .1, .05, .5, 3.6), GLASS); f(box(s * 1.7, 1.9, 5.2, .5, .5, 2.6), WHITE); f(box(s * 1.62, 2.2, 5.2, .5, .12, 2.5), '#e8dcc6', 'matte'); // windows and cockpit seats
      f(box(s * 1.6, 1.62, -5.1, .1, .1, .16), s > 0 ? '#39d06a' : '#ff3b2e', 'headLight');
    }
    f(slab([[5.1, 1.62], [3.6, 2.02], [2.5, 2.1], [2.5, 1.62]], 1.9), WHITE);                                                // foredeck coachroof
    f(slab([[3.1, 1.6], [1.55, 2.98], [-3.1, 2.98], [-3.3, 1.5]], 2.86), GLASS);                                             // saloon
    f(slab([[1.9, 2.92], [1.55, 3.12], [-4.9, 3.12], [-5, 2.94]], 3.5, .05), WHITE);                                         // flybridge deck
    f(slab([[3.05, 1.55], [2.9, 1.78], [-3.4, 1.78], [-3.4, 1.5]], 2.96, .04), WHITE);
    f(slab([[1.7, 3.1], [1.05, 3.78], [.9, 3.78], [1.2, 3.1]], 2.6, .04), GLASS);                                            // flybridge screen
    for (const s of [-1, 1]) { f(box(s * 1.62, 3.32, -.1 + 1.6, .09, .5, 4.6), WHITE); for (const z of [3.3, 4.6]) f(tube(vec(s * 1.5, 1.6, z), vec(s * 1.5, 3, z), .035, .035, 8), STEEL); }
    f(box(.55, 3.45, -.62, .95, .62, .4), WHITE); f(box(0, 3.4, 2.4, 2.7, .42, .7), WHITE); f(box(0, 3.64, 2.35, 2.6, .1, .6), '#e8dcc6', 'matte');
    for (const s of [-1, 1]) f(tube(vec(s * 1.5, 3.1, 1.9), vec(s * 1.15, 5, 2.5), .07, .06, 8), WHITE);                     // radar arch
    f(box(0, 5.02, 2.5, 2.5, .1, .55), WHITE); f(loft([{ y: 5.08, rx: .34, rz: .34 }, { y: 5.26, rx: .3, rz: .3 }], 16).translate(0, 0, 2.5), WHITE); f(box(0, 5.12, 2.2, .09, .09, .06), '#fff3cf', 'headLight');
    f(tube(vec(.8, 5, 2.5), vec(.9, 6.9, 2.8), .018, .008, 5), WHITE);
    f(box(0, .42, 7.5, 3.5, .12, 1.1), TEAK, 'matte'); for (const s of [-.9, .9]) f(box(s, .75, 7.03, .5, .16, .04), '#fff3cf', 'headLight'); // bathing platform
    f(box(0, 1.2, 7.02, .3, .09, .04), '#ffffff', 'tailLight'); flag(f, 1.5, 1.45, 6.9);
    crew(tube(vec(.55, 3.72, -.36), vec(.55, 3.86, -.2), .02, .02, 6), '#22262a', 'gloss'); person(crew, .55, 3.62, .28, '#ffffff'); f(box(.55, 3.42, .35, .6, .4, .5), '#e8dcc6', 'matte');
    person(f, -.7, 3.72, 2.35, '#23405e', '#c98f63', '#2b1d14');
  });
}

export function createDhowMesh(outfit) {
  const WOOD = '#7a4a26', DARK = '#4d2d16', PALE = '#a87442', cloth = outfit?.colors?.uniform ? outfit.colors.car : '#f1e7cf';
  return boat('dhow', { length: 17.5, beam: 4.8, swell: 1.25 }, (f, crew) => {
    const S = [[-9.6, .06, 3.7, .03, 2.8, 2.2], [-8, .8, 2.9, .4, 1.3, .3], [-5.6, 1.72, 2.2, 1.2, .55, -.5], [-2.5, 2.26, 1.78, 1.85, .25, -.85], [1.5, 2.4, 1.68, 2.02, .2, -.9], [5, 2.26, 1.95, 1.8, .35, -.7], [7.6, 1.86, 2.6, 1.3, .7, -.2]], H = hull(S);
    for (const g of H.sides) f(g, WOOD); for (const g of H.bottom) f(g, '#e6dcc8', 'matte'); f(H.transom, DARK); f(H.deck, PALE, 'matte');
    for (const s of [-1, 1]) for (const [k, r, c] of [[1, .085, PALE], [.8, .035, DARK], [.6, .035, DARK], [.4, .035, DARK], [.92, .03, '#e9d9b0']]) f(bentTube(S.map(([z, w, h, b, y]) => vec(s * (b + (w - b) * k + .01), y + (h - y) * k + (k === 1 ? .04 : 0), z)), r, 44, 6), c, 'matte');
    f(tube(vec(0, 2.7, -9.2), vec(0, 4.7, -10.6), .13, .07, 8), DARK, 'matte'); f(ball(0, 4.75, -10.64, .15), '#d9b25a');       // stem post
    // Mast, yard and a filled lateen sail
    f(tube(vec(0, 1.4, -2.2), vec(0, 10.6, -2.9), .16, .09, 10), PALE, 'matte'); const y0 = vec(.35, 3.6, -7.4), y1 = vec(.35, 12.2, 2.6); f(tube(y0, y1, .1, .06, 8), DARK, 'matte');
    const pos = [], idx = [], N = 10, clew = vec(1.5, 3.1, 4.2);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const a = y0.clone().lerp(y1, i / N), p = a.lerp(clew.clone().lerp(y0, .02 + (1 - i / N) * .12), j / N); p.x += Math.sin(j / N * Math.PI) * Math.sin((i + .6) / (N + 1) * Math.PI) * 1.15; pos.push(p.x, p.y, p.z); if (i && j) { const c = i * (N + 1) + j, d = c - N - 1; idx.push(d - 1, c - 1, d, c - 1, c, d); } }
    f(surface(pos, idx), cloth, 'matte'); f(surface(pos.map((v, i) => i % 3 ? v : v - .02), idx.slice().reverse()), cloth, 'matte');
    f(tube(clew, vec(1.7, 2, 6), .018, .018, 5), '#d9cbb0', 'matte'); crew(tube(vec(0, 10.4, -2.9), vec(0, 3.2, -9.2), .015, .015, 5), '#d9cbb0', 'matte');   // the forestay would cut the view from the bow in two
    for (const s of [-1, 1]) f(tube(vec(0, 10, -2.85), vec(s * 2.25, 1.8, -.6), .015, .015, 5), '#d9cbb0', 'matte');
    // Awning, benches with cushions and lanterns
    for (const s of [-1, 1]) { for (const z of [1.2, 3.6, 6]) f(tube(vec(s * 1.7, 1.7, z), vec(s * 1.6, 4, z), .05, .05, 8), PALE, 'matte'); f(box(s * 1.55, 2.02, 3.4, .55, .3, 4.4), WOOD, 'matte'); f(box(s * 1.55, 2.22, 3.4, .56, .13, 4.3), MAROON, 'matte'); for (const z of [1.2, 6]) f(ball(s * 1.6, 3.72, z, .1, .14, .1), '#ffd58a', 'headLight'); }
    f(slab([[-1, 4], [-1.1, 4.14], [-3.6, 4.34], [-6.1, 4.14], [-6.2, 4], [-3.6, 4.2]], 3.7, .02), '#f3ead6', 'matte');
    f(box(0, 2.1, 3.3, .7, .5, 1.4), PALE, 'matte'); f(loft([{ y: 2.35, rx: .1, rz: .1 }, { y: 2.55, rx: .13, rz: .13 }, { y: 2.68, rx: .05, rz: .05 }], 12).translate(0, 0, 3.1), '#d9b25a');  // table and coffee pot
    person(f, -1.5, 2.3, 2.4, '#ffffff'); person(f, 1.5, 2.3, 4.3, '#1a181d', '#c98f63', '#1a181d'); person(f, -1.5, 2.3, 4.6, '#ffffff');
    crew(tube(vec(0, 2.6, 6.7), vec(0, 2.75, 5.7), .035, .03, 6), DARK, 'matte'); person(crew, 0, 2.55, 6.6, '#ffffff'); f(box(0, 2.3, 6.7, .8, .5, .5), WOOD, 'matte');
    f(box(0, 1.9, 7.62, .22, .1, .05), '#ffffff', 'tailLight'); flag(f, 0, 2.6, 7.3, 1.9);
  });
}
