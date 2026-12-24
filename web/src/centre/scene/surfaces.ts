import * as THREE from 'three';
import { canvasOf, textureOf } from './canvas';

/** What things are made of. Every picture is drawn here, so there is nothing to download. */

/** Makes something when it is first asked for, and gives the same one after that. */
export function once<T>(make: () => T): () => T {
  let made: { it: T } | null = null;
  return () => (made ??= { it: make() }).it;
}

/** Soft random bumps from 0 to 1 on a square that fits next to itself. */
function noise(size: number, cells: number, octaves: number, stretch = 1): Float32Array {
  const out = new Float32Array(size * size);
  let [share, total] = [1, 0];
  for (let octave = 0; octave < octaves; octave++) {
    const [across, down] = [cells * 2 ** octave * stretch, cells * 2 ** octave];
    const grid = Float32Array.from({ length: across * down }, Math.random);
    for (let y = 0; y < size; y++) {
      const v = (y / size) * down;
      const row = Math.floor(v);
      const fy = v - row;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const u = (x / size) * across;
        const column = Math.floor(u);
        const fx = u - column;
        const sx = fx * fx * (3 - 2 * fx);
        const at = (i: number, j: number) => grid[((row + j) % down) * across + ((column + i) % across)]!;
        const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx;
        const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx;
        out[y * size + x]! += (top + (bottom - top) * sy) * share;
      }
    }
    total += share;
    share *= 0.5;
  }
  return out.map((value) => value / total);
}

function tile(size: number, colour: (i: number, x: number, y: number) => readonly [number, number, number], space: THREE.ColorSpace = THREE.NoColorSpace): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = colour(i, i % size, Math.floor(i / size));
    data.set([r * 255, g * 255, b * 255, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = space;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Turns heights into the directions that a surface faces. */
function normals(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]!;
  return tile(size, (_, x, y) => {
    const [dx, dy] = [(at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y - 1) - at(x, y + 1)) * strength];
    const long = Math.hypot(dx, dy, 1);
    return [(dx / long) * 0.5 + 0.5, (dy / long) * 0.5 + 0.5, (1 / long) * 0.5 + 0.5];
  });
}

/** Blotches (red), fine grain (green) and long streaks (blue), to break up plain colours. */
export const grain = once(() => {
  const [blotch, fine, streak] = [noise(256, 4, 4), noise(256, 48, 2), noise(256, 4, 3, 8)];
  return tile(256, (i) => [blotch[i]!, fine[i]!, streak[i]!]);
});
export const waves = once(() => normals(noise(256, 6, 4), 256, 9));
/** Blades of grass, seen from above. */
export const blades = once(() => {
  const [tall, clump] = [noise(256, 64, 2, 1), noise(256, 12, 3)];
  return tile(256, (i) => [tall[i]!, clump[i]!, tall[i]! * 0.6 + clump[i]! * 0.4]);
});
/** Ridges of a metal roof, half a metre apart. */
export const ridges = once(() => normals(Float32Array.from({ length: 64 * 64 }, (_, i) => (i % 32 < 3 ? 1 : 0)), 64, 1.4));
export const bricks = once(() => {
  const [canvas, ctx] = canvasOf(256, 256);
  ctx.fillStyle = '#b9ab9c';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    for (let i = -1; i < 8; i++) {
      const shade = 205 + Math.random() * 50;
      ctx.fillStyle = `rgb(${shade},${shade * 0.97},${shade * 0.94})`;
      ctx.fillRect(i * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
    }
  }
  const texture = textureOf(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
});
/** The back of one plastic seat, which is half a metre wide. */
export const seatBack = once(() => {
  const [canvas, ctx] = canvasOf(64, 64);
  const shine = ctx.createLinearGradient(0, 0, 0, 64);
  shine.addColorStop(0, '#ffffff');
  shine.addColorStop(1, '#a9a9a9');
  ctx.fillStyle = shine;
  ctx.beginPath();
  ctx.roundRect(5, 3, 54, 70, 14);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(24, 14, 16, 5);
  const texture = textureOf(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
});

/**
 * A material with a little dirt on it: large plain faces are what makes a model look like a toy.
 * `dirt` is how much, from 0 to 1. Colours come from the vertices.
 */
export function matter(options: THREE.MeshStandardMaterialParameters = {}, dirt = 0.35): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, ...options });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain() };
    shader.uniforms.dirt = { value: dirt };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vPlace = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
      #else
        vPlace = (modelMatrix * vec4(position, 1.0)).xyz;
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nuniform sampler2D grain;\nuniform float dirt;').replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec2 at = vec2(vPlace.x + vPlace.z * 0.73, vPlace.y + (vPlace.x - vPlace.z) * 0.31);
        vec3 g = texture2D(grain, at * 0.045).rgb;
        float f = texture2D(grain, at * 0.6).g;
        diffuseColor.rgb *= 1.0 + dirt * ((g.r - 0.5) * 1.1 + (g.b - 0.5) * 0.7 + (f - 0.5) * 0.5);
      }`,
    );
  };
  material.customProgramCacheKey = () => 'matter';
  return material;
}

/** Shines by itself, bright enough to bloom. */
export const shining = (colour: THREE.ColorRepresentation, power: number) => new THREE.Color(colour).multiplyScalar(power);
