// Wolkenflieger: Welt (Inseln, Meer, Himmel, Wolken, Baeume) und Ringstrecken.
import * as THREE from './three.module.min.js';
import { buildLife } from './life.js';
import { THEMES } from './themes.js';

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

// Eiswelt: Gletscherberge
const ICE_ISLANDS = [
  { x: 0, z: 0, r: 430, h: 330, ridge: 90 },
  { x: 950, z: -550, r: 300, h: 160, ridge: 40 },
  { x: -950, z: 650, r: 280, h: 150, ridge: 40 },
  { x: 1050, z: 700, r: 260, h: 120, ridge: 30 },
  { x: -1100, z: -600, r: 300, h: 170, ridge: 40 },
  { x: 200, z: 1050, r: 220, h: 90, ridge: 20 },
  { x: -200, z: -1050, r: 240, h: 110, ridge: 20 },
];

function rawHeight(x, z, list = ISLANDS) {
  let h = -38 + 10 * fbm(x / 400 + 7, z / 400 + 3);
  for (const is of list) {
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
    scale: 0.6,
    items: [{ after: 4, side: 1, off: 110, up: -40 }, { after: 12, side: -1, off: 100, up: 35 }],
    pts: [
      [0, 120, -780], [520, 100, -620], [700, 95, -250], [1150, 80, -330], [1300, 100, 50],
      [1000, 125, 260], [640, 140, 720], [160, 95, 860], [-80, 80, 560], [-420, 90, 600],
      [-780, 115, 500], [-900, 90, 0], [-1250, 100, -250], [-1100, 120, -650], [-720, 135, -420],
      [-390, 105, -740],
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
      [0, 29, 0, 46, 43], [213, 14, -74, 28, 23], [426, 19, -33, 34, 29], [459, 22, -246, 28, 23], [672, 30, -295, 44, 37],
      [738, 33, -66, 62, 49], [574, 20, 123, 28, 23], [410, 13, 344, 28, 23], [189, 26, 328, 42, 39], [49, 18, 508, 30, 23],
      [-230, 30, 459, 56, 45], [-213, 15, 246, 28, 23], [-426, 13, 148, 28, 23], [-459, 26, -66, 42, 39], [-230, 15, -164, 28, 23],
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
    plug: 9, // Felsdurchgang zwischen Ring 9 und 10
    pts: [
      [0, 50, 0, 23], [287, 40, -66, 20], [492, 60, -246, 25], [697, 70, -148, 21], [681, 75, 98, 23],
      [508, 50, 246, 20], [656, 45, 459, 19], [451, 35, 623, 25], [205, 60, 492, 20], [0, 85, 623, 28],
      [-246, 50, 574, 19], [-369, 40, 369, 23], [-205, 55, 205, 21], [-459, 65, 49, 20], [-246, 45, -98, 22],
    ],
  },
  {
    id: 'weltall',
    name: 'Weltall',
    sub: 'Um Planeten, durch den Ring, durchs Asteroidenfeld',
    env: 'space',
    diff: 2,
    rings: 22,
    boost: 11,
    scale: 0.68,
    yscale: 0.8,
    items: [{ after: 3, side: 1, off: 90, up: 40 }, { after: 15, side: -1, off: 80, up: -30 }],
    pts: [
      [-500, 60, -300], [-200, 110, -470], [200, 150, -440], [520, 190, -120], [800, 180, -150],
      [1060, 150, -400], [1130, 150, -570], [1300, 150, -640], [1470, 150, -570], [1540, 150, -400],
      [1500, 0, 50], [800, -120, 470], [200, -80, 800], [-400, 0, 750], [-1000, 100, 800], [-1420, 120, 380], [-1000, 80, 100],
    ],
  },
  {
    id: 'eis',
    name: 'Gletscher',
    sub: 'Eistunnel, Gletscher und eine Eisburg',
    env: 'ice',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    tunnels: [[2, 4], [13, 15]],
    castle: 17,
    items: [{ after: 5, side: 1, off: 80, up: 15 }, { after: 18, side: -1, off: 85, up: 20 }],
    pts: [
      [-572, 70, -220], [-246, 45, -546], [158, 35, -581], [493, 55, -378], [792, 80, -493],
      [1012, 90, -220], [792, 70, -44], [669, 90, 132], [634, 60, 299], [370, 30, 528],
      [18, 35, 598], [-334, 70, 510], [-616, 120, 290], [-757, 95, 26],
    ],
  },
  {
    id: 'pc',
    name: 'Im Computer',
    sub: 'Winzig klein: unter der Grafikkarte, zwischen dem Arbeitsspeicher',
    env: 'pc',
    diff: 3,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 3, side: 1, off: 70, up: 40 }, { after: 16, side: -1, off: 60, up: 60 }],
    pts: [
      [650, 90, 250], [100, 80, 250], [-450, 90, 250], [-700, 200, 50], [-650, 330, -350], [-300, 380, -250],
      [-250, 330, -560], [-60, 230, -690], [35, 150, -560], [35, 115, -420], [35, 110, -250], [35, 110, -110], [110, 125, 50], [400, 160, 20], [780, 200, 0],
    ],
  },
  {
    id: 'dschungel',
    name: 'Dschungel-Tempel',
    sub: 'Riesenbaeume, Tempeltore, Wasserfaelle',
    env: 'jungle',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 4, side: 1, off: 70, up: 20 }, { after: 16, side: -1, off: 70, up: 25 }],
    pts: [
      [-520, 70, -120], [-336, 60, -384], [-48, 85, -480], [120, 70, -280], [320, 90, -480],
      [544, 75, -336], [496, 75, -144], [280, 80, 40], [528, 65, 200], [336, 80, 400],
      [32, 95, 496], [-120, 80, 304], [-264, 75, 480], [-496, 90, 200],
    ],
  },
  {
    id: 'wueste',
    name: 'Pyramiden',
    sub: 'Quer durch die grosse Pyramide, Sandsturm, Oase',
    env: 'desert',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 7, side: 1, off: 80, up: 30 }, { after: 15, side: -1, off: 80, up: 25 }],
    pts: [
      [-406, 40, 0], [-203, 40, 0], [0, 40, 0], [203, 40, 0], [406, 40, 0],
      [624, 70, -156], [546, 90, -390], [312, 70, -351], [195, 90, -585], [468, 110, -741],
      [117, 90, -819], [-234, 80, -663], [-156, 60, -429], [-429, 70, -390], [-663, 60, -312],
      [-624, 50, -94],
    ],
  },
  {
    id: 'stadt',
    name: 'Nachtstadt',
    sub: 'Zwischen leuchtenden Hochhaeusern und Bruecken',
    env: 'city',
    diff: 3,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 5, side: 1, off: 50, up: 30 }, { after: 14, side: -1, off: 50, up: 30 }],
    pts: [
      [-630, 80, -90], [-405, 60, -405], [-90, 120, -504], [180, 90, -315], [0, 70, -135],
      [270, 60, 0], [540, 100, 180], [315, 120, 315], [450, 140, 495], [90, 90, 585],
      [-180, 60, 342], [-135, 100, 135], [-405, 110, 225], [-675, 90, 135],
    ],
  },
  {
    id: 'tiefsee',
    name: 'Unterwasserwelt',
    sub: 'Korallen, Schiffswrack, Wale',
    env: 'ocean',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 6, side: 1, off: 60, up: 20 }, { after: 15, side: -1, off: 60, up: -20 }],
    pts: [
      [0, 60, -350], [0, 60, -175], [0, 60, 0], [0, 60, 175], [0, 60, 350],
      [228, 110, 570], [456, 90, 342], [646, 150, 532], [760, 90, 228], [532, 70, 114],
      [684, 70, -152], [570, 70, -380], [342, 100, -266], [228, 100, -608],
    ],
  },
  {
    id: 'sturm',
    name: 'Gewittersturm',
    sub: 'Blitze, Regen und ein riesiger Tornado',
    env: 'storm',
    diff: 3,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 4, side: 1, off: 60, up: 20 }, { after: 15, side: -1, off: 60, up: 20 }],
    pts: [
      [-598, 120, 0], [-414, 150, -414], [-138, 170, -414], [0, 180, -598], [276, 150, -552],
      [414, 140, -368], [644, 120, -230], [589, 110, 0], [386, 90, 276], [230, 110, 92],
      [138, 120, 230], [-110, 150, 239], [-184, 160, 460], [-414, 170, 552], [-626, 140, 350],
    ],
  },
  {
    id: 'kueche',
    name: 'Riesen-Küche',
    sub: 'Winzig klein: durch den Tassenhenkel und unter dem Tisch',
    env: 'kitchen',
    diff: 2,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 6, side: 1, off: 50, up: 20 }, { after: 15, side: -1, off: 50, up: 30 }],
    pts: [
      [-700, 420, -380], [-330, 440, -540], [0, 440, -590], [330, 420, -520], [700, 300, -150],
      [600, 170, 300], [250, 70, 160], [-250, 70, 160], [-480, 160, 360], [-200, 320, 470],
      [120, 390, 380], [60, 400, 230], [-300, 380, 60],
    ],
  },
  {
    id: 'suess',
    name: 'Süßigkeitenland',
    sub: 'Donut-Tore, Zuckerstangen, Schokoladensee',
    env: 'candy',
    diff: 1,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 5, side: 1, off: 60, up: 20 }, { after: 16, side: -1, off: 60, up: 20 }],
    pts: [
      [-444, 80, -148], [-259, 120, -407], [37, 150, -459], [222, 100, -259], [407, 120, -407],
      [518, 80, -185], [333, 60, -37], [481, 90, 185], [296, 120, 333], [222, 140, 518],
      [-74, 90, 444], [-148, 70, 222], [-333, 90, 333], [-518, 110, 111],
    ],
  },
  {
    id: 'uhrwerk',
    name: 'Uhrwerk-Turm',
    sub: 'Zahnräder, Pendel und eine Riesenuhr',
    env: 'clock',
    diff: 3,
    rings: 22,
    boost: 10,
    scale: 1,
    items: [{ after: 6, side: 1, off: 40, up: 20 }, { after: 14, side: -1, off: 40, up: 20 }],
    pts: [
      [-460, 150, -420], [0, 200, -530], [250, 240, -250], [430, 270, -430], [560, 330, -150],
      [300, 380, 50], [540, 420, 250], [430, 460, 430], [150, 500, 300], [0, 540, 530],
      [-430, 580, 420], [-300, 560, 150], [-560, 470, -30], [-520, 320, -280],
    ],
  },
];

const tmpA = new THREE.Vector3();
for (const c of COURSES) {
  const sc = c.scale || 1;
  c.curve = new THREE.CatmullRomCurve3(c.pts.map((p) => new THREE.Vector3(p[0] * sc, p[1] * (c.yscale || 1), p[2] * sc)), true, 'centripetal');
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

// ---------------------------------------------------------------- Hindernisse (Weltall, Eis, PC)
// Kugeln {p, r}, Kapseln {a, b, r}, Kisten {c, u, v, h:[hu, hy, hv]} (u, v waagerecht)
function mkBox(cx, cy, cz, hu, hy, hv, ux = 1, uz = 0, extra = {}) {
  const l = Math.hypot(ux, uz);
  ux /= l;
  uz /= l;
  return Object.assign({ c: new THREE.Vector3(cx, cy, cz), u: new THREE.Vector3(ux, 0, uz), v: new THREE.Vector3(-uz, 0, ux), h: [hu, hy, hv] }, extra);
}
function mkCap(ax, ay, az, bx, by, bz, r, extra = {}) {
  return Object.assign({ a: new THREE.Vector3(ax, ay, az), b: new THREE.Vector3(bx, by, bz), r }, extra);
}

function layoutSpace(c) {
  const k = c.scale;
  const planets = [
    { p: [0, 0, 0], r: 320, pal: ['#c8552e', '#e8904a', '#9a3a20', '#f0b070', '#b8442a'] },
    { p: [1300, 150, -400], r: 200, pal: ['#2f8f9a', '#5fc0c0', '#1f6a7a', '#a0e0d8'], ring: [280, 480] },
    { p: [600, -200, 700], r: 90, pal: ['#7a6a8a', '#9a8aaa', '#5a4a6a'] },
    { p: [-1100, 100, 500], r: 160, pal: ['#d8ecff', '#a8cff0', '#ffffff', '#88b0d8'] },
  ].map((pl) => ({ ...pl, p: new THREE.Vector3(pl.p[0] * k, pl.p[1] * k, pl.p[2] * k), r: pl.r * k, ring: pl.ring && pl.ring.map((x) => x * k) }));
  const spheres = planets.map((pl) => ({ p: pl.p, r: pl.r, color: pl.pal[0] }));
  // Asteroidenfeld zwischen Mond und Eisplanet
  const r = rng(321);
  const asteroids = [];
  const u0 = c.ringList[12].u, u1 = c.ringList[16].u;
  for (let tries = 0; tries < 2000 && asteroids.length < 150; tries++) {
    const u = u0 + (u1 - u0) * r();
    const P = c.curve.getPointAt(u);
    const dir = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const d = 28 + r() * 120;
    const pos = P.clone().addScaledVector(dir, d);
    const rad = 4 + r() * r() * 20;
    const idx = nearestIdx(c, pos, -1);
    if (c.sP[idx].distanceTo(pos) < rad + 20) continue;
    asteroids.push({ p: pos, r: rad, rot: r() * 6 });
  }
  for (const a of asteroids) spheres.push({ p: a.p, r: a.r * 0.9 });
  c.col = { spheres, caps: [], boxes: [], tunnels: [] };
  c.deco = { planets, asteroids };
  c.bounds = { center: new THREE.Vector3(150, 0, 150), r: 2200 };
}

function layoutIce(c) {
  const N = c.sP.length;
  const tunnels = c.tunnels.map(([a, b]) => ({
    i0: Math.floor(c.ringList[a].u * N) - 8,
    i1: Math.floor(c.ringList[b].u * N) + 8,
    w: 27,
    h: 20,
  }));
  // Eisburg um einen Ring herum
  const ring = c.ringList[c.castle];
  const P = ring.pos;
  const T = new THREE.Vector3(ring.dir.x, 0, ring.dir.z).normalize();
  const Nn = new THREE.Vector3(-T.z, 0, T.x);
  const at = (a, l) => P.clone().addScaledVector(T, a).addScaledVector(Nn, l);
  const bottom = P.y - 40, top = P.y + 30, gateTop = P.y + 18;
  const hy = (top - bottom) / 2, cy = (top + bottom) / 2;
  const boxes = [];
  const L = 75, A = 70, gate = 17, th = 5;
  for (const a of [-A, A]) {
    for (const s of [-1, 1]) {
      const m = at(a, s * (gate + L) / 2);
      boxes.push(mkBox(m.x, cy, m.z, th, hy, (L - gate) / 2, T.x, T.z, { kind: 'wall' }));
    }
    const m = at(a, 0);
    boxes.push(mkBox(m.x, (gateTop + top) / 2, m.z, th, (top - gateTop) / 2, gate, T.x, T.z, { kind: 'wall' }));
  }
  for (const s of [-1, 1]) {
    const m = at(0, s * L);
    boxes.push(mkBox(m.x, cy, m.z, A, hy, th, T.x, T.z, { kind: 'wall' }));
  }
  const caps = [];
  for (const a of [-A, A]) for (const s of [-1, 1]) {
    const m = at(a, s * L);
    caps.push(mkCap(m.x, bottom, m.z, m.x, top + 28, m.z, 14, { kind: 'tower' }));
  }
  const keep = at(0, 47);
  caps.push(mkCap(keep.x, bottom, keep.z, keep.x, top + 55, keep.z, 17, { kind: 'keep' }));
  c.col = { spheres: [], caps, boxes, tunnels };
  c.deco = { castle: { P, T, N: Nn, top, bottom }, plateau: { x: P.x, z: P.z, r: 125, y: bottom + 3 } };
}

function layoutPC(c) {
  const boxes = [];
  const B = (cx, cy, cz, hx, hy, hz, kind, color) => boxes.push(mkBox(cx, cy, cz, hx, hy, hz, 1, 0, { kind, color }));
  B(-300, 150, -250, 100, 120, 80, 'fins', '#c9ced6'); // CPU-Kuehler
  for (const x of [-40, 10, 60, 110]) B(x, 100, -250, 5, 100, 150, 'ram', '#1d2330');
  B(100, 200, 250, 350, 35, 130, 'gpu', '#2a2d36');
  B(650, 125, -450, 175, 125, 150, 'psu', '#15171c');
  B(-200, 15, 120, 60, 15, 60, 'chip', '#3a4250');
  B(-820, 60, -300, 60, 60, 200, 'io', '#555a66');
  B(100, 6, 250, 320, 6, 8, 'slot', '#20242c');
  const caps = [];
  const r = rng(55);
  const clusters = [[-520, -420], [300, -220], [-560, 420], [520, 450]];
  for (const [x0, z0] of clusters) for (let i = 0; i < 7; i++) {
    const x = x0 + (r() - 0.5) * 120, z = z0 + (r() - 0.5) * 120;
    caps.push(mkCap(x, 0, z, x, 38 + r() * 20, z, 9, { kind: 'cap' }));
  }
  // Kabel vom Netzteil
  const cables = [
    [[600, 250, -400], [470, 430, -280], [300, 4, -150]],
    [[720, 250, -500], [660, 430, -660], [430, 4, -700]],
  ].map((pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))));
  for (const cv of cables) {
    const pts = cv.getPoints(16);
    for (let i = 0; i < pts.length - 1; i++) caps.push(mkCap(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z, 10, { kind: 'cable' }));
  }
  c.col = { spheres: [], caps, boxes, tunnels: [] };
  c.deco = { cables };
  c.box = { min: new THREE.Vector3(-900, 0, -760), max: new THREE.Vector3(900, 700, 610) };
}

// Hindernis-Pruefung (gibt true zurueck und schiebt p hinaus, wenn es steckt)
const tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
function pushOut(col, p, m) {
  let hit = false;
  for (const s of col.spheres) {
    const d = p.distanceTo(s.p);
    if (d < s.r + m) {
      tmpB.copy(p).sub(s.p);
      if (tmpB.lengthSq() < 1e-6) tmpB.set(0, 1, 0);
      p.copy(s.p).addScaledVector(tmpB.normalize(), s.r + m + 0.05);
      hit = true;
    }
  }
  for (const cp of col.caps) {
    const ab = tmpB.copy(cp.b).sub(cp.a);
    const t = Math.max(0, Math.min(1, tmpC.copy(p).sub(cp.a).dot(ab) / ab.lengthSq()));
    const closest = ab.multiplyScalar(t).add(cp.a);
    if (p.distanceTo(closest) < cp.r + m) {
      const nrm = tmpC.copy(p).sub(closest);
      if (nrm.lengthSq() < 1e-6) nrm.set(0, 1, 0);
      p.copy(closest).addScaledVector(nrm.normalize(), cp.r + m + 0.05);
      hit = true;
    }
  }
  for (const b of col.boxes) {
    const d = tmpB.copy(p).sub(b.c);
    const du = d.dot(b.u), dv = d.dot(b.v), dy = d.y;
    const pu = b.h[0] + m - Math.abs(du), py = b.h[1] + m - Math.abs(dy), pv = b.h[2] + m - Math.abs(dv);
    if (pu > 0 && py > 0 && pv > 0) {
      if (pu <= py && pu <= pv) p.addScaledVector(b.u, Math.sign(du || 1) * (pu + 0.05));
      else if (pv <= py) p.addScaledVector(b.v, Math.sign(dv || 1) * (pv + 0.05));
      else p.y += Math.sign(dy || 1) * (py + 0.05);
      hit = true;
    }
  }
  return hit;
}
export function pointBlocked(c, p, m) {
  if (!c.col) return false;
  return pushOut(c.col, p.clone(), m);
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
    // Felsvorsprung mit Felsbogen: der Ring haengt in der Mitte des Bogens
    for (const pg of c.plugs || []) {
      if (idx < pg.i0 - 8 || idx > pg.i1 + 8) continue;
      const m = margin + 1;
      let dy = p.y - P.y;
      const inArch = idx >= pg.i0 && idx <= pg.i1;
      // Bogen (nur in seiner Tiefe): fest zwischen aussen-Rechteck und Loch
      if (inArch && Math.abs(lat) < pg.ow + m && dy > -pg.h - 4 - m && dy < pg.top + m) {
        const e = (lat / (pg.w - m)) ** 2 + (dy / (pg.h - m)) ** 2;
        if (e > 1) {
          const sc = 1 / Math.sqrt(e);
          const opts = [
            [Math.hypot(lat - lat * sc, dy - dy * sc), lat * sc, dy * sc],
            [Math.abs(pg.ow + m - Math.abs(lat)), Math.sign(lat || 1) * (pg.ow + m), dy],
            [Math.abs(pg.top + m - dy), lat, pg.top + m],
          ];
          opts.sort((u, v) => u[0] - v[0]);
          lat = opts[0][1];
          dy = opts[0][2];
          hit = 'wall';
        }
      }
      // Vorsprung: Platte von der Wand (Seite pg.side) bis unter den Bogen
      const sl = lat * pg.side;
      const yTop = -pg.h - 2, yBot = yTop - pg.thick;
      if (idx >= pg.i0 - 3 && idx <= pg.i1 + 3 && sl > -pg.ow - 4 - m && dy < yTop + m && dy > yBot - m) {
        const up = yTop + m - dy, down = dy - (yBot - m), side = sl - (-pg.ow - 4 - m);
        if (up <= down && up <= side) dy = yTop + m;
        else if (down <= side) dy = yBot - m;
        else lat = (-pg.ow - 4 - m) * pg.side;
        hit = hit || 'wall';
      }
      p.y = P.y + dy;
    }
  }
  p.x = P.x + tx + lat * N.x;
  p.z = P.z + tz + lat * N.z;
  return { idx, hit };
}

// ---------------------------------------------------------------- Gelaende der Inselwelt
for (const c of COURSES) {
  if (c.plug != null) {
    const seg = c.sP.length / c.rings;
    // Felsbogen auf einem Vorsprung, genau beim Ring plug + 1
    const ic = Math.round((c.plug + 1) * seg);
    c.plugs = [{ i0: ic - 2, i1: ic + 2, ic, w: 17, h: 15, ow: 32, top: 32, thick: 9, side: 1 }];
  }
  if (THEMES[c.env]) THEMES[c.env].layout(c);
  else if (c.env === 'space') layoutSpace(c);
  else if (c.env === 'ice') layoutIce(c);
  else if (c.env === 'pc') layoutPC(c);
}

export const WORLD = 4400;
const SEG = 260;
const islandCourses = COURSES.filter((c) => c.env === 'islands');

function buildHeights(list = ISLANDS, courses = islandCourses) {
  const n = SEG + 1;
  const h = new Float32Array(n * n);
  const cell = WORLD / SEG;
  const samples = [];
  for (const c of courses) for (const p of c.path) samples.push(p);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -WORLD / 2 + i * cell, z = -WORLD / 2 + j * cell;
      let y = rawHeight(x, z, list);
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
      // Sockel: Gletscherberg unter der Eisburg
      for (const c of courses) {
        const pl = c.deco && c.deco.plateau;
        if (!pl) continue;
        const d = Math.hypot(x - pl.x, z - pl.z);
        const top = d < pl.r ? pl.y : pl.y - (d - pl.r) * 0.75 + 6 * fbm(x / 40, z / 40, 2);
        if (y < top) y = top;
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
      sunC: { value: new THREE.Color(1.0, 0.9, 0.7) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader:
      'uniform vec3 sun; uniform vec3 zen; uniform vec3 hor; uniform vec3 sunC; varying vec3 vDir; void main(){ float h = clamp(vDir.y, -0.2, 1.0);' +
      ' vec3 c = mix(hor, zen, pow(max(h,0.0), 0.55));' +
      ' if (h < 0.0) c = mix(hor, hor*0.75, -h*5.0);' +
      ' float s = max(dot(normalize(vDir), sun), 0.0); c += sunC * (pow(s, 900.0) * 2.0 + pow(s, 12.0) * 0.25);' +
      ' gl_FragColor = vec4(c, 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

function makeGround(heights) {
  const n = SEG + 1;
  const cell = WORLD / SEG;
  return function (x, z) {
    const fx = (x + WORLD / 2) / cell, fz = (z + WORLD / 2) / cell;
    if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return -40;
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const a = heights[j * n + i], b = heights[j * n + i + 1], c = heights[(j + 1) * n + i], d = heights[(j + 1) * n + i + 1];
    if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  };
}

// Gelaende-Mesh aus Hoehen, Farbe je Dreieck ueber colorFn(y, ny, x, z, out)
function terrainMesh(heights, colorFn) {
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
  const tmp = new THREE.Color();
  for (let t = 0; t < fp.count; t += 3) {
    const y = (fp.getY(t) + fp.getY(t + 1) + fp.getY(t + 2)) / 3;
    const x = fp.getX(t), z = fp.getZ(t);
    colorFn(y, fnrm.getY(t), x, z, tmp);
    const shade = 0.92 + 0.16 * hash(Math.floor(x), Math.floor(z));
    for (let v = 0; v < 3; v++) {
      col[(t + v) * 3] = tmp.r * shade;
      col[(t + v) * 3 + 1] = tmp.g * shade;
      col[(t + v) * 3 + 2] = tmp.b * shade;
    }
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

const OPEN_ENVS = ['islands', 'ice', 'space', 'pc', ...Object.keys(THEMES)];

export function buildWorld(scene) {
  const heights = buildHeights();
  const groundHeight = makeGround(heights);
  const iceHeights = buildHeights(ICE_ISLANDS, COURSES.filter((c) => c.env === 'ice'));
  const iceGround = makeGround(iceHeights);
  function groundFor(c) {
    if (c.groundFn) return c.groundFn;
    return c.env === 'islands' ? groundHeight : c.env === 'ice' ? iceGround : null;
  }
  const rand = rng(12345);
  const envs = {};
  const sky = makeSky();
  scene.add(sky);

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
      const P = c.sP[i], Nr = c.sN[i], w = c.sW[i] * 0.4;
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

  // ============================================================ Weltall
  function planetGeo(r, pal, seed) {
    const g = new THREE.IcosahedronGeometry(r, r > 150 ? 9 : 6);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const cols = pal.map((h) => new THREE.Color(h));
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 / r;
      const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3 / r;
      const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3 / r;
      const band = y * 4 + noise(x * 3 + seed, z * 3) * 1.6 + noise(x * 9, z * 9 + seed) * 0.4;
      const k = Math.floor(((band % cols.length) + cols.length) % cols.length);
      tmp.copy(cols[k]).lerp(cols[(k + 1) % cols.length], (band % 1 + 1) % 1 * 0.5);
      for (let v = 0; v < 3; v++) col.set([tmp.r, tmp.g, tmp.b], (i + v) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }
  function buildSpace(c) {
    const g = new THREE.Group();
    // Sterne
    const SN = 5000;
    const sp = new Float32Array(SN * 3), sc2 = new Float32Array(SN * 3);
    const r = rng(9);
    for (let i = 0; i < SN; i++) {
      const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(7000);
      sp.set([v.x, v.y, v.z], i * 3);
      const t = r();
      sc2.set(t < 0.15 ? [1, 0.8, 0.6] : t < 0.3 ? [0.7, 0.8, 1] : [1, 1, 1], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sc2, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
    stars.frustumCulled = false;
    g.add(stars);
    // Nebel-Schimmer in der Ferne
    const neb = new THREE.Mesh(
      new THREE.SphereGeometry(7500, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vD; void main(){ float b = exp(-pow(vD.y*3.0 + sin(vD.x*4.0)*0.6, 2.0)); vec3 c = mix(vec3(0.25,0.05,0.35), vec3(0.05,0.15,0.4), vD.x*0.5+0.5) * b * 0.35; gl_FragColor = vec4(c, 1.0); }',
      })
    );
    neb.renderOrder = -2;
    g.add(neb);
    // Sonne
    const sunPos = new THREE.Vector3(-4000, 1600, -3500);
    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 12), new THREE.MeshBasicMaterial({ color: '#fff4c8', fog: false }));
    sunMesh.position.copy(sunPos);
    g.add(sunMesh);
    const sun = new THREE.DirectionalLight('#fff2dc', 2.8);
    sun.position.copy(sunPos);
    g.add(sun);
    g.add(new THREE.HemisphereLight('#3a4a7a', '#1a0e1a', 0.7));
    // Planeten
    c.deco.planets.forEach((pl, i) => {
      const m = new THREE.Mesh(planetGeo(pl.r, pl.pal, i * 7), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      m.position.copy(pl.p);
      g.add(m);
      if (pl.ring) {
        const rg = new THREE.RingGeometry(pl.ring[0], pl.ring[1], 128, 10);
        const rp = rg.attributes.position;
        const rc = new Float32Array(rp.count * 4);
        for (let j = 0; j < rp.count; j++) {
          const d = Math.hypot(rp.getX(j), rp.getY(j));
          const t = (d - pl.ring[0]) / (pl.ring[1] - pl.ring[0]);
          const b = 0.55 + 0.45 * noise(t * 14, 3.3);
          rc.set([0.85 * b, 0.8 * b, 0.65 * b, 0.25 + 0.6 * noise(t * 22, 1.7)], j * 4);
        }
        rg.setAttribute('color', new THREE.BufferAttribute(rc, 4));
        const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(pl.p);
        g.add(ring);
      }
    });
    // Asteroiden
    const ag = new THREE.DodecahedronGeometry(1, 0);
    const am = new THREE.InstancedMesh(ag, new THREE.MeshLambertMaterial({ color: '#8a8178', flatShading: true }), c.deco.asteroids.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3();
    c.deco.asteroids.forEach((a, i) => {
      q.setFromEuler(new THREE.Euler(a.rot, a.rot * 2, a.rot * 0.5));
      m4.compose(a.p, q, s3.set(a.r, a.r * 0.8, a.r * 1.1));
      am.setMatrixAt(i, m4);
    });
    g.add(am);
    return g;
  }

  // ============================================================ Gletscher
  // Roehre entlang der Strecke (Abtastpunkte i0..i1)
  function tubeMesh(c, i0, i1, w, h, mat) {
    const N = c.sP.length;
    const M = 22;
    const pos = [], idx = [];
    const cnt = i1 - i0 + 1;
    for (let k = 0; k < cnt; k++) {
      const i = (i0 + k + N) % N;
      const P = c.sP[i], Nr = c.sN[i];
      for (let j = 0; j < M; j++) {
        const a = (j / M) * Math.PI * 2;
        const r = 1.06 + 0.3 * noise(i / 5, j * 0.9);
        const lat = Math.cos(a) * w * r, dy = Math.sin(a) * h * r;
        pos.push(P.x + Nr.x * lat, P.y + dy, P.z + Nr.z * lat);
      }
    }
    for (let k = 0; k < cnt - 1; k++) for (let j = 0; j < M; j++) {
      const j2 = (j + 1) % M;
      const a = k * M + j, b = (k + 1) * M + j, cc = (k + 1) * M + j2, d = k * M + j2;
      idx.push(a, b, d, b, cc, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }
  // Gletscher-Berg um einen Tunnel: aussen ein Eisberg bis zum Boden, vorne und hinten eine Wand mit Tunnelloch
  function glacierMesh(c, i0, i1, w, h, ground, mat) {
    const N = c.sP.length;
    const M = 24;
    const cnt = i1 - i0 + 1;
    const pos = [], idx = [], cols = [];
    const snow = new THREE.Color('#f4f9ff'), blue = new THREE.Color('#a8d8f4'), rockC = new THREE.Color('#8a9aa8');
    const inner = (k, j) => {
      const i = (i0 + k + N) % N;
      const P = c.sP[i], Nr = c.sN[i];
      const a = (j / M) * Math.PI * 2;
      const r = 1.06 + 0.3 * noise(i / 5, j * 0.9);
      const lat = Math.cos(a) * w * r, dy = Math.sin(a) * h * r;
      return [P.x + Nr.x * lat, P.y + dy, P.z + Nr.z * lat];
    };
    const outer = (k, j) => {
      const i = (i0 + k + N) % N;
      const P = c.sP[i], Nr = c.sN[i];
      const a = (j / M) * Math.PI * 2;
      const nz = noise(i / 7 + 9, j * 0.7);
      const lat = Math.cos(a) * w * (2.4 + nz * 0.8);
      let y;
      const mid = Math.sin((Math.PI * k) / Math.max(1, cnt - 1));
      if (Math.sin(a) >= 0) y = P.y + Math.pow(Math.sin(a), 0.7) * h * (1.9 + mid * 1.6 + nz * 0.9);
      else {
        const gx = P.x + Nr.x * lat, gz = P.z + Nr.z * lat;
        y = Math.min(P.y - h * 1.2, ground(gx, gz) - 6);
      }
      return [P.x + Nr.x * lat, y, P.z + Nr.z * lat];
    };
    const push = (v, col) => {
      pos.push(v[0], v[1], v[2]);
      cols.push(col.r, col.g, col.b);
      return pos.length / 3 - 1;
    };
    // Aussenhaut
    const base = pos.length / 3;
    for (let k = 0; k < cnt; k++)
      for (let j = 0; j < M; j++) {
        const v = outer(k, j);
        const q = noise(k * 0.37 + 3, j * 0.61);
        push(v, q > 0.62 ? blue : q < 0.25 ? rockC : snow);
      }
    for (let k = 0; k < cnt - 1; k++)
      for (let j = 0; j < M; j++) {
        const j2 = (j + 1) % M;
        const a0 = base + k * M + j, b0 = base + (k + 1) * M + j, c0 = base + (k + 1) * M + j2, d0 = base + k * M + j2;
        idx.push(a0, d0, b0, b0, d0, c0);
      }
    // Stirnwaende mit Loch
    for (const k of [0, cnt - 1]) {
      const bi = pos.length / 3;
      for (let j = 0; j < M; j++) push(inner(k, j), blue);
      for (let j = 0; j < M; j++) push(outer(k, j), snow);
      for (let j = 0; j < M; j++) {
        const j2 = (j + 1) % M;
        idx.push(bi + j, bi + M + j, bi + j2, bi + j2, bi + M + j, bi + M + j2);
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }
  function buildIce(c) {
    const g = new THREE.Group();
    const snow = new THREE.Color('#f4f8fc'), ice = new THREE.Color('#9fd3ee'), rock = new THREE.Color('#5d6670'), shore = new THREE.Color('#dbeaf3');
    g.add(
      terrainMesh(iceHeights, (y, ny, x, z, out) => {
        if (y < 3) out.copy(shore);
        else if (ny < 0.55) out.copy(rock);
        else if (ny < 0.8) out.copy(ice).lerp(snow, fbm(x / 60, z / 60, 2) * 0.5);
        else out.copy(snow);
      })
    );
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#1e3450', shininess: 140, specular: '#9ab8ff' }));
    g.add(sea);
    g.add(new THREE.HemisphereLight('#7a98d0', '#1a2a48', 1.15));
    const moonDir = new THREE.Vector3(0.45, 0.55, -0.7).normalize();
    const sun = new THREE.DirectionalLight('#c8d8ff', 1.1);
    sun.position.copy(moonDir).multiplyScalar(800);
    g.add(sun);
    const auroraLight = new THREE.DirectionalLight('#5affb0', 0.35);
    auroraLight.position.set(0, 600, -900);
    g.add(auroraLight);
    // Mond und Sterne
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(220, 1), new THREE.MeshBasicMaterial({ color: '#eef3ff', fog: false }));
    moon.position.copy(moonDir).multiplyScalar(6500);
    g.add(moon);
    {
      const n = 2500, sp = new Float32Array(n * 3);
      let q = 0;
      while (q < n) {
        const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random(), Math.random() * 2 - 1);
        if (v.lengthSq() > 1 || v.y < 0.05) continue;
        v.normalize().multiplyScalar(7000);
        sp[q * 3] = v.x;
        sp[q * 3 + 1] = v.y;
        sp[q * 3 + 2] = v.z;
        q++;
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false }));
      stars.frustumCulled = false;
      g.add(stars);
    }
    const iceMat = new THREE.MeshPhongMaterial({ color: '#bfe8ff', emissive: '#28506a', shininess: 100, specular: '#ffffff', flatShading: true, side: THREE.DoubleSide });
    const glacierMat = new THREE.MeshPhongMaterial({ vertexColors: true, emissive: '#1a3048', shininess: 60, flatShading: true, side: THREE.DoubleSide });
    for (const t of c.col.tunnels) {
      g.add(tubeMesh(c, t.i0, t.i1, t.w, t.h, iceMat));
      g.add(glacierMesh(c, t.i0, t.i1, t.w, t.h, iceGround, glacierMat));
    }
    // Eisburg
    const castleMat = new THREE.MeshPhongMaterial({ color: '#d8f0ff', emissive: '#2a4a60', shininess: 80, flatShading: true });
    const roofMat = new THREE.MeshPhongMaterial({ color: '#7fc4ef', emissive: '#1a3a55', shininess: 120, flatShading: true });
    for (const b of c.col.boxes) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2, b.h[1] * 2, b.h[2] * 2), castleMat);
      m.position.copy(b.c);
      m.rotation.y = Math.atan2(-b.u.z, b.u.x);
      g.add(m);
      // Zinnen
      const len = Math.max(b.h[0], b.h[2]) * 2;
      const along = b.h[0] > b.h[2] ? b.u : b.v;
      for (let s = -len / 2 + 4; s < len / 2; s += 10) {
        const z = new THREE.Mesh(new THREE.BoxGeometry(5, 6, 5), castleMat);
        z.position.copy(b.c).addScaledVector(along, s);
        z.position.y = b.c.y + b.h[1] + 3;
        g.add(z);
      }
    }
    for (const cp of c.col.caps) {
      const h = cp.b.y - cp.a.y;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(cp.r, cp.r * 1.1, h, 10), castleMat);
      m.position.set(cp.a.x, cp.a.y + h / 2, cp.a.z);
      g.add(m);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(cp.r * 1.3, cp.r * 2.6, 10), roofMat);
      roof.position.set(cp.a.x, cp.b.y + cp.r * 1.3, cp.a.z);
      g.add(roof);
    }
    // Eiszapfen-Kristalle und verschneite Tannen
    const r = rng(77);
    const crys = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0), new THREE.MeshPhongMaterial({ color: '#a8dcf5', emissive: '#2a5a7a', flatShading: true }), 500);
    const trees = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: '#e6f0f5', flatShading: true }), 900);
    const m4 = new THREE.Matrix4(), q2 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
    let nc = 0, nt = 0;
    for (let tries = 0; tries < 20000 && (nc < 500 || nt < 900); tries++) {
      const x = (r() - 0.5) * 3600, z = (r() - 0.5) * 3600;
      const y = iceGround(x, z);
      if (y < 2) continue;
      const near = c.sP[nearestIdx(c, p3.set(x, y, z), -1)];
      if (Math.hypot(near.x - x, near.z - z) < 50) continue;
      if (y < 120 && nt < 900 && r() < 0.6) {
        const s = 0.8 + r() * 0.8;
        m4.compose(p3.set(x, y - 1, z), q2.identity(), s3.set(s, s, s));
        trees.setMatrixAt(nt++, m4);
      } else if (nc < 500) {
        const s = 3 + r() * 6;
        q2.setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5));
        m4.compose(p3.set(x, y - 1, z), q2, s3.set(s * 0.5, s * 3, s * 0.5));
        crys.setMatrixAt(nc++, m4);
      }
    }
    crys.count = nc;
    trees.count = nt;
    g.add(crys, trees);
    return g;
  }

  // ============================================================ Im Computer
  function boardTexture() {
    const cv = document.createElement('canvas');
    cv.width = 2048;
    cv.height = 1536;
    const x = cv.getContext('2d');
    x.fillStyle = '#0d4a30';
    x.fillRect(0, 0, cv.width, cv.height);
    const r = rng(5);
    x.strokeStyle = 'rgba(214,175,55,0.55)';
    for (let i = 0; i < 700; i++) {
      x.lineWidth = 1 + r() * 3;
      let px = r() * cv.width, py = r() * cv.height;
      x.beginPath();
      x.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        if (r() < 0.5) px += (r() - 0.5) * 400;
        else py += (r() - 0.5) * 400;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    x.fillStyle = 'rgba(230,200,90,0.8)';
    for (let i = 0; i < 1500; i++) x.fillRect(r() * cv.width, r() * cv.height, 4, 4);
    x.fillStyle = '#e8e8e8';
    x.font = 'bold 28px monospace';
    for (let i = 0; i < 30; i++) x.fillText(['C' + Math.floor(r() * 300), 'R' + Math.floor(r() * 99), 'U' + Math.floor(r() * 40)][i % 3], r() * cv.width, r() * cv.height);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  function fan(radius, color) {
    const f = new THREE.Group();
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.06, 6, 32), new THREE.MeshLambertMaterial({ color: '#222630' }));
    f.add(ringM);
    const blades = new THREE.Group();
    const bm = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.9, radius * 0.22, 2), bm);
      b.position.x = radius * 0.5;
      const holder = new THREE.Group();
      holder.rotation.z = (i / 9) * Math.PI * 2;
      b.rotation.x = 0.4;
      holder.add(b);
      blades.add(holder);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, 6, 16).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#333844' }));
    blades.add(hub);
    f.add(blades);
    f.userData.blades = blades;
    return f;
  }
  function buildPC(c) {
    const g = new THREE.Group();
    const bx = c.box;
    const size = bx.max.clone().sub(bx.min), mid = bx.max.clone().add(bx.min).multiplyScalar(0.5);
    const caseM = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshLambertMaterial({ color: '#23262f', side: THREE.BackSide }));
    caseM.position.copy(mid);
    g.add(caseM);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(size.x - 20, size.z - 20).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: boardTexture() }));
    board.position.set(mid.x, 0.2, mid.z);
    g.add(board);
    const fans = [];
    const rgb = [];
    for (const b of c.col.boxes) {
      let mat = new THREE.MeshLambertMaterial({ color: b.color, flatShading: true });
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2, b.h[1] * 2, b.h[2] * 2), mat);
      m.position.copy(b.c);
      g.add(m);
      if (b.kind === 'fins') {
        // Kuehlrippen
        for (let z = -b.h[2] + 6; z < b.h[2]; z += 12) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2 + 6, b.h[1] * 2 + 4, 2), new THREE.MeshPhongMaterial({ color: '#dfe3ea', shininess: 90 }));
          fin.position.set(b.c.x, b.c.y, b.c.z + z);
          g.add(fin);
        }
        const f = fan(85, '#3b3f4a');
        f.rotation.y = Math.PI / 2;
        f.position.set(b.c.x + b.h[0] + 8, b.c.y, b.c.z);
        g.add(f);
        fans.push(f);
      } else if (b.kind === 'ram') {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2 + 1, 10, b.h[2] * 2 - 10), new THREE.MeshBasicMaterial({ color: '#ff00ff' }));
        strip.position.set(b.c.x, b.c.y + b.h[1] + 4, b.c.z);
        g.add(strip);
        rgb.push(strip);
        for (let k = 0; k < 8; k++) {
          const chip = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2 + 3, 30, 26), new THREE.MeshLambertMaterial({ color: '#0e1015' }));
          chip.position.set(b.c.x, b.c.y - 10, b.c.z - b.h[2] + 22 + k * 36);
          g.add(chip);
        }
      } else if (b.kind === 'gpu') {
        for (const fx of [-130, 130]) {
          const f = fan(100, '#2c2f38');
          f.rotation.x = Math.PI / 2;
          f.position.set(b.c.x + fx, b.c.y - b.h[1] - 3, b.c.z);
          g.add(f);
          fans.push(f);
        }
        const logo = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2 - 40, 4, 8), new THREE.MeshBasicMaterial({ color: '#00e0ff' }));
        logo.position.set(b.c.x, b.c.y + b.h[1] + 2, b.c.z + b.h[2] - 10);
        g.add(logo);
        rgb.push(logo);
      } else if (b.kind === 'psu') {
        const grill = new THREE.Mesh(new THREE.CircleGeometry(100, 24).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#2c2f38' }));
        grill.position.set(b.c.x, b.c.y + b.h[1] + 0.5, b.c.z);
        g.add(grill);
      }
    }
    for (const cp of c.col.caps) {
      if (cp.kind === 'cap') {
        const h = cp.b.y - cp.a.y;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(cp.r, cp.r, h, 12), new THREE.MeshPhongMaterial({ color: '#2a3550', shininess: 60 }));
        m.position.set(cp.a.x, h / 2, cp.a.z);
        g.add(m);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(cp.r * 0.95, cp.r * 0.95, 1, 12), new THREE.MeshLambertMaterial({ color: '#b8bcc8' }));
        top.position.set(cp.a.x, h + 0.5, cp.a.z);
        g.add(top);
      }
    }
    for (const cv of c.deco.cables) g.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 40, 9, 8), new THREE.MeshLambertMaterial({ color: '#15161a' })));
    g.add(new THREE.HemisphereLight('#a0a8ff', '#203828', 1.1));
    const top = new THREE.DirectionalLight('#ffffff', 1.4);
    top.position.set(200, 900, 300);
    g.add(top);
    const l1 = new THREE.PointLight('#ff40ff', 40000, 900, 1.5);
    l1.position.set(35, 260, -250);
    const l2 = new THREE.PointLight('#30e0ff', 40000, 900, 1.5);
    l2.position.set(100, 90, 250);
    g.add(l1, l2);
    g.userData.update = (t) => {
      for (const f of fans) f.userData.blades.rotation.z = t * 12;
      rgb.forEach((m, i) => m.material.color.setHSL((t * 0.15 + i * 0.1) % 1, 1, 0.55));
    };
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
      if (OPEN_ENVS.includes(c.env)) {
        // Umweg zur Seite; falls dort ein Hindernis ist, naeher an die Strecke ruecken
        for (let f = 1; f > 0.2; f -= 0.15) {
          for (const sd of [it.side, -it.side]) {
            pos = new THREE.Vector3(P.x + Nr.x * it.off * f * sd, P.y + it.up * f, P.z + Nr.z * it.off * f * sd);
            const gf = groundFor(c);
            if (gf) pos.y = Math.max(pos.y, Math.max(0, gf(pos.x, pos.z)) + 20);
            if (c.box) {
              pos.y = Math.max(40, Math.min(c.box.max.y - 40, pos.y));
              pos.x = Math.max(c.box.min.x + 40, Math.min(c.box.max.x - 40, pos.x));
              pos.z = Math.max(c.box.min.z + 40, Math.min(c.box.max.z - 40, pos.z));
            }
            if (!pointBlocked(c, pos, 14)) break;
            pos = null;
          }
          if (pos) break;
        }
        if (!pos) pos = new THREE.Vector3(P.x, P.y + 14, P.z);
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
      if (OPEN_ENVS.includes(c.env)) {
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
  const life = {};
  function setEnv(c) {
    sky.material.uniforms.sunC.value.setRGB(1.0, 0.9, 0.7);
    if (c.env === 'cave' || c.env === 'canyon') {
      if (!built[c.id]) {
        built[c.id] = c.env === 'cave' ? buildCave(c) : buildCanyon(c);
        scene.add(built[c.id]);
      }
    }
    if (THEMES[c.env] && !built[c.id]) {
      built[c.id] = THEMES[c.env].build(c);
      scene.add(built[c.id]);
    }
    if ((c.env === 'space' || c.env === 'ice' || c.env === 'pc') && !built[c.id]) {
      built[c.id] = c.env === 'space' ? buildSpace(c) : c.env === 'ice' ? buildIce(c) : buildPC(c);
      scene.add(built[c.id]);
    }
    if (c.stacks && !built[c.id]) {
      built[c.id] = buildStacks(c);
      scene.add(built[c.id].group);
    }
    isl.visible = c.env === 'islands';
    if (!life[c.id]) {
      life[c.id] = buildLife(c, { ground: groundFor(c) || (() => -100), LAVA_Y, CANYON_FLOOR, CANYON_RIM, CANYON_SLOPE });
      scene.add(life[c.id]);
    }
    for (const [id, lg] of Object.entries(life)) lg.visible = id === c.id;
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
    } else if (THEMES[c.env]) {
      const lk = THEMES[c.env].look;
      scene.fog = new THREE.Fog(lk.fog[0], lk.fog[1], lk.fog[2]);
      sky.visible = !!lk.zen;
      if (lk.zen) {
        sky.material.uniforms.zen.value.set(lk.zen);
        sky.material.uniforms.hor.value.set(lk.hor);
        scene.background = null;
      } else scene.background = new THREE.Color(lk.bg);
    } else if (c.env === 'space') {
      scene.fog = null;
      sky.visible = false;
      scene.background = new THREE.Color('#000000');
    } else if (c.env === 'ice') {
      // Polarnacht
      scene.fog = new THREE.Fog('#0e1a30', 350, 2600);
      sky.visible = true;
      sky.material.uniforms.zen.value.set('#040820');
      sky.material.uniforms.hor.value.set('#1a3052');
      sky.material.uniforms.sunC.value.setRGB(0.25, 0.3, 0.45);
      scene.background = null;
    } else if (c.env === 'pc') {
      scene.fog = new THREE.Fog('#0b0e18', 700, 2600);
      sky.visible = false;
      scene.background = new THREE.Color('#0b0e18');
    } else {
      scene.fog = new THREE.Fog('#3a1408', 90, 700);
      sky.visible = false;
      scene.background = new THREE.Color('#3a1408');
    }
  }

  // Kollision mit der Umgebung. Gibt 'ground' | 'water' | 'rock' | 'wall' | 'lava' | 'ceil' | null zurueck
  function collide(k) {
    const c = active;
    if (c.env === 'space' || c.env === 'ice' || c.env === 'pc' || THEMES[c.env]) return collideOpen(c, k);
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

  function collideOpen(c, k) {
    let hit = null;
    const N = c.sP.length;
    k.pathIdx = nearestIdx(c, k.pos, k.pathIdx);
    if (c.env === 'ice') {
      const ground = iceGround(k.pos.x, k.pos.z);
      const floor = Math.max(ground, 0) + 1.3;
      if (k.pos.y < floor) {
        k.pos.y = floor;
        hit = ground < 0 ? 'water' : 'ground';
      }
    } else if (c.groundFn) {
      const ground = c.groundFn(k.pos.x, k.pos.z);
      if (k.pos.y < ground + 1.3) {
        k.pos.y = ground + 1.3;
        hit = c.groundWater && ground <= (c.waterY || 0) + 0.01 ? 'water' : 'ground';
      }
    }
    if (c.ceilY != null && k.pos.y > c.ceilY - 2) {
      k.pos.y = c.ceilY - 2;
      k.pitch = Math.min(k.pitch, -0.05);
      hit = hit || 'ceil';
    }
    if (c.box && c.env !== 'pc') {
      for (const ax of ['x', 'y', 'z']) {
        const lo = c.box.min[ax] + 2, hi = c.box.max[ax] - 2;
        if (k.pos[ax] < lo) { k.pos[ax] = lo; hit = hit || 'wall'; }
        if (k.pos[ax] > hi) { k.pos[ax] = hi; hit = hit || 'wall'; }
      }
    }
    if (c.env === 'pc') {
      const b = c.box;
      if (k.pos.y < 1.3) {
        k.pos.y = 1.3;
        hit = 'ground';
      }
      for (const ax of ['x', 'y', 'z']) {
        const lo = b.min[ax] + (ax === 'y' ? 1.3 : 2), hi = b.max[ax] - 2;
        if (k.pos[ax] < lo) { k.pos[ax] = lo; hit = hit || 'wall'; }
        if (k.pos[ax] > hi) { k.pos[ax] = hi; hit = hit || 'wall'; }
      }
    }
    if (c.col) {
      if (pushOut(c.col, k.pos, 1.2)) hit = 'rock';
      for (const tu of c.col.tunnels) {
        const rel = (k.pathIdx - tu.i0 + N) % N;
        if (rel <= 0 || rel >= tu.i1 - tu.i0) continue;
        const P = c.sP[k.pathIdx], Nr = c.sN[k.pathIdx];
        const dx = k.pos.x - P.x, dz = k.pos.z - P.z;
        const lat = dx * Nr.x + dz * Nr.z, dy = k.pos.y - P.y;
        const e = Math.sqrt((lat / tu.w) ** 2 + (dy / tu.h) ** 2);
        const e2 = Math.sqrt((lat / (tu.w * 2.4)) ** 2 + (Math.max(0, dy) / (tu.h * 3.0)) ** 2);
        if (c.env === 'ice' && e >= 1.25 && e2 < 1) {
          // aussen gegen den Gletscherberg: nach aussen schieben
          const f = 1.02 / Math.max(e2, 0.05);
          const nl = lat * f;
          k.pos.x += Nr.x * (nl - lat);
          k.pos.z += Nr.z * (nl - lat);
          if (dy > 0) k.pos.y = P.y + dy * f;
          hit = 'wall';
        } else if (e > 0.9 && e < 1.6) {
          const target = e < 1.25 ? 0.9 : 1.6;
          const f = target / e;
          const nl = lat * f, ny = dy * f;
          k.pos.x += Nr.x * (nl - lat);
          k.pos.z += Nr.z * (nl - lat);
          k.pos.y = P.y + ny;
          hit = 'wall';
        }
      }
    }
    return hit;
  }

  function update(t) {
    for (const fl of floaters) fl.mesh.position.y = fl.y + Math.sin(t * 0.5 + fl.phase) * 1.5;
    if (active && built[active.id] && built[active.id].userData && built[active.id].userData.update) built[active.id].userData.update(t);
    if (active && life[active.id]) life[active.id].userData.update(t);
  }

  return { groundHeight, groundFor, floaters, setEnv, collide, update, corridorFix };
}
