// Delivery rules, free of drawing code. Places are {name,x,z}; distances in metres, time in seconds, pay in riyals.
export const FOOD = ['Karak and chapati', 'Machboos for two', 'Shawarma box', 'Kunafa tray', 'Luqaimat', 'Mixed grill', 'Biryani family pack', 'Balaleet breakfast', 'Fresh juices', 'Birthday cake', 'Grocery bag', 'Falafel wraps'];
// Average speed (m/s) a decent run manages, turns and stops included.
const PACE = { bicycle: 5.2, motorbike: 9, car: 8.5, escooter: 4.4 };
const DETOUR = 1.45;          // streets are longer than the straight line
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const any = a => a[Math.floor(Math.random() * a.length)];
// A random place at a comfortable distance, or the nearest thing to it.
function pick(places, from, lo, hi) {
  const rest = places.filter(p => p !== from && far(p, from) > 40);
  const good = rest.filter(p => far(p, from) >= lo && far(p, from) <= hi);
  return any(good.length ? good : rest) || null;
}
export const timeFor = (d, kind) => Math.round((d * DETOUR / PACE[kind] + 14) / 5) * 5;

export function newOrder(places, here, kind, lastFood) {
  const from = pick(places, here, 80, 350), to = from && pick(places, from, 220, 700);
  if (!to) return null;
  const d = far(from, to);
  return { food: any(FOOD.filter(f => f !== lastFood)), from, to, stage: 'pickup', wait: 0, condition: 1,
    limit: timeFor(d, kind), left: 0, pay: Math.round(8 + d / 60), kind };
}
export const target = o => o.stage === 'pickup' ? o.from : o.to;

// Changing vehicle on the road keeps the same share of the time.
export function changeVehicle(o, kind) {
  const k = PACE[o.kind] / PACE[kind]; o.left *= k; o.limit *= k; o.kind = kind;
}
// A knock of `speed` m/s into something shakes the food.
export const knock = (o, speed) => { if (o.stage === 'drop') o.condition = Math.max(.1, o.condition - Math.max(0, speed - .8) * .055); };

// Advances the order; returns 'collected', 'delivered', 'cancelled' or null. You have to all but stop to hand over.
export function tick(o, dt, pos, speed) {
  const near = far(pos, target(o)) < 11;
  o.near = near;
  if (o.stage === 'drop') { o.left -= dt; if (o.left < -o.limit) return 'cancelled'; }
  o.wait = near && Math.abs(speed) < 1.5 ? o.wait + dt : 0;
  if (o.wait < .7) return null;
  o.wait = 0;
  if (o.stage === 'pickup') { o.stage = 'drop'; o.left = o.limit; return 'collected'; }
  return 'delivered';
}

export function settle(o) {
  const late = Math.max(0, -o.left / o.limit), early = Math.max(0, o.left / o.limit);
  const stars = Math.max(1, Math.min(5, Math.round((5 - late * 4 - (1 - o.condition) * 4) * 2) / 2));
  const tip = o.left > 0 && stars >= 4 ? Math.round(2 + early * o.pay * .6) : 0;
  return { stars, tip, pay: o.pay, total: o.pay + tip };
}
export const clock = s => `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, '0')}`;
