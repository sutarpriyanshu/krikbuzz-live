import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Delivery } from '@cricket/types';
import type { VenueId } from '@cricket/venues';
import { COLOURS, paintFor } from './palette';
import { Arena, Wicket } from './arena';
import { spot, textureOf } from './canvas';
import { addLight, Lens } from './daylight';
import { GROUNDS, type Ground } from './grounds';
import { Painter, placeAt } from './painter';
import { clearanceOf } from './stands';
import { ballAt, BOUNDARY, CREASE, fieldFor, planFor, STUMPS, type Plan, type Point } from './choreography';
import { Figure, SHOTS } from './figure';

/** `TV` is the long lens of a broadcast, without names and trails in the air. */
export type CameraName = 'Auto' | 'Bowler' | 'Batter' | 'Sky' | 'Free' | 'TV';

export interface SceneBall extends Delivery {
  seq: number;
}

export interface Tag {
  id: 'striker' | 'bowler' | 'fielder';
  text: string;
  x: number;
  y: number;
}

export interface BigScreen {
  title: string;
  score: string;
  line: string;
}

interface Play {
  ball: SceneBall;
  plan: Plan;
  time: number;
  speed: number;
  isReplay: boolean;
  isRevealed: boolean;
  onReveal: (() => void) | undefined;
  /** How far the bowler has to run. */
  from: number;
}

interface Shot {
  position: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const INTRO_SECONDS = 4;
const REPLAY_SPEED = 0.55;
const MARK = -23;
/** How far away a fan can go: enough to see the stadium in its city. */
const FARTHEST = 270;
const { damp, clamp, smoothstep, lerp } = THREE.MathUtils;
const vector = ({ x, y, z }: Point) => new THREE.Vector3(x, y, z);

/** What a ball leaves in the air: lime for six, white for four, coral for a wicket. */
function trailColour({ batRuns, wicket }: Delivery): string {
  return wicket ? COLOURS.coral : batRuns === 6 ? COLOURS.accent : batRuns === 4 ? COLOURS.white : COLOURS.trail;
}

/** Kits are dark enough for white text, which is too dark on grass at night. */
function floodlit(kit: string): string {
  const colour = new THREE.Color(kit);
  const hsl = { h: 0, s: 0, l: 0 };
  colour.getHSL(hsl);
  return `#${colour.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), clamp(hsl.l * 1.45, 0.34, 0.56)).getHexString()}`;
}

const TV_CAMERAS: Record<'main' | 'side' | 'batter' | 'high', { position: [number, number, number]; look: [number, number, number]; fov: number }> = {
  main: { position: [2.4, 13, -64], look: [0, 1.5, 3.5], fov: 10 },
  side: { position: [-58, 8, 3], look: [0, 1.4, 1.5], fov: 13.5 },
  batter: { position: [-2.4, 12, 64], look: [0, 1.5, -2.5], fov: 11 },
  high: { position: [32, 36, -50], look: [0, 0, 1], fov: 24 },
};

/**
 * Which camera shows a ball, as a TV director would choose: mostly the one behind the bowler, a wide
 * one as an over starts, and another now and then. The ball's number decides, so all fans see the same.
 */
function tvCameraFor(ball?: SceneBall): keyof typeof TV_CAMERAS {
  if (!ball) return 'main';
  if (ball.ball === 1) return 'high';
  const part = (ball.seq * 0.618) % 1;
  return part < 0.6 ? 'main' : part < 0.8 ? 'side' : 'batter';
}

/** The whole 3D view. It knows nothing of React: the page tells it which ball to play. */
export class Stadium {
  onTags: (tags: Tag[]) => void = () => {};
  private onEnd: (() => void) | null = null;
  onSound: (sound: 'bat' | 'stumps' | 'cheer' | 'roar') => void = () => {};
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 900);
  private arena: Arena;
  private clearance: ReturnType<typeof clearanceOf>;
  private wickets = { striker: new Wicket(1), bowler: new Wicket(-1) };
  private fielders = Array.from({ length: 9 }, (_, i) => new Figure('fielder', i));
  private keeper = new Figure('keeper', 3);
  private bowler = new Figure('fielder', 11);
  private striker = new Figure('batter', 1);
  private partner = new Figure('batter', 4);
  private umpires = [new Figure('umpire', 6), new Figure('umpire', 2)];
  private field = fieldFor(0);
  private shadow: THREE.Mesh;
  private lens: Lens;
  private ball: THREE.Mesh;
  private halo: THREE.Sprite;
  private trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private shots: THREE.Mesh | null = null;
  private sparks = new Sparks();
  private flames = new Flames();
  private screen = document.createElement('canvas');
  private screenTexture: THREE.CanvasTexture;
  private play: Play | null = null;
  private last: Play | null = null;
  private idle = 0;
  private clock = 0;
  private intro = 0;
  private view: CameraName = 'Auto';
  private look = new THREE.Vector3(0, 1, 0);
  private isTurning = false;
  private orbit = { yaw: 0.6, pitch: 0.42, distance: 95 };
  private frame = 0;
  private before = 0;
  private slow = 0;
  private quality: number;
  private size = { width: 1, height: 1 };
  private names = { striker: '', bowler: '', fielder: '' };
  private words = { title: 'KRIKBUZZ LIVE', batting: '', bowling: '' };

  constructor(
    private canvas: HTMLCanvasElement,
    private options: { isLight: boolean; isCalm: boolean; isDay: boolean; venue: VenueId },
  ) {
    paintFor(options.isDay);
    // The lens smooths the edges itself.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.quality = Math.min(devicePixelRatio, options.isLight ? 1.6 : 2);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    const ground = GROUNDS[options.venue];
    this.clearance = clearanceOf(ground);
    this.arena = new Arena(ground, options.isLight);
    const { scene } = this;
    scene.fog = new THREE.Fog(COLOURS.fog, 280, options.isDay ? 1100 : 900);
    addLight(scene, this.renderer, ground.land.soil, options.isLight);
    this.lens = new Lens(this.renderer, scene, this.camera);
    scene.add(this.arena.group, this.wickets.striker.group, this.wickets.bowler.group, this.sparks.points, this.flames.group);
    for (const figure of this.people()) scene.add(figure.root);

    // Under the ball. The players throw their own.
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spot('rgba(0,12,4,.6)', 'rgba(0,12,4,0)'), transparent: true, depthWrite: false }));
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spot('rgba(255,255,255,.9)', 'rgba(200,255,46,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.ball.add(this.halo);
    this.ball.visible = false;
    scene.add(this.ball);

    this.screen.width = 1024;
    this.screen.height = 512;
    this.screenTexture = textureOf(this.screen);
    this.addScreens(ground.screens);
    if (options.isCalm) this.intro = INTRO_SECONDS;
    this.takeGuard(true);
    this.setTeams('#0a4bd1', '#b03c0c', '', '');
    this.setScreen({ title: 'KRIKBUZZ LIVE', score: '', line: '' });
    this.addDragging();
  }

  /** Big screens, in a frame with beams at the back and a walkway below. */
  private addScreens({ at, radius, height, hang }: Ground['screens']) {
    const picture = new THREE.MeshBasicMaterial({ map: this.screenTexture, color: new THREE.Color('#ffffff').multiplyScalar(this.options.isDay ? 0.95 : 1.15) });
    const painter = new Painter({ roughness: 0.5, metalness: 0.2 });
    for (const angle of at) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(27, 13.5), picture);
      face.position.copy(placeAt(angle, radius, height));
      face.lookAt(0, 8, 0);
      face.updateMatrix();
      this.scene.add(face);
      const box = (x: number, y: number, z: number, size: [number, number, number], colour: string) => painter.add(new THREE.BoxGeometry(...size).translate(x, y, z).applyMatrix4(face.matrix), colour);
      box(0, 0, -0.55, [28.2, 14.7, 1], '#20242f');
      box(0, 7.6, -0.2, [28.8, 0.5, 1.9], '#c9ced8');
      box(0, -7.6, 0, [28.8, 0.3, 2.6], '#c9ced8');
      for (let i = -4; i <= 4; i++) box(i * 3.3, 0, -1.35, [0.25, 14.4, 0.7], '#8a92a3');
      for (const y of [-4.6, 0, 4.6]) box(0, y, -1.5, [28, 0.25, 0.4], '#8a92a3');
      if (hang) {
        for (const x of [-10, 10]) box(x, 11, -0.6, [0.2, 7, 0.2], '#c9ced8');
        continue;
      }
      for (const side of [-9, 9]) {
        for (const back of [1.6, 5]) painter.bar(placeAt(angle, radius + back).add(placeAt(angle + 90, side)), placeAt(angle, radius + 1.6, height + (back > 2 ? 2 : 6)).add(placeAt(angle + 90, side)), 0.4, '#aeb5c2', 8);
        for (let y = 4; y < height - 4; y += 6) painter.bar(placeAt(angle, radius + 1.6, y).add(placeAt(angle + 90, side)), placeAt(angle, radius + 1.6, y + 6).add(placeAt(angle + 90, -side)), 0.18, '#aeb5c2');
      }
    }
    this.scene.add(...painter.meshes());
  }

  private people(): Figure[] {
    return [...this.fielders, this.keeper, this.bowler, this.striker, this.partner, ...this.umpires];
  }

  setTeams(battingKit: string, bowlingKit: string, batting: string, bowling: string) {
    if (batting && batting.toUpperCase() === this.words.batting) return;
    const [bat, field] = [floodlit(battingKit), floodlit(bowlingKit)];
    for (const figure of [this.striker, this.partner]) figure.dress(bat, COLOURS.white);
    for (const figure of [...this.fielders, this.keeper, this.bowler]) figure.dress(field, COLOURS.accent);
    this.arena.colour(bat, field);
    this.words = { ...this.words, batting: batting.toUpperCase(), bowling: bowling.toUpperCase() };
    this.quietBoards();
  }

  setScreen(screen: BigScreen, colour = COLOURS.bright) {
    const ctx = this.screen.getContext('2d')!;
    const font = (size: number) => `800 ${size}px 'Bricolage Grotesque Variable', sans-serif`;
    ctx.fillStyle = COLOURS.deep;
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1024, 0);
    ctx.lineTo(1024, 96);
    ctx.lineTo(0, 124);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour === COLOURS.accent ? COLOURS.deep : COLOURS.white;
    ctx.font = font(66);
    ctx.fillText(screen.title.toUpperCase(), 512, 56, 960);
    ctx.fillStyle = COLOURS.white;
    ctx.font = font(230);
    ctx.fillText(screen.score, 512, 268, 960);
    ctx.fillStyle = COLOURS.accent;
    ctx.font = font(72);
    ctx.fillText(screen.line, 512, 440, 960);
    this.screenTexture.needsUpdate = true;
  }

  private quietBoards() {
    const { batting, bowling } = this.words;
    const words = ['KRIKBUZZ LIVE', batting, 'MATCH CENTRE', bowling].map((word) => word || 'KRIKBUZZ LIVE');
    this.arena.boards.write(words, COLOURS.bright, COLOURS.white, COLOURS.deep);
    this.arena.ribbon.write(words, COLOURS.deep, COLOURS.accent, COLOURS.plate);
    this.arena.light(COLOURS.white);
  }

  /** Follows a ball live, in time for the next one. `onReveal` is called when its outcome can be seen. */
  bowl(ball: SceneBall, onReveal: () => void, within: number) {
    this.begin(ball, onReveal, within, false);
  }

  /** Shows a ball again, slowly and from behind the batter. */
  replay(ball: SceneBall, onEnd: () => void) {
    this.begin(ball, undefined, 0, true);
    this.onEnd = onEnd;
  }

  /** The way a ball went, for its numbers. */
  planOf(ball: SceneBall): Plan {
    return planFor(ball, ball.seq, fieldFor(ball.over));
  }

  /** Tells the outcome of a ball that is still in the air, because the next one is on its way. */
  hurry() {
    if (!this.play || this.play.isRevealed) return;
    this.play.isRevealed = true;
    this.play.onReveal?.();
  }

  /** Forgets the ball that is being played, for a jump to another moment of the match. */
  stop() {
    this.hurry();
    this.play = null;
    this.finish();
  }

  private finish() {
    const { onEnd } = this;
    this.onEnd = null;
    onEnd?.();
  }

  setCamera(name: CameraName) {
    if (name === 'Free' && this.view !== 'Free') this.orbitFromHere();
    this.view = name;
    if (this.trail) this.trail.material.uniforms.rest!.value = this.trailRest;
    this.resize(this.size.width, this.size.height);
    this.intro = INTRO_SECONDS;
  }

  /** Circles the stadium from outside, until someone takes hold of it. */
  tour() {
    this.setCamera('Free');
    this.orbit = { yaw: Math.PI + 0.5, pitch: 0.33, distance: 235 };
    this.isTurning = !this.options.isCalm;
  }

  /** Draws every scoring shot as an arc over the ground, or takes them away. */
  setShots(balls: SceneBall[] | null) {
    if (this.shots) {
      this.scene.remove(this.shots);
      this.shots.geometry.dispose();
      this.shots = null;
    }
    const pieces = (balls ?? []).filter(({ batRuns, detail }) => batRuns > 0 && detail?.area).map((ball) => {
      const plan = planFor(ball, ball.seq, fieldFor(ball.over));
      const stroke = plan.moves[2]!;
      const isAir = !stroke.hops;
      const points = Array.from({ length: 22 }, (_, i) => {
        const at = ballAt({ moves: [stroke] }, stroke.start + ((stroke.end - stroke.start) * i) / 21);
        return new THREE.Vector3(at.x, isAir ? at.y : 0.25, at.z);
      });
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, ball.batRuns >= 4 ? 0.24 : 0.13, 4);
      const colour = new THREE.Color(trailColour({ ...ball, wicket: null }));
      const count = tube.getAttribute('position').count;
      tube.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => colour.toArray()).flat(), 3));
      return tube;
    });
    if (pieces.length === 0) return;
    this.shots = new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
    pieces.forEach((piece) => piece.dispose());
    this.scene.add(this.shots);
  }

  resize(width: number, height: number) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.lens.resize(this.size.width, this.size.height, this.quality);
    this.camera.aspect = this.size.width / this.size.height;
    // The buttons cover the bottom of the picture, which on a phone is much of it.
    const covered = this.view === 'TV' ? Math.min(this.size.height * 0.22, 110) : Math.min(this.size.height * 0.16, 52);
    this.camera.setViewOffset(this.size.width, this.size.height, 0, covered / 2, this.size.width, this.size.height);
  }

  start() {
    this.before = performance.now();
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      const seconds = Math.min(0.1, (now - this.before) / 1000);
      this.before = now;
      this.keepSmooth(seconds);
      this.update(seconds);
      this.render();
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** A phone that can't keep up first loses the glow, and only then some of its pixels. */
  private keepSmooth(seconds: number) {
    this.slow = damp(this.slow, seconds, 0.8, seconds);
    // The first seconds are always slow, because everything is new to the graphics card.
    if (this.clock < 5) this.slow = 0;
    if (this.slow < 1 / 28) return;
    this.slow = 0;
    if (this.lens.hasGlow) return this.lens.giveUpGlow();
    if (this.quality <= 1) return;
    this.quality = Math.max(1, this.quality - 0.25);
    this.resize(this.size.width, this.size.height);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.dragging.abort();
    this.scene.traverse((item) => {
      if (!(item instanceof THREE.Mesh || item instanceof THREE.Points || item instanceof THREE.LineSegments)) return;
      item.geometry.dispose();
      for (const material of [item.material].flat() as THREE.Material[]) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
        material.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.lens.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  render() {
    this.lens.render();
  }

  private begin(ball: SceneBall, onReveal: (() => void) | undefined, within: number, isReplay: boolean) {
    this.stop();
    this.field = fieldFor(ball.over);
    const plan = planFor(ball, ball.seq, this.field);
    const { z } = this.bowler.root.position;
    // He may still be on his way back.
    const from = isReplay ? MARK : clamp(z, MARK, -15.5);
    const speed = isReplay ? REPLAY_SPEED : Math.max(1, plan.end / within);
    this.play = { ball, plan, time: 0, speed, isReplay, isRevealed: false, onReveal, from };
    this.takeGuard(isReplay);
    this.names = { striker: ball.striker, bowler: ball.bowler, fielder: '' };
    this.wickets.striker.mend();
    this.wickets.bowler.mend();
    this.drawTrail(plan, trailColour(ball));
    this.quietBoards();
  }

  /** Everyone to where they start. Without `atOnce`, the fielders jog there. */
  private takeGuard(atOnce: boolean) {
    this.striker.place(-0.42, CREASE - 0.25);
    this.partner.place(1.7, -CREASE + 0.2);
    this.umpires[0]!.place(0.15, -STUMPS - 2.4);
    this.umpires[1]!.place(-19, CREASE);
    this.umpires[1]!.face(0, CREASE);
    this.keeper.place(0.35, this.play?.ball.wicket?.kind === 'stumped' ? STUMPS + 1.5 : STUMPS + 8.5);
    this.keeper.face(0, 0);
    if (!atOnce) return;
    this.fielders.forEach((figure, i) => figure.place(this.field[i]!.x, this.field[i]!.z));
    this.bowler.place(-1.1, MARK);
  }

  update(real: number) {
    this.clock += real;
    if (this.intro < INTRO_SECONDS) this.intro += real;
    if (this.isTurning) this.orbit.yaw += real * 0.07;
    const { play } = this;
    const seconds = play ? real * play.speed : real;
    if (play) this.advance(play, seconds);
    else this.rest(real);
    this.people().forEach((figure) => figure.update(seconds));
    this.wickets.striker.update(seconds);
    this.wickets.bowler.update(seconds);
    this.arena.update(real, this.size.height * this.quality * (1 / Math.tan((this.camera.fov * Math.PI) / 360)) * 0.5);
    this.sparks.update(real);
    this.flames.update(real, this.clock);
    this.moveShadow();
    this.moveCamera(real);
    this.tag();
  }

  /** Between balls everyone goes back, unless there is something to celebrate. */
  private rest(seconds: number) {
    this.idle += seconds;
    const isParty = Boolean(this.last?.ball.wicket) && this.idle < 1.6;
    if (isParty) return this.celebrate(seconds);
    this.jogHome(seconds);
    this.bowler.pose('stand');
    if (this.bowler.runTo(-1.1, MARK, 11, seconds) < 0.2) this.bowler.face(0, 0);
    this.umpires[0]!.pose('stand');
    this.umpires[0]!.face(0, STUMPS);
    this.striker.pose('stand');
    this.partner.pose('stand');
    this.keeper.pose('stand');
  }

  private jogHome(seconds: number) {
    this.fielders.forEach((figure, i) => {
      const { x, z } = this.field[i]!;
      if (figure.runTo(x, z, 9, seconds) < 0.3) figure.face(0, CREASE);
    });
  }

  private celebrate(seconds: number) {
    const hero = this.last?.plan.fielder?.isCatch ? this.fielders[this.last.plan.fielder.index]! : this.bowler;
    const { x, z } = hero.root.position;
    hero.pose('arms', 14);
    [...this.fielders, this.keeper, this.bowler].forEach((figure, i) => {
      if (figure === hero) return;
      const angle = i * 2.4;
      figure.pose('arms', 8);
      figure.runTo(x + Math.sin(angle) * 1.9, z + Math.cos(angle) * 1.9, 8, seconds);
    });
    this.striker.pose('slump', 6);
  }

  private advance(play: Play, seconds: number) {
    const { plan, ball } = play;
    const before = play.time;
    play.time += seconds;
    const { time } = play;
    const passes = (moment: number) => before < moment && time >= moment;
    this.idle = 0;

    this.moveBowler(play, seconds);
    this.moveBatters(play, seconds, passes);
    this.moveField(play, seconds);

    this.ball.visible = time >= plan.release - 0.6;
    if (time < plan.release) {
      const { x, z } = this.bowler.root.position;
      this.ball.position.set(x - 0.35, 1.5, z);
    } else {
      this.ball.position.copy(ballAt(plan, time));
    }
    // Large enough to follow from any seat, and no larger from close by.
    // A long lens brings it closer.
    const away = (this.camera.position.distanceTo(this.ball.position) * Math.min(24, this.camera.fov)) / 24;
    this.ball.scale.setScalar(clamp(away / 38, this.view === 'TV' ? 0.75 : 0.6, 2.6));
    this.halo.scale.setScalar(this.view === 'TV' ? 0.3 : clamp(away / 45, 0.35, 1.1));
    if (this.trail) this.trail.material.uniforms.now!.value = time;
    if (plan.broken && passes(plan.broken.time)) {
      this.wickets[plan.broken.end].break();
      this.onSound('stumps');
    }
    if (passes(plan.contact) && plan.shot && plan.shot !== 'missed' && plan.shot !== 'left alone') {
      this.arena.cheer = Math.max(this.arena.cheer, plan.isLofted ? 0.5 : 0.2);
      this.onSound('bat');
    }

    if (!play.isRevealed && time >= plan.reveal) {
      play.isRevealed = true;
      this.showOutcome(ball, plan);
      play.onReveal?.();
    }
    if (time >= plan.end) {
      this.last = play;
      this.play = null;
      this.ball.visible = false;
      this.finish();
    }
  }

  private moveBowler({ plan, time, from }: Play, seconds: number) {
    const { bowler } = this;
    if (time < plan.release - 0.2) {
      const part = time / (plan.release - 0.2);
      const z = lerp(from, -11, part);
      bowler.runTo(lerp(-1.1, -0.75, part), z, 60, seconds);
      bowler.face(0, STUMPS);
      return;
    }
    if (time < plan.release + 0.22) {
      const part = (time - plan.release + 0.2) / 0.42;
      bowler.root.position.set(-0.75, 0, lerp(-11, -7.6, part));
      bowler.bowl(part);
      return;
    }
    bowler.pose('stand', 7);
    if (time < plan.release + 0.75) bowler.runTo(-1.5, -5, 5, seconds);
    else if (time < plan.reveal + 0.1) bowler.face(this.ball.position.x, this.ball.position.z);
  }

  private moveBatters({ plan, time }: Play, seconds: number, passes: (moment: number) => boolean) {
    const { striker, partner } = this;
    striker.root.visible = partner.root.visible = true;
    if (time < plan.contact - 0.32) striker.pose('stance');
    else if (time < plan.contact - 0.1) striker.pose('backlift', 16);
    if (passes(plan.contact - 0.1)) striker.pose(plan.isLofted && plan.shot === 'driven' ? 'loft' : (SHOTS[plan.shot ?? 'left alone'] ?? 'block'), 26);
    const start = plan.contact + 0.12;
    if (plan.runs === 0 || time < start) {
      // Side-on, so that the off side is in front of a right-hander.
      if (time < plan.contact + 0.5) striker.face(20, striker.root.position.z);
      partner.pose('stand');
      partner.face(0, STUMPS);
      return;
    }
    const total = plan.runs * 2 * CREASE;
    const until = Math.min(plan.end - 0.1, plan.broken?.time ?? Infinity);
    const run = Math.min(total, ((time - start) / (until - start)) * total);
    const leg = Math.min(plan.runs - 1, Math.floor(run / (2 * CREASE)));
    const part = run / (2 * CREASE) - leg;
    const z = leg % 2 === 0 ? lerp(CREASE, -CREASE, part) : lerp(-CREASE, CREASE, part);
    striker.runTo(-1.5, z, 40, seconds);
    partner.runTo(1.7, -z, 40, seconds);
    if (run < total) {
      const way = leg % 2 === 0 ? -1 : 1;
      striker.face(-1.5, z + way);
      partner.face(1.7, -z - way);
    }
  }

  private moveField({ plan, time, ball }: Play, seconds: number) {
    const { x, z } = this.ball.position;
    const { fielder } = plan;
    this.fielders.forEach((figure, i) => {
      if (time < plan.contact) {
        const home = this.field[i]!;
        figure.pose(time > 0.35 ? 'ready' : 'stand', 8);
        if (figure.runTo(home.x, home.z, 9, seconds) < 0.4) figure.face(0, CREASE);
        return;
      }
      if (fielder?.index === i) {
        const left = Math.max(0.05, fielder.time - time);
        const { root } = figure;
        const away = Math.hypot(fielder.at.x - root.position.x, fielder.at.z - root.position.z);
        if (time < fielder.time) {
          if (away > 0.4) figure.runTo(fielder.at.x, fielder.at.z, Math.min(15, away / left), seconds);
          else figure.face(x, z);
          if (left < 0.25) figure.pose(fielder.isCatch ? 'catch' : 'stoop', 18);
        } else if (fielder.isCatch) figure.pose(time > fielder.time + 0.25 ? 'arms' : 'take', 14);
        else {
          figure.pose(time < fielder.time + 0.3 ? 'throw' : 'stand', 20);
          figure.face(0, STUMPS);
        }
        return;
      }
      figure.pose('stand', 6);
      figure.face(x, z);
    });

    const { keeper } = this;
    const bothered = plan.keeperTakes !== null && Math.abs(time - plan.keeperTakes) < 0.35;
    if (plan.keeperTakes !== null) keeper.runTo(plan.moves[2]!.to.x, plan.moves[2]!.to.z, 6, seconds);
    else if (plan.fielder && !plan.fielder.isCatch && ball.batRuns < 4 && time > plan.contact + 0.2) keeper.runTo(0, STUMPS + 1.4, 9, seconds);
    keeper.pose(bothered ? 'take' : time < plan.contact ? 'keeper' : 'stand', 14);
    keeper.face(time < plan.contact ? 0 : x, time < plan.contact ? 0 : z);
    // Nobody stands right in front of the camera.
    keeper.root.visible = keeper.root.position.distanceTo(this.camera.position) > 5;

    if (ball.wicket && time > plan.reveal - 0.35 && (ball.wicket.kind === 'lbw' || ball.wicket.kind === 'stumped')) {
      this.bowler.pose('appeal', 12);
      this.bowler.face(0, -STUMPS - 3);
      keeper.pose('arms', 12);
    }
    const umpire = this.umpires[0]!;
    if (time < plan.reveal) umpire.face(time > plan.contact ? x : 0, time > plan.contact ? z : STUMPS);
  }

  private showOutcome(ball: SceneBall, plan: Plan) {
    const { arena } = this;
    const umpire = this.umpires[0]!;
    const flash = (word: string, colour: string, ink: string) => {
      arena.boards.write([word, word, word, word], colour, ink);
      arena.ribbon.write([word, word, word, word], colour, ink);
      arena.light(colour);
    };
    if (ball.wicket || ball.batRuns >= 4) this.onSound(ball.batRuns === 4 ? 'cheer' : 'roar');
    if (ball.wicket) {
      flash('OUT', COLOURS.coral, '#2b0008');
      arena.cheer = 1;
      umpire.pose('out');
      this.names.fielder = ball.wicket.kind === 'caught' || ball.wicket.kind === 'runOut' ? (ball.wicket.fielder ?? '') : '';
    } else if (ball.batRuns === 6) {
      flash('SIX', COLOURS.accent, COLOURS.deep);
      arena.cheer = 1;
      umpire.pose('six');
      const landing = plan.moves.at(-1)!.to;
      this.sparks.burst(vector(landing), COLOURS.accent, 90);
      if (!this.options.isCalm) {
        for (const angle of [0.4, 1.5, 2.7, 3.9, 5.1]) this.sparks.burst(new THREE.Vector3(Math.sin(angle) * 95, 58 + Math.sin(angle * 5) * 9, Math.cos(angle) * 95), angle % 2 > 1 ? COLOURS.accent : COLOURS.trail, 80);
        this.flames.fire();
      }
    } else if (ball.batRuns === 4) {
      flash('FOUR', COLOURS.white, COLOURS.deep);
      arena.cheer = 0.8;
      umpire.pose('wide');
      if (!this.options.isCalm) this.flames.fire();
    } else if (ball.extra?.kind === 'wide') umpire.pose('wide');
    else if (ball.extra?.kind === 'noBall') umpire.pose('noBall');
  }

  /** A ribbon of light along the ball's way, that shows up as the ball passes. */
  private drawTrail(plan: Plan, colour: string) {
    if (this.trail) {
      this.scene.remove(this.trail);
      this.trail.geometry.dispose();
      this.trail.material.dispose();
      this.trail = null;
    }
    const stop = plan.moves.at(-1)!.end;
    const steps = 110;
    const sides = 5;
    const places: number[] = [];
    const times: number[] = [];
    const faces: number[] = [];
    const [ahead, across, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i <= steps; i++) {
      const time = lerp(plan.release, stop, i / steps);
      const at = vector(ballAt(plan, time));
      ahead.copy(vector(ballAt(plan, time + 0.01))).sub(at);
      if (ahead.lengthSq() < 1e-8) ahead.set(0, 0, 1);
      ahead.normalize();
      across.crossVectors(ahead, up.set(0, 1, 0)).normalize();
      up.crossVectors(across, ahead);
      const width = (time < plan.contact ? 0.045 : 0.1 + Math.min(0.16, at.length() * 0.003)) * (this.view === 'TV' ? 0.45 : 1);
      for (let side = 0; side < sides; side++) {
        const turn = (side / sides) * Math.PI * 2;
        const [cos, sin] = [Math.cos(turn) * width, Math.sin(turn) * width];
        places.push(at.x + across.x * cos + up.x * sin, at.y + across.y * cos + up.y * sin, at.z + across.z * cos + up.z * sin);
        times.push(time);
        if (i < steps) {
          const [a, b] = [i * sides + side, i * sides + ((side + 1) % sides)];
          faces.push(a, b, a + sides, b, b + sides, a + sides);
        }
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    shape.setAttribute('time', new THREE.Float32BufferAttribute(times, 1));
    shape.setIndex(faces);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { now: { value: 0 }, colour: { value: new THREE.Color(colour) }, contact: { value: plan.contact }, rest: { value: this.trailRest } },
      vertexShader: 'attribute float time; varying float t; void main() { t = time; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float now, contact, rest; uniform vec3 colour; varying float t; void main() {
        float age = now - t;
        if (age < 0.0) discard;
        float light = max(exp(-age * mix(16.0, 5.0, rest)), (t > contact ? 0.42 : 0.25) * rest);
        gl_FragColor = vec4(mix(colour, vec3(1.0), exp(-age * 22.0) * 0.8), min(1.0, light * 1.5));
        #include <colorspace_fragment>
      }`,
    });
    this.trail = new THREE.Mesh(shape, material);
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 2;
    this.scene.add(this.trail);
  }

  /** How much of the ball's way stays in the air behind it. */
  private get trailRest() {
    return this.view === 'TV' ? 0 : 1;
  }

  private moveShadow() {
    const { x, z } = this.ball.position;
    this.shadow.visible = this.ball.visible;
    this.shadow.position.set(x, 0.05, z);
    this.shadow.scale.setScalar(0.5);
  }

  private wantedShot(): Shot {
    const { play, ball } = this;
    const view = play?.isReplay && (this.view === 'Auto' || this.view === 'TV') ? 'Batter' : this.view;
    // A tall phone sees a narrower slice, so the camera has to open up.
    const wide = clamp(1.6 / this.camera.aspect, 1, 1.9);
    const after = play ? play.time - play.plan.contact : -1;
    const travels = Boolean(play?.plan.fielder || play?.plan.distance);
    switch (view) {
      case 'Batter': {
        const shot = { position: new THREE.Vector3(1.9, 2.5, STUMPS + 6.2), look: new THREE.Vector3(-0.2, 1.4, -8), fov: 38 * wide };
        if (after > 0 && travels) shot.look.lerp(ball.position, 0.85);
        return shot;
      }
      case 'Sky': {
        const angle = this.options.isCalm ? 0.7 : this.clock * 0.07;
        return { position: new THREE.Vector3(Math.sin(angle) * 62, 88, Math.cos(angle) * 62), look: new THREE.Vector3(0, 0, 0), fov: 58 * wide };
      }
      case 'Free': {
        const { yaw, pitch, distance } = this.orbit;
        const flat = Math.cos(pitch) * distance;
        return {
          position: new THREE.Vector3(Math.sin(yaw) * flat, Math.max(this.clearance(THREE.MathUtils.radToDeg(yaw), flat), Math.sin(pitch) * distance), Math.cos(yaw) * flat),
          look: new THREE.Vector3(0, 1.5, 0),
          fov: 45 * wide,
        };
      }
      default: {
        const isTv = view === 'TV';
        const from = isTv ? TV_CAMERAS[this.options.isCalm ? 'main' : tvCameraFor((play ?? this.last)?.ball)] : null;
        const shot = from
          ? { position: new THREE.Vector3(...from.position), look: new THREE.Vector3(...from.look), fov: from.fov * wide }
          : { position: new THREE.Vector3(1.1, 9.2, -43), look: new THREE.Vector3(0, 4.3, 9), fov: 24 * wide };
        if (view === 'Bowler' || this.options.isCalm) return shot;
        const hero = this.last?.ball.wicket && !play && this.idle < 1.6 ? (this.last.plan.fielder?.isCatch ? this.fielders[this.last.plan.fielder.index]! : this.bowler) : null;
        if (hero) {
          const { x, z } = hero.root.position;
          const angle = Math.atan2(-x, -z) + 0.5;
          return { position: new THREE.Vector3(x + Math.sin(angle) * 8, 2.9, z + Math.cos(angle) * 8), look: new THREE.Vector3(x, 1.7, z), fov: 36 * wide };
        }
        if (isTv && after > 0.04 && travels) return this.followOnTv(shot, after, wide);
        if (after > 0.04 && travels) {
          const { x, y, z } = ball.position;
          const part = smoothstep(after, 0, 0.9);
          shot.position.lerp(new THREE.Vector3(-x * 0.28, 16, -30 - z * 0.1), part);
          shot.look.set(x * 0.92, Math.max(1.5, y * 0.8), z + 2);
          shot.fov = lerp(24, play!.plan.distance ? 44 : 34, part) * wide;
        }
        return shot;
      }
    }
  }

  /** The camera turns with the ball. For one hit back over its head, the one across the ground takes over. */
  private followOnTv(shot: Shot, after: number, wide: number): Shot {
    const { x, y, z } = this.ball.position;
    const { to } = this.play!.plan.moves[2]!;
    const { position } = shot;
    const isOverhead = Math.hypot(to.x - position.x, to.z - position.z) < 38 && position.y < 30;
    if (isOverhead && after > 0.3) position.set(-position.x || -6, 15, -position.z * 0.82);
    const part = smoothstep(after, 0, 0.5);
    shot.look.lerp(new THREE.Vector3(x, Math.max(1.5, y * 0.85), z), part);
    // The picture is about as wide as the shot needs, however far away it is.
    const tall = this.play!.plan.distance ? 24 : 17;
    const fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(tall / 2 / shot.position.distanceTo(shot.look))), 9, 42);
    shot.fov = lerp(shot.fov, fov * wide, part);
    return shot;
  }

  private moveCamera(seconds: number) {
    const { camera } = this;
    const shot = this.wantedShot();
    if (this.intro < INTRO_SECONDS) {
      // In over the roof and down to the middle.
      const part = 1 - (1 - this.intro / INTRO_SECONDS) ** 3;
      const angle = lerp(1.9, Math.PI, part);
      camera.position.set(Math.sin(angle) * lerp(185, 41, part), lerp(105, shot.position.y, part), Math.cos(angle) * lerp(185, 41, part));
      this.look.set(0, lerp(10, shot.look.y, part), lerp(0, shot.look.z, part));
      camera.fov = lerp(52, shot.fov, part);
    } else {
      const far = camera.position.distanceTo(shot.position);
      const isCut = far > 34 && this.view !== 'Free';
      const speed = isCut || this.options.isCalm ? 1000 : this.view === 'Free' ? 14 : 6;
      for (const axis of ['x', 'y', 'z'] as const) {
        camera.position[axis] = damp(camera.position[axis], shot.position[axis], speed, seconds);
        this.look[axis] = damp(this.look[axis], shot.look[axis], isCut ? 1000 : speed * 1.7, seconds);
      }
      camera.fov = damp(camera.fov, shot.fov, isCut ? 1000 : 6, seconds);
    }
    camera.lookAt(this.look);
    camera.updateProjectionMatrix();
  }

  private tag() {
    const tags: Tag[] = [];
    const add = (id: Tag['id'], text: string, figure: Figure, isShown: boolean) => {
      if (!text || !isShown) return;
      const at = figure.root.position.clone().setY(2.75).project(this.camera);
      if (at.z > 1 || Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.95) return;
      tags.push({ id, text, x: ((at.x + 1) / 2) * this.size.width, y: ((1 - at.y) / 2) * this.size.height });
    };
    const { play } = this;
    const isEarly = !play || play.time < play.plan.contact;
    // From far away the names would hang over the roof.
    const isClose = this.view !== 'Sky' && this.view !== 'TV' && this.intro >= INTRO_SECONDS && this.camera.position.length() < 95;
    add('striker', this.names.striker, this.striker, isClose && isEarly && !(this.last?.ball.wicket && this.idle > 0));
    add('bowler', this.names.bowler, this.bowler, isClose && (isEarly || Boolean(play?.ball.wicket)));
    const by = (play ?? this.last)?.plan.fielder;
    if (by) add('fielder', this.names.fielder, this.fielders[by.index]!, isClose && (Boolean(play?.isRevealed) || this.idle > 0));
    this.onTags(tags);
  }

  private orbitFromHere() {
    const { x, y, z } = this.camera.position;
    const distance = clamp(Math.hypot(x, y, z), 14, FARTHEST);
    this.orbit = { yaw: Math.atan2(x, z), pitch: Math.asin(clamp(y / distance, 0.03, 0.99)), distance };
  }

  /** Dragging looks around from anywhere but TV, where nobody at home moves the camera. Two fingers or the wheel move closer. */
  onDrag: () => void = () => {};
  private dragging = new AbortController();
  private addDragging() {
    const { canvas } = this;
    const { signal } = this.dragging;
    const fingers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const free = () => {
      this.isTurning = false;
      if (this.view === 'Free') return;
      this.setCamera('Free');
      this.onDrag();
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (this.view === 'TV') return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
      const finger = fingers.get(event.pointerId);
      if (!finger || this.view === 'TV') return;
      const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
      if (this.view !== 'Free' && Math.hypot(dx, dy) < 6) return;
      free();
      const before = spread();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size > 1) return this.zoom(before / Math.max(1, spread()));
      this.orbit.yaw -= dx * 0.006;
      this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.005, 0.03, 1.5);
    }, { signal });
    for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, (event) => void fingers.delete(event.pointerId), { signal });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.view === 'TV') return;
      free();
      this.zoom(Math.exp(event.deltaY * 0.001));
    }, { passive: false, signal });
  }

  private zoom(by: number) {
    this.orbit.distance = clamp(this.orbit.distance * by, 9, FARTHEST);
  }
}

/** Fireworks. */
class Sparks {
  readonly points: THREE.Points;
  private readonly count = 700;
  private places = new Float32Array(this.count * 3);
  private colours = new Float32Array(this.count * 3);
  private base = new Float32Array(this.count * 3);
  private speeds = new Float32Array(this.count * 3);
  private lives = new Float32Array(this.count);
  private next = 0;

  constructor() {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(this.places, 3));
    shape.setAttribute('color', new THREE.BufferAttribute(this.colours, 3));
    this.points = new THREE.Points(shape, new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), size: 1.9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  burst(at: THREE.Vector3, colour: string, count: number) {
    const { r, g, b } = new THREE.Color(colour);
    const way = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const slot = this.next++ % this.count;
      way.randomDirection().multiplyScalar(9 + Math.random() * 8);
      this.places.set([at.x, at.y, at.z], slot * 3);
      this.speeds.set([way.x, way.y + 3, way.z], slot * 3);
      this.base.set([r, g, b], slot * 3);
      this.lives[slot] = 1 + Math.random() * 0.5;
    }
    this.points.visible = true;
  }

  update(seconds: number) {
    if (!this.points.visible) return;
    let isAlive = false;
    for (let i = 0; i < this.count; i++) {
      const life = (this.lives[i] = Math.max(0, this.lives[i]! - seconds * 0.8));
      if (life > 0) isAlive = true;
      for (let axis = 0; axis < 3; axis++) {
        const at = i * 3 + axis;
        this.speeds[at] = this.speeds[at]! * (1 - seconds * 1.1) - (axis === 1 ? 6 * seconds : 0);
        this.places[at] = this.places[at]! + this.speeds[at]! * seconds;
        this.colours[at] = this.base[at]! * Math.min(1, life * 1.4);
      }
    }
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.color!.needsUpdate = true;
    this.points.visible = isAlive;
  }
}

/** Jets of flame outside the rope. */
class Flames {
  readonly group = new THREE.Group();
  private life = 0;

  constructor() {
    const map = spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    for (let i = 0; i < 14; i++) {
      const angle = ((i + 0.5) / 14) * Math.PI * 2;
      for (const [height, width, colour] of [[7, 2.4, '#ff8a1f'], [4, 1.4, '#ffe9a0']] as const) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        sprite.center.set(0.5, 0.15);
        sprite.position.set(Math.sin(angle) * (BOUNDARY + 6), 0.5, Math.cos(angle) * (BOUNDARY + 6));
        sprite.userData = { height, width, phase: i * 1.7 };
        this.group.add(sprite);
      }
    }
    this.group.visible = false;
  }

  fire() {
    this.life = 1.3;
  }

  update(seconds: number, clock: number) {
    this.life = Math.max(0, this.life - seconds);
    this.group.visible = this.life > 0;
    if (!this.group.visible) return;
    const power = Math.min(1, this.life * 2.5);
    for (const sprite of this.group.children) {
      const { height, width, phase } = sprite.userData as { height: number; width: number; phase: number };
      sprite.scale.set(width, height * power * (0.75 + 0.35 * Math.sin(clock * 31 + phase)), 1);
    }
  }
}
