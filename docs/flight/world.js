// Wolkenflieger: Welt (Inseln, Meer, Himmel, Wolken, Baeume) und Ringstrecken.
import * as THREE from './three.module.min.js';

// ---------------------------------------------------------------- Rauschen
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x, z, oct = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += noise(x * f, z * f) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}
function ridged(x, z) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) {
    const n = 1 - Math.abs(noise(x * f, z * f) * 2 - 1);
    s += n * n * amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return s;
}
// Zufallszahlen mit festem Startwert (jedes Mal dieselbe Welt)
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- Inseln
const ISLANDS = [
  { x: 0, z: 0, r: 560, h: 250, ridge: 70 },
  { x: -1080, z: -620, r: 320, h: 120, ridge: 30 },
  { x: 950, z: -820, r: 300, h: 95, ridge: 20 },
  { x: 1120, z: 720, r: 340, h: 135, ridge: 30 },
  { x: -920, z: 930, r: 270, h: 85, ridge: 15 },
  { x: 220, z: 1260, r: 230, h: 70, ridge: 10 },
  { x: -1450, z: 120, r: 210, h: 60, ridge: 10 },
  { x: 1550, z: -60, r: 190, h: 55, ridge: 10 },
  { x: 380, z: -1250, r: 200, h: 60, ridge: 10 },
];

// Alles etwas zusammenruecken, damit eine Runde gut eine Minute dauert
const SCALE = 0.75;
for (const is of ISLANDS) {
  is.x *= SCALE;
  is.z *= SCALE;
  is.r *= SCALE;
}

function rawHeight(x, z) {
  let h = -38 + 10 * fbm(x / 400 + 7, z / 400 + 3);
  for (const is of ISLANDS) {
    const dx = x - is.x, dz = z - is.z;
    const t = Math.sqrt(dx * dx + dz * dz) / is.r;
    if (t >= 1.25) continue;
    const bump = t < 1 ? (1 - t * t) * (1 - t * t) : 0;
    const shore = Math.max(0, 1 - t / 1.25);
    h += is.h * bump * (0.55 + 0.9 * fbm(x / 260 + is.x, z / 260 + is.z)) + is.ridge * bump * bump * ridged(x / 170, z / 170) + 34 * shore * shore;
  }
  return h;
}

// ---------------------------------------------------------------- Strecken
// Punkte: [x, Hoehe, z]. Die Strecke ist eine geschlossene Runde.
export const COURSES = [
  {
    id: 'insel',
    name: 'Inselrunde',
    sub: 'Einmal um den grossen Berg',
    diff: 1,
    rings: 18,
    boost: 9,
    pts: [
      [0, 120, -780], [520, 100, -620], [820, 135, -160], [900, 85, 300], [640, 140, 720],
      [160, 95, 860], [-360, 70, 820], [-780, 115, 500], [-900, 90, 0], [-720, 135, -420], [-390, 105, -740],
    ],
  },
  {
    id: 'gipfel',
    name: 'Gipfelsturz',
    sub: 'Ueber den Gipfel, runter aufs Meer, durch die Schlucht',
    diff: 2,
    rings: 24,
    boost: 11,
    pts: [
      [-200, 225, -820], [40, 220, -380], [60, 210, 20], [180, 160, 380], [480, 90, 620],
      [900, 45, 640], [1260, 60, 320], [1200, 95, -180], [880, 60, -620], [460, 40, -980],
      [-80, 55, -1120], [-620, 85, -1020], [-1030, 90, -640], [-1180, 120, -140], [-860, 165, 220],
      [-520, 200, -160], [-430, 215, -560],
    ],
  },
];

for (const c of COURSES) {
  c.curve = new THREE.CatmullRomCurve3(c.pts.map((p) => new THREE.Vector3(p[0] * SCALE, p[1], p[2] * SCALE)), true, 'centripetal');
  c.length = c.curve.getLength();
  c.path = c.curve.getSpacedPoints(400);
  c.ringList = [];
  for (let i = 0; i < c.rings; i++) {
    const u = i / c.rings;
    c.ringList.push({ pos: c.curve.getPointAt(u), dir: c.curve.getTangentAt(u).normalize(), r: i === 0 ? 13 : 10 });
  }
}

// ---------------------------------------------------------------- Gelaende
export const WORLD = 4400;
const SEG = 260;

function buildHeights() {
  const n = SEG + 1;
  const h = new Float32Array(n * n);
  const cell = WORLD / SEG;
  const samples = [];
  for (const c of COURSES) for (const p of c.path) samples.push(p);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -WORLD / 2 + i * cell, z = -WORLD / 2 + j * cell;
      let y = rawHeight(x, z);
      if (y > -10) {
        // Unter der Strecke Platz lassen (Schlucht / Sattel)
        for (const p of samples) {
          const dx = x - p.x, dz = z - p.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 260 * 260) continue;
          const allowed = p.y - 32 + Math.max(0, Math.sqrt(d2) - 60) * 1.1;
          if (y > allowed) y = allowed;
        }
      }
      h[j * n + i] = y;
    }
  }
  return h;
}

export function buildWorld(scene) {
  const heights = buildHeights();
  const n = SEG + 1;
  const cell = WORLD / SEG;

  function groundHeight(x, z) {
    const fx = (x + WORLD / 2) / cell, fz = (z + WORLD / 2) / cell;
    if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return -40;
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const a = heights[j * n + i], b = heights[j * n + i + 1], c = heights[(j + 1) * n + i], d = heights[(j + 1) * n + i + 1];
    // gleiche Dreiecksaufteilung wie PlaneGeometry
    if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  // Gelaende-Mesh, kantig (Low-Poly) mit Farben nach Hoehe und Steilheit
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setY(k, heights[k]);
  geo.computeVertexNormals();
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  const fp = flat.attributes.position;
  const fnrm = flat.attributes.normal;
  const col = new Float32Array(fp.count * 3);
  const sand = new THREE.Color('#e9d8a6'), grass = new THREE.Color('#6cbf4a'), grass2 = new THREE.Color('#3f9a46'), rock = new THREE.Color('#8b8378'), snow = new THREE.Color('#f4f6fb'), sea = new THREE.Color('#3a7fa0');
  const tmp = new THREE.Color();
  for (let t = 0; t < fp.count; t += 3) {
    const y = (fp.getY(t) + fp.getY(t + 1) + fp.getY(t + 2)) / 3;
    const ny = fnrm.getY(t);
    const x = fp.getX(t), z = fp.getZ(t);
    if (y < -4) tmp.copy(sea).lerp(sand, Math.max(0, (y + 30) / 40));
    else if (y < 5) tmp.copy(sand);
    else if (ny < 0.72) tmp.copy(rock);
    else if (y > 205) tmp.copy(snow);
    else tmp.copy(grass).lerp(grass2, fbm(x / 90, z / 90, 2));
    if (y > 150 && y <= 205 && ny >= 0.72) tmp.lerp(rock, (y - 150) / 70);
    const shade = 0.92 + 0.16 * hash(Math.floor(x), Math.floor(z));
    for (let v = 0; v < 3; v++) {
      col[(t + v) * 3] = tmp.r * shade;
      col[(t + v) * 3 + 1] = tmp.g * shade;
      col[(t + v) * 3 + 2] = tmp.b * shade;
    }
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  scene.add(terrain);

  // Meer
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: '#2f8fbf', transparent: true, opacity: 0.82, shininess: 80, specular: '#bfe8ff' })
  );
  water.position.y = 0;
  scene.add(water);

  // Himmel: Farbverlauf und Sonne
  const skyGeo = new THREE.SphereGeometry(9000, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader:
      'uniform vec3 sun; varying vec3 vDir; void main(){ float h = clamp(vDir.y, -0.2, 1.0);' +
      ' vec3 zen = vec3(0.23,0.52,0.92); vec3 hor = vec3(0.78,0.89,0.98); vec3 c = mix(hor, zen, pow(max(h,0.0), 0.55));' +
      ' if (h < 0.0) c = mix(hor, vec3(0.55,0.75,0.88), -h*5.0);' +
      ' float s = max(dot(normalize(vDir), sun), 0.0); c += vec3(1.0,0.9,0.7) * (pow(s, 900.0) * 2.0 + pow(s, 12.0) * 0.25);' +
      ' gl_FragColor = vec4(c, 1.0); }',
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.Fog('#c6e2f7', 500, 3200);

  scene.add(new THREE.HemisphereLight('#dff1ff', '#5d7a4a', 1.4));
  const sunLight = new THREE.DirectionalLight('#fff4dc', 2.0);
  sunLight.position.set(450, 550, -700);
  scene.add(sunLight);

  const rand = rng(12345);

  // Abstand eines Punktes zu allen Strecken (fuer Wolken und Baeume)
  function nearCourse(x, y, z, dist) {
    for (const c of COURSES) for (const p of c.path) {
      const dx = x - p.x, dy = y - p.y, dz = z - p.z;
      if (dx * dx + dy * dy + dz * dz < dist * dist) return true;
    }
    return false;
  }

  // Baeume (Nadelbaeume, kantig)
  const treeCount = 2200;
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.7, 4, 5).translate(0, 2, 0);
  const crownGeo = new THREE.ConeGeometry(3.2, 9, 6).translate(0, 8, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: '#6b4a2f', flatShading: true }), treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: '#2f7d3a', flatShading: true }), treeCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v3 = new THREE.Vector3();
  const tc = new THREE.Color();
  let placed = 0;
  for (let tries = 0; tries < 40000 && placed < treeCount; tries++) {
    const x = (rand() - 0.5) * WORLD * 0.9, z = (rand() - 0.5) * WORLD * 0.9;
    const y = groundHeight(x, z);
    if (y < 6 || y > 175) continue;
    const e = 3;
    const slope = Math.abs(groundHeight(x + e, z) - groundHeight(x - e, z)) + Math.abs(groundHeight(x, z + e) - groundHeight(x, z - e));
    if (slope > 4) continue;
    if (fbm(x / 140, z / 140, 2) < 0.42) continue;
    const s = 0.7 + rand() * 0.9;
    q.setFromAxisAngle(v3.set(0, 1, 0), rand() * 6.28);
    m4.compose(v3.set(x, y - 0.5, z), q, sc.set(s, s * (0.8 + rand() * 0.5), s));
    trunks.setMatrixAt(placed, m4);
    crowns.setMatrixAt(placed, m4);
    crowns.setColorAt(placed, tc.setHSL(0.3 + rand() * 0.06, 0.45 + rand() * 0.2, 0.25 + rand() * 0.12));
    placed++;
  }
  trunks.count = crowns.count = placed;
  scene.add(trunks, crowns);

  // Wolken (Bausch aus Kugeln) - nicht direkt auf der Strecke
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMax = 900;
  const puffs = new THREE.InstancedMesh(puffGeo, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, emissive: '#8da4bd', emissiveIntensity: 0.35 }), puffMax);
  let pc = 0;
  for (let c = 0; c < 140 && pc < puffMax - 10; c++) {
    const cx = (rand() - 0.5) * WORLD * 1.2, cz = (rand() - 0.5) * WORLD * 1.2;
    const cy = 170 + rand() * 260;
    const size = 18 + rand() * 30;
    if (nearCourse(cx, cy, cz, size * 2.5 + 40)) continue;
    const k = 5 + Math.floor(rand() * 6);
    for (let i = 0; i < k; i++) {
      const s = size * (0.5 + rand() * 0.6);
      m4.compose(
        v3.set(cx + (rand() - 0.5) * size * 3, cy + (rand() - 0.3) * size * 0.6, cz + (rand() - 0.5) * size * 1.6),
        q.identity(),
        sc.set(s, s * 0.7, s)
      );
      puffs.setMatrixAt(pc++, m4);
    }
  }
  puffs.count = pc;
  scene.add(puffs);

  // Schwebende Felsinseln (Deko, mit Kollision)
  const floaters = [];
  const rockMat = new THREE.MeshLambertMaterial({ color: '#8a7a68', flatShading: true });
  const topMat = new THREE.MeshLambertMaterial({ color: '#69b84a', flatShading: true });
  for (let tries = 0; tries < 300 && floaters.length < 14; tries++) {
    const x = (rand() - 0.5) * 3000, z = (rand() - 0.5) * 3000;
    const r = 22 + rand() * 30;
    const y = Math.max(groundHeight(x, z) + 60, 110 + rand() * 150);
    if (nearCourse(x, y, z, r + 55)) continue;
    const g = new THREE.Group();
    const bottom = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.6, 7, 2).rotateX(Math.PI).translate(0, -r * 0.8, 0), rockMat);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r, 3, 7).translate(0, 1.5, 0), topMat);
    g.add(bottom, top);
    for (let i = 0; i < 3; i++) {
      const tr = new THREE.Mesh(crownGeo, crowns.material);
      const a = rand() * 6.28, d = rand() * r * 0.6;
      tr.position.set(Math.cos(a) * d, 2, Math.sin(a) * d);
      tr.scale.setScalar(0.7 + rand() * 0.5);
      g.add(tr);
    }
    g.position.set(x, y, z);
    g.rotation.y = rand() * 6;
    scene.add(g);
    floaters.push({ x, y, z, r, mesh: g, phase: rand() * 6 });
  }

  return { groundHeight, floaters, sunLight };
}
