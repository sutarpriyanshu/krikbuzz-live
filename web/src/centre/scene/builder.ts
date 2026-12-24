import * as THREE from 'three';
import type { Arc } from './grounds';
import { placeAt } from './painter';

const { degToRad, lerp } = THREE.MathUtils;
/** A distance from the middle and a height. */
export type Edge = readonly [radius: number, y: number];

export interface BandOptions {
  colour: THREE.Color;
  /** The colour at the far edge, for a face that gets darker towards a corner. */
  end?: THREE.Color;
  /** How long each flat piece is, in degrees. */
  step?: number;
  /** Extra height at a place: how far along the arc and across the band, both in parts of 1. */
  lift?: (along: number, across: number) => number;
}

/**
 * Collects curved strips for one mesh. A strip goes along an arc, from one edge to the next. It is seen
 * from above when it leads away from the pitch, and from the pitch when it leads up.
 */
export class Bands {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private colour: number[] = [];
  private index: number[] = [];

  add(arc: Arc, from: Edge, to: Edge, { colour, end = colour, step = 3, lift }: BandOptions): this {
    const [dr, dy] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(dr, dy);
    if (long < 0.001) return this;
    const count = Math.max(1, Math.ceil((arc[1] - arc[0]) / step));
    const rows = lift ? 6 : 1;
    const middle = (from[0] + to[0]) / 2;
    const start = this.position.length / 3;
    for (let i = 0; i <= count; i++) {
      const degrees = lerp(arc[0], arc[1], i / count);
      const [sin, cos] = [Math.sin(degToRad(degrees)), Math.cos(degToRad(degrees))];
      for (let j = 0; j <= rows; j++) {
        const part = j / rows;
        const radius = lerp(from[0], to[0], part);
        this.position.push(sin * radius, lerp(from[1], to[1], part) + (lift?.(i / count, part) ?? 0), cos * radius);
        this.normal.push((-dy / long) * sin, dr / long, (-dy / long) * cos);
        this.uv.push(degToRad(degrees) * middle, part * long);
        this.colour.push(lerp(colour.r, end.r, part), lerp(colour.g, end.g, part), lerp(colour.b, end.b, part));
        if (i === count || j === rows) continue;
        const a = start + i * (rows + 1) + j;
        const b = a + rows + 1;
        this.index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return this;
  }

  /** Several strips in a row, each with its own hard edge. */
  along(arc: Arc, edges: readonly Edge[], options: BandOptions): this {
    for (let i = 1; i < edges.length; i++) this.add(arc, edges[i - 1]!, edges[i]!, options);
    return this;
  }

  /** `isBent` works out the light again, for strips with a lift. */
  mesh(material: THREE.Material, isBent = false): THREE.Mesh {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    shape.setIndex(this.index);
    if (isBent) shape.computeVertexNormals();
    return solid(new THREE.Mesh(shape, material));
  }
}

export function solid<T extends THREE.Object3D>(item: T): T {
  item.castShadow = item.receiveShadow = true;
  return item;
}

/** One shape many times, each in its place. */
export function many(shape: THREE.BufferGeometry, material: THREE.Material, places: THREE.Matrix4[], colours?: THREE.Color[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(shape, material, places.length);
  places.forEach((place, i) => mesh.setMatrixAt(i, place));
  colours?.forEach((colour, i) => mesh.setColorAt(i, colour));
  mesh.computeBoundingSphere();
  return solid(mesh);
}

/** Where something stands that faces the middle. */
export function facing(degrees: number, radius: number, y = 0, scale: readonly [number, number, number] = [1, 1, 1], tilt = 0): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, degToRad(degrees), 0, 'YXZ'));
  return new THREE.Matrix4().compose(placeAt(degrees, radius, y), turn, new THREE.Vector3(...scale));
}

/** Gives a plain shape a colour, so that it can share a material with others. */
export function tinted(shape: THREE.BufferGeometry, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const { r, g, b } = new THREE.Color(colour);
  const count = shape.getAttribute('position').count;
  shape.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  return shape;
}
