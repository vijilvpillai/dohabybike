// "Where to?": a living map of the district with a row of street signs under it.
// Swipe the signs or tap a street on the map; the map glides to it and shows where you would start.
const $ = s => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND = { motorway: 'Highway', trunk: 'Highway', primary: 'Main road', secondary: 'Main road', tertiary: 'Busy street', residential: 'Quiet street', living_street: 'Quiet street', pedestrian: 'Car-free', footway: 'Footpath', cycleway: 'Cycle path', runway: 'Runway' };

/** One entry per named street: where to start, its lines, its length and what stands beside it. */
export function listStreets(city, arabic, free) {
  const b = city.bounds, found = new Map(), inBox = (x, z) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;
  for (const r of city.roads) {
    if (!r.name || r.tunnel || r.kind === 'steps') continue;
    const s = found.get(r.name) || { name: r.name, ar: arabic.get(r.name) || '', kind: r.kind.replace('_link', ''), lines: [], metres: 0, best: -1e9 };
    s.lines.push(r.pts);
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [cx, cz] = r.pts[i], x = (ax + cx) / 2, z = (az + cz) / 2, l = Math.hypot(cx - ax, cz - az);
      s.metres += l * (r.oneway ? .5 : 1);                       // the two sides of a divided road are drawn separately
      const score = l - (r.foot ? 1000 : 0);
      if (score > s.best && inBox(x, z) && free(x, z)) { s.best = score; s.start = { x, z, heading: Math.atan2(cx - ax, az - cz) }; }
    }
    found.set(r.name, s);
  }
  const places = city.buildings.filter(q => q.name).map(q => ({ name: q.name, h: q.height, x: q.ring.reduce((t, p) => t + p[0], 0) / q.ring.length, z: q.ring.reduce((t, p) => t + p[1], 0) / q.ring.length }));
  const list = [...found.values()].filter(s => s.start);
  for (const s of list) {
    const near = places.map(p => ({ ...p, d: Math.min(...s.lines.flat().map(q => Math.hypot(q[0] - p.x, q[1] - p.z))) })).filter(p => p.d < 110).sort((p, q) => q.h - p.h);
    s.near = near[0]?.name || '';
    const xs = s.lines.flat().map(p => p[0]), zs = s.lines.flat().map(p => p[1]);
    s.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  }
  return list.sort((p, q) => q.metres - p.metres);                // the big names first
}

/** `map()` gives { image, scale, x, z }: the drawn district and where its corner is. `me()` gives the rider. */
export function createPicker({ map, me, go }) {
  const box = $('#streets'), cv = $('#smap'), c = cv.getContext('2d'), row = $('#scards'), find = $('#sfind');
  let list = [], shown = [], pick = null, view = null, raf = 0, clock = 0, quiet = 0;

  const sketch = s => { // the street's own shape, as a small line drawing
    const [x0, z0, x1, z1] = s.box, k = 44 / Math.max(x1 - x0, z1 - z0, 1), ox = (52 - (x1 - x0) * k) / 2, oz = (52 - (z1 - z0) * k) / 2;
    return `<svg viewBox="0 0 52 52" aria-hidden="true"><path d="${s.lines.map(l => 'M' + l.map(p => `${((p[0] - x0) * k + ox).toFixed(1)} ${((p[1] - z0) * k + oz).toFixed(1)}`).join('L')).join('')}"/></svg>`;
  };
  function cards() {
    const q = find.value.trim().toLowerCase();
    shown = list.filter(s => !q || (s.name + ' ' + s.ar + ' ' + s.near).toLowerCase().includes(q));
    row.innerHTML = shown.map((s, i) => `<button role="option" data-i="${i}" aria-selected="false">${sketch(s)}<span>${s.ar ? `<bdi>${esc(s.ar)}</bdi>` : ''}<b>${esc(s.name)}</b><small>${KIND[s.kind] || 'Street'} · ${s.metres > 950 ? (s.metres / 1000).toFixed(1) + ' km' : Math.round(s.metres / 10) * 10 + ' m'}</small>${s.near ? `<small>by ${esc(s.near)}</small>` : ''}</span></button>`).join('')
      || '<p>No street with that name here.</p>';
  }
  function choose(s, scroll = true) {
    if (!s) return;
    pick = s;
    for (const b of row.children) if (b.dataset.i) { const on = shown[b.dataset.i] === s; b.ariaSelected = on; if (on && scroll) { quiet = performance.now() + 700; row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' }); } }
    $('#sgo').textContent = `Go to ${s.name}`; $('#sgo').disabled = false;
  }
  // Swiping the row picks whichever sign comes to rest in the middle.
  let rest = 0;
  row.addEventListener('scroll', () => { if (performance.now() < quiet) return; clearTimeout(rest); rest = setTimeout(() => {
    const mid = row.scrollLeft + row.clientWidth / 2; let best = null, d = 1e9;
    for (const b of row.children) if (b.dataset.i) { const e = Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid); if (e < d) { d = e; best = b; } }
    if (best) choose(shown[best.dataset.i], false);
  }, 110); }, { passive: true });
  row.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) choose(shown[b.dataset.i]); });

  // ---------- the map ----------
  function target() { // frame the chosen street together with the rider
    const p = me(), W = cv.width, H = cv.height, [x0, z0, x1, z1] = pick ? pick.box : [p.x - 300, p.z - 300, p.x + 300, p.z + 300];
    const a = Math.min(x0, p.x), b = Math.max(x1, p.x), t = Math.min(z0, p.z), u = Math.max(z1, p.z), pad = 90;
    const top = 64 * (W / (cv.clientWidth || W)), k = Math.min(W / (b - a + pad * 2), (H - top) / (u - t + pad * 2), W / 420);   // keep clear of the title bar
    return { x: (a + b) / 2, z: (t + u) / 2 - top / 2 / k, k };
  }
  function draw(now) {
    if (!box.open) return;
    const dt = Math.min(.05, (now - clock) / 1000 || 0); clock = now;
    const r = devicePixelRatio > 1.5 ? 2 : 1, w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; view = null; }
    const to = target(), e = calm || !view ? 1 : 1 - Math.exp(-dt * 5); view ||= { ...to };
    for (const k of ['x', 'z', 'k']) view[k] += (to[k] - view[k]) * e;
    const m = map(), p = me(), px = r;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#ecdcc4'; c.fillRect(0, 0, w, h);
    c.setTransform(view.k, 0, 0, view.k, w / 2 - view.x * view.k, h / 2 - view.z * view.k);
    c.drawImage(m.image, m.x, m.z, m.image.width / m.scale, m.image.height / m.scale);
    const path = l => { c.beginPath(); l.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); };
    c.lineCap = c.lineJoin = 'round';
    for (const s of shown) if (s !== pick) for (const l of s.lines) { path(l); c.strokeStyle = '#0b57a455'; c.lineWidth = 3.4 * px / view.k; c.stroke(); }
    if (pick) {
      for (const l of pick.lines) { path(l); c.strokeStyle = '#fff'; c.lineWidth = 11 * px / view.k; c.stroke(); }
      for (const l of pick.lines) { path(l); c.strokeStyle = '#0b57a4'; c.lineWidth = 7 * px / view.k; c.stroke(); }
      c.setLineDash([2 * px / view.k, 13 * px / view.k]); c.lineDashOffset = calm ? 0 : -now / 45 * px / view.k;   // lights running along the street, the way traffic goes
      for (const l of pick.lines) { path(l); c.strokeStyle = '#ffd977'; c.lineWidth = 3.4 * px / view.k; c.stroke(); }
      c.setLineDash([]);
    }
    const at = (x, z) => [(x - view.x) * view.k + w / 2, (z - view.z) * view.k + h / 2];
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (pick) { // a pin where you will start, and an arrow for the way you will face
      const [x, y] = at(pick.start.x, pick.start.z), hop = calm ? 0 : Math.abs(Math.sin(now / 330)) * 5 * px;
      c.save(); c.translate(x, y); c.rotate(pick.start.heading); c.fillStyle = '#8a1538'; c.strokeStyle = '#fff'; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(0, -30 * px); c.lineTo(8 * px, -17 * px); c.lineTo(-8 * px, -17 * px); c.closePath(); c.fill(); c.stroke(); c.restore();
      c.save(); c.translate(x, y - hop); c.scale(px, px); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-5, -9, -12, -14, -12, -23); c.arc(0, -23, 12, Math.PI, 0); c.bezierCurveTo(12, -14, 5, -9, 0, 0); c.fillStyle = '#8a1538'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); c.beginPath(); c.arc(0, -23, 4.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.restore();
    }
    const [x, y] = at(p.x, p.z);
    c.beginPath(); c.arc(x, y, (9 + (calm ? 0 : (now / 60) % 16)) * px, 0, 7); c.fillStyle = `rgba(11,87,164,${calm ? .2 : .32 * (1 - (now / 60) % 16 / 16)})`; c.fill();
    c.beginPath(); c.arc(x, y, 7 * px, 0, 7); c.fillStyle = '#0b57a4'; c.fill(); c.lineWidth = 2.5 * px; c.strokeStyle = '#fff'; c.stroke();
    c.font = `600 ${13 * px}px "Readex Pro",sans-serif`; c.textAlign = 'center'; c.lineWidth = 4 * px; c.lineJoin = 'round'; c.strokeStyle = '#fffaf5'; c.strokeText('You', x, y + 23 * px); c.fillStyle = '#2b1a1d'; c.fillText('You', x, y + 23 * px);
    raf = requestAnimationFrame(draw);
  }
  cv.addEventListener('click', e => { // the closest street to the tap
    if (!view) return;
    const b = cv.getBoundingClientRect(), r = cv.width / b.width, x = ((e.clientX - b.left) * r - cv.width / 2) / view.k + view.x, z = ((e.clientY - b.top) * r - cv.height / 2) / view.k + view.z;
    let best = null, d = 44 * r / view.k;
    for (const s of shown) for (const l of s.lines) for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], dx = l[i][0] - ax, dz = l[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), q = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (q < d) { d = q; best = s; }
    }
    choose(best);
  });

  const leave = s => { box.close(); if (s) go(s); };
  const step = n => choose(shown[(shown.indexOf(pick) + n + shown.length) % shown.length]);
  $('#sgo').addEventListener('click', () => leave(pick));
  $('#sluck').addEventListener('click', () => { // spin through a few signs before settling
    const rest = shown.filter(s => s !== pick); if (!rest.length) return;
    let n = calm ? 1 : 7; const tick = () => { choose(rest[Math.floor(Math.random() * rest.length)]); if (--n > 0) setTimeout(tick, 70 + (7 - n) * 28); }; tick();
  });
  $('#sclose').addEventListener('click', () => leave());
  $('#sprev').addEventListener('click', () => step(-1)); $('#snext').addEventListener('click', () => step(1));
  find.addEventListener('input', () => { cards(); if (shown.length) choose(shown.includes(pick) ? pick : shown[0]); else { pick = null; $('#sgo').disabled = true; } });
  box.addEventListener('keydown', e => {
    if (e.target === find && e.key !== 'Enter') return;
    if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Enter' && pick && e.target.tagName !== 'BUTTON') leave(pick); else return;
    e.preventDefault();
  });
  box.addEventListener('click', e => { if (e.target === box) leave(); });
  return {
    fill(l) { list = l; find.value = ''; find.hidden = l.length < 13; pick = null; cards(); },
    open(current) { view = null; find.value = ''; cards(); box.showModal(); $('#sgo').focus({ preventScroll: true }); choose(list.find(s => s.name === current) || shown[0]); clock = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); },
    get list() { return list; }, choose, draw,
  };
}
