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

// Sichtbare Windkanaele und Aufwinde. ground(x, z) = Bodenhoehe (oder null im Weltall)
export function buildWinds(c, ground) {
  const g = new THREE.Group();
  const mats = [];
  const upd = [];
  const metal = new THREE.MeshLambertMaterial({ color: c.env === 'pc' ? '#2a2f36' : '#6a7078', flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: '#3a3e44', flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: '#bff3ff', fog: false });
  // Mast vom Boden bis zum Punkt (x, y, z)
  const post = (x, y, z, r = 1.2) => {
    if (!ground) return;
    const gy = ground(x, z);
    if (!(gy < y - 2) || y - gy > 600) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.4, y - gy + 2, 8), metal);
    m.position.set(x, (y + gy) / 2 - 1, z);
    g.add(m);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 3, r * 3.6, 1.5, 10), dark);
    foot.position.set(x, gy + 0.5, z);
    g.add(foot);
  };
  for (const w of c.winds || []) {
    if (w.type === 'tunnel') {
      const N = c.sP.length;
      const pts = [];
      for (let i = w.i0; i <= w.i1; i += 2) pts.push(c.sP[i % N].clone());
      const curve = new THREE.CatmullRomCurve3(pts);
      const len = curve.getLength();
      // Windmaschinen am Anfang und Ende: ein Rahmen mit Turbine, auf einem Mast
      for (const u of [0, 1]) {
        const P = curve.getPointAt(u), T = curve.getTangentAt(u);
        const fr = new THREE.Group();
        fr.position.copy(P);
        fr.lookAt(P.clone().add(T));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(w.r + 1.6, 1.6, 8, 32), metal);
        fr.add(rim);
        const shroud = new THREE.Mesh(new THREE.CylinderGeometry(w.r + 2.6, w.r + 2.6, 5, 32, 1, true).rotateX(Math.PI / 2), metal);
        shroud.material = metal.clone();
        shroud.material.side = THREE.DoubleSide;
        fr.add(shroud);
        const light = new THREE.Mesh(new THREE.TorusGeometry(w.r + 0.2, 0.35, 6, 32), glow);
        fr.add(light);
        // kleine Turbinenblaetter nur am Rand (die Mitte bleibt frei)
        const blades = new THREE.Group();
        for (let k = 0; k < 12; k++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.3), dark);
          const a = (k / 12) * Math.PI * 2;
          b.position.set(Math.cos(a) * (w.r + 0.8), Math.sin(a) * (w.r + 0.8), 0);
          b.rotation.z = a;
          b.rotation.y = 0.6;
          blades.add(b);
        }
        fr.add(blades);
        g.add(fr);
        upd.push((t) => (blades.rotation.z = t * 6));
        post(P.x, P.y - w.r - 2.6, P.z, 1.4);
      }
      // Windlinien: duenne leuchtende Faeden, die mit dem Wind laufen
      const m = windMat('#9fe8ff', true);
      m.uniforms.uLen.value = len / 22;
      mats.push(m);
      for (let k = 0; k < 9; k++) {
        const a0 = (k / 9) * Math.PI * 2, rr = w.r * (0.45 + (k % 3) * 0.2), twist = 1.2 + (k % 2);
        const lp = [];
        for (let q = 0; q <= 40; q++) {
          const u = q / 40;
          const P = curve.getPointAt(u), T = curve.getTangentAt(u);
          const side = new THREE.Vector3(-T.z, 0, T.x).normalize();
          const up = side.clone().cross(T).normalize();
          const a = a0 + u * twist * Math.PI * 2;
          lp.push(P.clone().addScaledVector(side, Math.cos(a) * rr).addScaledVector(up, Math.sin(a) * rr));
        }
        const lc = new THREE.CatmullRomCurve3(lp);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(lc, 60, 0.18, 4, false), m));
      }
      // fliegende Blaetter / Funken im Windstrom
      const n = 120, pos = new Float32Array(n * 3), seed = [];
      for (let k = 0; k < n; k++) seed.push([Math.random(), Math.random() * 6.28, Math.random() * w.r * 0.9, 0.5 + Math.random()]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts2 = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#e8fbff', size: 0.9, transparent: true, opacity: 0.8, depthWrite: false }));
      pts2.frustumCulled = false;
      g.add(pts2);
      const tmpP = new THREE.Vector3();
      upd.push((t) => {
        for (let k = 0; k < n; k++) {
          const sd = seed[k];
          const u = (sd[0] + t * 0.35 * sd[3]) % 1;
          curve.getPointAt(u, tmpP);
          const a = sd[1] + t * 2;
          pos[k * 3] = tmpP.x + Math.cos(a) * sd[2];
          pos[k * 3 + 1] = tmpP.y + Math.sin(a) * sd[2];
          pos[k * 3 + 2] = tmpP.z + Math.sin(a * 0.7) * sd[2] * 0.5;
        }
        geo.attributes.position.needsUpdate = true;
      });
    } else {
      // Aufwind: steigt aus einer Duese am Boden (im Weltall aus einem Nebelwirbel)
      const gy = ground ? ground(w.x, w.z) : null;
      const base = gy != null && gy < w.y0 && w.y0 - gy < 500 ? gy : w.y0;
      const h = w.y1 - base;
      const m = windMat('#fff1c4', false);
      m.uniforms.uLen.value = h / 18;
      mats.push(m);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(w.r, w.r * 0.8, h, 24, 1, true), m);
      cyl.position.set(w.x, base + h / 2, w.z);
      g.add(cyl);
      const m2 = windMat('#ffd27a', false);
      m2.uniforms.uLen.value = h / 30;
      mats.push(m2);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(w.r * 0.55, w.r * 0.45, h, 16, 1, true), m2);
      inner.position.copy(cyl.position);
      g.add(inner);
      if (base === gy) {
        w.y0 = Math.min(w.y0, gy);
        // Duese: Steinkranz mit gluehendem Gitter und drehendem Ventilator
        const ringM = new THREE.Mesh(new THREE.TorusGeometry(w.r * 0.85, 2.2, 6, 24).rotateX(Math.PI / 2), c.env === 'pc' ? metal : dark);
        ringM.position.set(w.x, gy + 1, w.z);
        g.add(ringM);
        const hot = new THREE.Mesh(new THREE.CircleGeometry(w.r * 0.8, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb84a' }));
        hot.position.set(w.x, gy + 0.6, w.z);
        g.add(hot);
        const fan = new THREE.Group();
        fan.position.set(w.x, gy + 1.6, w.z);
        for (let k = 0; k < 5; k++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(w.r * 0.75, 0.5, 3.2).translate(w.r * 0.38, 0, 0), dark);
          b.rotation.y = (k / 5) * Math.PI * 2;
          b.rotation.x = 0.4;
          const holder = new THREE.Group();
          holder.rotation.y = (k / 5) * Math.PI * 2;
          b.rotation.y = 0;
          holder.add(b);
          fan.add(holder);
        }
        g.add(fan);
        upd.push((t) => (fan.rotation.y = t * 5));
      }
    }
  }
  g.userData.update = (t) => {
    for (const m of mats) m.uniforms.uTime.value = t;
    for (const u of upd) u(t);
  };
  return g;
}
