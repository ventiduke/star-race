// The parts bin every model in the 3D view is built from.
//
// Nothing here is loaded: every hull, gate and nozzle is generated, because a
// page that has to fetch forty megabytes of meshes before the first frame is
// not a page anybody opens twice on a phone. The style guide asks for
// hard-surface machines, and hard surfaces are what a few lofted sections and
// chamfered boxes are good at.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Emblem, Plate } from './livery';

/** The palette, from the style guide. One place, so a ship and a gate agree. */
export const INK = {
  space: 0x06090f,
  carbon: 0x1c2026,
  gunmetal: 0x3a414a,
  ceramic: 0xe6e9ed,
  cyan: 0x38d9ff,
  cobalt: 0x1e88e5,
  orange: 0xe66a1f,
  crimson: 0xd7263d,
  amber: 0xf5a623,
  violet: 0x9b6bff,
  green: 0x6ee7a8,
} as const;

/** Ceramic as a hull wears it: white to the eye, and under the glow's threshold when lit. */
const CERAMIC_LIT = 0xc6cad0;

/**
 * What a piece is made of, as whoever is building a model says it. The three
 * painted keys — the hull itself and its two trim colours — and every glow
 * are baked into one mesh each, coloured by vertex, so a ship's paint is one
 * draw call and so are all its lights, whatever colours they are.
 */
export type MatKey =
  | 'carbon'
  | 'body'
  | 'gunmetal'
  | 'ceramic'
  | 'titanium'
  | 'glass'
  | 'primary'
  | 'accent'
  | 'dark'
  | 'glow'
  | 'glowCyan'
  | 'glowAmber'
  | 'glowViolet'
  | 'glowGreen'
  | 'glowRed'
  | 'hazard';

/** The meshes a model is baked into: one per material that really differs. */
export type BinKey = 'carbon' | 'gunmetal' | 'ceramic' | 'titanium' | 'glass' | 'paint' | 'dark' | 'glow' | 'hazard';

const GLOW_OF: Partial<Record<MatKey, number>> = {
  glowCyan: INK.cyan,
  glowAmber: INK.amber,
  glowViolet: INK.violet,
  glowGreen: INK.green,
  glowRed: 0xff4a3a,
};
/**
 * How far past white a light is drawn. Enough that the glow pass finds the
 * bright ones; not so far that every colour burns out to the same white, or a
 * part lit in its type's colour could not be told from another's.
 */
const GLOW_STRENGTH = 1.7;

const binOf = (key: MatKey): BinKey =>
  key === 'body' || key === 'primary' || key === 'accent'
    ? 'paint'
    : key === 'glow' || key in GLOW_OF
      ? 'glow'
      : (key as BinKey);

/** How a painted surface takes the light. Looks only. */
export type Sheen = 'satin' | 'gloss' | 'matte' | 'metal';

const SHEEN: Record<Sheen, { roughness: number; metalness: number }> = {
  satin: { roughness: 0.5, metalness: 0.35 },
  gloss: { roughness: 0.2, metalness: 0.3 },
  matte: { roughness: 0.88, metalness: 0.05 },
  metal: { roughness: 0.32, metalness: 0.85 },
};

let weave: THREE.CanvasTexture | undefined;

/** A carbon weave, as a bump: the one texture a dark hull needs to catch light. */
function weaveTexture(): THREE.CanvasTexture {
  if (weave !== undefined) return weave;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const over = (x / cell + y / cell) % 2 === 0;
      const grad = over
        ? ctx.createLinearGradient(x, y, x + cell, y)
        : ctx.createLinearGradient(x, y, x, y + cell);
      grad.addColorStop(0, '#5a5a5a');
      grad.addColorStop(0.5, '#b0b0b0');
      grad.addColorStop(1, '#5a5a5a');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  weave = new THREE.CanvasTexture(canvas);
  weave.wrapS = THREE.RepeatWrapping;
  weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(6, 6);
  return weave;
}

/**
 * The materials one model is baked in. The paint and the glow carry their
 * colours on the vertices (see `Kit`), so what is made here is how each takes
 * the light and nothing about who it belongs to.
 */
export function shipMaterials(sheen: Sheen = 'satin'): Record<BinKey, THREE.Material> {
  return {
    paint: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, ...SHEEN[sheen] }),
    carbon: new THREE.MeshStandardMaterial({
      color: INK.carbon,
      roughness: 0.48,
      metalness: 0.55,
      bumpMap: weaveTexture(),
      bumpScale: 0.6,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      color: INK.gunmetal,
      roughness: 0.42,
      metalness: 0.85,
    }),
    // A step down from the palette's white: in full sun the palette's own
    // is brighter than anything that is meant to glow.
    ceramic: new THREE.MeshStandardMaterial({
      color: CERAMIC_LIT,
      roughness: 0.62,
      metalness: 0.08,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0x9aa0a8,
      roughness: 0.28,
      metalness: 1,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x0a1626,
      roughness: 0.06,
      metalness: 0.9,
      emissive: 0x0b2a44,
      emissiveIntensity: 0.5,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: 0x0d1014,
      roughness: 0.8,
      metalness: 0.4,
    }),
    // Every light on the model, whatever its colour: unlit, and brighter than white.
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
    hazard: new THREE.MeshStandardMaterial({
      color: 0xf2c230,
      roughness: 0.6,
      metalness: 0.2,
    }),
  };
}

/**
 * How a model's paint is laid on. `primary` and `accent` are the two colours a
 * piece can ask for by name; a piece added as `body` is painted by `coat`,
 * face by face, which is how a hull gets a belly and a pattern.
 */
export interface Paint {
  readonly primary: number;
  readonly accent: number;
  /**
   * The colour of a point on the hull, given where it is and which way its
   * surface faces, in the model's own space. Left out, a body is all primary.
   */
  readonly coat?: (at: THREE.Vector3, normal: THREE.Vector3) => number;
  /**
   * The narrowest thing the coat paints. A face is looked at this closely
   * before it is taken to be one colour — on the word of its corners alone, a
   * band across the middle of a hull whose only corners are at its two ends
   * would be missed. Left out, corners are trusted: right for a coat with no
   * pattern in it, and free.
   */
  readonly coatDetail?: number;
}

/** No pattern is cut finer than this: an edge is followed to within it. */
const COAT_GRAIN = 0.07;

/**
 * Collects geometry by material and bakes it into one mesh each, so a ship of
 * sixty parts is half a dozen draw calls rather than sixty.
 */
export class Kit {
  private readonly bins = new Map<BinKey, THREE.BufferGeometry[]>();
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  /** What a piece added as `glow` is lit in. A part sets it to the colour of its kind. */
  tone: number = INK.cyan;

  constructor(private readonly paint: Paint = { primary: INK.cyan, accent: INK.cyan }) {}

  /** Everything added inside `body` is placed relative to this transform. */
  at(
    position: readonly [number, number, number],
    body: () => void,
    rotation: readonly [number, number, number] = [0, 0, 0],
    scale: number | readonly [number, number, number] = 1,
  ): void {
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...s),
    );
    const top = this.stack[this.stack.length - 1] as THREE.Matrix4;
    this.stack.push(top.clone().multiply(local));
    body();
    this.stack.pop();
  }

  add(
    geometry: THREE.BufferGeometry,
    material: MatKey,
    position: readonly [number, number, number] = [0, 0, 0],
    rotation: readonly [number, number, number] = [0, 0, 0],
    scale: number | readonly [number, number, number] = 1,
  ): void {
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...s),
    );
    const top = this.stack[this.stack.length - 1] as THREE.Matrix4;
    // Non-indexed and stripped to what every part has, or merging refuses.
    let flat = geometry.index === null ? geometry.clone() : geometry.toNonIndexed();
    for (const name of Object.keys(flat.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv')
        flat.deleteAttribute(name);
    }
    flat.applyMatrix4(top.clone().multiply(local));
    const key = binOf(material);
    if (key === 'paint') {
      if (material === 'body' && this.paint.coat !== undefined)
        flat = coated(flat, this.paint.coat, this.paint.coatDetail ?? Infinity);
      else tinted(flat, new THREE.Color(material === 'accent' ? this.paint.accent : this.paint.primary));
    } else if (key === 'glow') {
      tinted(flat, new THREE.Color(GLOW_OF[material] ?? this.tone).multiplyScalar(GLOW_STRENGTH));
    }
    if (flat.getAttribute('uv') === undefined) {
      const count = flat.getAttribute('position').count;
      flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    const bin = this.bins.get(key) ?? [];
    bin.push(flat);
    this.bins.set(key, bin);
  }

  /** Bake it. The kit is spent afterwards. */
  finish(materials: Record<BinKey, THREE.Material>): THREE.Group {
    const group = new THREE.Group();
    for (const [key, parts] of this.bins) {
      const merged = mergeGeometries(parts, false);
      if (merged === null) continue;
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.name = key;
      group.add(mesh);
      for (const part of parts) part.dispose();
    }
    this.bins.clear();
    return group;
  }
}

/** One colour on every vertex of a piece. */
function tinted(geometry: THREE.BufferGeometry, colour: THREE.Color): void {
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([colour.r, colour.g, colour.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}

/**
 * A piece painted face by face. A face the coat would paint two colours is
 * cut in two along its longest side, and again, until each bit is one colour
 * or too small to matter — so a stripe has a clean edge across a wing that
 * was two triangles, and a hull of one colour costs nothing extra at all.
 */
function coated(
  geometry: THREE.BufferGeometry,
  coat: (at: THREE.Vector3, normal: THREE.Vector3) => number,
  detail: number,
): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const colour = new THREE.Color();
  const face = new THREE.Vector3();
  const mid = new THREE.Vector3();
  type Corner = { p: THREE.Vector3; n: THREE.Vector3 };
  const emit = (a: Corner, b: Corner, c: Corner, hex: number): void => {
    colour.setHex(hex);
    for (const corner of [a, b, c]) {
      positions.push(corner.p.x, corner.p.y, corner.p.z);
      normals.push(corner.n.x, corner.n.y, corner.n.z);
      colours.push(colour.r, colour.g, colour.b);
    }
  };
  const cut = (a: Corner, b: Corner, c: Corner, depth: number): void => {
    // Which way the face looks is the face's own: a smooth hull still has one belly.
    face.subVectors(b.p, a.p).cross(mid.subVectors(c.p, a.p)).normalize();
    const flatN = face.clone();
    const ca = coat(a.p, flatN);
    const cb = coat(b.p, flatN);
    const cc = coat(c.p, flatN);
    mid.copy(a.p).add(b.p).add(c.p).multiplyScalar(1 / 3);
    const cm = coat(mid, flatN);
    const ab = a.p.distanceToSquared(b.p);
    const bc = b.p.distanceToSquared(c.p);
    const cA = c.p.distanceToSquared(a.p);
    const longest = Math.max(ab, bc, cA);
    let same = ca === cb && cb === cc && cc === cm;
    if (same && Number.isFinite(detail)) {
      // Looked at all over, as finely as the narrowest thing that could be painted on it.
      const steps = Math.min(14, Math.ceil(Math.sqrt(longest) / detail));
      for (let i = 0; i <= steps && same; i += 1) {
        for (let j = 0; i + j <= steps && same; j += 1) {
          mid
            .copy(a.p)
            .multiplyScalar(1 - (i + j) / steps)
            .addScaledVector(b.p, i / steps)
            .addScaledVector(c.p, j / steps);
          same = coat(mid, flatN) === cm;
        }
      }
    }
    if (same || depth > 12 || longest < COAT_GRAIN * COAT_GRAIN) {
      emit(a, b, c, cm);
      return;
    }
    const split = (u: Corner, v: Corner): Corner => ({
      p: u.p.clone().add(v.p).multiplyScalar(0.5),
      n: u.n.clone().add(v.n).normalize(),
    });
    if (longest === ab) {
      const m = split(a, b);
      cut(a, m, c, depth + 1);
      cut(m, b, c, depth + 1);
    } else if (longest === bc) {
      const m = split(b, c);
      cut(a, b, m, depth + 1);
      cut(a, m, c, depth + 1);
    } else {
      const m = split(c, a);
      cut(a, b, m, depth + 1);
      cut(m, b, c, depth + 1);
    }
  };
  const corner = (i: number): Corner => ({
    p: new THREE.Vector3().fromBufferAttribute(position, i),
    n: normal === undefined ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3().fromBufferAttribute(normal, i),
  });
  for (let i = 0; i + 2 < position.count; i += 3) cut(corner(i), corner(i + 1), corner(i + 2), 0);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.dispose();
  return out;
}

/** One cross-section of a lofted body, at a station along its length. */
export interface Station {
  /** Where along the body's own long axis (+x is forward). */
  readonly x: number;
  /** Half-width (z) and half-height (y) of the section. */
  readonly w: number;
  readonly h: number;
  /** Lifts the whole section, so a spine can rise toward a canopy. */
  readonly y?: number;
  /** How flat the underside is, 0 round to 1 flat. */
  readonly belly?: number;
}

/**
 * A body lofted through cross-sections. Each section is an n-gon; with eight
 * sides and flat shading it is a chamfered hull, with sixteen and smooth
 * normals it is a nacelle.
 */
export function loft(
  stations: readonly Station[],
  sides = 8,
  smooth = false,
): THREE.BufferGeometry {
  const ring = (s: Station): THREE.Vector3[] => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < sides; i += 1) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      let y = Math.sin(a) * s.h;
      if (y < 0) y *= 1 - (s.belly ?? 0) * 0.55;
      points.push(new THREE.Vector3(s.x, y + (s.y ?? 0), Math.cos(a) * s.w));
    }
    return points;
  };
  const rings = stations.map(ring);
  const positions: number[] = [];
  const push = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const here = rings[r] as THREE.Vector3[];
    const next = rings[r + 1] as THREE.Vector3[];
    for (let i = 0; i < sides; i += 1) {
      const j = (i + 1) % sides;
      const a = here[i] as THREE.Vector3;
      const b = here[j] as THREE.Vector3;
      const c = next[i] as THREE.Vector3;
      const d = next[j] as THREE.Vector3;
      push(a, b, c);
      push(b, d, c);
    }
  }
  // Caps, fanned from the middle of each end.
  const cap = (points: THREE.Vector3[], flip: boolean): void => {
    const mid = points
      .reduce((sum, p) => sum.add(p), new THREE.Vector3())
      .multiplyScalar(1 / points.length);
    for (let i = 0; i < sides; i += 1) {
      const a = points[i] as THREE.Vector3;
      const b = points[(i + 1) % sides] as THREE.Vector3;
      if (flip) push(mid, a, b);
      else push(mid, b, a);
    }
  };
  cap(rings[0] as THREE.Vector3[], false);
  cap(rings[rings.length - 1] as THREE.Vector3[], true);

  let geometry: THREE.BufferGeometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (smooth) {
    // Welding by position is what turns facets into a curve.
    geometry = mergeVerticesByPosition(geometry);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function mergeVerticesByPosition(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const seen = new Map<string, number>();
  const unique: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let at = seen.get(key);
    if (at === undefined) {
      at = unique.length / 3;
      unique.push(x, y, z);
      seen.set(key, at);
    }
    index.push(at);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(unique, 3));
  out.setIndex(index);
  return out;
}

/**
 * A flat plate cut to a planform and given a little thickness: wings, fins,
 * stabilisers. Points are (x, z) pairs; the plate lies in the xz plane.
 */
export function plate(
  outline: readonly (readonly [number, number])[],
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  outline.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.3,
    bevelSize: thickness * 0.3,
    bevelSegments: 1,
  });
  // Extruded along +z out of the xy plane; lay it down so it lies in xz.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, thickness / 2, 0);
  return geometry;
}

export const box = (x: number, y: number, z: number): THREE.BufferGeometry =>
  new THREE.BoxGeometry(x, y, z);

/** A cylinder lying along x, which is how every engine on a ship wants it. */
export function tube(
  radiusFront: number,
  radiusBack: number,
  length: number,
  sides = 14,
  open = false,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(
    radiusFront,
    radiusBack,
    length,
    sides,
    1,
    open,
  );
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

/** A regular polygon ring of struts, in the yz plane: gates and thruster rings. */
export function polygonRing(
  kit: Kit,
  material: MatKey,
  radius: number,
  sides: number,
  thickness: number,
  depth: number,
  spin = 0,
): void {
  const side = 2 * radius * Math.tan(Math.PI / sides);
  for (let i = 0; i < sides; i += 1) {
    const a = spin + (i / sides) * Math.PI * 2;
    kit.add(
      box(depth, thickness, side + thickness * 0.5),
      material,
      [0, Math.cos(a) * radius, Math.sin(a) * radius],
      [a, 0, 0],
    );
  }
}

/**
 * What anything lettered in 3D is set in: the game's own condensed face, the
 * one the page around the canvas is in, and what a device has when that has
 * not arrived. A canvas draws in whatever is loaded at the moment it draws, so
 * whoever stands the stage up waits for the face first (`stageLoader.ts`).
 */
export const LETTERING = '"Barlow Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';

/** Text drawn to a texture: liveries, numbers, signage. */
export function textTexture(
  text: string,
  options: {
    colour?: string;
    background?: string;
    font?: string;
    width?: number;
    height?: number;
    italic?: boolean;
  } = {},
): THREE.CanvasTexture {
  const width = options.width ?? 256;
  const height = options.height ?? 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  if (options.background !== undefined) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = options.colour ?? '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = height * 0.78;
  const family = options.font ?? LETTERING;
  const style = options.italic === false ? '' : 'italic ';
  ctx.font = `${style}700 ${size}px ${family}`;
  const wide = ctx.measureText(text).width;
  if (wide > width * 0.92) {
    size *= (width * 0.92) / wide;
    ctx.font = `${style}700 ${size}px ${family}`;
  }
  ctx.fillText(text, width / 2, height / 2 + size * 0.04);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * A mark, drawn into a square of a canvas. Each is a few strokes of the same
 * weight, so a dozen of them are a family and none needs a file.
 */
export function drawEmblem(
  ctx: CanvasRenderingContext2D,
  emblem: Emblem,
  x: number,
  y: number,
  size: number,
): void {
  if (emblem === 'none') return;
  const at = (u: number, v: number): [number, number] => [x + u * size, y + v * size];
  const poly = (points: readonly (readonly [number, number])[]): void => {
    ctx.beginPath();
    points.forEach(([u, v], i) => {
      const [px, py] = at(u, v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
  };
  const around = (n: number, r: (i: number) => number, turn = -Math.PI / 2): [number, number][] =>
    Array.from({ length: n }, (_, i) => {
      const a = turn + (i / n) * Math.PI * 2;
      return [0.5 + Math.cos(a) * r(i), 0.5 + Math.sin(a) * r(i)] as [number, number];
    });
  ctx.lineWidth = size * 0.1;
  ctx.lineJoin = 'round';
  switch (emblem) {
    case 'star':
      poly(around(10, (i) => (i % 2 === 0 ? 0.44 : 0.18)));
      break;
    case 'bolt':
      poly([[0.6, 0.06], [0.24, 0.54], [0.46, 0.54], [0.38, 0.94], [0.76, 0.42], [0.54, 0.42]]);
      break;
    case 'ring': {
      const [cx, cy] = at(0.5, 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'chevron':
      for (const dy of [0, 0.26]) {
        poly([[0.5, 0.12 + dy], [0.9, 0.5 + dy], [0.9, 0.66 + dy], [0.5, 0.3 + dy], [0.1, 0.66 + dy], [0.1, 0.5 + dy]]);
      }
      break;
    case 'diamond':
      poly([[0.5, 0.06], [0.88, 0.5], [0.5, 0.94], [0.12, 0.5]]);
      break;
    case 'wing':
      poly([[0.06, 0.3], [0.94, 0.3], [0.7, 0.46], [0.9, 0.46], [0.62, 0.62], [0.78, 0.62], [0.5, 0.8], [0.22, 0.62], [0.38, 0.62], [0.1, 0.46], [0.3, 0.46]]);
      break;
    case 'hex':
      poly(around(6, () => 0.44));
      break;
    case 'cross':
      poly([[0.38, 0.08], [0.62, 0.08], [0.62, 0.38], [0.92, 0.38], [0.92, 0.62], [0.62, 0.62], [0.62, 0.92], [0.38, 0.92], [0.38, 0.62], [0.08, 0.62], [0.08, 0.38], [0.38, 0.38]]);
      break;
    case 'crescent': {
      const [cx, cy] = at(0.5, 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.42, Math.PI * 0.3, Math.PI * 1.7);
      ctx.arc(cx + size * 0.2, cy, size * 0.33, Math.PI * 1.55, Math.PI * 0.45, true);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'arrow':
      poly([[0.5, 0.06], [0.9, 0.52], [0.64, 0.52], [0.64, 0.94], [0.36, 0.94], [0.36, 0.52], [0.1, 0.52]]);
      break;
    case 'crown':
      poly([[0.1, 0.82], [0.1, 0.26], [0.32, 0.5], [0.5, 0.16], [0.68, 0.5], [0.9, 0.26], [0.9, 0.82]]);
      break;
    default:
      break;
  }
}

/** Where on a livery sheet each thing is, as a rectangle of its texture: u, v, width, height. */
export const SHEET = {
  number: [0, 0.5, 0.5, 0.5],
  emblem: [0.5, 0.5, 0.25, 0.5],
  team: [0, 0, 1, 0.375],
} as const;

/** The box a mark of the wearer's own is drawn in: `ShipLook.mark` is path data for a square this big. */
export const MARK_BOX = 24;

/**
 * Everything a ship has written on it, on one canvas: its number, its mark
 * and its team's name. One texture and one mesh, where there were a texture
 * and a mesh for every place a number went.
 *
 * `mark` is a mark of the wearer's own, as path data, drawn where the emblem
 * goes and in place of it; `plate` is how the number is lettered. Neither
 * said, and the sheet is what it always was.
 */
export function liverySheet(number: string, team: string, emblem: Emblem, mark = '', plate: Plate = 'slant'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fit = (text: string, size: number, width: number, style = 'italic '): void => {
    ctx.font = `${style}700 ${size}px ${LETTERING}`;
    const wide = ctx.measureText(text).width;
    if (wide > width * 0.92) ctx.font = `${style}700 ${(size * width * 0.92) / wide}px ${LETTERING}`;
  };
  fit(number, plate === 'outline' ? 108 : 118, 256, plate === 'slant' ? 'italic ' : '');
  if (plate === 'outline') {
    // The outline alone: heavy enough to be a number from where a race is watched.
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    ctx.strokeText(number, 128, 68);
  } else {
    ctx.fillText(number, 128, 68);
  }
  if (mark !== '' && typeof Path2D !== 'undefined') {
    ctx.save();
    ctx.translate(256 + 8, 8);
    ctx.scale(112 / MARK_BOX, 112 / MARK_BOX);
    ctx.fill(new Path2D(mark));
    ctx.restore();
  } else {
    drawEmblem(ctx, emblem, 256 + 8, 8, 112);
  }
  fit(team.toUpperCase(), 78, 512);
  ctx.fillText(team.toUpperCase(), 256, 160 + 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One plate of a livery sheet: a rectangle of the texture, placed on the hull. */
export function sheetPlate(
  rect: readonly [number, number, number, number],
  width: number,
  height: number,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number],
): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(width, height).toNonIndexed();
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, rect[0] + uv.getX(i) * rect[2], rect[1] + uv.getY(i) * rect[3]);
  }
  plane.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  return plane;
}

/** A seeded stream for scenery. The simulation has its own; this is paint. */
export function scatter(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
