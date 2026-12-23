// Small geometry kit for the bike and rider.
//
// Everything that moves rigidly together is a bone. All parts are collected
// into a few SkinnedMeshes (one per material), each vertex tied to exactly one
// bone, so the whole bike and rider costs three draw calls.

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
export const vec = (x, y, z) => new THREE.Vector3(x, y, z);

export class PartKit {
  constructor() {
    this.bones = [];
    this.buckets = new Map();
  }

  bone(parent, x = 0, y = 0, z = 0) {
    const bone = new THREE.Bone();
    bone.position.set(x, y, z);
    parent.add(bone);
    bone.userData.index = this.bones.length;
    this.bones.push(bone);
    return bone;
  }

  // Adds geometry, given in the bone's own space, to a material bucket.
  add(bone, geometry, color, bucket = 'matte') {
    if (!this.buckets.has(bucket)) {
      this.buckets.set(bucket, { position: [], normal: [], color: [], bone: [], index: [] });
    }
    const out = this.buckets.get(bucket);
    const base = out.position.length / 3;
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    const c = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) {
      out.position.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      out.normal.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      out.color.push(c.r, c.g, c.b);
      out.bone.push(bone.userData.index);
    }
    if (geometry.index) {
      for (const i of geometry.index.array) out.index.push(base + i);
    } else {
      for (let i = 0; i < pos.count; i++) out.index.push(base + i);
    }
    geometry.dispose();
    return this;
  }

  // Turns each bucket into one SkinnedMesh sharing a single skeleton.
  build(parent, materials) {
    // Vertices are already in bone space, so the bind pose is the identity.
    const skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const meshes = {};
    for (const [name, data] of this.buckets) {
      const count = data.bone.length;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
      const skinIndex = new Uint8Array(count * 4);
      const skinWeight = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        skinIndex[i * 4] = data.bone[i];
        skinWeight[i * 4] = 1;
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
      g.setIndex(data.index);
      const mesh = new THREE.SkinnedMesh(g, materials[name]);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.name = `bike-${name}`;
      // Vertices sit in many different spaces, so automatic bounds are wrong.
      mesh.frustumCulled = false;
      mesh.boundingSphere = new THREE.Sphere(vec(0, 0.9, 0), 1.6);
      parent.add(mesh);
      meshes[name] = mesh;
    }
    this.buckets.clear();
    return { meshes, skeleton };
  }
}

// ----------------------------------------------------------- basic shapes

// Tapered round tube between two points.
export function tube(a, b, r1, r2 = r1, sides = 10) {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r2, r1, dir.length(), sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  const mid = a.clone().lerp(b, 0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

// Smooth bent tube through several points.
export function bentTube(points, radius, segments = 20, sides = 8) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, segments, radius, sides, false);
}

export function ball(x, y, z, rx, ry = rx, rz = rx, detail = 12) {
  return new THREE.SphereGeometry(1, detail, Math.max(6, detail - 4))
    .applyMatrix4(new THREE.Matrix4().makeScale(rx, ry, rz)).translate(x, y, z);
}

export function box(x, y, z, sx, sy, sz) {
  return new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
}

// Disc or ring around the X axis (axles, chain rings, hubs).
export function axleCylinder(x, y, z, radius, width, sides = 16) {
  return new THREE.CylinderGeometry(radius, radius, width, sides)
    .rotateZ(Math.PI / 2).translate(x, y, z);
}

// Hoop in the wheel plane. `flat` squeezes or widens it along the axle.
export function hoop(radius, thickness, flat = 1, arc = Math.PI * 2, segments = 44, sides = 8) {
  return new THREE.TorusGeometry(radius, thickness, sides, segments, arc)
    .scale(1, 1, flat).rotateY(Math.PI / 2);
}

// Skin stretched over ellipses stacked along Y: used for limbs, torso, shoes.
// Each section is { y, rx, rz, x?, z?, sq? }; sq > 2 makes it boxier.
export function loft(sections, sides = 14) {
  const position = [], index = [];
  const rows = sections.length;
  for (const s of sections) {
    const e = 2 / (s.sq ?? 2);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const c = Math.cos(a), n = Math.sin(a);
      position.push(
        (s.x ?? 0) + Math.sign(c) * Math.abs(c) ** e * s.rx,
        s.y,
        (s.z ?? 0) + Math.sign(n) * Math.abs(n) ** e * s.rz);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const a = r * sides + i, b = r * sides + j, c = a + sides, d = b + sides;
      index.push(a, c, b, b, c, d);
    }
  }
  // Close both ends with a fan.
  for (const [r, flip] of [[0, false], [rows - 1, true]]) {
    const s = sections[r];
    const centre = position.length / 3;
    position.push(s.x ?? 0, s.y, s.z ?? 0);
    for (let i = 0; i < sides; i++) {
      const a = r * sides + i, b = r * sides + (i + 1) % sides;
      if (flip) index.push(centre, b, a); else index.push(centre, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// --------------------------------------------------------- two-bone limbs

const dirAB = vec(0, 0, 0), side = vec(0, 0, 0), mid = vec(0, 0, 0);
const axisX = vec(0, 0, 0), axisY = vec(0, 0, 0), axisZ = vec(0, 0, 0);
const basis = new THREE.Matrix4();

// Stands a limb bone at `from`, its -Y axis reaching for `to`, and its -Z side
// (shin, kneecap) turned towards `front`.
export function aimLimb(bone, from, to, front) {
  axisY.copy(from).sub(to).normalize();
  axisX.crossVectors(front, axisY).negate().normalize();
  axisZ.crossVectors(axisX, axisY);
  basis.makeBasis(axisX, axisY, axisZ);
  bone.quaternion.setFromRotationMatrix(basis);
  bone.position.copy(from);
}

// Places the middle joint of a limb (knee or elbow) so that both halves keep
// their length, bending towards `pole`. Returns the joint in `out`.
export function solveJoint(a, b, lenA, lenB, pole, out) {
  dirAB.copy(b).sub(a);
  const reach = Math.min(dirAB.length(), (lenA + lenB) * 0.9995);
  dirAB.normalize();
  const along = (lenA * lenA - lenB * lenB + reach * reach) / (2 * reach);
  const out2 = Math.sqrt(Math.max(0, lenA * lenA - along * along));
  side.copy(pole).addScaledVector(dirAB, -pole.dot(dirAB)).normalize();
  mid.copy(a).addScaledVector(dirAB, along).addScaledVector(side, out2);
  return out.copy(mid);
}
