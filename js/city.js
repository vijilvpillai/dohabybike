// Assembles the rideable city from parsed OpenStreetMap data (see CONTRACT.md for the shapes).
//   city-buildings.js  extruded footprints and the facade shader
//   city-ground.js     ground, areas, water, roads, markings
//   city-props.js      trees and decorative street lamps
//   city-street-*.js   kerb contour, pavements, markings, close-up textures, street furniture
//   city-extras.js     footbridges, railings on bridges, petrol stations and tea shops
//   city-query.js      collision and surface lookups for the physics (no three dependency)
import * as THREE from 'three';
import { createCollider, createSurfaces } from './city-query.js';
import { loadPhotos } from './photo.js';
import { createTiler, createUniforms } from './city-shared.js';
import { buildBuildings } from './city-buildings.js';
import { COVERS_ORDER, buildGround } from './city-ground.js';
import { createField } from './city-street-field.js';
import { buildLamps, buildTrees, foliageMaterial } from './city-props.js';
import { buildExtras } from './city-extras.js';
import { buildFurniture, coversMesh, seaWall } from './city-street-props.js';

const DAY = { high: new THREE.Color(0x6f9cc4), low: new THREE.Color(0xf6cf9a) };
const NIGHT = { high: new THREE.Color(0x070b18), low: new THREE.Color(0x2a2434) };

export function buildCity(city, opts = {}) {
  const high = (opts.quality || 'high') !== 'low';
  const bounds = usableBounds(city);
  city = { ...city, bounds };

  const uniforms = createUniforms(high);
  let gone = false;
  const photos = loadPhotos(high).then((p) => { if (gone) return; uniforms.uPhC.value = p.colour; uniforms.uPhN.value = p.relief; uniforms.uPh.value = fading = 0.001; })
    .catch((e) => console.warn('Photo textures not loaded:', e));
  let fading = 0;
  const surfaces = createSurfaces(city), wall = seaWall(city, surfaces);
  const extras = buildExtras(city, surfaces, high);
  const collider = createCollider(city, [...wall.walls, ...extras.walls]);
  collider.addPosts(extras.posts);
  const tile = createTiler(bounds);
  const field = createField(city, surfaces, high);

  const ground = buildGround(city, uniforms, tile, surfaces, field, collider, high);
  const buildings = buildBuildings(city, uniforms, tile, high);
  const foliage = foliageMaterial(uniforms);
  const trees = buildTrees(city, foliage, high);
  const lamps = buildLamps(surfaces, collider, field, high);
  collider.addPosts(lamps.posts);
  const furniture = buildFurniture(city, uniforms, foliage, { surfaces, field, collider, wall, signals: ground.signals, gives: ground.gives }, high);
  collider.addPosts(furniture.posts);
  const covers = coversMesh(surfaces, field, COVERS_ORDER);

  const group = new THREE.Group();
  group.name = 'city';
  group.add(...ground.meshes, ...buildings.meshes, ...trees.meshes, ...lamps.meshes, ...furniture.meshes, ...extras.meshes);
  if (covers) group.add(covers);
  // Nothing here moves as an object, so skip the per-frame matrix work.
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });

  // Trees and lamps are re-dealt around the camera whenever it has moved a few metres.
  let lastX = Infinity, lastZ = Infinity;
  function place(x, z) {
    furniture.placeClose(x, z);
    if (Math.hypot(x - lastX, z - lastZ) < 8) return;
    lastX = x; lastZ = z;
    trees.place(x, z);
    lamps.place(x, z);
    furniture.place(x, z);
  }

  function setTime(t01) {
    const t = Math.min(1, Math.max(0, Number(t01) || 0));
    // Lights come on through dusk rather than linearly from mid afternoon.
    const night = THREE.MathUtils.smoothstep(t, 0.3, 0.85);
    uniforms.uNight.value = night;
    uniforms.uSkyHigh.value.lerpColors(DAY.high, NIGHT.high, t);
    uniforms.uSkyLow.value.lerpColors(DAY.low, NIGHT.low, t);
    lamps.setNight(night); extras.setNight(night);
  }

  function update(dt, camPos) {
    if (fading && fading < 1) uniforms.uPh.value = fading = Math.min(1, fading + (dt || 0) * 1.6);
    uniforms.uTime.value = (uniforms.uTime.value + (dt || 0)) % 10000;
    if (camPos) place(camPos.x, camPos.z);
  }

  function dispose() {
    gone = true;
    const seen = new Set();
    group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry) seen.add(o.geometry);
      if (o.material) { seen.add(o.material); if (o.material.map) seen.add(o.material.map); }
    });
    for (const u of Object.values(uniforms)) if (u.value?.isTexture) seen.add(u.value);
    for (const d of seen) d.dispose();
    group.removeFromParent();
    group.clear();
  }

  const spawn = city.spawn || { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  place(spawn.x, spawn.z);
  setTime(0);

  return {
    group, signals: furniture.lights, signalTime: () => uniforms.uTime.value, resolve: collider.resolve, surfaceAt: surfaces.surfaceAt, heightAt: field.heightAt, setTime, update, dispose, photos,
    /** What was actually drawn; `lamps` are decoration, the rest come from the data. */
    stats: { buildings: buildings.count, trees: trees.count, roads: surfaces.roads.length, lamps: lamps.count, ...furniture.counts, ...extras.counts },
  };
}

/** The loader supplies bounds; fall back to the data's own extent if they are missing or broken. */
function usableBounds(city) {
  const b = city.bounds;
  if (b && [b.minX, b.maxX, b.minZ, b.maxZ].every(Number.isFinite) && b.maxX > b.minX && b.maxZ > b.minZ) return b;
  const r = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const grow = (x, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    r.minX = Math.min(r.minX, x); r.maxX = Math.max(r.maxX, x); r.minZ = Math.min(r.minZ, z); r.maxZ = Math.max(r.maxZ, z);
  };
  for (const o of city.roads || []) for (const p of o.pts) grow(p[0], p[1]);
  for (const o of [...(city.buildings || []), ...(city.areas || [])]) for (const p of o.ring) grow(p[0], p[1]);
  for (const t of city.trees || []) grow(t.x, t.z);
  return r.maxX > r.minX && r.maxZ > r.minZ ? r : { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
}
