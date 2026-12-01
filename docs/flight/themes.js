// Wolkenflieger: weitere Welten (Dschungel-Tempel, Pyramiden, Nachtstadt, Unterwasserwelt, Gewittersturm, Riesen-Kueche, Suessigkeitenland, Uhrwerk-Turm).
// Jede Welt hat: look (Himmel/Nebel), layout(c) (baut Deko + Kollision, setzt c.groundFn usw.) und build(c).
import * as THREE from './three.module.min.js';
import { flock } from './life.js';

// ---------------------------------------------------------------- Helfer
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function newCol(c) {
  c.col = { spheres: [], caps: [], boxes: [], tunnels: [] };
  return c.col;
}
// Kiste mit Kollision. u = (ux, uz) waagerechte Richtung der halben Laenge hu
function box(g, col, mat, cx, cy, cz, hu, hy, hv, ux = 1, uz = 0, solid = true) {
  const l = Math.hypot(ux, uz);
  ux /= l;
  uz /= l;
  const m = new THREE.Mesh(new THREE.BoxGeometry(hu * 2, hy * 2, hv * 2), mat);
  m.position.set(cx, cy, cz);
  m.rotation.y = Math.atan2(-uz, ux);
  g.add(m);
  if (solid && col) col.boxes.push({ c: V(cx, cy, cz), u: V(ux, 0, uz), v: V(-uz, 0, ux), h: [hu, hy, hv] });
  return m;
}
function cap(g, col, mat, x, y0, z, y1, r, seg = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, y1 - y0, seg), mat);
  m.position.set(x, (y0 + y1) / 2, z);
  g.add(m);
  if (col) col.caps.push({ a: V(x, y0, z), b: V(x, y1, z), r });
  return m;
}
// naechster Streckenpunkt (waagerecht)
function nearPath(c, x, z) {
  let bd = Infinity, bi = 0;
  for (let i = 0; i < c.sP.length; i += 2) {
    const p = c.sP[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  return { d: Math.sqrt(bd), p: c.sP[bi], i: bi };
}
// Lage an einem Ring: Punkt, waagerechte Richtung T und Seite N
function ringFrame(c, j) {
  const n = c.sP.length;
  const i = Math.floor(((j / c.rings) % 1) * n);
  const T = V(c.sT[i].x, 0, c.sT[i].z).normalize();
  return { P: c.sP[i].clone(), T, N: V(-T.z, 0, T.x), i };
}
// Gelaende als Hoehenraster, unter der Strecke ausgehoehlt
function makeTerrain(c, base, { size = 3600, seg = 150, clear = 26 } = {}) {
  const n = seg + 1, cell = size / seg;
  const h = new Float32Array(n * n);
  const samples = c.sP.filter((_, i) => i % 3 === 0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -size / 2 + i * cell, z = -size / 2 + j * cell;
      let y = base(x, z);
      for (const p of samples) {
        const dx = x - p.x, dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 250 * 250) continue;
        const allowed = p.y - clear + Math.max(0, Math.sqrt(d2) - 40) * 0.9;
        if (y > allowed) y = allowed;
      }
      h[j * n + i] = y;
    }
  const fn = (x, z) => {
    const fx = Math.min(seg - 1e-3, Math.max(0, (x + size / 2) / cell)), fz = Math.min(seg - 1e-3, Math.max(0, (z + size / 2) / cell));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = h[j * n + i], b = h[j * n + i + 1], cc = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (cc * (1 - tx) + d * tx) * tz;
  };
  return { fn, h, size, seg };
}
function terrainMesh(t, colorFn) {
  const geo = new THREE.PlaneGeometry(t.size, t.size, t.seg, t.seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setY(k, t.h[k]);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  const fp = flat.attributes.position, fn = flat.attributes.normal;
  const col = new Float32Array(fp.count * 3);
  const tmp = new THREE.Color();
  for (let k = 0; k < fp.count; k += 3) {
    const y = (fp.getY(k) + fp.getY(k + 1) + fp.getY(k + 2)) / 3;
    colorFn(y, fn.getY(k), fp.getX(k), fp.getZ(k), tmp);
    const sh = 0.92 + 0.16 * (Math.sin(fp.getX(k) * 12.9898 + fp.getZ(k) * 78.233) * 0.5 + 0.5);
    for (let v = 0; v < 3; v++) {
      col[(k + v) * 3] = tmp.r * sh;
      col[(k + v) * 3 + 1] = tmp.g * sh;
      col[(k + v) * 3 + 2] = tmp.b * sh;
    }
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}
function lights(g, sky, ground, intensity = 1.5, sunColor = '#fff4e0', sunI = 1.6) {
  g.add(new THREE.HemisphereLight(sky, ground, intensity));
  const sun = new THREE.DirectionalLight(sunColor, sunI);
  sun.position.set(500, 700, 300);
  g.add(sun);
}
function waterfallMat() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main() {
        float s = fract(vUv.y * 5.0 + uTime * 1.6 + sin(vUv.x * 25.0) * 0.2);
        float st = fract(vUv.y * 11.0 + uTime * 2.4 + sin(vUv.x * 41.0) * 0.3);
        vec3 col = mix(vec3(0.55, 0.82, 0.95), vec3(1.0), smoothstep(0.6, 1.0, s) * 0.8 + smoothstep(0.8, 1.0, st) * 0.5);
        float edge = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        gl_FragColor = vec4(col, 0.9 * edge);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}
let dotTex = null;
function dot() {
  if (dotTex) return dotTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const x = cv.getContext('2d');
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(cv);
  return dotTex;
}
function busy(c, j) {
  (c.busyRings = c.busyRings || []).push(j);
}
function finish(c, g, upd) {
  g.userData.update = (t) => {
    for (const u of upd) u(t);
  };
  c.themeGroup = g;
}

// ================================================================ Dschungel-Tempel
function layoutJungle(c) {
  const r = rng(2024);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const base = (x, z) => 14 + 22 * Math.sin(x / 210) * Math.cos(z / 170) + 10 * Math.sin(x / 77 + 1.3) * Math.sin(z / 93);
  const t = makeTerrain(c, base);
  c.groundFn = t.fn;
  c.bounds = { center: V(0, 0, 0), r: 1500 };
  lights(g, '#e8ffd8', '#3a5a2a', 1.4, '#fff2d0', 1.5);
  g.add(
    terrainMesh(t, (y, ny, x, z, out) => {
      if (ny < 0.7) out.set('#6b5a3a');
      else out.set('#3f8f3a').lerp(new THREE.Color('#2a6a2a'), 0.5 + 0.5 * Math.sin(x / 40 + z / 33));
    })
  );
  // Fluss in den Taelern
  const river = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#3a8a8a', shininess: 80 }));
  river.position.y = -6;
  g.add(river);
  // Riesenbaeume
  const N = 320;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 7).translate(0, 0.5, 0), lam('#5a3e26'), N);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), lam('#2f7f2f'), N * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1), p = V(0, 0, 0);
  let nt = 0, nc = 0;
  for (let tries = 0; tries < 6000 && nt < N; tries++) {
    const x = (r() - 0.5) * 2800, z = (r() - 0.5) * 2800;
    const np = nearPath(c, x, z);
    if (np.d < 26) continue;
    const gy = t.fn(x, z);
    const cr = 12 + r() * 12;
    let ht = 50 + r() * 90;
    if (np.d < cr + 14) ht = Math.min(ht, np.p.y - gy - cr - 12);
    if (ht < 15) continue;
    const tr = 2 + ht * 0.03;
    m4.compose(p.set(x, gy - 2, z), q.identity(), s.set(tr, ht + 2, tr));
    trunks.setMatrixAt(nt++, m4);
    col.caps.push({ a: V(x, gy, z), b: V(x, gy + ht, z), r: tr });
    for (let b = 0; b < 2; b++) {
      const ox = (r() - 0.5) * cr * 0.6, oz = (r() - 0.5) * cr * 0.6, oy = b * cr * 0.4;
      m4.compose(p.set(x + ox, gy + ht + oy, z + oz), q.identity(), s.set(cr, cr * 0.6, cr));
      crowns.setMatrixAt(nc++, m4);
      const cl = new THREE.Color().setHSL(0.27 + r() * 0.08, 0.55, 0.28 + r() * 0.1);
      crowns.setColorAt(nc - 1, cl);
    }
    col.spheres.push({ p: V(x, gy + ht + cr * 0.15, z), r: cr * 0.75 });
  }
  trunks.count = nt;
  crowns.count = nc;
  g.add(trunks, crowns);
  // Tempeltor ueber der Strecke
  const stone = lam('#a49a7a'), moss = lam('#7a8a5a'), gold = lam('#e8c050', { emissive: '#6a4a10' });
  const gate = (j, wide) => {
    busy(c, j);
    const f = ringFrame(c, j);
    const gy = t.fn(f.P.x, f.P.z);
    for (const sd of [-1, 1]) {
      let y = gy - 4;
      for (let k = 0; k < 5; k++) {
        const hw = 14 - k * 2, hh = (f.P.y + 22 - gy) / 10;
        const cx = f.P.x + f.N.x * sd * (wide + 14), cz = f.P.z + f.N.z * sd * (wide + 14);
        box(g, col, k % 2 ? moss : stone, cx, y + hh, cz, hw, hh, hw, f.T.x, f.T.z);
        y += hh * 2;
      }
    }
    box(g, col, stone, f.P.x, f.P.y + 18, f.P.z, wide + 22, 4, 7, f.N.x, f.N.z);
    box(g, null, gold, f.P.x + f.T.x * -7.2, f.P.y + 18, f.P.z + f.T.z * -7.2, 6, 3, 0.4, f.N.x, f.N.z, false);
  };
  gate(Math.round(c.rings * 0.15), 20);
  gate(Math.round(c.rings * 0.55), 18);
  // Grosser Stufentempel neben der Strecke
  {
    const f = ringFrame(c, Math.round(c.rings * 0.35));
    const cx = f.P.x + f.N.x * 150, cz = f.P.z + f.N.z * 150;
    const gy = t.fn(cx, cz) - 4;
    for (let k = 0; k < 8; k++) {
      const hw = 70 - k * 8;
      box(g, col, k % 3 === 2 ? moss : stone, cx, gy + 6 + k * 12, cz, hw, 6, hw, f.T.x, f.T.z);
    }
    box(g, col, stone, cx, gy + 6 + 8 * 12 + 4, cz, 10, 10, 10, f.T.x, f.T.z);
    box(g, null, gold, cx, gy + 6 + 8 * 12 + 16, cz, 3, 3, 3, f.T.x, f.T.z, false);
  }
  // Ruinen-Saeulen
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (r() < 0.5 ? -1 : 1) * (24 + r() * 50);
    const x = P.x + Nn.x * d, z = P.z + Nn.z * d;
    const gy = t.fn(x, z);
    const ht = Math.min(10 + r() * 30, P.y - gy - 8);
    if (ht < 6) continue;
    cap(g, col, r() < 0.5 ? stone : moss, x, gy - 2, z, gy + ht, 3 + r() * 1.5, 8);
  }
  // Wasserfall an einer Felswand
  const wm = waterfallMat();
  for (const j of [Math.round(c.rings * 0.3), Math.round(c.rings * 0.8)]) {
    busy(c, j);
    const f = ringFrame(c, j);
    const sd = j % 2 ? 1 : -1;
    const cx = f.P.x + f.N.x * sd * 75, cz = f.P.z + f.N.z * sd * 75;
    const gy = t.fn(cx, cz);
    const top = f.P.y + 60;
    box(g, col, lam('#6b6a5a'), cx, (gy + top) / 2, cz, 50, (top - gy) / 2 + 4, 18, f.T.x, f.T.z);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(22, top - gy), wm);
    w.position.set(cx - f.N.x * sd * 18.5, (gy + top) / 2, cz - f.N.z * sd * 18.5);
    w.rotation.y = Math.atan2(-f.N.x * sd, -f.N.z * sd);
    g.add(w);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(26, 16).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#4ab0c0', shininess: 90 }));
    pool.position.set(cx - f.N.x * sd * 34, gy + 0.6, cz - f.N.z * sd * 34);
    g.add(pool);
  }
  upd.push((tt) => (wm.uniforms.uTime.value = tt));
  // Papageien
  for (let k = 0; k < 7; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i];
    flock(g, upd, { cx: P.x, cy: P.y + 10 + r() * 20, cz: P.z, radius: 30 + r() * 40, n: 4 + Math.floor(r() * 4), color: ['#ff3b30', '#2fd5ff', '#ffd23b', '#4cd964'][k % 4], size: 1.1, speed: 0.4, seed: 300 + k });
  }
  // Lianen zwischen Baeumen nahe der Strecke
  const vineMat = lam('#3a6a2a');
  for (let k = 0; k < 30; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const sd = r() < 0.5 ? -1 : 1;
    const x = P.x + Nn.x * sd * (28 + r() * 20), z = P.z + Nn.z * sd * (28 + r() * 20);
    const len = 20 + r() * 25;
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, len, 4).translate(0, -len / 2, 0), vineMat);
    v.position.set(x, P.y + 25, z);
    g.add(v);
    const ph = r() * 6;
    upd.push((tt) => (v.rotation.z = Math.sin(tt * 0.8 + ph) * 0.08));
  }
  finish(c, g, upd);
}

// ================================================================ Wueste mit Pyramiden
function layoutDesert(c) {
  const r = rng(77);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const base = (x, z) => 6 + 10 * Math.sin(x / 110 + 2 * Math.sin(z / 260)) + 6 * Math.sin(z / 75 + x / 190);
  const t = makeTerrain(c, base, { clear: 20 });
  c.groundFn = t.fn;
  c.bounds = { center: V(0, 0, -300), r: 1600 };
  lights(g, '#fff4e0', '#b08a5a', 1.4, '#fff0d0', 1.8);
  g.add(
    terrainMesh(t, (y, ny, x, z, out) => {
      out.set('#e8c48a').lerp(new THREE.Color('#d4a868'), 0.5 + 0.5 * Math.sin(x / 30 + z / 47));
    })
  );
  // Grosse Stufenpyramide mit Gang (die Strecke laeuft entlang x bei z = 0, y = 40)
  for (let j = 1; j <= 4; j++) busy(c, j);
  const sand1 = lam('#d9b66e'), sand2 = lam('#cfa95e');
  const LH = 14, L = 14, BASE = 160, T0 = 28, T1 = 56, TW = 16;
  for (let k = 0; k < L; k++) {
    const hw = BASE * (1 - k / L) + 4;
    const y0 = k * LH, y1 = y0 + LH;
    const mat = k % 2 ? sand1 : sand2;
    if (y0 < T1 && y1 > T0 && hw > TW) {
      for (const sd of [-1, 1]) {
        const zc = sd * (TW + hw) / 2;
        box(g, col, mat, 0, (y0 + y1) / 2, zc, hw, LH / 2, (hw - TW) / 2, 1, 0);
      }
    } else box(g, col, mat, 0, (y0 + y1) / 2, 0, hw, LH / 2, hw, 1, 0);
  }
  box(g, null, lam('#ffd75a', { emissive: '#8a6010' }), 0, L * LH + 5, 0, 6, 5, 6, 1, 0, false);
  // Fackeln im Gang
  const torchMat = new THREE.MeshBasicMaterial({ color: '#ffb040' });
  const flames = [];
  for (let x = -BASE + 20; x < BASE; x += 28)
    for (const sd of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3.5, 6), torchMat);
      f.position.set(x, 47, sd * (TW - 0.8));
      g.add(f);
      flames.push(f);
    }
  for (const x of [-90, 0, 90]) {
    const pl = new THREE.PointLight('#ffa040', 900, 120, 2);
    pl.position.set(x, 46, 0);
    g.add(pl);
  }
  upd.push((tt) => flames.forEach((f, i) => f.scale.set(1, 0.8 + 0.3 * Math.sin(tt * 12 + i), 1)));
  // Weitere Pyramiden
  const pyrMat = lam('#dcb874');
  for (const [x, z, hw] of [[-600, -650, 140], [450, -900, 110], [900, -350, 90]]) {
    const np = nearPath(c, x, z);
    if (np.d < hw + 40) continue;
    const ht = hw * 1.25;
    const m = new THREE.Mesh(new THREE.ConeGeometry(hw * 1.414, ht, 4, 1), pyrMat);
    m.position.set(x, ht / 2 - 4, z);
    m.rotation.y = Math.PI / 4;
    g.add(m);
    for (let k = 0; k < 4; k++) {
      const h2 = ht / 4, w2 = hw * (1 - (k + 0.5) / 4);
      col.boxes.push({ c: V(x, h2 * k + h2 / 2, z), u: V(1, 0, 0), v: V(0, 0, 1), h: [w2, h2 / 2, w2] });
    }
  }
  // Obelisken
  const obMat = lam('#b89a6a');
  for (let k = 0; k < 10; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (k % 2 ? -1 : 1) * (30 + r() * 30);
    const x = P.x + Nn.x * d, z = P.z + Nn.z * d;
    if (Math.abs(z) < 180 && Math.abs(x) < 200) continue;
    const gy = t.fn(x, z), ht = 30 + r() * 40;
    box(g, col, obMat, x, gy + ht / 2, z, 3, ht / 2, 3, 1, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(4.2, 7, 4), lam('#ffd75a', { emissive: '#6a4a10' }));
    tip.position.set(x, gy + ht + 3.5, z);
    tip.rotation.y = Math.PI / 4;
    g.add(tip);
  }
  // Oase mit Palmen
  {
    const f = ringFrame(c, Math.round(c.rings * 0.7));
    const ox = f.P.x + f.N.x * 90, oz = f.P.z + f.N.z * 90, gy = t.fn(ox, oz);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(40, 20).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#3ab0c8', shininess: 100 }));
    pool.position.set(ox, gy + 0.8, oz);
    g.add(pool);
    const trunkM = lam('#8a6a3a'), leafM = lam('#4c9a3a', { side: THREE.DoubleSide });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, rr = 46 + r() * 14;
      const x = ox + Math.cos(a) * rr, z = oz + Math.sin(a) * rr, y = t.fn(x, z), ht = 14 + r() * 10;
      cap(g, col, trunkM, x, y - 1, z, y + ht, 1.2, 6);
      for (let l = 0; l < 6; l++) {
        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 11).translate(0, 5.5, 0), leafM);
        leaf.position.set(x, y + ht, z);
        leaf.rotation.set(1.1, (l / 6) * Math.PI * 2, 0, 'YXZ');
        g.add(leaf);
      }
    }
  }
  // Kamel-Karawane
  const camelMat = lam('#b0844a');
  for (let k = 0; k < 6; k++) {
    const cm = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 5), camelMat);
    body.position.y = 5;
    cm.add(body);
    const hump = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 4), camelMat);
    hump.position.set(0, 6.6, 0);
    cm.add(hump);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(1, 3.5, 1), camelMat);
    neck.position.set(0, 6.6, -2.8);
    neck.rotation.x = 0.4;
    cm.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 2), camelMat);
    head.position.set(0, 8.4, -3.8);
    cm.add(head);
    const legs = [];
    for (const [lx, lz] of [[-0.8, -1.8], [0.8, -1.8], [-0.8, 1.8], [0.8, 1.8]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5).translate(0, -2, 0), camelMat);
      leg.position.set(lx, 4, lz);
      cm.add(leg);
      legs.push(leg);
    }
    cm.scale.setScalar(1.5);
    g.add(cm);
    upd.push((tt) => {
      const a = tt * 0.01 + k * 0.012;
      const x = 300 + Math.cos(a) * 520, z = -350 + Math.sin(a) * 520;
      cm.position.set(x, t.fn(x, z), z);
      cm.rotation.y = -a + Math.PI;
      legs.forEach((l, i) => (l.rotation.x = Math.sin(tt * 3 + i * 1.6) * 0.4));
    });
  }
  // Sandsturm: wirbelnde Sandkoerner in einem Abschnitt
  {
    const f = ringFrame(c, Math.round(c.rings * 0.45));
    const n = 2500, pos = new Float32Array(n * 3), seed = [];
    for (let i = 0; i < n; i++) seed.push([r() * 400 - 200, r() * 140, r() * 400 - 200, 0.5 + r()]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#e0b878', size: 1.4, map: dot(), transparent: true, opacity: 0.75, depthWrite: false }));
    pts.frustumCulled = false;
    g.add(pts);
    upd.push((tt) => {
      for (let i = 0; i < n; i++) {
        const sd = seed[i];
        const lat = ((((sd[0] + tt * 60 * sd[3]) % 400) + 400) % 400) - 200;
        pos[i * 3] = f.P.x + f.N.x * lat + f.T.x * sd[2];
        pos[i * 3 + 1] = t.fn(f.P.x, f.P.z) + sd[1] + Math.sin(tt * 2 + i) * 3;
        pos[i * 3 + 2] = f.P.z + f.N.z * lat + f.T.z * sd[2];
      }
      geo.attributes.position.needsUpdate = true;
    });
  }
  // Geier
  for (let k = 0; k < 3; k++) {
    const P = c.sP[Math.floor(r() * c.sP.length)];
    flock(g, upd, { cx: P.x, cy: P.y + 50, cz: P.z, radius: 80, n: 3, color: '#3a2a20', size: 2.6, speed: 0.1, flap: 2, seed: 400 + k });
  }
  finish(c, g, upd);
}

// ================================================================ Nachtstadt
function windowTexture(seed) {
  const r = rng(seed);
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  const x = cv.getContext('2d');
  x.fillStyle = '#141826';
  x.fillRect(0, 0, 64, 128);
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 8; i++) {
      const on = r() < 0.45;
      x.fillStyle = on ? ['#ffd77a', '#fff2c0', '#9fe0ff', '#ffb070'][Math.floor(r() * 4)] : '#232a3c';
      x.fillRect(i * 8 + 2, j * 8 + 2, 4, 5);
    }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}
function layoutCity(c) {
  const r = rng(1999);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  c.groundFn = () => 0;
  c.bounds = { center: V(0, 0, 50), r: 1500 };
  g.add(new THREE.HemisphereLight('#6a7aff', '#101020', 0.9));
  const moonL = new THREE.DirectionalLight('#c8d8ff', 0.7);
  moonL.position.set(-400, 600, -300);
  g.add(moonL);
  // Strassen
  {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const x = cv.getContext('2d');
    x.fillStyle = '#20222a';
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#34363e';
    x.fillRect(0, 0, 256, 60);
    x.fillRect(0, 0, 60, 256);
    x.fillStyle = '#f0d060';
    for (let i = 70; i < 256; i += 30) x.fillRect(i, 28, 14, 3);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4000 / 80, 4000 / 80);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
    g.add(ground);
  }
  // Hochhaeuser im Raster
  const texs = [1, 2, 3, 4].map(windowTexture);
  const mats = texs.map((tx) => new THREE.MeshLambertMaterial({ map: tx, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.85 }));
  const roofMat = lam('#2a2e3a');
  const CELL = 80;
  for (let gx = -16; gx <= 16; gx++)
    for (let gz = -16; gz <= 16; gz++) {
      const cx = gx * CELL + 30, cz = gz * CELL + 30;
      if (Math.hypot(cx, cz - 50) > 1450) continue;
      const hw = 12 + r() * 14, hd = 12 + r() * 14;
      const center = Math.max(0, 1 - Math.hypot(cx, cz) / 1400);
      let ht = 30 + r() * 140 + center * 220 * r();
      const np = nearPath(c, cx, cz);
      const reach = Math.hypot(hw, hd) + 45;
      if (np.d < reach) {
        if (np.d < Math.hypot(hw, hd) + 18) continue;
        ht = Math.min(ht, np.p.y - 22);
        if (ht < 12) continue;
      }
      const geo = new THREE.BoxGeometry(hw * 2, ht, hd * 2);
      const uv = geo.attributes.uv;
      // Fenster passend zur Groesse
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        const w = face < 2 ? hd * 2 : hw * 2;
        uv.setXY(i, uv.getX(i) * (w / 16), uv.getY(i) * (ht / 32));
      }
      const mset = [mats[(gx + gz + 40) % 4], mats[(gx + gz + 41) % 4], roofMat, roofMat, mats[(gx * 3 + gz + 40) % 4], mats[(gx + 2 * gz + 60) % 4]];
      const m = new THREE.Mesh(geo, mset);
      m.position.set(cx, ht / 2, cz);
      g.add(m);
      col.boxes.push({ c: V(cx, ht / 2, cz), u: V(1, 0, 0), v: V(0, 0, 1), h: [hw, ht / 2, hd] });
      // Antennen mit Blinklicht auf hohen Haeusern
      if (ht > 160 && r() < 0.6) {
        cap(g, null, lam('#888'), cx, ht, cz, ht + 25, 0.6, 4);
        const bl = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff3030' }));
        bl.position.set(cx, ht + 26, cz);
        g.add(bl);
        const ph = r() * 3;
        upd.push((tt) => (bl.visible = Math.sin(tt * 3 + ph) > 0));
      }
    }
  // Bruecken ueber und unter der Flugbahn
  const bridgeMat = lam('#5a6070'), railMat = new THREE.MeshBasicMaterial({ color: '#7fdcff' });
  [0.12, 0.38, 0.62, 0.86].forEach((fr, k) => {
    busy(c, Math.round(c.rings * fr));
    busy(c, Math.round(c.rings * fr) + 1);
    const f = ringFrame(c, Math.round(c.rings * fr) + 0.5);
    const y = k % 2 ? f.P.y + 18 : f.P.y - 16;
    box(g, col, bridgeMat, f.P.x, y, f.P.z, 120, 2.5, 9, f.N.x, f.N.z);
    for (const sd of [-1, 1]) {
      box(g, null, railMat, f.P.x + f.T.x * sd * 9, y + 3, f.P.z + f.T.z * sd * 9, 120, 0.4, 0.4, f.N.x, f.N.z, false);
      for (const e of [-1, 1]) {
        const px = f.P.x + f.N.x * e * 100, pz = f.P.z + f.N.z * e * 100;
        cap(g, col, bridgeMat, px + f.T.x * sd * 6, 0, pz + f.T.z * sd * 6, y, 2, 6);
      }
    }
  });
  // Leuchtreklame
  const neonCols = ['#ff3bd4', '#3bf0ff', '#ffe23b', '#7a5cff', '#3bff8a'];
  const neons = [];
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i], T = c.sT[i];
    const sd = r() < 0.5 ? -1 : 1;
    const d = 40 + r() * 30;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(12 + r() * 16, 4 + r() * 5), new THREE.MeshBasicMaterial({ color: neonCols[k % 5], side: THREE.DoubleSide }));
    m.position.set(P.x + Nn.x * sd * d, P.y + (r() - 0.5) * 30, P.z + Nn.z * sd * d);
    m.rotation.y = Math.atan2(T.x, T.z) + Math.PI / 2;
    g.add(m);
    neons.push({ m, ph: r() * 10, sp: 1 + r() * 4 });
  }
  upd.push((tt) => neons.forEach((n) => (n.m.visible = Math.sin(tt * n.sp + n.ph) > -0.6)));
  // Autos auf den Strassen
  const carGeo = new THREE.BoxGeometry(3, 1.6, 6);
  const head = new THREE.MeshBasicMaterial({ color: '#fff8d0' }), tail = new THREE.MeshBasicMaterial({ color: '#ff3030' });
  for (let k = 0; k < 70; k++) {
    const car = new THREE.Group();
    car.add(new THREE.Mesh(carGeo, lam(['#d03030', '#3050d0', '#e0e0e0', '#f0c030', '#30a050'][k % 5])));
    for (const sx of [-1, 1]) {
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.2), head);
      h1.position.set(sx * 1, 0, -3.05);
      car.add(h1);
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.2), tail);
      t1.position.set(sx * 1, 0, 3.05);
      car.add(t1);
    }
    g.add(car);
    const alongX = k % 2 === 0, line = (Math.floor(r() * 30) - 15) * CELL - 10 + (r() < 0.5 ? -4 : 4), sp = (20 + r() * 25) * (r() < 0.5 ? -1 : 1), ph = r() * 3000;
    upd.push((tt) => {
      const s = ((((tt * sp + ph) % 3000) + 3000) % 3000) - 1500;
      if (alongX) car.position.set(s, 1, line);
      else car.position.set(line, 1, s);
      car.rotation.y = alongX ? (sp > 0 ? -Math.PI / 2 : Math.PI / 2) : sp > 0 ? Math.PI : 0;
    });
  }
  // Mond, Sterne und Suchscheinwerfer
  const moon = new THREE.Mesh(new THREE.SphereGeometry(80, 16, 12), new THREE.MeshBasicMaterial({ color: '#f4f0d8', fog: false }));
  moon.position.set(-1800, 900, -2400);
  g.add(moon);
  const starPos = [];
  for (let i = 0; i < 1200; i++) {
    const a = r() * Math.PI * 2, e = 0.1 + r() * 1.3, R = 3500;
    starPos.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  g.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.5, sizeAttenuation: false, fog: false })));
  const beamMat = new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  for (let k = 0; k < 5; k++) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(30, 900, 16, 1, true).translate(0, -450, 0), beamMat);
    const x = (r() - 0.5) * 1800, z = (r() - 0.5) * 1800;
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    beam.rotation.x = Math.PI;
    holder.add(beam);
    g.add(holder);
    const ph = r() * 6;
    upd.push((tt) => holder.rotation.set(Math.sin(tt * 0.3 + ph) * 0.5, 0, Math.cos(tt * 0.23 + ph) * 0.5));
  }
  finish(c, g, upd);
}

// ================================================================ Unterwasserwelt
function layoutOcean(c) {
  const r = rng(808);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const base = (x, z) => -5 + 18 * Math.sin(x / 150) * Math.cos(z / 170) + 9 * Math.sin(x / 61 + z / 47);
  const t = makeTerrain(c, base, { clear: 24 });
  c.groundFn = t.fn;
  c.ceilY = 300;
  c.bounds = { center: V(250, 0, 0), r: 1500 };
  g.add(new THREE.HemisphereLight('#9fe8ff', '#1a3a4a', 1.5));
  const sun = new THREE.DirectionalLight('#c8f4ff', 1.0);
  sun.position.set(100, 800, 100);
  g.add(sun);
  g.add(
    terrainMesh(t, (y, ny, x, z, out) => {
      out.set('#d8c79a').lerp(new THREE.Color('#b8a87a'), 0.5 + 0.5 * Math.sin(x / 25 + z / 31));
      if (ny < 0.8) out.set('#7a8a8a');
    })
  );
  // Wasseroberflaeche von unten
  const surfMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vP;
      void main() {
        float w = sin(vP.x * 0.02 + uTime) * sin(vP.y * 0.023 - uTime * 0.8) + sin((vP.x + vP.y) * 0.011 + uTime * 0.6);
        vec3 col = mix(vec3(0.15, 0.55, 0.75), vec3(0.75, 0.95, 1.0), smoothstep(0.6, 1.8, w));
        gl_FragColor = vec4(col, 0.9);
      }`,
    side: THREE.DoubleSide,
    transparent: true,
  });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000).rotateX(Math.PI / 2), surfMat);
  surf.position.y = 300;
  g.add(surf);
  upd.push((tt) => (surfMat.uniforms.uTime.value = tt));
  // Lichtstrahlen
  const rayMat = new THREE.MeshBasicMaterial({ color: '#bff4ff', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  for (let k = 0; k < 18; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i];
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(20 + r() * 30, 320), rayMat);
    ray.position.set(P.x + (r() - 0.5) * 160, 140, P.z + (r() - 0.5) * 160);
    ray.rotation.set(0, r() * 3, 0.25);
    g.add(ray);
    const ph = r() * 6;
    upd.push((tt) => (ray.rotation.z = 0.25 + Math.sin(tt * 0.3 + ph) * 0.05));
  }
  // Schiffswrack (Strecke laeuft entlang z bei x = 0, y = 60 durch den Rumpf)
  for (let j = 1; j <= 4; j++) busy(c, j);
  const wood = lam('#6a4a30'), wood2 = lam('#5a3a24');
  const HL = 120, HW = 24, Y0 = 26, Y1 = 92;
  for (const sd of [-1, 1]) {
    box(g, col, sd < 0 ? wood : wood2, sd * HW, (Y0 + Y1) / 2, 0, 2, (Y1 - Y0) / 2, HL, 1, 0);
    // Loecher in der Bordwand (dunkle Flecken)
    for (let k = 0; k < 6; k++) box(g, null, lam('#1a120c'), sd * (HW + 2.1 * sd * 0 + 0), 70, -HL + 20 + k * 40, 2.2, 4, 5, 1, 0, false);
  }
  box(g, col, wood2, 0, Y1 + 2, 10, HW + 2, 2, HL - 10, 1, 0);
  box(g, col, wood, 0, Y0 - 3, 0, HW, 3, HL, 1, 0);
  cap(g, col, wood, 0, Y1 + 4, -40, Y1 + 50, 2.5, 6);
  const mast2 = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.2, 60, 6), wood);
  mast2.position.set(18, Y1 + 10, 50);
  mast2.rotation.z = 1.1;
  g.add(mast2);
  const chest = new THREE.Group();
  chest.add(new THREE.Mesh(new THREE.BoxGeometry(6, 4, 4), lam('#8a5a2a')));
  const goldPile = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23b' }));
  goldPile.position.y = 2;
  chest.add(goldPile);
  chest.position.set(-15, Y0 + 2, 30);
  g.add(chest);
  const glow = new THREE.PointLight('#ffd27a', 600, 90, 2);
  glow.position.set(-12, Y0 + 12, 30);
  g.add(glow);
  // Felsboegen ueber der Strecke
  const rockMat = lam('#5a6a70');
  [0.6, 0.75, 0.9].forEach((fr) => {
    busy(c, Math.round(c.rings * fr));
    const f = ringFrame(c, Math.round(c.rings * fr));
    const top = f.P.y + 20;
    for (const sd of [-1, 1]) {
      const x = f.P.x + f.N.x * sd * 26, z = f.P.z + f.N.z * sd * 26;
      cap(g, col, rockMat, x, t.fn(x, z) - 3, z, top, 7, 7);
    }
    const a = V(f.P.x - f.N.x * 26, top, f.P.z - f.N.z * 26), b = V(f.P.x + f.N.x * 26, top, f.P.z + f.N.z * 26);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 52, 7).rotateZ(Math.PI / 2), rockMat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.rotation.y = Math.atan2(-f.N.z, f.N.x);
    g.add(m);
    col.caps.push({ a, b, r: 7 });
  });
  // Korallen und Seetang
  const coralCols = ['#ff6f91', '#ffb347', '#c58bff', '#5ff0d0', '#ff4f4f', '#ffe15a'];
  const NC = 500;
  const coral = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0), lam('#ffffff'), NC);
  const coralBall = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), lam('#ffffff'), NC);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1), p = V(0, 0, 0), e = new THREE.Euler();
  let n1 = 0, n2 = 0;
  for (let tries = 0; tries < 5000 && (n1 < NC || n2 < NC); tries++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (r() - 0.5) * 300;
    const x = P.x + Nn.x * d + (r() - 0.5) * 40, z = P.z + Nn.z * d + (r() - 0.5) * 40;
    if (Math.abs(x) < 30 && Math.abs(z) < 130) continue;
    const y = t.fn(x, z);
    const cl = new THREE.Color(coralCols[Math.floor(r() * coralCols.length)]);
    if (r() < 0.55 && n1 < NC) {
      const sc = 1.5 + r() * 3;
      q.setFromEuler(e.set((r() - 0.5) * 0.6, r() * 6, (r() - 0.5) * 0.6));
      m4.compose(p.set(x, y - 0.5, z), q, s.set(sc, sc * (2 + r() * 3), sc));
      coral.setMatrixAt(n1, m4);
      coral.setColorAt(n1++, cl);
    } else if (n2 < NC) {
      const sc = 2 + r() * 4;
      m4.compose(p.set(x, y, z), q.identity(), s.set(sc, sc * 0.7, sc));
      coralBall.setMatrixAt(n2, m4);
      coralBall.setColorAt(n2++, cl);
    }
  }
  coral.count = n1;
  coralBall.count = n2;
  g.add(coral, coralBall);
  const NK = 180;
  const kelp = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 1, 0.2).translate(0, 0.5, 0), lam('#3a8a3a'), NK);
  const kelpInfo = [];
  for (let k = 0; k < NK; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (r() < 0.5 ? -1 : 1) * (22 + r() * 90);
    const x = P.x + Nn.x * d, z = P.z + Nn.z * d;
    const y = t.fn(x, z);
    kelpInfo.push({ x, y, z, h: Math.min(20 + r() * 50, P.y - y + 10), ph: r() * 6 });
  }
  kelp.count = NK;
  g.add(kelp);
  upd.push((tt) => {
    kelpInfo.forEach((k, i) => {
      q.setFromEuler(e.set(Math.sin(tt * 0.7 + k.ph) * 0.15, k.ph, Math.cos(tt * 0.6 + k.ph) * 0.15));
      m4.compose(p.set(k.x, k.y - 1, k.z), q, s.set(1, k.h, 1));
      kelp.setMatrixAt(i, m4);
    });
    kelp.instanceMatrix.needsUpdate = true;
  });
  // Fischschwaerme
  for (let k = 0; k < 9; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i];
    flock(g, upd, { cx: P.x, cy: P.y + (r() - 0.5) * 30, cz: P.z, radius: 25 + r() * 40, n: 10 + Math.floor(r() * 10), color: ['#ffd23b', '#ff8a3b', '#5fd0ff', '#ffffff'][k % 4], size: 0.7, speed: 0.5, flap: 14, seed: 500 + k, wobble: 8 });
  }
  // Wale
  const whaleMat = lam('#3d5a70');
  for (let k = 0; k < 3; k++) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8).scale(3, 2.4, 10), whaleMat));
    const tailF = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 3), whaleMat);
    tailF.position.z = 10.5;
    w.add(tailF);
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 2), whaleMat);
      fin.position.set(sx * 3.5, -1, -2);
      fin.rotation.z = sx * 0.4;
      w.add(fin);
    }
    w.scale.setScalar(4 + k);
    g.add(w);
    const cx = (r() - 0.5) * 1200 + 250, cz = (r() - 0.5) * 1200, R = 250 + r() * 200, y = 150 + r() * 100, ph = r() * 6;
    upd.push((tt) => {
      const a = ph + tt * 0.03;
      w.position.set(cx + Math.cos(a) * R, y + Math.sin(tt * 0.3) * 10, cz + Math.sin(a) * R);
      w.rotation.y = -a;
      tailF.rotation.x = Math.sin(tt * 1.5) * 0.4;
    });
  }
  // Quallen
  const jellyMat = new THREE.MeshBasicMaterial({ color: '#ff9ff3', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let k = 0; k < 50; k++) {
    const jf = new THREE.Group();
    jf.add(new THREE.Mesh(new THREE.SphereGeometry(2.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), jellyMat));
    for (let l = 0; l < 4; l++) {
      const ten = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 3).translate(0, -3, 0), jellyMat);
      ten.position.set(Math.cos(l * 1.57) * 1.2, 0, Math.sin(l * 1.57) * 1.2);
      jf.add(ten);
    }
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (r() < 0.5 ? -1 : 1) * (12 + r() * 60);
    const x = P.x + Nn.x * d, z = P.z + Nn.z * d, y0 = P.y + (r() - 0.5) * 40, ph = r() * 6;
    g.add(jf);
    upd.push((tt) => {
      jf.position.set(x, y0 + Math.sin(tt * 0.5 + ph) * 6, z);
      jf.scale.set(1 + Math.sin(tt * 2 + ph) * 0.15, 1 - Math.sin(tt * 2 + ph) * 0.1, 1 + Math.sin(tt * 2 + ph) * 0.15);
    });
  }
  // Luftblasen
  {
    const n = 800, pos = new Float32Array(n * 3), seed = [];
    for (let i = 0; i < n; i++) {
      const P = c.sP[Math.floor(r() * c.sP.length)];
      seed.push([P.x + (r() - 0.5) * 200, P.z + (r() - 0.5) * 200, r() * 300, 8 + r() * 12]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#e0faff', size: 0.9, map: dot(), transparent: true, opacity: 0.8, depthWrite: false }));
    pts.frustumCulled = false;
    g.add(pts);
    upd.push((tt) => {
      for (let i = 0; i < n; i++) {
        const sd = seed[i];
        pos[i * 3] = sd[0] + Math.sin(tt + i) * 1.5;
        pos[i * 3 + 1] = (sd[2] + tt * sd[3]) % 300;
        pos[i * 3 + 2] = sd[1];
      }
      geo.attributes.position.needsUpdate = true;
    });
  }
  finish(c, g, upd);
}


// ================================================================ Gewittersturm mit Tornado
function stripeTex(c1, c2, n = 8, diag = true) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = c1;
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = c2;
  const w = 64 / n;
  for (let k = -n; k < n * 2; k += 2) {
    x.beginPath();
    if (diag) {
      x.moveTo(k * w, 0);
      x.lineTo(k * w + w, 0);
      x.lineTo(k * w + w + 64, 64);
      x.lineTo(k * w + 64, 64);
    } else {
      x.rect(0, k * w, 64, w);
    }
    x.fill();
  }
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  return tx;
}
// Kollisionskugeln entlang eines Rings (Torus) um P, Achse A
function torusCol(col, P, A, R, tube, n = 20) {
  const a = A.clone().normalize();
  const u = Math.abs(a.y) < 0.9 ? V(0, 1, 0).cross(a).normalize() : V(1, 0, 0).cross(a).normalize();
  const w = a.clone().cross(u);
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    col.spheres.push({ p: P.clone().addScaledVector(u, Math.cos(t) * R).addScaledVector(w, Math.sin(t) * R), r: tube });
  }
}
// Mesh so drehen, dass seine z-Achse entlang T zeigt
function faceAlong(m, T) {
  m.quaternion.setFromUnitVectors(V(0, 0, 1), T.clone().normalize());
}

function layoutStorm(c) {
  const r = rng(4242);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const TX = 40, TZ = -150; // Tornado
  const isl = [[-350, 250, 110], [820, 380, 140], [300, -900, 120], [-900, -300, 130], [-250, -750, 90], [600, 750, 100]];
  const base = (x, z) => {
    let y = -40;
    for (const [ix, iz, rr] of isl) y = Math.max(y, -40 + 110 * Math.exp(-((x - ix) ** 2 + (z - iz) ** 2) / (rr * rr)) + 8 * Math.sin(x / 23 + z / 31));
    return y;
  };
  const t = makeTerrain(c, base, { clear: 26 });
  c.groundFn = (x, z) => Math.max(0, t.fn(x, z));
  c.groundWater = true;
  c.waterY = 0;
  c.ceilY = 330;
  c.bounds = { center: V(0, 0, -50), r: 1500 };
  const hemi = new THREE.HemisphereLight('#9aa4b8', '#2a3038', 1.3);
  g.add(hemi);
  const sun = new THREE.DirectionalLight('#c8d0e0', 0.9);
  sun.position.set(-300, 700, 200);
  g.add(sun);
  g.add(
    terrainMesh(t, (y, ny, x, z, out) => {
      if (y < 3) out.set('#c8b890');
      else if (ny < 0.75) out.set('#5a5e64');
      else out.set('#4a7a3a').lerp(new THREE.Color('#3a5a30'), 0.5 + 0.5 * Math.sin(x / 19 + z / 23));
    })
  );
  // Stuermisches Meer mit Wellen
  const seaGeo = new THREE.PlaneGeometry(5000, 5000, 90, 90).rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, new THREE.MeshPhongMaterial({ color: '#2c4654', shininess: 60, specular: '#8aa0b0', flatShading: true }));
  sea.position.y = -0.5;
  g.add(sea);
  const sp = seaGeo.attributes.position, sx = [], sz = [];
  for (let k = 0; k < sp.count; k++) {
    sx.push(sp.getX(k));
    sz.push(sp.getZ(k));
  }
  upd.push((tt) => {
    for (let k = 0; k < sp.count; k++) sp.setY(k, 2.2 * Math.sin(sx[k] / 40 + tt * 1.6) + 1.6 * Math.sin(sz[k] / 27 - tt * 1.2 + sx[k] / 90));
    sp.needsUpdate = true;
  });
  // Tornado: wirbelnder Trichter
  const tornMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main() {
        float s = sin((vUv.x * 6.2832 * 3.0) + vUv.y * 14.0 - uTime * 6.0);
        float s2 = sin((vUv.x * 6.2832 * 7.0) - vUv.y * 22.0 - uTime * 9.0);
        float v = 0.5 + 0.3 * s + 0.2 * s2;
        vec3 col = mix(vec3(0.28, 0.29, 0.32), vec3(0.72, 0.72, 0.74), v);
        float a = (0.55 + 0.35 * v) * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.8, 1.0, vUv.y));
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const torn = new THREE.Group();
  torn.position.set(TX, 0, TZ);
  for (const [rt, rb, sc] of [[150, 22, 1], [120, 14, 0.8]]) {
    const geo = new THREE.CylinderGeometry(rt, rb, 360, 32, 24, true).translate(0, 180, 0);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      const off = Math.sin(y / 70) * 18;
      p.setX(k, p.getX(k) + off);
    }
    const m = new THREE.Mesh(geo, tornMat);
    m.scale.setScalar(sc);
    torn.add(m);
  }
  g.add(torn);
  col.caps.push({ a: V(TX, 0, TZ), b: V(TX, 330, TZ), r: 30 });
  // Gischt am Fuss
  const sprayMat = new THREE.MeshLambertMaterial({ color: '#c8d4dc', transparent: true, opacity: 0.5 });
  const spray = new THREE.Mesh(new THREE.TorusGeometry(40, 14, 8, 24).rotateX(Math.PI / 2), sprayMat);
  spray.position.set(TX, 6, TZ);
  g.add(spray);
  upd.push((tt) => {
    tornMat.uniforms.uTime.value = tt;
    torn.rotation.y = tt * 2.2;
    torn.children[0].rotation.y = Math.sin(tt * 0.7) * 0.2;
    spray.scale.setScalar(1 + Math.sin(tt * 5) * 0.12);
    spray.rotation.y = -tt * 3;
  });
  // Herumwirbelnde Sachen: Kisten, Faesser, Bretter und eine Kuh
  const debris = [];
  const crate = lam('#8a6a3a'), barrel = lam('#6a4a2a'), plank = lam('#a0804a');
  for (let k = 0; k < 26; k++) {
    let m;
    const kind = k % 3;
    if (kind === 0) m = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), crate);
    else if (kind === 1) m = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 6, 8), barrel);
    else m = new THREE.Mesh(new THREE.BoxGeometry(12, 1, 2.5), plank);
    g.add(m);
    debris.push({ m, h: 20 + r() * 290, rad: 30 + r() * 80, ph: r() * 6.28, sp: 1.2 + r() * 1.5 });
  }
  {
    const cow = new THREE.Group();
    const white = lam('#f4f0e8'), blk = lam('#222'), pink = lam('#e8a0a0');
    cow.add(new THREE.Mesh(new THREE.BoxGeometry(5, 4, 9), white));
    const spot = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.5, 3), blk);
    spot.position.set(0, 0.8, 1);
    cow.add(spot);
    const head = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3.5), white);
    head.position.set(0, 1.5, -5.5);
    cow.add(head);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 1), pink);
    nose.position.set(0, 0.8, -7.4);
    cow.add(nose);
    for (const [lx, lz] of [[-1.8, -3], [1.8, -3], [-1.8, 3], [1.8, 3]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1, 3.5, 1), white);
      leg.position.set(lx, -3.5, lz);
      cow.add(leg);
    }
    cow.scale.setScalar(1.4);
    g.add(cow);
    debris.push({ m: cow, h: 160, rad: 70, ph: 0, sp: 1.4, cow: true });
  }
  upd.push((tt) => {
    for (const d of debris) {
      const a = d.ph + tt * d.sp;
      const rad = d.rad + d.h * 0.25;
      d.m.position.set(TX + Math.cos(a) * rad, d.h + Math.sin(tt * 0.8 + d.ph) * 20, TZ + Math.sin(a) * rad);
      d.m.rotation.set(tt * d.sp * 1.3, tt * d.sp, tt * 0.7 + d.ph);
    }
  });
  // Wind des Tornados: zieht seitlich mit und hebt leicht an
  const R = 420;
  c.forceFn = (k, dt) => {
    const dx = k.pos.x - TX, dz = k.pos.z - TZ;
    const d = Math.hypot(dx, dz);
    if (d > R || d < 1) return;
    const s = 1 - d / R;
    const v = 26 * s * s;
    k.pos.x += (-dz / d) * v * dt;
    k.pos.z += (dx / d) * v * dt;
    k.pos.y += 10 * s * dt;
    if (d < 70) {
      k.pos.x += (dx / d) * (70 - d) * dt * 3;
      k.pos.z += (dz / d) * (70 - d) * dt * 3;
    }
  };
  // Dunkle Wolkendecke, die sich um den Tornado dreht
  const cloudG = new THREE.Group();
  cloudG.position.set(TX, 0, TZ);
  const cm1 = lam('#3a3e48'), cm2 = lam('#4c505a');
  for (let k = 0; k < 140; k++) {
    const a = r() * Math.PI * 2, rr = 120 + Math.sqrt(r()) * 1500;
    const m = new THREE.Mesh(new THREE.SphereGeometry(60 + r() * 80, 7, 5), k % 2 ? cm1 : cm2);
    m.scale.y = 0.35;
    m.position.set(Math.cos(a) * rr, 360 + r() * 50, Math.sin(a) * rr);
    cloudG.add(m);
  }
  g.add(cloudG);
  upd.push((tt) => (cloudG.rotation.y = tt * 0.03));
  // Regen (im Shader fallend)
  {
    const n = 26000, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const P = c.sP[Math.floor(r() * c.sP.length)];
      pos[i * 3] = P.x + (r() - 0.5) * 360;
      pos[i * 3 + 1] = r() * 340;
      pos[i * 3 + 2] = P.z + (r() - 0.5) * 360;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `uniform float uTime;
        void main() {
          float y = mod(position.y - uTime * 140.0, 340.0);
          vec4 mv = modelViewMatrix * vec4(position.x + y * 0.15, y, position.z, 1.0);
          gl_PointSize = clamp(300.0 / -mv.z, 1.0, 24.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `void main() {
          vec2 q = gl_PointCoord - 0.5;
          if (abs(q.x + q.y * 0.15) > 0.06) discard;
          gl_FragColor = vec4(0.75, 0.82, 0.92, 0.55);
        }`,
      transparent: true,
      depthWrite: false,
    });
    const rain = new THREE.Points(geo, rainMat);
    rain.frustumCulled = false;
    g.add(rain);
    upd.push((tt) => (rainMat.uniforms.uTime.value = tt));
  }
  // Leuchtturm auf der Insel
  {
    const [ix, iz] = isl[0];
    const gy = c.groundFn(ix, iz);
    const tower = lam('#f0f0f0'), red = lam('#c83030');
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(9 - k * 0.6, 9.6 - k * 0.6, 12, 12), k % 2 ? red : tower);
      m.position.set(ix, gy + 6 + k * 12, iz);
      g.add(m);
    }
    col.caps.push({ a: V(ix, gy - 2, iz), b: V(ix, gy + 82, iz), r: 9.5 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff4b0' }));
    lamp.position.set(ix, gy + 78, iz);
    g.add(lamp);
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fff4b0', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Group();
    beam.position.copy(lamp.position);
    for (const sd of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(30, 400, 16, 1, true).translate(0, -200, 0), beamMat);
      cone.rotation.z = (sd * Math.PI) / 2;
      beam.add(cone);
    }
    g.add(beam);
    upd.push((tt) => (beam.rotation.y = tt * 1.2));
  }
  // Schaukelnde Boote
  const hull = lam('#7a4a2a'), sail = lam('#e8e0d0', { side: THREE.DoubleSide });
  for (let k = 0; k < 5; k++) {
    let x, z;
    do {
      x = (r() - 0.5) * 2400;
      z = (r() - 0.5) * 2400;
    } while (nearPath(c, x, z).d < 120 || t.fn(x, z) > -8 || Math.hypot(x - TX, z - TZ) < 300);
    const b = new THREE.Group();
    b.add(new THREE.Mesh(new THREE.BoxGeometry(6, 3, 16), hull));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 16, 5), hull);
    mast.position.y = 9;
    b.add(mast);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(9, 12).translate(0, 8, 0), sail);
    s.rotation.y = Math.PI / 2;
    b.add(s);
    b.position.set(x, 1, z);
    b.rotation.y = r() * 6;
    g.add(b);
    const ph = r() * 6;
    upd.push((tt) => {
      b.rotation.z = Math.sin(tt * 1.7 + ph) * 0.3;
      b.rotation.x = Math.sin(tt * 1.3 + ph) * 0.2;
      b.position.y = 1 + Math.sin(tt * 1.6 + ph) * 1.5;
    });
  }
  // Blitze: erst leuchtet eine Warnung, dann schlaegt der Blitz ein (Hindernis!)
  c.hazards = c.hazards || [];
  const boltMat = new THREE.MeshBasicMaterial({ color: '#e8f0ff', fog: false });
  const warnMat = new THREE.MeshBasicMaterial({ color: '#ffe040', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#c8d8ff', transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const flash = new THREE.PointLight('#d8e4ff', 0, 900, 1.2);
  g.add(flash);
  let flashT = -9;
  const strikeRings = [2, 5, 8, 11, 14, 17, 20];
  strikeRings.forEach((j, n) => {
    const f = ringFrame(c, j + 0.5);
    const P = f.P.clone().addScaledVector(f.N, (r() - 0.5) * 10);
    // Zickzack-Blitz von der Wolke bis ins Meer
    const bolt = new THREE.Group();
    let prev = V(0, 340 - P.y, 0);
    const segs = 12;
    for (let s = 1; s <= segs; s++) {
      const y = 340 - P.y - (s / segs) * 340;
      const next = s === segs ? V(0, -P.y, 0) : V((r() - 0.5) * 18, y, (r() - 0.5) * 18);
      const len = prev.distanceTo(next);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, len, 5), boltMat);
      m.position.copy(prev).add(next).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), next.clone().sub(prev).normalize());
      bolt.add(m);
      prev = next;
    }
    bolt.position.copy(P);
    bolt.visible = false;
    g.add(bolt);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(16, 12, 8), glowMat.clone());
    glow.position.copy(P);
    g.add(glow);
    const warn = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 8), warnMat.clone());
    warn.position.copy(P);
    warn.visible = false;
    g.add(warn);
    const cloudGlow = new THREE.Mesh(new THREE.SphereGeometry(50, 10, 6), glowMat.clone());
    cloudGlow.scale.y = 0.4;
    cloudGlow.position.set(P.x, 350, P.z);
    g.add(cloudGlow);
    const hz = { pos: P, r: 8, active: false, msg: 'Vom Blitz getroffen!' };
    c.hazards.push(hz);
    const cycle = 5 + r() * 3, ph = n * 1.37;
    upd.push((tt) => {
      const q = (tt + ph) % cycle;
      const warnOn = q > cycle - 2.2 && q < cycle - 0.4;
      const strike = q >= cycle - 0.4;
      warn.visible = warnOn;
      if (warnOn) {
        const w = 0.5 + 0.5 * Math.sin(tt * 18);
        warn.material.opacity = 0.25 + 0.5 * w;
        cloudGlow.material.opacity = 0.2 * w;
      } else cloudGlow.material.opacity = strike ? 0.6 : 0;
      bolt.visible = strike && Math.sin(tt * 60) > -0.6;
      glow.material.opacity = strike ? 0.5 : 0;
      hz.active = strike;
      if (strike && tt - flashT > 0.3) {
        flashT = tt;
        flash.position.set(P.x, P.y + 80, P.z);
      }
    });
  });
  upd.push((tt) => {
    const a = tt - flashT;
    flash.intensity = a < 0.35 ? 9000 * (1 - a / 0.35) : 0;
    hemi.intensity = 1.3 + (a < 0.25 ? 2.5 * (1 - a / 0.25) : 0);
  });
  // Moewen kaempfen gegen den Wind
  for (let k = 0; k < 3; k++) {
    const [ix, iz] = isl[k + 1];
    flock(g, upd, { cx: ix, cy: 120, cz: iz, radius: 70, n: 4, color: '#e8e8e8', size: 2.2, speed: 0.3, flap: 5, seed: 900 + k });
  }
  finish(c, g, upd);
}

// ================================================================ Riesen-Kueche (du bist winzig klein)
function checkerTex(c1, c2, n = 2) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  const w = 64 / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      x.fillStyle = (i + j) % 2 ? c1 : c2;
      x.fillRect(i * w, j * w, w, w);
    }
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.magFilter = THREE.NearestFilter;
  return tx;
}
function layoutKitchen(c) {
  const r = rng(5150);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const B = { x0: -1000, x1: 1000, z0: -800, z1: 800, h: 900 };
  c.box = { min: V(B.x0, 0, B.z0), max: V(B.x1, B.h, B.z1) };
  c.groundFn = () => 0;
  c.bounds = { center: V(0, 0, 0), r: 1300 };
  g.add(new THREE.HemisphereLight('#fff8e8', '#c8a880', 1.6));
  const sun = new THREE.DirectionalLight('#fff0d0', 1.3);
  sun.position.set(-900, 600, 200);
  g.add(sun);
  // Boden, Waende, Decke
  const floorTex = checkerTex('#f4f0e6', '#c84a3a');
  floorTex.repeat.set(20, 16);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 1600).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorTex }));
  g.add(floor);
  const wallMat = new THREE.MeshLambertMaterial({ color: '#f4e2b0', side: THREE.DoubleSide });
  for (const [x, z, ry, w] of [[0, B.z0, 0, 2000], [0, B.z1, Math.PI, 2000], [B.x0, 0, Math.PI / 2, 1600], [B.x1, 0, -Math.PI / 2, 1600]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, B.h), wallMat);
    m.position.set(x, B.h / 2, z);
    m.rotation.y = ry;
    g.add(m);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(2000, 1600).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#fbf6ea' }));
  ceil.position.y = B.h;
  g.add(ceil);
  // Fliesenspiegel
  const tileTex = checkerTex('#ffffff', '#cfe4f0', 4);
  tileTex.repeat.set(30, 4);
  const tiles = new THREE.Mesh(new THREE.PlaneGeometry(1800, 240), new THREE.MeshLambertMaterial({ map: tileTex }));
  tiles.position.set(-100, 480, B.z0 + 1);
  g.add(tiles);
  // Fenster mit Himmel
  {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(500, 340), new THREE.MeshBasicMaterial({ color: '#a8dcff', fog: false }));
    sky.position.set(B.x0 + 1, 560, -50);
    sky.rotation.y = Math.PI / 2;
    g.add(sky);
    const frame = lam('#ffffff');
    for (const [y, z, hy, hz] of [[390, -50, 8, 260], [730, -50, 8, 260], [560, -300, 178, 8], [560, 200, 178, 8], [560, -50, 178, 5], [560, -50, 5, 260]])
      box(g, null, frame, B.x0 + 3, y, z, 4, hy, hz, 1, 0, false);
    const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false });
    for (let k = 0; k < 4; k++) {
      const cl = new THREE.Mesh(new THREE.SphereGeometry(30 + r() * 20, 8, 6), cloudMat);
      cl.scale.set(0.2, 0.6, 1.6);
      cl.position.set(B.x0 + 2, 600 + r() * 100, -250 + k * 120);
      g.add(cl);
    }
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(500, 1100), new THREE.MeshBasicMaterial({ color: '#fff6d0', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    ray.position.set(-600, 330, -50);
    ray.rotation.set(-Math.PI / 2, 0, 0);
    ray.rotation.order = 'YXZ';
    ray.rotation.y = 0;
    ray.rotation.x = -1.0;
    g.add(ray);
  }
  // Arbeitsplatte entlang der hinteren Wand
  const CT = 360, CZ = -560;
  const cabMat = lam('#7ab0c8'), topMat = lam('#e8e0d0'), knob = lam('#d8c060');
  box(g, col, cabMat, -100, CT / 2 - 10, (B.z0 + CZ) / 2, 900, CT / 2 - 10, (CZ - B.z0) / 2 - 10, 1, 0);
  box(g, col, topMat, -100, CT - 10, (B.z0 + CZ) / 2 + 5, 902, 10, (CZ - B.z0) / 2 + 5, 1, 0);
  for (let x = -950; x < 780; x += 160) {
    box(g, null, lam('#8cc0d6'), x + 75, 160, CZ - 8, 70, 140, 2, 1, 0, false);
    box(g, null, knob, x + 130, 270, CZ - 4, 5, 5, 5, 1, 0, false);
  }
  // Haengeschraenke
  box(g, col, cabMat, -200, 740, -725, 780, 120, 75, 1, 0);
  for (let x = -960; x < 560; x += 190) box(g, null, lam('#8cc0d6'), x + 92, 740, -648, 88, 110, 2, 1, 0, false);
  // Riesige Tasse: durch den Henkel fliegen!
  {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < c.sP.length; i++) {
      const p = c.sP[i];
      const d = (p.x - 0) ** 2 + (p.z + 590) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const P = c.sP[bi];
    const T = V(c.sT[bi].x, 0, c.sT[bi].z).normalize();
    let Nn = V(-T.z, 0, T.x);
    if (Nn.z > 0) Nn.negate();
    const MR = 70, MH = 150, HR = 40;
    const mugC = P.clone().addScaledVector(Nn, MR + 30);
    const bottom = P.y - MH / 2;
    if (bottom > CT + 1) {
      // Kochbuecher als Sockel
      let y = CT;
      const bookCols = ['#c83a3a', '#3a6ac8', '#3aa04a'];
      let k = 0;
      while (y < bottom - 1) {
        const hh = Math.min(18, bottom - y);
        box(g, col, lam(bookCols[k++ % 3]), mugC.x, y + hh / 2, mugC.z, 85 - k * 3, hh / 2, 62, 1, 0.2 * k);
        y += hh;
      }
    }
    const mugMat = lam('#f0f0f0'), mugIn = lam('#5a3418');
    const body = new THREE.Mesh(new THREE.CylinderGeometry(MR, MR * 0.92, MH, 28), mugMat);
    body.position.set(mugC.x, bottom + MH / 2, mugC.z);
    g.add(body);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(MR - 4, 28).rotateX(-Math.PI / 2), mugIn);
    coffee.position.set(mugC.x, bottom + MH - 10, mugC.z);
    g.add(coffee);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(MR + 0.5, MR + 0.5, 22, 28, 1, true), lam('#e04a6a'));
    band.position.set(mugC.x, bottom + MH * 0.7, mugC.z);
    g.add(band);
    col.caps.push({ a: V(mugC.x, bottom, mugC.z), b: V(mugC.x, bottom + MH, mugC.z), r: MR });
    const handle = new THREE.Mesh(new THREE.TorusGeometry(HR, 9, 10, 28), mugMat);
    handle.position.copy(P);
    faceAlong(handle, T);
    g.add(handle);
    // nur der aeussere Teil des Henkels stoesst (der innere steckt in der Tasse)
    const hc = { spheres: [], caps: [], boxes: [] };
    torusCol(hc, P, T, HR, 9, 22);
    for (const s of hc.spheres) if (s.p.distanceTo(V(mugC.x, s.p.y, mugC.z)) > MR + 2) col.spheres.push(s);
    // Dampf
    const steam = [];
    const stMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false });
    for (let k = 0; k < 10; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(14, 8, 6), stMat);
      g.add(s);
      steam.push(s);
    }
    upd.push((tt) => {
      steam.forEach((s, k) => {
        const q = (tt * 0.25 + k / 10) % 1;
        s.position.set(mugC.x + Math.sin(tt + k * 2) * 15 * q, bottom + MH + q * 160, mugC.z + Math.cos(tt * 0.8 + k) * 12 * q);
        s.scale.setScalar(0.5 + q * 1.6);
      });
    });
    c.mugIdx = bi;
  }
  // Herd mit Toepfen
  {
    box(g, null, lam('#2a2a2a'), 560, CT + 1, -690, 190, 2, 110, 1, 0, false);
    const potMat = lam('#b8bcc4'), potIn = lam('#d86030');
    const stMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false });
    for (const [x, rr, hh] of [[470, 60, 90], [650, 48, 70]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, hh, 24, 1, true), potMat);
      pot.position.set(x, CT + hh / 2, -690);
      pot.material.side = THREE.DoubleSide;
      g.add(pot);
      col.caps.push({ a: V(x, CT, -690), b: V(x, CT + hh, -690), r: rr });
      const soup = new THREE.Mesh(new THREE.CircleGeometry(rr - 2, 24).rotateX(-Math.PI / 2), potIn);
      soup.position.set(x, CT + hh - 12, -690);
      g.add(soup);
      const hnd = new THREE.Mesh(new THREE.BoxGeometry(70, 6, 10), lam('#3a3a3a'));
      hnd.position.set(x, CT + hh - 8, -690 + rr + 30);
      hnd.rotation.y = Math.PI / 2;
      g.add(hnd);
      const puffs = [];
      for (let k = 0; k < 8; k++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(rr * 0.35, 8, 6), stMat);
        g.add(s);
        puffs.push(s);
      }
      const bubbles = [];
      for (let k = 0; k < 6; k++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(5, 6, 4), potIn);
        g.add(b);
        bubbles.push(b);
      }
      upd.push((tt) => {
        puffs.forEach((s, k) => {
          const q = (tt * 0.3 + k / 8) % 1;
          s.position.set(x + Math.sin(tt * 1.3 + k) * 20 * q, CT + hh + q * 220, -690 + Math.cos(tt + k * 3) * 20 * q);
          s.scale.setScalar(0.6 + q * 2);
        });
        bubbles.forEach((b, k) => {
          const q = (tt * 1.5 + k / 6) % 1;
          b.position.set(x + Math.cos(k * 2.1) * rr * 0.5, CT + hh - 12, -690 + Math.sin(k * 2.1) * rr * 0.5);
          b.scale.setScalar(Math.sin(q * Math.PI) + 0.01);
        });
      });
    }
  }
  // Toaster, der Toast hochspringen laesst
  {
    const tm = lam('#c8ccd4');
    box(g, col, tm, -330, CT + 40, -700, 75, 40, 45, 1, 0);
    const toastMat = lam('#d8a050');
    const toasts = [];
    for (const dz of [-15, 15]) {
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(80, 70, 8), toastMat);
      g.add(t1);
      toasts.push([t1, dz]);
    }
    upd.push((tt) => {
      const q = tt % 6;
      const h = q > 5 ? Math.sin(((q - 5) / 1) * Math.PI) * 90 : 0;
      for (const [t1, dz] of toasts) t1.position.set(-330, CT + 55 + h, -700 + dz);
    });
  }
  // Spuele mit laufendem Wasserhahn
  {
    box(g, null, lam('#9aa0a8'), -720, CT + 1, -680, 130, 2, 90, 1, 0, false);
    const metal = lam('#c8ccd4');
    cap(g, col, metal, -720, CT, -770, CT + 130, 7, 8);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 80, 8), metal);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(-720, CT + 130, -730);
    g.add(arm);
    const wm = waterfallMat();
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 125, 10, 1, true), wm);
    stream.position.set(-720, CT + 65, -692);
    g.add(stream);
    upd.push((tt) => (wm.uniforms.uTime.value = tt * 2));
  }
  // Schneidebrett mit Karotte
  box(g, null, lam('#c89a5a'), 180, CT + 3, -680, 110, 3, 70, 1, 0.3, false);
  {
    const car = new THREE.Mesh(new THREE.ConeGeometry(16, 150, 10), lam('#f08020'));
    car.rotation.z = Math.PI / 2;
    car.rotation.y = 0.3;
    car.position.set(170, CT + 20, -690);
    g.add(car);
  }
  // Kuehlschrank
  {
    const fm = lam('#f4f6f8');
    box(g, col, fm, 910, 410, -630, 90, 410, 170, 1, 0);
    box(g, null, lam('#e0e4e8'), 818, 600, -630, 2, 2, 168, 1, 0, false);
    box(g, null, lam('#a0a8b0'), 816, 470, -500, 4, 60, 5, 1, 0, false);
    box(g, null, lam('#a0a8b0'), 816, 680, -500, 4, 50, 5, 1, 0, false);
    const magC = ['#e84a4a', '#4a9ae8', '#f0c830', '#5ac85a'];
    for (let k = 0; k < 8; k++) box(g, null, lam(magC[k % 4]), 818, 300 + r() * 450, -760 + r() * 260, 3, 12, 12, 1, 0, false);
  }
  // Tisch, unter dem die Strecke durchfuehrt
  {
    const wood = lam('#b07a48'), wood2 = lam('#9a6a3e');
    const TY = 197;
    box(g, col, wood, 0, TY, 155, 280, 7, 150, 1, 0);
    for (const x of [-255, 255]) for (const z of [30, 280]) cap(g, col, wood2, x, 0, z, TY - 7, 10, 8);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(300, 1, 150), new THREE.MeshLambertMaterial({ map: (() => { const t = checkerTex('#ffffff', '#e86a6a', 8); t.repeat.set(3, 1.5); return t; })() }));
    cloth.position.set(0, TY + 7.5, 155);
    g.add(cloth);
    const plate = lam('#ffffff');
    for (const x of [-180, 180]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(45, 35, 5, 20), plate);
      p.position.set(x, TY + 10, 155);
      g.add(p);
    }
    // Obstschale
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lam('#6ab0d8', { side: THREE.DoubleSide }));
    bowl.position.set(0, TY + 60, 155);
    g.add(bowl);
    const fruits = [['#d83a3a', 20], ['#f0a020', 22], ['#88c040', 18], ['#d83a3a', 19], ['#f0d040', 21]];
    fruits.forEach(([cc, rr], k) => {
      const f = new THREE.Mesh(new THREE.SphereGeometry(rr, 12, 8), lam(cc));
      const a = (k / fruits.length) * Math.PI * 2;
      f.position.set(Math.cos(a) * 25, TY + 30 + rr + (k === 4 ? 20 : 0), 155 + Math.sin(a) * 25);
      g.add(f);
    });
    // Riesiger Keks
    const cookie = new THREE.Mesh(new THREE.CylinderGeometry(35, 35, 6, 20), lam('#d8a868'));
    cookie.position.set(-150, TY + 16, 240);
    g.add(cookie);
    for (let k = 0; k < 7; k++) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 5), lam('#4a2a14'));
      ch.position.set(-150 + (r() - 0.5) * 50, TY + 20, 240 + (r() - 0.5) * 50);
      g.add(ch);
    }
    // Salzstreuer
    cap(g, null, lam('#ffffff', { transparent: true, opacity: 0.8 }), 140, TY + 7, 260, TY + 70, 12, 10);
    // Stuehle
    for (const x of [-140, 140]) {
      box(g, col, wood, x, 110, -50, 60, 5, 55, 1, 0);
      for (const dx of [-50, 50]) for (const dz of [-45, 45]) cap(g, null, wood2, x + dx, 0, -50 + dz, 105, 5, 6);
      box(g, col, wood, x, 175, -100, 60, 65, 5, 1, 0);
    }
    // Lampe ueber dem Tisch
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, B.h - 560, 5), lam('#333'));
    cord.position.set(0, (B.h + 560) / 2, 155);
    g.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(70, 60, 20, 1, true), lam('#e85a3a', { side: THREE.DoubleSide }));
    shade.position.set(0, 530, 155);
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(14, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff4c0' }));
    bulb.position.set(0, 505, 155);
    g.add(bulb);
    const pl = new THREE.PointLight('#ffe0a0', 30000, 700, 1.6);
    pl.position.set(0, 490, 155);
    g.add(pl);
  }
  // Schlafende Katze auf dem Teppich
  {
    const rug = new THREE.Mesh(new THREE.CircleGeometry(160, 28).rotateX(-Math.PI / 2), lam('#6a8ac8'));
    rug.scale.set(1.4, 1, 1);
    rug.position.set(400, 0.5, 620);
    g.add(rug);
    const fur = lam('#f0a050'), fur2 = lam('#d88838');
    const cat = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(60, 14, 10), fur);
    body.scale.set(1.5, 0.75, 1);
    body.position.y = 42;
    cat.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(32, 12, 10), fur);
    head.position.set(-95, 35, 10);
    cat.add(head);
    for (const dz of [-16, 16]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(10, 22, 4), fur2);
      ear.position.set(-100, 65, 10 + dz);
      cat.add(ear);
    }
    const tail = new THREE.Group();
    tail.position.set(85, 25, 0);
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 110, 8).translate(0, 55, 0), fur2);
    tm.rotation.z = -1.3;
    tail.add(tm);
    cat.add(tail);
    cat.position.set(400, 0, 620);
    cat.rotation.y = 0.3;
    g.add(cat);
    col.spheres.push({ p: V(400, 40, 620), r: 85 });
    upd.push((tt) => {
      tail.rotation.y = Math.sin(tt * 1.2) * 0.6;
      body.scale.y = 0.75 + Math.sin(tt * 1.5) * 0.03;
    });
  }
  // Fliegen summen herum
  flock(g, upd, { cx: 0, cy: 300, cz: 155, radius: 120, n: 3, color: '#222222', size: 2.0, speed: 0.6, flap: 30, seed: 515 });
  flock(g, upd, { cx: 500, cy: 520, cz: -500, radius: 90, n: 2, color: '#222222', size: 2.0, speed: 0.7, flap: 30, seed: 516 });
  // Wanduhr
  {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 8, 28), lam('#ffffff'));
    face.rotation.x = Math.PI / 2;
    face.position.set(300, 700, B.z1 - 5);
    g.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(70, 6, 8, 28), lam('#c83a3a'));
    rim.position.set(300, 700, B.z1 - 8);
    g.add(rim);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(5, 55, 2).translate(0, 25, 0), lam('#222'));
    hand.position.set(300, 700, B.z1 - 10);
    g.add(hand);
    upd.push((tt) => (hand.rotation.z = -tt * 0.5));
  }
  finish(c, g, upd);
}

// ================================================================ Suessigkeitenland
function spiralTex(c1, c2) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  x.fillStyle = c1;
  x.fillRect(0, 0, 128, 128);
  x.strokeStyle = c2;
  x.lineWidth = 9;
  x.beginPath();
  for (let a = 0; a < 6 * Math.PI; a += 0.1) {
    const rr = a * 3.3;
    x.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr);
  }
  x.stroke();
  return new THREE.CanvasTexture(cv);
}
function layoutCandy(c) {
  const r = rng(3131);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const LAKE = [80, 40];
  const base = (x, z) =>
    18 + 26 * Math.sin(x / 170) * Math.cos(z / 200) + 10 * Math.sin(x / 70 + z / 90) - 70 * Math.exp(-((x - LAKE[0]) ** 2 + (z - LAKE[1]) ** 2) / (330 * 330));
  const t = makeTerrain(c, base, { clear: 24 });
  const WY = 4;
  c.groundFn = (x, z) => Math.max(WY, t.fn(x, z));
  c.groundWater = true;
  c.waterY = WY;
  c.bounds = { center: V(0, 0, 0), r: 1500 };
  lights(g, '#fff0f8', '#e8a0c8', 1.6, '#fff4f0', 1.4);
  const pastel = ['#a8e8b0', '#f8c8e0', '#c8e0ff', '#fff0a8'];
  g.add(
    terrainMesh(t, (y, ny, x, z, out) => {
      const k = Math.floor((Math.sin(x / 260) + Math.cos(z / 240) + 2) * 1.0) % 4;
      out.set(pastel[k]);
      if (y < WY + 3) out.set('#e8c8a0');
    })
  );
  // Schokoladensee
  const choc = new THREE.Mesh(new THREE.CircleGeometry(520, 40).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#6a3a1a', shininess: 120, specular: '#c89070' }));
  choc.position.set(LAKE[0], WY - 0.3, LAKE[1]);
  g.add(choc);
  // Schoko-Wasserfall von einem Eisberg in den See
  {
    const mx = LAKE[0] + 40, mz = LAKE[1] - 40;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(70, 180, 14, 1, true), new THREE.MeshLambertMaterial({ map: (() => { const tx = checkerTex('#d8a060', '#b8803e', 6); tx.repeat.set(4, 4); return tx; })(), side: THREE.DoubleSide }));
    cone.rotation.x = Math.PI;
    cone.position.set(mx, WY + 90, mz);
    g.add(cone);
    const scoops = ['#fff4e0', '#ff9ac8', '#a86a3a'];
    scoops.forEach((cc, k) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(78 - k * 10, 16, 12), lam(cc));
      s.position.set(mx, WY + 200 + k * 85, mz);
      g.add(s);
      col.spheres.push({ p: s.position.clone(), r: 78 - k * 10 });
    });
    col.caps.push({ a: V(mx, 0, mz), b: V(mx, WY + 180, mz), r: 50 });
    const cherry = new THREE.Mesh(new THREE.SphereGeometry(20, 12, 10), lam('#e0203a'));
    cherry.position.set(mx, WY + 445, mz);
    g.add(cherry);
    const wm = waterfallMat();
    wm.fragmentShader = wm.fragmentShader.replace('vec3(0.55, 0.82, 0.95), vec3(1.0)', 'vec3(0.38, 0.2, 0.08), vec3(0.62, 0.38, 0.2)');
    const fall = new THREE.Mesh(new THREE.CylinderGeometry(82, 72, WY + 200, 20, 1, true, -0.7, 1.4), wm);
    fall.position.set(mx, (WY + 200) / 2, mz);
    g.add(fall);
    upd.push((tt) => (wm.uniforms.uTime.value = tt));
  }
  // Donut-Tore, die sich drehen
  const dough = lam('#e0a860'), icings = ['#ff7ab8', '#7ad0ff', '#a86a3a', '#ffffff'];
  const sprC = ['#ff3a3a', '#3aff6a', '#ffe23a', '#3a8aff', '#ffffff'];
  [3, 8, 13, 18].forEach((j, n) => {
    const f = ringFrame(c, j + 0.5);
    busy(c, j);
    const P = f.P.clone();
    const T = V(c.sT[f.i].x, c.sT[f.i].y, c.sT[f.i].z).normalize();
    const R = 34, tube = 11;
    const dn = new THREE.Group();
    dn.add(new THREE.Mesh(new THREE.TorusGeometry(R, tube, 12, 32), dough));
    const ic = new THREE.Mesh(new THREE.TorusGeometry(R, tube * 1.05, 12, 32, Math.PI * 1.3), lam(icings[n]));
    ic.position.z = 1.5;
    dn.add(ic);
    for (let k = 0; k < 40; k++) {
      const a = r() * Math.PI * 1.3, b = (r() - 0.3) * 1.6;
      const s = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4), lam(sprC[k % 5]));
      s.position.set(Math.cos(a) * (R + Math.cos(b) * tube * 1.1), Math.sin(a) * (R + Math.cos(b) * tube * 1.1), Math.sin(b) * tube * 1.1 + 1.5);
      s.rotation.set(r() * 3, r() * 3, r() * 3);
      dn.add(s);
    }
    const holder = new THREE.Group();
    holder.position.copy(P);
    faceAlong(holder, T);
    holder.add(dn);
    g.add(holder);
    torusCol(col, P, T, R, tube, 24);
    upd.push((tt) => (dn.rotation.z = tt * 0.6 * (n % 2 ? 1 : -1)));
  });
  // Zuckerstangen und Lutscher an der Strecke
  const caneTex = stripeTex('#ffffff', '#e8203a', 6);
  caneTex.repeat.set(1, 8);
  const caneMat = new THREE.MeshLambertMaterial({ map: caneTex });
  const lolCols = [['#ff6ab0', '#ffffff'], ['#6ad0ff', '#ffffff'], ['#ffe03a', '#ff6a3a'], ['#8ae86a', '#ffffff']];
  const lolMats = lolCols.map(([a, b]) => new THREE.MeshLambertMaterial({ map: spiralTex(a, b) }));
  const stick = lam('#ffffff');
  const placed = [];
  const free = (x, z, d) => placed.every(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 > d * d);
  for (let k = 0; k < 46; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const side = r() < 0.5 ? -1 : 1, off = 45 + r() * 90;
    const x = P.x + Nn.x * side * off, z = P.z + Nn.z * side * off;
    if (nearPath(c, x, z).d < 40 || !free(x, z, 40)) continue;
    const gy = c.groundFn(x, z);
    if (gy <= WY + 0.5) continue;
    placed.push([x, z]);
    if (k % 2) {
      const ht = 50 + r() * 50;
      cap(g, col, caneMat, x, gy - 2, z, gy + ht, 4, 10);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(14, 4, 8, 16, Math.PI), caneMat);
      hook.position.set(x + 14 * Math.cos(k), gy + ht, z + 14 * Math.sin(k));
      hook.rotation.y = -k;
      g.add(hook);
    } else {
      const ht = 40 + r() * 50, rr = 14 + r() * 12;
      cap(g, col, stick, x, gy - 2, z, gy + ht, 1.8, 6);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 5, 24), [new THREE.MeshLambertMaterial({ color: lolCols[k % 4][0] }), lolMats[k % 4], lolMats[k % 4]]);
      disc.rotation.x = Math.PI / 2;
      disc.rotation.z = r() * 3;
      disc.position.set(x, gy + ht + rr, z);
      const holder = new THREE.Group();
      holder.add(disc);
      g.add(holder);
      col.spheres.push({ p: disc.position.clone(), r: rr });
      const ph = r() * 6;
      upd.push((tt) => (disc.rotation.y = Math.sin(tt * 0.8 + ph) * 0.3));
    }
  }
  // Riesige Eistueten am Horizont
  const scoopCols = ['#ff9ac8', '#fff4e0', '#a8e0a0', '#a86a3a', '#ffe08a', '#c8a8ff'];
  const waffle = (() => { const tx = checkerTex('#e0a860', '#c08840', 6); tx.repeat.set(4, 4); return tx; })();
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + r() * 0.3, rr = 1100 + r() * 400;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (nearPath(c, x, z).d < 260) continue;
    const s = 1 + r() * 0.8, gy = t.fn(x, z);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(70 * s, 200 * s, 14), new THREE.MeshLambertMaterial({ map: waffle }));
    cone.rotation.x = Math.PI;
    cone.position.set(x, gy + 100 * s, z);
    g.add(cone);
    for (let l = 0; l < 2 + (k % 2); l++) {
      const sc = new THREE.Mesh(new THREE.SphereGeometry(80 * s, 14, 10), lam(scoopCols[(k + l) % 6]));
      sc.position.set(x, gy + 220 * s + l * 110 * s, z);
      g.add(sc);
    }
  }
  // Gummibonbons (Gumdrops) ueberall auf den Huegeln
  {
    const n = 260;
    const geo = new THREE.SphereGeometry(5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.88 }), n);
    const m4 = new THREE.Matrix4(), cc = new THREE.Color();
    const gumC = ['#ff3a6a', '#3ad06a', '#ffd23a', '#7a5aff', '#ff8a3a'];
    let q = 0;
    for (let k = 0; k < n * 3 && q < n; k++) {
      const x = (r() - 0.5) * 2600, z = (r() - 0.5) * 2600;
      if (nearPath(c, x, z).d < 30) continue;
      const gy = c.groundFn(x, z);
      if (gy <= WY + 0.5) continue;
      const s = 0.8 + r() * 2.2;
      m4.makeScale(s, s * 1.3, s).setPosition(x, gy - 0.5, z);
      im.setMatrixAt(q, m4);
      im.setColorAt(q, cc.set(gumC[q % 5]));
      q++;
    }
    im.count = q;
    g.add(im);
  }
  // Lebkuchenhaeuser
  const ginger = lam('#b8743a'), icing = lam('#ffffff'), roofM = lam('#8a4a2a');
  for (let k = 0; k < 6; k++) {
    let x, z, tries = 0;
    do {
      x = (r() - 0.5) * 1800;
      z = (r() - 0.5) * 1800;
    } while ((nearPath(c, x, z).d < 90 || c.groundFn(x, z) <= WY + 1) && ++tries < 50);
    if (tries >= 50) continue;
    const gy = c.groundFn(x, z), ry = r() * 3;
    const ux = Math.cos(ry), uz = Math.sin(ry);
    box(g, col, ginger, x, gy + 18, z, 22, 20, 18, ux, uz);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 26, 24, 4, 1).rotateY(Math.PI / 4), roofM);
    roof.scale.set(1.2, 1, 1);
    roof.position.set(x, gy + 50, z);
    roof.rotation.y = Math.atan2(-uz, ux);
    g.add(roof);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(46, 2, 38), icing);
    trim.position.set(x, gy + 38, z);
    trim.rotation.y = Math.atan2(-uz, ux);
    g.add(trim);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1, 16, 10), lam('#ff6ab0'));
    door.position.set(x + ux * 22.5, gy + 8, z + uz * 22.5 * -1);
    door.rotation.y = Math.atan2(-uz, ux);
    g.add(door);
    for (const off of [-10, 10]) {
      const gum = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), lam(['#ff3a6a', '#3ad06a', '#ffd23a'][(k + off) % 3 + (off < 0 ? 1 : 0)] || '#ff3a6a'));
      gum.position.set(x + ux * 23 - uz * off * 0, gy + 26, z - uz * 23 + ux * off);
      g.add(gum);
    }
  }
  // Zuckerwatte-Wolken
  const ccMats = [lam('#ffc8e8', { emissive: '#a06888' }), lam('#c8e8ff', { emissive: '#6888a0' }), lam('#fff0ff', { emissive: '#a090a0' })];
  for (let k = 0; k < 30; k++) {
    const cl = new THREE.Group();
    const m = ccMats[k % 3];
    for (let l = 0; l < 5; l++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(20 + r() * 20, 1), m);
      s.position.set((r() - 0.5) * 70, (r() - 0.5) * 15, (r() - 0.5) * 40);
      cl.add(s);
    }
    let x, z;
    do {
      x = (r() - 0.5) * 2800;
      z = (r() - 0.5) * 2800;
    } while (nearPath(c, x, z).d < 80);
    cl.position.set(x, 230 + r() * 150, z);
    g.add(cl);
    const ph = r() * 6, sp = 4 + r() * 6;
    upd.push((tt) => (cl.position.y += Math.sin(tt * 0.3 + ph) * 0.02 * sp));
  }
  // Regenbogen
  {
    const rb = ['#ff3a3a', '#ff9a3a', '#ffe63a', '#5ad85a', '#3a9aff', '#8a5aff'];
    const arc = new THREE.Group();
    rb.forEach((cc, k) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1000 - k * 22, 11, 6, 64, Math.PI), new THREE.MeshBasicMaterial({ color: cc, transparent: true, opacity: 0.55, fog: false }));
      arc.add(m);
    });
    arc.position.set(200, -60, -1900);
    g.add(arc);
  }
  // Schwebende Bonbons, die sich drehen
  const wrapCols = ['#ff3a8a', '#3ac8ff', '#ffd23a', '#7ae84a'];
  for (let k = 0; k < 24; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], Nn = c.sN[i];
    const side = r() < 0.5 ? -1 : 1, off = 30 + r() * 40;
    const bb = new THREE.Group();
    const mat = lam(wrapCols[k % 4]);
    bb.add(new THREE.Mesh(new THREE.SphereGeometry(4, 10, 8), mat));
    for (const sd of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.ConeGeometry(3.5, 5, 8), mat);
      w.rotation.z = (sd * Math.PI) / 2;
      w.position.x = sd * 5.5;
      bb.add(w);
    }
    bb.position.set(P.x + Nn.x * side * off, P.y + (r() - 0.3) * 30, P.z + Nn.z * side * off);
    g.add(bb);
    const ph = r() * 6;
    upd.push((tt) => {
      bb.rotation.set(tt * 0.9 + ph, tt * 1.3, 0);
      bb.position.y += Math.sin(tt * 1.2 + ph) * 0.03;
    });
  }
  // Bunte Voegel
  for (let k = 0; k < 4; k++) {
    const P = c.sP[Math.floor(r() * c.sP.length)];
    flock(g, upd, { cx: P.x, cy: P.y + 45, cz: P.z, radius: 60, n: 4, color: ['#ff5aa0', '#5ac8ff', '#ffd23a', '#9a6aff'][k], size: 2, speed: 0.25, flap: 8, seed: 700 + k });
  }
  finish(c, g, upd);
}

// ================================================================ Uhrwerk-Turm
function gearGeo(R, teeth, depth, hole = 0) {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr = k % 4 < 2 ? R + depth : R;
    if (k === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    s.holes.push(h);
  } else {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, R * 0.2, 0, Math.PI * 2, true);
      s.holes.push(h);
    }
  }
  return new THREE.ExtrudeGeometry(s, { depth: Math.max(6, R * 0.08), bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -Math.max(6, R * 0.08) / 2);
}
function brickTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = '#5a3a24';
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#8a5a38';
  for (let j = 0; j < 4; j++)
    for (let i = -1; i < 3; i++) x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14);
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  return tx;
}
function layoutClock(c) {
  const r = rng(1200);
  const col = newCol(c);
  const g = new THREE.Group();
  const upd = [];
  const W = 700, H = 1000;
  c.box = { min: V(-W, 0, -W), max: V(W, H, W) };
  c.groundFn = () => 0;
  c.bounds = { center: V(0, 0, 0), r: 1000 };
  g.add(new THREE.HemisphereLight('#ffe8c0', '#4a3420', 1.3));
  // Waende, Boden, Decke
  const bt = brickTex();
  bt.repeat.set(14, 10);
  const wallMat = new THREE.MeshLambertMaterial({ map: bt, side: THREE.DoubleSide });
  for (const [x, z, ry] of [[0, -W, 0], [0, W, Math.PI], [-W, 0, Math.PI / 2], [W, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, H), wallMat);
    m.position.set(x, H / 2, z);
    m.rotation.y = ry;
    g.add(m);
  }
  const ft = checkerTex('#6a6058', '#585048', 2);
  ft.repeat.set(14, 14);
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 2 * W).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: ft })));
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 2 * W).rotateX(Math.PI / 2), lam('#3a2a1a'));
  roof.position.y = H;
  g.add(roof);
  // Holzbalken an der Decke
  for (let k = -2; k <= 2; k++) box(g, null, lam('#4a3018'), k * 280, H - 20, 0, 14, 20, W, 1, 0, false);
  // Warme Lampen
  for (const [x, y, z] of [[-450, 300, -450], [450, 420, -450], [450, 520, 450], [-450, 600, 450], [0, 900, 0]]) {
    const pl = new THREE.PointLight('#ffb860', 14000, 900, 1.5);
    pl.position.set(x, y, z);
    g.add(pl);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd890' }));
    bulb.position.set(x * 1.45 > W ? Math.sign(x) * (W - 8) : x * 1.45, y, z * 1.45 > W ? Math.sign(z) * (W - 8) : z * 1.45);
    g.add(bulb);
  }
  // Grosses Zifferblatt an der Wand (von innen leuchtend)
  {
    const CY = 560, CR = 260, Z = W - 4;
    const face = new THREE.Mesh(new THREE.CircleGeometry(CR, 48), new THREE.MeshBasicMaterial({ color: '#fff0c8', side: THREE.DoubleSide }));
    face.position.set(0, CY, Z);
    g.add(face);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(CR, 12, 8, 48), lam('#c8a040'));
    ring.position.set(0, CY, Z - 4);
    g.add(ring);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(k % 3 ? 8 : 14, k % 3 ? 30 : 50, 3), lam('#2a2018'));
      m.position.set(Math.sin(a) * (CR - 40), CY + Math.cos(a) * (CR - 40), Z - 3);
      m.rotation.z = -a;
      g.add(m);
    }
    const hm = lam('#2a2018');
    const hour = new THREE.Mesh(new THREE.BoxGeometry(16, 150, 4).translate(0, 60, 0), hm);
    const minute = new THREE.Mesh(new THREE.BoxGeometry(10, 220, 4).translate(0, 95, 0), hm);
    hour.position.set(0, CY, Z - 7);
    minute.position.set(0, CY, Z - 9);
    g.add(hour, minute);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 10, 16).rotateX(Math.PI / 2), lam('#c8a040'));
    hub.position.set(0, CY, Z - 10);
    g.add(hub);
    // Mondphasen-Fenster
    upd.push((tt) => {
      minute.rotation.z = -tt * 0.6;
      hour.rotation.z = -tt * 0.05;
    });
  }
  // Mittlere Welle mit waagerechten Zahnraedern
  const brass = new THREE.MeshPhongMaterial({ color: '#c8a040', shininess: 80, specular: '#ffe8a0', flatShading: true });
  const copper = new THREE.MeshPhongMaterial({ color: '#b8683a', shininess: 70, specular: '#ffc8a0', flatShading: true });
  const iron = new THREE.MeshPhongMaterial({ color: '#5a5a60', shininess: 50, flatShading: true });
  cap(g, col, iron, 0, 0, 0, H, 34, 12);
  const minPath = Math.min(...c.sP.map((p) => Math.hypot(p.x, p.z)));
  const GR = Math.max(80, minPath - 140);
  for (const [y, R, sp, mat] of [[120, GR, 0.3, brass], [330, GR * 0.75, -0.5, copper], [520, GR * 0.9, 0.4, brass], [760, GR, -0.25, copper]]) {
    const m = new THREE.Mesh(gearGeo(R, Math.round(R / 10), 14), mat);
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    g.add(m);
    col.boxes.push({ c: V(0, y, 0), u: V(1, 0, 0), v: V(0, 0, 1), h: [R * 0.7, 8, R * 0.7] });
    upd.push((tt) => (m.rotation.z = tt * sp));
  }
  // Zahnraeder an den Waenden
  const wallGears = [];
  for (let k = 0; k < 22; k++) {
    const side = k % 4;
    const R = 50 + r() * 110;
    const along = (r() - 0.5) * (2 * W - 2 * R - 40);
    const y = R + 20 + r() * (H - 2 * R - 60);
    const m = new THREE.Mesh(gearGeo(R, Math.max(8, Math.round(R / 9)), 12), k % 3 ? brass : copper);
    const dz = W - 14 - (k % 2) * 10;
    if (side === 0) m.position.set(along, y, -dz);
    else if (side === 1) m.position.set(along, y, dz);
    else {
      m.position.set(side === 2 ? -dz : dz, y, along);
      m.rotation.y = Math.PI / 2;
    }
    if (side === 1 && Math.hypot(along, y - 560) < 300 + R) continue;
    g.add(m);
    wallGears.push([m, ((k % 2 ? 1 : -1) * 30) / R]);
  }
  upd.push((tt) => wallGears.forEach(([m, sp]) => (m.rotation.z = tt * sp)));
  // Ring-Zahnraeder zum Durchfliegen
  [4, 15].forEach((j, n) => {
    const f = ringFrame(c, j + 0.5);
    busy(c, j);
    const T = V(c.sT[f.i].x, c.sT[f.i].y, c.sT[f.i].z).normalize();
    const holder = new THREE.Group();
    holder.position.copy(f.P);
    faceAlong(holder, T);
    const m = new THREE.Mesh(gearGeo(46, 18, 12, 32), n ? copper : brass);
    holder.add(m);
    g.add(holder);
    torusCol(col, f.P, T, 40, 7, 24);
    upd.push((tt) => (m.rotation.z = tt * (n ? -0.7 : 0.7)));
  });
  // Pendel, die quer ueber die Strecke schwingen (Hindernis!)
  c.hazards = c.hazards || [];
  [9.5, 19.5].forEach((j, n) => {
    const f = ringFrame(c, j);
    const P = f.P;
    const L = 200, pivot = V(P.x, P.y + L, P.z);
    const pend = new THREE.Group();
    pend.position.copy(pivot);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, L, 6).translate(0, -L / 2, 0), iron);
    pend.add(rod);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 6, 24).rotateX(Math.PI / 2), brass);
    bob.position.y = -L;
    pend.add(bob);
    const holder = new THREE.Group();
    holder.position.copy(pivot);
    holder.rotation.y = Math.atan2(f.T.x, f.T.z);
    pend.position.set(0, 0, 0);
    holder.add(pend);
    g.add(holder);
    box(g, null, iron, pivot.x, pivot.y + 4, pivot.z, 30, 4, 6, f.N.x, f.N.z, false);
    const hz = { pos: P.clone(), r: 18, active: false, msg: 'Vom Pendel getroffen!' };
    c.hazards.push(hz);
    const ph = n * 1.3;
    upd.push((tt) => {
      const a = Math.sin(tt * 1.5 + ph) * 0.55;
      pend.rotation.z = a;
      hz.active = true;
      hz.pos.set(pivot.x + f.N.x * Math.sin(a) * L * -1, pivot.y - Math.cos(a) * L, pivot.z + f.N.z * Math.sin(a) * L * -1);
    });
    // Richtung pruefen: sichtbares Gewicht und Hindernis muessen uebereinstimmen
    const tmp = V();
    upd.push(() => {
      bob.getWorldPosition(tmp);
      if (tmp.distanceTo(hz.pos) > 3) {
        hz.pos.copy(tmp);
      }
    });
  });
  // Glocken oben im Turm
  const bells = [];
  for (const [x, z, s] of [[-180, -120, 1], [160, 140, 0.8], [200, -200, 0.65]]) {
    const bell = new THREE.Group();
    bell.position.set(x, H - 40, z);
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const q = k / 10;
      pts.push(new THREE.Vector2((14 + 40 * q * q + (q > 0.85 ? (q - 0.85) * 80 : 0)) * s, -q * 90 * s));
    }
    const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), brass);
    b.material.side = THREE.DoubleSide;
    bell.add(b);
    const clap = new THREE.Mesh(new THREE.SphereGeometry(8 * s, 8, 6), iron);
    clap.position.y = -80 * s;
    bell.add(clap);
    g.add(bell);
    bells.push(bell);
  }
  upd.push((tt) => bells.forEach((b, k) => (b.rotation.z = Math.sin(tt * 1.4 + k) * 0.25 * Math.max(0, Math.sin(tt * 0.25 + k)))));
  // Ketten mit Gewichten, die auf und ab fahren
  for (const [x, z, ph] of [[-600, -600, 0], [600, -600, 2], [600, 600, 4], [-600, 600, 1]]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, H, 5), iron);
    chain.position.set(x, H / 2, z);
    g.add(chain);
    const wgt = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 60, 12), copper);
    g.add(wgt);
    upd.push((tt) => wgt.position.set(x, 300 + Math.sin(tt * 0.3 + ph) * 220, z));
  }
  // Staub im Licht
  {
    const n = 1500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (r() - 0.5) * 2 * W;
      pos[i * 3 + 1] = r() * H;
      pos[i * 3 + 2] = (r() - 0.5) * 2 * W;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffe0a0', size: 2, map: dot(), transparent: true, opacity: 0.6, depthWrite: false }));
    g.add(pts);
    upd.push((tt) => (pts.rotation.y = tt * 0.01));
  }
  // Fensterschlitze mit Lichtstrahlen
  const rayMat = new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  for (const [x, z, ry] of [[-W + 1, -200, Math.PI / 2], [-W + 1, 250, Math.PI / 2], [W - 1, -150, -Math.PI / 2]]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(30, 120), new THREE.MeshBasicMaterial({ color: '#fff4d0' }));
    win.position.set(x, 800, z);
    win.rotation.y = ry;
    g.add(win);
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(40, 900), rayMat);
    ray.position.set(x + Math.sign(-x) * 300, 520, z);
    ray.rotation.set(0, 0, Math.sign(x) * 0.75);
    g.add(ray);
  }
  // Tauben unter dem Dach
  flock(g, upd, { cx: 0, cy: 850, cz: 0, radius: 300, n: 5, color: '#8a8a90', size: 2.4, speed: 0.15, flap: 7, seed: 1212 });
  finish(c, g, upd);
}

export const THEMES = {
  jungle: { look: { zen: '#4f9ad8', hor: '#d8f0c8', fog: ['#cfe8c0', 300, 2200] }, layout: layoutJungle, build: (c) => c.themeGroup },
  desert: { look: { zen: '#3d8ee0', hor: '#f4dcb0', fog: ['#f0d8a8', 400, 2600] }, layout: layoutDesert, build: (c) => c.themeGroup },
  city: { look: { bg: '#0a0f24', fog: ['#0d1430', 300, 2000] }, layout: layoutCity, build: (c) => c.themeGroup },
  ocean: { look: { bg: '#0b3d5e', fog: ['#0e4a6e', 60, 750] }, layout: layoutOcean, build: (c) => c.themeGroup },
  storm: { look: { zen: '#3c4454', hor: '#7a808c', fog: ['#5a606c', 250, 1900] }, layout: layoutStorm, build: (c) => c.themeGroup },
  kitchen: { look: { bg: '#f2e4c4', fog: ['#f2e4c4', 900, 3200] }, layout: layoutKitchen, build: (c) => c.themeGroup },
  candy: { look: { zen: '#ff9ad5', hor: '#fff0f8', fog: ['#ffd8ee', 400, 2400] }, layout: layoutCandy, build: (c) => c.themeGroup },
  clock: { look: { bg: '#2a1e12', fog: ['#3a2a18', 500, 2000] }, layout: layoutClock, build: (c) => c.themeGroup },
};
