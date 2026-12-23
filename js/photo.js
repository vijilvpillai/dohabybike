// Photographs of real ground and walls, from Poly Haven and ambientCG (both CC0, public domain).
// All colour photos go in one array texture and all relief in a second (red, green: surface normal;
// blue: roughness), so the shaders spend just two texture slots on nine materials.
// The city first draws with its procedural surfaces; the photos fade in when they arrive.
import * as THREE from 'three';

export const PHOTO = { asphalt: 0, cracked: 1, sand: 2, gravel: 3, grass: 4, brick: 5, slab: 6, concrete: 7, render: 8 };
const NAMES = Object.keys(PHOTO);

const blank = () => {
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * NAMES.length).fill(128), 1, 1, NAMES.length);
  t.needsUpdate = true; return t;
};
export const photoUniforms = () => ({ uPhC: { value: blank() }, uPhN: { value: blank() }, uPh: { value: 0 } });

/** Shader helpers. photo(): colour, relief and roughness, sampled twice at odd scales so that repeats don't show. */
export const PHOTO_GLSL = `
  uniform highp sampler2DArray uPhC, uPhN;
  uniform float uPh;
  void photo(float layer, vec2 p, float mixer, out vec3 col, out vec2 slope, out float rgh) {
    float k = smoothstep(0.38, 0.62, mixer);
    vec2 q = p * 0.713 + vec2(0.37, 0.61);
    vec3 n = mix(texture(uPhN, vec3(p, layer)).rgb, texture(uPhN, vec3(q, layer)).rgb, k);
    col = mix(texture(uPhC, vec3(p, layer)).rgb, texture(uPhC, vec3(q, layer)).rgb, k);
    slope = vec2(1.0 - 2.0 * n.r, 2.0 * n.g - 1.0); rgh = n.b;
  }
  // For laid patterns, which must not be mixed with themselves.
  void laid(float layer, vec2 p, out vec3 col, out vec2 slope, out float rgh) {
    vec3 n = texture(uPhN, vec3(p, layer)).rgb;
    col = texture(uPhC, vec3(p, layer)).rgb;
    slope = vec2(1.0 - 2.0 * n.r, 2.0 * n.g - 1.0); rgh = n.b;
  }`;

let loading = null;
/** Loads once per visit and shares the result between maps. */
export function loadPhotos(high) {
  return loading ||= (async () => {
    const size = high ? 1024 : 512, tag = high ? 'l' : 's', layer = size * size * 4;
    const colour = new Uint8Array(layer * NAMES.length), relief = new Uint8Array(layer * NAMES.length);
    await Promise.all(NAMES.flatMap((name, i) => [['c', colour], ['n', relief]].map(async ([kind, into]) => {
      const r = await fetch(`photo/${name}-${kind}-${tag}.webp`); if (!r.ok) throw new Error(`${name}: ${r.status}`);
      const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas'); c.width = c.height = size;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, size, size); image.close();
      into.set(g.getImageData(0, 0, size, size).data, i * layer);
    })));
    const make = (data, srgb) => {
      const t = new THREE.DataArrayTexture(data, size, size, NAMES.length);
      t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true; t.anisotropy = high ? 8 : 4; t.needsUpdate = true;
      return t;
    };
    return { colour: make(colour, true), relief: make(relief, false) };
  })().catch((e) => { loading = null; throw e; });
}
