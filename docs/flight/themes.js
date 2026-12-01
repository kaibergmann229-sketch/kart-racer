// Wolkenflieger: weitere Welten (Dschungel-Tempel, Wueste mit Pyramiden, Nachtstadt, Unterwasserwelt ...).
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
      const reach = Math.hypot(hw, hd) + 20;
      if (np.d < reach) {
        if (np.d < Math.max(hw, hd) + 6) continue;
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

export const THEMES = {
  jungle: { look: { zen: '#4f9ad8', hor: '#d8f0c8', fog: ['#cfe8c0', 300, 2200] }, layout: layoutJungle, build: (c) => c.themeGroup },
  desert: { look: { zen: '#3d8ee0', hor: '#f4dcb0', fog: ['#f0d8a8', 400, 2600] }, layout: layoutDesert, build: (c) => c.themeGroup },
  city: { look: { bg: '#0a0f24', fog: ['#0d1430', 300, 2000] }, layout: layoutCity, build: (c) => c.themeGroup },
  ocean: { look: { bg: '#0b3d5e', fog: ['#0e4a6e', 60, 750] }, layout: layoutOcean, build: (c) => c.themeGroup },
};
