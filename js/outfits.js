// Rider outfits. Snoonu is a real company, drawn after a photograph the owner of this page supplied; the other delivery colours are invented.
// `colors` replace entries of BASE in bike-mesh.js; `print` is the name and emblem on boxes and doors.
import * as THREE from 'three';

const uniform = (main, accent, more = {}) => ({ uniform: true, shirt: main, armSkin: main, stripe: accent, shorts: '#23262d', legSkin: '#23262d',
  helmet: main, frame: main, trim: accent, box: main, boxTrim: accent, pack: 'box', sock: '#23262d', shoe: '#2b2d31', sole: '#e9e6df', car: main, ...more });

export const OUTFITS = {
  casual: { name: 'Casual', swatch: ['#eef0ea', '#8a1538'], colors: { car: '#f1efe9' } },
  vj: { name: 'Snoonu delivery', swatch: ['#df1f26', '#ffffff'], colors: uniform('#df1f26', '#ffffff', { stripe: '#df1f26', boxTrim: '#b9151c', shorts: '#15161a', legSkin: '#15161a', sock: '#101114', shoe: '#17181b', sole: '#0c0d0f', fork: '#2b2e33' }),
    print: { text: 'Snoonu', sub: 'سنونو', emblem: 'letter', ink: '#ffffff', wordmark: true, chest: ['Fastest', 'Delivery'] } },
  teal: { name: 'Teal delivery', swatch: ['#0b7c86', '#f6e3b8'], colors: uniform('#0b7c86', '#f6e3b8') },
  navy: { name: 'Navy delivery', swatch: ['#24407c', '#9fd3ea'], colors: uniform('#24407c', '#9fd3ea') },
  olive: { name: 'Olive delivery', swatch: ['#5d6b2f', '#efd9c3'], colors: uniform('#5d6b2f', '#efd9c3') },
  racer: { name: 'Racing kit', swatch: ['#8a1538', '#ffffff'], colors: { shirt: '#8a1538', stripe: '#ffffff', shorts: '#17181b', helmet: '#ffffff', sock: '#ffffff', shoe: '#ffffff', sole: '#8a1538', pack: null, car: '#8a1538' } },
  hivis: { name: 'High-visibility', swatch: ['#d7ee2f', '#c9ced3'], colors: { shirt: '#d7ee2f', armSkin: '#2d3340', stripe: '#dfe3e6', shorts: '#2d3340', legSkin: '#2d3340', helmet: '#f4f4f0', bag: '#2d3340', bagDark: '#1c2029', frame: '#3b4250', car: '#c9ced3' } },
};

const EMBLEM = {
  crest(c) { for (let i = -2; i <= 2; i++) { c.save(); c.translate(128, 112); c.rotate(i * .36); c.beginPath(); c.ellipse(0, -52, 9, 38, 0, 0, 7); c.fill(); c.restore(); } c.beginPath(); c.arc(128, 116, 20, 0, 7); c.fill(); c.beginPath(); c.moveTo(140, 104); c.lineTo(196, 122); c.lineTo(140, 126); c.fill(); },
  sail(c) { c.beginPath(); c.moveTo(82, 100); c.quadraticCurveTo(120, 84, 158, 22); c.quadraticCurveTo(182, 66, 172, 100); c.fill(); c.beginPath(); c.moveTo(64, 110); c.lineTo(198, 110); c.quadraticCurveTo(178, 142, 148, 142); c.lineTo(100, 142); c.quadraticCurveTo(74, 138, 64, 110); c.fill(); },
  leaf(c) { for (const [r, y] of [[0, 80], [-.95, 110], [.95, 110]]) { c.save(); c.translate(128, y + 24); c.rotate(r); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-36, -26, -24, -66, 0, -82); c.bezierCurveTo(24, -66, 36, -26, 0, 0); c.fill(); c.restore(); } c.fillRect(124, 100, 8, 46); },
  letter(c) { c.save(); c.font = '800 190px "Readex Pro",Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('S', 128, 100); c.restore(); },
  meal(c) { // a serving dome with steam
    c.beginPath(); c.arc(128, 122, 58, Math.PI, 0); c.closePath(); c.fill(); c.fillRect(58, 128, 140, 11);
    c.beginPath(); c.arc(128, 58, 8, 0, 7); c.fill();
    c.strokeStyle = c.fillStyle; c.lineWidth = 6; c.lineCap = 'round';
    for (const x of [100, 128, 156]) { c.beginPath(); c.moveTo(x, 40); c.bezierCurveTo(x - 10, 30, x + 10, 22, x, 10); c.stroke(); }
  },
};

const ARABIC = '"Geeza Pro","Noto Kufi Arabic","Noto Sans Arabic","Segoe UI",Arial,sans-serif';
export function printMaterial(outfit) {
  const p = outfit?.print; if (!p) return null;
  const el = document.createElement('canvas'); el.width = el.height = 256;
  const c = el.getContext('2d');
  c.fillStyle = p.ink; c.textAlign = 'center';
  if (p.wordmark) { // the name large, in both scripts
    c.font = '800 66px "Readex Pro",Arial,sans-serif'; c.fillText(p.text, 128, 108, 236); c.font = `700 74px ${ARABIC}`; c.fillText(p.sub, 128, 182, 220);
  } else {
  EMBLEM[p.emblem](c);
  c.font = '600 58px "Readex Pro",sans-serif'; c.fillText(p.text, 128, 200, 240);
  c.font = '500 34px "Readex Pro",sans-serif'; c.fillText(p.sub, 128, 238, 240);
  }
  const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 });
  return material;
}

// Adds the print to flat panels: [x, y, z, turn about Y, size]. Returns a disposer.
export function addPrints(parent, outfit, panels) {
  const material = printMaterial(outfit); if (!material) return null;
  const geometry = new THREE.PlaneGeometry(1, 1), group = new THREE.Group();
  for (const [x, y, z, turn, size] of panels) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.y = turn; m.scale.setScalar(size); m.receiveShadow = true; group.add(m);
  }
  parent.add(group);
  return () => { geometry.dispose(); material.map.dispose(); material.dispose(); };
}
export const addBoxPrint = (torso, outfit) => addPrints(torso, outfit, [[0, .37, .518, 0, .33], [.218, .37, .335, Math.PI / 2, .31], [-.218, .37, .335, -Math.PI / 2, .31]]);

// The emblem alone, small, on the back of the helmet.
export function addHelmetPrint(head, outfit, z, front = false) {
  const p = outfit?.print; if (!p) return null;
  const el = document.createElement('canvas'); el.width = el.height = 128;
  const c = el.getContext('2d'); c.scale(.62, .62); c.translate(-25, 20); c.fillStyle = p.ink; EMBLEM[p.emblem](c);
  const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .5 }), geometry = new THREE.PlaneGeometry(.13, .13, 6, 6), at = geometry.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, -(at.getX(i) ** 2 + at.getY(i) ** 2) * 4.2);   // follows the shell
  geometry.computeVertexNormals();
  const m = new THREE.Mesh(geometry, material); m.position.set(0, .175, z); m.rotation.x = -.12; head.add(m);
  if (front) { const f = new THREE.Mesh(geometry, material); f.position.set(0, .214, -.1335); f.scale.setScalar(.62); f.rotation.set(-.55, Math.PI, 0, 'YXZ'); head.add(f); }
  return () => { geometry.dispose(); map.dispose(); material.dispose(); };
}

/** The company name down both upper arms and a line on the chest. `arms`: [{ s: 1 | -1, upper: bone }]. Returns a disposer. */
export function addJacketPrint(torso, arms, outfit) {
  const p = outfit?.print; if (!p?.wordmark) return null;
  const picture = (w, h, paint) => { const el = document.createElement('canvas'); el.width = w; el.height = h; const c = el.getContext('2d'); c.fillStyle = p.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; paint(c); const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2 }); };
  const sleeve = picture(128, 384, (c) => { c.translate(64, 192); c.rotate(-Math.PI / 2); c.font = '800 98px "Readex Pro",Arial,sans-serif'; c.fillText(p.text, 0, 6, 372); }), chest = picture(256, 128, (c) => { c.font = '700 46px "Readex Pro",Arial,sans-serif'; p.chest.forEach((t, i) => c.fillText(t, 128, 38 + i * 52)); });
  const round = new THREE.CylinderGeometry(.0655, .0625, .205, 14, 1, true, -.62, 1.24), flat = new THREE.PlaneGeometry(.105, .052), meshes = [];
  for (const { s, upper } of arms) { const m = new THREE.Mesh(round, sleeve); m.position.set(0, -.085, 0); m.rotation.y = -s * Math.PI / 2; m.scale.set(1.08, 1, .94); upper.add(m); meshes.push(m); }
  const m = new THREE.Mesh(flat, chest); m.position.set(-.072, .405, -.0855); m.rotation.set(-.1, Math.PI + .28, 0, 'YXZ'); torso.add(m); meshes.push(m);
  return () => { round.dispose(); flat.dispose(); for (const q of [sleeve, chest]) { q.map.dispose(); q.dispose(); } for (const q of meshes) q.removeFromParent(); };
}
