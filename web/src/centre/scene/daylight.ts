import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { placeAt } from './painter';
import { COLOURS } from './palette';

/** The sky, the light that falls from it, the floodlights, and the lens that sees it all. */

/** Where the light comes from: high behind the bowler by day, low behind the batter after sunset. */
export const sunWay = () => (COLOURS.isDay ? placeAt(141, 1, 1.02) : placeAt(24, 1, 0.09)).normalize();

const SKY_VERTEX = 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const skyFragment = () => `
  varying vec3 way;
  uniform vec3 sun;
  uniform float time;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float soft(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
  }
  float cloud(vec2 p) {
    float sum = 0.0, share = 0.5;
    for (int i = 0; i < 5; i++) { sum += soft(p) * share; p = mat2(1.6, 1.2, -1.2, 1.6) * p; share *= 0.5; }
    return sum;
  }
  void main() {
    vec3 d = normalize(way);
    float h = max(d.y, 0.0);
    float near = max(dot(d, sun), 0.0);
    vec3 c = mix(${COLOURS.sky[0]}, ${COLOURS.sky[1]}, smoothstep(0.0, ${COLOURS.isDay ? '0.34' : '0.24'}, h));
    c = mix(c, ${COLOURS.sky[2]}, smoothstep(${COLOURS.isDay ? '0.3' : '0.18'}, 0.85, h));
    ${
      COLOURS.isDay
        ? 'c += vec3(1.0, 0.86, 0.62) * (pow(near, 350.0) * 6.0 + pow(near, 9.0) * 0.16);'
        : `float side = dot(normalize(d.xz + 1e-5), normalize(sun.xz)) * 0.5 + 0.5;
           c *= mix(0.3, 0.85, side);
           c += vec3(1.0, 0.42, 0.12) * pow(near, 7.0) * 0.28 + vec3(1.0, 0.7, 0.35) * pow(near, 200.0) * 0.5;`
    }
    if (d.y > 0.015) {
      vec2 at = d.xz / (d.y + 0.16) * 1.25 + time * 0.004;
      float thick = cloud(at);
      float cover = smoothstep(${COLOURS.isDay ? '0.5, 0.78' : '0.46, 0.8'}, thick) * smoothstep(0.015, 0.14, d.y);
      float lit = clamp((thick - cloud(at + normalize(sun.xz) * 0.16)) * 3.2 + 0.5, 0.0, 1.0);
      ${
        COLOURS.isDay
          ? 'vec3 puff = mix(vec3(0.60, 0.68, 0.80), vec3(1.25, 1.22, 1.16), lit);'
          : 'vec3 puff = mix(vec3(0.07, 0.045, 0.13), mix(vec3(0.42, 0.13, 0.2), vec3(1.3, 0.48, 0.2), pow(side, 2.0)), lit * (1.0 - h * 0.8));'
      }
      c = mix(c, puff, cover * ${COLOURS.isDay ? '0.9' : '0.85'});
      ${COLOURS.isDay ? '' : 'c += vec3(0.9, 0.9, 1.0) * step(0.9975, hash(floor(d.xz / (d.y + 0.4) * 190.0))) * (1.0 - cover) * smoothstep(0.15, 0.5, h) * 0.8;'}
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

export function buildSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: SKY_VERTEX, fragmentShader: skyFragment(), uniforms: { sun: { value: sunWay() }, time: { value: 0 } } });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), material);
  dome.renderOrder = -1;
  return dome;
}

/** What shiny things reflect, and the soft light from all sides. */
function surroundings(renderer: THREE.WebGLRenderer, soil: string): THREE.Texture {
  const room = new THREE.Scene();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(590, 24).rotateX(-Math.PI / 2).translate(0, -12, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(soil).multiplyScalar(COLOURS.isDay ? 0.55 : 0.05) }));
  const sky = buildSky();
  // The sun is a light of its own, and in here it would only make spots.
  room.add(sky, floor);
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.03, 1, 1200);
  maker.dispose();
  for (const item of [sky, floor]) {
    item.geometry.dispose();
    (item.material as THREE.Material).dispose();
  }
  return texture;
}

export function addLight(scene: THREE.Scene, renderer: THREE.WebGLRenderer, soil: string, isLight: boolean) {
  scene.environment = surroundings(renderer, soil);
  scene.environmentIntensity = COLOURS.isDay ? 0.55 : 0.4;
  // Only the ground throws these shadows, and it never moves, so they are drawn once.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const detail = isLight ? 2048 : 4096;
  if (COLOURS.isDay) {
    const sun = new THREE.DirectionalLight('#ffe9c6', 4);
    sun.position.copy(sunWay().multiplyScalar(320));
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -205, right: 205, top: 170, bottom: -170, near: 20, far: 640 });
    sun.shadow.mapSize.set(detail, detail);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.35;
    sun.shadow.radius = 2;
    scene.add(sun);
    return;
  }
  const dusk = new THREE.DirectionalLight('#ff8a4a', 0.55);
  dusk.position.copy(sunWay().multiplyScalar(300));
  const moon = new THREE.DirectionalLight('#8094ff', 0.35);
  moon.position.set(-120, 160, -140);
  scene.add(dusk, moon, new THREE.HemisphereLight('#6f74b8', '#6b4632', 0.55));
  // The floodlights stand for all lamps together. From above the pitch they never reach the outer walls.
  const floods = isLight ? ([[150, 2.1], [320, 1.7]] as const) : ([[150, 1.75], [270, 1.05], [30, 1.15]] as const);
  for (const [degrees, power] of floods) {
    const flood = new THREE.SpotLight('#f3f4ff', power, 0, 1.02, 0.35, 0);
    flood.position.copy(placeAt(degrees, 78, 104));
    flood.target.position.set(0, 0, 0).addScaledVector(placeAt(degrees, 1), -14);
    if (degrees === 150) {
      flood.castShadow = true;
      flood.shadow.mapSize.set(detail / 2, detail / 2);
      flood.shadow.camera.near = 20;
      flood.shadow.camera.far = 330;
      flood.shadow.bias = -0.0006;
      flood.shadow.normalBias = 0.3;
      flood.shadow.radius = 3;
    }
    scene.add(flood, flood.target);
  }
}

/** Draws the scene like a camera would: with a glow around what is bright, and darker corners. */
export class Lens {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), COLOURS.isDay ? 0.14 : 0.24, 0.5, COLOURS.isDay ? 1 : 1.15);
    const finish = new ShaderPass(
      new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tDiffuse; varying vec2 at; void main() {
          vec3 c = texture2D(tDiffuse, at).rgb;
          float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = max(mix(vec3(grey), c, 1.12), 0.0);
          vec2 p = at - 0.5;
          c *= 1.0 - dot(p, p) * ${COLOURS.isDay ? '0.28' : '0.6'};
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(finish);
  }

  resize(width: number, height: number, quality: number) {
    this.renderer.setPixelRatio(quality);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(quality);
    this.composer.setSize(width, height);
    // The glow is soft anyway, so half the pixels do.
    this.bloom.setSize((width * quality) / 2, (height * quality) / 2);
  }

  get hasGlow() {
    return this.bloom.enabled;
  }

  /** For a device that can't keep up. */
  giveUpGlow() {
    this.bloom.enabled = false;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
  }
}
