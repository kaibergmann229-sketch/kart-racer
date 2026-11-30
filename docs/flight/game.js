// Wolkenflieger: Host (grosser Bildschirm). Flugphysik, Ringe, Splitscreen, Lobby.
import * as THREE from './three.module.min.js';
import { buildWorld, COURSES } from './world.js';
import { makeGlider, animateGlider } from './glider.js';

const COLORS = [
  { name: 'Rot', main: '#ff5a4e' },
  { name: 'Blau', main: '#4c8dff' },
  { name: 'Gelb', main: '#ffc928' },
  { name: 'Gruen', main: '#3fd06e' },
];
const MAX_PLAYERS = 4;
const DT = 1 / 60;

// Flugphysik (Meter, Sekunden)
const G = 20; // Schwerkraft entlang der Flugbahn
const DRAG = 0.00139; // Luftwiderstand
const THRUST = 3.47; // Grundschub: haelt waagerecht ca. 50 m/s
const FLAP = 9; // Extraschub beim Flattern
const MIN_V = 12, MAX_V = 140;
const MAX_BANK = 1.05, TURN = 1.35;
const MAX_CLIMB = 0.8, MAX_DIVE = 1.2;

// ---------------------------------------------------------------- Grafik
const glCanvas = document.getElementById('gl');
const hud = document.getElementById('hud');
const hctx = hud.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true });
renderer.setScissorTest(true);
const scene = new THREE.Scene();
const world = buildWorld(scene);
document.getElementById('loading').remove();

const input = new InputManager();
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- Zustand
const S = {
  phase: 'lobby', // lobby | countdown | race | results
  courseIdx: Number(localStorage.getItem('flight.course') || 0) % COURSES.length,
  laps: Number(localStorage.getItem('flight.laps') || 2),
  invert: localStorage.getItem('flight.invert') === '1',
  players: [],
  kites: [],
  time: 0,
  countdown: 0,
  lastCd: 4,
  finishOrder: [],
  endTimer: 0,
  escArmed: 0,
};
const phones = new Map();
let course = null;
let ringObjs = [];
let guide = null;

// ---------------------------------------------------------------- Netzwerk
const host = new PartyHost({
  onRoom: () => Lobby.updateJoin(),
  onStatus: (st, detail) => Lobby.setStatus(st, detail),
  onJoin: (id) => {
    const p = phones.get(id) || { name: 'Handy', connected: true };
    p.connected = true;
    clearTimeout(p.goneTimer);
    phones.set(id, p);
    const pl = S.players.find((x) => x.padId === id);
    if (pl) pl.gone = false;
    pushPhone(id, true);
  },
  onLeave: (id) => {
    const p = phones.get(id);
    if (!p) return;
    p.connected = false;
    input.removeRemote(id);
    const pl = S.players.find((x) => x.padId === id);
    if (pl) {
      pl.gone = true;
      p.goneTimer = setTimeout(() => {
        if (S.phase === 'lobby' && pl.gone) removePlayer(pl);
        if (!p.connected) phones.delete(id);
      }, 20000);
    }
    Lobby.render();
  },
  onMessage: (id, d) => onPhoneMessage(id, d),
});

function onPhoneMessage(id, d) {
  if (!d || typeof d !== 'object') return;
  let p = phones.get(id);
  if (!p) {
    p = { name: 'Handy', connected: true };
    phones.set(id, p);
  }
  if (d.k === 'hi' || d.k === 'name') {
    p.name = cleanName(d.name) || p.name;
    const pl = S.players.find((x) => x.padId === id);
    if (pl) {
      pl.name = p.name;
      if (pl.kite) setNameTag(pl.kite);
    } else if (S.phase === 'lobby') addPlayer('pad:' + id, p.name, id);
    Lobby.render();
    pushPhone(id, true);
  } else if (d.k === 'in') {
    input.remote(id, d, p.name);
  } else if (d.k === 'cmd') {
    command(d.c, S.players.find((x) => x.padId === id));
  }
}
function cleanName(n) {
  return String(n || '').replace(/[<>]/g, '').trim().slice(0, 12);
}

function pushPhone(id, force) {
  const p = phones.get(id);
  if (!p || !p.connected) return;
  const pl = S.players.find((x) => x.padId === id);
  const k = pl && pl.kite;
  const msg = {
    k: 'st',
    phase: S.phase,
    joined: !!pl,
    full: !pl && S.players.length >= MAX_PLAYERS,
    slot: pl ? pl.slot : -1,
    color: pl ? COLORS[pl.slot].main : '#888',
    name: pl ? pl.name : p.name,
    track: COURSES[S.courseIdx].name,
    laps: S.laps,
    count: S.players.length,
    place: k ? k.place : 0,
    stat: k ? phoneStat(k) : '',
    stamina: k ? Math.round(k.stamina * 10) / 10 : 1,
    cd: S.phase === 'countdown' ? Math.ceil(S.countdown) : 0,
  };
  const str = JSON.stringify(msg);
  if (!force && str === p.lastSent) return;
  p.lastSent = str;
  host.send(id, msg);
}
function phoneStat(k) {
  if (k.finished) return 'Im Ziel! Platz ' + k.place;
  return 'Runde ' + lapOf(k) + '/' + S.laps + ' · Ring ' + ringOf(k) + '/' + course.rings + ' · Platz ' + k.place;
}
function pushAllPhones(force) {
  for (const id of phones.keys()) pushPhone(id, force);
}
function buzz(pl, ms) {
  if (pl && pl.padId) host.send(pl.padId, { k: 'buzz', ms });
}

// ---------------------------------------------------------------- Spieler
function freeSlot() {
  for (let i = 0; i < MAX_PLAYERS; i++) if (!S.players.some((p) => p.slot === i)) return i;
  return -1;
}
function addPlayer(dev, name, padId) {
  if (S.players.some((p) => p.dev === dev)) return null;
  const slot = freeSlot();
  if (slot < 0) return null;
  const pl = { slot, dev, name, padId: padId || null, kite: null, gone: false };
  S.players.push(pl);
  S.players.sort((a, b) => a.slot - b.slot);
  SFX.join();
  Lobby.render();
  pushAllPhones();
  return pl;
}
function removePlayer(pl) {
  S.players = S.players.filter((p) => p !== pl);
  Lobby.render();
  if (pl.padId) pushPhone(pl.padId, true);
  pushAllPhones();
}

function command(c, pl) {
  if (c === 'track+' || c === 'track-') {
    if (S.phase !== 'lobby' && S.phase !== 'results') return;
    S.courseIdx = (S.courseIdx + (c === 'track+' ? 1 : COURSES.length - 1)) % COURSES.length;
    localStorage.setItem('flight.course', S.courseIdx);
    loadCourse();
    if (S.phase === 'results') toLobby();
    SFX.tick();
    Lobby.render();
    pushAllPhones();
  } else if (c === 'laps+' || c === 'laps-') {
    if (S.phase !== 'lobby') return;
    S.laps = Math.max(1, Math.min(9, S.laps + (c === 'laps+' ? 1 : -1)));
    localStorage.setItem('flight.laps', S.laps);
    SFX.tick();
    Lobby.render();
    pushAllPhones();
  } else if (c === 'start') {
    if (S.phase === 'lobby' || S.phase === 'results') startRace();
  } else if (c === 'lobby') {
    if (S.phase === 'results') toLobby();
  }
}

// ---------------------------------------------------------------- Ringe
const ringGeo = new THREE.TorusGeometry(1, 0.07, 8, 40);
const discGeo = new THREE.CircleGeometry(1, 40);
function loadCourse() {
  course = COURSES[S.courseIdx];
  for (const r of ringObjs) scene.remove(r.group);
  ringObjs = course.ringList.map((r, i) => {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#5fd8ff', transparent: true, opacity: 0.5, fog: false });
    const torus = new THREE.Mesh(ringGeo, mat);
    const discMat = new THREE.MeshBasicMaterial({ color: '#ffe9a0', transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const disc = new THREE.Mesh(discGeo, discMat);
    group.add(torus, disc);
    if (i === 0) {
      // Start/Ziel: zweiter, weiss-roter Ring
      const t2 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.035, 6, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }));
      group.add(t2);
    }
    group.scale.setScalar(r.r);
    group.position.copy(r.pos);
    group.lookAt(tmpV.copy(r.pos).add(r.dir));
    scene.add(group);
    return { group, mat, discMat, torus, data: r };
  });
  // Leuchtpunkte entlang der Strecke als Orientierung
  if (guide) scene.remove(guide);
  const pts = course.curve.getSpacedPoints(Math.floor(course.length / 22));
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const gm = new THREE.PointsMaterial({ color: '#bff3ff', size: 1.4, map: dotTexture(), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  // nahe Punkte nicht riesig werden lassen
  gm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n gl_PointSize = min(gl_PointSize, 9.0);');
  };
  guide = new THREE.Points(g, gm);
  scene.add(guide);
}

let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

// Ringfarben fuer die Ansicht eines Spielers
function paintRings(k, t) {
  for (let i = 0; i < ringObjs.length; i++) {
    const r = ringObjs[i];
    const next = k ? k.nextRing : -1;
    const after = k ? (k.nextRing + 1) % ringObjs.length : -1;
    if (k && k.finished) {
      r.mat.color.set('#5fd8ff');
      r.mat.opacity = 0.25;
      r.discMat.opacity = 0;
      r.torus.scale.setScalar(1);
    } else if (i === next) {
      r.mat.color.set('#ffcf4a');
      r.mat.opacity = 1;
      r.discMat.opacity = 0.18 + 0.08 * Math.sin(t * 6);
      r.torus.scale.setScalar(1 + 0.04 * Math.sin(t * 6));
    } else if (i === after) {
      r.mat.color.set('#ffffff');
      r.mat.opacity = 0.75;
      r.discMat.opacity = 0.05;
      r.torus.scale.setScalar(1);
    } else {
      r.mat.color.set('#5fd8ff');
      r.mat.opacity = k ? 0.35 : 0.8;
      r.discMat.opacity = k ? 0 : 0.06;
      r.torus.scale.setScalar(1);
    }
  }
}

// ---------------------------------------------------------------- Flieger
function makeNameTag(text, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.font = 'bold 34px system-ui, sans-serif';
  const w = Math.min(250, x.measureText(text).width + 30);
  x.fillStyle = 'rgba(0,0,0,0.45)';
  x.beginPath();
  x.roundRect((256 - w) / 2, 6, w, 50, 14);
  x.fill();
  x.fillStyle = color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, sizeAttenuation: false }));
  s.scale.set(0.16, 0.04, 1);
  return s;
}
function setNameTag(k) {
  if (k.tag) {
    scene.remove(k.tag);
    k.tag.material.map.dispose();
  }
  k.tag = makeNameTag(k.pl.name, COLORS[k.pl.slot].main);
  scene.add(k.tag);
}

const TRAIL_N = 22;
function makeTrail(color) {
  const pos = new Float32Array(TRAIL_N * 2 * 3);
  const col = new Float32Array(TRAIL_N * 2 * 3);
  const idx = [];
  for (let i = 0; i < TRAIL_N - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.frustumCulled = false;
  scene.add(m);
  return { mesh: m, hist: [], color: new THREE.Color(color) };
}
function updateTrail(tr, p, up, strength) {
  tr.hist.unshift([p.x, p.y, p.z, up.x, up.y, up.z]);
  if (tr.hist.length > TRAIL_N) tr.hist.pop();
  const pos = tr.mesh.geometry.attributes.position.array;
  const col = tr.mesh.geometry.attributes.color.array;
  for (let i = 0; i < TRAIL_N; i++) {
    const h = tr.hist[Math.min(i, tr.hist.length - 1)];
    const w = 0.07 * (1 - i / TRAIL_N);
    const f = (1 - i / TRAIL_N) * strength;
    for (let s = 0; s < 2; s++) {
      const o = (i * 2 + s) * 3;
      const sg = s ? w : -w;
      pos[o] = h[0] + h[3] * sg;
      pos[o + 1] = h[1] + h[4] * sg;
      pos[o + 2] = h[2] + h[5] * sg;
      col[o] = (tr.color.r * 0.6 + 0.4) * f;
      col[o + 1] = (tr.color.g * 0.6 + 0.4) * f;
      col[o + 2] = (tr.color.b * 0.6 + 0.4) * f;
    }
  }
  tr.mesh.geometry.attributes.position.needsUpdate = true;
  tr.mesh.geometry.attributes.color.needsUpdate = true;
}

function forwardOf(k, out) {
  const cp = Math.cos(k.pitch);
  return out.set(-Math.sin(k.yaw) * cp, Math.sin(k.pitch), -Math.cos(k.yaw) * cp);
}
function rightOf(k, out) {
  return out.set(Math.cos(k.yaw), 0, -Math.sin(k.yaw));
}

function startRace() {
  if (!S.players.length) {
    Lobby.flash('Erst mitmachen: Handy verbinden, am Gamepad A druecken oder W / Pfeil-hoch.');
    return;
  }
  loadCourse();
  clearKites();
  const r0 = course.ringList[0];
  const yaw0 = Math.atan2(-r0.dir.x, -r0.dir.z);
  const right = new THREE.Vector3(Math.cos(yaw0), 0, -Math.sin(yaw0));
  const back = new THREE.Vector3(r0.dir.x, 0, r0.dir.z).normalize();
  S.kites = S.players.map((pl, i) => {
    const off = [-1, 1, -3, 3][i] * 6;
    const start = r0.pos.clone().addScaledVector(back, -70 - (i >> 1) * 12).addScaledVector(right, off);
    start.y += (i % 2) * 2;
    const mesh = makeGlider(COLORS[pl.slot].main);
    scene.add(mesh);
    const k = {
      pl,
      pos: start.clone(),
      prev: start.clone(),
      start: start.clone(),
      yaw: yaw0,
      pitch: 0,
      roll: 0,
      speed: 0,
      stamina: 1,
      flap: 0,
      brake: 0,
      nextRing: 0,
      passed: 0,
      finished: false,
      finishTime: 0,
      lapStart: 0,
      best: Infinity,
      place: i + 1,
      mesh,
      trails: [makeTrail(COLORS[pl.slot].main), makeTrail(COLORS[pl.slot].main)],
      cam: new THREE.PerspectiveCamera(70, 1, 0.5, 9000),
      camPos: null,
      msg: '',
      msgT: 0,
      resetCd: 0,
      hitCd: 0,
      outside: 0,
      lastRing: null,
      ringFlash: 0,
    };
    setNameTag(k);
    pl.kite = k;
    return k;
  });
  S.time = 0;
  S.finishOrder = [];
  S.endTimer = 0;
  S.countdown = 3.999;
  S.lastCd = 4;
  S.phase = 'countdown';
  Lobby.show(false);
  Results.hide();
  pushAllPhones(true);
}
function clearKites() {
  for (const k of S.kites) {
    scene.remove(k.mesh, k.tag, k.trails[0].mesh, k.trails[1].mesh);
    k.trails.forEach((t) => t.mesh.geometry.dispose());
  }
  S.kites = [];
}
function toLobby() {
  S.phase = 'lobby';
  clearKites();
  for (const p of S.players) p.kite = null;
  S.players = S.players.filter((p) => !p.gone);
  for (const [id, ph] of phones) if (ph.connected && !S.players.some((p) => p.padId === id)) addPlayer('pad:' + id, ph.name, id);
  Lobby.show(true);
  Results.hide();
  Lobby.render();
  pushAllPhones(true);
}

function lapOf(k) {
  if (k.passed === 0) return 1;
  return Math.min(S.laps, Math.floor((k.passed - 1) / course.rings) + 1);
}
function ringOf(k) {
  if (k.passed === 0) return 0;
  return ((k.passed - 1) % course.rings) + 1;
}

// Eingaben eines Spielers in Flug-Befehle uebersetzen
function controls(pl) {
  const st = input.state(pl.dev);
  const kind = pl.dev.startsWith('pad:') ? 'phone' : pl.dev.startsWith('gp') ? 'gamepad' : 'keyboard';
  let climb = -st.y;
  if (kind !== 'phone' && S.invert) climb = -climb;
  let flap, brake;
  if (kind === 'keyboard') {
    flap = st.c;
    brake = 0;
  } else if (kind === 'gamepad') {
    flap = Math.max(st.a, st.c);
    brake = st.b;
  } else {
    flap = st.a;
    brake = st.b;
  }
  return { x: st.x, climb, flap: flap > 0.5, brake: brake > 0.5 ? 1 : 0, reset: input.pressed(pl.dev, 'd') };
}

function flyKite(k, dt) {
  const c = controls(k.pl);
  const racing = S.phase === 'race' && !k.finished;
  if (k.finished) {
    // Nach dem Ziel: sanft weiterkreisen
    c.x = 0.35;
    c.climb = k.pos.y < 120 ? 0.3 : 0;
    c.flap = false;
    c.brake = 0;
  }
  k.resetCd -= dt;
  k.hitCd -= dt;
  k.msgT -= dt;
  k.ringFlash -= dt;
  if (c.reset && racing && k.resetCd <= 0) {
    const r = k.lastRing || { pos: k.start, dir: course.ringList[0].dir };
    k.pos.copy(r.pos).addScaledVector(r.dir, k.lastRing ? 15 : 0);
    k.yaw = Math.atan2(-r.dir.x, -r.dir.z);
    k.pitch = 0;
    k.roll = 0;
    k.speed = 48;
    k.resetCd = 3;
    k.prev.copy(k.pos);
    say(k, 'Zurueck am letzten Ring');
  }

  // Lage: Neigen = Kurve, Stick hoch/runter = steigen/sinken
  const targetRoll = -c.x * MAX_BANK;
  k.roll += (targetRoll - k.roll) * Math.min(1, dt * 4);
  let targetPitch = c.climb > 0 ? c.climb * MAX_CLIMB : c.climb * MAX_DIVE;
  if (k.speed < 22) targetPitch = Math.min(targetPitch, -(22 - k.speed) * 0.07); // Stroemungsabriss: Nase faellt
  if (k.pos.y > 620) targetPitch = Math.min(targetPitch, -0.2);
  k.pitch += (targetPitch - k.pitch) * Math.min(1, dt * 3);
  k.yaw += TURN * Math.sin(k.roll) * dt;

  // Zurueck ins Spielfeld lenken
  const distC = Math.hypot(k.pos.x, k.pos.z);
  if (distC > 2000) {
    const want = Math.atan2(k.pos.x, k.pos.z); // Richtung zur Mitte
    let d = want - k.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    k.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 1.2);
    if (k.msgT < 0.2) say(k, 'Zurueck zur Strecke!');
  }

  // Tempo: Sturzflug beschleunigt, Steigen bremst
  const flapping = c.flap && k.stamina > 0.02 && S.phase !== 'countdown';
  k.flap = flapping ? 1 : 0;
  k.brake = c.brake;
  let acc = -G * Math.sin(k.pitch) - DRAG * k.speed * k.speed * (1 + c.brake * 3) + THRUST;
  if (flapping) {
    acc += FLAP;
    k.stamina = Math.max(0, k.stamina - dt / 2.6);
  } else k.stamina = Math.min(1, k.stamina + dt / 7);
  k.speed = Math.max(MIN_V, Math.min(MAX_V, k.speed + acc * dt));
  if (flapping && k.speed < 36) k.pitch += dt * 0.6; // Flattern hebt auch etwas an

  k.prev.copy(k.pos);
  const f = forwardOf(k, tmpV);
  k.pos.addScaledVector(f, k.speed * dt);

  // Boden und Wasser
  const ground = world.groundHeight(k.pos.x, k.pos.z);
  const floor = Math.max(ground, 0) + 1.3;
  if (k.pos.y < floor) {
    k.pos.y = floor;
    if (k.hitCd <= 0) {
      k.speed *= 0.55;
      say(k, ground < 0 ? 'Platsch!' : 'Autsch!');
      SFX.bump();
      buzz(k.pl, 200);
      k.hitCd = 0.6;
    }
    k.pitch = Math.max(k.pitch, 0.45);
  }
  // Schwebende Felsen
  for (const fl of world.floaters) {
    const dx = k.pos.x - fl.x, dz = k.pos.z - fl.z;
    const d = Math.hypot(dx, dz);
    if (d < fl.r && k.pos.y < fl.y + 2.5 && k.pos.y > fl.y - fl.r * 1.6 * (1 - d / fl.r)) {
      if (k.pos.y > fl.y - 3) {
        k.pos.y = fl.y + 2.5;
        k.pitch = Math.max(k.pitch, 0.4);
      } else {
        k.pos.x = fl.x + (dx / d) * (fl.r + 1);
        k.pos.z = fl.z + (dz / d) * (fl.r + 1);
      }
      if (k.hitCd <= 0) {
        k.speed *= 0.6;
        say(k, 'Autsch!');
        SFX.bump();
        buzz(k.pl, 200);
        k.hitCd = 0.6;
      }
    }
  }

  if (racing) checkRing(k);
}

function checkRing(k) {
  const r = course.ringList[k.nextRing];
  const d0 = tmpV2.copy(k.prev).sub(r.pos).dot(r.dir);
  const d1 = tmpV3.copy(k.pos).sub(r.pos).dot(r.dir);
  if (!(d0 < 0 && d1 >= 0)) return;
  const t = d0 / (d0 - d1);
  const hit = tmpV2.copy(k.prev).lerp(k.pos, t);
  if (hit.distanceTo(r.pos) > r.r + 1.5) return;
  // Ring geschafft
  k.passed++;
  k.lastRing = r;
  k.nextRing = (k.nextRing + 1) % course.rings;
  k.speed = Math.min(MAX_V, k.speed + course.boost);
  k.stamina = Math.min(1, k.stamina + 0.3);
  k.ringFlash = 0.5;
  buzz(k.pl, 40);
  if (k.passed === 1) {
    k.lapStart = S.time;
    SFX.item();
    return;
  }
  if ((k.passed - 1) % course.rings === 0) {
    const lapTime = S.time - k.lapStart;
    k.best = Math.min(k.best, lapTime);
    k.lapStart = S.time;
    if (k.passed - 1 >= S.laps * course.rings) {
      k.finished = true;
      k.finishTime = S.time;
      S.finishOrder.push(k);
      say(k, S.finishOrder.length === 1 ? 'Gewonnen!' : 'Im Ziel! Platz ' + S.finishOrder.length, 5);
      SFX.finish();
      buzz(k.pl, 400);
      if (S.finishOrder.length === 1 && S.kites.length > 1) S.endTimer = 45;
    } else {
      say(k, lapOf(k) === S.laps ? 'Letzte Runde!' : 'Runde ' + lapOf(k), 2);
      SFX.lap();
    }
  } else SFX.item();
}

function say(k, text, t) {
  k.msg = text;
  k.msgT = t || 1.6;
}

function updatePlaces() {
  const sorted = [...S.kites].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished) return a.finishTime - b.finishTime;
    if (a.passed !== b.passed) return b.passed - a.passed;
    return a.pos.distanceTo(course.ringList[a.nextRing].pos) - b.pos.distanceTo(course.ringList[b.nextRing].pos);
  });
  sorted.forEach((k, i) => (k.place = i + 1));
}

// ---------------------------------------------------------------- Spielablauf
let netTimer = 0;
function step(dt) {
  input.update();
  handleMenuInput();
  if (S.phase === 'countdown') {
    S.countdown -= dt;
    const c = Math.ceil(S.countdown);
    if (c !== S.lastCd && c > 0) {
      SFX.beep();
      S.lastCd = c;
      pushAllPhones();
    }
    for (const k of S.kites) {
      // Schweben am Start
      k.pos.y = k.start.y + Math.sin(performance.now() / 400 + k.pl.slot) * 0.4;
      const c2 = controls(k.pl);
      k.roll += (-c2.x * 0.4 - k.roll) * dt * 4;
    }
    if (S.countdown <= 0) {
      S.phase = 'race';
      SFX.go();
      for (const k of S.kites) {
        k.speed = 48;
        k.prev.copy(k.pos);
      }
      pushAllPhones(true);
    }
  } else if (S.phase === 'race') {
    S.time += dt;
    for (const k of S.kites) flyKite(k, dt);
    updatePlaces();
    const done = S.kites.every((k) => k.finished);
    if (S.endTimer > 0) {
      S.endTimer -= dt;
      if (S.endTimer <= 0) finishRace();
    }
    if (done && !S.doneDelay) S.doneDelay = 3;
    if (S.doneDelay) {
      S.doneDelay -= dt;
      if (S.doneDelay <= 0) finishRace();
    }
  } else if (S.phase === 'results') {
    for (const k of S.kites) flyKite(k, dt);
  }
  netTimer -= dt;
  if (netTimer <= 0) {
    netTimer = 0.25;
    pushAllPhones();
  }
}

function finishRace() {
  S.doneDelay = 0;
  S.endTimer = 0;
  updatePlaces();
  for (const k of S.kites) k.finished = true;
  S.phase = 'results';
  Results.show();
  pushAllPhones(true);
}

function handleMenuInput() {
  const notPhone = (d) => d.kind !== 'phone';
  if (S.phase === 'lobby') {
    const key = input.anyPressed('a', notPhone);
    if (key && !S.players.some((p) => p.dev === key)) {
      const d = input.devices.get(key);
      addPlayer(key, d.kind === 'gamepad' ? 'Gamepad ' + (Number(key.slice(2)) + 1) : key === 'kb1' ? 'WASD' : 'Pfeile', null);
    }
    for (const b of ['start', 'd']) {
      const k2 = input.anyPressed(b, notPhone);
      if (k2 && S.players.some((p) => p.dev === k2)) startRace();
    }
    if (input.keys.has('Space') && !S._space) {
      S._space = true;
      if (S.players.length) startRace();
    }
  } else if (S.phase === 'results') {
    const k2 = input.anyPressed('start', notPhone);
    if (k2) startRace();
  }
  if (!input.keys.has('Space')) S._space = false;
}

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && (S.phase === 'race' || S.phase === 'countdown')) {
    if (S.escArmed > performance.now()) toLobby();
    else {
      S.escArmed = performance.now() + 2000;
      Lobby.flash('Nochmal Esc druecken zum Abbrechen');
    }
  }
  if (e.code === 'KeyF' && S.phase === 'lobby') toggleFullscreen();
});
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

// ---------------------------------------------------------------- Kamera & Darstellung
let W = 0, H = 0, dpr = 1;
function resize() {
  const n = Math.max(1, S.kites.length);
  dpr = Math.min(devicePixelRatio || 1, n > 1 ? 1.25 : 1.75);
  W = innerWidth;
  H = innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  hud.width = Math.round(W * devicePixelRatio);
  hud.height = Math.round(H * devicePixelRatio);
}
addEventListener('resize', resize);
resize();

function viewports(n) {
  if (n <= 1) return [[0, 0, W, H]];
  if (n === 2) return [[0, 0, W / 2, H], [W / 2, 0, W / 2, H]];
  return [[0, 0, W / 2, H / 2], [W / 2, 0, W / 2, H / 2], [0, H / 2, W / 2, H / 2], [W / 2, H / 2, W / 2, H / 2]];
}

function updateCamera(k, dt, aspect) {
  const f = forwardOf(k, tmpV);
  const desired = tmpV2.copy(k.pos).addScaledVector(f, -9).addScaledVector(UP, 3.6);
  if (!k.camPos) k.camPos = desired.clone();
  k.camPos.lerp(desired, 1 - Math.exp(-dt * 7));
  const gh = Math.max(world.groundHeight(k.camPos.x, k.camPos.z), 0) + 2;
  if (k.camPos.y < gh) k.camPos.y = gh;
  const cam = k.cam;
  cam.position.copy(k.camPos);
  const right = rightOf(k, tmpV3);
  const a = k.roll * 0.45;
  cam.up.set(0, Math.cos(a), 0).addScaledVector(right, -Math.sin(a)).normalize();
  cam.lookAt(tmpV2.copy(k.pos).addScaledVector(f, 10).addScaledVector(UP, 0.6));
  const fov = 68 + Math.min(1, Math.max(0, (k.speed - 35) / 80)) * 22;
  cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
}

// Wind-Streifen um die Kamera (Tempogefuehl)
const WIND_N = 260;
const windBase = new Float32Array(WIND_N * 3).map(() => Math.random() * 80);
const windGeo = new THREE.BufferGeometry();
windGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WIND_N * 3), 3));
const windMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0, depthWrite: false, fog: false });
const wind = new THREE.Points(windGeo, windMat);
wind.frustumCulled = false;
windMat.map = dotTexture();
windMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n gl_PointSize = min(gl_PointSize, 4.0);');
};
scene.add(wind);
function placeWind(cam, speed) {
  const arr = windGeo.attributes.position.array;
  const p = cam.position;
  for (let i = 0; i < WIND_N * 3; i += 3) {
    arr[i] = p.x + (((windBase[i] - p.x) % 80) + 80) % 80 - 40;
    arr[i + 1] = p.y + (((windBase[i + 1] - p.y) % 80) + 80) % 80 - 40;
    arr[i + 2] = p.z + (((windBase[i + 2] - p.z) % 80) + 80) % 80 - 40;
  }
  windGeo.attributes.position.needsUpdate = true;
  windMat.opacity = Math.min(0.8, Math.max(0, (speed - 40) / 60));
}

// Lobby-Kamera: langsamer Rundflug ueber die Strecke
const lobbyCam = new THREE.PerspectiveCamera(60, 1, 1, 9000);
function updateLobbyCam(t) {
  const u = (t * 0.012) % 1;
  const p = course.curve.getPointAt(u);
  const ahead = course.curve.getPointAt((u + 0.04) % 1);
  lobbyCam.position.set(p.x * 1.15, p.y + 90, p.z * 1.15);
  lobbyCam.lookAt(ahead.x, ahead.y - 20, ahead.z);
  lobbyCam.aspect = W / H;
  lobbyCam.updateProjectionMatrix();
}

let last = performance.now();
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < 6) {
    step(DT);
    acc -= DT;
    steps++;
  }
  if (steps >= 6) acc = 0;
  render(dt, now / 1000);
}

function render(dt, t) {
  for (const fl of world.floaters) fl.mesh.position.y = fl.y + Math.sin(t * 0.5 + fl.phase) * 1.5;
  const kites = S.kites;
  // Figuren und Spuren
  for (const k of kites) {
    k.mesh.position.copy(k.pos);
    k.mesh.rotation.set(k.pitch, k.yaw, k.roll, 'YXZ');
    animateGlider(k.mesh, k.flap, k.brake, k.speed, dt);
    k.mesh.updateMatrixWorld();
    const up = tmpV.set(0, 1, 0).applyQuaternion(k.mesh.quaternion);
    const strength = Math.min(1, Math.max(0, (k.speed - 45) / 50)) * 0.6;
    updateTrail(k.trails[0], k.mesh.localToWorld(tmpV2.set(-3.3, 0.45, -0.15)), up, strength);
    updateTrail(k.trails[1], k.mesh.localToWorld(tmpV2.set(3.3, 0.45, -0.15)), up, strength);
    k.tag.position.copy(k.pos).add(tmpV2.set(0, 2.6, 0));
  }
  renderer.setScissorTest(true);
  hctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  hctx.clearRect(0, 0, W, H);
  if (!kites.length || S.phase === 'lobby') {
    updateLobbyCam(t);
    paintRings(null, t);
    windMat.opacity = 0;
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.render(scene, lobbyCam);
    return;
  }
  const vps = viewports(kites.length);
  kites.forEach((k, i) => {
    const [x, y, w, h] = vps[i];
    updateCamera(k, dt, w / h);
    paintRings(k, t);
    placeWind(k.cam, k.speed);
    for (const o of kites) {
      o.tag.visible = o !== k;
      o.trails[0].mesh.visible = o.trails[1].mesh.visible = o !== k && S.phase !== 'countdown';
    }
    // WebGL zaehlt von unten
    renderer.setViewport(x, H - y - h, w, h);
    renderer.setScissor(x, H - y - h, w, h);
    renderer.render(scene, k.cam);
    drawHud(k, x, y, w, h, t);
    const mr = Math.max(42, Math.min(80, Math.min(w, h) * 0.13));
    drawMinimap(x + w - mr - 14, y + h - mr - 14, mr);
  });
  if (kites.length > 1) {
    hctx.fillStyle = '#0d141c';
    hctx.fillRect(W / 2 - 2, 0, 4, H);
    if (kites.length > 2) hctx.fillRect(0, H / 2 - 2, W, 4);
  }
  Audio.update(kites);
}

// ---------------------------------------------------------------- HUD
function fmtTime(s) {
  if (!isFinite(s)) return '-';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(2);
}
function drawHud(k, x, y, w, h, t) {
  const c = hctx;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const s = Math.max(0.65, Math.min(1.2, Math.min(w, h) / 600));
  const col = COLORS[k.pl.slot].main;
  // Links oben: Name, Runde, Ring
  c.fillStyle = 'rgba(10,20,30,0.55)';
  c.beginPath();
  c.roundRect(x + 12 * s, y + 12 * s, 230 * s, 86 * s, 12 * s);
  c.fill();
  c.fillStyle = col;
  c.fillRect(x + 12 * s, y + 12 * s, 6 * s, 86 * s);
  c.fillStyle = '#fff';
  c.font = `700 ${20 * s}px system-ui, sans-serif`;
  c.textBaseline = 'top';
  c.fillText(k.pl.name, x + 28 * s, y + 20 * s);
  c.font = `600 ${16 * s}px system-ui, sans-serif`;
  c.fillStyle = '#d6e2ee';
  c.fillText('Runde ' + lapOf(k) + '/' + S.laps + '   Ring ' + ringOf(k) + '/' + course.rings, x + 28 * s, y + 48 * s);
  c.fillText(fmtTime(k.finished ? k.finishTime : S.time), x + 28 * s, y + 72 * s);
  // Rechts oben: Platz
  if (S.kites.length > 1) {
    c.textAlign = 'right';
    c.font = `900 ${54 * s}px system-ui, sans-serif`;
    c.fillStyle = col;
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 5 * s;
    c.strokeText(k.place + '.', x + w - 18 * s, y + 12 * s);
    c.fillText(k.place + '.', x + w - 18 * s, y + 12 * s);
    c.textAlign = 'left';
  }
  // Unten: Tempo, Hoehe, Kraft fuers Flattern
  const bx = x + 16 * s, by = y + h - 70 * s;
  c.fillStyle = 'rgba(10,20,30,0.55)';
  c.beginPath();
  c.roundRect(bx - 4 * s, by - 6 * s, 220 * s, 62 * s, 12 * s);
  c.fill();
  c.fillStyle = '#fff';
  c.font = `800 ${26 * s}px system-ui, sans-serif`;
  c.fillText(Math.round(k.speed * 3.6) + ' km/h', bx + 6 * s, by);
  c.font = `600 ${14 * s}px system-ui, sans-serif`;
  c.fillStyle = '#c4d2df';
  c.fillText(Math.round(k.pos.y) + ' m hoch', bx + 136 * s, by + 8 * s);
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.fillRect(bx + 6 * s, by + 36 * s, 196 * s, 10 * s);
  c.fillStyle = k.stamina > 0.25 ? '#7fe3ff' : '#ff9b6b';
  c.fillRect(bx + 6 * s, by + 36 * s, 196 * s * k.stamina, 10 * s);

  // Pfeil oder Entfernung zum naechsten Ring
  if (!k.finished && S.phase !== 'results') {
    const r = course.ringList[k.nextRing];
    const p = tmpV.copy(r.pos).project(k.cam);
    const behind = p.z > 1;
    const sx = x + (p.x * 0.5 + 0.5) * w, sy = y + (-p.y * 0.5 + 0.5) * h;
    const dist = Math.round(k.pos.distanceTo(r.pos));
    if (!behind && sx > x + 30 && sx < x + w - 30 && sy > y + 30 && sy < y + h - 30) {
      c.textAlign = 'center';
      c.font = `700 ${15 * s}px system-ui, sans-serif`;
      c.fillStyle = 'rgba(255,207,74,0.95)';
      if (dist > 40) c.fillText(dist + ' m', sx, sy - 24 * s - Math.min(60, 4000 / Math.max(dist, 1)) * s);
      c.textAlign = 'left';
    } else {
      let dx = p.x, dy = -p.y;
      if (behind) {
        dx = -dx;
        dy = -dy;
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) dy = 1;
      }
      const ang = Math.atan2(dy * h, dx * w);
      const cx = x + w / 2, cy = y + h / 2;
      const rx = w / 2 - 50 * s, ry = h / 2 - 50 * s;
      const kx = Math.cos(ang), ky = Math.sin(ang);
      const sc = 1 / Math.max(Math.abs(kx) / rx, Math.abs(ky) / ry);
      const ax = cx + kx * sc, ay = cy + ky * sc;
      c.save();
      c.translate(ax, ay);
      c.rotate(ang);
      c.fillStyle = '#ffcf4a';
      c.strokeStyle = 'rgba(0,0,0,0.5)';
      c.lineWidth = 3;
      const pulse = 1 + 0.12 * Math.sin(t * 8);
      c.scale(s * pulse, s * pulse);
      c.beginPath();
      c.moveTo(26, 0);
      c.lineTo(-14, -20);
      c.lineTo(-6, 0);
      c.lineTo(-14, 20);
      c.closePath();
      c.stroke();
      c.fill();
      c.restore();
    }
  }

  // Meldungen in der Mitte
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (S.phase === 'countdown') {
    const n = Math.ceil(S.countdown);
    c.font = `900 ${120 * s}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 8 * s;
    c.strokeText(n, x + w / 2, y + h * 0.4);
    c.fillText(n, x + w / 2, y + h * 0.4);
    c.font = `700 ${20 * s}px system-ui, sans-serif`;
    c.fillText('Durch den goldenen Ring fliegen!', x + w / 2, y + h * 0.4 + 90 * s);
  } else if (S.phase === 'race' && S.time < 1.2) {
    c.font = `900 ${90 * s}px system-ui, sans-serif`;
    c.fillStyle = '#ffcf4a';
    c.fillText('LOS!', x + w / 2, y + h * 0.4);
  }
  if (k.msgT > 0 && k.msg) {
    c.globalAlpha = Math.min(1, k.msgT * 2);
    c.font = `800 ${36 * s}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 6 * s;
    c.strokeText(k.msg, x + w / 2, y + h * 0.28);
    c.fillText(k.msg, x + w / 2, y + h * 0.28);
    c.globalAlpha = 1;
  }
  if (k.ringFlash > 0) {
    c.globalAlpha = k.ringFlash * 2 > 1 ? 1 : k.ringFlash * 2;
    c.font = `800 ${22 * s}px system-ui, sans-serif`;
    c.fillStyle = '#ffcf4a';
    c.fillText('+ Schwung', x + w / 2, y + h * 0.62);
    c.globalAlpha = 1;
  }
  if (S.endTimer > 0 && !k.finished) {
    c.font = `700 ${20 * s}px system-ui, sans-serif`;
    c.fillStyle = '#ffb74d';
    c.fillText('Noch ' + Math.ceil(S.endTimer) + ' s', x + w / 2, y + 30 * s);
  }
  c.restore();
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function drawMinimap(cx, cy, r) {
  const c = hctx;
  const scale = r / 1050;
  c.save();
  c.fillStyle = 'rgba(10,20,30,0.6)';
  c.beginPath();
  c.arc(cx, cy, r + 8, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(191,243,255,0.7)';
  c.lineWidth = 2;
  c.beginPath();
  course.path.forEach((p, i) => (i ? c.lineTo(cx + p.x * scale, cy + p.z * scale) : c.moveTo(cx + p.x * scale, cy + p.z * scale)));
  c.closePath();
  c.stroke();
  const r0 = course.ringList[0].pos;
  c.fillStyle = '#fff';
  c.fillRect(cx + r0.x * scale - 3, cy + r0.z * scale - 3, 6, 6);
  for (const k of S.kites) {
    c.fillStyle = COLORS[k.pl.slot].main;
    c.strokeStyle = '#000';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(cx + Math.max(-1.1 * r, Math.min(1.1 * r, k.pos.x * scale)), cy + Math.max(-1.1 * r, Math.min(1.1 * r, k.pos.z * scale)), 5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  c.restore();
}

// ---------------------------------------------------------------- Wind-Geraeusch
const Audio = {
  ctx: null,
  update(kites) {
    if (SFX.muted) {
      if (this.gain) this.gain.gain.value = 0;
      return;
    }
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !this.unlocked) return;
      const c = (this.ctx = new AC());
      const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
        d[i] = last * 6;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      this.filter = c.createBiquadFilter();
      this.filter.type = 'bandpass';
      this.filter.Q.value = 0.8;
      this.gain = c.createGain();
      this.gain.gain.value = 0;
      src.connect(this.filter).connect(this.gain).connect(c.destination);
      src.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    let v = 0;
    for (const k of kites) v = Math.max(v, k.speed);
    if (S.phase === 'countdown') v = 0;
    const t = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(Math.min(0.5, Math.max(0.03, (v - 15) / 140)), t, 0.2);
    this.filter.frequency.setTargetAtTime(300 + v * 14, t, 0.2);
  },
};
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => (Audio.unlocked = true)));

// ---------------------------------------------------------------- Lobby & Ergebnis
const Lobby = {
  el: document.getElementById('lobby'),
  netStatus: '',
  setStatus(s, detail) {
    this.netStatus = s;
    const el = document.getElementById('net-status');
    if (s === 'ready') el.textContent = '';
    else if (s === 'connecting') el.textContent = 'Verbinde...';
    else if (s === 'offline') el.textContent = detail || 'Keine Verbindung. Ist der Laptop online?';
    else el.textContent = detail || '';
    this.updateJoin();
  },
  updateJoin() {
    const ready = !!host.room && host.mode && this.netStatus === 'ready';
    const url = host.padUrl();
    document.getElementById('join-url').textContent = ready ? url.replace(/^https?:\/\//, '') : '...';
    document.getElementById('room-code').textContent = host.room || '....';
    if (ready) {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      document.getElementById('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } else document.getElementById('qr').innerHTML = '';
  },
  show(on) {
    this.el.hidden = !on;
    resize();
  },
  flash(msg) {
    const f = document.getElementById('flash');
    f.textContent = msg;
    f.classList.add('on');
    clearTimeout(this._ft);
    this._ft = setTimeout(() => f.classList.remove('on'), 3500);
  },
  render() {
    const slots = document.getElementById('slots');
    slots.innerHTML = '';
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const pl = S.players.find((p) => p.slot === i);
      const div = document.createElement('div');
      div.className = 'slot' + (pl ? ' taken' : '');
      div.style.setProperty('--c', COLORS[i].main);
      if (pl) {
        const kind = pl.dev.startsWith('pad:') ? 'Handy' : pl.dev.startsWith('gp') ? 'Gamepad' : 'Tastatur';
        div.innerHTML = `<div class="wing-icon"></div><div><b></b><small>${kind}${pl.gone ? ' (getrennt)' : ''}</small></div>`;
        div.querySelector('b').textContent = pl.name;
      } else div.innerHTML = `<div class="wing-icon empty"></div><div><b>Frei</b><small>Spieler ${i + 1}</small></div>`;
      slots.appendChild(div);
    }
    const box = document.getElementById('courses');
    if (!box.children.length) {
      COURSES.forEach((co, i) => {
        const b = document.createElement('button');
        b.className = 'course';
        b.innerHTML = `<canvas width="320" height="150"></canvas><b>${co.name}</b><small>${co.sub} · ${co.rings} Ringe</small><span class="diff">${'★'.repeat(co.diff)}</span>`;
        drawPreview(b.querySelector('canvas'), co);
        b.onclick = () => {
          S.courseIdx = i;
          localStorage.setItem('flight.course', i);
          loadCourse();
          SFX.tick();
          this.render();
          pushAllPhones();
        };
        box.appendChild(b);
      });
    }
    [...box.children].forEach((b, i) => b.classList.toggle('sel', i === S.courseIdx));
    document.getElementById('laps').textContent = S.laps;
    const inv = document.getElementById('invert');
    inv.textContent = S.invert ? 'Hoch = sinken' : 'Hoch = steigen';
    document.getElementById('mute').textContent = SFX.muted ? 'Ton aus' : 'Ton an';
  },
};
function drawPreview(cv, co) {
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, cv.height);
  g.addColorStop(0, '#4f8fd6');
  g.addColorStop(1, '#2a6aa0');
  c.fillStyle = g;
  c.fillRect(0, 0, cv.width, cv.height);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
  for (const p of co.path) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
    maxY = Math.max(maxY, p.y);
  }
  const sc = Math.min((cv.width - 30) / (maxX - minX), (cv.height - 24) / (maxZ - minZ));
  const ox = cv.width / 2 - ((minX + maxX) / 2) * sc, oz = cv.height / 2 - ((minZ + maxZ) / 2) * sc;
  // Inseln grob andeuten
  c.fillStyle = 'rgba(120,200,110,0.55)';
  for (let x = minX - 200; x < maxX + 200; x += 40)
    for (let z = minZ - 200; z < maxZ + 200; z += 40) if (world.groundHeight(x, z) > 2) c.fillRect(ox + x * sc - 2, oz + z * sc - 2, 40 * sc + 1, 40 * sc + 1);
  c.lineWidth = 3;
  for (let i = 0; i < co.path.length; i++) {
    const a = co.path[i], b = co.path[(i + 1) % co.path.length];
    const h = a.y / Math.max(1, maxY);
    c.strokeStyle = `hsl(${200 - h * 160}, 90%, ${60 + h * 15}%)`;
    c.beginPath();
    c.moveTo(ox + a.x * sc, oz + a.z * sc);
    c.lineTo(ox + b.x * sc, oz + b.z * sc);
    c.stroke();
  }
  for (const r of co.ringList) {
    c.fillStyle = '#ffcf4a';
    c.beginPath();
    c.arc(ox + r.pos.x * sc, oz + r.pos.z * sc, 3, 0, Math.PI * 2);
    c.fill();
  }
}

document.getElementById('start').onclick = () => startRace();
document.getElementById('laps-minus').onclick = () => command('laps-');
document.getElementById('laps-plus').onclick = () => command('laps+');
document.getElementById('fullscreen').onclick = toggleFullscreen;
document.getElementById('mute').onclick = () => {
  SFX.toggleMute();
  Lobby.render();
};
document.getElementById('invert').onclick = () => {
  S.invert = !S.invert;
  localStorage.setItem('flight.invert', S.invert ? '1' : '0');
  Lobby.render();
};

const Results = {
  el: document.getElementById('results'),
  show() {
    const rows = [...S.kites].sort((a, b) => a.place - b.place);
    const tb = this.el.querySelector('tbody');
    tb.innerHTML = '';
    for (const k of rows) {
      const tr = document.createElement('tr');
      tr.style.setProperty('--c', COLORS[k.pl.slot].main);
      const done = S.finishOrder.includes(k);
      tr.innerHTML = `<td>${k.place}.</td><td class="nm"></td><td>${done ? fmtTime(k.finishTime) : 'nicht im Ziel'}</td><td>${fmtTime(k.best)}</td>`;
      tr.querySelector('.nm').textContent = k.pl.name;
      tb.appendChild(tr);
    }
    this.el.hidden = false;
  },
  hide() {
    this.el.hidden = true;
  },
};
document.getElementById('again').onclick = () => startRace();
document.getElementById('to-lobby').onclick = () => toLobby();

// ---------------------------------------------------------------- Los
loadCourse();
Lobby.render();
Lobby.updateJoin();
requestAnimationFrame(frame);
window.__flight = { S, COURSES, world, startRace, addPlayer, input, step, DT };
