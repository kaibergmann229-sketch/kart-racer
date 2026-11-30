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
// env: 'islands' (Inselwelt), 'cave' (Lavahoehle), 'canyon' (Felsschlucht)
// pts: [x, Hoehe, z] (Hoehle: + Breite, Hoehe des Tunnels; Schlucht: + Breite am Boden)
// items: Power-Up-Ringe auf Umwegen zwischen Ring "after" und dem naechsten.
export const LAVA_Y = 0;
export const CANYON_FLOOR = 0;
export const CANYON_RIM = 150;
const CANYON_SLOPE = 0.2;

export const COURSES = [
  {
    id: 'insel',
    name: 'Inselrunde',
    sub: 'Einmal um den grossen Berg',
    env: 'islands',
    diff: 1,
    rings: 18,
    boost: 9,
    scale: SCALE,
    items: [{ after: 4, side: 1, off: 110, up: -40 }, { after: 12, side: -1, off: 100, up: 35 }],
    pts: [
      [0, 120, -780], [520, 100, -620], [820, 135, -160], [900, 85, 300], [640, 140, 720],
      [160, 95, 860], [-360, 70, 820], [-780, 115, 500], [-900, 90, 0], [-720, 135, -420], [-390, 105, -740],
    ],
  },
  {
    id: 'kueste',
    name: 'Kuestenflug',
    sub: 'Durch die Inselschlucht und um die Felsnadeln',
    env: 'islands',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    stacks: true,
    items: [{ after: 5, side: -1, off: 85, up: 10 }, { after: 15, side: 1, off: 90, up: 12 }],
    pts: [
      [-600, 34, 0], [-220, 28, 40], [180, 26, -40], [560, 30, 10], [860, 28, 170], [1163, 22, -45],
      [920, 30, -320], [712, 24, -615], [460, 32, -640], [285, 22, -930], [-20, 30, -760],
      [-400, 26, -700], [-810, 24, -465], [-860, 34, -170],
    ],
  },
  {
    id: 'gipfel',
    name: 'Gipfelsturz',
    sub: 'Ueber den Gipfel und runter aufs Meer',
    env: 'islands',
    diff: 2,
    rings: 24,
    boost: 11,
    scale: SCALE,
    items: [{ after: 8, side: 1, off: 100, up: -10 }, { after: 18, side: -1, off: 90, up: 30 }],
    pts: [
      [-200, 225, -820], [40, 220, -380], [60, 210, 20], [180, 160, 380], [480, 90, 620],
      [900, 45, 640], [1260, 60, 320], [1200, 95, -180], [880, 60, -620], [460, 40, -980],
      [-80, 55, -1120], [-620, 85, -1020], [-1030, 90, -640], [-1180, 120, -140], [-860, 165, 220],
      [-520, 200, -160], [-430, 215, -560],
    ],
  },
  {
    id: 'lava',
    name: 'Lavahoehle',
    sub: 'Tunnel, Hallen und ein Lavasee',
    env: 'cave',
    diff: 3,
    rings: 20,
    boost: 10,
    scale: 1,
    items: [{ after: 3, side: 1, low: true }, { after: 9, side: -1, low: true }, { after: 15, side: 1, low: false }],
    pts: [
      [0, 29, 0, 42, 40], [260, 14, -90, 22, 18], [520, 19, -40, 30, 26], [660, 33, 200, 58, 46],
      [500, 13, 420, 20, 17], [230, 26, 400, 38, 36], [0, 15, 560, 26, 20], [-280, 30, 500, 52, 42],
      [-440, 13, 260, 20, 17], [-340, 26, 40, 38, 36], [-160, 15, -120, 24, 20],
    ],
  },
  {
    id: 'schlucht',
    name: 'Felsschlucht',
    sub: 'Eng, tief und kurvig',
    env: 'canyon',
    diff: 3,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 4, side: 1, low: true }, { after: 13, side: -1, low: true }],
    pts: [
      [0, 50, 0, 20], [350, 40, -80, 17], [650, 60, 40, 24], [830, 75, 320, 18], [700, 45, 610, 16],
      [400, 35, 710, 22], [150, 60, 560, 17], [-100, 85, 660, 25], [-400, 50, 610, 16],
      [-610, 40, 350, 20], [-560, 65, 60, 17], [-300, 45, -80, 19],
    ],
  },
];

const tmpA = new THREE.Vector3();
for (const c of COURSES) {
  const sc = c.scale || 1;
  c.curve = new THREE.CatmullRomCurve3(c.pts.map((p) => new THREE.Vector3(p[0] * sc, p[1], p[2] * sc)), true, 'centripetal');
  c.length = c.curve.getLength();
  c.path = c.curve.getSpacedPoints(400);
  // Feine Abtastung mit Breite/Hoehe fuer Tunnel und Schlucht
  const n = Math.round(c.length / 5);
  c.sP = [];
  c.sT = [];
  c.sN = [];
  c.sW = [];
  c.sH = [];
  const np = c.pts.length;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const p = c.curve.getPointAt(u);
    const t = c.curve.getTangentAt(u).normalize();
    const nr = new THREE.Vector3(-t.z, 0, t.x).normalize();
    const tp = c.curve.getUtoTmapping(u) * np;
    const a = Math.floor(tp) % np, b = (a + 1) % np;
    let f = tp - Math.floor(tp);
    f = f * f * (3 - 2 * f);
    const pa = c.pts[a], pb = c.pts[b];
    c.sP.push(p);
    c.sT.push(t);
    c.sN.push(nr);
    c.sW.push((pa[3] || 0) * (1 - f) + (pb[3] || 0) * f);
    c.sH.push((pa[4] || 0) * (1 - f) + (pb[4] || 0) * f);
  }
  c.ringList = [];
  for (let i = 0; i < c.rings; i++) {
    const u = i / c.rings;
    c.ringList.push({ pos: c.curve.getPointAt(u), dir: c.curve.getTangentAt(u).normalize(), r: i === 0 ? 13 : 10, u });
  }
}

export function nearestIdx(c, p, hint) {
  const n = c.sP.length;
  let best = -1, bd = Infinity;
  if (hint == null || hint < 0) {
    for (let i = 0; i < n; i++) {
      const d = c.sP[i].distanceToSquared(p);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  for (let o = -40; o <= 40; o++) {
    const i = (hint + o + n) % n;
    const d = c.sP[i].distanceToSquared(p);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// Punkt in Tunnel/Schlucht halten. Gibt { idx, hit } zurueck; hit: 'wall' | 'lava' | 'water' | 'ceil' | null
export function corridorFix(c, p, hint, margin) {
  const idx = nearestIdx(c, p, hint);
  const P = c.sP[idx], N = c.sN[idx];
  const dx = p.x - P.x, dz = p.z - P.z;
  let lat = dx * N.x + dz * N.z;
  const tx = dx - lat * N.x, tz = dz - lat * N.z;
  let hit = null;
  if (c.env === 'cave') {
    const w = c.sW[idx] * 0.86 - margin, h = c.sH[idx] * 0.86 - margin;
    let dy = p.y - P.y;
    const e = (lat / w) * (lat / w) + (dy / h) * (dy / h);
    if (e > 1) {
      const s = 1 / Math.sqrt(e);
      lat *= s;
      dy *= s;
      hit = 'wall';
    }
    p.y = P.y + dy;
    if (p.y < LAVA_Y + 1.5 + margin) {
      p.y = LAVA_Y + 1.5 + margin;
      hit = 'lava';
    }
  } else {
    const v = Math.max(0, p.y - CANYON_FLOOR);
    const wb = c.sW[idx] + v * CANYON_SLOPE - 1.5 - margin;
    if (Math.abs(lat) > wb) {
      lat = Math.sign(lat) * wb;
      hit = 'wall';
    }
    if (p.y < CANYON_FLOOR + 1.5 + margin) {
      p.y = CANYON_FLOOR + 1.5 + margin;
      hit = 'water';
    }
    if (p.y > CANYON_RIM - 6 - margin) {
      p.y = CANYON_RIM - 6 - margin;
      hit = hit || 'ceil';
    }
  }
  p.x = P.x + tx + lat * N.x;
  p.z = P.z + tz + lat * N.z;
  return { idx, hit };
}

// ---------------------------------------------------------------- Gelaende der Inselwelt
export const WORLD = 4400;
const SEG = 260;
const islandCourses = COURSES.filter((c) => c.env === 'islands');

function buildHeights() {
  const n = SEG + 1;
  const h = new Float32Array(n * n);
  const cell = WORLD / SEG;
  const samples = [];
  for (const c of islandCourses) for (const p of c.path) samples.push(p);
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

// Fels mit flacher Oberseite (fuer schwebende Inseln)
function floatingRockGeo(r, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // gleiche Position -> gleiche Verschiebung, damit keine Luecken entstehen
    const k = hash(Math.round(x * 10) + seed, Math.round(z * 10) + Math.round(y * 7));
    if (y > -r * 0.2) y = 0;
    else y = y * 1.7 - k * r * 0.25;
    const s = 0.9 + k * 0.2;
    p.setXYZ(i, x * s, y, z * s);
  }
  g.computeVertexNormals();
  return g;
}

function makeSky() {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      sun: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      zen: { value: new THREE.Color(0.23, 0.52, 0.92) },
      hor: { value: new THREE.Color(0.78, 0.89, 0.98) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader:
      'uniform vec3 sun; uniform vec3 zen; uniform vec3 hor; varying vec3 vDir; void main(){ float h = clamp(vDir.y, -0.2, 1.0);' +
      ' vec3 c = mix(hor, zen, pow(max(h,0.0), 0.55));' +
      ' if (h < 0.0) c = mix(hor, hor*0.75, -h*5.0);' +
      ' float s = max(dot(normalize(vDir), sun), 0.0); c += vec3(1.0,0.9,0.7) * (pow(s, 900.0) * 2.0 + pow(s, 12.0) * 0.25);' +
      ' gl_FragColor = vec4(c, 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

export function buildWorld(scene) {
  const heights = buildHeights();
  const n = SEG + 1;
  const cell = WORLD / SEG;
  const rand = rng(12345);
  const envs = {};
  const sky = makeSky();
  scene.add(sky);

  function groundHeight(x, z) {
    const fx = (x + WORLD / 2) / cell, fz = (z + WORLD / 2) / cell;
    if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return -40;
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const a = heights[j * n + i], b = heights[j * n + i + 1], c = heights[(j + 1) * n + i], d = heights[(j + 1) * n + i + 1];
    if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  // ============================================================ Inselwelt
  const isl = new THREE.Group();
  envs.islands = { group: isl, fog: new THREE.Fog('#c6e2f7', 500, 3200), bg: null, sky: true, zen: '#3b85eb', hor: '#c7e3fa' };
  {
    const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setY(k, heights[k]);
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
    isl.add(new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({ color: '#2f8fbf', transparent: true, opacity: 0.82, shininess: 80, specular: '#bfe8ff' })
    );
    isl.add(water);
    isl.add(new THREE.HemisphereLight('#dff1ff', '#5d7a4a', 1.4));
    const sun = new THREE.DirectionalLight('#fff4dc', 2.0);
    sun.position.set(450, 550, -700);
    isl.add(sun);
  }
  function nearCourse(x, y, z, dist) {
    for (const c of islandCourses) for (const p of c.path) {
      const dx = x - p.x, dy = y - p.y, dz = z - p.z;
      if (dx * dx + dy * dy + dz * dz < dist * dist) return true;
    }
    return false;
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v3 = new THREE.Vector3();
  const crownGeo = new THREE.ConeGeometry(3.2, 9, 6).translate(0, 8, 0);
  const crownMat = new THREE.MeshLambertMaterial({ color: '#2f7d3a', flatShading: true });
  {
    const treeCount = 2200;
    const trunkGeo = new THREE.CylinderGeometry(0.5, 0.7, 4, 5).translate(0, 2, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: '#6b4a2f', flatShading: true }), treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), treeCount);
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
    isl.add(trunks, crowns);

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
        m4.compose(v3.set(cx + (rand() - 0.5) * size * 3, cy + (rand() - 0.3) * size * 0.6, cz + (rand() - 0.5) * size * 1.6), q.identity(), sc.set(s, s * 0.7, s));
        puffs.setMatrixAt(pc++, m4);
      }
    }
    puffs.count = pc;
    isl.add(puffs);
  }
  // Schwebende Felsinseln (mit Kollision)
  const floaters = [];
  {
    const rockMat = new THREE.MeshLambertMaterial({ color: '#8a7a68', flatShading: true, side: THREE.DoubleSide });
    const topMat = new THREE.MeshLambertMaterial({ color: '#69b84a', flatShading: true, side: THREE.DoubleSide });
    for (let tries = 0; tries < 300 && floaters.length < 14; tries++) {
      const x = (rand() - 0.5) * 3000, z = (rand() - 0.5) * 3000;
      const r = 22 + rand() * 30;
      const y = Math.max(groundHeight(x, z) + 60, 110 + rand() * 150);
      if (nearCourse(x, y, z, r + 60)) continue;
      const g = new THREE.Group();
      const rockGeo = floatingRockGeo(r, floaters.length * 17);
      g.add(new THREE.Mesh(rockGeo, rockMat));
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.93, 1.6, 10).translate(0, 0.8, 0), topMat);
      g.add(top);
      for (let i = 0; i < 3; i++) {
        const tr = new THREE.Mesh(crownGeo, crownMat);
        const a = rand() * 6.28, d = rand() * r * 0.55;
        tr.position.set(Math.cos(a) * d, 0.5, Math.sin(a) * d);
        tr.scale.setScalar(0.7 + rand() * 0.5);
        g.add(tr);
      }
      g.position.set(x, y, z);
      g.rotation.y = rand() * 6;
      isl.add(g);
      floaters.push({ x, y, z, r, mesh: g, phase: rand() * 6 });
    }
  }
  scene.add(isl);

  // Felsnadeln und Felsboegen (nur fuer Strecken mit stacks)
  const stoneMat = new THREE.MeshLambertMaterial({ color: '#9a8c7c', flatShading: true });
  function buildStacks(c) {
    const g = new THREE.Group();
    const caps = [];
    const pillar = (x, z, r, top) => {
      const gy = Math.min(0, groundHeight(x, z)) - 5;
      const h = top - gy;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 1.25, h, 7, 3), stoneMat);
      m.position.set(x, gy + h / 2, z);
      m.rotation.y = x;
      const grass = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.8, 1.2, 7), crownMat);
      grass.position.set(x, top + 0.4, z);
      g.add(m, grass);
      caps.push({ a: new THREE.Vector3(x, gy, z), b: new THREE.Vector3(x, top, z), r: r * 1.05 });
    };
    const rl = c.ringList;
    for (let i = 1; i < rl.length; i++) {
      const a = rl[i].pos, b = rl[(i + 1) % rl.length].pos;
      const t = rl[i].dir;
      const nx = -t.z, nz = t.x;
      const nl = Math.hypot(nx, nz);
      if (i % 4 === 2) {
        // Felsbogen ueber dem Ring
        const side = 20;
        const top = a.y + 15;
        for (const s of [-1, 1]) pillar(a.x + (nx / nl) * side * s, a.z + (nz / nl) * side * s, 4.5, top);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(side * 2 + 9, 6, 9), stoneMat);
        lintel.position.set(a.x, top + 2, a.z);
        lintel.rotation.y = Math.atan2(-nz / nl, nx / nl);
        g.add(lintel);
        caps.push({ a: new THREE.Vector3(a.x - (nx / nl) * side, top + 2, a.z - (nz / nl) * side), b: new THREE.Vector3(a.x + (nx / nl) * side, top + 2, a.z + (nz / nl) * side), r: 4 });
      } else {
        // Felsnadeln im Slalom zwischen zwei Ringen
        const u1 = i + 1 < rl.length ? rl[i + 1].u : 1;
        const um = (rl[i].u + u1) / 2;
        const m = c.curve.getPointAt(um), mt = c.curve.getTangentAt(um);
        const mnx = -mt.z, mnz = mt.x, ml = Math.hypot(mnx, mnz);
        const s = i % 2 ? 1 : -1;
        pillar(m.x + (mnx / ml) * 26 * s, m.z + (mnz / ml) * 26 * s, 6 + (i % 3), Math.max(a.y, b.y) + 35 + (i % 5) * 8);
      }
    }
    return { group: g, caps };
  }

  // ============================================================ Lavahoehle
  function buildCave(c) {
    const g = new THREE.Group();
    const N = c.sP.length;
    const M = 28;
    const pos = [], col = [], idx = [];
    const basalt = new THREE.Color('#4a3c36'), basalt2 = new THREE.Color('#6e5a4c'), glow = new THREE.Color('#d8682e');
    const tmp = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const P = c.sP[i], Nr = c.sN[i];
      const w = c.sW[i], h = c.sH[i];
      const s = (i / N) * c.length;
      for (let j = 0; j < M; j++) {
        const a = (j / M) * Math.PI * 2;
        const r = 1.04 + 0.32 * noise(s / 22, j * 0.9) + 0.12 * noise(s / 6, j * 2.3);
        const lat = Math.cos(a) * w * r, dy = Math.sin(a) * h * r;
        const x = P.x + Nr.x * lat, y = P.y + dy, z = P.z + Nr.z * lat;
        pos.push(x, y, z);
        tmp.copy(basalt).lerp(basalt2, noise(s / 9, j * 1.7));
        tmp.lerp(glow, Math.max(0, Math.min(1, 1 - (y - LAVA_Y) / 35)) * 0.9);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      for (let j = 0; j < M; j++) {
        const j2 = (j + 1) % M;
        const a = i * M + j, b = i2 * M + j, cc = i2 * M + j2, d = i * M + j2;
        idx.push(a, b, d, b, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })));

    // Lava: leuchtendes, fliessendes Band unter der Strecke
    const lpos = [], lidx = [];
    for (let i = 0; i < N; i++) {
      const P = c.sP[i], Nr = c.sN[i], w = c.sW[i] * 1.5 + 10;
      lpos.push(P.x - Nr.x * w, LAVA_Y, P.z - Nr.z * w, P.x + Nr.x * w, LAVA_Y, P.z + Nr.z * w);
    }
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      lidx.push(i * 2, i2 * 2, i * 2 + 1, i2 * 2, i2 * 2 + 1, i * 2 + 1);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
    lg.setIndex(lidx);
    const lavaMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: 'varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float time; varying vec3 vW; varying float vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){ vec2 p = vW.xz * 0.045;
          float v = n(p + vec2(time*0.15, time*0.07)) * 0.6 + n(p*2.7 - vec2(time*0.2, -time*0.1)) * 0.4;
          vec3 c = mix(vec3(0.45,0.05,0.0), vec3(1.0,0.45,0.05), smoothstep(0.35,0.7,v));
          c = mix(c, vec3(1.0,0.9,0.4), smoothstep(0.75,0.9,v));
          float f = clamp((vD - 80.0) / 600.0, 0.0, 1.0);
          gl_FragColor = vec4(mix(c, vec3(0.16,0.04,0.02), f*0.8), 1.0); }`,
    });
    g.add(new THREE.Mesh(lg, lavaMat));

    // Tropfsteine an hohen Decken
    const coneGeo = new THREE.ConeGeometry(1, 1, 6).translate(0, -0.5, 0);
    const stMat = new THREE.MeshLambertMaterial({ color: '#4a3c34', flatShading: true });
    const r2 = rng(777);
    for (let i = 0; i < N; i += 3) {
      const h = c.sH[i];
      if (h < 24 || r2() < 0.4) continue;
      const P = c.sP[i], Nr = c.sN[i];
      const lat = (r2() * 2 - 1) * c.sW[i] * 0.6;
      const yTop = P.y + h * Math.sqrt(Math.max(0, 1 - (lat / c.sW[i]) ** 2)) * 1.05;
      const len = h * (0.08 + r2() * 0.14);
      const m = new THREE.Mesh(coneGeo, stMat);
      m.position.set(P.x + Nr.x * lat, yTop + 2, P.z + Nr.z * lat);
      m.scale.set(len * 0.25, len + 2, len * 0.25);
      g.add(m);
    }
    // Lavafaelle an den Waenden
    const fallMat = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    for (let k = 0; k < 9; k++) {
      const i = Math.floor(((k + 0.5) / 9) * N);
      const P = c.sP[i], Nr = c.sN[i], T = c.sT[i];
      const side = k % 2 ? 1 : -1;
      const w = c.sW[i] * 1.0, h = c.sH[i];
      const top = P.y + h * 0.5;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5, top - LAVA_Y), fallMat);
      m.position.set(P.x + Nr.x * w * side, (top + LAVA_Y) / 2, P.z + Nr.z * w * side);
      m.lookAt(m.position.x - Nr.x * side, m.position.y, m.position.z - Nr.z * side);
      g.add(m);
      const light = new THREE.PointLight('#ff7a2a', 900, 160, 1.6);
      light.position.set(P.x + Nr.x * w * 0.7 * side, top - 10, P.z + Nr.z * w * 0.7 * side);
      g.add(light);
    }
    // Funken, die aus der Lava aufsteigen
    const EM = 500;
    const ep = new Float32Array(EM * 3);
    const eBase = [];
    const r3 = rng(99);
    for (let e = 0; e < EM; e++) {
      const i = Math.floor(r3() * N);
      const P = c.sP[i], Nr = c.sN[i];
      const lat = (r3() * 2 - 1) * c.sW[i] * 0.8;
      eBase.push([P.x + Nr.x * lat, P.z + Nr.z * lat, P.y + c.sH[i] * 0.7, r3() * 100, 3 + r3() * 6]);
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    const dc = document.createElement('canvas');
    dc.width = dc.height = 32;
    const dx = dc.getContext('2d');
    const dg = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    dx.fillStyle = dg;
    dx.fillRect(0, 0, 32, 32);
    const em = new THREE.PointsMaterial({ color: '#ffb050', size: 1.1, map: new THREE.CanvasTexture(dc), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    em.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n gl_PointSize = min(gl_PointSize, 6.0);');
    };
    const embers = new THREE.Points(eg, em);
    embers.frustumCulled = false;
    g.add(embers);
    g.add(new THREE.HemisphereLight('#a08478', '#ff8a3a', 3.0));
    g.userData.update = (t) => {
      lavaMat.uniforms.time.value = t;
      for (let e = 0; e < EM; e++) {
        const b = eBase[e];
        const span = b[2] - LAVA_Y;
        const y = LAVA_Y + (((t * b[4] + b[3]) % span) + span) % span;
        ep[e * 3] = b[0] + Math.sin(t + b[3]) * 2;
        ep[e * 3 + 1] = y;
        ep[e * 3 + 2] = b[1];
      }
      eg.attributes.position.needsUpdate = true;
    };
    return g;
  }

  // ============================================================ Felsschlucht
  function buildCanyon(c) {
    const g = new THREE.Group();
    const N = c.sP.length;
    // Querschnitt: links oben -> Boden -> rechts oben
    const levels = 14;
    const prof = [];
    for (let l = 0; l <= levels; l++) prof.push({ side: -1, y: CANYON_RIM - (l / levels) * (CANYON_RIM - CANYON_FLOOR + 4) });
    for (let l = levels; l >= 0; l--) prof.push({ side: 1, y: CANYON_RIM - (l / levels) * (CANYON_RIM - CANYON_FLOOR + 4) });
    const M = prof.length;
    const pos = [], col = [], idx = [];
    const bands = ['#b5552f', '#d0794a', '#a8462a', '#e09a62', '#c46a3e', '#8f3b24', '#d8875a'].map((h) => new THREE.Color(h));
    const tmp = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const P = c.sP[i], Nr = c.sN[i];
      const s = (i / N) * c.length;
      for (let j = 0; j < M; j++) {
        const pr = prof[j];
        const v = Math.max(0, pr.y - CANYON_FLOOR);
        const nz = noise(s / 28 + pr.side * 50, pr.y / 16) * 9 + noise(s / 7 + pr.side * 20, pr.y / 5) * 3;
        const lat = pr.side * (c.sW[i] + v * CANYON_SLOPE + 1.5 + nz);
        pos.push(P.x + Nr.x * lat, pr.y, P.z + Nr.z * lat);
        const band = bands[Math.floor((pr.y + 400) / 11 + noise(s / 60, 3) * 1.5) % bands.length];
        tmp.copy(band).multiplyScalar(0.9 + 0.2 * noise(s / 5, pr.y / 3));
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      for (let j = 0; j < M - 1; j++) {
        const a = i * M + j, b = i2 * M + j, cc = i2 * M + j + 1, d = i * M + j + 1;
        idx.push(a, b, d, b, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })));
    // Fluss am Boden
    const rpos = [], ridx = [];
    for (let i = 0; i < N; i++) {
      const P = c.sP[i], Nr = c.sN[i], w = c.sW[i] + 6;
      rpos.push(P.x - Nr.x * w, CANYON_FLOOR + 0.3, P.z - Nr.z * w, P.x + Nr.x * w, CANYON_FLOOR + 0.3, P.z + Nr.z * w);
    }
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      ridx.push(i * 2, i2 * 2, i * 2 + 1, i2 * 2, i2 * 2 + 1, i * 2 + 1);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.setIndex(ridx);
    rg.computeVertexNormals();
    g.add(new THREE.Mesh(rg, new THREE.MeshPhongMaterial({ color: '#3f9fb5', shininess: 90, specular: '#e0f6ff', side: THREE.DoubleSide })));
    // Hochebene (nur von oben sichtbar, deckt die Schlucht von unten nicht zu)
    const plain = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#c98a55' }));
    plain.position.y = CANYON_RIM - 0.2;
    g.add(plain);
    // Tafelberge in der Ferne
    const r2 = rng(4242);
    const mesaMat = new THREE.MeshLambertMaterial({ color: '#b8653a', flatShading: true });
    for (let k = 0; k < 26; k++) {
      const a = r2() * Math.PI * 2, d = 1300 + r2() * 2200;
      const rr = 60 + r2() * 160, hh = 60 + r2() * 160;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.8, rr, hh, 7), mesaMat);
      m.position.set(Math.cos(a) * d + 100, CANYON_RIM + hh / 2, Math.sin(a) * d + 300);
      g.add(m);
    }
    g.add(new THREE.HemisphereLight('#fff0dc', '#8a4a2a', 1.3));
    const sun = new THREE.DirectionalLight('#fff0d0', 2.3);
    sun.position.set(-400, 700, 300);
    g.add(sun);
    return g;
  }

  // ============================================================ Power-Up-Ringe und Umwege
  for (const c of COURSES) {
    c.itemRings = (c.items || []).map((it) => {
      const r0 = c.ringList[it.after], r1 = c.ringList[(it.after + 1) % c.rings];
      let u1 = r1.u <= r0.u ? r1.u + 1 : r1.u;
      const um = ((r0.u + u1) / 2) % 1;
      const i = Math.floor(um * c.sP.length) % c.sP.length;
      const P = c.sP[i], Nr = c.sN[i], T = c.sT[i];
      let pos;
      if (c.env === 'islands') {
        pos = new THREE.Vector3(P.x + Nr.x * it.off * it.side, P.y + it.up, P.z + Nr.z * it.off * it.side);
        pos.y = Math.max(pos.y, Math.max(0, groundHeight(pos.x, pos.z)) + 20);
      } else if (c.env === 'cave') {
        const w = c.sW[i], h = c.sH[i];
        pos = new THREE.Vector3(P.x + Nr.x * w * 0.5 * it.side, it.low ? Math.max(LAVA_Y + 9, P.y - h * 0.45) : P.y + h * 0.45, P.z + Nr.z * w * 0.5 * it.side);
      } else {
        const y = it.low ? CANYON_FLOOR + 12 : P.y + 25;
        const w = c.sW[i] + (y - CANYON_FLOOR) * CANYON_SLOPE;
        pos = new THREE.Vector3(P.x + Nr.x * (w - 9) * it.side, y, P.z + Nr.z * (w - 9) * it.side);
      }
      // Umweg-Kurve fuer die Leuchtpunkte (nur Inselwelt)
      let guide = null;
      if (c.env === 'islands') {
        const a = r0.pos.clone().addScaledVector(r0.dir, 25), b = r1.pos.clone().addScaledVector(r1.dir, -25);
        guide = new THREE.CatmullRomCurve3([r0.pos.clone(), a, pos.clone(), b, r1.pos.clone()], false, 'centripetal');
      }
      return { pos, dir: T.clone(), r: 8, guide, after: it.after };
    });
    // Richtung am Power-Up-Ring entlang des Umwegs
    for (const ir of c.itemRings) if (ir.guide) {
      const u = 0.5;
      ir.dir = ir.guide.getTangentAt(u).normalize();
      ir.pos.copy(ir.guide.getPointAt(u));
    }
  }

  // ============================================================ Umschalten
  let active = null;
  let props = null;
  const built = {};
  function setEnv(c) {
    if (c.env === 'cave' || c.env === 'canyon') {
      if (!built[c.id]) {
        built[c.id] = c.env === 'cave' ? buildCave(c) : buildCanyon(c);
        scene.add(built[c.id]);
      }
    }
    if (c.stacks && !built[c.id]) {
      built[c.id] = buildStacks(c);
      scene.add(built[c.id].group);
    }
    isl.visible = c.env === 'islands';
    for (const [id, g] of Object.entries(built)) {
      const grp = g.group || g;
      grp.visible = id === c.id;
    }
    props = c.stacks ? built[c.id] : null;
    active = c;
    if (c.env === 'islands') {
      scene.fog = envs.islands.fog;
      sky.visible = true;
      sky.material.uniforms.zen.value.set('#3b85eb');
      sky.material.uniforms.hor.value.set('#c7e3fa');
      scene.background = null;
    } else if (c.env === 'canyon') {
      scene.fog = new THREE.Fog('#f0cfa6', 400, 3000);
      sky.visible = true;
      sky.material.uniforms.zen.value.set('#4a8ad8');
      sky.material.uniforms.hor.value.set('#f3d7b0');
      scene.background = null;
    } else {
      scene.fog = new THREE.Fog('#3a1408', 90, 700);
      sky.visible = false;
      scene.background = new THREE.Color('#3a1408');
    }
  }

  // Kollision mit der Umgebung. Gibt 'ground' | 'water' | 'rock' | 'wall' | 'lava' | 'ceil' | null zurueck
  function collide(k) {
    const c = active;
    if (c.env !== 'islands') {
      const r = corridorFix(c, k.pos, k.pathIdx, 0);
      k.pathIdx = r.idx;
      return r.hit;
    }
    let hit = null;
    const ground = groundHeight(k.pos.x, k.pos.z);
    const floor = Math.max(ground, 0) + 1.3;
    if (k.pos.y < floor) {
      k.pos.y = floor;
      hit = ground < 0 ? 'water' : 'ground';
    }
    for (const fl of floaters) {
      const dx = k.pos.x - fl.x, dz = k.pos.z - fl.z;
      const d = Math.hypot(dx, dz);
      if (d < fl.r && k.pos.y < fl.y + 2.5 && k.pos.y > fl.y - fl.r * 1.7 * (1 - d / fl.r)) {
        if (k.pos.y > fl.y - 3) k.pos.y = fl.y + 2.5;
        else {
          k.pos.x = fl.x + (dx / d) * (fl.r + 1);
          k.pos.z = fl.z + (dz / d) * (fl.r + 1);
        }
        hit = 'rock';
      }
    }
    if (props) {
      for (const cp of props.caps) {
        const ab = tmpA.copy(cp.b).sub(cp.a);
        const t = Math.max(0, Math.min(1, v3.copy(k.pos).sub(cp.a).dot(ab) / ab.lengthSq()));
        const closest = ab.multiplyScalar(t).add(cp.a);
        const d = k.pos.distanceTo(closest);
        if (d < cp.r + 1.2) {
          const nrm = v3.copy(k.pos).sub(closest);
          if (nrm.lengthSq() < 1e-6) nrm.set(0, 1, 0);
          nrm.normalize();
          k.pos.copy(closest).addScaledVector(nrm, cp.r + 1.25);
          hit = 'rock';
        }
      }
    }
    return hit;
  }

  function update(t) {
    for (const fl of floaters) fl.mesh.position.y = fl.y + Math.sin(t * 0.5 + fl.phase) * 1.5;
    if (active && built[active.id] && built[active.id].userData && built[active.id].userData.update) built[active.id].userData.update(t);
  }

  return { groundHeight, floaters, setEnv, collide, update, corridorFix };
}
