import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { matter } from './surfaces';

const { degToRad } = THREE.MathUtils;

/** A colour of the real ground. The light of the day or of the lamps does the rest. */
export const toned = (hex: string, share = 0.86): THREE.Color => new THREE.Color(hex).multiplyScalar(share);

/** A place at an angle and a distance from the middle. */
export function placeAt(degrees: number, radius: number, y = 0): THREE.Vector3 {
  const angle = degToRad(degrees);
  return new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
}

/** Collects simple shapes and makes one mesh of the solid ones and one of those that shine. */
export class Painter {
  private solids: THREE.BufferGeometry[] = [];
  private lights: THREE.BufferGeometry[] = [];

  constructor(private options: THREE.MeshStandardMaterialParameters = {}) {}

  /** `glow` is for lamps and lit windows, and says how bright. */
  add(shape: THREE.BufferGeometry, colour: string, glow: boolean | number = false): this {
    const piece = shape.index ? shape.toNonIndexed() : shape;
    if (!piece.getAttribute('normal')) piece.computeVertexNormals();
    const base = glow ? new THREE.Color(colour).multiplyScalar(glow === true ? 1 : glow) : toned(colour);
    const count = piece.getAttribute('position').count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colours.set([base.r, base.g, base.b], i * 3);
    const plain = new THREE.BufferGeometry();
    plain.setAttribute('position', piece.getAttribute('position'));
    plain.setAttribute('normal', piece.getAttribute('normal'));
    plain.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    (glow ? this.lights : this.solids).push(plain);
    return this;
  }

  /** A box that faces the middle. `y` is its foot. */
  box(degrees: number, radius: number, y: number, [width, height, depth]: readonly [number, number, number], colour: string, glow: boolean | number = false): this {
    const at = placeAt(degrees, radius, y + height / 2);
    return this.add(new THREE.BoxGeometry(width, height, depth).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), colour, glow);
  }

  /** A round or, with few sides, square pillar. */
  pillar(at: THREE.Vector3, height: number, foot: number, top: number, colour: string, sides = 12, glow: boolean | number = false): this {
    const shape: THREE.BufferGeometry = new THREE.CylinderGeometry(top, foot, height, sides, 1).translate(at.x, at.y + height / 2, at.z);
    if (sides > 6) return this.add(shape, colour, glow);
    const flat = shape.toNonIndexed();
    flat.computeVertexNormals();
    return this.add(flat, colour, glow);
  }

  /** A straight bar between two places. */
  bar(from: THREE.Vector3, to: THREE.Vector3, width: number, colour: string, sides = 5): this {
    const way = to.clone().sub(from);
    const shape = new THREE.CylinderGeometry(width, width, way.length(), sides, 1, true);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()));
    const middle = from.clone().add(to).multiplyScalar(0.5);
    return this.add(shape.translate(middle.x, middle.y, middle.z), colour);
  }

  meshes(): THREE.Mesh[] {
    const made: THREE.Mesh[] = [];
    if (this.solids.length) {
      const mesh = new THREE.Mesh(mergeGeometries(this.solids), matter({ side: THREE.DoubleSide, ...this.options }));
      mesh.castShadow = mesh.receiveShadow = true;
      made.push(mesh);
    }
    if (this.lights.length) made.push(new THREE.Mesh(mergeGeometries(this.lights), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    [...this.solids, ...this.lights].forEach((piece) => piece.dispose());
    return made;
  }
}
