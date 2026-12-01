// Wolkenflieger: Aufwinde (Saeulen, die nach oben tragen) und Windkanaele (Roehren, die nach vorne schieben).
import * as THREE from './three.module.min.js';
import { nearestIdx } from './world.js';

// Plaetze fuer Wind auf einer Strecke suchen
export function layoutWinds(c) {
  const N = c.sP.length;
  const seg = N / c.rings;
  const winds = [];
  const busy = new Set((c.items || []).map((it) => it.after));
  // Windkanal: das geradeste Stueck zwischen zwei Ringen
  let best = -1, bestTurn = Infinity;
  for (let j = 1; j < c.rings - 1; j++) {
    if (busy.has(j)) continue;
    if (c.plug === j || c.castle === j) continue;
    if ((c.busyRings || []).includes(j)) continue;
    const a = Math.floor(j * seg), b = Math.floor((j + 1) * seg);
    let turn = 0;
    for (let i = a; i < b - 1; i++) turn += Math.acos(Math.min(1, c.sT[i].dot(c.sT[i + 1])));
    turn += Math.abs(c.sT[a].y) * 2; // lieber waagerecht
    if (turn < bestTurn) {
      bestTurn = turn;
      best = j;
    }
  }
  if (best >= 0) {
    const i0 = Math.floor((best + 0.18) * seg), i1 = Math.floor((best + 0.85) * seg);
    winds.push({ type: 'tunnel', i0, i1, r: 9 });
  }
  // Aufwinde: vor den steilsten Anstiegen (nicht in der Hoehle)
  if (c.env !== 'cave') {
    const climbs = [];
    for (let j = 1; j < c.rings; j++) {
      if (j === best || j - 1 === best) continue;
      if (c.castle != null && Math.abs(j - c.castle) <= 2) continue;
      if ((c.busyRings || []).some((b) => Math.abs(j - b) <= 1)) continue;
      if (c.plug != null && Math.abs(j - c.plug) <= 1) continue;
      const dy = c.ringList[j].pos.y - c.ringList[j - 1].pos.y;
      climbs.push({ j, dy });
    }
    climbs.sort((x, y) => y.dy - x.dy);
    const picked = [];
    for (const cl of climbs) {
      if (picked.length >= 2 || cl.dy < 10) break;
      if (picked.some((p) => Math.abs(p - cl.j) < 3)) continue;
      picked.push(cl.j);
    }
    for (const j of picked) {
      const i = Math.floor((j - 0.6) * seg + N) % N;
      const P = c.sP[i];
      const top = c.env === 'canyon' ? Math.max(P.y + 60, 140) : P.y + 75;
      winds.push({ type: 'up', i, x: P.x, z: P.z, y0: P.y - 45, y1: top, r: 22 });
    }
  }
  c.winds = winds;
}

// Wirkung auf einen Flieger. Aendert k.pos / k.speed / k.yaw direkt. Gibt 'up' | 'tunnel' | null zurueck
export function applyWinds(c, k, dt) {
  if (!c.winds || !c.winds.length) return null;
  k.windIdx = nearestIdx(c, k.pos, k.windIdx == null ? -1 : k.windIdx);
  const N = c.sP.length;
  let inWind = null;
  for (const w of c.winds) {
    if (w.type === 'tunnel') {
      const rel = (k.windIdx - w.i0 + N) % N;
      if (rel > w.i1 - w.i0) continue;
      const P = c.sP[k.windIdx];
      const d = k.pos.distanceTo(P);
      if (d > w.r + 2) continue;
      k.speed = Math.min(Math.max(150, k.speed), k.speed + 22 * dt);
      k.pos.lerp(P, Math.min(1, dt * 1.5)); // sanft zur Mitte ziehen
      const T = c.sT[k.windIdx];
      const want = Math.atan2(-T.x, -T.z);
      k.yaw += Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw)) * Math.min(1, dt * 1.2);
      inWind = 'tunnel';
    } else {
      const dx = k.pos.x - w.x, dz = k.pos.z - w.z;
      if (dx * dx + dz * dz > w.r * w.r || k.pos.y < w.y0 || k.pos.y > w.y1 + 10) continue;
      k.pos.y += 28 * dt;
      k.speed = Math.min(Math.max(MAXV_UP, k.speed), k.speed + 8 * dt);
      inWind = 'up';
    }
  }
  return inWind;
}
const MAXV_UP = 140;

const vert = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
function windMat(color, along) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uLen: { value: 1 } },
    vertexShader: vert,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uLen;
      varying vec2 vUv;
      void main() {
        ${along
          ? 'float s = fract(vUv.x * uLen - uTime * 1.6); float stripe = smoothstep(0.0, 0.25, s) * (1.0 - smoothstep(0.35, 0.6, s)); float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);'
          : 'float s = fract(vUv.y * uLen - uTime * 0.9 + sin(vUv.x * 37.7) * 0.15); float stripe = smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(0.4, 0.7, s)); float edge = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.75, vUv.y);'}
        float a = (0.06 + stripe * 0.24) * edge;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

// Sichtbare Windkanaele und Aufwinde
export function buildWinds(c) {
  const g = new THREE.Group();
  const mats = [];
  for (const w of c.winds || []) {
    if (w.type === 'tunnel') {
      const pts = [];
      for (let i = w.i0; i <= w.i1; i += 2) pts.push(c.sP[i % c.sP.length].clone());
      const curve = new THREE.CatmullRomCurve3(pts);
      const len = curve.getLength();
      const m = windMat('#9fe8ff', true);
      m.uniforms.uLen.value = len / 14;
      mats.push(m);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, Math.round(len / 6)), w.r, 20, false), m));
      // Leuchtreifen am Eingang und Ausgang
      const hoop = new THREE.MeshBasicMaterial({ color: '#bff3ff', transparent: true, opacity: 0.7, fog: false });
      for (const u of [0, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(w.r, 0.35, 6, 32), hoop);
        ring.position.copy(curve.getPointAt(u));
        ring.lookAt(ring.position.clone().add(curve.getTangentAt(u)));
        g.add(ring);
      }
    } else {
      const h = w.y1 - w.y0;
      const m = windMat('#fff1c4', false);
      m.uniforms.uLen.value = h / 18;
      mats.push(m);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(w.r, w.r * 1.15, h, 24, 1, true), m);
      cyl.position.set(w.x, (w.y0 + w.y1) / 2, w.z);
      g.add(cyl);
      const m2 = windMat('#ffd27a', false);
      m2.uniforms.uLen.value = h / 30;
      mats.push(m2);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(w.r * 0.55, w.r * 0.7, h, 16, 1, true), m2);
      inner.position.copy(cyl.position);
      g.add(inner);
    }
  }
  g.userData.update = (t) => {
    for (const m of mats) m.uniforms.uTime.value = t;
  };
  return g;
}
