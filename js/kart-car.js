// The 3D sports car for Vokal-Kart: an original design without any brand.
// Body and cabin are lofts (cross-sections strung along the car), everything else is small parts.
// The shapes are built once and shared by all cars; only the paint differs.
// Axes: z = forwards, y = up, x = sideways; the car stands on y = 0.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.min.js";

const WHEEL_R = 0.38, ARCH_R = 0.45;
const AXLE_REAR = -1.17, AXLE_FRONT = 1.2;
const REAR = -1.9, FRONT = 1.95;
const SPIN_SCALE = 0.35; // at the real rate the spokes seem to turn backwards at 60 frames/s

// Smooth curve through [z, value] pairs.
function profile(pairs){
  const slope = pairs.map((_, i) => {
    const a = pairs[Math.max(0, i - 1)], b = pairs[Math.min(pairs.length - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (z) => {
    let i = 0;
    while (i < pairs.length - 2 && z > pairs[i + 1][0]) i++;
    const [z0, v0] = pairs[i], [z1, v1] = pairs[i + 1], d = z1 - z0;
    const t = THREE.MathUtils.clamp((z - z0) / d, 0, 1), t2 = t * t, t3 = t2 * t;
    return v0 * (2 * t3 - 3 * t2 + 1) + slope[i] * d * (t3 - 2 * t2 + t) + v1 * (3 * t2 - 2 * t3) + slope[i + 1] * d * (t3 - t2);
  };
}

const deckY = profile([[-1.9, 0.82], [-1.65, 0.87], [-1.2, 0.89], [-0.6, 0.88], [0.3, 0.83], [0.9, 0.76], [1.4, 0.65], [1.75, 0.53], [1.95, 0.43]]);
const shoulderY = profile([[-1.9, 0.82], [-1.2, 0.95], [-0.5, 0.82], [0.3, 0.76], [1.15, 0.89], [1.6, 0.7], [1.95, 0.43]]);
const halfWidth = profile([[-1.9, 0.86], [-1.2, 0.98], [-0.35, 0.88], [0.4, 0.86], [1.2, 0.95], [1.6, 0.86], [1.95, 0.62]]);
const cabinY = profile([[-1.5, 0.87], [-1.0, 1.03], [-0.5, 1.17], [-0.1, 1.21], [0.3, 1.16], [0.7, 0.97], [1.0, 0.74]]);
const cabinWidth = profile([[-1.5, 0.42], [-1.0, 0.62], [-0.3, 0.74], [0.4, 0.71], [0.8, 0.61], [1.0, 0.5]]);

// Lower edge of the body; it rises in a circle over each wheel.
function sillY(z){
  let y = 0.2;
  [AXLE_REAR, AXLE_FRONT].forEach((axle) => {
    const d = Math.abs(z - axle);
    if (d < ARCH_R) y = Math.max(y, WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - d * d));
  });
  return y;
}

function range(from, to, steps){ return Array.from({ length: steps + 1 }, (_, i) => from + (to - from) * i / steps); }

// Loft over the stations zs. section(z) gives the right half outline [x, y] from the bottom edge to
// the centre line; pick(z, u) tells which material (0, 1 or 2) a face gets, u running from 0 at one
// bottom edge over 1 at the centre line. Returns one geometry per material.
const HALF = 20;
function loft(zs, section, pick, caps){
  const pos = [], index = [[], [], []], ring = HALF * 2 + 1;
  const outline = (z) => {
    const half = new THREE.SplineCurve(section(z).map(([x, y]) => new THREE.Vector2(x, y))).getPoints(HALF);
    half[HALF].x = 0;
    return half.concat(half.slice(0, HALF).reverse().map((p) => new THREE.Vector2(-p.x, p.y)));
  };
  zs.forEach((z) => outline(z).forEach((p) => pos.push(p.x, p.y, z)));
  const uOf = (k) => 1 - Math.abs(k + 0.5 - HALF) / HALF;
  for (let i = 0; i < zs.length - 1; i++) {
    for (let k = 0; k < ring - 1; k++) {
      const a = i * ring + k, b = a + 1, c = a + ring, d = c + 1;
      index[pick((zs[i] + zs[i + 1]) / 2, uOf(k))].push(a, b, c, b, d, c);
    }
  }
  // flat ends: own vertices, so the edge towards the sides stays crisp
  if (caps) [[zs[0], false], [zs[zs.length - 1], true]].forEach(([z, front]) => {
    const base = pos.length / 3, o = outline(z);
    o.forEach((p) => pos.push(p.x, p.y, z));
    for (let k = 0; k < HALF; k++) {
      const a = base + k, b = a + 1, c = base + ring - 1 - k, d = c - 1;
      const list = index[caps(front, (k + 0.5) / HALF)];
      if (front) list.push(a, b, c, b, d, c); else list.push(a, c, b, b, c, d);
    }
  });
  const full = new THREE.BufferGeometry();
  full.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  full.setIndex(index.flat());
  full.computeVertexNormals(); // over all materials together: no visible seam between them
  return index.map((list) => { const g = full.clone(); g.setIndex(list); return g; });
}

// One geometry out of many (position and normal only), to keep the number of draw calls low.
function merge(list){
  const pos = [], nor = [];
  list.forEach((geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    pos.push(g.attributes.position.array); nor.push(g.attributes.normal.array);
  });
  const join = (arrays) => {
    const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    let at = 0; arrays.forEach((a) => { out.set(a, at); at += a.length; });
    return out;
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(join(pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(join(nor), 3));
  return g;
}
function box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0){
  return new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
}
function pipe(r, len, x, y, z){ return new THREE.CylinderGeometry(r, r, len, 16).rotateX(Math.PI / 2).translate(x, y, z); }
const both = (make) => [make(1), make(-1)]; // left and right copy

function buildBody(){
  const zs = [REAR, REAR + 0.02, REAR + 0.06, ...range(-1.78, 1.8, 90), 1.86, 1.91, FRONT];
  // arch ends as own stations, else the wheel cut-outs get slanted sides
  [AXLE_REAR, AXLE_FRONT].forEach((a) => [-1, 1].forEach((s) => zs.push(a + s * (ARCH_R - 0.001), a + s * (ARCH_R + 0.001))));
  zs.sort((a, b) => a - b);
  const [paint, dark, lights] = loft(zs, (z) => {
    // the last centimetres at both ends are pulled in for a rounded edge
    const end = Math.min(z - REAR, FRONT - z), pull = 0.05 * Math.max(0, 1 - end / 0.08) ** 2;
    const w = halfWidth(z) - pull, s = shoulderY(z) - pull, h = deckY(z) - pull, y0 = sillY(z);
    return [[w - 0.04, y0], [w, y0 + (s - y0) * 0.45], [w - 0.02, y0 + (s - y0) * 0.8], [w - 0.11, s],
      [w - 0.32, (s + h) / 2], [0.3, h], [0, h + 0.012]];
  }, (z, u) => {
    if (z > 1.5 && z < 1.7 && u > 0.5 && u < 0.7) return 2;                        // headlights
    if (z > 1.42 && z < 1.76 && u > 0.45 && u < 0.75) return 1;                    // their dark frame
    if (z > -0.7 && z < -0.48 && u > 0.15 && u < 0.4) return 1;                    // air intakes behind the doors
    return u < 0.1 && sillY(z) < 0.21 ? 1 : 0;                                     // sills
  }, (front, u) => (u < (front ? 0.45 : 0.4) ? 1 : 0));
  return { paint, dark, lights };
}

function buildCabin(){
  const zs = [...range(-1.5, -0.56, 14), ...range(-0.5, 0.24, 12), ...range(0.3, 1.0, 14)];
  const [paint, glass] = loft(zs, (z) => {
    const b = cabinWidth(z), y0 = deckY(z) - 0.04, dh = Math.max(0.02, cabinY(z) - y0);
    return [[b, y0], [b * 0.97, y0 + dh * 0.35], [b * 0.84, y0 + dh * 0.8], [b * 0.58, y0 + dh * 0.97], [0, y0 + dh]];
  }, (z, u) => {
    if (z < -0.5) return u > 0.55 ? 1 : 0;                // rear window between painted pillars
    if (z < 0.27) return u > 0.45 ? 0 : 1;                // roof, side windows below
    return u > 0.45 && u < 0.55 ? 0 : 1;                  // windscreen, slim pillars, side windows
  });
  return { paint, glass };
}

function buildShapes(){
  const body = buildBody(), cabin = buildCabin();
  const paint = merge([body.paint, cabin.paint,
    ...both((s) => new THREE.SphereGeometry(0.1, 14, 10).scale(1.0, 0.6, 0.65).translate(s * 0.88, 0.95, 0.5)), // mirrors
  ]);
  const dark = merge([body.dark,
    box(1.2, 0.36, 3.2, 0, 0.36, -0.1),                                             // underbody behind the wheels
    box(1.56, 0.36, 1.36, 0, 0.4, 0.01),
    box(0.03, 0.62, 1.5, 0, 0.52, -1.1), box(0.03, 0.42, 0.9, 0, 0.4, 0.95), box(0.03, 0.3, 0.45, 0, 0.35, 1.6), // walls in the middle: no view through the wheel arches
    box(1.66, 0.035, 0.34, 0, 1.2, -1.72, 0.12),                                    // wing
    ...both((s) => box(0.03, 0.13, 0.38, s * 0.83, 1.18, -1.72)),
    ...both((s) => box(0.05, 0.36, 0.14, s * 0.5, 1.02, -1.68, 0.2)),
    box(1.4, 0.06, 0.2, 0, 0.2, -1.84),                                             // diffuser
    ...[-0.45, -0.15, 0.15, 0.45].map((x) => box(0.03, 0.14, 0.16, x, 0.27, -1.86)),
    box(1.3, 0.035, 0.24, 0, 0.19, 1.85),                                           // front splitter
    ...range(-1.32, -0.84, 4).map((z) => box(0.76, 0.03, 0.05, 0, cabinY(z) + 0.004, z, 0.3)), // engine cover slats
    ...both((s) => box(0.24, 0.025, 0.05, s * 0.74, 0.92, 0.5)),                    // mirror arms
    ...both((s) => pipe(0.07, 0.1, s * 0.34, 0.42, -1.89)),                         // inside of the exhausts
  ]);
  const chrome = merge(both((s) => new THREE.TorusGeometry(0.085, 0.022, 8, 20).translate(s * 0.34, 0.42, -1.93)));
  const red = merge([box(1.4, 0.045, 0.03, 0, 0.69, -1.905), ...both((s) => box(0.3, 0.1, 0.03, s * 0.58, 0.66, -1.905))]);

  const tyreLine = [[0.25, -0.14], [0.34, -0.15], [0.372, -0.12], [WHEEL_R, -0.06], [WHEEL_R, 0.06], [0.372, 0.12], [0.34, 0.15], [0.25, 0.14]];
  const tyre = merge([
    new THREE.LatheGeometry(tyreLine.map(([r, x]) => new THREE.Vector2(r, x)), 32).rotateZ(-Math.PI / 2),
    new THREE.CylinderGeometry(0.26, 0.26, 0.14, 24).rotateZ(Math.PI / 2),
  ]);
  const rimParts = [];
  both((s) => {
    rimParts.push(new THREE.TorusGeometry(0.255, 0.018, 8, 32).rotateY(Math.PI / 2).translate(s * 0.135, 0, 0));
    rimParts.push(new THREE.CylinderGeometry(0.055, 0.065, 0.05, 14).rotateZ(Math.PI / 2).translate(s * 0.115, 0, 0));
    for (let i = 0; i < 5; i++) [-0.13, 0.13].forEach((off) => {
      rimParts.push(new THREE.BoxGeometry(0.035, 0.23, 0.032).translate(s * 0.11, 0.14, 0).rotateX(i * Math.PI * 2 / 5 + off));
    });
  });
  return { paint, glass: cabin.glass, dark, chrome, red, white: body.lights, tyre, rim: merge(rimParts) };
}

// Small made-up surroundings that the paint and glass reflect: sky, horizon, grass, a bright sun.
function reflections(renderer){
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d"), sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, "#5fa9e0"); sky.addColorStop(0.4, "#d5ecf8"); sky.addColorStop(0.49, "#ffffff");
  sky.addColorStop(0.52, "#4a6b3c"); sky.addColorStop(1, "#2c3a28");
  g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#ffffff"; g.fillRect(40, 12, 70, 14); g.fillRect(170, 18, 50, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose(); pmrem.dispose();
  return env;
}

// Returns makeCar(color): a THREE.Group with turnWheels(distance, steer) in its userData.
export function carFactory(renderer){
  const shapes = buildShapes(), envMap = reflections(renderer);
  const mat = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap, ...extra });
  const shared = {
    glass: mat(0x0c1118, 0.6, 0.08), dark: mat(0x15171b, 0.2, 0.55), chrome: mat(0xd8dde2, 1, 0.2),
    tyre: mat(0x131416, 0, 0.9, { envMapIntensity: 0.4 }), rim: mat(0xc3c9d0, 0.9, 0.3),
    inside: new THREE.MeshBasicMaterial({ color: 0x0c0d10, side: THREE.BackSide }),
    red: new THREE.MeshBasicMaterial({ color: 0xff2418 }), white: new THREE.MeshBasicMaterial({ color: 0xf4fbff }),
  };
  return function makeCar(color){
    const car = new THREE.Group();
    car.add(new THREE.Mesh(shapes.paint, mat(color, 0.6, 0.3)));
    car.add(new THREE.Mesh(shapes.paint, shared.inside)); // the shell seen from inside, through the wheel arches
    ["glass", "dark", "chrome", "red", "white"].forEach((k) => car.add(new THREE.Mesh(shapes[k], shared[k])));
    const wheels = [];
    [AXLE_FRONT, AXLE_REAR].forEach((z) => both((s) => {
      const hub = new THREE.Group(), spin = new THREE.Group();
      hub.position.set(s * 0.8, WHEEL_R, z);
      spin.add(new THREE.Mesh(shapes.tyre, shared.tyre), new THREE.Mesh(shapes.rim, shared.rim));
      hub.add(spin); car.add(hub);
      wheels.push({ hub, spin, front: z > 0 });
    }));
    car.userData.turnWheels = (distance, steer) => wheels.forEach((w) => {
      w.spin.rotation.x = (w.spin.rotation.x + distance / WHEEL_R * SPIN_SCALE) % (Math.PI * 2);
      if (w.front) w.hub.rotation.y = steer; // positive = to the left, like the heading
    });
    return car;
  };
}
