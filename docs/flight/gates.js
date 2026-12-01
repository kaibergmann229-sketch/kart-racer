// Wolkenflieger: Start- und Zieltor passend zu jeder Welt (um den ersten Ring herum)
import * as THREE from './three.module.min.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

function checker() {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 16;
  const x = cv.getContext('2d');
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#111' : '#fff';
      x.fillRect(i * 4, j * 4, 4, 4);
    }
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Ring aus einzelnen Teilen (Steinen, Kristallen ...) rund um die Mitte
function around(g, n, R, make) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const m = make(k, a);
    m.position.x += Math.cos(a) * R;
    m.position.y += Math.sin(a) * R;
    m.rotation.z += a;
    g.add(m);
  }
}

export function buildGate(c, ground) {
  const ring = c.ringList[0];
  const R = 24; // Innenrand (Ring mit Hilfe ist ca. 19 gross)
  const root = new THREE.Group();
  const g = new THREE.Group(); // Torebene: x seitlich, y hoch, z = Flugrichtung
  g.position.copy(ring.pos);
  const dir = new THREE.Vector3(ring.dir.x, 0, ring.dir.z).normalize();
  g.rotation.y = Math.atan2(dir.x, dir.z);
  root.add(g);
  const upd = [];
  const env = c.env;
  let postMat = lam('#6a5a4a'), postR = 2.2, posts = true, banner = true;
  const torus = (r, tube, mat, seg = 10, rad = 28, arc = Math.PI * 2) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, seg, rad, arc), mat);

  if (env === 'candy') {
    // Riesen-Donut mit Zuckerguss und Streuseln
    const dough = lam('#e0a860'), icing = lam('#ff7ab8');
    g.add(torus(R + 9, 9, dough, 12, 36));
    const ic = torus(R + 9, 9.6, icing, 12, 36, Math.PI * 1.15);
    ic.rotation.z = -0.08;
    ic.position.z = 1.2;
    g.add(ic);
    const spr = ['#ff3a3a', '#3aff6a', '#ffe23a', '#3a8aff', '#ffffff'];
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 1.1, b = Math.random() * 1.6 - 0.4;
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 3.4), lam(spr[k % 5]));
      const rr = R + 9 + Math.cos(b) * 9.8;
      s.position.set(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(b) * 9.8 + 1.2);
      s.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      g.add(s);
    }
    postMat = new THREE.MeshLambertMaterial({ map: (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 32;
      const x = cv.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, 32, 32);
      x.fillStyle = '#e8203a';
      for (let k = -2; k < 4; k++) {
        x.beginPath();
        x.moveTo(k * 12, 0); x.lineTo(k * 12 + 6, 0); x.lineTo(k * 12 + 38, 32); x.lineTo(k * 12 + 32, 32);
        x.fill();
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 6);
      return t;
    })() });
  } else if (env === 'ice') {
    // Eiskristall-Tor
    const cr = new THREE.MeshPhongMaterial({ color: '#bfefff', emissive: '#3a7ab0', shininess: 120, flatShading: true });
    g.add(torus(R + 3, 2.4, cr, 6, 24));
    around(g, 18, R + 4, (k) => {
      const h = 6 + (k % 3) * 4;
      const m = new THREE.Mesh(new THREE.ConeGeometry(2.2, h, 5).translate(0, h / 2, 0), cr);
      m.rotation.z = -Math.PI / 2;
      return m;
    });
    postMat = cr;
  } else if (env === 'canyon' || env === 'jungle' || env === 'desert') {
    // Steinbogen aus Bloecken (Dschungel mit Ranken, Wueste sandfarben)
    const stone = lam(env === 'canyon' ? '#a8603a' : env === 'jungle' ? '#7a7a68' : '#d8b878');
    const stone2 = lam(env === 'canyon' ? '#8a4a2a' : env === 'jungle' ? '#646456' : '#c8a060');
    around(g, 16, R + 5, (k) => new THREE.Mesh(new THREE.BoxGeometry(8, 9.4, 8), k % 2 ? stone : stone2));
    if (env === 'jungle') {
      const vine = lam('#3a8a2a');
      for (let k = 0; k < 10; k++) {
        const a = Math.PI * 0.15 + (k / 10) * Math.PI * 0.7;
        const len = 6 + Math.random() * 12;
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, len, 4).translate(0, -len / 2, 0), vine);
        v.position.set(Math.cos(a) * (R + 1.5), Math.sin(a) * (R + 1.5), 3);
        g.add(v);
      }
    }
    if (env === 'desert') {
      const gold = lam('#ffd75a', { emissive: '#6a4a10' });
      const sun = new THREE.Mesh(new THREE.CircleGeometry(5, 12), gold);
      sun.position.set(0, R + 5, 4.2);
      g.add(sun);
    }
    postMat = stone2;
    postR = 4;
  } else if (env === 'cave') {
    // Ring aus Lavastein mit gluehenden Ritzen
    const rock = lam('#3a2a24'), hot = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
    around(g, 14, R + 5, (k) => new THREE.Mesh(new THREE.DodecahedronGeometry(6, 0), rock));
    const glow = torus(R + 5, 1.2, hot, 6, 32);
    glow.position.z = 3;
    g.add(glow);
    upd.push((t) => (hot.color.setHSL(0.06, 1, 0.45 + 0.1 * Math.sin(t * 3))));
    postMat = rock;
    postR = 4;
  } else if (env === 'space' || env === 'pc' || env === 'city' || env === 'storm') {
    // Technik-Tor mit Lichtern (Weltall: Portal, PC: Platine, Stadt: Neon, Sturm: Blitzableiter)
    const body = env === 'pc' ? lam('#1f6a3a') : lam('#4a5060');
    g.add(torus(R + 4, 3.6, body, 8, 32));
    const lightCol = env === 'pc' ? '#ffd23a' : env === 'city' ? '#ff3ab8' : env === 'storm' ? '#bfe0ff' : '#4affff';
    const lightM = new THREE.MeshBasicMaterial({ color: lightCol });
    const lights = [];
    around(g, 16, R + 4, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 8.4), lightM.clone());
      lights.push(m);
      return m;
    });
    if (env === 'city') {
      const neon = new THREE.Mesh(new THREE.TorusGeometry(R + 0.4, 0.6, 6, 40), new THREE.MeshBasicMaterial({ color: '#4ad8ff' }));
      g.add(neon);
    }
    upd.push((t) => lights.forEach((m, k) => m.material.color.set(lightCol).multiplyScalar((Math.sin(t * 6 - k * 0.8) > 0.3 ? 1 : 0.25))));
    postMat = body;
    posts = env !== 'space';
  } else if (env === 'ocean') {
    // Riesenmuschel-Bogen mit Korallen
    const shell = lam('#f4c8b0'), coral = lam('#ff6a7a');
    around(g, 22, R + 5, (k) => new THREE.Mesh(new THREE.SphereGeometry(5 + (k % 2) * 1.5, 7, 5), k % 2 ? shell : coral));
    postMat = coral;
  } else if (env === 'kitchen') {
    // Riesiger Zwiebelring
    g.add(torus(R + 7, 7, lam('#e0a040'), 8, 30));
    const crumbs = lam('#c88030');
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(1.2), crumbs);
      const rr = R + 7 + Math.cos(b) * 7.2;
      m.position.set(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(b) * 7.2);
      g.add(m);
    }
    postMat = lam('#c0c4cc');
  } else if (env === 'clock') {
    // Taschenuhr-Ring mit Ziffern-Strichen und drehendem Zeiger
    const brass = new THREE.MeshPhongMaterial({ color: '#d8b048', shininess: 90, specular: '#fff0b0', flatShading: true });
    g.add(torus(R + 4, 3.4, brass, 8, 40));
    const dark = lam('#2a2018');
    around(g, 12, R + 4, (k) => new THREE.Mesh(new THREE.BoxGeometry(k % 3 ? 2.4 : 5, 1.2, 7.4), dark));
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 5, 10), brass);
    crown.position.set(0, R + 10, 0);
    g.add(crown);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 1), dark);
    hand.geometry.translate(0, 4.5, 0);
    const handG = new THREE.Group();
    handG.add(hand);
    handG.position.set(0, R + 4, 4.5);
    g.add(handG);
    upd.push((t) => (handG.rotation.z = -t * 2));
    postMat = brass;
  } else {
    // Inseln: Holzbogen mit Wimpeln
    const wood = lam('#9a6a3a');
    g.add(torus(R + 3, 2.6, wood, 6, 24));
    const cols = ['#e84a4a', '#f0c030', '#4a9ae8', '#5ac85a'];
    around(g, 20, R + 6, (k) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4, 3), lam(cols[k % 4], { side: THREE.DoubleSide }));
      m.rotation.z = -Math.PI / 2;
      return m;
    });
    postMat = wood;
  }
  // Start/Ziel-Banner oben
  if (banner) {
    const top = env === 'candy' ? R + 20 : env === 'kitchen' ? R + 16 : R + 11;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(26, 6, 0.8), new THREE.MeshLambertMaterial({ map: checker() }));
    flag.position.set(0, top, 0);
    g.add(flag);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, top - R, 5), lam('#333'));
    pole.position.set(0, (top + R) / 2, -1);
    g.add(pole);
  }
  // Pfosten bis zum Boden (Tore schweben nicht)
  if (posts && ground) {
    for (const sd of [-1, 1]) {
      const px = sd * (R + 6);
      const wp = new THREE.Vector3(px, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(ring.pos);
      const gy = ground(wp.x, wp.z);
      const y0 = ring.pos.y;
      if (!(gy < y0 - 2) || y0 - gy > 500) continue;
      const len = y0 - gy;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR * 1.3, len, 8), postMat);
      m.position.set(px, -len / 2, 0);
      g.add(m);
    }
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  root.userData.update = (t) => {
    for (const u of upd) u(t);
  };
  return root;
}
