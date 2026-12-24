import * as THREE from 'three';
import type { Ground, Landmark } from './grounds';
import { Painter, placeAt, toned } from './painter';
import { COLOURS } from './palette';
import { matter } from './surfaces';

/** What everyone knows a ground by, on the skyline or in the stands. */

const { degToRad, lerp, smoothstep } = THREE.MathUtils;
const GLASS = '#5f7898';
const LIT = '#ffe2a6';
/** Windows shine after sunset. */
const SHINE = () => (COLOURS.isDay ? 0.55 : 0.8);
const windows = () => (COLOURS.isDay ? GLASS : LIT);

/** Behind one window in three nobody has left the light on. */
const pane = ({ x, y, z }: THREE.Vector3): [colour: string, glow: number] => (Math.abs(Math.round(x * 7 + y * 3 + z * 5)) % 3 ? [windows(), SHINE()] : [GLASS, COLOURS.isDay ? 0.4 : 0.12]);

const PAINT: Record<Landmark, (painter: Painter) => void> = {
  // A steel bridge that hangs from two towers, with its arms reaching to the middle.
  howrahBridge(painter) {
    const steel = '#aab2bd';
    // Across the river, seen side-on from the ground.
    const at = (along: number, y: number, side: number) => placeAt(90, 262 + side).add(placeAt(0, along * 95, y));
    const top = (along: number) => {
      const away = Math.abs(along);
      return away < 0.5 ? lerp(26, 62, (away / 0.5) ** 2) : lerp(62, 13, (away - 0.5) / 0.5);
    };
    for (const side of [-7, 7]) {
      for (let i = -20; i < 20; i++) {
        const [a, b] = [i / 20, (i + 1) / 20];
        painter.bar(at(a, top(a), side), at(b, top(b), side), 0.9, steel).bar(at(a, 11, side), at(b, 11, side), 0.9, steel);
        painter.bar(at(a, 11, side), at(a, top(a), side), 0.5, steel).bar(at(a, i % 2 ? 11 : top(a), side), at(b, i % 2 ? top(b) : 11, side), 0.45, steel);
      }
      for (const along of [-0.5, 0.5]) painter.bar(at(along, 0, side), at(along, 64, side), 1.8, steel);
    }
    for (const along of [-0.5, 0.5]) for (const y of [30, 46, 62]) painter.bar(at(along, y, -7), at(along, y, 7), 0.9, steel);
    painter.add(new THREE.BoxGeometry(14, 1.4, 190).translate(...at(0, 10, 0).toArray()), '#6f7683');
  },
  // The curve of lamps along the bay that Mumbai calls the Queen's Necklace.
  marineDrive(painter) {
    for (let angle = 214; angle <= 326; angle += 2) {
      const foot = placeAt(angle, 204);
      painter.pillar(foot, 7, 0.16, 0.12, '#d7dae0', 5);
      painter.add(new THREE.IcosahedronGeometry(COLOURS.isDay ? 0.6 : 1.1, 0).translate(foot.x, 7.4, foot.z), COLOURS.isDay ? '#ffffff' : '#ffd98a', true);
    }
    // White blocks with round corners, in one long row.
    for (let angle = 196; angle < 214; angle += 4.4) painter.box(angle, 224, 0, [13, 20 + (angle % 3) * 3, 13], '#f3e8d2');
    for (let angle = 327; angle < 346; angle += 4.4) painter.box(angle, 224, 0, [13, 21 + (angle % 4) * 2, 13], '#f3e8d2');
  },
  // The stepped ruin with Ashoka's pillar on top.
  kotla(painter) {
    const stone = '#a98d6b';
    painter.box(24, 226, 0, [58, 9, 44], stone).box(24, 226, 9, [42, 9, 32], stone).box(24, 226, 18, [27, 8, 21], stone);
    painter.pillar(placeAt(24, 226, 26), 17, 1.2, 0.7, '#d7b98d', 10);
    for (let i = 0; i < 7; i++) painter.box(8 + i * 5.2, 206, 0, [10, i % 3 === 1 ? 6 : 13, 3], stone);
  },
  // Red, blue and yellow roofs in the style of the monasteries near by.
  mountainPavilion(painter) {
    const house = (degrees: number, width: number, floors: number, roof: string) => {
      const radius = 92;
      for (let floor = 0; floor < floors; floor++) {
        painter.box(degrees, radius, floor * 6, [width, 5.4, 15], floor % 2 ? '#f6ecd6' : '#efe0c2');
        painter.box(degrees, radius - 7.6, floor * 6 + 1.6, [width - 4, 2.8, 0.4], windows(), SHINE());
        for (let i = 0; i < 6; i++) {
          const at = placeAt(degrees, radius + 7.5, floor * 6 + 2.8).add(placeAt(degrees + 90, ((i + 0.5) / 6 - 0.5) * (width - 2)));
          painter.add(new THREE.BoxGeometry(2.9, 3.6, 0.3).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), '#a3302a');
          painter.add(new THREE.BoxGeometry(2.2, 2.9, 0.5).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), ...pane(at));
        }
        painter.box(degrees, radius - 0.5, floor * 6 + 5.4, [width + 3, 0.7, 19], roof);
      }
      const at = placeAt(degrees, radius, floors * 6 + 3);
      painter.add(new THREE.CylinderGeometry(0.42, 0.75, 5.5, 4, 1).rotateY(Math.PI / 4).scale(width, 1, 20).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), roof);
    };
    house(168, 24, 3, '#c43a30');
    house(192, 24, 3, '#c43a30');
    house(180, 26, 4, '#2d62b8');
    painter.pillar(placeAt(180, 92, 29), 7, 2.6, 0.2, '#eab63a', 4);
  },
  // Walls and towers along the ridge above the city, and the honeycomb front of the Hawa Mahal.
  fortOnHill(painter) {
    for (let angle = -40; angle < 24; angle += 3.4) {
      painter.box(angle, 436, 20, [28, 38 + Math.sin(angle * 0.3) * 5, 6], '#d9a26c');
      if (Math.round(angle / 3.4) % 3 === 0) painter.pillar(placeAt(angle, 434, 20), 49, 6, 5.4, '#c98f5c', 10);
    }
    const front = 58;
    for (let floor = 0; floor < 5; floor++) {
      const width = 46 - floor * 8;
      painter.box(front, 226, floor * 7, [width, 7, 9], floor % 2 ? '#e58a76' : '#dd7c69');
      for (let i = 0; i < width / 5 - 1; i++) {
        const at = placeAt(front, 221, floor * 7 + 1.5).add(placeAt(front + 90, (i + 1) * 5 - width / 2));
        painter.add(new THREE.BoxGeometry(2, 3.6, 0.6).rotateY(degToRad(front)).translate(at.x, at.y + 1.6, at.z), COLOURS.isDay ? '#fff1e4' : LIT, true);
      }
    }
  },
  // The white pod on two legs.
  mediaCentre(painter) {
    for (const degrees of [-6, 6]) painter.pillar(placeAt(degrees, 112), 20, 3.4, 3.4, '#eceef0', 14);
    const pod = (width: number, height: number, depth: number, back: number) => {
      const shape = new THREE.SphereGeometry(1, 28, 14).scale(width, height, depth);
      const at = placeAt(0, 109 + back, 25);
      return shape.translate(at.x, at.y, at.z);
    };
    painter.add(pod(24, 6.6, 9.5, 0), '#ffffff');
    // The long window towards the pitch.
    painter.add(pod(21.5, 3.7, 9, -1.8), COLOURS.isDay ? '#33506e' : '#bfe3ff', true);
    for (let i = -4; i <= 4; i++) painter.box(i * 2.2, 98.6 + Math.abs(i) * 0.62, 22.2, [0.35, 5.6, 0.5], '#ffffff');
    painter.box(0, 96, 0, [40, 7, 16], '#d9d9d2');
  },
  // Three floors of red brick and white balconies between two towers.
  lordsPavilion(painter) {
    const [brick, white] = ['#b4644a', '#f6f1e4'];
    for (let i = -3; i <= 3; i++) {
      const degrees = 180 + i * 7.4;
      painter.box(degrees, 92, 0, [12.6, 19, 16], brick);
      for (const y of [4.6, 10.4, 16]) painter.box(degrees, 83.2, y, [12.6, 1.1, 3.4], white);
      for (const y of [1.4, 7, 12.6]) painter.box(degrees, 83.8, y, [9, 2.6, 0.5], windows(), SHINE());
      painter.box(degrees, 92, 19, [12.6, 1.6, 17], white);
      // The street side: tall windows between pale bands.
      for (const y of [6.2, 12.4]) painter.box(degrees, 100.2, y, [12.7, 0.6, 0.5], white);
      for (const x of [-3.9, 0, 3.9]) {
        for (const y of [1.4, 7.8, 14]) {
          const at = placeAt(degrees, 100.1, y + 1.7).add(placeAt(degrees + 90, x));
          painter.add(new THREE.BoxGeometry(2.6, 4, 0.3).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), white);
          painter.add(new THREE.BoxGeometry(2, 3.4, 0.5).rotateY(degToRad(degrees)).translate(at.x, at.y, at.z), ...pane(at));
        }
      }
    }
    for (const side of [-1, 1]) {
      const degrees = 180 + side * 21;
      painter.box(degrees, 90, 0, [11, 27, 13], brick).box(degrees, 83.4, 9, [6, 9, 0.6], windows(), SHINE()).box(degrees, 90, 27, [12.4, 1.4, 14.4], white);
      painter.add(new THREE.ConeGeometry(8.4, 9, 4).rotateY(Math.PI / 4 + degToRad(degrees)).translate(...placeAt(degrees, 90, 32.8).toArray()), '#6e6a68');
    }
    painter.box(180, 96, 20, [30, 6, 10], brick).box(180, 90.6, 21.4, [24, 3, 0.5], windows(), SHINE());
  },
  // Ramparts on a green slope, the clock tower, and the lighthouse behind.
  galleFort(painter) {
    const stone = '#a39a86';
    for (let angle = -52; angle < 54; angle += 2.6) {
      painter.box(angle, 150, 0, [8.2, 15, 12], stone);
      if (Math.round(angle / 2.6) % 2 === 0) painter.box(angle, 146, 15, [3.4, 2, 2], stone);
    }
    const slope = [new THREE.Vector2(128, 0), new THREE.Vector2(137, 4), new THREE.Vector2(145, 11)];
    painter.add(new THREE.LatheGeometry(slope, 40, degToRad(-53), degToRad(107)), '#6fa257');
    for (const angle of [-50, -16, 20, 52]) painter.pillar(placeAt(angle, 146), 18, 15, 13, stone, 9);
    const clock = placeAt(-16, 147, 18);
    painter.pillar(clock, 25, 3.6, 3, '#efe4cc', 4).pillar(clock.clone().setY(43), 7, 3.6, 0.2, '#9c5a40', 4);
    painter.box(-16, 143.6, 35, [4, 4, 0.5], COLOURS.isDay ? '#ffffff' : '#fff3c4', true);
    painter.pillar(placeAt(30, 178), 38, 3, 2, '#ffffff', 12).pillar(placeAt(30, 178, 38), 4, 2, 2, windows(), 10, SHINE()).pillar(placeAt(30, 178, 42), 3, 2.4, 0.2, '#b4463a', 10);
    for (let i = 0; i < 26; i++) {
      const [angle, radius] = [-42 + (i * 37) % 86, 166 + ((i * 53) % 32)];
      painter.box(angle, radius, 6, [9, 7, 8], '#f1e2c6');
      painter.add(new THREE.ConeGeometry(7.4, 4, 4).rotateY(Math.PI / 4 + degToRad(angle)).translate(...placeAt(angle, radius, 15).toArray()), '#bd6248');
    }
  },
  // The Burj Khalifa on the horizon, and the sail of the Burj Al Arab.
  dubaiTower(painter) {
    const spire = placeAt(-12, 380);
    [[11, 46], [9, 40], [7, 36], [5, 32], [3, 28], [1.2, 34]].reduce((y, [width, height]) => {
      painter.pillar(spire.clone().setY(y!), height!, width!, width! * 0.92, '#b9c8d8', 6);
      painter.pillar(spire.clone().setY(y! + height! - 2), 1.4, width! + 0.3, width! + 0.3, COLOURS.isDay ? '#dfe9f2' : LIT, 6, true);
      return y! + height!;
    }, 0);
    const sail: number[] = [];
    const at = (along: number, y: number, out: number) => placeAt(30, 392 + out).add(placeAt(120, along, y));
    for (let i = 0; i < 12; i++) {
      const [a, b] = [i / 12, (i + 1) / 12];
      const edge = (part: number) => 26 * Math.sqrt(1 - part ** 1.6);
      sail.push(...at(-10, a * 92, 0), ...at(edge(a) - 10, a * 92, -8), ...at(-10, b * 92, 0), ...at(-10, b * 92, 0), ...at(edge(a) - 10, a * 92, -8), ...at(edge(b) - 10, b * 92, -8));
    }
    painter.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sail, 3)), '#ffffff');
    painter.bar(at(-10, 0, 0), at(-10, 108, 0), 1.2, '#dfe6ee');
  },
  cruiseShip(painter) {
    const [degrees, radius] = [72, 262];
    painter.box(degrees, radius, 0, [104, 9, 15], '#ffffff');
    for (let deck = 0; deck < 5; deck++) {
      painter.box(degrees, radius, 9 + deck * 4, [86 - deck * 9, 3.6, 13], '#ffffff');
      painter.box(degrees, radius - 6.7, 10 + deck * 4, [82 - deck * 9, 1.5, 0.3], windows(), SHINE());
    }
    painter.box(degrees, radius, 0, [105, 1.6, 15.4], '#1f5fa8');
    const funnel = placeAt(degrees, radius, 29).add(placeAt(degrees + 90, 16));
    painter.pillar(funnel, 11, 4, 3, '#d8453a', 10);
    for (const angle of [48, 96, 134]) {
      const sea = placeAt(angle, 236 + (angle % 7) * 9);
      painter.pillar(sea, 1.4, 1.6, 2.6, '#ffffff', 4);
      painter.add(new THREE.ConeGeometry(4.6, 14, 3).scale(1, 1, 0.12).translate(sea.x, 9, sea.z), '#ffffff');
    }
  },
  // Red and white, on the beach of the marina.
  lighthouse(painter) {
    const foot = placeAt(38, 216);
    for (let i = 0; i < 6; i++) painter.pillar(foot.clone().setY(i * 8), 8, 4.2 - i * 0.2, 4 - i * 0.2, i % 2 ? '#ffffff' : '#cf3b34', 12);
    painter.pillar(foot.clone().setY(48), 5, 3.4, 3.4, windows(), 12, SHINE()).pillar(foot.clone().setY(53), 4, 4, 0.3, '#cf3b34', 12);
    for (let i = 0; i < 9; i++) {
      const boat = placeAt(52 + i * 9, 228 + ((i * 29) % 60));
      painter.pillar(boat, 1.3, 1.2, 2.4, i % 2 ? '#2f7fc2' : '#d9a22e', 4);
      painter.add(new THREE.ConeGeometry(3.4, 10, 3).scale(1, 1, 0.12).translate(boat.x, 6.6, boat.z), '#fff4dc');
    }
  },
  // The members' building: glass boxes and white balconies between the tiers.
  clubhouse(painter) {
    for (let i = -4; i <= 4; i++) {
      painter.box(i * 5, 110.4, 25.3, [9, 2.4, 1], windows(), SHINE());
      painter.box(i * 5, 98.8, 12.2, [8.4, 0.9, 1.4], '#ffffff');
    }
    painter.box(0, 132, 0, [74, 30, 9], '#f3ede0');
    for (let i = -5; i <= 5; i++) painter.box(i * 2.9, 137, 0, [1.6, 27, 1.6], '#ffffff');
  },
  threeTierPavilion(painter) {
    for (let i = -6; i <= 6; i++) painter.box(i * 4.2, 114.6, 27.8, [7.2, 2.8, 0.8], windows(), SHINE());
  },
};

export function landmarks(ground: Ground): THREE.Object3D[] {
  const painter = new Painter();
  for (const name of ground.landmarks) PAINT[name](painter);
  return painter.meshes();
}

/** Bumps that are the same every time, so that a mountain never changes its shape. */
function rough(x: number, y: number): number {
  const at = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smoothstep(x - i, 0, 1), smoothstep(y - j, 0, 1)];
  return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
}
const bumps = (x: number, y: number, octaves = 5) => {
  let [sum, share, total] = [0, 1, 0];
  for (let i = 0; i < octaves; i++, share *= 0.52) {
    sum += rough(x * 2 ** i + i * 17, y * 2 ** i + i * 9) * share;
    total += share;
  }
  return sum / total;
};
/** Sharp crests, as on high mountains. */
const crests = (x: number, y: number) => {
  let [sum, share, total] = [0, 1, 0];
  for (let i = 0; i < 6; i++, share *= 0.5) {
    sum += (1 - Math.abs(rough(x * 2 ** i + i * 13, y * 2 ** i + i * 7) * 2 - 1)) ** 1.6 * share;
    total += share;
  }
  return sum / total;
};

export function hills(ground: Ground): THREE.Object3D[] {
  return (ground.hills ?? []).map(({ arc: [from, to], kind, height }, index) => {
    const across = Math.round((to - from) * 1.6);
    const up = kind === 'snow' || kind === 'table' ? 34 : 20;
    const [near, far] = kind === 'green' ? [335, 440] : kind === 'dry' ? [385, 480] : [380, 520];
    /** How high the land is at a place: along the arc and from the near edge to the far one. */
    const landAt = (part: number, rise: number) => {
      const degrees = lerp(from, to, part);
      const ends = smoothstep(part, 0, 0.16) * (1 - smoothstep(part, 0.84, 1));
      const [x, y] = [degrees * 0.075 + index * 31, rise * 2.4];
      if (kind === 'snow') return ends * height * rise ** 0.9 * (0.42 + 0.95 * crests(x * 1.15, y * 1.1));
      if (kind === 'green') return ends * height * Math.sin(Math.min(1, rise * 1.25) * 1.5708) * (0.35 + 0.95 * bumps(x * 1.2, y * 0.6));
      if (kind === 'dry') return ends * height * rise ** 0.8 * (0.3 + 0.95 * crests(x * 1.3, y * 0.9));
      // Flat on top, with the point of Devil's Peak on the left and Lion's Head on the right.
      const table = smoothstep(degrees, -34, -27) * (1 - smoothstep(degrees, 22, 30));
      const devil = Math.max(0, 1 - Math.abs(degrees - 44) / 15) * 0.93;
      const lion = Math.max(0, 1 - Math.abs(degrees + 53) / 10) * 0.62;
      const top = Math.max(table, devil, lion, 0.2);
      // Green slopes at the foot, then the cliff.
      const buttress = 0.13 * (crests(x * 4.5, y * 0.4) - 0.5);
      const cliff = smoothstep(rise + buttress, 0.52, 0.72);
      return ends * height * Math.min(top * (0.97 + bumps(x * 3, 4) * 0.04), top * (0.42 * smoothstep(rise, 0, 0.6) + 0.58 * cliff) + (crests(x * 3, y * 3) - 0.5) * 0.07 * (1 - cliff));
    };
    const places: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i <= across; i++) {
      for (let j = 0; j <= up; j++) {
        const at = placeAt(lerp(from, to, i / across), lerp(near, far, j / up), landAt(i / across, j / up));
        places.push(at.x, at.y - 0.4, at.z);
        if (i === across || j === up) continue;
        const a = i * (up + 1) + j;
        faces.push(a, a + 1, a + up + 1, a + 1, a + up + 2, a + up + 1);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    // Grass where it is flat, rock where it is steep, snow where it is high.
    const tint = { snow: ['#3f6b3c', '#59606b', '#f4f8ff'], green: ['#3f6f33', '#55803f', '#6f9450'], table: ['#4f7a40', '#8b8478', '#a39b8d'], dry: ['#8a7a4c', '#a88a5c', '#bd9c6c'] }[kind].map((hex) => toned(hex, 0.8));
    const air = new THREE.Color(COLOURS.fog);
    const normals = shape.getAttribute('normal');
    const colours: number[] = [];
    for (let i = 0; i < normals.count; i++) {
      const [x, y, z] = [places[i * 3]!, places[i * 3 + 1]!, places[i * 3 + 2]!];
      const level = Math.abs(normals.getY(i));
      const mottle = bumps(x * 0.06 + 50, z * 0.06 + y * 0.05, 3) - 0.5;
      const share = y / height;
      const colour = tint[0]!.clone().lerp(tint[1]!, smoothstep(kind === 'snow' ? share + mottle * 0.3 : 1 - level + mottle * 0.25, kind === 'snow' ? 0.16 : 0.2, kind === 'snow' ? 0.36 : 0.5));
      if (kind === 'snow') colour.lerp(tint[2]!, smoothstep(share + mottle * 0.3 + (level - 0.6) * 0.55, 0.36, 0.52));
      else colour.lerp(tint[2]!, smoothstep(share + mottle * 0.4, 0.45, 0.95) * 0.7);
      colour.multiplyScalar(0.85 + mottle * 0.7).lerp(air, COLOURS.isDay ? 0.2 : 0.1);
      colours.push(colour.r, colour.g, colour.b);
    }
    shape.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    return new THREE.Mesh(shape, matter({ side: THREE.DoubleSide, fog: false, roughness: 0.95 }, 0.12));
  });
}
