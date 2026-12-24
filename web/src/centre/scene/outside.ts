import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { facing, many, tinted } from './builder';
import { canvasOf, spot, textureOf } from './canvas';
import type { Arc, Ground } from './grounds';
import { hills, landmarks } from './landmarks';
import { Painter, placeAt, toned } from './painter';
import { COLOURS } from './palette';
import { grain, matter, waves } from './surfaces';

/** Rings around the stadium, in metres from the middle. */
const PLAZA = 176;
const ROAD = 192;
const SHORE = 207;
const HORIZON = 478;
const STREETS = 28;
const BLOCK_ROADS = [250, 312, 380];
const { lerp, degToRad } = THREE.MathUtils;

/** `margin` in degrees, for things that are wide themselves. */
function isIn(degrees: number, arcs: Arc[] = [], margin = 0): boolean {
  return arcs.some(([from, to]) => ((((degrees - from + margin) % 360) + 360) % 360) < to - from + margin * 2);
}

/** What there is to see from above and from outside: the square, traffic, the city and what lies beyond. */
export class Outside {
  readonly group = new THREE.Group();
  private traffic: THREE.Group[];
  private clock = { value: 0 };
  private ripples: THREE.Texture | null = null;

  constructor(ground: Ground, isLight: boolean) {
    this.traffic = [traffic(ROAD - 3.4, 1, isLight), traffic(ROAD + 3.4, -1, isLight)];
    this.group.add(land(ground), city(ground, isLight ? 0.7 : 1), ...trees(ground, isLight ? 0.5 : 1), ...hills(ground), ...landmarks(ground), ...this.traffic, ...street(ground), flags(ground, this.clock));
    if (ground.land.water) this.group.add(...this.sea(ground.land.water));
  }

  update(seconds: number, time: number) {
    this.clock.value = time;
    this.traffic.forEach((lane, i) => (lane.rotation.y += seconds * (i ? -0.045 : 0.05)));
    this.ripples?.offset.set(time * 0.012, time * 0.007);
  }

  /** Water that moves and mirrors the sky. */
  private sea(water: Arc[]): THREE.Mesh[] {
    const normalMap = waves().clone();
    normalMap.repeat.set(1 / 26, 1 / 26);
    this.ripples = normalMap;
    const material = new THREE.MeshStandardMaterial({ color: COLOURS.isDay ? '#1d6f9c' : '#0c1c3a', normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.16, metalness: 0.35 });
    return water.map(([from, to]) => {
      const shape = new THREE.RingGeometry(SHORE + 2.5, 560, Math.ceil((to - from) / 2), 6, degToRad(from - 90), degToRad(to - from));
      const at = shape.getAttribute('position');
      const uv = shape.getAttribute('uv');
      for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), at.getY(i));
      const mesh = new THREE.Mesh(shape, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = -0.02;
      mesh.receiveShadow = true;
      return mesh;
    });
  }
}

/** The land from above. The picture has the streets and parks; the square and the ring road are worked out for every pixel. */
function land({ land: { soil, water = [], parks = [] }, facade }: Ground): THREE.Mesh {
  const size = 2048;
  const [[canvas, ctx], [lights, glow]] = [canvasOf(size, size), canvasOf(1024, 1024)];
  glow.scale(0.5, 0.5);
  glow.fillStyle = '#000000';
  glow.fillRect(0, 0, size, size);
  const middle = size / 2;
  const scale = middle / HORIZON;
  const css = (hex: string) => `#${toned(hex, 0.8).getHexString()}`;
  const ring = (to: CanvasRenderingContext2D, radius: number, width: number, colour: string) => {
    to.strokeStyle = colour;
    to.lineWidth = width * scale;
    to.beginPath();
    to.arc(middle, middle, radius * scale, 0, Math.PI * 2);
    to.stroke();
  };
  const spokes = (to: CanvasRenderingContext2D, width: number, colour: string) => {
    to.strokeStyle = colour;
    to.lineWidth = width * scale;
    to.beginPath();
    for (let i = 0; i < STREETS; i++) {
      const angle = ((i + 0.5) / STREETS) * Math.PI * 2;
      to.moveTo(middle + Math.sin(angle) * ROAD * scale, middle + Math.cos(angle) * ROAD * scale);
      to.lineTo(middle + Math.sin(angle) * HORIZON * scale, middle + Math.cos(angle) * HORIZON * scale);
    }
    to.stroke();
  };
  const sector = ([from, to]: Arc, inner: number, outer: number, colour: string) => {
    // A canvas measures its angles from the right, the other way round.
    const [start, end] = [90 - to, 90 - from].map(degToRad) as [number, number];
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(middle, middle, outer * scale, start, end);
    ctx.arc(middle, middle, inner * scale, end, start, true);
    ctx.fill();
  };
  ctx.fillStyle = css(soil);
  ctx.fillRect(0, 0, size, size);
  // Yards and gardens between the houses.
  for (let i = 0; i < 2600; i++) {
    const at = placeAt(Math.random() * 360, lerp(SHORE, HORIZON, Math.sqrt(Math.random())));
    ctx.fillStyle = i % 3 ? 'rgba(70,105,50,.35)' : 'rgba(120,112,100,.4)';
    ctx.fillRect(middle + at.x * scale, middle + at.z * scale, 8 + Math.random() * 16, 8 + Math.random() * 16);
  }
  spokes(ctx, 13, '#8d8c88');
  spokes(ctx, 9, '#4b4e55');
  spokes(ctx, 0.5, '#c9c8c2');
  spokes(glow, 9, '#2e1a0c');
  for (const radius of BLOCK_ROADS) {
    ring(ctx, radius, 12, '#8d8c88');
    ring(ctx, radius, 8, '#4b4e55');
    ring(glow, radius, 8, '#2e1a0c');
  }
  // Pools of light under the street lamps.
  for (const radius of BLOCK_ROADS) {
    for (let i = 0; i < STREETS * 6; i++) {
      const at = placeAt((i / (STREETS * 6)) * 360, radius).multiplyScalar(scale);
      const pool = glow.createRadialGradient(middle + at.x, middle + at.z, 0, middle + at.x, middle + at.z, 7 * scale);
      pool.addColorStop(0, 'rgba(255,170,90,.6)');
      pool.addColorStop(1, 'rgba(255,150,70,0)');
      glow.fillStyle = pool;
      glow.fillRect(middle + at.x - 20, middle + at.z - 20, 40, 40);
    }
  }
  for (const park of parks) {
    sector(park, SHORE, 330, css('#4f7f3a'));
    // Paths through the park.
    ctx.strokeStyle = '#a8a08a';
    ctx.lineWidth = 2.4 * scale;
    for (const radius of [232, 276]) {
      ctx.beginPath();
      ctx.arc(middle, middle, radius * scale, degToRad(90 - park[1]), degToRad(90 - park[0]));
      ctx.stroke();
    }
  }
  for (const sea of water) {
    sector([sea[0] - 1.5, sea[1] + 1.5], SHORE - 4, HORIZON + 200, css('#dcc892'));
    sector([sea[0] - 0.4, sea[1] + 0.4], SHORE + 1.6, HORIZON + 200, '#7fa3a0');
  }
  const paving = toned(facade.colour, 0.55).lerp(new THREE.Color('#8f8f92'), 0.55);
  const [map, emissiveMap] = [textureOf(canvas), textureOf(lights)];
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: '#ffffff', emissiveIntensity: COLOURS.isDay ? 0 : 1.6, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { paving: { value: paving }, accent: { value: new THREE.Color(facade.trim) }, grain: { value: grain() } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace; uniform vec3 paving, accent; uniform sampler2D grain; float pool;
        float line(float at, float width) { float w = fwidth(at); return 1.0 - smoothstep(width, width + w * 1.5, abs(at)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 at = vPlace.xz;
          float radius = length(at), turn = atan(at.x, at.y);
          vec3 g = texture2D(grain, at * 0.02).rgb;
          vec3 f = texture2D(grain, at * 0.21).rgb;
          diffuseColor.rgb *= 0.72 + g.r * 0.36 + f.g * 0.2;
          pool = 0.0;
          if (radius < ${PLAZA}.0) {
            // Slabs in rings, with a darker band now and then.
            float row = radius / 1.6, count = floor(radius / 1.6) * 6.2832;
            float column = turn / 6.2832 * floor(count);
            float far = smoothstep(0.25, 1.2, fwidth(row));
            float joint = max(line(fract(row + 0.5) - 0.5, 0.02), line(fract(column + 0.5) - 0.5, 0.02)) * (1.0 - far);
            float slab = fract(sin(dot(vec2(floor(row), floor(column)), vec2(12.99, 78.23))) * 43758.5);
            vec3 stone = paving * (0.86 + 0.2 * mix(slab, 0.5, far)) * (0.8 + 0.4 * g.r);
            float ray = line(fract(turn / 6.2832 * 48.0 + 0.5) - 0.5, 0.06);
            stone = mix(stone, paving * 0.62, max(ray, max(line(radius - 159.0, 0.5), line(radius - 172.0, 0.5))) * 0.35);
            // Lawns with a stone edge between the gates.
            float wide = mod(degrees(turn) + 7.0, 40.0);
            float turned = wide < 13.0 ? wide : wide - 21.0;
            float end = wide < 13.0 ? 13.0 : (mod(degrees(turn) + 7.0, 80.0) > 40.0 ? 14.0 : 0.0);
            float inside = min(min(turned, end - turned) * radius * 0.01745, radius < 158.0 ? min(radius - 145.0, 156.0 - radius) : min(radius - 160.0, 171.5 - radius));
            float lawn = smoothstep(-0.02, 0.05, inside);
            vec3 green = vec3(0.075, 0.17, 0.035) * (0.65 + g.r * 0.5 + f.g * 0.4);
            stone = mix(stone, paving * 0.45, joint * 0.6);
            diffuseColor.rgb = mix(stone, mix(paving * 1.25, green, smoothstep(0.35, 0.4, inside)), lawn);
            float lamp = length(vec2((fract(turn / 6.2832 * 60.0) - 0.5) * radius * 0.1047, radius - 174.0));
            pool = exp(-lamp * lamp * 0.02) * 0.5 + exp(-pow((radius - 128.0) / 24.0, 2.0)) * 0.3;
          } else if (radius < 201.5) {
            float road = step(184.2, radius) * step(radius, 199.8);
            vec3 tar = vec3(0.075, 0.078, 0.088) * (0.75 + g.r * 0.4 + f.g * 0.25);
            float dash = step(fract(turn / 6.2832 * 130.0), 0.5);
            float paint = max(line(radius - ${ROAD}.0, 0.14), max(line(radius - 184.9, 0.09), line(radius - 199.1, 0.09)));
            paint = max(paint, max(line(radius - 188.4, 0.09), line(radius - 195.6, 0.09)) * dash);
            vec3 kerb = mix(vec3(0.34), accent * 0.7, step(radius, 177.2)) * (0.8 + f.g * 0.4);
            diffuseColor.rgb = mix(kerb, mix(tar, vec3(0.72), paint * 0.85), road);
            float lamp = length(vec2((fract(turn / 6.2832 * 60.0) - 0.5) * radius * 0.1047, radius - 184.0));
            pool = exp(-lamp * lamp * 0.018) * 0.7;
          }
        }`,
      )
      .replace('#include <emissivemap_fragment>', `if (length(vPlace.xz) > 201.5) {\n#include <emissivemap_fragment>\n}\n${COLOURS.isDay ? '' : 'totalEmissiveRadiance = totalEmissiveRadiance * diffuseColor.rgb * step(201.5, length(vPlace.xz)) * 2.0 + diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * pool * 1.5;'}`);
  };
  const mesh = new THREE.Mesh(new THREE.RingGeometry(74, HORIZON, 128, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.1;
  mesh.receiveShadow = true;
  return mesh;
}

/** Lamps along the road, parked cars and gates on the square. */
function street(ground: Ground): THREE.Object3D[] {
  const painter = new Painter();
  const glows: number[] = [];
  for (let i = 0; i < 60; i++) {
    const angle = (i + 0.5) * 6;
    painter.pillar(placeAt(angle, 180.5), 9, 0.16, 0.1, '#59606e', 6).bar(placeAt(angle, 180.5, 9), placeAt(angle, 184, 9.5), 0.07, '#59606e', 4);
    painter.box(angle, 184, 9.35, [0.5, 0.16, 1.2], '#fff0cf', COLOURS.isDay ? 1 : 8);
    glows.push(...placeAt(angle, 184, 9.2));
    if (i % 3 === 0) painter.box(angle + 1.5, 173.5, 0, [2.6, 0.5, 0.7], '#8a6f52').box(angle + 1.5, 169, 0, [3.4, 0.9, 3.4], '#8d8f94');
  }
  // Ticket booths with awnings.
  for (let angle = 10; angle < 360; angle += 40) {
    painter.box(angle, 165, 0, [6, 3, 3], '#eef0f3').box(angle, 165, 3, [7, 0.25, 4.4], ground.facade.trim).box(angle, 166.6, 1.1, [5, 1.3, 0.1], COLOURS.isDay ? '#46607a' : '#ffd99a', COLOURS.isDay ? 0.5 : 2);
  }
  const items: THREE.Object3D[] = painter.meshes();
  const parked: THREE.Matrix4[] = [];
  for (let angle = 18; angle < 360; angle += 80) {
    for (let i = 0; i < 9; i++) if (Math.random() < 0.85) for (const radius of [158, 165.5]) parked.push(facing(angle + 2 + i * 1.05, radius));
  }
  items.push(many(car(), matter({ roughness: 0.32, metalness: 0.25 }, 0), parked, parked.map(paintJob)));
  if (!COLOURS.isDay) {
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glows, 3));
    items.push(new THREE.Points(shape, new THREE.PointsMaterial({ map: spot('rgba(255,215,150,.55)', 'rgba(255,150,60,0)'), size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  return items;
}

const paintJob = () => new THREE.Color(['#f2f3f5', '#f2f3f5', '#c5c9cf', '#8d939c', '#22252c', '#a8242b', '#23457f', '#d8b23c'][Math.floor(Math.random() * 8)]!).multiplyScalar(0.85);

/** A small car, its nose along z. Its paint is white, to be dyed. */
function car(): THREE.BufferGeometry {
  const side = new THREE.Shape();
  side.moveTo(-2.1, 0.3).lineTo(-2.1, 0.85).quadraticCurveTo(-1.9, 0.98, -1.5, 1).lineTo(1.15, 0.95).quadraticCurveTo(2, 0.85, 2.1, 0.62).lineTo(2.1, 0.3);
  const cabin = new THREE.Shape();
  cabin.moveTo(-1.6, 0.98).quadraticCurveTo(-1.35, 1.45, -0.95, 1.48).lineTo(0.15, 1.46).quadraticCurveTo(0.55, 1.38, 1.05, 0.95);
  const cut = (shape: THREE.Shape, width: number, colour: string) => tinted(new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2), colour);
  const wheels = [-1.3, 1.3].flatMap((z) => [-0.82, 0.82].map((x) => tinted(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10).rotateZ(Math.PI / 2).translate(x, 0.34, z).toNonIndexed(), '#0b0b0d')));
  const roof = tinted(new THREE.BoxGeometry(1.36, 0.05, 1.1).translate(0, 1.49, -0.4).toNonIndexed(), '#ffffff');
  const parts = [cut(side, 1.78, '#ffffff'), cut(cabin, 1.5, '#1a222c'), roof, ...wheels];
  return mergeGeometries(parts);
}

/** Cars on one side of the ring road, with their lights on after sunset. */
function traffic(radius: number, way: 1 | -1, isLight: boolean): THREE.Group {
  const group = new THREE.Group();
  const places: THREE.Matrix4[] = [];
  const [white, red]: [number[], number[]] = [[], []];
  for (let i = 0; i < (isLight ? 34 : 50); i++) {
    const [angle, lane] = [(i + Math.random() * 0.6) * (360 / (isLight ? 34 : 50)), radius + (i % 2 ? 1.75 : -1.75)];
    places.push(facing(angle, lane).multiply(new THREE.Matrix4().makeRotationY((way * Math.PI) / 2)));
    white.push(...placeAt(angle + way * 0.68, lane, 0.7));
    red.push(...placeAt(angle - way * 0.68, lane, 0.75));
  }
  const cars = many(car(), matter({ roughness: 0.3, metalness: 0.25 }, 0), places, places.map(paintJob));
  cars.castShadow = false;
  group.add(cars);
  if (COLOURS.isDay) return group;
  for (const [points, colour, size] of [[white, '#fff0d0', 5], [red, '#ff3a3a', 3.2]] as const) {
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    group.add(new THREE.Points(shape, new THREE.PointsMaterial({ map: spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: new THREE.Color(colour).multiplyScalar(1.6), size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  return group;
}

/** Flags on poles around the square, that move in the wind. */
function flags({ facade }: Ground, clock: { value: number }): THREE.Group {
  const places = Array.from({ length: 40 }, (_, i) => facing(i * 9 + 4.5, 150.5));
  const cloth = new THREE.PlaneGeometry(4.4, 2.4, 10, 3).translate(2.2, 9.6, 0);
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, emissive: '#ffffff', emissiveIntensity: 0.03 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float clock;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float phase = instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2];
      transformed.z += sin(position.x * 1.7 - clock * 5.0 + phase) * 0.12 * position.x;
      transformed.y -= position.x * position.x * 0.03;`,
    );
  };
  const colours = places.map((_, i) => toned([facade.trim, '#ffffff', COLOURS.accent, COLOURS.bright][i % 4]!));
  const poles = many(tinted(new THREE.CylinderGeometry(0.07, 0.11, 11, 6).translate(0, 5.5, 0), '#e4e6ea'), matter({ roughness: 0.4, metalness: 0.3 }, 0), places);
  const waving = many(cloth, material, places, colours);
  waving.castShadow = false;
  return new THREE.Group().add(poles, waving);
}

/** Buildings in blocks between the streets. Their windows are worked out for every pixel, so they stay sharp. */
function city({ city: { count, height, colour, downtown }, land: { water, parks } }: Ground, share: number): THREE.Group {
  const sizes = [
    // A plain block with a rim and tanks on its roof, one that steps back, and a round-cornered tower.
    [new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.BoxGeometry(0.3, 0.05, 0.3).translate(0.2, 1.02, 0.15), new THREE.BoxGeometry(0.18, 0.08, 0.2).translate(-0.24, 1.03, -0.2)],
    [new THREE.BoxGeometry(1, 0.55, 1).translate(0, 0.275, 0), new THREE.BoxGeometry(0.76, 0.3, 0.76).translate(0, 0.7, 0), new THREE.BoxGeometry(0.5, 0.15, 0.5).translate(0, 0.925, 0), new THREE.BoxGeometry(0.03, 0.14, 0.03).translate(0, 1.06, 0)],
    [new THREE.CylinderGeometry(0.52, 0.52, 1, 8).rotateY(Math.PI / 8).translate(0, 0.5, 0).toNonIndexed(), new THREE.CylinderGeometry(0.3, 0.3, 0.05, 8).translate(0, 1.02, 0).toNonIndexed()],
  ].map((parts) => tinted(mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part))), '#ffffff'));
  const material = new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot, vFace; varying float vPick;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vSpot = position * size;
      vFace = normal;
      vPick = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23))) * 43758.5);`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot, vFace; varying float vPick; float isPane; vec3 shine;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          isPane = 0.0;
          shine = vec3(0.0);
          float foot = smoothstep(0.0, 9.0, vSpot.y);
          if (abs(vFace.y) < 0.5) {
            float along = abs(vFace.x) > abs(vFace.z) ? vSpot.z : vSpot.x;
            vec2 grid = vec2(along / mix(1.9, 3.2, vPick), vSpot.y / 3.3);
            vec2 cell = floor(grid), at = fract(grid), w = fwidth(grid);
            float blur = smoothstep(0.35, 0.9, max(w.x, w.y));
            vec2 frame = vPick > 0.72 ? vec2(0.04, 0.12) : vPick > 0.4 ? vec2(0.18, 0.24) : vec2(0.0, 0.3);
            vec2 inside = smoothstep(frame - w, frame + w, at) * smoothstep(frame - w, frame + w, 1.0 - at);
            float pane = mix(inside.x * inside.y, (1.0 - 2.0 * frame.x) * (1.0 - 2.0 * frame.y), blur);
            isPane = pane;
            float pick = fract(sin(dot(cell + vPick * 91.0, vec2(41.3, 289.1))) * 4375.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.08, 0.12), pane * 0.85);
            ${COLOURS.isDay ? '' : 'shine = mix(vec3(1.0, 0.66, 0.32), vec3(0.7, 0.85, 1.0), step(0.86, fract(pick * 7.0))) * pane * mix(step(0.62, pick), 0.34, blur) * (0.5 + pick) * 0.36;'}
          }
          diffuseColor.rgb *= 0.55 + 0.45 * foot;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, isPane);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.4, isPane);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += shine;');
  };
  const helper = new THREE.Object3D();
  const rows = [[208, 243], [257, 305], [319, 373], [387, 462]] as const;
  const places: [THREE.Matrix4[], THREE.Matrix4[], THREE.Matrix4[]] = [[], [], []];
  const base = toned(colour, 0.8);
  const wanted = Math.round(count * share);
  for (let i = 0; i < wanted; i++) {
    const [from, to] = rows[Math.floor(Math.sqrt(Math.random()) * rows.length)]!;
    const radius = lerp(from + 7, to - 7, Math.random());
    // Clear of the streets, which are as wide near the middle as far away.
    const room = 0.5 - ((14 / radius) * STREETS) / (Math.PI * 2);
    const block = Math.floor(Math.random() * STREETS) + (Math.random() * 2 - 1) * room;
    const angle = ((block + 1) / STREETS) * 360;
    if (isIn(angle, water, 4) || (radius < 335 && isIn(angle, parks, 2))) continue;
    const isDowntown = downtown !== undefined && isIn(angle, [downtown]);
    const isTall = Math.random() < (isDowntown ? 0.6 : 0.07);
    helper.position.copy(placeAt(angle, radius, -0.1));
    helper.rotation.y = degToRad(angle);
    helper.scale.set(9 + Math.random() * 8, ((isTall ? 34 : 9) + Math.random() * (radius - 170) * (isTall ? 0.2 : 0.07)) * (isDowntown ? Math.max(1.1, height) : height), 9 + Math.random() * 8);
    helper.updateMatrix();
    places[isTall ? 1 + (i % 2) : 0]!.push(helper.matrix.clone());
  }
  const group = new THREE.Group();
  places.forEach((some, i) => {
    if (!some.length) return;
    const paints = some.map(() => (i && Math.random() < 0.6 ? new THREE.Color('#8ea6b8').multiplyScalar(0.6 + Math.random() * 0.3) : base.clone().offsetHSL((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.2)));
    const mesh = many(sizes[i]!, material, some, paints);
    mesh.castShadow = false;
    group.add(mesh);
  });
  return group;
}

/** Along the square and the ring road, and all over the parks. */
function trees({ land: { trees: kind, treeCount, water, parks = [] } }: Ground, share: number): THREE.Object3D[] {
  const count = Math.round(treeCount * share * 1.25);
  const onRing = Math.min(count, 100);
  const places: [THREE.Matrix4[], THREE.Matrix4[]] = [[], []];
  const helper = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    let angle = ((i + (Math.random() - 0.5) * 0.5) / onRing) * 360;
    let radius = i % 2 ? PLAZA - 5 : ROAD + 12.5;
    if (i >= onRing) {
      const park = parks[i % Math.max(1, parks.length)];
      angle = park ? lerp(park[0], park[1], Math.random()) : Math.random() * 360;
      radius = park ? lerp(SHORE + 5, 325, Math.random()) : ROAD + 12.5 + Math.random() * 3;
    }
    if (i >= onRing && i % 4 === 0) [angle, radius] = [Math.round(Math.random() * 9) * 40 + (Math.random() - 0.5) * 11, Math.random() < 0.5 ? lerp(147, 154, Math.random()) : lerp(162, 170, Math.random())];
    if (radius > ROAD && isIn(angle, water, 1)) continue;
    const size = 2.3 + Math.random() * 1.8;
    helper.position.copy(placeAt(angle, radius));
    helper.scale.set(size, size * (0.95 + Math.random() * 0.4), size);
    helper.rotation.y = Math.random() * 6;
    helper.updateMatrix();
    places[i % 2]!.push(helper.matrix.clone());
  }
  const material = matter({ roughness: 0.95, side: kind === 'palm' ? THREE.DoubleSide : THREE.FrontSide }, 1.1);
  return places.filter((some) => some.length).map((some, i) => {
    const shape = kind === 'pine' ? pine(i) : kind === 'palm' ? palm(i) : roundTree(i);
    const paints = some.map(() => new THREE.Color().setHSL(0.02 + Math.random() * 0.1, 0.15, 0.62 + Math.random() * 0.3));
    return many(shape, material, some, paints);
  });
}

/** Darker below and inside, lighter where the sky reaches. */
function leafy(shape: THREE.BufferGeometry, colour: string, low: number, high: number): THREE.BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  const at = flat.getAttribute('position');
  const base = new THREE.Color(colour);
  const colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const light = 0.42 + 0.75 * THREE.MathUtils.smoothstep(at.getY(i), low, high);
    colours.set([base.r * light, base.g * light, base.b * light], i * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  flat.deleteAttribute('uv');
  return flat;
}

function roundTree(kind: number): THREE.BufferGeometry {
  const parts = [leafy(new THREE.CylinderGeometry(0.07, 0.14, 1.5, 7).translate(0, 0.7, 0), '#5d4630', -1, 1.2)];
  const blobs = kind ? [[0, 2.35, 0, 0.85], [0.62, 1.9, 0.2, 0.66], [-0.55, 1.95, 0.35, 0.7], [0.05, 1.8, -0.66, 0.68], [-0.35, 2.75, -0.2, 0.5]] : [[0, 2.5, 0, 0.72], [0.4, 1.85, 0.4, 0.68], [-0.5, 1.8, -0.1, 0.72], [0.3, 1.9, -0.5, 0.62], [0.1, 3.05, 0.1, 0.45]];
  for (const [x, y, z, size] of blobs) {
    const blob = new THREE.IcosahedronGeometry(size, 1);
    const at = blob.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
      const bump = 1 + 0.13 * Math.sin(px * 11 + y! * 5) * Math.sin(py * 13 + x! * 7) + 0.09 * Math.sin(pz * 17 + px * 9);
      at.setXYZ(i, px * bump, py * bump * 0.86, pz * bump);
    }
    blob.computeVertexNormals();
    // Round in the light, whatever its few faces are.
    const normals = blob.getAttribute('normal');
    for (let i = 0; i < at.count; i++) {
      const way = new THREE.Vector3().fromBufferAttribute(at, i).normalize().multiplyScalar(1.6).add(new THREE.Vector3().fromBufferAttribute(normals, i)).normalize();
      normals.setXYZ(i, way.x, way.y, way.z);
    }
    blob.translate(x!, y!, z!);
    parts.push(leafy(blob, kind ? '#4d7a33' : '#5b8a3c', 1.2, 3));
  }
  return mergeGeometries(parts);
}

function pine(kind: number): THREE.BufferGeometry {
  const parts = [leafy(new THREE.CylinderGeometry(0.06, 0.13, 1.2, 6).translate(0, 0.5, 0), '#4e3a29', -1, 1)];
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const wide = lerp(1, 0.22, i / (layers - 1)) * (kind ? 0.95 : 1.1);
    const cone = new THREE.ConeGeometry(wide, 1.05, 12, 1, true);
    const at = cone.getAttribute('position');
    // Branches reach out unevenly.
    for (let j = 0; j < at.count; j++) if (at.getY(j) < 0) at.setXYZ(j, at.getX(j) * (j % 2 ? 1.12 : 0.8), at.getY(j) - (j % 2 ? 0.12 : 0), at.getZ(j) * (j % 2 ? 1.12 : 0.8));
    cone.translate(0, 1.25 + i * 0.52, 0);
    cone.computeVertexNormals();
    parts.push(leafy(cone, '#33603d', 0.4 + i * 0.5, 1.9 + i * 0.5));
  }
  return mergeGeometries(parts);
}

/** A bent trunk and leaves that hang in arcs. */
function palm(kind: number): THREE.BufferGeometry {
  const bend = kind ? 0.5 : -0.35;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(bend * 0.25, 1.4, 0), new THREE.Vector3(bend * 0.6, 2.7, 0), new THREE.Vector3(bend, 3.9, 0)]);
  const parts = [leafy(new THREE.TubeGeometry(curve, 6, 0.085, 6), '#8f7551', -2, 2)];
  const places: number[] = [];
  const leaves = 13;
  for (let i = 0; i < leaves; i++) {
    const turn = i * 137.5;
    const rise = 0.75 - (i / leaves) * 1.1;
    const at = (part: number, side: number) => {
      const wide = Math.sin(Math.PI * Math.min(1, part * 0.92 + 0.08)) * 0.24;
      const point = placeAt(turn, part * 1.75 * (1 - 0.18 * part)).add(placeAt(turn + 90, side * wide));
      return [point.x + bend, 3.9 + rise * part * 1.1 - part ** 2 * 1.35 - Math.abs(side) * 0.13, point.z];
    };
    for (let j = 0; j < 5; j++) {
      const [a, b] = [j / 5, (j + 1) / 5];
      for (const side of [-1, 1]) places.push(...at(a, 0), ...at(a, side), ...at(b, 0), ...at(a, side), ...at(b, side), ...at(b, 0));
    }
  }
  const crown = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  crown.computeVertexNormals();
  // Lit from above on both sides.
  const normals = crown.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) if (normals.getY(i) < 0) normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  parts.push(leafy(crown, '#5b8f3f', 2.6, 4.2));
  parts.forEach((part) => part.deleteAttribute('uv'));
  return mergeGeometries(parts);
}
