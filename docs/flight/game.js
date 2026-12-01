// Wolkenflieger: Host (grosser Bildschirm). Flugphysik, Ringe, Splitscreen, Lobby.
import * as THREE from './three.module.min.js';
import { buildWorld, COURSES } from './world.js';
import { makeGlider, animateGlider } from './glider.js';
import { layoutWinds, applyWinds, buildWinds } from './winds.js';
import { createComic } from './comic.js';
import { buildGate } from './gates.js';
import { createMusic } from './music.js';
const music = createMusic();
let musicOn = localStorage.getItem('flight.music') !== '0';
let musicVolKey = '';
for (const co of COURSES) layoutWinds(co);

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
const comic = createComic();
if (new URLSearchParams(location.search).get('comic') === '0') comic.on = false;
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
  mode: localStorage.getItem('flight.mode') === 'gp' ? 'gp' : 'race',
  help: localStorage.getItem('flight.help') !== '0', // Ring-Hilfe fuer Anfaenger
  gp: null,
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
    Lobby.render();
    pushAllPhones(true);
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
    pushAllPhones();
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
  } else if (d.k === 'paint') {
    // eigene Bemalung der Fluegel (kleines PNG)
    if (typeof d.img !== 'string' || !d.img.startsWith('data:image/png;base64,') || d.img.length > 80000) return;
    const img = new Image();
    img.onload = () => {
      p.paintImg = img;
      p.paintUrl = d.img;
      Lobby.render();
    };
    img.src = d.img;
  } else if (d.k === 'cmd') {
    // Nur das Chef-Handy (erstes verbundenes) darf Strecke, Runden und Start waehlen
    if (id !== leaderPadId()) return;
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
    track: trackLabel(),
    mode: S.mode === 'gp' ? 'Grand Prix' : 'Einzelrennen',
    help: S.help ? 'Ring-Hilfe: an' : 'Ring-Hilfe: aus',
    gp: S.gp && S.phase === 'results' && pl ? 'Grand Prix: Platz ' + (gpStandings().indexOf(pl) + 1) + ' · ' + (pl.gpPts || 0) + ' Punkte' : '',
    again: S.gp && !S.gp.done ? 'Naechstes Rennen' : 'Nochmal',
    laps: S.laps,
    count: S.players.length,
    place: k ? k.place : 0,
    stat: k ? phoneStat(k) : '',
    stamina: k ? Math.round(k.stamina * 10) / 10 : 1,
    leader: id === leaderPadId(),
    leaderName: leaderName(),
    item: k && k.item ? ITEMS[k.item].icon : '',
    itemName: k && k.item ? ITEMS[k.item].name : '',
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
let joinCounter = 0;
// Wer am Handy Strecke und Modus waehlen darf: das zuerst verbundene Handy (der Laptop darf immer)
function leaderPadId() {
  let best = null;
  for (const p of S.players) if (p.padId && !p.gone && (!best || p.joinN < best.joinN)) best = p;
  return best ? best.padId : null;
}
function leaderName() {
  const id = leaderPadId();
  const pl = id && S.players.find((p) => p.padId === id);
  return pl ? pl.name : '';
}
function freeSlot() {
  for (let i = 0; i < MAX_PLAYERS; i++) if (!S.players.some((p) => p.slot === i)) return i;
  return -1;
}
function addPlayer(dev, name, padId) {
  if (S.players.some((p) => p.dev === dev)) return null;
  const slot = freeSlot();
  if (slot < 0) return null;
  const pl = { slot, dev, name, padId: padId || null, kite: null, gone: false, joinN: ++joinCounter };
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

// ---------------------------------------------------------------- Grand Prix
const CUPS = [
  { name: 'Himmels-Cup', ids: ['insel', 'kueste', 'gipfel', 'eis'] },
  { name: 'Abenteuer-Cup', ids: ['lava', 'schlucht', 'weltall', 'pc'] },
  { name: 'Welten-Cup', ids: ['dschungel', 'wueste', 'stadt', 'tiefsee'] },
  { name: 'Fantasie-Cup', ids: ['sturm', 'kueche', 'suess', 'uhrwerk'] },
];
const GP_POINTS = [10, 7, 5, 3];
function cupOf(idx) {
  const id = COURSES[idx].id;
  return CUPS.find((cu) => cu.ids.includes(id)) || CUPS[0];
}
function gpStandings() {
  return [...S.players].sort((a, b) => (b.gpPts || 0) - (a.gpPts || 0) || (a.gpTime || 0) - (b.gpTime || 0));
}
function trackLabel() {
  if (S.mode !== 'gp') return COURSES[S.courseIdx].name;
  if (S.gp && S.phase !== 'lobby') return S.gp.cup.name + ' · ' + COURSES[S.courseIdx].name + ' (' + (S.gp.race + 1) + '/' + S.gp.cup.ids.length + ')';
  return cupOf(S.courseIdx).name + ' (4 Strecken)';
}

function command(c, pl) {
  if (c === 'help') {
    if (S.phase !== 'lobby') return;
    S.help = !S.help;
    localStorage.setItem('flight.help', S.help ? '1' : '0');
    loadCourse();
    SFX.tick();
    Lobby.render();
    pushAllPhones();
    return;
  }
  if (c === 'mode') {
    if (S.phase !== 'lobby') return;
    S.mode = S.mode === 'gp' ? 'race' : 'gp';
    localStorage.setItem('flight.mode', S.mode);
    SFX.tick();
    Lobby.render();
    pushAllPhones();
    return;
  }
  if (c === 'track+' || c === 'track-') {
    if (S.phase !== 'lobby' && S.phase !== 'results') return;
    if (S.mode === 'gp') {
      // im Grand Prix wird der Cup gewechselt
      const ci = (CUPS.indexOf(cupOf(S.courseIdx)) + (c === 'track+' ? 1 : CUPS.length - 1)) % CUPS.length;
      S.courseIdx = COURSES.findIndex((co) => co.id === CUPS[ci].ids[0]);
    } else S.courseIdx = (S.courseIdx + (c === 'track+' ? 1 : COURSES.length - 1)) % COURSES.length;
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
let itemObjs = [];
let detourGuides = [];
const windGroups = {};
function loadCourse() {
  course = COURSES[S.courseIdx];
  world.setEnv(course);
  comic.setEnv(course.env);
  if (!windGroups[course.id]) {
    const gf = world.groundFor(course) || (course.env === 'space' ? null : () => 0);
    windGroups[course.id] = buildWinds(course, gf);
    const gate = buildGate(course, gf);
    windGroups[course.id].add(gate);
    const wu = windGroups[course.id].userData.update;
    windGroups[course.id].userData.update = (t) => {
      wu(t);
      gate.userData.update(t);
    };
    scene.add(windGroups[course.id]);
  }
  for (const [id, g] of Object.entries(windGroups)) g.visible = id === course.id;
  clearEffects();
  for (const r of ringObjs) scene.remove(r.group);
  for (const r of itemObjs) scene.remove(r.group);
  for (const g of detourGuides) scene.remove(g);
  detourGuides = [];
  itemObjs = course.itemRings.map((r) => {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#e05bff', fog: false, transparent: true });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 8, 6), mat); // sechseckiger Ring
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true }));
    const halo = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ color: '#e05bff', transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    group.add(torus, crystal, halo);
    group.scale.setScalar(r.r);
    group.position.copy(r.pos);
    group.lookAt(tmpV.copy(r.pos).add(r.dir));
    scene.add(group);
    if (r.guide) {
      const pts = r.guide.getSpacedPoints(Math.floor(r.guide.getLength() / 18));
      const pm = new THREE.PointsMaterial({ color: '#f0a0ff', size: 1.4, map: dotTexture(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
      pm.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n gl_PointSize = min(gl_PointSize, 9.0);');
      };
      const gp = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), pm);
      scene.add(gp);
      detourGuides.push(gp);
    }
    return { group, mat, crystal, torus, data: r };
  });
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
    group.scale.setScalar(ringR(r));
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
  if (S.mode === 'gp') {
    if (S.phase === 'lobby' || !S.gp || S.gp.done) {
      S.gp = { cup: cupOf(S.courseIdx), race: 0, done: false };
      for (const p of S.players) p.gpPts = 0;
    } else S.gp.race++;
    S.courseIdx = COURSES.findIndex((c) => c.id === S.gp.cup.ids[S.gp.race]);
  } else S.gp = null;
  loadCourse();
  clearKites();
  const tight = course.env === 'cave' || course.env === 'canyon';
  S.kites = S.players.map((pl, i) => {
    const back = (70 + (i >> 1) * 12) / course.length;
    const sp = course.curve.getPointAt(1 - back);
    const st = course.curve.getTangentAt(1 - back).normalize();
    const yaw0 = Math.atan2(-st.x, -st.z);
    const right = new THREE.Vector3(Math.cos(yaw0), 0, -Math.sin(yaw0));
    const off = [-1, 1, -1, 1][i] * (tight ? 5 : 6) * (i < 2 ? 1 : tight ? 1.5 : 3);
    const start = sp.clone().addScaledVector(right, off);
    start.y += (i % 2) * 2;
    const mesh = makeGlider(COLORS[pl.slot].main, pl.padId && phones.get(pl.padId) ? phones.get(pl.padId).paintImg : null);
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
      pathIdx: -1,
      item: null,
      itemTaken: new Set(),
      boostT: 0,
      stormT: 0,
      tumbleT: 0,
      shieldT: 0,
      shield: makeShield(),
      flashItem: 0,
    };
    scene.add(k.shield);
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
  clearEffects();
  for (const k of S.kites) {
    scene.remove(k.mesh, k.tag, k.trails[0].mesh, k.trails[1].mesh, k.shield);
    k.trails.forEach((t) => t.mesh.geometry.dispose());
  }
  S.kites = [];
}
function toLobby() {
  S.phase = 'lobby';
  S.gp = null;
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
const KB = {
  kb1: { flap: ['KeyE', 'ShiftLeft'], item: ['KeyR'], reset: ['KeyQ'] },
  kb2: { flap: ['Period', 'ShiftRight'], item: ['Enter', 'NumpadEnter'], reset: ['Backspace'] },
};
function keyEdge(pl, name, codes) {
  pl._k = pl._k || {};
  const down = codes.some((c) => input.keys.has(c));
  const was = pl._k[name];
  pl._k[name] = down;
  return down && !was;
}
function controls(pl) {
  const st = input.state(pl.dev);
  const kind = pl.dev.startsWith('pad:') ? 'phone' : pl.dev.startsWith('gp') ? 'gamepad' : 'keyboard';
  let climb = -st.y;
  if (kind !== 'phone' && S.invert) climb = -climb;
  let flap, brake, item, reset;
  if (kind === 'keyboard') {
    const m = KB[pl.dev];
    flap = m.flap.some((c) => input.keys.has(c)) ? 1 : 0;
    brake = 0;
    item = keyEdge(pl, 'item', m.item);
    reset = keyEdge(pl, 'reset', m.reset);
  } else if (kind === 'gamepad') {
    flap = st.a;
    brake = st.b;
    item = input.pressed(pl.dev, 'c');
    reset = input.pressed(pl.dev, 'd');
  } else {
    flap = st.a;
    brake = st.b;
    item = input.pressed(pl.dev, 'c');
    reset = input.pressed(pl.dev, 'd');
  }
  return { x: st.x, climb, flap: flap > 0.5, brake: brake > 0.5 ? 1 : 0, item, reset };
}

function flyKite(k, dt) {
  const c = controls(k.pl);
  const racing = S.phase === 'race' && !k.finished;
  if (k.finished) {
    // Nach dem Ziel: Strecke weiter entlang gleiten (Autopilot)
    const r = course.ringList[k.nextRing];
    const dx = r.pos.x - k.pos.x, dz = r.pos.z - k.pos.z;
    let e = Math.atan2(-dx, -dz) - k.yaw;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    c.x = Math.max(-1, Math.min(1, -e * 2.5));
    const wp = Math.atan2(r.pos.y - k.pos.y, Math.hypot(dx, dz));
    c.climb = Math.max(-1, Math.min(1, wp * 1.5));
    c.flap = k.speed < 30;
    c.brake = 0;
    c.item = false;
    if (Math.hypot(dx, dz) < 30) k.nextRing = (k.nextRing + 1) % course.rings;
  }
  k.resetCd -= dt;
  k.hitCd -= dt;
  k.msgT -= dt;
  k.ringFlash -= dt;
  k.flashItem -= dt;
  k.boostT -= dt;
  k.stormT -= dt;
  k.tumbleT -= dt;
  k.shieldT -= dt;
  if (c.reset && racing && k.resetCd <= 0) {
    const r = k.lastRing || { pos: k.start, dir: course.ringList[0].dir };
    k.pos.copy(r.pos).addScaledVector(r.dir, k.lastRing ? 15 : 0);
    k.yaw = Math.atan2(-r.dir.x, -r.dir.z);
    k.pitch = 0;
    k.roll = 0;
    k.speed = 48;
    k.resetCd = 3;
    k.pathIdx = -1;
    k.prev.copy(k.pos);
    say(k, 'Zurueck am letzten Ring');
  }
  if (c.item && racing && k.item && k.tumbleT <= 0) useItem(k);

  // Lage: Neigen = Kurve, Stick hoch/runter = steigen/sinken
  if (k.tumbleT > 0) {
    // getroffen: trudeln
    k.roll += dt * 9;
    c.x = 0;
    c.climb = 0;
  } else {
    const targetRoll = -c.x * MAX_BANK;
    k.roll = Math.atan2(Math.sin(k.roll), Math.cos(k.roll));
    k.roll += (targetRoll - k.roll) * Math.min(1, dt * 4);
  }
  let targetPitch = c.climb > 0 ? c.climb * MAX_CLIMB : c.climb * MAX_DIVE;
  if (k.speed < 22) targetPitch = Math.min(targetPitch, -(22 - k.speed) * 0.07); // Stroemungsabriss: Nase faellt
  if ((course.env === 'islands' || course.env === 'ice') && k.pos.y > 620) targetPitch = Math.min(targetPitch, -0.2);
  k.pitch += (targetPitch - k.pitch) * Math.min(1, dt * 3);
  if (k.tumbleT <= 0) k.yaw += TURN * Math.sin(k.roll) * dt;
  if (S.help && S.phase === 'race' && k.tumbleT <= 0 && !k.finished) assistRing(k, dt);

  // Zurueck ins Spielfeld lenken
  const bc = course.bounds ? course.bounds.center : null;
  const bx = bc ? k.pos.x - bc.x : k.pos.x, bz = bc ? k.pos.z - bc.z : k.pos.z;
  const distC = Math.hypot(bx, bz);
  const outside = course.bounds ? distC > course.bounds.r || Math.abs(k.pos.y - bc.y) > 900 : (course.env === 'islands' || course.env === 'ice') && distC > 2000;
  if (outside) {
    const want = Math.atan2(bx, bz); // Richtung zur Mitte
    if (course.bounds && Math.abs(k.pos.y - bc.y) > 900) k.pitch += ((k.pos.y > bc.y ? -0.5 : 0.5) - k.pitch) * Math.min(1, dt * 3);
    let d = want - k.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    k.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 1.2);
    if (k.msgT < 0.2) say(k, 'Zurueck zur Strecke!');
  }

  // Tempo: Sturzflug beschleunigt, Steigen bremst
  const flapping = c.flap && k.stamina > 0.02 && S.phase !== 'countdown';
  k.flap = flapping ? 1 : 0;
  k.brake = c.brake;
  let drag = DRAG * (1 + c.brake * 3);
  if (k.stormT > 0) drag *= 4;
  if (k.tumbleT > 0) drag *= 3;
  let acc = -G * Math.sin(k.pitch) - drag * k.speed * k.speed + THRUST;
  let maxV = MAX_V;
  if (k.boostT > 0) {
    acc += 38;
    maxV = 170;
  }
  if (flapping) {
    acc += FLAP;
    k.stamina = Math.max(0, k.stamina - dt / 2.6);
  } else k.stamina = Math.min(1, k.stamina + dt / 7);
  k.speed = Math.max(MIN_V, Math.min(Math.max(maxV, k.speed - 30 * dt), k.speed + acc * dt));
  if (flapping && k.speed < 36) k.pitch += dt * 0.6; // Flattern hebt auch etwas an

  k.prev.copy(k.pos);
  const f = forwardOf(k, tmpV);
  k.pos.addScaledVector(f, k.speed * dt);
  const inWind = applyWinds(course, k, dt);
  if (course.forceFn) course.forceFn(k, dt);
  if (inWind && inWind !== k.inWind) {
    say(k, inWind === 'up' ? 'Aufwind!' : 'Windkanal!', 1);
    buzz(k.pl, 60);
  }
  k.inWind = inWind;

  // Boden, Wasser, Felsen, Waende, Lava
  const hit = world.collide(k);
  // Lavabaelle und Steinschlag
  if (course.hazards && k.hitCd <= 0) {
    for (const hz of course.hazards) {
      if (!hz.active || k.pos.distanceTo(hz.pos) > hz.r + 2) continue;
      if (k.shieldT > 0) {
        k.shieldT = 0;
        say(k, '🛡️ Schutzblase hat dich gerettet');
      } else {
        k.speed *= 0.6;
        k.tumbleT = 0.6;
        say(k, hz.msg);
        SFX.bump();
        buzz(k.pl, 250);
      }
      k.hitCd = 0.8;
      break;
    }
  }
  if (hit === 'ceil') {
    k.pitch = Math.min(k.pitch, -0.05);
    if (k.msgT < 0.2) say(k, 'In der Schlucht bleiben!');
  } else if (hit) {
    if (hit === 'wall' && course.sT) {
      // an der Wand entlang abgleiten
      const T = course.sT[k.pathIdx];
      let want = Math.atan2(-T.x, -T.z);
      let d = Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw));
      if (Math.abs(d) > Math.PI / 2) d = Math.atan2(Math.sin(want + Math.PI - k.yaw), Math.cos(want + Math.PI - k.yaw));
      k.yaw += d * 0.25;
    }
    if (hit === 'ground' || hit === 'water' || hit === 'lava') k.pitch = Math.max(k.pitch, hit === 'lava' ? 0.6 : 0.45);
    if (k.hitCd <= 0) {
      k.speed *= hit === 'wall' ? 0.75 : hit === 'lava' ? 0.55 : 0.6;
      say(k, hit === 'water' ? 'Platsch!' : hit === 'lava' ? 'Heiss!' : 'Autsch!');
      SFX.bump();
      buzz(k.pl, 200);
      k.hitCd = 0.6;
    }
  }

  if (racing) {
    checkRing(k);
    checkItemRings(k);
  }
}

function ringR(r) {
  return r.r * (S.help ? 1.45 : 1);
}
// Ring-Hilfe: kurz vor dem Ring sanft in die Mitte lenken
function assistRing(k, dt) {
  const r = course.ringList[k.nextRing];
  const to = tmpV2.copy(r.pos).sub(k.pos);
  const dist = to.length();
  if (dist > 90 || dist < 2) return;
  const f = forwardOf(k, tmpV3);
  if (to.dot(f) / dist < 0.75) return;
  const str = 0.5 + 0.8 * (1 - dist / 90);
  const want = Math.atan2(-to.x, -to.z);
  k.yaw += Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw)) * Math.min(1, dt * 2.2 * str);
  const wantP = Math.atan2(to.y, Math.hypot(to.x, to.z));
  k.pitch += (wantP - k.pitch) * Math.min(1, dt * 2 * str);
}

function checkRing(k) {
  const r = course.ringList[k.nextRing];
  if (!crossed(k, r, ringR(r) + 1.5)) return;
  // Ring geschafft
  k.passed++;
  k.lastRing = r;
  k.nextRing = (k.nextRing + 1) % course.rings;
  k.speed = Math.min(Math.max(MAX_V, k.speed), k.speed + course.boost);
  k.stamina = Math.min(1, k.stamina + 0.3);
  k.ringFlash = 0.5;
  buzz(k.pl, 40);
  if (k.passed === 1) {
    k.lapStart = S.time;
    startRec(k);
    SFX.item();
    return;
  }
  if ((k.passed - 1) % course.rings === 0) {
    k.itemTaken.clear(); // Power-Up-Ringe gibt es jede Runde neu
    const lapTime = S.time - k.lapStart;
    k.best = Math.min(k.best, lapTime);
    const ghostMsg = lapDone(k, lapTime);
    k.lapStart = S.time;
    startRec(k);
    if (k.passed - 1 >= S.laps * course.rings) {
      k.finished = true;
      k.finishTime = S.time;
      S.finishOrder.push(k);
      say(k, (S.kites.length === 1 ? 'Im Ziel!' : S.finishOrder.length === 1 ? 'Gewonnen!' : 'Im Ziel! Platz ' + S.finishOrder.length) + (ghostMsg ? '\n' + ghostMsg : ''), 5);
      SFX.finish();
      buzz(k.pl, 400);
      if (S.finishOrder.length === 1 && S.kites.length > 1) S.endTimer = 45;
    } else {
      say(k, (lapOf(k) === S.laps ? 'Letzte Runde!' : 'Runde ' + lapOf(k)) + (ghostMsg ? '\n' + ghostMsg : ''), 2.5);
      SFX.lap();
    }
  } else SFX.item();
}

// Ist der Flieger in diesem Schritt durch die Ringflaeche geflogen?
function crossed(k, r, radius) {
  const d0 = tmpV2.copy(k.prev).sub(r.pos).dot(r.dir);
  const d1 = tmpV3.copy(k.pos).sub(r.pos).dot(r.dir);
  if (!(d0 < 0 && d1 >= 0)) return false;
  const t = d0 / (d0 - d1);
  const hit = tmpV2.copy(k.prev).lerp(k.pos, t);
  return hit.distanceTo(r.pos) <= radius;
}

// ---------------------------------------------------------------- Power-Ups
const ITEMS = {
  komet: { name: 'Kometenschub', icon: '☄️', hint: 'sehr starker Schub' },
  wolke: { name: 'Gewitterwolke', icon: '⛈️', hint: 'bremst alle, die durchfliegen' },
  vogel: { name: 'Wirbelvogel', icon: '🐦', hint: 'jagt den Flieger vor dir' },
  blase: { name: 'Schutzblase', icon: '🛡️', hint: 'haelt einen Treffer ab' },
};
const effects = { clouds: [], birds: [] };

function pickItem(k) {
  const n = S.kites.length;
  // 0 = vorne, 1 = hinten
  const t = n > 1 ? (k.place - 1) / (n - 1) : 0.5;
  const w = {
    komet: 8 + 50 * t,
    wolke: 40 - 28 * t,
    vogel: n > 1 && k.place > 1 ? 18 + 18 * t : 0,
    blase: 30 - 18 * t,
  };
  let sum = 0;
  for (const v of Object.values(w)) sum += v;
  let r = Math.random() * sum;
  for (const [key, v] of Object.entries(w)) {
    r -= v;
    if (r <= 0) return key;
  }
  return 'komet';
}

function checkItemRings(k) {
  course.itemRings.forEach((ir, i) => {
    if (k.itemTaken.has(i)) return;
    if (!crossed(k, ir, ir.r + 2)) return;
    k.itemTaken.add(i);
    if (k.item) {
      say(k, 'Du hast schon ein Power-Up');
      return;
    }
    k.item = pickItem(k);
    k.flashItem = 1.6;
    say(k, ITEMS[k.item].icon + ' ' + ITEMS[k.item].name, 1.6);
    SFX.join();
    buzz(k.pl, 80);
    pushPhone(k.pl.padId);
  });
}

function makeShield() {
  const m = new THREE.Mesh(
    new THREE.IcosahedronGeometry(4.2, 2),
    new THREE.MeshBasicMaterial({ color: '#8fe8ff', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  );
  m.visible = false;
  return m;
}

const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 1);
const cloudMat = new THREE.MeshLambertMaterial({ color: '#4b5160', flatShading: true, transparent: true, opacity: 0.92, emissive: '#1a1d26' });
const boltMat = new THREE.LineBasicMaterial({ color: '#fff27a', fog: false });
const birdMat = new THREE.MeshLambertMaterial({ color: '#ff9b3d', flatShading: true, emissive: '#7a3000' });
const birdWingMat = new THREE.MeshLambertMaterial({ color: '#ffe0a0', flatShading: true, side: THREE.DoubleSide, emissive: '#553300' });

function useItem(k) {
  const it = k.item;
  k.item = null;
  pushPhone(k.pl.padId);
  const f = forwardOf(k, new THREE.Vector3());
  if (it === 'komet') {
    k.boostT = 2.6;
    say(k, '☄️ Kometenschub!', 1.2);
    SFX.boost();
    buzz(k.pl, 150);
  } else if (it === 'blase') {
    k.shieldT = 15;
    say(k, '🛡️ Schutzblase an', 1.2);
    SFX.item();
  } else if (it === 'wolke') {
    const pos = k.pos.clone().addScaledVector(f, -32);
    const corr = course.env === 'cave' || course.env === 'canyon';
    if (corr) world.corridorFix(course, pos, k.pathIdx, 6);
    const R = corr ? 16 : 22;
    const group = new THREE.Group();
    for (let i = 0; i < 11; i++) {
      const m = new THREE.Mesh(cloudPuffGeo, cloudMat);
      const a = (i / 11) * Math.PI * 2;
      m.position.set(Math.cos(a) * R * 0.55 * Math.random(), (Math.random() - 0.5) * R * 0.5, Math.sin(a) * R * 0.55 * Math.random());
      m.scale.setScalar(R * (0.35 + Math.random() * 0.3));
      group.add(m);
    }
    const pts = [];
    let p = new THREE.Vector3(0, R * 0.3, 0);
    for (let i = 0; i < 7; i++) {
      pts.push(p.clone());
      p.add(new THREE.Vector3((Math.random() - 0.5) * 8, -R * 0.22, (Math.random() - 0.5) * 8));
    }
    const bolt = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat);
    group.add(bolt);
    group.position.copy(pos);
    scene.add(group);
    effects.clouds.push({ pos, R, owner: k, t: 22, group, bolt });
    say(k, '⛈️ Gewitterwolke hinter dir', 1.2);
    SFX.oil();
  } else if (it === 'vogel') {
    const target = S.kites.find((o) => o.place === k.place - 1 && !o.finished) || null;
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.6, 6).rotateX(-Math.PI / 2), birdMat);
    group.add(body);
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.2).translate(1.3 * s, 0, 0.3).rotateX(-Math.PI / 2), birdWingMat);
      group.add(w);
      wings.push(w);
    }
    group.scale.setScalar(1.4);
    const pos = k.pos.clone().addScaledVector(f, 6);
    group.position.copy(pos);
    scene.add(group);
    effects.birds.push({ pos, dir: f.clone(), speed: Math.max(90, k.speed + 30), target, owner: k, t: 7, group, wings });
    say(k, target ? '🐦 Wirbelvogel jagt ' + target.pl.name : '🐦 Wirbelvogel', 1.4);
    SFX.boost();
  }
}

function hitBy(k, what) {
  if (k.shieldT > 0) {
    k.shieldT = 0;
    k.hitImmune = 1;
    say(k, 'Schutzblase geplatzt!', 1.2);
    SFX.bump();
    buzz(k.pl, 120);
    return;
  }
  if (what === 'wolke') {
    if (k.stormT <= 0) {
      k.speed = Math.min(k.speed, 30);
      say(k, '⛈️ Gewitter!', 1.4);
      SFX.spin();
      buzz(k.pl, 350);
    }
    k.stormT = Math.max(k.stormT, 0.5);
  } else {
    k.tumbleT = 1.4;
    k.speed *= 0.5;
    say(k, '🐦 Erwischt!', 1.4);
    SFX.spin();
    buzz(k.pl, 400);
  }
}

function updateEffects(dt) {
  for (const k of S.kites) k.hitImmune = (k.hitImmune || 0) - dt;
  for (const cl of effects.clouds) {
    cl.t -= dt;
    for (const k of S.kites) {
      if (k === cl.owner || k.finished || k.hitImmune > 0) continue;
      if (k.pos.distanceTo(cl.pos) < cl.R) hitBy(k, 'wolke');
    }
  }
  for (const b of effects.birds) {
    b.t -= dt;
    b.speed = Math.min(185, b.speed + 40 * dt);
    if (b.target && !b.target.finished) {
      const want = tmpV.copy(b.target.pos).sub(b.pos).normalize();
      b.dir.lerp(want, Math.min(1, dt * 3.5)).normalize();
    }
    b.pos.addScaledVector(b.dir, b.speed * dt);
    for (const k of S.kites) {
      if (k === b.owner || k.finished || k.hitImmune > 0) continue;
      if (k.pos.distanceTo(b.pos) < 5.5) {
        hitBy(k, 'vogel');
        b.t = 0;
      }
    }
  }
  for (const list of [effects.clouds, effects.birds]) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].t <= 0) {
        scene.remove(list[i].group);
        list.splice(i, 1);
      }
    }
  }
}

function clearEffects() {
  for (const list of [effects.clouds, effects.birds]) {
    for (const e of list) scene.remove(e.group);
    list.length = 0;
  }
}

function renderEffects(t) {
  for (const cl of effects.clouds) {
    cl.bolt.visible = Math.sin(t * 23 + cl.pos.x) > 0.7;
    cl.group.rotation.y = t * 0.2;
    const fade = Math.min(1, cl.t / 2);
    cl.group.scale.setScalar(0.3 + 0.7 * fade);
  }
  for (const b of effects.birds) {
    b.group.position.copy(b.pos);
    b.group.lookAt(tmpV.copy(b.pos).sub(b.dir));
    const fl = Math.sin(t * 30) * 0.6;
    b.wings[0].rotation.z = fl;
    b.wings[1].rotation.z = -fl;
  }
  for (const k of S.kites) {
    k.shield.visible = k.shieldT > 0;
    if (k.shield.visible) {
      k.shield.position.copy(k.pos);
      k.shield.material.opacity = 0.16 + 0.08 * Math.sin(t * 6) + (k.shieldT < 3 ? 0.1 * Math.sin(t * 20) : 0);
    }
  }
}

function paintItemRings(k, t) {
  itemObjs.forEach((o, i) => {
    const taken = k && k.itemTaken.has(i);
    o.crystal.visible = !taken;
    o.crystal.rotation.set(t * 1.3, t * 2, 0);
    o.mat.opacity = taken ? 0.25 : 1;
    o.torus.rotation.z = t * 0.8;
  });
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
    for (const k of S.kites) {
      flyKite(k, dt);
      recordGhost(k, dt);
    }
    updateEffects(dt);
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
  for (const k of S.kites) {
    if (!k.finished) k.finishTime = S.time;
    k.finished = true;
  }
  for (const k of S.kites) k.rank = isFinite(k.best) ? addToBoard(course, k.pl.name, k.best) : -1;
  if (S.gp) {
    for (const k of S.kites) {
      k.gpGain = S.kites.length > 1 ? GP_POINTS[k.place - 1] || 0 : 0;
      k.pl.gpPts = (k.pl.gpPts || 0) + k.gpGain;
      k.pl.gpTime = (S.gp.race === 0 ? 0 : k.pl.gpTime || 0) + (S.finishOrder.includes(k) ? k.finishTime : S.time + 30);
    }
    S.gp.done = S.gp.race >= S.gp.cup.ids.length - 1;
  }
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
  if (course.env === 'islands' || course.env === 'ice') {
    const gh = Math.max(world.groundFor(course)(k.camPos.x, k.camPos.z), 0) + 2;
    if (k.camPos.y < gh) k.camPos.y = gh;
  } else if (course.env === 'pc') {
    const b = course.box;
    k.camPos.y = Math.max(2, Math.min(b.max.y - 3, k.camPos.y));
    k.camPos.x = Math.max(b.min.x + 3, Math.min(b.max.x - 3, k.camPos.x));
    k.camPos.z = Math.max(b.min.z + 3, Math.min(b.max.z - 3, k.camPos.z));
  } else if (course.groundFn) {
    const gh = course.groundFn(k.camPos.x, k.camPos.z) + 2;
    if (k.camPos.y < gh) k.camPos.y = gh;
    if (course.ceilY != null && k.camPos.y > course.ceilY - 3) k.camPos.y = course.ceilY - 3;
    if (course.box) {
      const b = course.box;
      k.camPos.y = Math.min(b.max.y - 3, k.camPos.y);
      k.camPos.x = Math.max(b.min.x + 3, Math.min(b.max.x - 3, k.camPos.x));
      k.camPos.z = Math.max(b.min.z + 3, Math.min(b.max.z - 3, k.camPos.z));
    }
  } else if (course.env === 'space') {
    // freier Raum
  } else {
    k.camIdx = world.corridorFix(course, k.camPos, k.camIdx == null ? -1 : k.camIdx, 1.5).idx;
  }
  const cam = k.cam;
  cam.position.copy(k.camPos);
  const right = rightOf(k, tmpV3);
  const a = k.tumbleT > 0 ? 0 : k.roll * 0.45;
  cam.up.set(0, Math.cos(a), 0).addScaledVector(right, -Math.sin(a)).normalize();
  cam.lookAt(tmpV2.copy(k.pos).addScaledVector(f, 10).addScaledVector(UP, 0.6));
  const fov = 68 + Math.min(1, Math.max(0, (k.speed - 35) / 80)) * 22 + (k.boostT > 0 ? 10 : 0);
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
  const snow = course.env === 'ice';
  windMat.size = snow ? 0.22 : 0.05;
  windMat.opacity = snow ? 0.85 : Math.min(0.8, Math.max(0, (speed - 40) / 60));
}

// Lobby-Kamera: langsamer Rundflug ueber die Strecke
const lobbyCam = new THREE.PerspectiveCamera(60, 1, 1, 9000);
function updateLobbyCam(t) {
  if (course.env === 'pc' || course.env === 'cave' || course.env === 'canyon' || course.groundFn) {
    // in Hoehle, Schlucht und PC: langsam durch die Strecke fliegen
    const u = (t * 0.008) % 1;
    const p = course.curve.getPointAt(u);
    const ahead = course.curve.getPointAt((u + 0.012) % 1);
    lobbyCam.position.set(p.x, p.y + 4, p.z);
    lobbyCam.lookAt(ahead.x, ahead.y, ahead.z);
  } else {
    const u = (t * 0.012) % 1;
    const p = course.curve.getPointAt(u);
    const ahead = course.curve.getPointAt((u + 0.04) % 1);
    lobbyCam.position.set(p.x * 1.15, p.y + 90, p.z * 1.15);
    lobbyCam.lookAt(ahead.x, ahead.y - 20, ahead.z);
  }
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

function updateMusic() {
  if (!Audio.unlocked || !course) return;
  music.play(course.env);
  const key = (S.phase === 'lobby' ? 0.45 : 1) + '|' + (SFX.muted || !musicOn);
  if (key !== musicVolKey) {
    musicVolKey = key;
    music.setVolume(S.phase === 'lobby' ? 0.45 : 1, SFX.muted || !musicOn);
  }
}

function render(dt, t) {
  updateMusic();
  world.update(t);
  if (course && windGroups[course.id]) windGroups[course.id].userData.update(t);
  renderEffects(t);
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
  placeGhost(dt);
  renderer.setScissorTest(true);
  hctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  hctx.clearRect(0, 0, W, H);
  if (!kites.length || S.phase === 'lobby') {
    updateLobbyCam(t);
    paintRings(null, t);
    paintItemRings(null, t);
    windMat.opacity = 0;
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.render(scene, lobbyCam);
    comic.render(renderer, scene, lobbyCam);
    return;
  }
  const vps = viewports(kites.length);
  kites.forEach((k, i) => {
    const [x, y, w, h] = vps[i];
    updateCamera(k, dt, w / h);
    paintRings(k, t);
    paintItemRings(k, t);
    placeWind(k.cam, k.speed);
    for (const o of kites) {
      o.tag.visible = o !== k;
      o.trails[0].mesh.visible = o.trails[1].mesh.visible = o !== k && S.phase !== 'countdown';
    }
    // WebGL zaehlt von unten
    renderer.setViewport(x, H - y - h, w, h);
    renderer.setScissor(x, H - y - h, w, h);
    renderer.render(scene, k.cam);
    comic.render(renderer, scene, k.cam);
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
  if (ghostGap != null && S.kites.length === 1) {
    c.font = `700 ${16 * s}px system-ui, sans-serif`;
    c.fillStyle = ghostGap <= 0 ? '#7dff9a' : '#ff9a7d';
    c.fillText('👻 ' + (ghostGap <= 0 ? '-' : '+') + Math.abs(ghostGap).toFixed(1) + ' s', x + 140 * s, y + 72 * s);
  }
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

  // Power-Up-Feld oben in der Mitte
  {
    const bs = 64 * s;
    const ix = x + w / 2 - bs / 2, iy = y + 12 * s;
    const pulse = k.flashItem > 0 ? 1 + 0.15 * Math.sin(t * 20) : 1;
    c.save();
    c.translate(ix + bs / 2, iy + bs / 2);
    c.scale(pulse, pulse);
    c.fillStyle = k.item ? 'rgba(80,20,100,0.75)' : 'rgba(10,20,30,0.4)';
    c.strokeStyle = k.item ? '#e05bff' : 'rgba(255,255,255,0.2)';
    c.lineWidth = 3 * s;
    c.beginPath();
    c.roundRect(-bs / 2, -bs / 2, bs, bs, 14 * s);
    c.fill();
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (k.item) {
      c.font = `${38 * s}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      c.fillText(ITEMS[k.item].icon, 0, 2 * s);
    }
    c.restore();
    if (k.item) {
      c.textAlign = 'center';
      c.textBaseline = 'top';
      c.font = `700 ${13 * s}px system-ui, sans-serif`;
      c.fillStyle = '#f3c9ff';
      c.fillText(ITEMS[k.item].name, x + w / 2, iy + bs + 6 * s);
      c.textAlign = 'left';
    }
  }
  // Gewitter: grauer Schleier, Kometenschub: gluehender Rand
  if (k.stormT > 0) {
    c.fillStyle = `rgba(60,64,80,${Math.min(0.55, k.stormT * 0.5)})`;
    c.fillRect(x, y, w, h);
  }
  if (k.boostT > 0) {
    const gr = c.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.3, x + w / 2, y + h / 2, Math.max(w, h) * 0.7);
    gr.addColorStop(0, 'rgba(255,140,40,0)');
    gr.addColorStop(1, `rgba(255,140,40,${Math.min(0.5, k.boostT * 0.3)})`);
    c.fillStyle = gr;
    c.fillRect(x, y, w, h);
  }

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
    k.msg.split('\n').forEach((line, li) => {
      if (li === 1) c.font = `700 ${24 * s}px system-ui, sans-serif`;
      const ly = y + h * 0.28 + li * 40 * s;
      c.strokeText(line, x + w / 2, ly);
      c.fillText(line, x + w / 2, ly);
    });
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

function courseBounds(co) {
  if (co._b) return co._b;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of co.path) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  co._b = { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, half: Math.max(maxX - minX, maxZ - minZ) / 2 };
  return co._b;
}
function drawMinimap(cx, cy, r) {
  const c = hctx;
  const b = courseBounds(course);
  const scale = (r * 0.9) / b.half;
  cx -= b.cx * scale;
  cy -= b.cz * scale;
  c.save();
  c.fillStyle = 'rgba(10,20,30,0.6)';
  c.beginPath();
  c.arc(cx + b.cx * scale, cy + b.cz * scale, r + 8, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#e05bff';
  for (const ir of course.itemRings) c.fillRect(cx + ir.pos.x * scale - 2.5, cy + ir.pos.z * scale - 2.5, 5, 5);
  c.strokeStyle = 'rgba(191,243,255,0.7)';
  c.lineWidth = 2;
  c.beginPath();
  course.path.forEach((p, i) => (i ? c.lineTo(cx + p.x * scale, cy + p.z * scale) : c.moveTo(cx + p.x * scale, cy + p.z * scale)));
  c.closePath();
  c.stroke();
  const r0 = course.ringList[0].pos;
  c.fillStyle = '#fff';
  c.fillRect(cx + r0.x * scale - 3, cy + r0.z * scale - 3, 6, 6);
  if (ghostMesh && ghostMesh.visible) {
    c.fillStyle = 'rgba(232,244,255,0.75)';
    c.beginPath();
    c.arc(cx + ghostMesh.position.x * scale, cy + ghostMesh.position.z * scale, 4, 0, Math.PI * 2);
    c.fill();
  }
  for (const k of S.kites) {
    c.fillStyle = COLORS[k.pl.slot].main;
    c.strokeStyle = '#000';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(cx + k.pos.x * scale, cy + k.pos.z * scale, 5, 0, Math.PI * 2);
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
['pointerdown', 'keydown', 'touchend'].forEach((e) =>
  addEventListener(e, () => {
    Audio.unlocked = true;
    music.unlock(); // Browser erlauben Ton nur direkt nach einem Klick
  })
);

// ---------------------------------------------------------------- Lobby & Ergebnis
// ---------------------------------------------------------------- Bestzeiten und Geisterflieger
const store = {
  get(key, def) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : def;
    } catch (e) {
      return def;
    }
  },
  set(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
      return true;
    } catch (e) {
      return false;
    }
  },
};
function boardOf(co) {
  const b = store.get('flight.top.' + co.id, []);
  return Array.isArray(b) ? b : [];
}
// Traegt eine Rundenzeit in die Bestenliste ein. Gibt den Platz (0 = Rekord) oder -1 zurueck
function addToBoard(co, name, t) {
  const entry = { n: name, t: Math.round(t * 100) / 100, d: Date.now() };
  const b = boardOf(co);
  b.push(entry);
  b.sort((x, y) => x.t - y.t);
  const top = b.slice(0, 5);
  store.set('flight.top.' + co.id, top);
  return top.indexOf(entry);
}
function renderBoard() {
  const co = COURSES[S.courseIdx];
  const el = document.getElementById('board');
  const b = boardOf(co);
  el.innerHTML = '';
  if (!b.length) el.innerHTML = '<li class="none">Noch keine Zeiten. Flieg die erste Runde!</li>';
  for (const e of b) {
    const li = document.createElement('li');
    li.innerHTML = '<span></span><b></b>';
    li.firstChild.textContent = e.n;
    li.lastChild.textContent = fmtTime(e.t);
    el.appendChild(li);
  }
  const g = ghostOf(co);
  document.getElementById('ghost-info').textContent = g ? '👻 Geist: ' + g.n + ', ' + fmtTime(g.t) + ' (fliegt mit, wenn du alleine spielst)' : '👻 Fliegst du alleine, merkt sich das Spiel deine beste Runde als Geist.';
}

const GHOST_DT = 0.1;
const ghostCache = {};
function ghostOf(co) {
  if (!(co.id in ghostCache)) {
    const g = store.get('flight.ghost.' + co.id, null);
    ghostCache[co.id] = g && Array.isArray(g.f) && g.f.length >= 60 ? g : null;
  }
  return ghostCache[co.id];
}
function startRec(k) {
  k.rec = [];
  k.recAcc = GHOST_DT;
}
function recordGhost(k, dt) {
  if (!k.rec || k.finished) return;
  k.recAcc += dt;
  while (k.recAcc >= GHOST_DT) {
    k.recAcc -= GHOST_DT;
    const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
    k.rec.push(r1(k.pos.x), r1(k.pos.y), r1(k.pos.z), r2(k.yaw), r2(k.pitch), r2(k.roll));
  }
}
// Runde fertig: Geist speichern, wenn sie schneller war. Gibt eine kurze Meldung fuer Einzelspieler zurueck
function lapDone(k, lapTime) {
  const old = ghostOf(course);
  let msg = '';
  if (S.kites.length === 1 && old) {
    const d = lapTime - old.t;
    msg = d < 0 ? '👻 ' + (-d).toFixed(2) + ' s schneller als dein Geist!' : '👻 ' + d.toFixed(2) + ' s langsamer als dein Geist';
  }
  if (k.rec && k.rec.length >= 60 && (!old || lapTime < old.t)) {
    const g = { t: Math.round(lapTime * 100) / 100, n: k.pl.name, f: k.rec };
    if (store.set('flight.ghost.' + course.id, g)) ghostCache[course.id] = g;
    else ghostCache[course.id] = g; // auch ohne Speicher fuer diese Sitzung merken
    if (S.kites.length === 1 && old) msg = '👻 Neue Bestzeit! ' + (old.t - lapTime).toFixed(2) + ' s schneller';
  }
  return msg;
}
let ghostMesh = null, ghostTag = null, ghostGap = null;
function makeGhostMesh() {
  const m = makeGlider('#bfefff');
  ghostTag = makeNameTag('👻 Geist', '#dff6ff');
  scene.add(ghostTag);
  m.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const clones = mats.map((mt) => {
      const c = mt.clone();
      c.transparent = true;
      c.opacity = 0.5;
      c.depthWrite = false;
      return c;
    });
    o.material = Array.isArray(o.material) ? clones : clones[0];
  });
  m.visible = false;
  scene.add(m);
  return m;
}
function placeGhost(dt) {
  const k = S.kites.length === 1 ? S.kites[0] : null;
  const g = k && ghostOf(course);
  ghostGap = null;
  if (!k || !g || k.passed < 1 || k.finished || S.phase !== 'race') {
    if (ghostMesh) ghostMesh.visible = ghostTag.visible = false;
    return;
  }
  if (!ghostMesh) ghostMesh = makeGhostMesh();
  const f = g.f;
  const n = f.length / 6;
  const x = (S.time - k.lapStart) / GHOST_DT;
  const i = Math.floor(x);
  // Abstand: wann war der Geist an meiner jetzigen Stelle?
  let bj = -1, bd = Infinity;
  for (let j = Math.max(0, i - 200); j < Math.min(n, i + 200); j++) {
    const d = (f[j * 6] - k.pos.x) ** 2 + (f[j * 6 + 1] - k.pos.y) ** 2 + (f[j * 6 + 2] - k.pos.z) ** 2;
    if (d < bd) {
      bd = d;
      bj = j;
    }
  }
  if (bj >= 0 && bd < 150 * 150) ghostGap = x * GHOST_DT - bj * GHOST_DT;
  if (i >= n - 1) {
    ghostMesh.visible = ghostTag.visible = false;
    return;
  }
  const t = x - i, a = i * 6, b = a + 6;
  const ang = (p, q) => p + Math.atan2(Math.sin(q - p), Math.cos(q - p)) * t;
  ghostMesh.visible = true;
  const px = f[a] + (f[b] - f[a]) * t, py = f[a + 1] + (f[b + 1] - f[a + 1]) * t, pz = f[a + 2] + (f[b + 2] - f[a + 2]) * t;
  const sp = Math.hypot(f[b] - f[a], f[b + 1] - f[a + 1], f[b + 2] - f[a + 2]) / GHOST_DT;
  ghostMesh.position.set(px, py, pz);
  ghostTag.visible = true;
  ghostTag.position.set(px, py + 2.6, pz);
  ghostMesh.rotation.set(ang(f[a + 4], f[b + 4]), ang(f[a + 3], f[b + 3]), ang(f[a + 5], f[b + 5]), 'YXZ');
  animateGlider(ghostMesh, 0, 0, sp, dt);
}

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
        const lead = pl.padId && pl.padId === leaderPadId();
        div.innerHTML = `<div class="wing-icon"></div><div><b></b><small>${kind}${pl.gone ? ' (getrennt)' : ''}${lead ? ' 👑' : ''}</small></div>`;
        div.querySelector('b').textContent = pl.name;
        const ph = pl.padId && phones.get(pl.padId);
        if (ph && ph.paintUrl) {
          const wi = div.querySelector('.wing-icon');
          wi.style.background = `url(${ph.paintUrl}) center / 100% 100%`;
          wi.classList.add('painted');
        }
      } else div.innerHTML = `<div class="wing-icon empty"></div><div><b>Frei</b><small>Spieler ${i + 1}</small></div>`;
      slots.appendChild(div);
    }
    const box = document.getElementById('courses');
    if (!box.children.length) {
      COURSES.forEach((co, i) => {
        const b = document.createElement('button');
        b.className = 'course';
        b.title = co.sub;
        b.innerHTML = `<canvas width="320" height="92"></canvas><b>${co.name}</b><small>${co.sub} · ${co.rings} Ringe</small><span class="diff">${'★'.repeat(co.diff)}</span>`;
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
    const cup = S.mode === 'gp' ? cupOf(S.courseIdx) : null;
    [...box.children].forEach((b, i) => {
      const n = cup ? cup.ids.indexOf(COURSES[i].id) : -1;
      b.classList.toggle('sel', cup ? n >= 0 : i === S.courseIdx);
      b.dataset.gp = n >= 0 ? n + 1 : '';
    });
    document.getElementById('mode').textContent = S.mode === 'gp' ? '🏆 Grand Prix' : '🏁 Einzelrennen';
    document.getElementById('mode').classList.toggle('on', S.mode === 'gp');
    document.getElementById('cup-info').textContent = cup ? cup.name + ': ' + cup.ids.map((id) => COURSES.find((c) => c.id === id).name).join(', ') + '. Punkte pro Rennen: 10, 7, 5, 3.' : '';
    renderBoard();
    document.getElementById('laps').textContent = S.laps;
    const inv = document.getElementById('invert');
    inv.textContent = S.invert ? 'Hoch = sinken' : 'Hoch = steigen';
    document.getElementById('mute').textContent = SFX.muted ? 'Ton aus' : 'Ton an';
    document.getElementById('music').textContent = musicOn ? 'Musik an' : 'Musik aus';
    document.getElementById('help').textContent = S.help ? 'Ring-Hilfe: an' : 'Ring-Hilfe: aus';
    document.getElementById('help').classList.toggle('on', S.help);
  },
};
function drawPreview(cv, co) {
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, cv.height);
  const bgc = { islands: ['#4f8fd6', '#2a6aa0'], cave: ['#3a1a10', '#140806'], canyon: ['#d8a070', '#a86038'], space: ['#05050c', '#000000'], ice: ['#1a2a5a', '#0a1430'], pc: ['#163a26', '#0b1a12'], jungle: ['#3f8f3a', '#1f5a2a'], desert: ['#f0d090', '#c89a50'], city: ['#1a2050', '#05060f'], ocean: ['#1a6a8a', '#0a2a40'], storm: ['#4a5060', '#1c2028'], kitchen: ['#f0e0c0', '#b89870'], candy: ['#ffb0dc', '#ff7ab8'], clock: ['#8a6a3a', '#3a2a14'] }[co.env] || ['#445', '#223'];
  g.addColorStop(0, bgc[0]);
  g.addColorStop(1, bgc[1]);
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
  if (co.env === 'space') {
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(255,255,255,${0.3 + ((i * 37) % 10) / 14})`;
      c.fillRect((i * 97) % cv.width, (i * 53) % cv.height, 1.5, 1.5);
    }
    for (const sp of (co.col ? co.col.spheres : [])) {
      if (sp.r < 40) continue;
      c.fillStyle = sp.color || 'rgba(200,140,90,0.8)';
      c.beginPath();
      c.arc(ox + sp.p.x * sc, oz + sp.p.z * sc, Math.max(3, sp.r * sc), 0, Math.PI * 2);
      c.fill();
    }
  } else if (co.env === 'pc') {
    c.strokeStyle = 'rgba(220,180,80,0.35)';
    c.lineWidth = 1;
    for (let x = 0; x < cv.width; x += 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 40, cv.height); c.stroke(); }
    c.fillStyle = 'rgba(40,40,50,0.85)';
    for (const b of (co.col ? co.col.boxes : [])) {
      const hu = b.h[0], hv = b.h[2];
      c.fillRect(ox + (b.c.x - Math.max(hu, hv)) * sc, oz + (b.c.z - Math.min(hu, hv)) * sc, 2 * Math.max(hu, hv) * sc, 2 * Math.min(hu, hv) * sc);
    }
  } else if (co.env === 'islands' || co.env === 'ice') {
    c.fillStyle = co.env === 'ice' ? 'rgba(245,250,255,0.7)' : 'rgba(120,200,110,0.55)';
    const gf = world.groundFor(co);
    for (let x = minX - 200; x < maxX + 200; x += 40)
      for (let z = minZ - 200; z < maxZ + 200; z += 40) if (gf(x, z) > 2) c.fillRect(ox + x * sc - 2, oz + z * sc - 2, 40 * sc + 1, 40 * sc + 1);
  } else {
    // Tunnel bzw. Schlucht als breites Band
    c.strokeStyle = co.env === 'cave' ? 'rgba(255,110,40,0.35)' : 'rgba(80,30,15,0.5)';
    c.lineWidth = 12;
    c.lineJoin = 'round';
    c.beginPath();
    co.path.forEach((p, i) => (i ? c.lineTo(ox + p.x * sc, oz + p.z * sc) : c.moveTo(ox + p.x * sc, oz + p.z * sc)));
    c.closePath();
    c.stroke();
  }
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
  c.fillStyle = '#e05bff';
  for (const ir of co.itemRings) {
    c.beginPath();
    c.arc(ox + ir.pos.x * sc, oz + ir.pos.z * sc, 4, 0, Math.PI * 2);
    c.fill();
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
document.getElementById('mode').onclick = () => command('mode');
document.getElementById('help').onclick = () => command('help');
document.getElementById('music').onclick = () => {
  musicOn = !musicOn;
  localStorage.setItem('flight.music', musicOn ? '1' : '0');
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
      const badge = k.rank === 0 ? ' <span class="rec">🏆 Rekord!</span>' : k.rank > 0 ? ` <span class="rk">Bestenliste ${k.rank + 1}.</span>` : '';
      tr.innerHTML = `<td>${k.place}.</td><td class="nm"></td><td>${done ? fmtTime(k.finishTime) : 'nicht im Ziel'}</td><td>${isFinite(k.best) ? fmtTime(k.best) : '-'}${badge}</td>`;
      tr.querySelector('.nm').textContent = k.pl.name;
      tb.appendChild(tr);
    }
    const gpBox = document.getElementById('gp-box');
    const title = this.el.querySelector('h2');
    const again = document.getElementById('again');
    if (S.gp) {
      const st = gpStandings();
      title.textContent = S.gp.done ? '🏆 ' + st[0].name + ' gewinnt den ' + S.gp.cup.name + '!' : S.gp.cup.name + ' · Rennen ' + (S.gp.race + 1) + ' von ' + S.gp.cup.ids.length;
      if (S.kites.length === 1) title.textContent = S.gp.cup.name + (S.gp.done ? ' geschafft!' : ' · Rennen ' + (S.gp.race + 1) + ' von ' + S.gp.cup.ids.length);
      const gb = gpBox.querySelector('tbody');
      gb.innerHTML = '';
      st.forEach((pl, i) => {
        const tr = document.createElement('tr');
        tr.style.setProperty('--c', COLORS[pl.slot].main);
        const k = pl.kite;
        tr.innerHTML = `<td>${i + 1}.</td><td class="nm"></td><td>${S.kites.length > 1 ? (k && k.gpGain ? '+' + k.gpGain : '+0') : ''}</td><td><b>${S.kites.length > 1 ? (pl.gpPts || 0) + ' Punkte' : fmtTime(pl.gpTime || 0)}</b></td>`;
        tr.querySelector('.nm').textContent = pl.name;
        gb.appendChild(tr);
      });
      gpBox.querySelector('th:last-child').textContent = S.kites.length > 1 ? 'Gesamt' : 'Gesamtzeit';
      gpBox.hidden = false;
      again.textContent = S.gp.done ? 'Neuer Grand Prix' : 'Naechstes Rennen';
    } else {
      title.textContent = 'Ergebnis';
      gpBox.hidden = true;
      again.textContent = 'Nochmal';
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
window.__flight = { comic, scene, music, S, COURSES, world, startRace, addPlayer, input, step, DT, useItem, effects, leaderPadId, ghostOf, boardOf, onPhoneMessage, finishRace };
