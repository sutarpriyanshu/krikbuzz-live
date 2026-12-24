import * as THREE from 'three';
import { sunWay } from './daylight';
import { placeAt } from './painter';
import { COLOURS } from './palette';
import { grain } from './surfaces';

const damp = THREE.MathUtils.damp;

/** Angles of the joints, in radians. Arms and legs swing forward with a positive number. */
interface Pose {
  lean: number;
  twist: number;
  crouch: number;
  armL: number;
  armR: number;
  spreadL: number;
  spreadR: number;
  elbowL: number;
  elbowR: number;
  legL: number;
  legR: number;
  kneeL: number;
  kneeR: number;
  /** Height above the ground, for a jump. */
  jump: number;
}

const STAND: Pose = { lean: 0, twist: 0, crouch: 0, armL: 0, armR: 0, spreadL: 0.12, spreadR: 0.12, elbowL: 0.2, elbowR: 0.2, legL: 0, legR: 0, kneeL: 0, kneeR: 0, jump: 0 };
const pose = (changes: Partial<Pose>): Pose => ({ ...STAND, ...changes });

export const POSES = {
  stand: pose({}),
  /** Hands on the knees, as the bowler comes in. */
  ready: pose({ lean: 0.7, crouch: 0.18, armL: 0.75, armR: 0.75, elbowL: 0.3, elbowR: 0.3, legL: 0.5, legR: 0.5, kneeL: 0.9, kneeR: 0.9 }),
  keeper: pose({ lean: 0.55, crouch: 0.42, armL: 0.9, armR: 0.9, elbowL: 0.5, elbowR: 0.5, legL: 1.2, legR: 1.2, kneeL: 2.1, kneeR: 2.1 }),
  take: pose({ lean: 0.15, armL: 1.5, armR: 1.5, elbowL: 0.4, elbowR: 0.4, spreadL: -0.15, spreadR: -0.15, kneeL: 0.3, kneeR: 0.3 }),
  catch: pose({ lean: -0.12, armL: 2.7, armR: 2.7, elbowL: 0.45, elbowR: 0.45, spreadL: -0.1, spreadR: -0.1, jump: 0.35 }),
  stoop: pose({ lean: 1.2, crouch: 0.3, armL: 1.2, armR: 1.4, legL: 0.9, legR: 0.1, kneeL: 1.2, kneeR: 0.7 }),
  throw: pose({ lean: 0.35, twist: -0.6, armL: 0.6, armR: 2.6, elbowR: 0.2, legL: 0.6, legR: -0.4, kneeR: 0.4 }),
  arms: pose({ armL: 2.95, armR: 2.95, spreadL: 0.35, spreadR: 0.35, elbowL: 0.1, elbowR: 0.1 }),
  slump: pose({ lean: 0.35, armL: 0.2, armR: 0.2 }),
  appeal: pose({ lean: -0.1, crouch: 0.2, armL: 2.4, armR: 2.4, spreadL: 0.5, spreadR: 0.5, legL: 0.6, legR: 0.6, kneeL: 1.1, kneeR: 1.1 }),
  /** The umpire's signals. */
  six: pose({ armL: 3.05, armR: 3.05, spreadL: 0.12, spreadR: 0.12, elbowL: 0, elbowR: 0 }),
  out: pose({ armR: 2.9, elbowR: 0.05 }),
  wide: pose({ spreadL: 1.5, spreadR: 1.5, elbowL: 0, elbowR: 0 }),
  noBall: pose({ spreadR: 1.5, elbowR: 0 }),
  stance: pose({ lean: 0.5, twist: 0.1, crouch: 0.07, armL: 0.75, armR: 0.65, spreadL: -0.25, spreadR: -0.3, elbowL: 0.35, elbowR: 0.4, legL: 0.25, legR: 0.25, kneeL: 0.45, kneeR: 0.45 }),
  backlift: pose({ lean: 0.35, twist: -0.75, armL: 0.9, armR: 0.7, spreadL: -0.5, spreadR: 0.3, elbowL: 0.9, elbowR: 1.5, legL: 0.5, kneeL: 0.6, kneeR: 0.35 }),
  drive: pose({ lean: 0.4, twist: 0.7, armL: 1.9, armR: 1.7, spreadL: 0.1, spreadR: -0.3, elbowL: 0.5, elbowR: 0.3, legL: 0.95, legR: -0.35, kneeL: 0.95, kneeR: 0.2 }),
  loft: pose({ lean: -0.18, twist: 1.1, armL: 2.7, armR: 2.5, spreadL: 0.2, spreadR: -0.2, elbowL: 0.9, elbowR: 0.6, legL: 0.6, legR: -0.35, kneeL: 0.4, kneeR: 0.35 }),
  pull: pose({ lean: 0.05, twist: 1.5, armL: 1.6, armR: 1.65, spreadL: 0.5, spreadR: -0.4, elbowL: 0.4, elbowR: 0.2, legL: 0.7, legR: -0.1, kneeL: 0.7, kneeR: 0.3 }),
  cut: pose({ lean: 0.3, twist: -0.6, armL: 1.6, armR: 1.6, spreadL: -0.3, spreadR: 0.6, elbowL: 0.1, elbowR: 0.1, legR: 0.6, kneeR: 0.6 }),
  sweep: pose({ lean: 0.55, twist: 1.2, crouch: 0.45, armL: 1.3, armR: 1.35, spreadR: -0.3, legL: 1.4, legR: -0.7, kneeL: 1.6, kneeR: 1.7 }),
  block: pose({ lean: 0.45, twist: 0.05, armL: 1, armR: 0.85, spreadL: -0.2, spreadR: -0.25, elbowL: 0.55, elbowR: 0.3, legL: 0.75, kneeL: 0.8, kneeR: 0.15 }),
  leave: pose({ lean: 0.15, armL: 2.3, armR: 2.2, spreadL: 0.1, elbowL: 0.6, elbowR: 0.6 }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

/** Which pose ends each of the simulator's shots. */
export const SHOTS: Record<string, PoseName> = {
  driven: 'drive',
  pulled: 'pull',
  cut: 'cut',
  swept: 'sweep',
  'slog-swept': 'sweep',
  flicked: 'pull',
  scooped: 'sweep',
  pushed: 'block',
  worked: 'block',
  guided: 'cut',
  defended: 'block',
  missed: 'block',
  'off the pads': 'block',
  'left alone': 'leave',
};

/** What a part of the body is dyed with. */
const SLOT = { kit: 0, trim: 1, trousers: 2, skin: 3, white: 4, dark: 5, wood: 6, glove: 7 } as const;
type Slot = keyof typeof SLOT;
/** The joints, in the order of the skeleton. */
const BONE = { body: 0, torso: 1, shoulderL: 2, elbowL: 3, shoulderR: 4, elbowR: 5, hipL: 6, kneeL: 7, hipR: 8, kneeR: 9, bat: 10 } as const;
type BoneName = keyof typeof BONE;

/** One ring of a limb: its middle, how wide and deep it is, and the joints that it follows. */
interface Ring {
  at: readonly [number, number, number];
  wide: number;
  deep: number;
  bones: readonly [BoneName, BoneName?, number?];
}

/** Halves the detail while the body for the shadows is made. */
let isCoarse = false;

/** Builds one body as a single skin over a skeleton. */
class Sculptor {
  private position: number[] = [];
  private normal: number[] = [];
  private slot: number[] = [];
  private skinIndex: number[] = [];
  private skinWeight: number[] = [];

  private vertex(x: number, y: number, z: number, n: THREE.Vector3, slot: Slot, [first, second = first, share = 0]: Ring['bones']) {
    this.position.push(x, y, z);
    this.normal.push(n.x, n.y, n.z);
    this.slot.push(SLOT[slot]);
    this.skinIndex.push(BONE[first], BONE[second], 0, 0);
    this.skinWeight.push(1 - share, share, 0, 0);
  }

  /** Any ready shape that follows one joint. */
  shape(shape: THREE.BufferGeometry, slot: Slot, bone: BoneName): this {
    const flat = shape.index ? shape.toNonIndexed() : shape;
    const [at, n] = [flat.getAttribute('position'), flat.getAttribute('normal')];
    const way = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) this.vertex(at.getX(i), at.getY(i), at.getZ(i), way.fromBufferAttribute(n, i), slot, [bone]);
    return this;
  }

  /** A skin over rings from top to bottom, closed at both ends. */
  limb(rings: Ring[], slot: Slot, most = 12): this {
    const sides = isCoarse ? 6 : most;
    const points = rings.map(({ at, wide, deep }) =>
      Array.from({ length: sides + 1 }, (_, i) => {
        const turn = (i / sides) * Math.PI * 2;
        return new THREE.Vector3(at[0] + Math.sin(turn) * wide, at[1], at[2] + Math.cos(turn) * deep);
      }),
    );
    const normals = points.map((ring, j) =>
      ring.map((point, i) => {
        const turn = (i / sides) * Math.PI * 2;
        const { wide, deep } = rings[j]!;
        const [above, below] = [rings[Math.max(0, j - 1)]!, rings[Math.min(rings.length - 1, j + 1)]!];
        const slope = (below.wide - above.wide + below.deep - above.deep) / 2 / Math.max(0.01, above.at[1] - below.at[1]);
        return new THREE.Vector3(Math.sin(turn) * deep, slope * ((wide + deep) / 2), Math.cos(turn) * wide).normalize();
      }),
    );
    const put = (j: number, i: number) => this.vertex(points[j]![i]!.x, points[j]![i]!.y, points[j]![i]!.z, normals[j]![i]!, slot, rings[j]!.bones);
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let i = 0; i < sides; i++) {
        put(j, i), put(j + 1, i), put(j, i + 1);
        put(j, i + 1), put(j + 1, i), put(j + 1, i + 1);
      }
    }
    for (const [j, y] of [[0, 1], [rings.length - 1, -1]] as const) {
      const up = new THREE.Vector3(0, y, 0);
      const { at, bones } = rings[j]!;
      for (let i = 0; i < sides; i++) {
        const [a, b] = y > 0 ? [i, i + 1] : [i + 1, i];
        this.vertex(at[0], at[1], at[2], up, slot, bones);
        for (const k of [a, b]) this.vertex(points[j]![k]!.x, points[j]![k]!.y, points[j]![k]!.z, up, slot, bones);
      }
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    shape.setAttribute('slot', new THREE.Float32BufferAttribute(this.slot, 1));
    shape.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndex, 4));
    shape.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeight, 4));
    return shape;
  }
}

const ball = (radius: number, x: number, y: number, z: number, scale: readonly [number, number, number] = [1, 1, 1]) => new THREE.SphereGeometry(radius, isCoarse ? 6 : 14, isCoarse ? 4 : 10).scale(...scale).translate(x, y, z);

export type Role = 'fielder' | 'batter' | 'keeper' | 'umpire';

function sculpt(role: Role): THREE.BufferGeometry {
  const make = new Sculptor();
  const isPadded = role === 'batter' || role === 'keeper';
  const isUmpire = role === 'umpire';
  const long = isUmpire ? 0.06 : 0;
  const trunk = (y: number, wide: number, deep: number, bones: Ring['bones'], z = 0): Ring => ({ at: [0, y, z], wide, deep, bones });
  // The shirt, from the collar to where it hangs over the trousers.
  make.limb(
    [
      trunk(1.565, 0.06, 0.055, ['torso']),
      trunk(1.545, 0.1, 0.075, ['torso']),
      trunk(1.51, 0.185, 0.1, ['torso']),
      trunk(1.46, 0.228, 0.12, ['torso']),
      trunk(1.38, 0.222, 0.135, ['torso'], 0.008),
      trunk(1.26, 0.202, 0.13, ['torso'], 0.008),
      trunk(1.13, 0.178, 0.117, ['torso', 'body', 0.25]),
      trunk(1.02, 0.182, 0.122, ['torso', 'body', 0.6]),
      trunk(0.9 - long, 0.196, 0.135, ['body']),
    ],
    'kit',
    16,
  );
  // Two bands of the second colour: across the chest and at the hem.
  for (const [y, wide, deep] of [[1.31, 0.213, 0.137], [1.275, 0.208, 0.136]] as const) make.limb([trunk(y, wide, deep, ['torso'], 0.008), trunk(y - 0.02, wide - 0.002, deep, ['torso'], 0.008)], 'trim', 16);
  make.limb([trunk(1.575, 0.075, 0.068, ['torso']), trunk(1.545, 0.095, 0.08, ['torso'])], 'trim');
  make.limb([trunk(0.96, 0.18, 0.12, ['body']), trunk(0.88, 0.178, 0.125, ['body']), trunk(0.8, 0.15, 0.115, ['body'])], 'trousers', 16);

  make.limb([trunk(1.64, 0.054, 0.056, ['torso']), trunk(1.53, 0.062, 0.062, ['torso'])], 'skin');
  make.shape(ball(0.108, 0, 1.735, 0.004, [0.9, 1.2, 1.04]), 'skin', 'torso').shape(ball(0.07, 0, 1.665, 0.035, [0.95, 0.8, 1]), 'skin', 'torso');
  make.shape(ball(0.017, 0, 1.725, 0.118, [0.9, 1.5, 1.1]), 'skin', 'torso');
  for (const side of [-1, 1]) {
    make.shape(ball(0.024, side * 0.098, 1.73, -0.005, [0.5, 1.3, 1]), 'skin', 'torso');
    make.shape(ball(0.013, side * 0.038, 1.752, 0.103, [1.4, 0.8, 0.6]), 'dark', 'torso');
  }
  const hat: Slot = isUmpire ? 'white' : 'kit';
  if (role === 'batter') {
    make.shape(new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.08, 1.1).translate(0, 1.745, -0.006), 'kit', 'torso');
    make.shape(new THREE.BoxGeometry(0.19, 0.022, 0.1).rotateX(0.18).translate(0, 1.792, 0.165), 'kit', 'torso');
    for (const y of [1.655, 1.69, 1.725, 1.76]) make.shape(new THREE.TorusGeometry(0.124, 0.0065, 5, 14, Math.PI * 0.8).rotateZ(Math.PI * 0.1).rotateX(Math.PI / 2).translate(0, y, 0.035), 'dark', 'torso');
  } else {
    make.shape(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.96, 1.02, 1.08).translate(0, 1.775, -0.004), hat, 'torso');
    if (isUmpire) make.shape(new THREE.CylinderGeometry(0.2, 0.215, 0.016, 20).translate(0, 1.78, 0), hat, 'torso').shape(new THREE.CylinderGeometry(0.121, 0.121, 0.03, 18).scale(1, 1, 1.08).translate(0, 1.8, 0), 'dark', 'torso');
    else make.shape(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 14, 1, false, -Math.PI / 2, Math.PI).scale(0.95, 1, 1.05).rotateX(0.12).translate(0, 1.782, 0.095), hat, 'torso');
    make.shape(new THREE.SphereGeometry(0.114, 14, 8, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.2).scale(0.95, 1.1, 1.02).translate(0, 1.75, -0.014), 'dark', 'torso');
  }

  for (const [side, shoulder, elbow, hip, knee] of [[1, 'shoulderL', 'elbowL', 'hipL', 'kneeL'], [-1, 'shoulderR', 'elbowR', 'hipR', 'kneeR']] as const) {
    const x = side * 0.24;
    const arm = (y: number, wide: number, bones: Ring['bones']): Ring => ({ at: [x, y, 0], wide, deep: wide * 1.06, bones });
    const sleeve = isUmpire ? 1.22 : 1.265;
    make.shape(ball(0.078, x - side * 0.012, 1.45, 0, [1, 0.95, 1.05]), 'kit', shoulder);
    make.limb([arm(1.485, 0.062, [shoulder]), arm(1.42, 0.08, [shoulder]), arm(1.34, 0.077, [shoulder]), arm(sleeve, 0.075, [shoulder])], 'kit');
    make.limb([arm(sleeve + 0.012, 0.0765, [shoulder]), arm(sleeve - 0.004, 0.0765, [shoulder])], 'trim');
    make.limb([arm(1.34, 0.05, [shoulder]), arm(1.25, 0.048, [shoulder, elbow, 0.12]), arm(1.2, 0.045, [shoulder, elbow, 0.38]), arm(1.17, 0.045, [shoulder, elbow, 0.62]), arm(1.12, 0.049, [shoulder, elbow, 0.9]), arm(1.05, 0.044, [elbow]), arm(0.96, 0.031, [elbow]), arm(0.92, 0.029, [elbow])], 'skin');
    const hand: Slot = isPadded ? 'glove' : 'skin';
    const size = role === 'keeper' ? 1.75 : role === 'batter' ? 1.3 : 1;
    make.shape(ball(0.045, x, 0.885, 0.006, [0.72 * size, 1.15 * size, size]), hand, elbow);
    make.shape(ball(0.017, x - side * 0.022 * size, 0.9, 0.04 * size, [1 * size, 1.9 * size, 1 * size]), hand, elbow);
    if (role === 'batter') make.limb([arm(0.96, 0.05, [elbow]), arm(0.92, 0.054, [elbow])], 'glove');

    const lx = side * 0.1;
    const leg = (y: number, wide: number, bones: Ring['bones'], z = 0): Ring => ({ at: [lx, y, z], wide, deep: wide * 1.08, bones });
    make.limb(
      [
        leg(0.95, 0.07, ['body']),
        leg(0.88, 0.103, ['body', hip, 0.45]),
        leg(0.8, 0.106, [hip]),
        leg(0.66, 0.093, [hip]),
        leg(0.54, 0.079, [hip, knee, 0.12]),
        leg(0.48, 0.074, [hip, knee, 0.4]),
        leg(0.44, 0.073, [hip, knee, 0.62]),
        leg(0.38, 0.076, [hip, knee, 0.92], -0.006),
        leg(0.28, 0.074, [knee], -0.01),
        leg(0.14, 0.063, [knee], -0.004),
        leg(0.075, 0.064, [knee], 0.002),
      ],
      'trousers',
      14,
    );
    if (isPadded) {
      // Pads with their rolls, wings and straps.
      for (let roll = -2; roll <= 2; roll++) make.shape(new THREE.CapsuleGeometry(0.026, role === 'batter' ? 0.46 : 0.36, 3, 8).translate(lx + roll * 0.036, 0.33, 0.088 - Math.abs(roll) * 0.014), 'white', knee);
      make.shape(ball(0.09, lx, 0.5, 0.055, [1.05, 0.85, 0.62]), 'white', knee);
      for (const y of [0.18, 0.31]) make.limb([leg(y + 0.018, 0.084, [knee]), leg(y - 0.018, 0.084, [knee])], 'white');
    }
    make.shape(ball(0.062, lx, 0.045, 0.02, [0.82, 0.72, 1.35]), 'white', knee).shape(ball(0.052, lx, 0.032, 0.105, [0.92, 0.62, 1.5]), 'white', knee);
    make.shape(new THREE.BoxGeometry(0.098, 0.018, 0.27).translate(lx, 0.004, 0.055), 'dark', knee);
  }
  if (role === 'batter') {
    // In the right hand: handle, shoulders, blade with a spine, and a sticker.
    const at = (shape: THREE.BufferGeometry) => shape.rotateX(0.25).translate(-0.24, 0.87, 0);
    make.shape(at(new THREE.CylinderGeometry(0.019, 0.019, 0.3, 10).translate(0, -0.05, 0)), 'trim', 'bat');
    const outline = new THREE.Shape();
    outline.moveTo(-0.014, 0).bezierCurveTo(-0.03, -0.03, -0.054, -0.05, -0.054, -0.09).lineTo(-0.054, -0.56).quadraticCurveTo(-0.05, -0.605, 0, -0.608).quadraticCurveTo(0.05, -0.605, 0.054, -0.56).lineTo(0.054, -0.09).bezierCurveTo(0.054, -0.05, 0.03, -0.03, 0.014, 0);
    make.shape(at(new THREE.ExtrudeGeometry(outline, { depth: 0.022, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 }).translate(0, -0.19, -0.011)), 'wood', 'bat');
    make.shape(at(new THREE.CylinderGeometry(0.004, 0.034, 0.5, 4, 1).rotateY(Math.PI / 4).scale(1.2, 1, 0.7).translate(0, -0.5, -0.012)), 'wood', 'bat');
    make.shape(at(new THREE.BoxGeometry(0.075, 0.2, 0.004).translate(0, -0.36, 0.021)), 'kit', 'bat');
  }
  return make.build();
}

const BODIES: Partial<Record<Role, { fine: THREE.BufferGeometry; coarse: THREE.BufferGeometry }>> = {};
function bodiesOf(role: Role) {
  const known = BODIES[role];
  if (known) return known;
  isCoarse = true;
  const coarse = sculpt(role);
  isCoarse = false;
  return (BODIES[role] = { fine: sculpt(role), coarse });
}
const SKINS = ['#8a5538', '#a66d47', '#b98059', '#6b4229', '#c4936c'];
/** The ways that the shadows of a player fall, longest first. */
const casts = (): THREE.Vector3[] => {
  if (COLOURS.isDay) {
    const sun = sunWay();
    return [new THREE.Vector3(-sun.x / sun.y, 0, -sun.z / sun.y)];
  }
  return [35, 125, 215, 305].map((degrees) => placeAt(degrees, 0.62));
};

/** A player with one skin over a skeleton, whose joints ease from pose to pose. */
export class Figure {
  readonly root = new THREE.Group();
  /** Where they are heading, on the ground. */
  private target = new THREE.Vector3();
  private bones = Object.keys(BONE).map(() => new THREE.Bone());
  private body: THREE.Bone;
  private torso: THREE.Bone;
  private arms: { shoulder: THREE.Bone; elbow: THREE.Bone }[];
  private legs: { hip: THREE.Bone; knee: THREE.Bone }[];
  private colours: THREE.Color[];
  private current: Pose = { ...STAND };
  private wanted: Pose = STAND;
  private stiffness = 12;
  private stride = 0;
  private facing = 0;

  constructor(role: Role, index: number) {
    const bone = (name: BoneName) => this.bones[BONE[name]]!;
    const hang = (name: BoneName, parent: BoneName, x: number, y: number) => {
      bone(name).position.set(x, y, 0);
      bone(parent).add(bone(name));
    };
    hang('torso', 'body', 0, 0.95);
    for (const [side, l] of [[1, 'L'], [-1, 'R']] as const) {
      hang(`shoulder${l}`, 'torso', side * 0.24, 0.5);
      hang(`elbow${l}`, `shoulder${l}`, 0, -0.28);
      hang(`hip${l}`, 'body', side * 0.1, 0.88);
      hang(`knee${l}`, `hip${l}`, 0, -0.42);
    }
    hang('bat', 'elbowR', 0, -0.3);
    this.body = bone('body');
    this.torso = bone('torso');
    this.arms = [{ shoulder: bone('shoulderL'), elbow: bone('elbowL') }, { shoulder: bone('shoulderR'), elbow: bone('elbowR') }];
    this.legs = [{ hip: bone('hipL'), knee: bone('kneeL') }, { hip: bone('hipR'), knee: bone('kneeR') }];

    const { fine, coarse } = bodiesOf(role);
    const paint = (colour: string) => new THREE.Color(colour);
    this.colours = [paint('#ffffff'), paint('#ffffff'), paint('#ffffff'), paint(SKINS[(index * 7 + 2) % SKINS.length]!), paint('#e9e9ec'), paint('#15151b'), paint('#d8b47c'), paint(role === 'keeper' ? '#e8e2d0' : '#f0f0f3')];
    const skin = new THREE.SkinnedMesh(fine, kitMaterial(this.colours));
    skin.add(this.body);
    skin.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    skin.bind(skeleton);
    skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2);
    this.root.add(skin, shadowOf(coarse, skeleton, skin.bindMatrix));
    this.root.scale.setScalar(1.22);
    if (role === 'umpire') this.dress('#a9c3e6', '#1b2550', '#1a1a24');
  }

  dress(kit: string, trim: string, trousers = kit) {
    [kit, trim, trousers].forEach((colour, i) => this.colours[i]!.set(colour));
  }

  /** Takes up a pose. A higher speed gets there faster. */
  pose(name: PoseName, speed = 12) {
    this.wanted = POSES[name];
    this.stiffness = speed;
  }

  place(x: number, z: number) {
    this.target.set(x, 0, z);
    this.root.position.set(x, 0, z);
  }

  face(x: number, z: number) {
    this.facing = Math.atan2(x - this.root.position.x, z - this.root.position.z);
  }

  /** Runs towards a point at some metres a second. Returns how far is left. */
  runTo(x: number, z: number, speed: number, seconds: number): number {
    const { position } = this.root;
    const dx = x - position.x;
    const dz = z - position.z;
    const left = Math.hypot(dx, dz);
    if (left < 0.05) return 0;
    const step = Math.min(left, speed * seconds);
    position.x += (dx / left) * step;
    position.z += (dz / left) * step;
    this.facing = Math.atan2(dx, dz);
    this.stride += step * 1.9;
    this.isRunning = left > 0.3;
    return left - step;
  }
  private isRunning = false;

  /** The bowling arm comes over with `part` going from 0 to 1. */
  bowl(part: number) {
    this.wanted = pose({
      lean: -0.15 + part * 0.75,
      twist: 0.5 - part,
      armL: 2.8 - part * 3,
      armR: -1.2 + part * 4.6,
      elbowL: 0.1,
      elbowR: 0,
      legL: 0.8 - part * 0.5,
      legR: -0.5 + part * 1.1,
      kneeR: part * 0.7,
      jump: Math.sin(Math.min(1, part * 1.6) * Math.PI) * 0.22,
    });
    this.stiffness = 40;
  }

  update(seconds: number) {
    const target = this.isRunning ? this.runningPose() : this.wanted;
    const speed = this.isRunning ? 22 : this.stiffness;
    for (const key of Object.keys(STAND) as (keyof Pose)[]) this.current[key] = damp(this.current[key], target[key], speed, seconds);
    this.isRunning = false;
    const p = this.current;
    const turn = Math.atan2(Math.sin(this.facing - this.root.rotation.y), Math.cos(this.facing - this.root.rotation.y));
    this.root.rotation.y += turn * (1 - Math.exp(-14 * seconds));
    this.body.position.y = p.jump - p.crouch;
    // The hips turn along, or the waist would be wrung like a cloth.
    this.body.rotation.y = p.twist * 0.4;
    this.torso.rotation.set(p.lean, p.twist * 0.6, 0);
    this.arms.forEach(({ shoulder, elbow }, i) => {
      shoulder.rotation.set(-(i ? p.armR : p.armL), 0, i ? -p.spreadR : p.spreadL);
      elbow.rotation.x = -(i ? p.elbowR : p.elbowL);
    });
    this.legs.forEach(({ hip, knee }, i) => {
      hip.rotation.x = -(i ? p.legR : p.legL);
      knee.rotation.x = i ? p.kneeR : p.kneeL;
    });
  }

  private runningPose(): Pose {
    const swing = Math.sin(this.stride);
    return pose({
      lean: 0.28,
      armL: swing * 1.1,
      armR: -swing * 1.1,
      elbowL: 1.4,
      elbowR: 1.4,
      legL: -swing * 0.95,
      legR: swing * 0.95,
      kneeL: 0.35 + Math.max(0, swing) * 1.3,
      kneeR: 0.35 + Math.max(0, -swing) * 1.3,
      jump: Math.abs(Math.cos(this.stride)) * 0.07,
    });
  }
}

/** Dyes each part of a body in its own colour, with folds in the cloth. */
function kitMaterial(colours: THREE.Color[]): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.colours = { value: colours };
    shader.uniforms.grain = { value: grain() };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float slot; varying float vSlot; varying vec3 vBody;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = slot; vBody = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSlot; varying vec3 vBody; uniform vec3 colours[8]; uniform sampler2D grain;').replace(
      '#include <color_fragment>',
      `diffuseColor.rgb = colours[int(vSlot + 0.5)];
      if (vSlot < 2.5) diffuseColor.rgb *= 0.74 + 0.52 * texture2D(grain, vec2(vBody.x * 0.8 + vBody.z * 0.6, vBody.y * 0.45)).r;
      // Folds, belt and shoes are darker, where less light comes.
      diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.55, vBody.y));`,
    );
  };
  material.customProgramCacheKey = () => 'kit';
  return material;
}

/** The body once more for each light, pressed flat on the grass. */
function shadowOf(shape: THREE.BufferGeometry, skeleton: THREE.Skeleton, bind: THREE.Matrix4): THREE.SkinnedMesh {
  const ways = casts();
  const flat = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'skinIndex', 'skinWeight']) flat.setAttribute(name, shape.getAttribute(name));
  flat.instanceCount = ways.length;
  flat.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(ways.flatMap((way) => way.toArray())), 3));
  const material = new THREE.MeshBasicMaterial({ color: COLOURS.isDay ? '#0a1a10' : '#03100a', transparent: true, depthWrite: false, side: THREE.DoubleSide });
  // Where two parts of a shadow meet it is not darker, so every pixel is drawn once.
  Object.assign(material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 way; varying float vUp;').replace(
      '#include <project_vertex>',
      `vec4 spot = modelMatrix * vec4(transformed, 1.0);
      vUp = max(spot.y, 0.0);
      spot.xz += way.xz * vUp;
      spot.y = 0.045;
      vec4 mvPosition = viewMatrix * spot;
      gl_Position = projectionMatrix * mvPosition;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <color_fragment>', `diffuseColor.a *= ${COLOURS.isDay ? 'mix(0.62, 0.45, min(vUp / 2.4, 1.0))' : 'mix(0.5, 0.1, min(vUp / 2.2, 1.0))'};`);
  };
  material.customProgramCacheKey = () => `shadow${COLOURS.isDay}`;
  const mesh = new THREE.SkinnedMesh(flat, material);
  mesh.bind(skeleton, bind);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
