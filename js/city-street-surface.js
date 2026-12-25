// The lit ground materials. All surfaces share one set of world-space samples and helpers; each
// body then writes linear albedo, `rough` and `bump` (the slope of the surface in x and z).
// On 'low' the material is Lambert and the relief is skipped.
import * as THREE from 'three';
import { PHOTO_GLSL } from './photo.js';

const COMMON = PHOTO_GLSL + `
  uniform sampler2D uNoise, uStone, uWear, uTurf;
  uniform float uTime;
  varying vec2 vUvM;
  varying vec3 vRibbon, vPosW;
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 57.0); }
  // Units laid on a grid. x: 1 in the joint, y: random per unit, z: how resolvable they are from here.
  // bond = 0.5 lays them like bricks (measured before the shift, which would otherwise break the derivatives).
  vec3 units(vec2 p, float t, float bond) {
    vec2 w = max(fwidth(p), vec2(1e-5));
    p.x += bond * mod(floor(p.y), 2.0);
    vec2 d = 0.5 - abs(fract(p) - 0.5);
    vec2 l = 1.0 - smoothstep(vec2(t) * 0.5, vec2(t) + w, d);
    float fade = 1.0 - smoothstep(0.22, 0.75, max(w.x, w.y));
    return vec3(max(l.x, l.y) * fade, hash(floor(p) + 7.0), fade);
  }
  float line(float d, float w) { float a = max(fwidth(d), 1e-4); return (1.0 - smoothstep(w - a, w + a, abs(d))) * min(1.0, w * 2.0 / max(a, 1e-4)); }`;

/** `solid`: ordinary depth-writing geometry; otherwise a painted layer. `blend`: honour alpha without leaving the opaque pass. */
export function groundMaterial(uniforms, body, { high = true, blend = false, solid = false } = {}) {
  const Base = high ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial;
  const m = new Base({ vertexColors: true, depthWrite: solid });
  if (high) { m.roughness = 0.9; m.metalness = 0; }
  if (blend) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRibbon;
        varying vec2 vUvM; varying vec3 vRibbon, vPosW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUvM = uv; vRibbon = aRibbon; vPosW = (modelMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 P = vPosW.xz;
        float vd = distance(cameraPosition, vPosW), rough = 0.92;
        vec2 bump = vec2(0.0);
        vec3 big = texture2D(uNoise, P * 0.0043).rgb, mid = texture2D(uNoise, P.yx * 0.031).rgb, fine = texture2D(uNoise, P * 0.21).rgb;
        vec3 pc, pc2; vec2 ps, ps2; float pr, pr2; // photo colour, slope, roughness
        float mixer = mid.b * 0.5 + texture2D(uNoise, P * 0.057).g * 0.5;
        ${body}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.05, 1.0);');
    if (high) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(-bump.x, 0.0, -bump.y, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => body + high;
  return m;
}

export const SAND = `
  vec4 st = texture2D(uStone, P * 0.41), sl = texture2D(uStone, P.yx * 0.093 + 0.3);
  vec3 wr = texture2D(uWear, P / 19.0).rgb;
  float gravel = smoothstep(0.42, 0.62, mid.g * 0.6 + big.g * 0.4 + 0.1 * fine.r);
  vec3 soil = mix(vec3(0.49, 0.375, 0.235), vec3(0.41, 0.345, 0.255), gravel);
  soil *= 0.8 + 0.28 * big.r + 0.2 * mid.r;
  soil *= mix(0.92 + 0.16 * fine.b, 0.62 + 0.85 * st.b, 0.35 + 0.5 * gravel);
  soil *= 1.0 - 0.18 * smoothstep(0.7, 0.95, sl.a) * (1.0 - gravel);
  float ruts = wr.b * smoothstep(0.5, 0.62, big.g * 0.7 + mid.b * 0.3) * smoothstep(0.35, 0.6, fine.g);
  photo(2.0, P / 2.6, mixer, pc, ps, pr); photo(3.0, P / 2.2, mixer, pc2, ps2, pr2);
  vec3 real = mix(pc, pc2, clamp(gravel * 0.75 + 0.35 * big.b, 0.0, 1.0)) * (0.72 + 0.34 * big.r + 0.24 * mid.r);
  soil = mix(soil, real * (1.0 - 0.1 * smoothstep(0.7, 0.95, sl.a)), uPh * 0.9);
  soil *= 1.0 - 0.6 * ruts;`;

const GROUND = `${SAND}
  diffuseColor.rgb = soil;
  bump = mix((st.rg - 0.5) * (0.35 + 0.7 * gravel), mix(ps, ps2, gravel) * 1.1 + (st.rg - 0.5) * 0.25 * gravel, uPh) * (1.0 - ruts);
  rough = mix(rough, 0.96, uPh);`;

// vRibbon.x: kind (0 beach, 1 paving, 2 grass, 3 apron), vRibbon.y: 0 inside .. 1 at the feathered outer edge
const AREAS = `
  float kind = vRibbon.x, edge = vRibbon.y;
  if (kind > 1.5 && kind < 2.5) {
    vec3 t1 = texture2D(uTurf, P / 1.9).rgb, t2 = texture2D(uTurf, mat2(0.8, 0.6, -0.6, 0.8) * P / 5.3).rgb;
    vec3 g = t1 * (0.55 + 1.6 * t2.g);
    g *= vec3(1.12, 1.02, 0.9) * (0.85 + 0.5 * mid.g + 0.3 * big.r);
    photo(4.0, P / 1.7, mixer, pc, ps, pr); photo(4.0, P / 5.9, mid.g, pc2, ps2, pr2);
    g = mix(g, pc * (0.45 + 5.2 * pc2.g) * (0.8 + 0.45 * mid.g), uPh);
    float thirsty = smoothstep(0.5, 0.72, mid.r * 0.55 + big.g * 0.5);
    g = mix(g, dot(g, vec3(0.45)) * vec3(2.1, 1.7, 0.8), thirsty * 0.45);
    float mow = sin((P.x * 0.6 + P.y * 0.8) * 1.9); // mower passes, barely there
    diffuseColor.rgb = mix(g, vec3(dot(g, vec3(0.33))), 0.14) * (1.0 + 0.05 * smoothstep(-0.4, 0.4, mow) * (1.0 - thirsty));
    bump = mix((t1.gr - 0.12) * 1.2, ps * 1.3, uPh);
    rough = 0.95;
  } else if (kind > 0.5) {
    vec2 size = kind > 2.5 ? vec2(0.4) : vec2(0.6);
    vec3 u = units(P / size, 0.018, 0.0);
    vec3 st = texture2D(uStone, P * 0.9).rgb;
    diffuseColor.rgb = mix(vec3(0.40, 0.36, 0.30), vec3(0.45, 0.42, 0.37), u.y * u.z) * (0.76 + 0.3 * mid.g + 0.22 * st.b);
    if (kind < 2.5) { // a darker stone frame every nine slabs
      vec2 f = step(mod(floor(P / size), 9.0), vec2(0.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.215, 0.165) * (0.7 + 0.5 * st.b), max(f.x, f.y) * 0.75);
    }
    diffuseColor.rgb *= (1.0 + (u.y - 0.5) * 0.16 * u.z) * (1.0 - 0.32 * u.x) * (1.0 - 0.25 * smoothstep(0.5, 0.75, big.g * 0.5 + mid.r * 0.5));
    bump = (st.rg - 0.5) * 0.12 + (vec2(u.y, fract(u.y * 7.0)) - 0.5) * 0.02 * u.z;
    rough = 0.78 + 0.15 * u.x;
    laid(6.0, P / 2.4, pc, ps, pr);
    diffuseColor.rgb = mix(diffuseColor.rgb, pc * (0.8 + 0.3 * mid.g) * (1.0 - 0.22 * smoothstep(0.5, 0.75, big.g * 0.5 + mid.r * 0.5)), uPh);
    bump = mix(bump, ps * 0.8, uPh); rough = mix(rough, pr, uPh);
  } else {
    diffuseColor.rgb = vec3(0.56, 0.47, 0.34) * (0.8 + 0.2 * mid.r + 0.2 * fine.b);
    bump = (texture2D(uNoise, P * 0.4).rg - 0.5) * 0.25;
  }
  diffuseColor.a = 1.0 - smoothstep(0.0, 0.42, edge - 0.58 * (0.55 * fine.g + 0.45 * texture2D(uNoise, P * 0.9).b));`;

// vRibbon: half width, kind (0 paved, 1 track, 2 cycleway)
const PATHS = `
  float e = vRibbon.x - abs(vUvM.y);
  vec3 st = texture2D(uStone, P * 0.8).rgb;
  if (vRibbon.y < 0.5) { // interlocking pavers in running bond with a darker border course
    vec3 u = units(vUvM / vec2(0.2, 0.1), 0.06, 0.5);
    float tone = mix(0.5, u.y, u.z), red = step(e, 0.32) * (1.0 - step(e, 0.12));
    vec3 c = mix(vec3(0.40, 0.335, 0.265), vec3(0.47, 0.43, 0.36), tone);
    c = mix(c, vec3(0.27, 0.235, 0.21), step(0.86, tone) * u.z * 0.7);
    c = mix(c, vec3(0.30, 0.17, 0.125) * (0.8 + 0.4 * tone), red);
    c = mix(c, vec3(0.43, 0.41, 0.37), step(e, 0.12));
    diffuseColor.rgb = c * (1.0 - 0.45 * u.x) * (0.8 + 0.25 * mid.g + 0.2 * st.b);
    bump = (st.rg - 0.5) * 0.1 + (vec2(u.y, fract(u.y * 9.0)) - 0.5) * 0.05 * u.z;
    rough = 0.82;
    laid(5.0, vUvM / 1.7, pc, ps, pr);
    pc *= mix(vec3(1.0), vec3(0.78, 0.50, 0.42), red) * (0.78 + 0.28 * mid.g + 0.12 * big.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, e < 0.12 ? c * 0.85 : pc, uPh);
    bump = mix(bump, ps * 0.9, uPh); rough = mix(rough, pr, uPh);
  } else {
    diffuseColor.rgb *= 0.75 + 0.2 * mid.g + 0.35 * st.b;
    bump = (st.rg - 0.5) * 0.3;
    if (vRibbon.y > 1.5 && vRibbon.y < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6), line(e - 0.15, 0.05) * 0.7);
  }
  float drift = smoothstep(0.5, 0.0, e) * smoothstep(0.35, 0.7, mid.r + 0.3 * fine.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.37, 0.25), 0.6 * drift + 0.12 * big.g);`;

// vRibbon: half width, rank (0 = no lanes here, just surface)
const ASPHALT = `
  vec4 a1 = texture2D(uStone, P * 0.83);
  float grain = a1.b * 0.65 + texture2D(uStone, P.yx * 0.231 + 0.41).b * 0.35;
  vec3 w1 = texture2D(uWear, P / 14.0).rgb, w2 = texture2D(uWear, mat2(0.8, 0.6, -0.6, 0.8) * P / 31.0 + 0.3).rgb;
  vec3 tone = diffuseColor.rgb * (0.5 + 1.25 * grain) * (0.78 + 0.32 * big.r + 0.2 * mid.r);
  rough = 0.88 - 0.1 * grain;
  float shade = dot(diffuseColor.rgb, vec3(0.333)) / 0.088, aged = smoothstep(0.44, 0.62, big.g * 0.7 + mid.b * 0.4);
  photo(0.0, P / 2.3, mixer, pc, ps, pr); photo(1.0, P.yx / 3.4, 0.0, pc2, ps2, pr2);
  pc = mix(pc, pc2, aged * 0.85); ps = mix(ps, ps2.yx, aged * 0.85); pr = mix(pr, pr2, aged * 0.85);
  tone = mix(tone, pc * shade * (0.62 + 0.45 * big.r + 0.3 * mid.r), uPh * 0.92);
  rough = mix(rough, clamp(pr, 0.6, 0.95), uPh * 0.8);
  float relief = 0.55;
  if (vRibbon.y > 0.5) {
    float lanes = max(1.0, floor(vRibbon.x * 2.0 / 3.45 + 0.5)), lw = vRibbon.x * 2.0 / lanes;
    float u = (vUvM.y + vRibbon.x) / lw, c = (fract(u) - 0.5) * lw, id = floor(u);
    c += (texture2D(uNoise, vec2(vUvM.x * 0.004, id * 0.37)).r - 0.5) * 0.5;       // drivers wander
    float t = (abs(c) - 0.8) / 0.27, track = exp(-t * t), o = c / 0.3, busy = min(1.0, vRibbon.y / 4.0);
    tone *= 1.0 + busy * (0.11 * track - 0.26 * exp(-o * o) * (0.5 + mid.g));
    rough -= 0.11 * track * busy; relief *= 1.0 - 0.45 * track;
    // Reinstated trenches and patches: one candidate rectangle per lane and 17 m.
    vec2 cell = vec2(floor(vUvM.x / 17.0), id + floor(vRibbon.x * 13.0 + 0.5));
    float h = hash(cell), k = hash(cell + 31.0);
    if (h > 0.76) {
      vec2 q = vec2(mod(vUvM.x, 17.0) - 8.5 + (k - 0.5) * 7.0, (fract(u) - 0.5) * lw + (k - 0.5) * 0.7);
      vec2 b = vec2(h > 0.93 ? 0.35 : 0.7 + 2.6 * k, h > 0.93 ? lw * 0.5 : 0.45 + 0.7 * fract(k * 9.0)) - abs(q);
      float inside_ = min(b.x, b.y), aa = fwidth(inside_) + 0.012;
      tone = mix(tone, vec3(0.052, 0.051, 0.05) * (0.45 + 1.3 * grain) * (0.8 + 0.5 * k), smoothstep(-aa, aa, inside_) * 0.8);
      tone *= 1.0 - 0.5 * line(inside_, 0.018);
      rough += 0.05 * step(0.0, inside_);
    }
    tone *= 1.0 - 0.3 * line((fract(u + 0.5) - 0.5) * lw + 0.13, 0.012) * step(0.5, u) * step(u, lanes - 0.5); // paver-lane joint
    tone *= 1.0 - 0.45 * line(mod(vUvM.x + 11.0, 43.0) - 21.0, 0.014);             // day joint
  }
  float old = smoothstep(0.34, 0.6, big.g * 0.7 + mid.b * 0.4);
  float crack = max(w1.r * old, w2.r * 0.8 * old);
  tone *= 1.0 - 0.72 * crack;
  tone *= 1.0 - 0.5 * w1.g * (0.4 + mid.g) - 0.3 * w2.g;
  rough -= 0.15 * w1.g;
  tone = mix(tone, vec3(0.24, 0.2, 0.15), 0.10 * smoothstep(0.4, 0.75, big.b * 0.5 + mid.r * 0.6)); // dust haze
  bump = mix((a1.rg - 0.5), ps * 0.85 + (a1.rg - 0.5) * 0.2, uPh) * relief + (mid.rg - 0.5) * 0.03;
  diffuseColor.rgb = tone;`;

// Inside the carriageway along the kerb: vUvM.y = metres from the kerb, vRibbon.y rank, vRibbon.z drop
const GUTTER = `
  float y = vUvM.y;
  float dust = (1.0 - smoothstep(0.0, 0.3 + 0.7 * mid.g, y)) * (0.25 + 0.75 * smoothstep(0.25, 0.7, mid.r * 0.6 + fine.g * 0.5));
  vec3 st = texture2D(uStone, P * 0.83).rgb;
  diffuseColor = vec4(vec3(0.36, 0.295, 0.2) * (0.6 + 0.8 * st.b), dust * 0.62);
  float crevice = (1.0 - smoothstep(0.0, 0.07, y)) * 0.6;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), crevice); diffuseColor.a = max(diffuseColor.a, crevice);
  if (vRibbon.y > 2.5) {
    float worn = smoothstep(0.12, 0.5, st.b * 0.75 + mid.g * 0.55 - 0.06), l = line(y - 0.45, 0.065) * worn * (1.0 - smoothstep(0.35, 0.7, vRibbon.z)) * 0.92;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.41, 0.07) * (0.8 + 0.3 * mid.g), l); diffuseColor.a = max(diffuseColor.a, l);
    rough = 0.7;
  }`;

// Paint: vUvM.y runs -1..1 across the line
const MARKS = `
  float grit = texture2D(uStone, P * 0.83).b, wear = texture2D(uWear, P / 14.0).r;
  float e = 1.0 - abs(vUvM.y), scuff = grit * 0.7 + mid.g * 0.45 + fine.g * 0.25;
  float keep = smoothstep(0.24, 0.52, scuff) * smoothstep(0.0, 0.3, e + 0.3 * grit - 0.05);
  diffuseColor.rgb *= 0.72 + 0.35 * mid.g + 0.12 * grit;
  diffuseColor.a = keep * (1.0 - 0.8 * wear * smoothstep(0.34, 0.6, big.g * 0.7 + mid.b * 0.4)) * 0.93;
  rough = 0.62;`;

// The raised kerb and pavement. vUvM: metres along, metres out from the kerb face (negative = down the face).
// vRibbon: pavement width, rank, drop
const KERB = `
  float o = vUvM.y, s = vUvM.x, w = vRibbon.x;
  vec3 st = texture2D(uStone, vec2(s, o) * 0.9).rgb;
  if (o < 0.17) {
    float j = line(fract(s) - 0.5, 0.008) * (1.0 - smoothstep(18.0, 40.0, vd));
    vec3 conc = vec3(0.36, 0.34, 0.30) * (0.72 + 0.35 * st.b + 0.2 * mid.g);
    laid(7.0, vec2(s, o) / 1.3, pc, ps, pr);
    conc = mix(conc, pc * (0.85 + 0.25 * mid.g), uPh);
    if (vRibbon.y > 3.5) { // main roads: weathered black and white blocks
      float q = s * 0.5, aa = max(fwidth(q), 1e-4), blk = smoothstep(0.25 - aa, 0.25 + aa, abs(fract(q - 0.25) - 0.5));
      vec3 paint = mix(vec3(0.045), vec3(0.60, 0.585, 0.54), mix(blk, 0.5, smoothstep(0.25, 0.7, aa)));
      conc = mix(conc, paint, 0.92 * smoothstep(0.16, 0.42, st.b * 0.6 + fine.g * 0.5 + (o < 0.0 ? 0.08 : 0.0)));
    }
    conc *= 1.0 - 0.6 * j;
    float low = smoothstep(-0.03, -0.12, o);
    diffuseColor.rgb = mix(conc, vec3(0.20, 0.165, 0.115), 0.55 * low + 0.16 * mid.r); // splash and tyre scuffs
    diffuseColor.rgb *= mix(1.0, 0.45 + 1.62 * pc.g, uPh); // the grain of the concrete shows through the paint
    rough = 0.8; bump = mix((st.rg - 0.5) * 0.12, ps * 0.6, uPh);
  } else if (o > w + 0.03) {
    ${SAND}
    diffuseColor.rgb = soil * 0.9;
  } else {
    vec3 u = units(vec2(s / 0.2, o / 0.1), 0.07, 0.5);
    float tone = mix(0.5, u.y, u.z), course = step(o, 0.4) + step(w - 0.2, o);
    vec3 c = mix(vec3(0.385, 0.33, 0.265), vec3(0.465, 0.425, 0.355), tone);
    c = mix(c, vec3(0.26, 0.23, 0.205), step(0.87, tone) * u.z * 0.7);
    float band = step(0.5, fract(s / 6.0)) * step(fract(s / 6.0), 0.567); // a red course every 6 m
    c = mix(c, vec3(0.30, 0.165, 0.12) * (0.78 + 0.45 * tone), clamp(course + band, 0.0, 1.0) * 0.85);
    laid(5.0, vec2(s, o) / 1.7, pc, ps, pr);
    c = mix(c, pc * mix(vec3(1.0), vec3(0.78, 0.50, 0.42), clamp(course + band, 0.0, 1.0)), uPh);
    float jt = u.x * (1.0 - uPh);
    bool blister = false;
    if (vRibbon.z > 0.55 && o > 0.42 && o < 1.02) { // blister paving at the crossing
      vec2 b = vec2(s, o) / 0.0667; float r2 = length(fract(b) - 0.5), k = 1.0 - smoothstep(0.35, 1.0, fwidth(b.x));
      blister = true;
      c = vec3(0.50, 0.36, 0.085) * (0.85 + 0.25 * mid.g) * (1.0 + k * (0.25 * (1.0 - smoothstep(0.2, 0.32, r2)) - 0.12));
      jt = units(vec2(s, o - 0.42) / 0.4, 0.02, 0.0).x;
    }
    diffuseColor.rgb = c * (1.0 - 0.5 * jt) * (0.8 + 0.25 * mid.g + 0.2 * st.b);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.37, 0.25), 0.55 * smoothstep(0.45, 0.8, mid.r + 0.25 * fine.g + 0.2 * smoothstep(w - 0.5, w, o)));
    diffuseColor.rgb *= 1.0 - 0.35 * texture2D(uWear, P / 9.0).g;
    bump = (st.rg - 0.5) * 0.1 + (vec2(u.y, fract(u.y * 9.0)) - 0.5) * 0.06 * u.z;
    rough = 0.8;
    if (!blister) { bump = mix(bump, ps * 0.9, uPh); rough = mix(rough, pr, uPh); }
  }`;

// Shallows and foam along the shore. vUvM: metres along, metres out from the edge; vRibbon.x: strip width
const SHORE = `
  float d = vUvM.y / vRibbon.x;
  float lap = sin(uTime * 0.7 + vUvM.x * 0.21 + mid.r * 9.0) * 0.5 + 0.5;
  float foamN = texture2D(uNoise, P * 0.33 + vec2(0.02, 0.013) * uTime).b * 0.5 + texture2D(uNoise, P * 0.11 - vec2(0.012, 0.02) * uTime).g * 0.7;
  float edge = 0.22 + 0.5 * lap * mid.g;
  float foam = smoothstep(0.42, 0.62, foamN) * (1.0 - smoothstep(edge, edge + 0.55, vUvM.y)) + 0.5 * line(vUvM.y - 1.1 - lap * 0.5, 0.09) * smoothstep(0.5, 0.7, foamN);
  float shade = 1.0 - smoothstep(0.0, 0.5, vUvM.y);
  diffuseColor = vec4(mix(vec3(0.13, 0.29, 0.25), vec3(0.05, 0.07, 0.055), shade * 0.7), (1.0 - smoothstep(0.0, 1.0, d)) * 0.62);
  diffuseColor = mix(diffuseColor, vec4(0.72, 0.75, 0.73, 1.0), clamp(foam, 0.0, 0.85));
  rough = mix(0.2, 0.8, clamp(foam, 0.0, 1.0));`;

export const BODY = { GROUND, AREAS, PATHS, ASPHALT, GUTTER, MARKS, KERB, SHORE };

/** The sea: three scrolling wave sets bend the normal; sky and sun come from the scene (or a gradient without an environment map). */
export function waterMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.13, metalness: 0, depthWrite: false });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPosW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPosW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uNight;
        uniform vec3 uSkyHigh, uSkyLow;
        uniform sampler2D uNoise;
        varying vec3 vPosW;
        vec2 slope(vec2 p, float e) { // finite difference of the wave height
          float h = texture2D(uNoise, p).r;
          return vec2(texture2D(uNoise, p + vec2(e, 0.0)).r - h, texture2D(uNoise, p + vec2(0.0, e)).r - h);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wp = vPosW.xz;
        float dist = length(cameraPosition - vPosW);
        float swell = texture2D(uNoise, wp * 0.003 + uTime * 0.0012).r, gust = texture2D(uNoise, wp.yx * 0.0011 - uTime * 0.0007).g;
        diffuseColor.rgb *= 0.6 + 0.8 * swell;
        float calm = 1.0 / (1.0 + dist * 0.012);
        vec2 sl = slope(wp * 0.021 + vec2(0.006, 0.0035) * uTime, 0.012) * 0.8
                + slope(mat2(0.8, 0.6, -0.6, 0.8) * wp * 0.067 - vec2(0.013, 0.019) * uTime, 0.012) * 0.6
                + (texture2D(uNoise, wp * 0.17 + vec2(0.05, 0.034) * uTime).gr - 0.5) * 0.12
                + (texture2D(uNoise, mat2(0.6, -0.8, 0.8, 0.6) * wp * 0.47 - vec2(0.07, 0.05) * uTime).rg - 0.5) * 0.16
                + (texture2D(uNoise, mat2(0.28, 0.96, -0.96, 0.28) * wp * 1.13 + vec2(0.11, -0.08) * uTime).gr - 0.5) * 0.14;
        vec2 lull = vec2(sl * (0.5 + 0.8 * gust) * calm);
        vec3 waveN = normalize(vec3(lull.x, 1.0, lull.y));`)
      // Distant waves are smaller than a pixel: turn them into roughness so the sun path widens instead of sparkling.
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.12, 0.34, smoothstep(5.0, 250.0, dist));')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(waveN, 0.0)).xyz);')
      .replace('#include <opaque_fragment>', `
        #ifndef USE_ENVMAP
        vec3 V = normalize(vPosW - cameraPosition), R = reflect(V, waveN);
        float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(-V, waveN), 0.0, 1.0), 5.0);
        outgoingLight += mix(uSkyLow, uSkyHigh, smoothstep(0.0, 0.5, R.y)) * fres * 0.7;
        #endif
        #include <opaque_fragment>`);
  };
  return m;
}
