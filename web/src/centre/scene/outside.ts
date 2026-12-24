import * as THREE from 'three';
import { canvasOf, spot, textureOf } from './arena';
import { COLOURS } from './palette';

/** The wall around the stadium, in metres from the middle. */
const WALL = 133;
const WALL_HEIGHT = 42;
const PLAZA = 176;
const ROAD = 192;
const HORIZON = 478;
const FONT = "'Bricolage Grotesque Variable', sans-serif";
const { lerp } = THREE.MathUtils;

/** How high a camera has to be to stay out of the stands, the roof and the city. */
export function clearance(radius: number): number {
  const steps = [[0, 1.6], [70, 1.6], [78, 8], [98, 22], [104, 56], [140, 72], [158, 7], [178, 7], [215, 60], [1000, 60]] as const;
  const next = steps.findIndex(([at]) => at > radius);
  const [from, to] = [steps[next - 1]!, steps[next]!];
  return lerp(from[1], to[1], (radius - from[0]) / (to[0] - from[0]));
}

/** What there is to see from above and from outside: the walls, the square, traffic and the city at night. */
export class Outside {
  readonly group = new THREE.Group();
  private traffic: THREE.Points[];

  constructor(isLight: boolean) {
    this.traffic = [traffic('#fff3d0', ROAD - 2.5), traffic('#ff4d5e', ROAD + 2.5)];
    this.group.add(land(), wall(), city(isLight ? 420 : 800), trees(isLight ? 90 : 180), ...this.traffic);
  }

  update(seconds: number) {
    this.traffic.forEach((lane, i) => (lane.rotation.y += seconds * (i ? -0.045 : 0.05)));
  }
}

/** Dark ground with a lit square, a ring road and streets that lead away. */
function land(): THREE.Mesh {
  const size = 2048;
  const [canvas, ctx] = canvasOf(size, size);
  const middle = size / 2;
  const scale = middle / HORIZON;
  const ring = (radius: number, width: number, colour: string) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    ctx.arc(middle, middle, radius * scale, 0, Math.PI * 2);
    ctx.stroke();
  };
  const spokes = (count: number, from: number, to: number, width: number, colour: string) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.5) / count) * Math.PI * 2;
      ctx.moveTo(middle + Math.sin(angle) * from * scale, middle + Math.cos(angle) * from * scale);
      ctx.lineTo(middle + Math.sin(angle) * to * scale, middle + Math.cos(angle) * to * scale);
    }
    ctx.stroke();
  };
  ctx.fillStyle = COLOURS.land;
  ctx.fillRect(0, 0, size, size);
  spokes(STREETS, ROAD, HORIZON, 13, COLOURS.street);
  spokes(STREETS, ROAD, HORIZON, 1.2, '#ffb35c');
  for (const radius of BLOCK_ROADS) {
    ring(radius, 10, COLOURS.street);
    ring(radius, 1, '#c98a4e');
  }
  const glow = ctx.createRadialGradient(middle, middle, WALL * scale, middle, middle, (ROAD + 12) * scale);
  glow.addColorStop(0, COLOURS.squareInner);
  glow.addColorStop(0.35, COLOURS.squareMiddle);
  glow.addColorStop(1, COLOURS.squareOuter);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(middle, middle, PLAZA * scale, 0, Math.PI * 2);
  ctx.fill();
  spokes(24, WALL, PLAZA - 2, 2.2, COLOURS.paving);
  ring(PLAZA - 13, 0.9, COLOURS.pavingLight);
  ring(ROAD, 15, COLOURS.road);
  ring(ROAD, 0.7, COLOURS.roadLine);
  ring(PLAZA + 1.5, 1.1, COLOURS.accent);
  // Not lit by the floodlights, which would make it as bright as the field.
  const mesh = new THREE.Mesh(new THREE.RingGeometry(WALL - 8, HORIZON, 96, 1), new THREE.MeshBasicMaterial({ map: textureOf(canvas) }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.1;
  return mesh;
}

/** Glass and light between tall fins, with the gates below and the name along the top. */
function wall(): THREE.Group {
  const [canvas, ctx] = canvasOf(2048, 512);
  const fade = ctx.createLinearGradient(0, 0, 0, 512);
  fade.addColorStop(0, COLOURS.wallTop);
  fade.addColorStop(0.6, COLOURS.wallMiddle);
  fade.addColorStop(1, COLOURS.wallFoot);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 2048, 512);
  for (let i = 0; i < 64; i++) {
    const x = i * 32;
    // Lit rooms on three floors behind the fins.
    for (const y of [212, 272, 332]) {
      ctx.fillStyle = (i * 7 + y) % 5 < 2 ? 'rgba(255,226,170,.85)' : 'rgba(150,120,255,.45)';
      ctx.fillRect(x + 6, y, 20, 40);
    }
    ctx.fillStyle = i % 4 ? COLOURS.fin : COLOURS.accent;
    ctx.fillRect(x - 1.5, 176, 3, 232);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = '#ffe9b8';
    ctx.fillRect(i * 256 + 78, 432, 100, 80);
    ctx.fillStyle = COLOURS.deep;
    for (const x of [100, 126, 152]) ctx.fillRect(i * 256 + x, 432, 5, 80);
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(`GATE ${i + 1}`, i * 256 + 82, 424, 92);
  }
  ctx.fillStyle = COLOURS.deep;
  ctx.fillRect(0, 26, 2048, 124);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 112px ${FONT}`;
  ['KRIKBUZZ LIVE', 'MATCH CENTRE'].forEach((word, i) => {
    ctx.fillStyle = i ? '#ffffff' : COLOURS.accent;
    ctx.fillText(word, 512 + i * 1024, 92);
  });
  const texture = textureOf(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(5, 1);
  const shape = new THREE.CylinderGeometry(WALL + 3, WALL, WALL_HEIGHT, 96, 1, true);
  const face = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: texture }));
  face.position.y = WALL_HEIGHT / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WALL + 3, 0.5, 5, 128), new THREE.MeshBasicMaterial({ color: COLOURS.accent, toneMapped: false }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = WALL_HEIGHT + 0.6;
  const group = new THREE.Group();
  group.add(face, rim);
  return group;
}

const STREETS = 28;
const BLOCK_ROADS = [250, 312, 380];

/** Towers with lit windows, in blocks between the streets. */
function city(count: number): THREE.InstancedMesh {
  const [canvas, ctx] = canvasOf(128, 256);
  ctx.fillStyle = COLOURS.tower;
  ctx.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 20; y++) {
      const pick = Math.random();
      ctx.fillStyle = pick < 0.24 ? COLOURS.lit : pick < 0.36 ? COLOURS.beam : pick < 0.4 ? '#eaf6ff' : COLOURS.window;
      ctx.fillRect(x * 16 + 4, y * 12.8 + 4, 8, 6);
    }
  }
  const sides = new THREE.MeshBasicMaterial({ map: textureOf(canvas) });
  const top = new THREE.MeshBasicMaterial({ color: COLOURS.towerTop });
  const shape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const towers = new THREE.InstancedMesh(shape, [sides, sides, top, top, sides, sides], count);
  const helper = new THREE.Object3D();
  const rows = [[208, 243], [257, 305], [319, 373], [387, 462]] as const;
  for (let i = 0; i < count; i++) {
    const [from, to] = rows[Math.floor(Math.sqrt(Math.random()) * rows.length)]!;
    const radius = lerp(from + 7, to - 7, Math.random());
    // Clear of the streets, which are as wide near the middle as far away.
    const room = 0.5 - ((14 / radius) * STREETS) / (Math.PI * 2);
    const block = Math.floor(Math.random() * STREETS) + (Math.random() * 2 - 1) * room;
    const angle = ((block + 1) / STREETS) * Math.PI * 2;
    helper.position.set(Math.sin(angle) * radius, -0.1, Math.cos(angle) * radius);
    helper.rotation.y = angle;
    const isTall = Math.random() < 0.12;
    helper.scale.set(9 + Math.random() * 7, (isTall ? 38 : 9) + Math.random() * (radius - 170) * (isTall ? 0.16 : 0.09), 9 + Math.random() * 7);
    helper.updateMatrix();
    towers.setMatrixAt(i, helper.matrix);
    towers.setColorAt(i, new THREE.Color().setHSL(0.7 + Math.random() * 0.12, 0.35, 0.72 + Math.random() * 0.25));
  }
  return towers;
}

function trees(count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 1.1, 0), new THREE.MeshLambertMaterial({ color: COLOURS.tree, flatShading: true }), count);
  const helper = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const angle = ((i + (Math.random() - 0.5) * 0.5) / count) * Math.PI * 2;
    const radius = i % 2 ? PLAZA - 6 : ROAD + 11.5;
    const size = 1.7 + Math.random() * 1.3;
    helper.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    helper.scale.set(size, size * 1.35, size);
    helper.rotation.y = Math.random() * 3;
    helper.updateMatrix();
    mesh.setMatrixAt(i, helper.matrix);
  }
  return mesh;
}

/** The lights of the cars on one side of the ring road. */
function traffic(colour: string, radius: number): THREE.Points {
  const places = Array.from({ length: 46 }, () => {
    const angle = Math.random() * Math.PI * 2;
    return [Math.sin(angle) * radius, 0.9, Math.cos(angle) * radius];
  }).flat();
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  return new THREE.Points(shape, new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: colour, size: 4.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
}

/** What is painted on the roof, for those who look from above. */
export function roofTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(2048, 256);
  const fade = ctx.createLinearGradient(0, 0, 0, 256);
  fade.addColorStop(0, COLOURS.roofInner);
  fade.addColorStop(0.5, COLOURS.roofMiddle);
  fade.addColorStop(1, COLOURS.roofOuter);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 2048, 256);
  ctx.fillStyle = 'rgba(10,3,45,.55)';
  for (let i = 0; i < 24; i++) ctx.fillRect((i * 2048) / 24, 0, 3, 256);
  ctx.fillRect(0, 60, 2048, 2);
  ctx.fillRect(0, 214, 2048, 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 124px ${FONT}`;
  ['KRIKBUZZ LIVE', 'MATCH CENTRE'].forEach((word, i) => {
    ctx.fillStyle = i ? COLOURS.roofInk : COLOURS.accent;
    ctx.fillText(word, 512 + i * 1024, 144);
  });
  const texture = textureOf(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
