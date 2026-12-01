// Wolkenflieger: Leben auf den Karten (Tiere, Boote, Ballons, Polarlicht, Kometen, blinkende LEDs ...).
// Alles ist nur Deko, ausser den Eisbergen (die kommen in die Kollision).
import * as THREE from './three.module.min.js';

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

// Abstand eines Punktes zur Strecke (waagerecht) und der naechste Streckenpunkt
function nearPath(c, x, z) {
  let bd = Infinity, bp = null;
  for (let i = 0; i < c.sP.length; i += 2) {
    const p = c.sP[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) {
      bd = d;
      bp = p;
    }
  }
  return { d: Math.sqrt(bd), p: bp };
}

// ---------------------------------------------------------------- Vogelschwarm
function birdMesh(color, size) {
  const g = new THREE.Group();
  const mat = lam(color, { side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.25 * size, 1.4 * size, 5).rotateX(-Math.PI / 2), mat);
  g.add(body);
  const wings = [];
  for (const s of [-1, 1]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.35 * size, 1.7 * size * s, 0, 0.1 * size, 0, 0, 0.45 * size], 3));
    geo.computeVertexNormals();
    const w = new THREE.Mesh(geo, mat);
    g.add(w);
    wings.push(w);
  }
  g.userData.wings = wings;
  return g;
}
export function flock(group, updaters, { cx, cy, cz, radius, n, color, size, speed, flap = 9, seed = 1, wobble = 6 }) {
  const r = rng(seed);
  const birds = [];
  for (let i = 0; i < n; i++) {
    const b = birdMesh(color, size * (0.8 + r() * 0.4));
    b.userData.off = r() * Math.PI * 2;
    b.userData.dr = (r() - 0.5) * radius * 0.35;
    b.userData.dy = (r() - 0.5) * wobble * 2;
    b.userData.ph = r() * 10;
    group.add(b);
    birds.push(b);
  }
  const dir = r() < 0.5 ? 1 : -1;
  updaters.push((t) => {
    for (const b of birds) {
      const u = b.userData;
      const a = u.off * 0.15 + t * speed * dir + u.off * 0.05;
      const rr = radius + u.dr;
      b.position.set(cx + Math.cos(a) * rr, cy + u.dy + Math.sin(t * 0.7 + u.ph) * 2, cz + Math.sin(a) * rr);
      b.rotation.set(0, -a - (dir > 0 ? 0 : Math.PI), dir * 0.25);
      const f = Math.sin(t * flap + u.ph) * 0.6;
      u.wings[0].rotation.z = -f;
      u.wings[1].rotation.z = f;
    }
  });
}

// Punkt seitlich der Strecke
function besidePath(c, r, minD, maxD) {
  const i = Math.floor(r() * c.sP.length);
  const P = c.sP[i], N = c.sN[i];
  const side = r() < 0.5 ? -1 : 1;
  const d = minD + r() * (maxD - minD);
  return { x: P.x + N.x * d * side, y: P.y, z: P.z + N.z * d * side, i };
}

// ---------------------------------------------------------------- Gletscher
function buildIceLife(c, h, g, upd) {
  const r = rng(404);
  const ground = h.ground;
  // Pinguine in Gruppen an flachen Stellen nahe der Strecke
  const N = 90;
  const bodyM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6).scale(0.55, 1, 0.5), lam('#1d2430'), N);
  const bellyM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6).scale(0.42, 0.8, 0.3), lam('#f5f7fa'), N);
  const beakM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.35, 5).rotateX(-Math.PI / 2), lam('#ff9f1a'), N);
  const pens = [];
  for (let tries = 0; tries < 4000 && pens.length < N; tries++) {
    const q = besidePath(c, r, 40, 220);
    const y = ground(q.x, q.z);
    if (y < 1 || y > q.y - 20) continue;
    if (ground(q.x + 4, q.z) - y > 3 || ground(q.x, q.z + 4) - y > 3) continue;
    const cnt = 4 + Math.floor(r() * 7);
    for (let k = 0; k < cnt && pens.length < N; k++) {
      const x = q.x + (r() - 0.5) * 18, z = q.z + (r() - 0.5) * 18;
      const s = 1.6 + r() * 0.8;
      pens.push({ x, z, y: ground(x, z), s, yaw: r() * 6.28, ph: r() * 10 });
    }
  }
  const m4 = new THREE.Matrix4(), base = new THREE.Matrix4(), part = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const partBelly = new THREE.Matrix4().makeTranslation(0, -0.1, -0.25);
  const partBeak = new THREE.Matrix4().makeTranslation(0, 0.65, -0.55);
  function placePenguins(t) {
    pens.forEach((p, i) => {
      e.set(0, p.yaw + Math.sin(t * 0.6 + p.ph) * 0.4, Math.sin(t * 5 + p.ph) * 0.12);
      q4.setFromEuler(e);
      base.compose(v.set(p.x, p.y + p.s * 0.95 + Math.abs(Math.sin(t * 5 + p.ph)) * 0.25, p.z), q4, sc.set(p.s, p.s, p.s));
      bodyM.setMatrixAt(i, base);
      bellyM.setMatrixAt(i, part.multiplyMatrices(base, partBelly));
      beakM.setMatrixAt(i, m4.multiplyMatrices(base, partBeak));
    });
    bodyM.instanceMatrix.needsUpdate = bellyM.instanceMatrix.needsUpdate = beakM.instanceMatrix.needsUpdate = true;
  }
  bodyM.count = bellyM.count = beakM.count = pens.length;
  placePenguins(0);
  g.add(bodyM, bellyM, beakM);
  upd.push(placePenguins);

  // Eisbaeren, die langsam hin und her laufen
  const bearMat = lam('#f1eee4');
  for (let k = 0, tries = 0; k < 4 && tries < 2000; tries++) {
    const q = besidePath(c, r, 60, 200);
    const y = ground(q.x, q.z);
    if (y < 2 || y > q.y - 20) continue;
    const bear = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2, 4.2), bearMat);
    body.position.y = 2.4;
    bear.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 1.6), bearMat);
    head.position.set(0, 3, -2.7);
    bear.add(head);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.4), lam('#222'));
    nose.position.set(0, 2.9, -3.6);
    bear.add(nose);
    const legs = [];
    for (const [lx, lz] of [[-0.7, -1.4], [0.7, -1.4], [-0.7, 1.4], [0.7, 1.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.8).translate(0, -0.8, 0), bearMat);
      leg.position.set(lx, 1.6, lz);
      bear.add(leg);
      legs.push(leg);
    }
    bear.scale.setScalar(1.6);
    const yaw0 = r() * 6.28, ph = r() * 10;
    g.add(bear);
    const x0 = q.x, z0 = q.z;
    upd.push((t) => {
      const s = Math.sin(t * 0.15 + ph) * 25;
      const x = x0 + Math.sin(yaw0) * s, z = z0 + Math.cos(yaw0) * s;
      bear.position.set(x, ground(x, z), z);
      bear.rotation.y = yaw0 + (Math.cos(t * 0.15 + ph) > 0 ? Math.PI : 0);
      legs.forEach((l, j) => (l.rotation.x = Math.sin(t * 4 + j * 1.6) * 0.5));
    });
    k++;
  }

  // Eisschollen auf dem gefrorenen Meer und Eisberge (mit Kollision)
  const floes = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.8, 6), lam('#f4fbff'), 260);
  let nf = 0;
  for (let tries = 0; tries < 5000 && nf < 260; tries++) {
    const x = (r() - 0.5) * 3800, z = (r() - 0.5) * 3800;
    if (ground(x, z) > -3) continue;
    const s = 4 + r() * 16;
    q4.setFromEuler(e.set(0, r() * 6, 0));
    m4.compose(v.set(x, 0.4, z), q4, sc.set(s, 1, s * (0.6 + r() * 0.4)));
    floes.setMatrixAt(nf++, m4);
  }
  floes.count = nf;
  g.add(floes);
  const bergMat = new THREE.MeshPhongMaterial({ color: '#d9f2ff', emissive: '#2a5a7a', shininess: 90, flatShading: true });
  const bergGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const pos = bergGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = 0.75 + 0.5 * Math.abs(Math.sin(pos.getX(i) * 7.1 + pos.getZ(i) * 3.3));
      pos.setXYZ(i, pos.getX(i) * k, Math.max(-0.2, pos.getY(i)) * k, pos.getZ(i) * k);
    }
    bergGeo.computeVertexNormals();
  }
  for (let k = 0, tries = 0; k < 28 && tries < 4000; tries++) {
    const x = (r() - 0.5) * 3400, z = (r() - 0.5) * 3400;
    if (ground(x, z) > -6) continue;
    const np = nearPath(c, x, z);
    const w = 18 + r() * 30;
    if (np.d < w + 45) continue;
    const ht = Math.min(w * (0.9 + r() * 0.6), np.p.y - 25);
    if (ht < 10) continue;
    const m = new THREE.Mesh(bergGeo, bergMat);
    m.position.set(x, 0, z);
    m.scale.set(w, ht, w * (0.7 + r() * 0.5));
    m.rotation.y = r() * 6;
    g.add(m);
    c.col.spheres.push({ p: new THREE.Vector3(x, 0, z), r: Math.max(w, ht) * 0.95 });
    k++;
  }

  // Schneeeulen kreisen ueber der Strecke
  for (let k = 0; k < 5; k++) {
    const q = besidePath(c, r, 0, 60);
    flock(g, upd, { cx: q.x, cy: q.y + 25 + r() * 25, cz: q.z, radius: 40 + r() * 40, n: 5 + Math.floor(r() * 5), color: '#f4f6fa', size: 1.6, speed: 0.25, flap: 7, seed: 50 + k });
  }

  // Polarlicht am Himmel
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime; varying vec2 vUv;
      void main() {
        vUv = uv; vec3 p = position;
        p.z += sin(p.x * 0.004 + uTime * 0.3) * 120.0 + sin(p.x * 0.011 - uTime * 0.5) * 40.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main() {
        float band = 0.6 + 0.4 * sin(vUv.x * 60.0 + uTime * 0.8) * sin(vUv.x * 23.0 - uTime * 0.4);
        float rays = 0.65 + 0.35 * sin(vUv.x * 240.0 + sin(vUv.x * 9.0 + uTime) * 4.0);
        float fade = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y)) * smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        vec3 col = mix(vec3(0.15, 1.0, 0.55), vec3(0.75, 0.3, 1.0), smoothstep(0.15, 0.8, vUv.y));
        col += vec3(0.6, 1.0, 0.8) * smoothstep(0.12, 0.0, abs(vUv.y - 0.08)) * 0.6;
        gl_FragColor = vec4(col, fade * band * rays * 1.1);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  for (const [x, z, ry, y] of [[0, -2400, 0, 520], [-2200, 700, 1.2, 600], [2100, 1100, -1.0, 560], [600, -1500, 0.4, 750], [-1200, -1700, -0.5, 680], [400, 2300, 0.1, 620]]) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(3600, 1100, 90, 4), auroraMat);
    a.position.set(x, y + 550, z);
    a.rotation.y = ry;
    g.add(a);
  }
  upd.push((t) => (auroraMat.uniforms.uTime.value = t));

  // Fahnen auf den Burgtuermen und leuchtende Fenster
  const cs = c.col.caps;
  const flagMat = lam('#4fb3ff', { side: THREE.DoubleSide });
  const flags = [];
  for (const cp of cs) {
    const poleTop = cp.b.y + cp.r * 2.6 + 10;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 5), lam('#c9d6e0'));
    pole.position.set(cp.a.x, poleTop - 7 + cp.r * 0.6, cp.a.z);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(9, 5, 6, 1).translate(4.5, 0, 0), flagMat);
    flag.position.set(cp.a.x, poleTop + cp.r * 0.6 - 2.5, cp.a.z);
    g.add(flag);
    flags.push({ flag, base: flag.geometry.attributes.position.array.slice() });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3, 5), new THREE.MeshBasicMaterial({ color: '#ffd77a', side: THREE.DoubleSide }));
    for (let a = 0; a < 4; a++) {
      const w2 = win.clone();
      const ang = (a / 4) * Math.PI * 2 + 0.4;
      w2.position.set(cp.a.x + Math.cos(ang) * (cp.r + 0.3), (cp.a.y + cp.b.y) / 2 + 12, cp.a.z + Math.sin(ang) * (cp.r + 0.3));
      w2.rotation.y = -ang + Math.PI / 2;
      g.add(w2);
    }
  }
  upd.push((t) => {
    for (const f of flags) {
      const p = f.flag.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = f.base[i * 3];
        p.setZ(i, Math.sin(x * 0.7 - t * 6) * x * 0.12);
      }
      p.needsUpdate = true;
    }
  });

  // Gefrorene Wasserfaelle am Gletscher
  const fallMat = new THREE.MeshPhongMaterial({ color: '#bdeaff', emissive: '#3a7aa0', transparent: true, opacity: 0.85, shininess: 120, flatShading: true });
  for (let k = 0, tries = 0; k < 6 && tries < 3000; tries++) {
    const a = r() * Math.PI * 2, d = 250 + r() * 200;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = ground(x, z);
    if (y < 60) continue;
    const fall = new THREE.Mesh(new THREE.CylinderGeometry(6, 14, y, 7, 3, true), fallMat);
    fall.position.set(x * 1.06, y / 2, z * 1.06);
    g.add(fall);
    k++;
  }
}

// ---------------------------------------------------------------- Inselwelt
function buildIslandLife(c, h, g, upd) {
  const r = rng(c.id.length * 97 + 3);
  const ground = h.ground;
  // Heissluftballons neben der Strecke
  const colors = [['#ff5a4a', '#ffe14d'], ['#4c6dff', '#ffffff'], ['#4cd964', '#ff9f1a'], ['#b45cff', '#2fd5ff'], ['#ff6ec7', '#ffffff'], ['#ff9f1a', '#1d2430']];
  for (let k = 0; k < 6; k++) {
    const q = besidePath(c, r, 70, 160);
    const [ca, cb] = colors[k % colors.length];
    const b = new THREE.Group();
    const env = new THREE.SphereGeometry(12, 12, 10);
    const col = [];
    const pos = env.attributes.position;
    const A = new THREE.Color(ca), B = new THREE.Color(cb);
    for (let i = 0; i < pos.count; i++) {
      const ang = Math.atan2(pos.getZ(i), pos.getX(i));
      const cc = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2 ? A : B;
      col.push(cc.r, cc.g, cc.b);
      if (pos.getY(i) < 0) pos.setY(i, pos.getY(i) * 1.35);
    }
    env.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    env.computeVertexNormals();
    b.add(new THREE.Mesh(env, lam('#ffffff', { vertexColors: true })));
    const basket = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4), lam('#8a5a30'));
    basket.position.y = -24;
    b.add(basket);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 9, 3), lam('#3a2a1a'));
      rope.position.set(sx * 2.5, -18.5, sz * 2.5);
      b.add(rope);
    }
    const y0 = Math.max(q.y + 20, (ground(q.x, q.z) || 0) + 50);
    b.position.set(q.x, y0, q.z);
    g.add(b);
    const ph = r() * 10;
    upd.push((t) => {
      b.position.y = y0 + Math.sin(t * 0.4 + ph) * 4;
      b.rotation.y = t * 0.05 + ph;
    });
  }
  // Segelboote auf dem Meer
  const sailMat = lam('#ffffff', { side: THREE.DoubleSide });
  for (let k = 0, tries = 0; k < 10 && tries < 3000; tries++) {
    const x = (r() - 0.5) * 3200, z = (r() - 0.5) * 3200;
    if (ground(x, z) > -8) continue;
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 9).translate(0, 0.4, 0), lam(['#8a4a2a', '#2a4a8a', '#f2f2f2'][k % 3]));
    boat.add(hull);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 10, 4), lam('#5a4030'));
    mast.position.y = 6;
    boat.add(mast);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.5, -0.2, 0, 10.5, -0.2, 0, 1.5, 3.8], 3));
    sg.computeVertexNormals();
    boat.add(new THREE.Mesh(sg, sailMat));
    boat.scale.setScalar(1.8);
    g.add(boat);
    const rad = 30 + r() * 60, ph = r() * 6, sp = 0.03 + r() * 0.04;
    upd.push((t) => {
      const a = ph + t * sp;
      boat.position.set(x + Math.cos(a) * rad, Math.sin(t * 1.3 + ph) * 0.3, z + Math.sin(a) * rad);
      boat.rotation.set(Math.sin(t * 1.1 + ph) * 0.05, -a, Math.sin(t * 0.9 + ph) * 0.06);
    });
    k++;
  }
  // Moewen
  for (let k = 0; k < 6; k++) {
    const q = besidePath(c, r, 0, 80);
    flock(g, upd, { cx: q.x, cy: q.y + 15 + r() * 30, cz: q.z, radius: 30 + r() * 50, n: 4 + Math.floor(r() * 5), color: '#ffffff', size: 1.2, speed: 0.3, seed: 70 + k });
  }
  // Wale, die ab und zu auftauchen
  const whaleMat = lam('#3d5566');
  for (let k = 0, tries = 0; k < 3 && tries < 2000; tries++) {
    const x = (r() - 0.5) * 3000, z = (r() - 0.5) * 3000;
    if (ground(x, z) > -15) continue;
    const w = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8).scale(3, 2.2, 9), whaleMat);
    w.add(body);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 2.5), whaleMat);
    tail.position.z = 9.5;
    w.add(tail);
    const spout = new THREE.Mesh(new THREE.ConeGeometry(1.5, 8, 6).translate(0, 4, 0), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }));
    spout.position.set(0, 2, -4);
    w.add(spout);
    w.scale.setScalar(2);
    g.add(w);
    const ph = r() * 20, yaw = r() * 6;
    upd.push((t) => {
      const cyc = ((t + ph) % 14) / 14; // auftauchen, abtauchen
      const up = Math.sin(Math.min(1, cyc * 2.2) * Math.PI);
      w.position.set(x + Math.sin(yaw) * cyc * 60, -6 + up * 6.5, z + Math.cos(yaw) * cyc * 60);
      w.rotation.set(-Math.cos(Math.min(1, cyc * 2.2) * Math.PI) * 0.25, yaw + Math.PI, 0);
      spout.scale.setScalar(up > 0.7 ? 1 : 0.001);
    });
    k++;
  }
}

// ---------------------------------------------------------------- Schlucht, Hoehle, Weltall, PC
function buildCanyonLife(c, h, g, upd) {
  const r = rng(91);
  const cactusMat = lam('#4f8a3a');
  for (let k = 0; k < 70; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], N = c.sN[i];
    const side = r() < 0.5 ? -1 : 1;
    const d = c.sW[i] * (0.58 + r() * 0.32);
    const cac = new THREE.Group();
    const ht = 5 + r() * 6;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, ht, 7).translate(0, ht / 2, 0), cactusMat);
    cac.add(trunk);
    for (const s of [-1, 1]) {
      if (r() < 0.3) continue;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 3, 6).translate(0, 1.5, 0), cactusMat);
      arm.position.set(s * 1.6, ht * (0.4 + r() * 0.3), 0);
      cac.add(arm);
      const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.8, 6).rotateZ(Math.PI / 2), cactusMat);
      elbow.position.set(s * 0.9, arm.position.y, 0);
      cac.add(elbow);
    }
    cac.position.set(P.x + N.x * d * side, h.CANYON_FLOOR, P.z + N.z * d * side);
    cac.rotation.y = r() * 6;
    g.add(cac);
  }
  for (let k = 0; k < 5; k++) {
    const P = c.sP[Math.floor(r() * c.sP.length)];
    flock(g, upd, { cx: P.x, cy: h.CANYON_RIM + 20 + r() * 40, cz: P.z, radius: 50 + r() * 60, n: 2 + Math.floor(r() * 3), color: '#5a3a22', size: 3, speed: 0.12, flap: 2.5, seed: 30 + k });
  }
  const wallAt = (i, y) => c.sW[i] + Math.max(0, y - h.CANYON_FLOOR) * h.CANYON_SLOPE;
  const seg = c.sP.length / c.rings;
  const avoid = (i) => (c.plugs || []).some((pg) => i > pg.i0 - 20 && i < pg.i1 + 20);

  // Felsvorsprung an der Wand mit einem Felsbogen darauf; der Ring haengt in der Mitte des Bogens
  const rockMat = lam('#9a5534');
  const rockMat2 = lam('#7e4428');
  for (const pg of c.plugs || []) {
    const i = pg.ic, P = c.sP[i];
    const T = new THREE.Vector3(c.sT[i].x, 0, c.sT[i].z).normalize();
    const Nn = new THREE.Vector3(-T.z, 0, T.x);
    const frame = new THREE.Group();
    frame.position.copy(P);
    frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Nn, new THREE.Vector3(0, 1, 0), T.clone().negate()));
    g.add(frame);
    // Bogen: Felsform mit ovalem Loch
    const yTop = -pg.h - 2;
    const sh = new THREE.Shape();
    const outline = [[-pg.ow, yTop], [-pg.ow - 3, yTop + 14], [-pg.ow + 2, pg.top - 8], [-pg.ow + 10, pg.top], [-6, pg.top + 4], [8, pg.top + 1], [pg.ow - 6, pg.top - 2], [pg.ow + 2, pg.top - 12], [pg.ow - 1, yTop + 10], [pg.ow, yTop]];
    sh.moveTo(outline[0][0], outline[0][1]);
    for (const q of outline.slice(1)) sh.lineTo(q[0], q[1]);
    sh.closePath();
    const hole = new THREE.Path();
    for (let a = 0; a <= 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      const rr = 1.03 + 0.05 * Math.sin(ang * 4);
      const hx = Math.cos(ang) * pg.w * rr, hy = Math.sin(ang) * pg.h * rr;
      if (a) hole.lineTo(hx, hy);
      else hole.moveTo(hx, hy);
    }
    sh.holes.push(hole);
    const depth = (pg.i1 - pg.i0) * 5 + 4;
    const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -depth / 2), rockMat);
    frame.add(arch);
    // Felsbrocken oben auf dem Bogen
    for (let k = 0; k < 5; k++) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(4 + r() * 4, 0), k % 2 ? rockMat : rockMat2);
      b.position.set(-pg.ow + 8 + k * (pg.ow * 2 - 16) / 4, pg.top + 1 + r() * 2, (r() - 0.5) * depth * 0.6);
      b.rotation.set(r() * 3, r() * 3, r() * 3);
      frame.add(b);
    }
    // Vorsprung: Platte aus der Wand, darunter fliesst der Fluss vorbei
    const wall = wallAt(i, P.y + yTop) + 8;
    const x0 = -pg.ow - 4, x1 = pg.side * wall;
    const lx0 = Math.min(x0 * pg.side, x1) , lx1 = Math.max(x0 * pg.side, x1);
    const len = depth + 30;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(lx1 - lx0, pg.thick, len, 4, 1, 3), rockMat2);
    const sp = slab.geometry.attributes.position;
    for (let v = 0; v < sp.count; v++) sp.setY(v, sp.getY(v) + Math.sin(sp.getX(v) * 0.4 + sp.getZ(v) * 0.3) * 1.2);
    slab.geometry.computeVertexNormals();
    slab.position.set((lx0 + lx1) / 2, yTop - pg.thick / 2, 0);
    frame.add(slab);
    // Felszapfen unter dem Vorsprung
    for (let k = 0; k < 7; k++) {
      const hgt = 5 + r() * 9;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2 + r() * 2, hgt, 5).rotateX(Math.PI), rockMat2);
      cone.position.set(lx0 + 4 + r() * (lx1 - lx0 - 8), yTop - pg.thick - hgt / 2 + 1, (r() - 0.5) * len * 0.8);
      frame.add(cone);
    }
    // Stuetzfels von der Wand schraeg unter die Platte
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(3, 9, Math.max(10, P.y + yTop - pg.thick - h.CANYON_FLOOR), 6), rockMat);
    const sh2 = Math.max(10, P.y + yTop - pg.thick - h.CANYON_FLOOR);
    strut.position.set(pg.side * (wall - 10), yTop - pg.thick - sh2 / 2, 0);
    strut.rotation.z = pg.side * 0.25;
    frame.add(strut);
  }

  // Wasserfaelle an den Waenden
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main() {
        float s = fract(vUv.y * 6.0 + uTime * 1.8 + sin(vUv.x * 25.0) * 0.2);
        float st = fract(vUv.y * 13.0 + uTime * 2.6 + sin(vUv.x * 41.0) * 0.3);
        vec3 col = mix(vec3(0.55, 0.8, 0.95), vec3(1.0), smoothstep(0.6, 1.0, s) * 0.8 + smoothstep(0.8, 1.0, st) * 0.5);
        float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
        gl_FragColor = vec4(col, 0.85 * edge);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const foamMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 });
  const foams = [];
  const streamMat = new THREE.MeshPhongMaterial({ color: '#4ab0d0', shininess: 90, transparent: true, opacity: 0.9 });
  for (let k = 0, tries = 0; k < 6 && tries < 200; tries++) {
    const i = Math.floor(r() * c.sP.length);
    if (avoid(i)) continue;
    const side = k % 2 ? 1 : -1;
    const T = c.sT[i], Nn = c.sN[i], P = c.sP[i];
    const verts = [], uvs = [], idx = [];
    const steps = 12, half = 6 + r() * 4;
    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const y = h.CANYON_RIM - (sIdx / steps) * (h.CANYON_RIM - h.CANYON_FLOOR);
      const lat = side * (wallAt(i, y) - 0.6);
      for (const e of [-1, 1]) {
        verts.push(P.x + Nn.x * lat + T.x * half * e, y, P.z + Nn.z * lat + T.z * half * e);
        uvs.push(e < 0 ? 0 : 1, 1 - sIdx / steps);
      }
    }
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      const a = sIdx * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    fg.setIndex(idx);
    g.add(new THREE.Mesh(fg, fallMat));
    for (let f = 0; f < 4; f++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 0), foamMat);
      const lat = side * (wallAt(i, 0) - 3 - r() * 4);
      m.position.set(P.x + Nn.x * lat + T.x * (r() - 0.5) * half * 1.6, h.CANYON_FLOOR + 1, P.z + Nn.z * lat + T.z * (r() - 0.5) * half * 1.6);
      g.add(m);
      foams.push({ m, ph: r() * 6 });
    }
    // Bach vom Wasserfall bis zum Fluss
    {
      const w0 = wallAt(i, 0), w1 = c.sW[i] * 0.35;
      const sg = new THREE.PlaneGeometry(w0 - w1, half * 1.4).rotateX(-Math.PI / 2);
      const st = new THREE.Mesh(sg, streamMat);
      const mid = side * (w0 + w1) / 2;
      st.position.set(P.x + Nn.x * mid, h.CANYON_FLOOR + 0.4, P.z + Nn.z * mid);
      st.rotation.y = Math.atan2(-Nn.z, Nn.x);
      g.add(st);
    }
    k++;
  }
  upd.push((t) => {
    fallMat.uniforms.uTime.value = t;
    for (const f of foams) f.m.scale.setScalar(1 + Math.sin(t * 4 + f.ph) * 0.3);
  });

  // Steinschlag: Felsbrocken fallen an den Waenden herunter (Hindernis!)
  const stoneMat = lam('#7a4a30');
  const dustMat = new THREE.MeshLambertMaterial({ color: '#d8b48a', transparent: true, opacity: 0.6 });
  c.hazards = c.hazards || [];
  const G = 38;
  const fallT = Math.sqrt((2 * (h.CANYON_RIM - h.CANYON_FLOOR)) / G);
  for (let k = 0; k < 12; k++) {
    const spots = [];
    for (let n = 0; n < 4; n++) {
      let i;
      do i = Math.floor((1.5 + r() * (c.rings - 2.5)) * seg);
      while (avoid(i));
      spots.push({ i, side: r() < 0.5 ? -1 : 1 });
    }
    const rad = 3.5 + r() * 2.5;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), stoneMat);
    g.add(stone);
    const dust = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), dustMat);
    g.add(dust);
    const hz = { pos: new THREE.Vector3(0, -100, 0), r: rad, active: false, msg: 'Steinschlag!' };
    c.hazards.push(hz);
    const wait = 1.5 + r() * 3, ph = r() * 20, cycle = fallT + wait;
    upd.push((t) => {
      const n = Math.floor((t + ph) / cycle);
      const sp = spots[n % spots.length];
      const tt = (t + ph) % cycle;
      const P = c.sP[sp.i], Nn = c.sN[sp.i];
      if (tt > fallT) {
        hz.active = false;
        stone.visible = false;
        const dd = (tt - fallT) / wait;
        dust.visible = dd < 0.5;
        dust.scale.setScalar(0.5 + dd * 2);
        return;
      }
      const y = h.CANYON_RIM - 0.5 * G * tt * tt;
      const lat = sp.side * (wallAt(sp.i, y) - rad - 1 - tt * 3);
      hz.pos.set(P.x + Nn.x * lat, y, P.z + Nn.z * lat);
      hz.active = true;
      stone.visible = true;
      dust.visible = false;
      dust.position.set(hz.pos.x, h.CANYON_FLOOR + 2, hz.pos.z);
      stone.position.copy(hz.pos);
      stone.rotation.set(t * 4, t * 3, 0);
    });
  }
}
function buildCaveLife(c, h, g, upd) {
  const r = rng(13);
  // Fledermaeuse in den Hallen
  for (let k = 0; k < 7; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i];
    const rad = Math.min(c.sW[i], 40) * 0.35;
    flock(g, upd, { cx: P.x, cy: P.y + c.sH[i] * 0.2, cz: P.z, radius: rad, n: 6 + Math.floor(r() * 6), color: '#2a1a1e', size: 0.7, speed: 1.4, flap: 22, seed: 10 + k, wobble: 3 });
  }
  // Blubbernde Lavablasen
  const bubMat = new THREE.MeshBasicMaterial({ color: '#ffb347' });
  const bubbles = [];
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(r() * c.sP.length);
    const P = c.sP[i], N = c.sN[i];
    const d = (r() - 0.5) * c.sW[i] * 0.8;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), bubMat);
    m.position.set(P.x + N.x * d, h.LAVA_Y + 0.3, P.z + N.z * d);
    g.add(m);
    bubbles.push({ m, ph: r() * 5, s: 1.5 + r() * 2.5 });
  }
  upd.push((t) => {
    for (const b of bubbles) {
      const cyc = ((t + b.ph) % 3) / 3;
      b.m.scale.setScalar(cyc < 0.85 ? b.s * cyc : 0.001);
    }
  });
  // Lavabaelle springen aus der Lava quer durch die Flugbahn (Hindernis!)
  const ballMat = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  const warnMat = new THREE.MeshBasicMaterial({ color: '#fff0a0', transparent: true, opacity: 0.8 });
  const G = 30;
  c.hazards = c.hazards || [];
  const seg = c.sP.length / c.rings;
  for (let k = 0; k < 14; k++) {
    // nicht direkt am Start
    const i = Math.floor((1.5 + r() * (c.rings - 2.5)) * seg);
    const P = c.sP[i], Nn = c.sN[i];
    const d = (r() - 0.5) * c.sW[i] * 0.5;
    const x = P.x + Nn.x * d, z = P.z + Nn.z * d;
    const peak = P.y + 6 + r() * 10 - h.LAVA_Y;
    const v0 = Math.sqrt(2 * G * peak);
    const fly = (2 * v0) / G, wait = 2 + r() * 2.5, ph = r() * 10;
    const ball = new THREE.Group();
    ball.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3.5, 1), ballMat));
    ball.add(new THREE.Mesh(new THREE.SphereGeometry(5.5, 10, 8), glowMat));
    g.add(ball);
    const warn = new THREE.Mesh(new THREE.CircleGeometry(5, 16).rotateX(-Math.PI / 2), warnMat);
    warn.position.set(x, h.LAVA_Y + 0.4, z);
    g.add(warn);
    const hz = { pos: new THREE.Vector3(x, -100, z), r: 3.5, active: false, msg: 'Lavaball!' };
    c.hazards.push(hz);
    upd.push((t) => {
      const cyc = (t + ph) % (wait + fly);
      if (cyc < wait) {
        hz.active = false;
        ball.visible = false;
        const w = cyc / wait;
        warn.visible = w > 0.4;
        warn.scale.setScalar(0.4 + w * 0.8 + Math.sin(t * 20) * 0.08 * w);
        return;
      }
      const tt = cyc - wait;
      warn.visible = false;
      ball.visible = true;
      hz.active = true;
      hz.pos.set(x, h.LAVA_Y + v0 * tt - 0.5 * G * tt * tt, z);
      ball.position.copy(hz.pos);
      ball.rotation.set(t * 3, t * 2, 0);
    });
  }
}
function buildSpaceLife(c, h, g, upd) {
  const r = rng(7);
  // Kometen mit Schweif
  for (let k = 0; k < 4; k++) {
    const com = new THREE.Group();
    com.add(new THREE.Mesh(new THREE.IcosahedronGeometry(6, 0), new THREE.MeshBasicMaterial({ color: '#e8f6ff' })));
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(7, 140, 12, 1, true).translate(0, -70, 0).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#7fd6ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    tail.rotation.y = Math.PI;
    com.add(tail);
    g.add(com);
    const cx = (r() - 0.5) * 1200, cz = (r() - 0.5) * 1200, cy = (r() - 0.5) * 500;
    const R = 900 + r() * 700, ph = r() * 6, sp = 0.02 + r() * 0.02, tilt = (r() - 0.5) * 0.8;
    upd.push((t) => {
      const a = ph + t * sp;
      com.position.set(cx + Math.cos(a) * R, cy + Math.sin(a) * R * tilt, cz + Math.sin(a) * R);
      const n = (a + 0.01);
      com.lookAt(cx + Math.cos(n) * R, cy + Math.sin(n) * R * tilt, cz + Math.sin(n) * R);
    });
  }
  // Satelliten
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(new THREE.BoxGeometry(5, 5, 7), lam('#d8c27a')));
    for (const sx of [-1, 1]) {
      const pan = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 5), lam('#2a4aa0', { emissive: '#0a1840' }));
      pan.position.x = sx * 10;
      s.add(pan);
    }
    const dish = new THREE.Mesh(new THREE.ConeGeometry(3, 2, 10, 1, true), lam('#eeeeee', { side: THREE.DoubleSide }));
    dish.position.z = -5;
    dish.rotation.x = Math.PI / 2;
    s.add(dish);
    g.add(s);
    const q = besidePath(c, r, 60, 140);
    const ph = r() * 6;
    upd.push((t) => {
      s.position.set(q.x + Math.cos(t * 0.1 + ph) * 30, q.y + 30 + Math.sin(t * 0.13 + ph) * 15, q.z + Math.sin(t * 0.1 + ph) * 30);
      s.rotation.set(t * 0.1, t * 0.2 + ph, 0);
    });
  }
  // Ufo, das die Strecke entlang fliegt
  const ufo = new THREE.Group();
  ufo.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 6).scale(1, 0.25, 1), lam('#9aa4b4')));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#7fffd4', transparent: true, opacity: 0.7, shininess: 120 }));
  dome.position.y = 1.5;
  ufo.add(dome);
  const lights = [];
  for (let i = 0; i < 8; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffe14d' }));
    const a = (i / 8) * Math.PI * 2;
    l.position.set(Math.cos(a) * 9, -0.6, Math.sin(a) * 9);
    ufo.add(l);
    lights.push(l);
  }
  g.add(ufo);
  upd.push((t) => {
    const u = (t * 0.006) % 1;
    const i = Math.floor(u * c.sP.length);
    const P = c.sP[i], N = c.sN[i];
    ufo.position.set(P.x + N.x * 45, P.y + 25 + Math.sin(t) * 4, P.z + N.z * 45);
    ufo.rotation.y = t * 1.5;
    lights.forEach((l, j) => l.material.color.set((Math.floor(t * 6) + j) % 2 ? '#ffe14d' : '#ff4d8a'));
  });
  // Sternschnuppen
  const shoot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 2, 120, 5).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(shoot);
  upd.push((t) => {
    const cyc = t % 5, n = Math.floor(t / 5);
    const rr = rng(n + 99);
    const x0 = (rr() - 0.5) * 4000, y0 = 600 + rr() * 600, z0 = (rr() - 0.5) * 4000;
    shoot.visible = cyc < 1.2;
    shoot.position.set(x0 + cyc * 900, y0 - cyc * 200, z0);
  });
}
function buildPCLife(c, h, g, upd) {
  const r = rng(3);
  // Blinkende LEDs auf der Platine
  const N = 260;
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.2, 2.4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), N);
  const m4 = new THREE.Matrix4();
  const cols = ['#ff3b3b', '#3bff6a', '#3bb6ff', '#ffd23b'].map((x) => new THREE.Color(x));
  const off = new THREE.Color('#202428');
  const ledInfo = [];
  for (let i = 0; i < N; i++) {
    const x = (r() - 0.5) * 1700, z = -720 + r() * 1300;
    m4.makeTranslation(x, 0.7, z);
    leds.setMatrixAt(i, m4);
    ledInfo.push({ c: cols[i % 4], sp: 0.5 + r() * 3, ph: r() * 10 });
  }
  g.add(leds);
  upd.push((t) => {
    ledInfo.forEach((l, i) => leds.setColorAt(i, Math.sin(t * l.sp + l.ph) > 0.2 ? l.c : off));
    leds.instanceColor.needsUpdate = true;
  });
  // Datenpakete, die an den Leiterbahnen entlang flitzen
  const pkt = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 1, 6), new THREE.MeshBasicMaterial({ color: '#7dfcff' }), 60);
  const lanes = [];
  for (let i = 0; i < 60; i++) {
    const alongX = r() < 0.5;
    lanes.push({ alongX, a: (r() - 0.5) * 1600, b: -700 + r() * 1250, sp: 60 + r() * 120, ph: r() * 2000 });
  }
  g.add(pkt);
  upd.push((t) => {
    lanes.forEach((l, i) => {
      const s = (((t * l.sp + l.ph) % 1800) + 1800) % 1800 - 900;
      if (l.alongX) m4.makeRotationY(Math.PI / 2).setPosition(s, 0.6, l.b);
      else m4.makeTranslation(l.a, 0.6, Math.max(-750, Math.min(600, s * 0.7)));
      pkt.setMatrixAt(i, m4);
    });
    pkt.instanceMatrix.needsUpdate = true;
  });
  // Leuchtende Pakete in den Kabeln
  if (c.deco && c.deco.cables) {
    const dots = [];
    for (const cv of c.deco.cables) {
      for (let k = 0; k < 6; k++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(4.5, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffef7a' }));
        g.add(m);
        dots.push({ m, cv, ph: k / 6 });
      }
    }
    upd.push((t) => {
      for (const d of dots) d.m.position.copy(d.cv.getPointAt((t * 0.12 + d.ph) % 1));
    });
  }
}

export function buildLife(c, h) {
  const g = new THREE.Group();
  const upd = [];
  if (c.env === 'ice') buildIceLife(c, h, g, upd);
  else if (c.env === 'islands') buildIslandLife(c, h, g, upd);
  else if (c.env === 'canyon') buildCanyonLife(c, h, g, upd);
  else if (c.env === 'cave') buildCaveLife(c, h, g, upd);
  else if (c.env === 'space') buildSpaceLife(c, h, g, upd);
  else if (c.env === 'pc') buildPCLife(c, h, g, upd);
  g.userData.update = (t) => {
    for (const u of upd) u(t);
  };
  return g;
}
