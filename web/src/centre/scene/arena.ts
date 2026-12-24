import * as THREE from 'three';
import { BOUNDARY, CREASE, STUMPS } from './choreography';
import { Painter, placeAt, toned } from './painter';
import { COLOURS } from './palette';
import { Bands } from './builder';
import { buildSky, sunWay } from './daylight';
import { blades, grain, matter } from './surfaces';
import { canvasOf, FONT, textureOf } from './canvas';
import type { Arc, Ground } from './grounds';
import { Outside } from './outside';
import { BLOCKS, buildStands, isTunnel, ribbonArcs, rowsOf } from './stands';

/** The ground, the stands, the crowd and the lights. Nothing here depends on the match except its colours. */

/** How a ground mows its grass: in stripes, in a chequered pattern or in rings. */
const MOWING = ['stripes', 'checks', 'rings'] as const;

function fieldPicture(size: number): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(size, size);
  const scale = size / 160;
  const middle = size / 2;
  ctx.fillStyle = '#5d8a3c';
  ctx.fillRect(0, 0, size, size);
  // Dry and lush places.
  for (let i = 0; i < 420; i++) {
    const [x, y, r] = [Math.random() * size, Math.random() * size, (2 + Math.random() * 9) * scale];
    const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
    const colour = i % 3 === 0 ? '150,150,70' : i % 3 === 1 ? '40,90,30' : '80,125,50';
    patch.addColorStop(0, `rgba(${colour},.13)`);
    patch.addColorStop(1, `rgba(${colour},0)`);
    ctx.fillStyle = patch;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // The square: old pitches beside the one in use, each a little greener or drier.
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    ctx.fillStyle = ['rgba(176,160,104,.5)', 'rgba(120,140,72,.55)', 'rgba(150,152,88,.45)'][Math.abs(i * 2 + (i > 0 ? 1 : 0)) % 3]!;
    ctx.fillRect(middle + (i * 3.4 - 1.55) * scale, middle - 11.4 * scale, 3.1 * scale, 22.8 * scale);
  }
  // Where the bowlers run in.
  for (const side of [-1, 1]) {
    const run = ctx.createLinearGradient(0, middle + side * 11 * scale, 0, middle + side * 34 * scale);
    run.addColorStop(0, 'rgba(160,140,85,.4)');
    run.addColorStop(1, 'rgba(160,140,85,0)');
    ctx.fillStyle = run;
    ctx.fillRect(middle - 1.7 * scale, side > 0 ? middle + 11 * scale : middle - 34 * scale, 3 * scale, 23 * scale);
  }
  // Painted on the grass, to be read from where the main camera is.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(middle, middle + side * 47 * scale);
    // The picture lies on the ground, so the main camera sees it upside down.
    ctx.rotate(Math.PI);
    ctx.scale(1, 2.1);
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${3.7 * scale}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KRIKBUZZ LIVE', 0, 0);
    ctx.restore();
  }
  // The fielding circle: two half circles joined by straight lines.
  ctx.strokeStyle = 'rgba(255,255,255,.95)';
  ctx.lineWidth = Math.max(1.5, 0.26 * scale);
  ctx.setLineDash([1.4 * scale, 2.4 * scale]);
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

/** Grass that looks light where it lies away from you and dark where it lies towards you, like the real thing. */
function grassMaterial(map: THREE.Texture, mowing: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { blades: { value: blades() }, grain: { value: grain() }, mowing: { value: mowing } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace; uniform sampler2D blades, grain; uniform float mowing;
        float band(float at) { float w = fwidth(at) + 0.04; float t = abs(fract(at * 0.5) * 2.0 - 1.0); return smoothstep(0.5 - w, 0.5 + w, t) * 2.0 - 1.0; }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 at = vPlace.xz;
          vec3 toEye = cameraPosition - vPlace;
          float away = length(toEye);
          vec2 way = normalize(toEye.xz + 1e-4);
          float radius = length(at);
          float lie;
          if (mowing < 0.5) lie = band(at.x / 5.2) * way.y;
          else if (mowing < 1.5) lie = band(at.x / 6.5) * way.y * 0.75 + band(at.y / 6.5) * way.x * 0.75 + band(at.x / 6.5) * band(at.y / 6.5) * 0.3;
          else lie = band(radius / 5.6) * dot(normalize(at + 1e-4), vec2(-way.y, way.x)) * 0.6 + band(radius / 5.6) * 0.5;
          lie *= 1.0 - smoothstep(68.0, 69.5, radius);
          diffuseColor.rgb *= 1.0 + lie * 0.2;
          vec3 near = texture2D(blades, at * 1.3).rgb;
          vec3 close = texture2D(blades, at * 0.31).rgb;
          vec3 wide = texture2D(grain, at * 0.018).rgb;
          float sharp = 1.0 - smoothstep(25.0, 90.0, away);
          diffuseColor.rgb *= 1.0 + (near.r - 0.5) * 0.95 * sharp + (close.b - 0.5) * 0.5 + (wide.r - 0.5) * 0.35;
          diffuseColor.r *= 1.0 + (wide.g - 0.5) * 0.3;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'grass';
  return material;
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

/** A ring of advertising boards whose words can be changed. */
class Boards {
  readonly group = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;

  constructor(arcs: Arc[], radius: number, height: number, y: number, private repeat: number, private speed: number) {
    [this.canvas, this.ctx] = canvasOf(2048, 128);
    this.texture = textureOf(this.canvas);
    this.texture.wrapS = THREE.RepeatWrapping;
    // Seen from inside the ring, where the words would run backwards.
    this.texture.repeat.set(-repeat, 1);
    const material = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.BackSide, color: new THREE.Color('#ffffff').multiplyScalar(COLOURS.isDay ? 0.95 : 1.05) });
    const box = new Bands();
    for (const [from, to] of arcs) {
      const { degToRad } = THREE.MathUtils;
      const shape = new THREE.CylinderGeometry(radius, radius + height * 0.12, height, Math.ceil((to - from) / 3), 1, true, degToRad(from), degToRad(to - from));
      const uv = shape.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, (from + uv.getX(i) * (to - from)) / 360);
      const mesh = new THREE.Mesh(shape, material);
      mesh.position.y = y;
      this.group.add(mesh);
      // The box that the lights are built into.
      const [low, high, out] = [y - height / 2, y + height / 2, radius + 0.55];
      box.along([from, to], [[radius - 0.02, high], [radius - 0.02, high + 0.08], [out, high + 0.08], [out, low]], { colour: toned('#2b3040') });
    }
    if (arcs.length) this.group.add(box.mesh(matter({ roughness: 0.5 }, 0.1)));
  }

  write(words: string[], background: string, ink: string, second = background) {
    const { ctx, canvas } = this;
    const slot = canvas.width / words.length;
    words.forEach((word, i) => {
      ctx.fillStyle = i % 2 ? second : background;
      ctx.fillRect(i * slot, 0, slot + 1, 128);
      ctx.fillStyle = ink;
      ctx.font = `800 82px ${FONT}`;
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
  attribute float seed, shade;
  uniform float time, cheer, scale;
  varying vec3 vShirt;
  varying float vSeed, vFlash, vShade, vRow;
  void main() {
    vShirt = shirt;
    vSeed = seed;
    vShade = shade;
    vec3 p = position;
    float eager = step(1.0 - cheer * 1.05, fract(seed * 7.13)) * step(0.02, cheer) * step(1.0, p.y);
    // On the square outside they stand.
    vRow = p.y < 1.0 ? 2.0 : eager;
    p.y += eager * (0.28 + abs(sin(time * (6.0 + seed * 3.0) + seed * 40.0)) * 0.4) + sin(time * 1.3 + seed * 60.0) * 0.03;
    p.x += sin(time * 0.9 + seed * 90.0) * 0.03;
    vFlash = step(0.9992 - cheer * 0.006, fract(sin(floor(time * 9.0) * 13.7 + seed * 917.0) * 4375.5));
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(scale * (vFlash > 0.5 ? 0.8 : 1.42) / -view.z, 1.0, 160.0);
    gl_Position = projectionMatrix * view;
  }`;
/** Each fan is a small drawing that is dyed here: red marks the shirt, green the skin, blue how light it is. */
const CROWD_FRAGMENT = `
  varying vec3 vShirt;
  varying float vSeed, vFlash, vShade, vRow;
  uniform sampler2D people;
  uniform vec3 light;
  uniform float cheer;
  void main() {
    if (vFlash > 0.5) {
      float d = length(gl_PointCoord * 2.0 - 1.0);
      if (d > 1.0) discard;
      gl_FragColor = vec4(vec3(5.0 * (1.0 - d)), 1.0);
      return;
    }
    vec2 cell = vec2(floor(fract(vSeed * 57.31) * 8.0), vRow);
    vec4 fan = texture2D(people, (cell + clamp(gl_PointCoord, 0.02, 0.98)) / vec2(8.0, 3.0));
    if (fan.a < 0.45) discard;
    vec3 skin = mix(vec3(0.12, 0.05, 0.028), vec3(0.52, 0.29, 0.17), fract(vSeed * 5.7));
    vec3 dark = mix(vec3(0.02, 0.018, 0.025), vec3(0.05, 0.07, 0.14), fract(vSeed * 13.9));
    vec3 colour = vShirt * fan.r + skin * fan.g + dark * max(0.0, 1.0 - fan.r - fan.g);
    gl_FragColor = vec4(colour * (0.35 + fan.b * 0.95) * light * vShade * (1.0 + cheer * 0.15), 1.0);
    #include <colorspace_fragment>
  }`;

/** Eight fans sitting, the same eight on their feet with their arms up, and out for a walk. */
function peoplePicture(): THREE.CanvasTexture {
  const size = 96;
  const [canvas, ctx] = canvasOf(size * 8, size * 3);
  const [shirt, skin, dark] = ['rgb(255,0,200)', 'rgb(0,255,200)', 'rgb(0,0,200)'];
  const line = (points: number[][], width: number, colour: string) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!)));
    ctx.stroke();
  };
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(i * size, row * size);
      ctx.beginPath();
      ctx.rect(1, 1, size - 2, size - 2);
      ctx.clip();
      const lean = (i % 3) - 1;
      // Legs, then the body, then arms and head.
      if (row) line([[40, 66], [39, 94]], 11, dark), line([[56, 66], [57, 94]], 11, dark);
      else line([[38, 78], [30, 82], [30, 95]], 12, dark), line([[58, 78], [66, 82], [66, 95]], 12, dark);
      ctx.fillStyle = shirt;
      ctx.beginPath();
      ctx.moveTo(41, 36);
      ctx.bezierCurveTo(28, 37, 26, 46, 28, 78);
      ctx.lineTo(68, 78);
      ctx.bezierCurveTo(70, 46, 68, 37, 55, 36);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,0,90,.55)';
      ctx.fillRect(28, 62, 40, 16);
      const arms = row === 1
        ? [[[29, 43], [18, 26], [22 + i, 8]], [[67, 43], [78, 26], [74 - i, 8]]]
        : [[[29, 44], [23, 60], i % 2 ? [42, 66] : [32, 78]], [[67, 44], [73, 60], i % 2 ? [52, 64] : i === 4 ? [58, 34] : [64, 78]]];
      for (const arm of arms) {
        line(arm.slice(0, 2), 10, shirt);
        line(arm.slice(1), 7, skin);
      }
      line([[48, 30], [48, 38]], 9, skin);
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.ellipse(48 + lean, 22, 9.5, 12, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = i === 2 || i === 5 ? shirt : dark;
      ctx.beginPath();
      ctx.ellipse(48 + lean, 17, 10.8, 10, 0, Math.PI, 0);
      if (i === 6) ctx.rect(36, 16, 6, 20), ctx.rect(54, 16, 6, 20);
      ctx.fill();
      if (i === 2 || i === 5) ctx.fillRect(38 + lean, 15, 22, 4);
      if (row === 1 && i % 4 === 1) {
        // A flag held up.
        line([[74, 8], [74, 30]], 2, dark);
        ctx.fillStyle = shirt;
        ctx.fillRect(40, 2, 36, 15);
        ctx.fillStyle = 'rgb(255,255,255)';
        ctx.fillRect(40, 7, 36, 5);
      }
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.premultiplyAlpha = false;
  return texture;
}

export class Arena {
  readonly group = new THREE.Group();
  readonly boards = new Boards([[0, 360]], BOUNDARY + 4.5, 1.25, 0.75, 20, 0.05);
  /** Along the front of the upper tier. */
  readonly ribbon: Boards;
  /** From 0 for a murmur to 1 for everyone on their feet. */
  cheer = 0;
  private crowd: THREE.ShaderMaterial;
  private shirts: THREE.BufferAttribute;
  private seeds: Float32Array;
  private rope: THREE.MeshStandardMaterial;
  private sky: ReturnType<typeof buildSky>;
  private lamps: THREE.PointsMaterial;
  private time = 0;

  private outside: Outside;

  constructor(ground: Ground, isLight: boolean) {
    const { group } = this;
    this.outside = new Outside(ground, isLight);
    this.ribbon = new Boards(ribbonArcs(ground), 97.6, 1.9, 16.2, 15, -0.035);
    const mowing = [...ground.sign].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % MOWING.length;
    const field = new THREE.Mesh(new THREE.CircleGeometry(80, 96), grassMaterial(fieldPicture(isLight ? 1024 : 2048), mowing));
    field.rotation.x = -Math.PI / 2;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 23.4), new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.9 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.02;
    field.receiveShadow = pitch.receiveShadow = true;
    // A rope inside a triangle of foam, like at every big match.
    this.rope = new THREE.MeshStandardMaterial({ color: COLOURS.white, emissive: COLOURS.white, emissiveIntensity: 0.12, roughness: 0.6 });
    const rope = new THREE.Mesh(new THREE.TorusGeometry(BOUNDARY, 0.3, 3, 200), this.rope);
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.16;
    group.add(field, pitch, rope, this.boards.group, this.ribbon.group);

    this.sky = buildSky();
    group.add(this.sky, this.outside.group);
    const { points, material, shirts, seeds } = seats(ground, isLight ? 0.95 : 0.66);
    this.crowd = material;
    this.shirts = shirts;
    this.seeds = seeds;
    group.add(points);
    const stands = buildStands(ground, isLight);
    this.lamps = stands.lamps;
    group.add(stands.group, ...sidelines());
  }

  /** Dresses the crowd for the two sides. */
  colour(batting: string, bowling: string) {
    const palette = [batting, batting, batting, bowling, bowling, '#ffffff', '#ffffff', '#c9d2e4', '#2b3350', '#1b1e28', '#7c2f35', '#c9a66b', '#4f6f8f', '#e6dcc8'].map((hex) => new THREE.Color(hex));
    this.seeds.forEach((seed, i) => {
      const colour = palette[Math.floor(((seed * 31.7) % 1) * palette.length)]!;
      // Cloth that has been washed, not paint.
      const fade = 0.55 + ((seed * 73.3) % 1) * 0.35;
      const grey = (colour.r + colour.g + colour.b) / 3;
      this.shirts.setXYZ(i, ...([colour.r, colour.g, colour.b].map((part) => (part * 0.78 + grey * 0.22) * fade) as [number, number, number]));
    });
    this.shirts.needsUpdate = true;
  }

  light(colour: string) {
    this.rope.color.set(colour);
    this.rope.emissive.set(colour);
  }

  update(seconds: number, pixels: number) {
    this.time += seconds;
    this.cheer = Math.max(0.05, this.cheer - seconds * 0.3);
    const { uniforms } = this.crowd;
    uniforms.time!.value = this.time;
    uniforms.cheer!.value = this.cheer;
    uniforms.scale!.value = pixels;
    this.sky.material.uniforms.time!.value = this.time;
    this.lamps.size = 13 + this.cheer * 3 * Math.abs(Math.sin(this.time * 7));
    const hurry = this.cheer > 0.4 ? this.cheer : 0;
    this.outside.update(seconds, this.time);
    this.boards.update(seconds, hurry);
    this.ribbon.update(seconds, hurry);
  }
}

/** What stands beside the field: sight screens, dugouts, cameras and roller. */
function sidelines(): THREE.Object3D[] {
  const painter = new Painter();
  for (const degrees of [0, 180]) {
    painter.box(degrees, BOUNDARY + 6.2, 0.5, [11, 5.4, 0.3], COLOURS.isDay ? '#f4f5f7' : '#20242f');
    for (let i = -2; i <= 2; i++) {
      const at = placeAt(degrees, BOUNDARY + 6.6).add(placeAt(degrees + 90, i * 2.6));
      painter.pillar(at, 5.6, 0.09, 0.09, '#aab0bb', 6);
    }
  }
  for (const degrees of [150, 210]) {
    const radius = BOUNDARY + 6.1;
    painter.box(degrees, radius + 0.9, 0, [11, 2.5, 0.15], '#d8dde6').box(degrees, radius, 2.5, [11.4, 0.14, 2.3], '#f1f3f6');
    painter.box(degrees, radius + 0.4, 0, [10.4, 0.5, 0.6], '#2f59c9');
    for (let i = 0; i < 7; i++) {
      const at = placeAt(degrees, radius + 0.3).add(placeAt(degrees + 90, i * 1.4 - 4.2));
      painter.add(new THREE.CapsuleGeometry(0.21, 0.45, 3, 8).translate(at.x, 0.95, at.z), i % 3 ? '#2f59c9' : '#f08a2a').add(new THREE.SphereGeometry(0.15, 10, 8).translate(at.x, 1.55, at.z), '#7d5038');
    }
  }
  // Cameras on low stands, with someone behind each.
  for (const degrees of [24, 78, 118, 242, 285, 336]) {
    const radius = BOUNDARY + 5.9;
    painter.box(degrees, radius, 0, [2, 0.9, 1.6], '#3b4152').pillar(placeAt(degrees, radius - 0.3, 0.9), 1.1, 0.35, 0.08, '#20242e', 6);
    painter.box(degrees, radius - 0.35, 1.95, [0.42, 0.45, 1.1], '#15181f').box(degrees, radius - 0.95, 2, [0.3, 0.32, 0.3], '#5d6678');
    const at = placeAt(degrees, radius + 0.45, 0.9);
    painter.add(new THREE.CapsuleGeometry(0.22, 0.9, 3, 8).translate(at.x, at.y + 0.7, at.z), '#24304f').add(new THREE.SphereGeometry(0.16, 10, 8).translate(at.x, at.y + 1.6, at.z), '#a06c4c');
  }
  return painter.meshes();
}

/** Whether a roof or a higher tier keeps the sun off a seat. */
function isShaded({ stands }: Ground, at: THREE.Vector3, sun: THREE.Vector3): boolean {
  for (let step = 3; step < 150; step += 5) {
    const [x, y, z] = [at.x + sun.x * step, at.y + sun.y * step, at.z + sun.z * step];
    if (y > 62) return false;
    const radius = Math.hypot(x, z);
    if (radius < 76) continue;
    const degrees = (Math.atan2(x, z) * 180) / Math.PI;
    for (const { arc, roof, tiers } of stands) {
      if ((((degrees - arc[0]) % 360) + 360) % 360 > arc[1] - arc[0]) continue;
      if (roof && radius > roof.inner && radius < roof.outer) {
        const cover = roof.low + (roof.high - roof.low) * ((radius - roof.inner) / (roof.outer - roof.inner));
        if (y > cover - sun.y * 2.5 && y < cover + sun.y * 2.5) return true;
      }
      if (tiers.some(({ inner, outer, bottom, top }) => radius > inner && radius < outer && Math.abs(bottom + ((top - bottom) * (radius - inner)) / (outer - inner) - y) < sun.y * 2.4 && step > 6)) return true;
    }
  }
  return false;
}

function seats(ground: Ground, spacing: number) {
  const places: number[] = [];
  const seeds: number[] = [];
  const shades: number[] = [];
  const sun = sunWay();
  for (const { arc, tiers, roof } of ground.stands) {
    tiers.forEach((tier, i) => {
      const { crowd = 0.93, isGrass } = tier;
      const rows = rowsOf(tier);
      const isUnder = Boolean(roof) || i < tiers.length - 1;
      rows.forEach(({ radius, y, run }, row) => {
        const step = (spacing / radius) * (180 / Math.PI);
        for (let angle = arc[0] + 0.7; angle < arc[1] - 0.7; angle += step) {
          const block = (angle / 360) * BLOCKS;
          if (Math.random() > crowd || (!isGrass && (Math.abs(block - Math.round(block)) < 0.045 || isTunnel(row, rows.length, block)))) continue;
          const at = placeAt(angle + (Math.random() - 0.5) * step * (isGrass ? 1 : 0.3), radius + run * 0.45, y + 0.7);
          places.push(at.x, at.y, at.z);
          seeds.push(Math.random());
          const deep = isUnder ? 1 - 0.45 * (row / rows.length) ** 1.5 : 1;
          shades.push(COLOURS.isDay ? (isShaded(ground, at, sun) ? 0.42 * deep : 1) : deep);
        }
      });
    });
  }
  // People on their way in, on the square outside.
  for (let i = 0; i < 1300; i++) {
    const at = placeAt(Math.random() * 360, 148 + Math.random() * 27, 0.72);
    places.push(at.x, at.y, at.z);
    seeds.push(Math.random());
    shades.push(COLOURS.isDay ? 0.9 : 0.22);
  }
  const shape = new THREE.BufferGeometry();
  const shirts = new THREE.BufferAttribute(new Float32Array(places.length), 3);
  shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  shape.setAttribute('shirt', shirts);
  shape.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  shape.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 1));
  const light = COLOURS.isDay ? new THREE.Color(1.55, 1.45, 1.28) : new THREE.Color(0.8, 0.8, 0.92);
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, cheer: { value: 0 }, scale: { value: 500 }, light: { value: light }, people: { value: peoplePicture() } },
    vertexShader: CROWD_VERTEX,
    fragmentShader: CROWD_FRAGMENT,
  });
  const points = new THREE.Points(shape, material);
  points.frustumCulled = false;
  return { points, material, shirts, seeds: Float32Array.from(seeds) };
}

/** Three stumps with bails that light up and fly when they are hit. */
export class Wicket {
  readonly group = new THREE.Group();
  private stumps: THREE.Mesh[] = [];
  private bails: THREE.Mesh[] = [];
  private wood = new THREE.MeshStandardMaterial({ color: '#f3ecff', roughness: 0.4 });
  private bail = new THREE.MeshStandardMaterial({ color: COLOURS.accent, emissive: COLOURS.accent, emissiveIntensity: 0.4 });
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
    this.wood.emissive.set('#000000');
    this.bail.color.set(COLOURS.accent);
  }

  update(seconds: number) {
    if (this.broken < 0) return;
    this.broken += seconds;
    this.show(this.broken);
    const isLit = Math.sin(this.broken * 40) > -0.4;
    this.wood.emissive.set(isLit ? COLOURS.coral : '#000000');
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
