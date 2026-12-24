import * as THREE from 'three';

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

const SHAPES = {
  torso: new THREE.CapsuleGeometry(0.2, 0.36, 3, 10),
  hips: new THREE.CapsuleGeometry(0.165, 0.1, 2, 8),
  head: new THREE.SphereGeometry(0.135, 12, 10),
  cap: new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  peak: new THREE.BoxGeometry(0.2, 0.025, 0.16),
  grille: new THREE.TorusGeometry(0.125, 0.012, 4, 10, Math.PI),
  upperArm: new THREE.CapsuleGeometry(0.062, 0.2, 2, 6),
  foreArm: new THREE.CapsuleGeometry(0.05, 0.2, 2, 6),
  hand: new THREE.SphereGeometry(0.065, 6, 5),
  thigh: new THREE.CapsuleGeometry(0.095, 0.3, 2, 7),
  shin: new THREE.CapsuleGeometry(0.07, 0.32, 2, 7),
  pad: new THREE.CapsuleGeometry(0.115, 0.36, 2, 7),
  shoe: new THREE.BoxGeometry(0.12, 0.08, 0.27),
  band: new THREE.CylinderGeometry(0.208, 0.208, 0.09, 10),
  blade: new THREE.BoxGeometry(0.12, 0.6, 0.05),
  handle: new THREE.CylinderGeometry(0.02, 0.02, 0.28, 6),
};

const SKINS = ['#8d5a3b', '#a9714b', '#c68f66', '#6f4530', '#dcae88'];
const plain = (color: string) => new THREE.MeshLambertMaterial({ color });
const WHITE = plain('#f4f4ff');
const WOOD = plain('#e3bd7e');
const DARK = plain('#1a1530');

export type Role = 'fielder' | 'batter' | 'keeper' | 'umpire';

/** A player built from simple solids, with joints that ease from pose to pose. */
export class Figure {
  readonly root = new THREE.Group();
  /** Where they are heading, on the ground. */
  private target = new THREE.Vector3();
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private arms: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  private legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  private kit = new THREE.MeshLambertMaterial();
  private trim = new THREE.MeshLambertMaterial();
  private trousers = new THREE.MeshLambertMaterial();
  private current: Pose = { ...STAND };
  private wanted: Pose = STAND;
  private stiffness = 12;
  private stride = 0;
  private facing = 0;

  constructor(role: Role, index: number) {
    const skin = plain(SKINS[(index * 7 + 2) % SKINS.length]!);
    const mesh = (shape: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, y = 0, z = 0, x = 0) => {
      const item = new THREE.Mesh(shape, material);
      item.position.set(x, y, z);
      parent.add(item);
      return item;
    };
    this.root.add(this.body);
    this.root.scale.setScalar(1.22);
    this.body.add(this.torso);
    mesh(SHAPES.hips, this.trousers, this.body, 0.9);
    this.torso.position.y = 0.95;
    mesh(SHAPES.torso, this.kit, this.torso, 0.3);
    mesh(SHAPES.band, this.trim, this.torso, 0.33);
    mesh(SHAPES.head, skin, this.torso, 0.76);
    const isUmpire = role === 'umpire';
    mesh(SHAPES.cap, isUmpire ? WHITE : this.kit, this.torso, 0.78).scale.setScalar(role === 'batter' ? 1.12 : 1);
    mesh(SHAPES.peak, isUmpire ? WHITE : this.kit, this.torso, 0.79, 0.17);
    if (role === 'batter') mesh(SHAPES.grille, DARK, this.torso, 0.7, 0.05).rotation.x = Math.PI / 2;

    for (const side of [1, -1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.24, 0.5, 0);
      this.torso.add(shoulder);
      mesh(SHAPES.upperArm, this.kit, shoulder, -0.13);
      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      shoulder.add(elbow);
      mesh(SHAPES.foreArm, skin, elbow, -0.13);
      mesh(SHAPES.hand, role === 'fielder' || isUmpire ? skin : WHITE, elbow, -0.28).scale.setScalar(role === 'keeper' ? 1.8 : 1.15);
      this.arms.push({ shoulder, elbow });

      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0.88, 0);
      this.body.add(hip);
      mesh(SHAPES.thigh, this.trousers, hip, -0.2);
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);
      mesh(SHAPES.shin, this.trousers, knee, -0.2);
      if (role === 'batter' || role === 'keeper') mesh(SHAPES.pad, WHITE, knee, -0.14, 0.04);
      mesh(SHAPES.shoe, WHITE, knee, -0.42, 0.05);
      this.legs.push({ hip, knee });
    }
    if (role === 'batter') {
      const bat = new THREE.Group();
      bat.position.y = -0.3;
      bat.rotation.x = 0.25;
      this.arms[1]!.elbow.add(bat);
      mesh(SHAPES.handle, DARK, bat, -0.08);
      mesh(SHAPES.blade, WOOD, bat, -0.5);
    }
    if (isUmpire) this.dress('#e9e6ff', '#1d0673', '#1a1530');
  }

  dress(kit: string, trim: string, trousers = kit) {
    this.kit.color.set(kit);
    this.trim.color.set(trim);
    this.trousers.color.set(trousers);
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
    this.torso.rotation.set(p.lean, p.twist, 0);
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
