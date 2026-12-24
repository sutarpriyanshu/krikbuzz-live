import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLOURS } from './palette';

const { degToRad } = THREE.MathUtils;
const SUN = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
const DUSK = new THREE.Color('#2a2f5e');

/** A colour of the real ground as it looks now: as it is by day, dim and blue after sunset. */
export function toned(hex: string, night = 0.6): THREE.Color {
  const colour = new THREE.Color(hex);
  return COLOURS.isDay ? colour.multiplyScalar(0.9) : colour.multiplyScalar(0.55).lerp(DUSK, night);
}

/** A place at an angle and a distance from the middle. */
export function placeAt(degrees: number, radius: number, y = 0): THREE.Vector3 {
  const angle = degToRad(degrees);
  return new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
}

/** Collects simple shapes and makes one mesh of them, with the light already painted on. */
export class Painter {
  private pieces: THREE.BufferGeometry[] = [];

  /** `glow` keeps the colour as it is, for lamps and lit windows. */
  add(shape: THREE.BufferGeometry, colour: string, glow = false): this {
    const piece = shape.index ? shape.toNonIndexed() : shape;
    piece.computeVertexNormals();
    const base = glow ? new THREE.Color(colour) : toned(colour);
    const normals = piece.getAttribute('normal');
    const colours = new Float32Array(normals.count * 3);
    const normal = new THREE.Vector3();
    for (let i = 0; i < normals.count; i++) {
      const light = glow ? 1 : 0.68 + 0.36 * Math.max(0, normal.fromBufferAttribute(normals, i).dot(SUN));
      colours.set([base.r * light, base.g * light, base.b * light], i * 3);
    }
    const plain = new THREE.BufferGeometry();
    plain.setAttribute('position', piece.getAttribute('position'));
    plain.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.pieces.push(plain);
    return this;
  }

  /** A box that faces the middle. `y` is its foot. */
  box(degrees: number, radius: number, y: number, [width, height, depth]: readonly [number, number, number], colour: string, glow = false): this {
    const at = placeAt(degrees, radius, y + height / 2);
    return this.add(new THREE.BoxGeometry(width, height, depth).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), colour, glow);
  }

  /** A round or, with few sides, square pillar. */
  pillar(at: THREE.Vector3, height: number, foot: number, top: number, colour: string, sides = 8, glow = false): this {
    return this.add(new THREE.CylinderGeometry(top, foot, height, sides, 1).translate(at.x, at.y + height / 2, at.z), colour, glow);
  }

  /** A straight bar between two places. */
  bar(from: THREE.Vector3, to: THREE.Vector3, width: number, colour: string): this {
    const way = to.clone().sub(from);
    const shape = new THREE.CylinderGeometry(width, width, way.length(), 4, 1);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()));
    const middle = from.clone().add(to).multiplyScalar(0.5);
    return this.add(shape.translate(middle.x, middle.y, middle.z), colour);
  }

  mesh(): THREE.Mesh | null {
    if (this.pieces.length === 0) return null;
    const mesh = new THREE.Mesh(mergeGeometries(this.pieces), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.pieces.forEach((piece) => piece.dispose());
    return mesh;
  }
}
