import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CLASS_GLOW, PART_SHAPE, kitOf, shapeOf } from '../../src/arena/ui/film';
import { PARTS } from '../../src/arena/sim/parts';
import { Kit, type BinKey } from '../../src/render3d/kit';
import { PATTERNS, PLAYER_LOOK, type Chassis, type ShipLook } from '../../src/render3d/livery';
import { SHAPE_NAMES, isFamily, mountShape, type Family, type Hardpoints } from '../../src/render3d/shapes';
import { coatOf } from '../../src/render3d/ships';
import type { Nozzle } from '../../src/render3d/ships';

/**
 * A ship has to say what it carries. What is pinned here, under Node with no
 * canvas: every part in the game has a silhouette of its own; one that does
 * not yet is drawn as its type's, in its type's colour; nothing a part adds
 * is a new mesh; and the five patterns really paint two colours on a hull.
 */

const POINTS: Hardpoints = {
  drive: [[-2, 0, 0]],
  aero: [[-1, 0, 2]],
  bulwark: [[0, 0.5, 0]],
  arms: [[0, -0.1, 1.5]],
  tech: [[-0.5, 0.3, 0.8]],
  nav: [[1.5, 0.2, 0]],
  beam: 0.7,
  keel: -0.2,
};
const FAMILIES: readonly Family[] = ['drive', 'aero', 'bulwark', 'arms', 'tech', 'nav'];
const DUMMY = Object.fromEntries(
  (['carbon', 'gunmetal', 'ceramic', 'titanium', 'glass', 'paint', 'dark', 'glow', 'hazard'] as BinKey[]).map((key) => [
    key,
    new THREE.MeshBasicMaterial(),
  ]),
) as unknown as Record<BinKey, THREE.Material>;

/** One shape built alone: the meshes it came out as, and how many triangles. */
function built(family: Family, shape: string, level = 1): { meshes: string[]; triangles: number; nozzles: number; size: string } {
  const kit = new Kit({ primary: 0xff0000, accent: 0x00ff00 });
  const nozzles: Nozzle[] = [];
  mountShape(kit, nozzles, POINTS, family, shape, level, 0, 0x123456);
  const group = kit.finish(DUMMY);
  let triangles = 0;
  const meshes: string[] = [];
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      meshes.push(child.name);
      triangles += (child.geometry as THREE.BufferGeometry).getAttribute('position').count / 3;
    }
  });
  const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  return { meshes, triangles, nozzles: nozzles.length, size: `${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}` };
}

describe('a silhouette for every part', () => {
  it('names a shape for each of the game\'s parts, and each is one this renderer can build', () => {
    for (const part of PARTS) {
      const shape = PART_SHAPE[part.id];
      expect(shape, part.id).toBeDefined();
      expect(SHAPE_NAMES, part.id).toContain(shape);
      expect(isFamily(shape as string), `${part.id} is drawn as a plain ${shape}`).toBe(false);
    }
    // And no two parts are the same silhouette.
    expect(new Set(PARTS.map((part) => PART_SHAPE[part.id])).size).toBe(PARTS.length);
  });

  it('builds every one of them, each different from its type\'s plain shape', () => {
    for (const part of PARTS) {
      const own = built(part.cls, shapeOf(part.id, part.cls));
      const plain = built(part.cls, part.cls);
      expect(own.triangles, part.id).toBeGreaterThan(0);
      expect(`${own.triangles} in ${own.size}`, part.id).not.toBe(`${plain.triangles} in ${plain.size}`);
    }
  });

  it('draws a part nobody has drawn yet as its type\'s plain shape, where that type goes', () => {
    for (const family of FAMILIES) {
      expect(shapeOf('a-part-from-a-later-faction', family)).toBe(family);
      expect(SHAPE_NAMES).toContain(family);
      expect(built(family, 'no-such-shape')).toEqual(built(family, family));
    }
  });

  it('adds no mesh of its own: a part is baked into the meshes a hull already has', () => {
    const allowed = new Set(['gunmetal', 'titanium', 'glow', 'dark', 'ceramic', 'paint', 'hazard']);
    for (const name of SHAPE_NAMES) {
      const family = FAMILIES.find((f) => PARTS.some((part) => PART_SHAPE[part.id] === name && part.cls === f)) ?? (name as Family);
      for (const mesh of built(family, name, 3).meshes) expect(allowed.has(mesh), `${name} → ${mesh}`).toBe(true);
    }
    // Every part of a type on one hull: still one glow mesh, whatever colours are in it.
    const kit = new Kit({ primary: 1, accent: 2 });
    const nozzles: Nozzle[] = [];
    PARTS.forEach((part, i) => mountShape(kit, nozzles, POINTS, part.cls, shapeOf(part.id, part.cls), 1 + (i % 3), i % 4, CLASS_GLOW[part.cls]));
    const names = kit.finish(DUMMY).children.map((child) => child.name);
    expect(names.filter((name) => name === 'glow')).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);
  });

  it('lights every shape: there is no part that cannot be told by its colour', () => {
    for (const name of SHAPE_NAMES) {
      const family = FAMILIES.find((f) => PARTS.some((part) => PART_SHAPE[part.id] === name && part.cls === f)) ?? (name as Family);
      expect(built(family, name).meshes, name).toContain('glow');
    }
  });

  it('gives every drive an exhaust, and a star more to see', () => {
    for (const part of PARTS.filter((p) => p.cls === 'drive')) {
      expect(built('drive', shapeOf(part.id, 'drive')).nozzles, part.id).toBeGreaterThan(0);
    }
    for (const part of PARTS) {
      const shape = shapeOf(part.id, part.cls);
      expect(built(part.cls, shape, 3).triangles, part.id).toBeGreaterThan(built(part.cls, shape, 1).triangles);
    }
  });
});

describe('what the stage is told about a build', () => {
  it('is a shape, a type and the type\'s colour for every part fitted', () => {
    const kit = kitOf(PARTS.map((part) => ({ id: part.id, copies: 1 })));
    kit.forEach((item, i) => {
      const part = PARTS[i];
      expect(item.componentId).toBe(part?.id);
      expect(item.family).toBe(part?.cls);
      expect(item.glow).toBe(CLASS_GLOW[part?.cls ?? 'drive']);
      expect(item.shape).toBe(PART_SHAPE[part?.id ?? '']);
    });
  });

  it('glows in the colours the garage gives each type', () => {
    const css = readFileSync(new URL('../../src/arena/ui/tokens.css', import.meta.url), 'utf8');
    for (const [cls, colour] of Object.entries(CLASS_GLOW)) {
      const said = new RegExp(`--${cls}:\\s*#([0-9a-f]{6})`, 'i').exec(css)?.[1];
      expect(said?.toLowerCase(), cls).toBe(colour.toString(16).padStart(6, '0'));
    }
  });
});

describe('a painted hull', () => {
  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);
  const look = (chassis: Chassis, pattern: ShipLook['pattern']): ShipLook => ({
    chassis,
    primary: 0x111111,
    accent: 0xeeeeee,
    number: PLAYER_LOOK.number,
    team: PLAYER_LOOK.team,
    tag: PLAYER_LOOK.tag,
    ...(pattern === undefined ? {} : { pattern }),
  });
  /** The colours a pattern puts on the top of a hull, sampled all over it. */
  const seen = (chassis: Chassis, pattern: ShipLook['pattern']): Set<number> => {
    const coat = coatOf(look(chassis, pattern));
    const colours = new Set<number>();
    for (let x = -2.6; x <= 2.6; x += 0.05) {
      for (let z = -2.4; z <= 2.4; z += 0.05) colours.add(coat(new THREE.Vector3(x, 0.3, z), up));
    }
    return colours;
  };

  it('is the team\'s primary on top and bare carbon underneath, on every chassis and in every pattern', () => {
    for (const chassis of ['apex', 'solaris', 'twin'] as const) {
      for (const pattern of PATTERNS) {
        const coat = coatOf(look(chassis, pattern));
        expect(seen(chassis, pattern).has(0x111111), `${chassis} ${pattern}`).toBe(true);
        const belly = coat(new THREE.Vector3(0, -0.2, 0.1), down);
        expect(belly, `${chassis} ${pattern}`).not.toBe(0x111111);
        expect(belly).not.toBe(0xeeeeee);
      }
    }
  });

  it('lays the accent over it in four of the five patterns, and not in solid', () => {
    for (const chassis of ['apex', 'solaris', 'twin'] as const) {
      expect(seen(chassis, 'solid')).toEqual(new Set([0x111111]));
      expect(seen(chassis, undefined)).toEqual(new Set([0x111111]));
      for (const pattern of PATTERNS.filter((p) => p !== 'solid')) {
        expect(seen(chassis, pattern), `${chassis} ${pattern}`).toEqual(new Set([0x111111, 0xeeeeee]));
      }
    }
  });

  it('finds a band across a hull that is two long triangles, and costs a plain hull nothing', () => {
    const plank = (): THREE.BufferGeometry => {
      const geometry = new THREE.BufferGeometry();
      // One quad, four units long, lying flat and facing up.
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([-2, 0, 0.3, 2, 0, 0.3, 2, 0, -0.3, -2, 0, 0.3, 2, 0, -0.3, -2, 0, -0.3], 3));
      geometry.computeVertexNormals();
      return geometry;
    };
    const count = (pattern: ShipLook['pattern']): { triangles: number; colours: number } => {
      const l = look('apex', pattern);
      const kit = new Kit({ primary: l.primary, accent: l.accent, coat: coatOf(l), ...(pattern === 'solid' ? {} : { coatDetail: 0.12 }) });
      kit.add(plank(), 'body');
      const mesh = kit.finish(DUMMY).children[0] as THREE.Mesh;
      const colour = mesh.geometry.getAttribute('color');
      const colours = new Set<string>();
      for (let i = 0; i < colour.count; i += 1) colours.add(`${colour.getX(i).toFixed(3)},${colour.getY(i).toFixed(3)},${colour.getZ(i).toFixed(3)}`);
      return { triangles: colour.count / 3, colours: colours.size };
    };
    expect(count('solid')).toEqual({ triangles: 2, colours: 1 });
    const band = count('band');
    expect(band.colours).toBe(2);
    expect(band.triangles).toBeGreaterThan(2);
    expect(band.triangles).toBeLessThan(400);
  });
});
