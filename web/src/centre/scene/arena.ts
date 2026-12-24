import * as THREE from 'three';
import { BOUNDARY, CREASE, STUMPS } from './choreography';
import { COLOURS } from './palette';
import { Outside, roofTexture } from './outside';

/** The ground, the stands, the crowd and the lights. Nothing here depends on the match except its colours. */

const LOWER = { inner: 77, outer: 98, bottom: 1.8, top: 11, rows: 19 };
const UPPER = { inner: 99, outer: 122, bottom: 17.4, top: 34, rows: 22 };

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')!] as const;
}

export function textureOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function grass(size: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(size, size);
  const scale = size / 160;
  const middle = size / 2;
  ctx.fillStyle = '#1d5a2a';
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(middle, middle, (BOUNDARY + 1) * scale, 0, Math.PI * 2);
  ctx.clip();
  // Mown in rings and in stripes, like for a final.
  for (let r = BOUNDARY + 4, i = 0; r > 0; r -= 5.5, i++) {
    ctx.fillStyle = i % 2 ? '#2f8a2f' : '#267827';
    ctx.beginPath();
    ctx.arc(middle, middle, r * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.13;
  for (let x = -80, i = 0; x < 80; x += 5.5, i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#00240a';
    ctx.fillRect(0, middle + x * scale, size, 5.5 * scale);
  }
  ctx.globalAlpha = 1;
  // Brightest in the middle, where all the lamps point.
  const light = ctx.createRadialGradient(middle, middle, 8 * scale, middle, middle, 74 * scale);
  light.addColorStop(0, 'rgba(255,255,205,.2)');
  light.addColorStop(0.45, 'rgba(255,255,205,.03)');
  light.addColorStop(1, COLOURS.isDay ? 'rgba(0,14,30,.06)' : 'rgba(0,14,30,.42)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  for (let i = 0; i < size * 14; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,190,.045)' : 'rgba(0,30,5,.09)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.6, 1.6);
  }
  // The fielding circle: two half circles joined by straight lines.
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = Math.max(1.5, 0.28 * scale);
  ctx.setLineDash([1.5 * scale, 2.2 * scale]);
  const inner = 27.4 * scale;
  const half = STUMPS * scale;
  ctx.beginPath();
  ctx.arc(middle, middle + half, inner, 0, Math.PI);
  ctx.lineTo(middle - inner, middle - half);
  ctx.arc(middle, middle - half, inner, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.stroke();
  return textureOf(canvas);
}

function pitchTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(256, 1536);
  const across = 256 / 3.6;
  const along = 1536 / 24;
  ctx.fillStyle = '#c9b182';
  ctx.fillRect(0, 0, 256, 1536);
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = i % 3 ? 'rgba(255,240,205,.16)' : 'rgba(105,80,45,.15)';
    ctx.fillRect(Math.random() * 256, Math.random() * 1536, 2, 2 + Math.random() * 14);
  }
  for (const z of [7, 17]) {
    const wear = ctx.createRadialGradient(128, z * along, 4, 128, z * along, 120);
    wear.addColorStop(0, 'rgba(110,80,45,.35)');
    wear.addColorStop(1, 'rgba(110,80,45,0)');
    ctx.fillStyle = wear;
    ctx.fillRect(0, z * along - 130, 256, 260);
  }
  ctx.fillStyle = '#ffffff';
  for (const side of [-1, 1]) {
    const at = (z: number) => (12 + side * z) * along;
    ctx.fillRect(0, at(CREASE) - 3, 256, 6);
    ctx.fillRect(128 - 1.32 * across, at(STUMPS) - 3, 2.64 * across, 6);
    for (const x of [-1.32, 1.32]) ctx.fillRect(128 + x * across - 2, Math.min(at(CREASE), at(12)), 4, Math.abs(at(12) - at(CREASE)));
  }
  return textureOf(canvas);
}

/** A soft round spot, for glows and shadows. */
export function spot(inner: string, outer: string): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(64, 64);
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return textureOf(canvas);
}

/** A ring of advertising boards whose words can be changed. */
class Boards {
  readonly mesh: THREE.Mesh;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;

  constructor(radius: number, height: number, y: number, private repeat: number, private speed: number) {
    [this.canvas, this.ctx] = canvasOf(2048, 128);
    this.texture = textureOf(this.canvas);
    this.texture.wrapS = THREE.RepeatWrapping;
    // Seen from inside the ring, where the words would run backwards.
    this.texture.repeat.set(-repeat, 1);
    const shape = new THREE.CylinderGeometry(radius, radius + height * 0.12, height, 128, 1, true);
    this.mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.BackSide, toneMapped: false }));
    this.mesh.position.y = y;
  }

  write(words: string[], background: string, ink: string, second = background) {
    const { ctx, canvas } = this;
    const slot = canvas.width / words.length;
    words.forEach((word, i) => {
      ctx.fillStyle = i % 2 ? second : background;
      ctx.fillRect(i * slot, 0, slot + 1, 128);
      ctx.fillStyle = ink;
      ctx.font = "800 82px 'Bricolage Grotesque Variable', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(word, (i + 0.5) * slot, 68, slot - 50);
    });
    this.texture.needsUpdate = true;
  }

  update(seconds: number, hurry: number) {
    this.texture.offset.x += (seconds * this.speed * (1 + hurry * 4)) / this.repeat;
  }
}

const CROWD_VERTEX = `
  attribute vec3 shirt;
  attribute float seed;
  uniform float time, cheer, scale;
  varying vec3 vShirt;
  varying float vSeed, vFlash, vHaze;
  void main() {
    vShirt = shirt;
    vSeed = seed;
    vec3 p = position;
    float eager = step(1.0 - cheer * 1.05, fract(seed * 7.13));
    p.y += abs(sin(time * (6.0 + seed * 3.0) + seed * 40.0)) * 0.55 * eager * step(0.02, cheer) + sin(time * 1.3 + seed * 60.0) * 0.04;
    vFlash = step(0.9992 - cheer * 0.006, fract(sin(floor(time * 9.0) * 13.7 + seed * 917.0) * 4375.5));
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vHaze = smoothstep(4.0, 42.0, p.y);
    gl_PointSize = clamp(scale * (vFlash > 0.5 ? 0.95 : 1.05) / -view.z, 1.5, 90.0);
    gl_Position = projectionMatrix * view;
  }`;
const crowdFragment = () => `
  varying vec3 vShirt;
  varying float vSeed, vFlash, vHaze;
  uniform float glow;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    if (vFlash > 0.5) {
      float d = length(p);
      if (d > 1.0) discard;
      gl_FragColor = vec4(vec3(1.0), 1.0);
      return;
    }
    float head = length((p - vec2(0.0, -0.5)) * vec2(1.0, 1.0));
    float body = max(abs(p.x) * 1.45 + max(0.0, 0.1 - p.y) * 0.8, 0.0);
    vec3 skin = mix(vec3(0.36, 0.21, 0.13), vec3(0.82, 0.6, 0.45), fract(vSeed * 5.7));
    if (head < 0.36) gl_FragColor = vec4(skin * glow, 1.0);
    else if (p.y > -0.2 && body < 0.92) gl_FragColor = vec4(vShirt * (glow - p.y * 0.25), 1.0);
    else discard;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, ${COLOURS.haze}, vHaze * 0.62);
    #include <colorspace_fragment>
  }`;

export class Arena {
  readonly group = new THREE.Group();
  readonly boards = new Boards(BOUNDARY + 4.5, 1.25, 0.75, 20, 0.05);
  readonly ribbon = new Boards(LOWER.outer + 0.2, 2.4, 14.7, 15, -0.035);
  /** From 0 for a murmur to 1 for everyone on their feet. */
  cheer = 0;
  private crowd: THREE.ShaderMaterial;
  private shirts: THREE.BufferAttribute;
  private seeds: Float32Array;
  private rope: THREE.MeshBasicMaterial;
  private lamps: THREE.PointsMaterial;
  private time = 0;

  private outside: Outside;

  constructor(isLight: boolean) {
    const { group } = this;
    this.outside = new Outside(isLight);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 96), new THREE.MeshLambertMaterial({ map: grass(isLight ? 1024 : 2048) }));
    ground.rotation.x = -Math.PI / 2;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 24), new THREE.MeshLambertMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.02;
    this.rope = new THREE.MeshBasicMaterial({ color: COLOURS.white });
    const rope = new THREE.Mesh(new THREE.TorusGeometry(BOUNDARY, 0.2, 5, 160), this.rope);
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.16;
    group.add(ground, pitch, rope, this.boards.mesh, this.ribbon.mesh);

    group.add(this.bowl());
    group.add(sky(), this.outside.group);
    const { points, material, shirts, seeds } = seats(isLight ? 1.35 : 0.92);
    this.crowd = material;
    this.shirts = shirts;
    this.seeds = seeds;
    group.add(points);
    const { roof, lamps } = canopy();
    this.lamps = lamps;
    group.add(roof);
    // The white screens behind both bowlers' arms.
    for (const side of [-1, 1]) {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 0.4), new THREE.MeshLambertMaterial({ color: COLOURS.sightScreen }));
      screen.position.set(0, 2.6, side * (BOUNDARY + 6.2));
      group.add(screen);
    }
  }

  private bowl(): THREE.Group {
    const profile = [
      [BOUNDARY + 8, 0],
      [LOWER.inner - 1, LOWER.bottom],
      [LOWER.outer, LOWER.top],
      [LOWER.outer + 0.8, LOWER.top + 1],
      [LOWER.outer + 0.8, UPPER.bottom - 1],
      [UPPER.inner - 1, UPPER.bottom - 0.6],
      [UPPER.outer, UPPER.top],
      [UPPER.outer + 1, UPPER.top + 9],
      [UPPER.outer + 9, UPPER.top + 10],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.LatheGeometry(profile, 96);
    const bowl = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ color: COLOURS.stand, emissive: COLOURS.standGlow, side: THREE.DoubleSide, flatShading: true }));
    const group = new THREE.Group();
    group.add(bowl);
    // Lit stairs between the blocks.
    const stairs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.1, 1), new THREE.MeshBasicMaterial({ color: COLOURS.stairs }), BLOCKS * 2);
    const matrix = new THREE.Matrix4();
    const helper = new THREE.Object3D();
    let i = 0;
    for (const tier of [LOWER, UPPER]) {
      const run = tier.outer - tier.inner;
      const rise = tier.top - tier.bottom;
      for (let block = 0; block < BLOCKS; block++) {
        const angle = (block / BLOCKS) * Math.PI * 2;
        const radius = (tier.inner + tier.outer) / 2;
        helper.position.set(Math.sin(angle) * radius, (tier.bottom + tier.top) / 2 + 0.2, Math.cos(angle) * radius);
        helper.rotation.set(-Math.atan2(rise, run), angle, 0, 'YXZ');
        helper.scale.set(1, 1, Math.hypot(run, rise));
        helper.updateMatrix();
        stairs.setMatrixAt(i++, matrix.copy(helper.matrix));
      }
    }
    group.add(stairs);
    return group;
  }

  /** Dresses the crowd for the two sides. */
  colour(batting: string, bowling: string) {
    const palette = [batting, batting, batting, bowling, bowling, '#ffffff', COLOURS.shirtLight, COLOURS.accent, COLOURS.shirtBright, COLOURS.shirtDark].map((hex) => new THREE.Color(hex));
    this.seeds.forEach((seed, i) => {
      const colour = palette[Math.floor(((seed * 31.7) % 1) * palette.length)]!;
      this.shirts.setXYZ(i, colour.r, colour.g, colour.b);
    });
    this.shirts.needsUpdate = true;
  }

  light(colour: string) {
    this.rope.color.set(colour);
  }

  update(seconds: number, pixels: number) {
    this.time += seconds;
    this.cheer = Math.max(0.05, this.cheer - seconds * 0.3);
    const { uniforms } = this.crowd;
    uniforms.time!.value = this.time;
    uniforms.cheer!.value = this.cheer;
    uniforms.scale!.value = pixels;
    uniforms.glow!.value = 0.55 + this.cheer * 0.3;
    this.lamps.size = 13 + this.cheer * 3 * Math.abs(Math.sin(this.time * 7));
    const hurry = this.cheer > 0.4 ? this.cheer : 0;
    this.outside.update(seconds);
    this.boards.update(seconds, hurry);
    this.ribbon.update(seconds, hurry);
  }
}

const BLOCKS = 28;

function seats(spacing: number) {
  const places: number[] = [];
  const seeds: number[] = [];
  for (const tier of [LOWER, UPPER]) {
    for (let row = 0; row < tier.rows; row++) {
      const part = (row + 0.5) / tier.rows;
      const radius = tier.inner + (tier.outer - tier.inner) * part;
      const count = Math.floor((Math.PI * 2 * radius) / spacing);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const block = (angle / (Math.PI * 2)) * BLOCKS;
        if (Math.abs(block - Math.round(block)) < 0.035 || Math.random() < 0.09) continue;
        places.push(Math.sin(angle) * radius, tier.bottom + (tier.top - tier.bottom) * part + 0.75, Math.cos(angle) * radius);
        seeds.push(Math.random());
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  const shirts = new THREE.BufferAttribute(new Float32Array(places.length), 3);
  shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  shape.setAttribute('shirt', shirts);
  shape.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, cheer: { value: 0 }, scale: { value: 500 }, glow: { value: 0.6 } },
    vertexShader: CROWD_VERTEX,
    fragmentShader: crowdFragment(),
  });
  const points = new THREE.Points(shape, material);
  points.frustumCulled = false;
  return { points, material, shirts, seeds: Float32Array.from(seeds) };
}

/** The roof, with a ring of lamps along its inner edge. */
function canopy() {
  const roof = new THREE.Group();
  const inner = 101;
  const edge = 45;
  const outer = UPPER.outer + 10;
  const shape = new THREE.LatheGeometry([new THREE.Vector2(inner, edge), new THREE.Vector2(inner + 12, edge + 1.6), new THREE.Vector2(outer + 4, edge - 2)], 96);
  const below = new THREE.MeshLambertMaterial({ color: COLOURS.canopy, emissive: COLOURS.canopyGlow, side: THREE.FrontSide, flatShading: true });
  const painted = roofTexture();
  painted.repeat.set(3, -1);
  roof.add(new THREE.Mesh(shape, below), new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: painted, side: THREE.BackSide })));
  const beams: number[] = [];
  const glows: number[] = [];
  const LAMPS = 72;
  for (let i = 0; i < LAMPS; i++) {
    const angle = (i / LAMPS) * Math.PI * 2;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    if (i % 2 === 0) beams.push(sin * inner, edge + 0.3, cos * inner, sin * outer, edge + 9, cos * outer, sin * outer, edge + 9, cos * outer, sin * outer, edge - 4, cos * outer);
    // In groups of five, with gaps between them.
    if (i % 6 !== 0) glows.push(sin * (inner - 0.6), edge - 0.6, cos * (inner - 0.6));
  }
  const beamShape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beams, 3));
  roof.add(new THREE.LineSegments(beamShape, new THREE.LineBasicMaterial({ color: COLOURS.beam })));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(inner, 0.35, 5, 128), new THREE.MeshBasicMaterial({ color: COLOURS.accent, toneMapped: false }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = edge;
  roof.add(rim);
  const lamps = new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(150,130,255,0)'), size: 13, opacity: COLOURS.isDay ? 0.25 : 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  roof.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glows, 3)), lamps));
  // Mist in the light of each group of lamps.
  if (COLOURS.isDay) return { roof, lamps };
  const mist = new THREE.SpriteMaterial({ map: spot('rgba(170,150,255,.34)', 'rgba(90,50,220,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 12; i++) {
    const angle = ((i + 0.5) / 12) * Math.PI * 2;
    const sprite = new THREE.Sprite(mist);
    sprite.position.set(Math.sin(angle) * (inner - 4), edge - 3, Math.cos(angle) * (inner - 4));
    sprite.scale.set(78, 52, 1);
    roof.add(sprite);
  }
  return { roof, lamps };
}

function sky(): THREE.Group {
  const group = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(480, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying float h; void main() {
        vec3 c = mix(${COLOURS.sky[0]}, ${COLOURS.sky[1]}, smoothstep(0.0, 0.3, h));
        gl_FragColor = vec4(mix(c, ${COLOURS.sky[2]}, smoothstep(0.3, 0.9, h)), 1.0);
        #include <colorspace_fragment>
      }`,
    }),
  );
  if (COLOURS.isDay) {
    group.add(dome);
    return group;
  }
  const stars: number[] = [];
  for (let i = 0; i < 500; i++) {
    const angle = Math.random() * Math.PI * 2;
    const height = 0.15 + Math.random() * 0.85;
    const flat = Math.sqrt(1 - height ** 2);
    stars.push(Math.sin(angle) * flat * 460, height * 460, Math.cos(angle) * flat * 460);
  }
  group.add(dome, new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(stars, 3)), new THREE.PointsMaterial({ color: COLOURS.star, size: 1.6, sizeAttenuation: false })));
  return group;
}

/** Three stumps with bails that light up and fly when they are hit. */
export class Wicket {
  readonly group = new THREE.Group();
  private stumps: THREE.Mesh[] = [];
  private bails: THREE.Mesh[] = [];
  private wood = new THREE.MeshBasicMaterial({ color: '#f3ecff' });
  private bail = new THREE.MeshBasicMaterial({ color: COLOURS.accent });
  private broken = -1;

  constructor(private side: 1 | -1) {
    const stump = new THREE.CylinderGeometry(0.035, 0.035, 0.86, 8).translate(0, 0.43, 0);
    const bail = new THREE.CylinderGeometry(0.02, 0.02, 0.13, 6).rotateZ(Math.PI / 2);
    for (const x of [-0.115, 0, 0.115]) {
      const mesh = new THREE.Mesh(stump, this.wood);
      mesh.position.x = x;
      this.stumps.push(mesh);
    }
    for (const x of [-0.058, 0.058]) {
      const mesh = new THREE.Mesh(bail, this.bail);
      mesh.position.set(x, 0.875, 0);
      this.bails.push(mesh);
    }
    this.group.add(...this.stumps, ...this.bails);
    this.group.position.z = side * STUMPS;
    this.group.scale.setScalar(1.2);
  }

  break() {
    if (this.broken < 0) this.broken = 0;
  }

  mend() {
    this.broken = -1;
    this.show(0);
    this.wood.color.set('#f3ecff');
    this.bail.color.set(COLOURS.accent);
  }

  update(seconds: number) {
    if (this.broken < 0) return;
    this.broken += seconds;
    this.show(this.broken);
    const isLit = Math.sin(this.broken * 40) > -0.4;
    this.wood.color.set(isLit ? COLOURS.coral : '#ffffff');
    this.bail.color.set(isLit ? COLOURS.coral : '#ffffff');
  }

  private show(time: number) {
    const fall = Math.min(1, time * 3.2);
    this.stumps.forEach((mesh, i) => {
      mesh.rotation.set(this.side * fall * [0.5, 1.25, 0.3][i]!, 0, fall * [0.5, 0.1, -0.7][i]!);
    });
    this.bails.forEach((mesh, i) => {
      const way = i ? 1 : -1;
      mesh.position.set(way * (0.058 + time * 1.5), Math.max(0.03, 0.875 + time * 3.4 - 4.9 * time ** 2), this.side * time * 1.6);
      mesh.rotation.set(time * 14, time * 9 * way, 0);
    });
  }
}
