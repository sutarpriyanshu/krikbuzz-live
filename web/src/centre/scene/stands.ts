import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Bands, facing, many, solid, tinted, type Edge } from './builder';
import { canvasOf, FONT, spot, textureOf } from './canvas';
import type { Arc, Facade, Ground, Roof, Stand, Tier } from './grounds';
import { Painter, placeAt, toned } from './painter';
import { COLOURS } from './palette';
import { bricks, matter, ridges, seatBack, shining } from './surfaces';

/** The stands of a real ground, with their roofs, walls and floodlights. */

const { degToRad, lerp } = THREE.MathUtils;
/** The aisles are where the blocks meet. */
export const BLOCKS = 28;
const BLOCK = 360 / BLOCKS;
/** The front of the upper tier, where the ribbon of lights runs. */
const RIBBON_TIER = 99;
const CONCRETE = '#c3c4c6';
const SHADE = '#77797f';

const last = (stand: Stand): Tier => stand.tiers.at(-1)!;
const backOf = (stand: Stand) => last(stand).outer + 3;
const heightOf = (stand: Stand) => last(stand).top + 1.5;

/** The places where the ribbon of lights can hang. */
export const ribbonArcs = (ground: Ground): Arc[] => ground.stands.filter(({ tiers }) => tiers[1]?.inner === RIBBON_TIER).map(({ arc }) => arc);

/** How the seats of a tier rise: every row is a step. */
export function rowsOf({ inner, outer, bottom, top, isGrass }: Tier) {
  const count = Math.round((outer - inner) / (isGrass ? 1.8 : 0.95));
  const [run, rise] = [(outer - inner) / count, (top - bottom) / count];
  return Array.from({ length: count }, (_, row) => ({ radius: inner + row * run, y: bottom + row * rise, run, rise }));
}

/** A tunnel opens in the middle of every other block, over some rows. The part is how far through the block. */
export const isTunnel = (row: number, count: number, block: number): boolean => {
  if (count < 14 || Math.floor(block) % 2) return false;
  const from = Math.floor(count * 0.38);
  return row >= from && row < from + 4 && Math.abs(block - Math.floor(block) - 0.5) < 0.13;
};

/** The outline of a stand, to close its ends. */
function profileOf({ tiers }: Stand): [number, number][] {
  const points: [number, number][] = [[tiers[0]!.inner - 1, 0]];
  tiers.forEach((tier, i) => {
    points.push([tier.inner - 1, tier.bottom], [tier.outer, tier.top]);
    const next = tiers[i + 1];
    if (next) points.push([tier.outer + 0.8, tier.top + 1], [Math.min(tier.outer + 0.8, next.inner), next.bottom - 1]);
  });
  const { outer, top } = tiers.at(-1)!;
  points.push([outer + 1, top + 1.5], [outer + 3, top + 1.5], [outer + 3, 0]);
  return points;
}

function endWall(stand: Stand, degrees: number): THREE.BufferGeometry {
  const shape = new THREE.ShapeGeometry(new THREE.Shape(profileOf(stand).map(([x, y]) => new THREE.Vector2(x, y))));
  return shape.rotateY(degToRad(degrees - 90));
}

export function buildStands(ground: Ground, isLight: boolean) {
  const group = new THREE.Group();
  const lampPlaces: number[] = [];
  const mistPlaces: THREE.Vector3[] = [];
  const painter = new Painter();
  const step = isLight ? 4 : 3;
  const concrete = new Bands();
  const grass = new Bands();
  const backs = new Bands();
  const pans = new Bands();
  const glass = new Bands();
  const lit = new Bands();
  const lounges = new Bands();
  const stairs: THREE.Matrix4[] = [];
  const tunnels: THREE.Matrix4[] = [];
  const posts: THREE.Matrix4[] = [];
  const walls = facades(ground);
  const roofs = new Map<string, Bands>();
  const tents = new Map<string, THREE.BufferGeometry[]>();
  const [light, dark] = [toned(CONCRETE), toned(SHADE)];

  for (const stand of ground.stands) {
    const { arc, roof, tiers } = stand;
    const isGrass = tiers[0]!.isGrass;
    const height = heightOf(stand);
    const back = backOf(stand);
    if (isGrass) {
      const tier = tiers[0]!;
      const green = toned('#4c8a3a');
      concrete.along(arc, [[tier.inner - 1, 0], [tier.inner - 1, tier.bottom], [tier.inner, tier.bottom]], { colour: light, step });
      grass.along(arc, [[tier.inner, tier.bottom], [tier.outer, tier.top], [back, height], [back + 9, 0]], { colour: green, step });
      for (const end of arc) painter.add(endWall(stand, end), '#5c8f45');
      continue;
    }
    if (arc[1] - arc[0] < 360) for (const end of arc) painter.add(endWall(stand, end), CONCRETE);
    tiers.forEach((tier, i) => {
      const rows = rowsOf(tier);
      const front = tier.inner - 1.3;
      const colour = toned(stand.seats, 0.95);
      const isUnder = Boolean(roof) || i < tiers.length - 1;
      // The wall in front, with glass on top of it.
      const foot = i ? tier.bottom - 2.2 : 0;
      const wall = i ? light : toned(stand.seats, 0.55);
      concrete.along(arc, [[front, foot], [front, tier.bottom + 0.25], [front + 0.3, tier.bottom + 0.25], [front + 0.3, tier.bottom], [tier.inner, tier.bottom]], { colour: wall, step });
      if (i) concrete.add(arc, [Math.min(tier.outer, tiers[i - 1]!.outer + 0.9), foot], [front, foot], { colour: dark, end: light, step });
      glass.add(arc, [front + 0.15, tier.bottom + 0.25], [front + 0.15, tier.bottom + 1.1], { colour: new THREE.Color('#ffffff'), step });
      rows.forEach(({ radius, y, run, rise }, row) => {
        // Further back there is less light from the sky.
        const depth = isUnder ? 1 - 0.5 * (row / rows.length) ** 1.5 : 1;
        const tread = light.clone().multiplyScalar(0.72 * depth);
        concrete.add(arc, [radius, y], [radius + run, y], { colour: tread, end: tread.clone().multiplyScalar(0.5), step });
        concrete.add(arc, [radius + run, y], [radius + run, y + rise], { colour: tread.clone().multiplyScalar(0.45), end: tread, step });
        const seat = colour.clone().multiplyScalar(depth);
        pans.add(arc, [radius + run * 0.36, y + 0.4], [radius + run * 0.72, y + 0.36], { colour: seat, step });
        backs.add(arc, [radius + run * 0.72, y + 0.34], [radius + run * 0.86, y + 0.86], { colour: seat, step });
        for (let block = Math.ceil(arc[0] / BLOCK); block * BLOCK < arc[1]; block++) {
          if (block * BLOCK < arc[0] + 0.6 || block * BLOCK > arc[1] - 0.6) continue;
          stairs.push(facing(block * BLOCK, radius + run * 0.3, y + rise * 0.25, [1.25, rise * 0.5, run * 0.6]), facing(block * BLOCK, radius + run * 0.78, y + rise * 0.5, [1.25, rise, run * 0.45]));
        }
        if (row !== Math.floor(rows.length * 0.38)) return;
        for (let block = Math.ceil(arc[0] / BLOCK); (block + 1) * BLOCK <= arc[1]; block++) {
          if (isTunnel(row, rows.length, block + 0.5)) tunnels.push(facing((block + 0.5) * BLOCK, radius + run * 2, y - 0.2, [1, 1, 1]));
        }
      });
      const next = tiers[i + 1];
      if (next) {
        // Glass boxes for guests in the gap between two tiers.
        const [from, to] = [tier.top + 0.9, next.bottom - 2.2];
        concrete.add(arc, [tier.outer, tier.top], [tier.outer, from], { colour: dark, step });
        if (to - from > 1) lounges.add(arc, [tier.outer, from], [tier.outer, to], { colour: new THREE.Color('#ffffff'), step });
        for (let angle = arc[0] + 1; angle < arc[1]; angle += 360 / 84) posts.push(facing(angle, tier.outer - 0.2, from, [0.35, Math.max(0.1, to - from), 0.5]));
      }
    });
    const { outer, top } = last(stand);
    concrete.along(arc, [[outer, top], [outer, top + 1.5], [back, top + 1.5]], { colour: dark, end: light, step });
    group.add(walls.build(arc, back, height, step));
    dressWall(stand);
    if (roof) addRoof(stand, roof);
  }

  /** Pillars, floors and doors that stand out from the wall. */
  function dressWall(stand: Stand) {
    const { arc } = stand;
    const { style, colour, trim } = ground.facade;
    const back = backOf(stand);
    const height = heightOf(stand);
    const sign = signHeight(height);
    const wide = arc[1] - arc[0];
    const pale = toned(colour, 0.95);
    const slab = (y: number, out: number, thick: number, tint = pale) =>
      concrete.along(arc, [[back, y + thick], [back + out, y + thick]].map(([r, h]): Edge => [r!, h!]), { colour: tint, step }).add(arc, [back + out, y + thick], [back + out, y], { colour: tint, step }).add(arc, [back + out, y], [back, y], { colour: tint.clone().multiplyScalar(0.5), step });
    const floors = Math.max(1, Math.round((height - sign) / 6.7));
    for (let floor = 1; floor < floors; floor++) slab(((height - sign) * floor) / floors, style === 'glass' ? 0.5 : 1.1, 0.35);
    slab(height - sign - 0.4, 1.3, 0.4, toned(trim));
    slab(height, 1.3, 0.35, toned(trim));
    slab(0, 0.6, 0.9, toned(colour, 0.6));
    const metres = degToRad(wide) * back;
    const count = Math.max(2, Math.round(metres / (style === 'glass' ? 3.8 : style === 'columns' ? 5.8 : 6.6)));
    for (let i = 0; i <= count; i++) {
      const angle = lerp(arc[0] + 0.25, arc[1] - 0.25, i / count);
      const until = height - sign - 0.4;
      if (style === 'columns') {
        // Columns that open like a Y to carry the seats.
        const half = (metres / count / back) * 28;
        const knee = placeAt(angle, back + 1.5, until * 0.5);
        painter.bar(placeAt(angle, back + 1.7), knee, 0.42, '#eceae4', 7);
        for (const side of [-1, 1]) painter.bar(knee, placeAt(angle + side * half * 0.8, back + 0.9, until), 0.32, '#eceae4', 6);
      } else if (style === 'glass') painter.box(angle, back + 0.45, 0, [0.22, until, 0.9], '#cfd6df');
      else {
        painter.box(angle, back + 0.45, 0, [1.1, until, 0.9], style === 'brick' ? colour : trim);
        painter.box(angle, back + 0.55, 0, [1.5, 1.4, 1.3], '#d8d3c8').box(angle, back + 0.55, until - 0.8, [1.5, 0.8, 1.2], '#efe9dc');
      }
    }
    // Gates with a roof of their own and light inside.
    const gates = Math.max(1, Math.round(wide / 36));
    for (let i = 0; i < gates; i++) {
      const angle = lerp(arc[0], arc[1], (i + 0.5) / gates);
      painter.box(angle, back + 2.4, 5.4, [13, 0.6, 6], trim).box(angle, back + 0.9, 0, [12, 5.4, 1.4], '#3a3f4c');
      for (const x of [-6, 6]) painter.pillar(placeAt(angle, back + 5).add(placeAt(angle + 90, x)), 5.4, 0.3, 0.3, '#e8e8ea', 8);
      for (let door = -2; door <= 2; door++) {
        const at = placeAt(angle, back + 1.7, 2.1).add(placeAt(angle + 90, door * 2.2));
        painter.add(new THREE.BoxGeometry(1.8, 3.9, 0.2).rotateY(degToRad(angle)).translate(at.x, at.y, at.z), COLOURS.isDay ? '#46586f' : '#ffd79a', COLOURS.isDay ? 0.5 : 1.5);
      }
    }
  }

  function addRoof(stand: Stand, roof: Roof) {
    const { arc } = stand;
    const { inner, outer, low, high } = roof;
    const width = arc[1] - arc[0];
    const steel = '#dfe2e7';
    const back = Math.min(outer - 1, backOf(stand) - 1.2);
    const heightAt = (radius: number) => {
      const part = THREE.MathUtils.clamp((radius - inner) / (outer - inner), 0, 1);
      return lerp(low, high, roof.kind === 'sail' ? part ** 1.8 : part);
    };
    if (roof.kind === 'tents') {
      const count = Math.max(1, Math.round(width / 13));
      const cloth = tents.get(roof.colour) ?? [];
      tents.set(roof.colour, cloth);
      for (let i = 0; i < count; i++) {
        const part: Arc = [arc[0] + (width * i) / count, arc[0] + (width * (i + 1)) / count];
        cloth.push(tent(roof, part, isLight ? 10 : 16));
        const middle = (part[0] + part[1]) / 2;
        const centre = (inner + outer) / 2;
        // A mast pushes the middle up, cables hold the corners down.
        painter.bar(placeAt(middle, centre, low - 6), placeAt(middle, centre, high + 2.5), 0.28, steel, 8);
        for (const angle of part) {
          painter.bar(placeAt(angle, back, last(stand).top), placeAt(angle, back, low + 0.6), 0.34, steel, 8);
          painter.bar(placeAt(angle, back, low - 0.4), placeAt(angle, inner, low - 0.2), 0.2, steel).bar(placeAt(middle, centre, low - 6), placeAt(angle, back, low - 3), 0.12, steel).bar(placeAt(middle, centre, low - 6), placeAt(angle, inner, low - 0.2), 0.12, steel);
        }
      }
    } else {
      const parts = roof.kind === 'flat' ? [0, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1];
      const line = parts.map((part): Edge => [lerp(inner, outer, part), heightAt(lerp(inner, outer, part))]);
      const skin = roofs.get(roof.colour) ?? new Bands();
      roofs.set(roof.colour, skin);
      const paint = toned(roof.colour, 0.78);
      const isCloth = roof.kind === 'sail';
      const bays = Math.max(1, Math.round(width / 6));
      // Cloth hangs a little between its beams.
      const lift = isCloth ? (along: number, across: number) => -0.75 * Math.sin(Math.PI * ((along * bays) % 1)) * Math.sin(Math.PI * Math.min(1, across + 0.25)) : undefined;
      const detail = isCloth ? width / bays / 4 : step;
      if (lift) {
        for (let i = 1; i < line.length; i++) skin.add(arc, [line[i - 1]![0], line[i - 1]![1] + 0.9], [line[i]![0], line[i]![1] + 0.9], { colour: paint, step: detail, lift: (along) => lift(along, 0.4) });
      } else skin.add(arc, [line[0]![0], line[0]![1] + 0.9], [line[1]![0], line[1]![1] + 0.9], { colour: paint, step });
      // The underside, and the edges all round.
      const under = paint.clone().multiplyScalar(isCloth ? 0.75 : 0.42);
      concrete.along(arc, line.toReversed(), { colour: under, step });
      concrete.add(arc, [inner, low], [inner, low + 1.5], { colour: toned(ground.facade.trim), step }).add(arc, [outer, high + 1.2], [outer, high], { colour: paint, step });
      // Beams with a zigzag of thin bars, as one sees them from the seats.
      const depth = 2.6;
      for (let i = 0; i <= bays; i++) {
        const angle = lerp(arc[0] + 0.5, arc[1] - 0.5, i / bays);
        const cells = isLight ? 5 : 7;
        const at = (cell: number, isLow: boolean) => {
          const radius = lerp(inner + 0.4, back, cell / cells);
          return placeAt(angle, radius, heightAt(radius) - (isLow ? depth * Math.min(1, 0.25 + cell / cells) : 0.15));
        };
        for (let cell = 0; cell < cells; cell++) {
          painter.bar(at(cell, true), at(cell + 1, true), 0.17, steel, 4).bar(at(cell, cell % 2 === 0), at(cell + 1, cell % 2 === 1), 0.1, steel, 3);
        }
        painter.bar(placeAt(angle, back, last(stand).top + 1), placeAt(angle, back, heightAt(back)), 0.4, steel, 8);
        painter.bar(placeAt(angle, back, lerp(last(stand).top, high, 0.35)), placeAt(angle, lerp(back, inner, 0.42), heightAt(lerp(back, inner, 0.42)) - depth), 0.2, steel, 6);
        if (!roof.hasMasts || i % 2) continue;
        const mast = placeAt(angle, outer + 1, high + 15);
        painter.bar(placeAt(angle, outer + 1, 0), mast, 0.55, '#f4f4f4', 10);
        for (const [part, up] of [[0.05, 1], [0.35, 1], [0.7, 1]] as const) painter.bar(mast, placeAt(angle, lerp(inner, outer, part), heightAt(lerp(inner, outer, part)) + up), 0.09, '#f4f4f4', 4);
      }
      for (const part of [0.3, 0.65]) {
        const radius = lerp(inner, back, part);
        concrete.add(arc, [radius, heightAt(radius) - 0.7], [radius, heightAt(radius)], { colour: toned(steel), step });
      }
    }
    // A row of lamps under the edge: the main lights where there are no towers.
    const every = roof.hasLamps ? 1.3 : 3;
    for (let angle = arc[0] + 1; angle < arc[1]; angle += every) painter.box(angle, inner + 0.5, low - 0.55, [roof.hasLamps ? 1.9 : 0.9, 0.5, 0.5], '#fffbe8', COLOURS.isDay ? 1 : roof.hasLamps ? 9 : 4);
    if (!roof.hasLamps) return;
    for (let angle = arc[0] + 1; angle < arc[1]; angle += 5.2) lampPlaces.push(...placeAt(angle, inner - 0.6, low - 0.5));
    for (let angle = arc[0] + 15; angle < arc[1]; angle += 30) mistPlaces.push(placeAt(angle, inner - 4, low - 3));
    lit.add(arc, [inner - 0.05, low], [inner - 0.05, low + 0.35], { colour: shining('#fff4d8', COLOURS.isDay ? 1 : 5), step });
  }

  const heads: { place: THREE.Vector3; angle: number }[] = [];
  if (ground.towers) {
    const { at, radius, height, style, colour } = ground.towers;
    for (const angle of at) {
      tower(painter, angle, radius, height, style, colour);
      const place = placeAt(angle, radius - 2.4, height + 3);
      lampPlaces.push(...place);
      mistPlaces.push(place);
      heads.push({ place, angle });
    }
  }
  group.add(...painter.meshes());
  group.add(concrete.mesh(matter({}, 0.5)), grass.mesh(matter({ roughness: 1 }, 0.9)), pans.mesh(matter({ roughness: 0.5 }, 0.1)));
  const seat = seatBack().clone();
  seat.repeat.set(2, 1 / 0.54);
  const back = backs.mesh(new THREE.MeshStandardMaterial({ map: seat, vertexColors: true, alphaTest: 0.5, roughness: 0.45, side: THREE.DoubleSide }));
  back.castShadow = false;
  group.add(back);
  const pane = glass.mesh(new THREE.MeshLambertMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  pane.castShadow = false;
  group.add(pane, lounges.mesh(loungeMaterial()), lit.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
  const stripes = matter({}, 0.2);
  const cube = tinted(new THREE.BoxGeometry(1, 1, 1), '#ffffff');
  if (stairs.length) group.add(many(cube, stripes, stairs, stairs.map((_, i) => toned(i % 2 ? '#b8b9bd' : '#d8d3b4', 0.7))));
  if (posts.length) group.add(many(cube.clone().translate(0, 0.5, 0), stripes, posts, posts.map(() => toned('#d9dbe0'))));
  if (tunnels.length) group.add(many(tunnelShape(), matter({}, 0.3), tunnels));
  for (const [colour, skin] of roofs) group.add(skin.mesh(roofMaterial(colour), true));
  for (const [colour, pieces] of tents) {
    group.add(solid(new THREE.Mesh(mergeGeometries(pieces), clothMaterial(colour))));
    pieces.forEach((piece) => piece.dispose());
  }
  for (const sign of roofSigns(ground)) group.add(sign);

  const lamps = new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(150,140,255,0)'), size: 13, opacity: COLOURS.isDay ? 0.12 : 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lampPlaces, 3)), lamps));
  if (!COLOURS.isDay) {
    // Mist in the light of each group of lamps.
    const mist = new THREE.SpriteMaterial({ map: spot('rgba(180,170,255,.2)', 'rgba(90,60,220,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const place of mistPlaces) {
      const sprite = new THREE.Sprite(mist);
      sprite.position.copy(place);
      sprite.scale.set(ground.towers ? 52 : 66, ground.towers ? 40 : 40, 1);
      group.add(sprite);
    }
    if (heads.length) group.add(beams(heads));
  }
  return { group, lamps };
}

/** Light that one can see on its way down to the pitch. */
function beams(heads: { place: THREE.Vector3; angle: number }[]): THREE.InstancedMesh {
  const shape = new THREE.CylinderGeometry(4.5, 26, 1, 20, 1, true).translate(0, -0.5, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying float along; varying float edge; void main() {
      along = -position.y;
      vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vec3 n = normalize(mat3(modelViewMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z));
      edge = abs(dot(n, normalize(view.xyz)));
      gl_Position = projectionMatrix * view;
    }`,
    fragmentShader: `varying float along; varying float edge; void main() {
      // Some phones overshoot at the rim, and a power of less than nothing leaves black dots.
      float strength = pow(clamp(1.0 - along, 0.0, 1.0), 2.2) * edge * edge * 0.045;
      gl_FragColor = vec4(vec3(0.72, 0.74, 1.0) * strength, 1.0);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.InstancedMesh(shape, material, heads.length);
  heads.forEach(({ place, angle }, i) => {
    const way = placeAt(angle, -14).sub(place);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), way.clone().normalize());
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(place, turn, new THREE.Vector3(1, way.length() * 0.92, 1)));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/** The mouth of a tunnel, with walls beside it and the dark inside. */
function tunnelShape(): THREE.BufferGeometry {
  const painter = new Painter();
  const box = (x: number, y: number, z: number, size: [number, number, number], colour: string) => painter.add(new THREE.BoxGeometry(...size).translate(x, y, z), colour);
  for (const x of [-1.75, 1.75]) box(x, 1.4, 0, [0.3, 3.4, 4], '#d2d3d6');
  box(0, 2.95, 1.2, [3.8, 0.3, 1.8], '#d2d3d6');
  box(0, 0.1, 0, [3.3, 0.3, 4], '#8b8d93');
  box(0, 1.5, 1.7, [3.3, 2.8, 0.2], '#0c0d12');
  const [mesh] = painter.meshes();
  return mesh!.geometry;
}

/** Guests behind glass, in warm light. */
function loungeMaterial(): THREE.Material {
  const [canvas, ctx] = canvasOf(1024, 64);
  for (let i = 0; i < 16; i++) {
    const warm = ctx.createLinearGradient(0, 0, 0, 64);
    warm.addColorStop(0, i % 5 === 3 ? '#8fb2d8' : '#ffd9a0');
    warm.addColorStop(1, i % 5 === 3 ? '#2b3b56' : '#7a4a26');
    ctx.fillStyle = warm;
    ctx.fillRect(i * 64, 0, 64, 64);
    ctx.fillStyle = 'rgba(20,16,26,.82)';
    for (let person = 0; person < 3; person++) {
      const x = i * 64 + 8 + person * 18 + Math.random() * 8;
      const y = 28 + Math.random() * 8;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, 7);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(x - 7, y + 5, 14, 40, 5);
      ctx.fill();
    }
    ctx.fillStyle = '#e8eaee';
    ctx.fillRect(i * 64 - 2, 0, 4, 64);
  }
  const texture = textureOf(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(1 / 48, 1 / 3.4);
  return new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: COLOURS.isDay ? 0.12 : 0.75, roughness: 0.42, vertexColors: true });
}

function roofMaterial(colour: string): THREE.Material {
  const { b, r } = new THREE.Color(colour);
  // Dark blue roofs are solar panels, white ones cloth or painted steel.
  const isSolar = b > r * 2.5;
  const normalMap = ridges().clone();
  normalMap.repeat.set(1 / 2.2, 1 / 2.2);
  return matter({ normalMap, normalScale: new THREE.Vector2(0.7, 0.2), roughness: isSolar ? 0.22 : 0.72, metalness: isSolar ? 0.5 : 0.05, side: THREE.DoubleSide }, 0.22);
}

function clothMaterial(colour: string): THREE.Material {
  // Light shines through a little.
  return new THREE.MeshStandardMaterial({ color: toned(colour, 0.7), roughness: 0.92, side: THREE.DoubleSide, emissive: colour, emissiveIntensity: 0.05 });
}

/** The name of the ground on its roof, for those who look from above. */
function roofSigns(ground: Ground): THREE.Mesh[] {
  const texture = signTexture(ground.sign, null, '#ffffff');
  const made: THREE.Mesh[] = [];
  for (const { arc, roof } of ground.stands) {
    if (!roof || roof.kind !== 'flat') continue;
    const [inner, outer] = [lerp(roof.inner, roof.outer, 0.24), lerp(roof.inner, roof.outer, 0.76)];
    const middle = (inner + outer) / 2;
    const high = outer - inner;
    const long = THREE.MathUtils.radToDeg((high * 8) / middle);
    const count = Math.floor((arc[1] - arc[0]) / (long * 1.15));
    const part = Math.min(1, ((arc[1] - arc[0]) * 0.9) / long);
    for (let i = 0; i < Math.max(1, count); i++) {
      const centre = lerp(arc[0], arc[1], (i + 0.5) / Math.max(1, count));
      const half = (long * part) / 2;
      const [low, top] = [outer, inner].map((r) => lerp(roof.low, roof.high, (r - roof.inner) / (roof.outer - roof.inner)) + 1.05) as [number, number];
      const shift = (high * (1 - part)) / 2;
      const mesh = new Bands().add([centre - half, centre + half], [inner + shift, top], [outer - shift, low], { colour: new THREE.Color(isPale(roof.colour) ? '#26324f' : '#f4f6fa'), step: 2 }).mesh(new THREE.MeshStandardMaterial({ map: texture, transparent: true, vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
      // Read from outside the stadium, where the far edge is the bottom.
      const uv = mesh.geometry.getAttribute('uv');
      const columns = uv.count / 2;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, Math.floor(j / 2) / (columns - 1), 1 - (j % 2));
      mesh.castShadow = false;
      made.push(mesh);
    }
  }
  return made;
}

const isPale = (hex: string) => {
  const { r, g, b } = new THREE.Color(hex);
  return r * 0.3 + g * 0.59 + b * 0.11 > 0.3;
};

/** Words in one line, eight times as wide as high. */
function signTexture(words: string, background: string | null, ink: string): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(1024, 128);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1024, 128);
  }
  ctx.fillStyle = ink;
  ctx.font = `800 92px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(words, 512, 70, 960);
  return textureOf(canvas);
}

/** A cone of cloth over one part of a stand: four corners held down, the middle pulled up. */
function tent({ inner, outer, low, high }: Roof, [from, to]: Arc, detail: number): THREE.BufferGeometry {
  const places: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i <= detail; i++) {
    for (let j = 0; j <= detail; j++) {
      const [u, v] = [i / detail, j / detail];
      const [x, y] = [Math.abs(u - 0.5) * 2, Math.abs(v - 0.5) * 2];
      const away = Math.min(1, Math.hypot(x, y) * (1 - 0.22 * Math.min(x, y)));
      const edge = Math.max(x, y);
      // Between two corners the hem curves up.
      const hem = edge ** 6 * Math.cos((Math.min(x, y) * Math.PI) / 2) * 1.7;
      places.push(...placeAt(lerp(from, to, u), lerp(inner, outer, v) + (v < 0.5 ? 1 : -1) * edge ** 6 * Math.cos((x * Math.PI) / 2) * 1.2, low + (high - low) * (1 - away) ** 1.9 + hem));
      if (i === detail || j === detail) continue;
      const a = i * (detail + 1) + j;
      faces.push(a, a + 1, a + detail + 1, a + detail + 1, a + 1, a + detail + 2);
    }
  }
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** One floodlight tower. */
function tower(painter: Painter, angle: number, radius: number, height: number, style: 'mast' | 'lattice' | 'crown', steel = '#c9ced8') {
  const foot = placeAt(angle, radius);
  const [wide, tall] = style === 'crown' ? [15, 13] : style === 'lattice' ? [12, 9] : [10, 7];
  painter.box(angle, radius, 0, [style === 'lattice' ? 9 : 6, 1.2, style === 'lattice' ? 9 : 6], CONCRETE);
  if (style === 'lattice') {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    const corner = (i: number, part: number) => {
      const [x, z] = corners[i % 4]!;
      const spread = lerp(3.4, 1.1, part);
      return new THREE.Vector3(foot.x + x * spread, part * height, foot.z + z * spread);
    };
    const floors = 11;
    for (let i = 0; i < 4; i++) {
      painter.bar(corner(i, 0), corner(i, 1), 0.3, steel, 6);
      for (let floor = 0; floor < floors; floor++) {
        painter.bar(corner(i, floor / floors), corner(i + 1, (floor + 1) / floors), 0.13, steel, 4).bar(corner(i + 1, floor / floors), corner(i, (floor + 1) / floors), 0.13, steel, 4);
        painter.bar(corner(i, floor / floors), corner(i + 1, floor / floors), 0.13, steel, 4);
      }
    }
  } else {
    const [thick, thin] = style === 'crown' ? [2.6, 1.6] : [1.4, 0.75];
    painter.pillar(foot, height, thick, thin, steel, 16);
    for (const part of [0.33, 0.66]) painter.pillar(foot.clone().setY(height * part), 0.5, lerp(thick, thin, part) + 0.18, lerp(thick, thin, part) + 0.18, steel, 16);
    // A ladder up the back.
    for (const side of [-0.35, 0.35]) painter.bar(placeAt(angle, radius + thick + 0.2, 1).add(placeAt(angle + 90, side)), placeAt(angle, radius + thin + 0.2, height).add(placeAt(angle + 90, side)), 0.06, '#8b93a1', 3);
  }
  // The head leans towards the pitch.
  const turn = new THREE.Matrix4().makeTranslation(...placeAt(angle, radius - 1.6, height + tall / 2 - 1).toArray()).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(degToRad(22), degToRad(angle + 180), 0, 'YXZ')));
  const [columns, rows] = style === 'crown' ? [8, 7] : [7, 5];
  for (let j = 0; j <= rows; j++) painter.add(new THREE.BoxGeometry(wide, 0.18, 0.5).translate(0, (j / rows - 0.5) * tall, 0).applyMatrix4(turn), '#6d7585');
  for (let i = 0; i <= columns; i += columns) painter.add(new THREE.BoxGeometry(0.25, tall, 0.5).translate((i / columns - 0.5) * wide, 0, 0).applyMatrix4(turn), '#6d7585');
  painter.add(new THREE.BoxGeometry(wide, tall, 0.12).translate(0, 0, -0.45).applyMatrix4(turn), '#464d5c');
  painter.add(new THREE.BoxGeometry(wide + 1.6, 0.2, 2.6).translate(0, -tall / 2 - 0.5, 0.4).applyMatrix4(turn), '#6d7585');
  const size = Math.min(wide / columns, tall / rows) * 0.42;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const [x, y] = [((i + 0.5) / columns - 0.5) * wide, ((j + 0.5) / rows - 0.5) * tall];
      painter.add(new THREE.CylinderGeometry(size, size * 0.6, 0.6, 10, 1, true).rotateX(Math.PI / 2).translate(x, y, 0.05).applyMatrix4(turn), '#aab1bd');
      painter.add(new THREE.CircleGeometry(size * 0.92, 10).translate(x, y, 0.25).applyMatrix4(turn), '#fffcf0', COLOURS.isDay ? 1.05 : 11);
    }
  }
}

const WALL_SCALE = 11;
/** One picture of the wall goes this far along it, in metres. */
const WALL_LENGTH = 2048 / WALL_SCALE;
const signHeight = (height: number) => Math.min(6.4, height * 0.3);

/** The outer walls, one picture for each height. */
function facades({ facade, sign }: Ground) {
  const known = new Map<number, THREE.MeshStandardMaterial>();
  const material = (height: number) => {
    const found = known.get(height);
    if (found) return found;
    const maps = facadePictures(facade, sign, height).map((canvas, i) => {
      const texture = textureOf(canvas);
      if (i === 2) texture.colorSpace = THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      return texture;
    });
    const made = matter({ map: maps[0]!, emissiveMap: maps[1]!, emissive: '#ffffff', emissiveIntensity: COLOURS.isDay ? 0 : 1.15, roughnessMap: maps[2]!, roughness: 1, metalness: facade.style === 'glass' ? 0.25 : 0 }, 0.25);
    known.set(height, made);
    return made;
  };
  return {
    build(arc: Arc, radius: number, height: number, step: number): THREE.Mesh {
      const mesh = new Bands().add(arc, [radius, height], [radius, 0], { colour: new THREE.Color('#ffffff'), step }).mesh(material(height));
      // Whole or half pictures only, so that no word is cut.
      const times = Math.max(1, Math.round((degToRad(arc[1] - arc[0]) * radius * 2) / WALL_LENGTH)) / 2;
      const uv = mesh.geometry.getAttribute('uv');
      const columns = uv.count / 2 - 1;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.floor(i / 2) / columns) * times, 1 - (i % 2));
      return mesh;
    },
  };
}

/** What the wall looks like, where it shines, and how rough it is. */
function facadePictures({ colour, trim, style }: Facade, sign: string, height: number): HTMLCanvasElement[] {
  const tall = Math.round(height * WALL_SCALE);
  const [[canvas, ctx], [glowing, glow], [roughness, rough]] = [canvasOf(2048, tall), canvasOf(2048, tall), canvasOf(1024, Math.ceil(tall / 2))];
  const css = (hex: string, share: number) => `#${toned(hex, share).getHexString()}`;
  ctx.fillStyle = css(colour, 0.9);
  ctx.fillRect(0, 0, 2048, tall);
  if (style === 'brick') {
    ctx.globalCompositeOperation = 'multiply';
    const pattern = ctx.createPattern(bricks().image as HTMLCanvasElement, 'repeat')!;
    pattern.setTransform(new DOMMatrix().scale(0.32));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, 2048, tall);
    ctx.globalCompositeOperation = 'source-over';
  }
  rough.scale(0.5, 0.5);
  rough.fillStyle = '#ffd800';
  rough.fillRect(0, 0, 2048, tall);
  glow.fillStyle = '#000000';
  glow.fillRect(0, 0, 2048, tall);
  // Lamps in the ground shine up the wall.
  for (let x = 32; x < 2048; x += 64) {
    const wash = glow.createRadialGradient(x, tall, 4, x, tall, tall * 0.62);
    wash.addColorStop(0, 'rgba(255,190,120,.34)');
    wash.addColorStop(1, 'rgba(255,170,100,0)');
    glow.fillStyle = wash;
    glow.fillRect(0, 0, 2048, tall);
  }
  const band = signHeight(height) * WALL_SCALE;
  const floors = Math.max(1, Math.round((height - signHeight(height)) / 6.7));
  const floorHeight = (tall - band) / floors;
  const bays = style === 'arches' ? 28 : style === 'glass' ? 96 : style === 'columns' ? 64 : 42;
  const bay = 2048 / bays;
  for (let floor = 0; floor < floors; floor++) {
    const y = band + floor * floorHeight + (style === 'glass' ? 5 : 12);
    for (let i = 0; i < bays; i++) {
      const inset = style === 'glass' ? 0.05 : style === 'columns' ? 0.08 : 0.22;
      const [x, width, high] = [i * bay + bay * inset, bay * (1 - inset * 2), floorHeight - (style === 'glass' ? 10 : style === 'brick' ? 34 : 24)];
      const outline = (to: CanvasRenderingContext2D) => {
        to.beginPath();
        if (style === 'arches') {
          to.arc(x + width / 2, y + width / 2, width / 2, Math.PI, 0);
          to.lineTo(x + width, y + high);
          to.lineTo(x, y + high);
        } else to.rect(x, y, width, high);
        to.fill();
      };
      if (style !== 'glass' && style !== 'columns') {
        ctx.fillStyle = css(trim, 0.9);
        ctx.fillRect(x - 4, y + high, width + 8, 5);
      }
      const pane = ctx.createLinearGradient(0, y, 0, y + high);
      const isOpen = style === 'columns';
      pane.addColorStop(0, isOpen ? '#23252c' : '#2c3d52');
      pane.addColorStop(1, isOpen ? '#4b4d55' : '#6f8aa3');
      ctx.fillStyle = pane;
      outline(ctx);
      rough.fillStyle = isOpen ? '#ffe000' : '#ff2000';
      outline(rough);
      const pick = (i * 7 + floor * 11 + ((i * i) % 5)) % 9;
      glow.fillStyle = pick < 4 ? '#e8ac62' : pick < 6 ? '#8a5c30' : '#141820';
      outline(glow);
      // Frames inside the window.
      ctx.fillStyle = 'rgba(230,236,244,.55)';
      glow.fillStyle = '#000000';
      for (const to of isOpen ? [] : [ctx, glow]) {
        to.fillRect(x + width / 2 - 1, y, 2, high);
        to.fillRect(x, y + high * 0.45, width, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.fillRect(x, y, width, 5);
    }
  }
  const fall = ctx.createLinearGradient(0, band, 0, tall);
  fall.addColorStop(0, 'rgba(10,14,30,.3)');
  fall.addColorStop(0.12, 'rgba(10,14,30,0)');
  fall.addColorStop(0.85, 'rgba(10,14,30,0)');
  fall.addColorStop(1, 'rgba(10,14,30,.35)');
  ctx.fillStyle = fall;
  ctx.fillRect(0, band, 2048, tall - band);
  ctx.fillStyle = css(trim, 0.92);
  ctx.fillRect(0, 0, 2048, band);
  const ink = isPale(trim) ? '#131833' : '#ffffff';
  for (const to of [ctx, glow]) {
    to.textAlign = 'center';
    to.textBaseline = 'middle';
    to.font = `800 ${band * 0.72}px ${FONT}`;
    to.fillStyle = to === glow ? '#fff2dc' : ink;
    [sign, 'KRIKBUZZ LIVE'].forEach((word, i) => to.fillText(word, 512 + i * 1024, band * 0.54, 940));
  }
  return [canvas, glowing, roughness];
}

/** How high a camera has to be, at a place, to stay out of the stands, the roofs and the city. */
export function clearanceOf(ground: Ground): (degrees: number, radius: number) => number {
  const city = ground.city.height * 55 + 6;
  const near = (degrees: number, [from, to]: Arc) => {
    const middle = (from + to) / 2;
    const away = Math.abs(((((degrees - middle) % 360) + 540) % 360) - 180);
    return away < (to - from) / 2 + 9;
  };
  return (degrees, radius) => {
    let [front, back, top] = [101, 101, 5];
    for (const stand of ground.stands) {
      if (!near(degrees, stand.arc)) continue;
      front = Math.min(front, stand.roof?.inner ?? 101);
      back = Math.max(back, backOf(stand), stand.roof?.outer ?? 0);
      top = Math.max(top, last(stand).top + 3, (stand.roof?.high ?? 0) + (stand.roof?.hasMasts ? 16 : 3));
    }
    front = Math.max(front, 84);
    const line = [[0, 1.6], [70, 1.6], [78, Math.min(8, top)], [front - 4, Math.min(22, top)], [front + 4, top + 8], [back + 8, top + 8], [back + 26, 7], [Math.max(184, back + 27), 7], [220, city], [2000, city]] as const;
    const next = line.findIndex(([at]) => at > radius);
    const [from, to] = [line[next - 1]!, line[next]!];
    return lerp(from[1], to[1], (radius - from[0]) / (to[0] - from[0]));
  };
}
