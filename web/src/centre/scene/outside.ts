import * as THREE from 'three';
import { canvasOf, spot, textureOf } from './canvas';
import type { Arc, Ground } from './grounds';
import { hills, landmarks } from './landmarks';
import { placeAt, toned } from './painter';
import { COLOURS } from './palette';

/** Rings around the stadium, in metres from the middle. */
const PLAZA = 176;
const ROAD = 192;
const SHORE = 207;
const HORIZON = 478;
const STREETS = 28;
const BLOCK_ROADS = [250, 312, 380];
const { lerp } = THREE.MathUtils;

/** `margin` in degrees, for things that are wide themselves. */
function isIn(degrees: number, arcs: Arc[] = [], margin = 0): boolean {
  return arcs.some(([from, to]) => ((((degrees - from + margin) % 360) + 360) % 360) < to - from + margin * 2);
}

/** What there is to see from above and from outside: the square, traffic, the city and what lies beyond. */
export class Outside {
  readonly group = new THREE.Group();
  private traffic: THREE.Points[];

  constructor(ground: Ground, isLight: boolean) {
    this.traffic = [traffic('#fff3d0', ROAD - 2.5), traffic('#ff4d5e', ROAD + 2.5)];
    this.group.add(land(ground), city(ground, isLight ? 0.6 : 1), trees(ground, isLight ? 0.55 : 1), ...hills(ground), ...landmarks(ground), ...this.traffic);
  }

  update(seconds: number) {
    this.traffic.forEach((lane, i) => (lane.rotation.y += seconds * (i ? -0.045 : 0.05)));
  }
}

/** The land from above: a lit square, a ring road, streets that lead away, parks and the sea. */
function land({ land: { soil, water = [], parks = [] }, facade }: Ground): THREE.Mesh {
  const size = 2048;
  const [canvas, ctx] = canvasOf(size, size);
  const middle = size / 2;
  const scale = middle / HORIZON;
  const css = (hex: string, night: number) => `#${toned(hex, night).getHexString()}`;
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
  const sector = ([from, to]: Arc, inner: number, outer: number, colour: string) => {
    // A canvas measures its angles from the right, the other way round.
    const [start, end] = [90 - to, 90 - from].map(THREE.MathUtils.degToRad) as [number, number];
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(middle, middle, outer * scale, start, end);
    ctx.arc(middle, middle, inner * scale, end, start, true);
    ctx.fill();
  };
  const night = COLOURS.isDay ? 0 : 0.78;
  ctx.fillStyle = css(soil, night);
  ctx.fillRect(0, 0, size, size);
  const street = COLOURS.isDay ? 'rgba(235,236,242,.75)' : COLOURS.street;
  spokes(STREETS, ROAD, HORIZON, 11, street);
  for (const radius of BLOCK_ROADS) ring(radius, 9, street);
  if (!COLOURS.isDay) {
    spokes(STREETS, ROAD, HORIZON, 1.2, '#ffb35c');
    for (const radius of BLOCK_ROADS) ring(radius, 1, '#c98a4e');
  }
  for (const park of parks) sector(park, SHORE, 330, css('#5f9a50', night));
  for (const sea of water) {
    sector([sea[0] - 1.5, sea[1] + 1.5], SHORE - 4, HORIZON + 200, css('#ecd9a8', 0.6));
    sector(sea, SHORE + 2, HORIZON + 200, COLOURS.isDay ? '#4b9fd0' : '#16305e');
    for (let i = 0; i < 500; i++) {
      const angle = THREE.MathUtils.degToRad(lerp(sea[0] + 1, sea[1] - 1, Math.random()));
      const radius = lerp(SHORE + 5, HORIZON, Math.random()) * scale;
      ctx.fillStyle = COLOURS.isDay ? 'rgba(255,255,255,.5)' : 'rgba(255,170,110,.35)';
      ctx.fillRect(middle + Math.sin(angle) * radius, middle + Math.cos(angle) * radius, 3 + Math.random() * 7, 1.5);
    }
  }
  const glow = ctx.createRadialGradient(middle, middle, 95 * scale, middle, middle, (ROAD + 12) * scale);
  const paving = `#${toned(facade.colour, 0.55).lerp(new THREE.Color(COLOURS.isDay ? '#c4c6cc' : '#1d2246'), 0.6).getHexString()}`;
  glow.addColorStop(0, paving);
  glow.addColorStop(0.5, COLOURS.isDay ? paving : '#252c58');
  glow.addColorStop(1, COLOURS.isDay ? css(soil, 0) : COLOURS.squareOuter);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(middle, middle, PLAZA * scale, 0, Math.PI * 2);
  ctx.fill();
  spokes(24, 100, PLAZA - 2, 1.6, COLOURS.isDay ? 'rgba(255,255,255,.55)' : '#3a4682');
  ring(PLAZA - 13, 0.9, COLOURS.pavingLight);
  ring(ROAD, 15, COLOURS.isDay ? '#8f95a8' : COLOURS.road);
  ring(ROAD, 0.7, '#ffffff');
  ring(PLAZA + 1.5, 1.1, COLOURS.accent);
  // Not lit by the floodlights, which would make it as bright as the field.
  const mesh = new THREE.Mesh(new THREE.RingGeometry(78, HORIZON, 96, 1), new THREE.MeshBasicMaterial({ map: textureOf(canvas) }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.1;
  return mesh;
}

/** Buildings with lit windows, in blocks between the streets. */
function city({ city: { count, height, colour, downtown }, land: { water, parks } }: Ground, share: number): THREE.InstancedMesh {
  const [canvas, ctx] = canvasOf(128, 256);
  ctx.fillStyle = COLOURS.isDay ? '#ffffff' : '#2a2f55';
  ctx.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 20; y++) {
      const pick = Math.random();
      ctx.fillStyle = COLOURS.isDay ? (pick < 0.7 ? '#c3cad8' : '#aeb7ca') : pick < 0.3 ? COLOURS.lit : pick < 0.36 ? COLOURS.beam : pick < 0.4 ? '#eaf6ff' : '#1a1f3c';
      ctx.fillRect(x * 16 + 4, y * 12.8 + 4, 8, 6);
    }
  }
  const sides = new THREE.MeshBasicMaterial({ map: textureOf(canvas) });
  const top = new THREE.MeshBasicMaterial({ color: COLOURS.isDay ? '#e9ebf0' : '#2a2f55' });
  const shape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const helper = new THREE.Object3D();
  const rows = [[208, 243], [257, 305], [319, 373], [387, 462]] as const;
  const base = new THREE.Color(COLOURS.isDay ? colour : '#8d90b8').lerp(new THREE.Color(colour), 0.4);
  const towers = new THREE.InstancedMesh(shape, [sides, sides, top, top, sides, sides], Math.round(count * share));
  let made = 0;
  for (let i = 0; i < towers.count; i++) {
    const [from, to] = rows[Math.floor(Math.sqrt(Math.random()) * rows.length)]!;
    const radius = lerp(from + 7, to - 7, Math.random());
    // Clear of the streets, which are as wide near the middle as far away.
    const room = 0.5 - ((14 / radius) * STREETS) / (Math.PI * 2);
    const block = Math.floor(Math.random() * STREETS) + (Math.random() * 2 - 1) * room;
    const angle = ((block + 1) / STREETS) * 360;
    if (isIn(angle, water, 4) || (radius < 335 && isIn(angle, parks, 2))) continue;
    const isDowntown = downtown !== undefined && isIn(angle, [downtown]);
    const isTall = Math.random() < (isDowntown ? 0.6 : 0.07);
    const width = 9 + Math.random() * 7;
    helper.position.copy(placeAt(angle, radius, -0.1));
    helper.rotation.y = THREE.MathUtils.degToRad(angle);
    helper.scale.set(width, ((isTall ? 34 : 9) + Math.random() * (radius - 170) * (isTall ? 0.2 : 0.07)) * (isDowntown ? Math.max(1.1, height) : height), 9 + Math.random() * 7);
    helper.updateMatrix();
    towers.setMatrixAt(made, helper.matrix);
    towers.setColorAt(made++, base.clone().offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.14));
  }
  towers.count = made;
  return towers;
}

/** Along the square and the ring road, and all over the parks. */
function trees({ land: { trees: kind, treeCount, water, parks = [] } }: Ground, share: number): THREE.Group {
  const count = Math.round(treeCount * share);
  const paint = (colour: string) => new THREE.MeshBasicMaterial({ color: toned(colour, 0.5) });
  const crown =
    kind === 'pine'
      ? new THREE.ConeGeometry(0.9, 3.4, 6).translate(0, 2.2, 0)
      : kind === 'palm'
        ? palmCrown()
        : new THREE.IcosahedronGeometry(1.1, 0).translate(0, 1.7, 0);
  const trunk = new THREE.CylinderGeometry(0.1, 0.14, kind === 'palm' ? 3.6 : 1.4, 5).translate(0, kind === 'palm' ? 1.8 : 0.6, 0);
  const crowns = new THREE.InstancedMesh(crown, paint(kind === 'pine' ? '#2f6b45' : kind === 'palm' ? '#4c9446' : '#4f8f48'), count);
  const trunks = new THREE.InstancedMesh(trunk, paint('#8a6a4a'), count);
  const helper = new THREE.Object3D();
  const onRing = Math.min(count, 90);
  let made = 0;
  for (let i = 0; i < count; i++) {
    let angle = ((i + (Math.random() - 0.5) * 0.5) / onRing) * 360;
    let radius = i % 2 ? PLAZA - 6 : ROAD + 11.5;
    if (i >= onRing) {
      const park = parks[i % Math.max(1, parks.length)];
      angle = park ? lerp(park[0], park[1], Math.random()) : Math.random() * 360;
      radius = park ? lerp(SHORE + 5, 325, Math.random()) : i % 3 ? lerp(150, PLAZA - 8, Math.random()) : ROAD + 13;
    }
    if (radius > ROAD && isIn(angle, water, 1)) continue;
    const size = 2.2 + Math.random() * 1.7;
    helper.position.copy(placeAt(angle, radius));
    helper.scale.set(size, size * (0.95 + Math.random() * 0.4), size);
    helper.rotation.y = Math.random() * 3;
    helper.updateMatrix();
    crowns.setMatrixAt(made, helper.matrix);
    crowns.setColorAt(made, new THREE.Color('#ffffff').multiplyScalar(0.75 + Math.random() * 0.4));
    trunks.setMatrixAt(made++, helper.matrix);
  }
  crowns.count = trunks.count = made;
  return new THREE.Group().add(crowns, trunks);
}

/** Seven leaves that bend down. */
function palmCrown(): THREE.BufferGeometry {
  const places: number[] = [];
  for (let i = 0; i < 7; i++) {
    const at = (turn: number, out: number, y: number) => placeAt((i / 7) * 360 + turn, out, y);
    const [root, left, right, tip] = [at(0, 0, 3.6), at(-17, 0.95, 3.85), at(17, 0.95, 3.85), at(0, 1.75, 3)];
    places.push(...root, ...left, ...right, ...left, ...tip, ...right, ...root, ...right, ...left, ...left, ...right, ...tip);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
}

/** The lights of the cars on one side of the ring road. */
function traffic(colour: string, radius: number): THREE.Points {
  const places = Array.from({ length: 46 }, () => placeAt(Math.random() * 360, radius, 0.9).toArray()).flat();
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  return new THREE.Points(shape, new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: colour, size: 4.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
}
