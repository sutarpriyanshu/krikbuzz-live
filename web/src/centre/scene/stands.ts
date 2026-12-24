import * as THREE from 'three';
import { canvasOf, FONT, spot, textureOf } from './canvas';
import type { Arc, Facade, Ground, Roof, Stand, Tier } from './grounds';
import { Painter, placeAt, toned } from './painter';
import { COLOURS } from './palette';

/** The stands of a real ground, with their roofs, walls and floodlights. */

const { degToRad, lerp } = THREE.MathUtils;
/** The aisles are where the blocks meet. */
export const BLOCKS = 28;
/** The front of the upper tier, where the ribbon of lights runs. */
const RIBBON_TIER = 99;

const last = (stand: Stand): Tier => stand.tiers.at(-1)!;
const backOf = (stand: Stand) => last(stand).outer + 3;
const steps = ([from, to]: Arc) => Math.max(4, Math.ceil((to - from) / 4));
const lathe = (points: [number, number][], arc: Arc) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), steps(arc), degToRad(arc[0]), degToRad(arc[1] - arc[0]));

/** Repeats a picture that belongs all the way round, for a part of the ring. */
function spread(shape: THREE.BufferGeometry, times: number): THREE.BufferGeometry {
  const uv = shape.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * times);
  return shape;
}

/** The places where the ribbon of lights can hang. */
export const ribbonArcs = (ground: Ground): Arc[] => ground.stands.filter(({ tiers }) => tiers[1]?.inner === RIBBON_TIER).map(({ arc }) => arc);

/** The concrete, from the front row to the back wall. */
function profileOf({ tiers }: Stand): [number, number][] {
  const points: [number, number][] = [[tiers[0]!.inner - 1, 0]];
  tiers.forEach((tier, i) => {
    points.push([tier.inner - 1, tier.bottom - 0.6], [tier.outer, tier.top]);
    const next = tiers[i + 1];
    if (next) points.push([tier.outer + 0.8, tier.top + 1], [Math.min(tier.outer + 0.8, next.inner), next.bottom - 1]);
  });
  const { outer, top } = tiers.at(-1)!;
  points.push([outer + 1, top + 1.5], [outer + 3, top + 1.5]);
  return points;
}

/** Closes a stand at one of its ends. */
function endWall(stand: Stand, degrees: number): THREE.BufferGeometry {
  const profile = [...profileOf(stand), [backOf(stand), 0] as [number, number]];
  const shape = new THREE.ShapeGeometry(new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y))));
  return shape.rotateY(degToRad(degrees - 90));
}

export function buildStands(ground: Ground, isLight: boolean) {
  const group = new THREE.Group();
  const lampPlaces: number[] = [];
  const mistPlaces: THREE.Vector3[] = [];
  const beams: number[] = [];
  const painter = new Painter();
  const walls = facades(ground);
  const roofs = new Map<string, THREE.MeshBasicMaterial>();

  for (const stand of ground.stands) {
    const { arc, roof } = stand;
    const isGrass = stand.tiers[0]!.isGrass;
    const colour = new THREE.Color(COLOURS.stand).lerp(toned(stand.seats, 0.2), isGrass ? 0.95 : COLOURS.isDay ? 0.85 : 0.38);
    const material = new THREE.MeshLambertMaterial({ color: colour, emissive: COLOURS.isDay ? colour.clone().multiplyScalar(0.12) : new THREE.Color(COLOURS.standGlow), side: THREE.DoubleSide, flatShading: true });
    group.add(new THREE.Mesh(lathe(profileOf(stand), arc), material));
    if (arc[1] - arc[0] < 360) for (const end of arc) painter.add(endWall(stand, end), isGrass ? stand.seats : ground.facade.colour);
    const height = last(stand).top + 1.5;
    if (isGrass) group.add(new THREE.Mesh(lathe([[backOf(stand), height], [backOf(stand) + 9, 0]], arc), material));
    else {
      const wall = new THREE.CylinderGeometry(backOf(stand), backOf(stand), height, steps(arc), 1, true, degToRad(arc[0]), degToRad(arc[1] - arc[0]));
      const face = new THREE.Mesh(spread(wall, walls.around(arc, backOf(stand))), walls.material(height));
      face.position.y = height / 2;
      group.add(face);
    }
    if (roof) addRoof(stand, roof);
  }

  function addRoof(stand: Stand, roof: Roof) {
    const { arc } = stand;
    const { inner, outer, low, high } = roof;
    const width = arc[1] - arc[0];
    if (roof.kind === 'tents') {
      const count = Math.max(1, Math.round(width / 13));
      for (let i = 0; i < count; i++) painter.add(tent(roof, [arc[0] + (width * i) / count, arc[0] + (width * (i + 1)) / count]), roof.colour);
    } else {
      const line: [number, number][] =
        roof.kind === 'flat' ? [[inner, low], [outer, high]] : [0, 0.25, 0.5, 0.75, 1].map((part) => [lerp(inner, outer, part), lerp(low, high, part ** 1.8)]);
      const below = new THREE.MeshLambertMaterial({ color: toned(roof.colour, 0.5), emissive: toned(roof.colour, 0.6).multiplyScalar(COLOURS.isDay ? 0.55 : 0.3), side: THREE.FrontSide });
      // Paint faces up, so the profile runs from the outside in.
      const top = roofs.get(roof.colour) ?? new THREE.MeshBasicMaterial({ map: roofTexture(roof.colour, ground.sign) });
      roofs.set(roof.colour, top);
      const shape = lathe(line, arc);
      const above = lathe(line.map(([x, y]): [number, number] => [x, y + 0.7]).reverse(), arc);
      group.add(new THREE.Mesh(shape, below), new THREE.Mesh(spread(above, Math.max(1, Math.round((width / 360) * 6)) / 2), top));
    }
    const back = backOf(stand) - 1.5;
    const count = Math.max(2, Math.round(width / 10));
    for (let i = 0; i <= count; i++) {
      const angle = lerp(arc[0] + 0.6, arc[1] - 0.6, i / count);
      const [foot, head] = [placeAt(angle, back, last(stand).top), placeAt(angle, Math.min(outer, back + 2), high)];
      beams.push(...foot, ...head);
      if (roof.kind !== 'tents') beams.push(...placeAt(angle, inner, low - 0.2), ...placeAt(angle, outer, high - 0.2));
      if (!roof.hasMasts || i % 2) continue;
      const mast = placeAt(angle, outer + 1, high + 15);
      painter.bar(placeAt(angle, outer + 1, 0), mast, 0.5, '#f4f4f4');
      beams.push(...mast, ...placeAt(angle, inner + 3, low + 1), ...mast, ...placeAt(angle, lerp(inner, outer, 0.5), lerp(low, high, 0.3) + 1));
    }
    if (!roof.hasLamps) return;
    for (let angle = arc[0] + 1; angle < arc[1]; angle += isLight ? 3.6 : 2.6) lampPlaces.push(...placeAt(angle, inner - 0.6, low - 0.5));
    for (let angle = arc[0] + 15; angle < arc[1]; angle += 30) mistPlaces.push(placeAt(angle, inner - 4, low - 3));
    const edge = Array.from({ length: steps(arc) + 1 }, (_, i) => placeAt(lerp(arc[0], arc[1], i / steps(arc)), inner, low));
    painter.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), steps(arc) * 2, 0.4, 5), '#fff4d8', true);
  }

  if (ground.towers) {
    const { at, radius, height, style, colour } = ground.towers;
    for (const angle of at) {
      const head = tower(painter, angle, radius, height, style, colour);
      lampPlaces.push(...head.flatMap((place) => [...place]));
      mistPlaces.push(placeAt(angle, radius - 4, height));
    }
  }
  const solid = painter.mesh();
  if (solid) group.add(solid);
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beams, 3)), new THREE.LineBasicMaterial({ color: COLOURS.isDay ? '#8a93a8' : COLOURS.beam })));
  group.add(stairs(ground));

  const lamps = new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(150,130,255,0)'), size: 13, opacity: COLOURS.isDay ? 0.25 : 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lampPlaces, 3)), lamps));
  if (!COLOURS.isDay) {
    // Mist in the light of each group of lamps.
    const mist = new THREE.SpriteMaterial({ map: spot('rgba(170,150,255,.3)', 'rgba(90,50,220,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const place of mistPlaces) {
      const sprite = new THREE.Sprite(mist);
      sprite.position.copy(place);
      sprite.scale.set(ground.towers ? 58 : 78, ground.towers ? 44 : 52, 1);
      group.add(sprite);
    }
  }
  return { group, lamps };
}

/** A cone of cloth over one part of a stand: four corners held down, the middle pulled up. */
function tent({ inner, outer, low, high }: Roof, [from, to]: Arc): THREE.BufferGeometry {
  const across = 6;
  const along = 6;
  const at = (u: number, v: number) => {
    const away = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    return placeAt(lerp(from, to, u), lerp(inner, outer, v), low + (high - low) * (1 - away) ** 1.7 + (away === 1 ? -Math.sin(Math.PI * (Math.abs(u - 0.5) > Math.abs(v - 0.5) ? v : u)) * -1.6 : 0));
  };
  const places: number[] = [];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < along; j++) {
      const [a, b, c, d] = [at(i / across, j / along), at((i + 1) / across, j / along), at(i / across, (j + 1) / along), at((i + 1) / across, (j + 1) / along)];
      places.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
}

/** One floodlight tower. Gives the places of its lamps. */
function tower(painter: Painter, angle: number, radius: number, height: number, style: 'mast' | 'lattice' | 'crown', steel = '#c9ced8'): THREE.Vector3[] {
  const foot = placeAt(angle, radius);
  const [wide, tall] = style === 'crown' ? [15, 13] : style === 'lattice' ? [12, 9] : [10, 7];
  if (style === 'lattice') {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    const corner = (i: number, part: number) => {
      const [x, z] = corners[i % 4]!;
      const spread = lerp(3.4, 1.1, part);
      return new THREE.Vector3(foot.x + x * spread, part * height, foot.z + z * spread);
    };
    for (let i = 0; i < 4; i++) {
      painter.bar(corner(i, 0), corner(i, 1), 0.32, steel);
      for (let floor = 0; floor < 7; floor++) painter.bar(corner(i, floor / 7), corner(i + 1, (floor + 1) / 7), 0.18, steel);
    }
  } else painter.pillar(foot, height, style === 'crown' ? 2.6 : 1.5, style === 'crown' ? 1.6 : 0.7, steel);
  // The head leans towards the pitch.
  const turn = new THREE.Matrix4().makeTranslation(...placeAt(angle, radius - 1.6, height + tall / 2 - 1).toArray()).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(degToRad(-22), degToRad(angle + 180), 0, 'YXZ')).multiply(new THREE.Matrix4().makeRotationX(degToRad(44))));
  painter.add(new THREE.BoxGeometry(wide, tall, 0.7).applyMatrix4(turn), '#5a6172');
  const lamps: THREE.Vector3[] = [];
  const [columns, rows] = [5, 3];
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const place = new THREE.Vector3(((i + 0.5) / columns - 0.5) * wide, ((j + 0.5) / rows - 0.5) * tall, 0.5);
      painter.add(new THREE.BoxGeometry(wide / columns - 0.5, tall / rows - 0.6, 0.3).translate(...place.toArray()).applyMatrix4(turn), '#fffbea', true);
      if ((i + j) % 2 === 0) lamps.push(place.setZ(1).applyMatrix4(turn));
    }
  }
  return lamps;
}

/** Lit stairs between the blocks. */
function stairs(ground: Ground): THREE.InstancedMesh {
  const helper = new THREE.Object3D();
  const places: THREE.Matrix4[] = [];
  for (const { arc, tiers } of ground.stands) {
    for (const tier of tiers) {
      if (tier.isGrass) continue;
      const [run, rise] = [tier.outer - tier.inner, tier.top - tier.bottom];
      for (let block = Math.ceil((arc[0] / 360) * BLOCKS); block * (360 / BLOCKS) < arc[1]; block++) {
        const angle = (block / BLOCKS) * 360;
        helper.position.copy(placeAt(angle, (tier.inner + tier.outer) / 2, (tier.bottom + tier.top) / 2 + 0.2));
        helper.rotation.set(-Math.atan2(rise, run), degToRad(angle), 0, 'YXZ');
        helper.scale.set(1, 1, Math.hypot(run, rise));
        helper.updateMatrix();
        places.push(helper.matrix.clone());
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.1, 1), new THREE.MeshBasicMaterial({ color: COLOURS.stairs }), places.length);
  places.forEach((place, i) => mesh.setMatrixAt(i, place));
  return mesh;
}

const WALL_SCALE = 11;
/** One picture of the wall goes this far along it, in metres. */
const WALL_LENGTH = 2048 / WALL_SCALE;

/** Pictures of the outer wall, one for each height. */
function facades({ facade, sign }: Ground) {
  const known = new Map<number, THREE.MeshBasicMaterial>();
  return {
    /** Whole or half pictures only, so that no word is cut. */
    around: ([from, to]: Arc, radius: number) => Math.max(1, Math.round((degToRad(to - from) * radius * 2) / WALL_LENGTH)) / 2,
    material(height: number) {
      const found = known.get(height);
      if (found) return found;
      const texture = textureOf(facadePicture(facade, sign, height));
      texture.wrapS = THREE.RepeatWrapping;
      const material = new THREE.MeshBasicMaterial({ map: texture });
      known.set(height, material);
      return material;
    },
  };
}

function facadePicture({ colour, trim, style }: Facade, sign: string, height: number): HTMLCanvasElement {
  const tall = Math.round(height * WALL_SCALE);
  const [canvas, ctx] = canvasOf(2048, tall);
  const css = (hex: string, night: number) => `#${toned(hex, night).getHexString()}`;
  const fade = ctx.createLinearGradient(0, 0, 0, tall);
  fade.addColorStop(0, css(colour, 0.5));
  fade.addColorStop(1, css(colour, 0.72));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 2048, tall);
  const lit = COLOURS.isDay ? 'rgba(70,90,130,.45)' : 'rgba(255,222,160,.9)';
  const dim = COLOURS.isDay ? 'rgba(90,110,150,.3)' : 'rgba(255,205,140,.28)';
  const band = Math.min(96, tall * 0.34);
  const floors = Math.max(1, Math.floor((tall - band - 60) / 74));
  const floorHeight = (tall - band - 56) / floors;
  const bays = style === 'arches' ? 32 : style === 'glass' ? 64 : 48;
  const bay = 2048 / bays;
  for (let floor = 0; floor < floors; floor++) {
    const y = band + 14 + floor * floorHeight;
    for (let i = 0; i < bays; i++) {
      ctx.fillStyle = (i * 7 + floor * 11) % 5 < 2 ? lit : dim;
      const [x, width, high] = [i * bay + bay * 0.2, bay * 0.6, floorHeight - 20];
      if (style === 'arches') {
        ctx.beginPath();
        ctx.arc(x + width / 2, y + width / 2, width / 2, Math.PI, 0);
        ctx.lineTo(x + width, y + high);
        ctx.lineTo(x, y + high);
        ctx.fill();
      } else ctx.fillRect(x, y, width, style === 'brick' ? high * 0.7 : high);
    }
    ctx.fillStyle = css(trim, 0.35);
    if (style !== 'glass') ctx.fillRect(0, y + floorHeight - 14, 2048, 5);
  }
  if (style === 'columns') {
    // Columns that open like a Y to carry the seats.
    ctx.strokeStyle = css('#ffffff', 0.45);
    ctx.lineWidth = 9;
    for (let x = 32; x < 2048; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, tall);
      ctx.lineTo(x, lerp(band, tall, 0.55));
      ctx.lineTo(x - 26, band);
      ctx.moveTo(x, lerp(band, tall, 0.55));
      ctx.lineTo(x + 26, band);
      ctx.stroke();
    }
  }
  if (style === 'brick') {
    ctx.fillStyle = 'rgba(60,20,10,.12)';
    for (let y = 0; y < tall; y += 9) ctx.fillRect(0, y, 2048, 2);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = COLOURS.isDay ? '#5d6a8c' : '#ffe9b8';
    ctx.fillRect(i * 256 + 96, tall - 44, 64, 44);
  }
  ctx.fillStyle = css(trim, 0.15);
  ctx.fillRect(0, 0, 2048, band);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${band * 0.72}px ${FONT}`;
  ctx.fillStyle = inkOn(css(trim, 0.15));
  [sign, 'KRIKBUZZ LIVE'].forEach((word, i) => ctx.fillText(word, 512 + i * 1024, band * 0.54, 940));
  return canvas;
}

function inkOn(background: string): string {
  const { r, g, b } = new THREE.Color(background);
  return r * 0.3 + g * 0.59 + b * 0.11 > 0.32 ? '#131833' : '#ffffff';
}

/** What is painted on a roof, for those who look from above. */
function roofTexture(colour: string, sign: string): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(2048, 256);
  const [near, far] = [`#${toned(colour, 0.42).getHexString()}`, `#${toned(colour, 0.68).getHexString()}`];
  const fade = ctx.createLinearGradient(0, 0, 0, 256);
  // The bottom of the picture is the first point of the profile, at the back of the stand.
  fade.addColorStop(0, near);
  fade.addColorStop(1, far);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 2048, 256);
  ctx.fillStyle = COLOURS.isDay ? 'rgba(40,50,90,.16)' : 'rgba(5,6,30,.4)';
  for (let i = 0; i < 32; i++) ctx.fillRect(i * 64, 0, 3, 256);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 104px ${FONT}`;
  ctx.fillStyle = inkOn(near);
  [sign, 'KRIKBUZZ LIVE'].forEach((word, i) => ctx.fillText(word, 512 + i * 1024, 134, 900));
  const texture = textureOf(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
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
