// Kart Racer: Host (grosser Bildschirm). Spiellogik, Physik und Darstellung.
(function () {
  'use strict';

  const { W, H } = KART_WORLD;
  const COLORS = [
    { name: 'Rot', main: '#e8423a', dark: '#9e2420' },
    { name: 'Blau', main: '#3b7ff0', dark: '#1f4ea8' },
    { name: 'Gelb', main: '#f5c52a', dark: '#b08a10' },
    { name: 'Gruen', main: '#36c463', dark: '#1d8a40' },
  ];
  const MAX_PLAYERS = 4;
  const KART_R = 15;
  const DT = 1 / 60;

  // ---------------------------------------------------------------- Setup
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const glCanvas = document.getElementById('gl');
  let ground = null;
  try {
    ground = new KartGround(glCanvas);
  } catch (e) {
    console.warn('Keine 3D-Ansicht moeglich, nutze Draufsicht:', e.message);
  }
  const input = new InputManager();
  const tracks = KART_TRACKS.map(buildTrack);

  const S = {
    phase: 'lobby', // lobby | countdown | race | results
    trackIdx: Number(localStorage.getItem('kart.track') || 0) % tracks.length,
    laps: Number(localStorage.getItem('kart.laps') || 3),
    players: [], // { slot, dev, name, kart, padId, gone }
    karts: [],
    oils: [],
    boxes: [],
    particles: [],
    time: 0, // Rennzeit
    countdown: 0,
    finishOrder: [],
    endTimer: 0,
    banner: null,
    escArmed: 0,
  };
  const phones = new Map(); // padId -> { name, connected, lastSent, goneTimer }

  let view = { scale: 1, ox: 0, oy: 0, dpr: 1 };
  let layer = null; // vorgerenderte Strecke
  let surface = null; // Uint8Array: 0 Gras, 1 Strasse, 2 Schotter
  let currentTrack = null;

  // ---------------------------------------------------------------- Netzwerk
  const host = new PartyHost({
    onRoom: (room) => Lobby.setRoom(room),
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
        // In der Lobby nach kurzer Zeit freigeben (Handy-Bildschirm gesperrt usw.)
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
      if (pl) pl.name = p.name;
      else if (S.phase === 'lobby') addPlayer('pad:' + id, p.name, id);
      Lobby.render();
      pushPhone(id, true);
    } else if (d.k === 'in') {
      input.remote(id, d, p.name);
    } else if (d.k === 'cmd') {
      const pl = S.players.find((x) => x.padId === id);
      command(d.c, pl);
    }
  }

  function cleanName(n) {
    return String(n || '')
      .replace(/[<>]/g, '')
      .trim()
      .slice(0, 12);
  }

  // Zustand an ein Handy schicken (nur bei Aenderung)
  function pushPhone(id, force) {
    const p = phones.get(id);
    if (!p || !p.connected) return;
    const pl = S.players.find((x) => x.padId === id);
    const k = pl && pl.kart;
    const msg = {
      k: 'st',
      phase: S.phase,
      joined: !!pl,
      full: !pl && S.players.length >= MAX_PLAYERS,
      slot: pl ? pl.slot : -1,
      color: pl ? COLORS[pl.slot].main : '#888',
      name: pl ? pl.name : p.name,
      track: tracks[S.trackIdx].name,
      laps: S.laps,
      lap: k ? Math.min(k.lap + 1, S.laps) : 0,
      place: k ? k.place : 0,
      count: S.players.length,
      item: k ? k.item : null,
      finished: k ? k.finished : false,
      cd: S.phase === 'countdown' ? Math.ceil(S.countdown) : 0,
    };
    const str = JSON.stringify(msg);
    if (!force && str === p.lastSent) return;
    p.lastSent = str;
    host.send(id, msg);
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
    const pl = { slot, dev, name, padId: padId || null, kart: null, gone: false };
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

  // ---------------------------------------------------------------- Befehle (Lobby / Ergebnis)
  function command(c, pl) {
    if (c === 'track+' || c === 'track-') {
      if (S.phase !== 'lobby' && S.phase !== 'results') return;
      S.trackIdx = (S.trackIdx + (c === 'track+' ? 1 : tracks.length - 1)) % tracks.length;
      localStorage.setItem('kart.track', S.trackIdx);
      loadTrack();
      if (S.phase === 'results') S.phase = 'lobby';
      SFX.tick();
      Lobby.render();
      pushAllPhones();
    } else if (c === 'laps+' || c === 'laps-') {
      if (S.phase !== 'lobby') return;
      S.laps = Math.max(1, Math.min(9, S.laps + (c === 'laps+' ? 1 : -1)));
      localStorage.setItem('kart.laps', S.laps);
      SFX.tick();
      Lobby.render();
      pushAllPhones();
    } else if (c === 'start') {
      if (S.phase === 'lobby' || S.phase === 'results') startRace();
    } else if (c === 'lobby') {
      if (S.phase === 'results') toLobby();
    } else if (c === 'leave' && pl) {
      if (S.phase === 'lobby') removePlayer(pl);
    }
  }

  function toLobby() {
    S.phase = 'lobby';
    S.karts = [];
    for (const p of S.players) p.kart = null;
    // Spieler, deren Handy weg ist, entfernen
    S.players = S.players.filter((p) => !p.gone);
    // Handys, die waehrend des Rennens dazukamen, jetzt aufnehmen
    for (const [id, ph] of phones) {
      if (ph.connected && !S.players.some((p) => p.padId === id)) addPlayer('pad:' + id, ph.name, id);
    }
    Lobby.show(true);
    Lobby.render();
    pushAllPhones(true);
  }

  // ---------------------------------------------------------------- Strecke laden + rendern
  function loadTrack() {
    currentTrack = tracks[S.trackIdx];
    buildSurface(currentTrack);
    renderLayer();
    renderGroundTexture();
  }

  function strokePath(c, pts, closed) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    if (closed) c.closePath();
    c.stroke();
  }

  function buildSurface(t) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.lineJoin = g.lineCap = 'round';
    if (t.shortcut) {
      g.strokeStyle = '#00ff00';
      g.lineWidth = t.shortcut.width;
      strokePath(g, t.shortcut.points, false);
    }
    g.strokeStyle = '#ff0000';
    g.lineWidth = t.width;
    strokePath(g, t.center, true);
    const data = g.getImageData(0, 0, W, H).data;
    surface = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < surface.length; i++, j += 4) {
      surface[i] = data[j] > 100 ? 1 : data[j + 1] > 100 ? 2 : 0;
    }
  }
  function surfAt(x, y) {
    const xi = x | 0;
    const yi = y | 0;
    if (xi < 0 || yi < 0 || xi >= W || yi >= H) return 0;
    return surface[yi * W + xi];
  }

  // Top-Down-Bild (Lobby, Uebersicht) und Bodentextur fuer die 3D-Ansicht
  function renderLayer() {
    const t = currentTrack;
    const k = Math.max(view.scale, 0.5) * view.dpr;
    layer = document.createElement('canvas');
    layer.width = Math.max(1, Math.round(W * k));
    layer.height = Math.max(1, Math.round(H * k));
    const g = layer.getContext('2d');
    g.scale(k, k);
    paintTrack(g, t, true);
    miniMap = makeMiniMap(t);
  }
  let groundTrackId = null;
  function renderGroundTexture() {
    if (!ground || groundTrackId === currentTrack.id) return;
    groundTrackId = currentTrack.id;
    const max = Math.min(ground.maxTex || 4096, 4096);
    const c = document.createElement('canvas');
    c.width = max;
    c.height = max / 2;
    const g = c.getContext('2d');
    g.scale(c.width / W, c.height / H);
    paintTrack(g, currentTrack, false);
    ground.setTexture(c, W, H, currentTrack.theme);
  }

  function paintTrack(g, t, withTrees) {
    const th = t.theme;

    // Rasen mit Maehstreifen
    g.fillStyle = th.grass;
    g.fillRect(0, 0, W, H);
    g.fillStyle = th.grass2;
    for (let x = 0; x < W; x += 80) g.fillRect(x, 0, 40, H);
    // ein paar Tupfer
    const rnd = mulberry(7 + S.trackIdx);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 300; i++) {
      g.beginPath();
      g.arc(rnd() * W, rnd() * H, 2 + rnd() * 4, 0, Math.PI * 2);
      g.fill();
    }

    g.lineJoin = g.lineCap = 'round';
    // Abkuerzung (Schotter)
    if (t.shortcut) {
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = t.shortcut.width + 8;
      strokePath(g, t.shortcut.points, false);
      g.strokeStyle = th.dirt || '#8a6a3c';
      g.lineWidth = t.shortcut.width;
      strokePath(g, t.shortcut.points, false);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (const [x, y] of t.shortcut.points) {
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(x + (rnd() - 0.5) * t.shortcut.width * 0.8, y + (rnd() - 0.5) * t.shortcut.width * 0.8, 1.5 + rnd() * 2, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    // Randsteine
    g.strokeStyle = th.curbB;
    g.lineWidth = t.width + 14;
    strokePath(g, t.center, true);
    g.strokeStyle = th.curbA;
    g.setLineDash([16, 16]);
    strokePath(g, t.center, true);
    g.setLineDash([]);
    // Asphalt
    g.strokeStyle = th.road;
    g.lineWidth = t.width;
    strokePath(g, t.center, true);
    // Mittellinie
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 3;
    g.setLineDash([22, 26]);
    strokePath(g, t.center, true);
    g.setLineDash([]);
    // Abkuerzung ueber dem Asphalt-Rand nochmal, damit die Einfahrt sichtbar ist
    if (t.shortcut) {
      g.save();
      g.strokeStyle = th.dirt || '#8a6a3c';
      g.lineWidth = t.shortcut.width;
      const sp = t.shortcut.points;
      const mid = sp.slice(Math.floor(sp.length * 0.16), Math.ceil(sp.length * 0.84));
      strokePath(g, mid, false);
      // Reifenspuren
      g.strokeStyle = 'rgba(0,0,0,0.18)';
      g.lineWidth = 3;
      g.setLineDash([30, 12]);
      for (const off of [-9, 9]) {
        g.save();
        g.translate(0, off);
        strokePath(g, mid, false);
        g.restore();
      }
      g.setLineDash([]);
      g.restore();
      // Hinweisschild
      const a = sp[Math.floor(sp.length / 2)];
      g.font = 'bold 15px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillText('ABKUERZUNG', a[0], a[1] - t.shortcut.width / 2 - 8);
    }

    // Start/Ziel: Schachbrett quer zur Fahrbahn
    const [sx, sy] = t.center[0];
    const [nx, ny] = t.normals[0];
    const [dx, dy] = t.dirs[0];
    g.save();
    g.translate(sx, sy);
    g.rotate(Math.atan2(ny, nx));
    const cells = 10;
    const cw = t.width / cells;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < 2; j++) {
        g.fillStyle = (i + j) % 2 ? '#111' : '#fff';
        g.fillRect(-t.width / 2 + i * cw, -cw + j * cw, cw, cw);
      }
    }
    g.restore();
    // Startplaetze
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 2;
    for (const s of t.grid) {
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.angle);
      g.beginPath();
      g.moveTo(14, -12);
      g.lineTo(18, -12);
      g.lineTo(18, 12);
      g.lineTo(14, 12);
      g.stroke();
      g.restore();
    }
    // Pfeile in Fahrtrichtung an ein paar Stellen
    g.fillStyle = 'rgba(255,255,255,0.22)';
    const n = t.center.length;
    for (let f = 0.08; f < 1; f += 0.2) {
      const i = Math.floor(f * n);
      const [px, py] = t.center[i];
      const [ddx, ddy] = t.dirs[i];
      g.save();
      g.translate(px, py);
      g.rotate(Math.atan2(ddy, ddx));
      g.beginPath();
      g.moveTo(14, 0);
      g.lineTo(-8, -10);
      g.lineTo(-3, 0);
      g.lineTo(-8, 10);
      g.closePath();
      g.fill();
      g.restore();
    }
    void dx;
    void dy;

    // Hindernisse
    for (const o of t.obstacles) {
      if (!withTrees) {
        // in 3D stehen Baeume als Figuren da, auf dem Boden nur ihr Schatten
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.beginPath();
        g.ellipse(o.x + 4, o.y + 4, o.r * 1.05, o.r * 0.95, 0, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(o.x + 5, o.y + 6, o.r, o.r * 0.9, 0, 0, Math.PI * 2);
      g.fill();
      if (o.kind === 'tree') {
        g.fillStyle = '#1f5e2a';
        g.beginPath();
        g.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#2f7d39';
        g.beginPath();
        g.arc(o.x - o.r * 0.25, o.y - o.r * 0.25, o.r * 0.7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#4a9b4f';
        g.beginPath();
        g.arc(o.x - o.r * 0.4, o.y - o.r * 0.4, o.r * 0.35, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = '#7a756d';
        g.beginPath();
        g.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#9b958c';
        g.beginPath();
        g.arc(o.x - o.r * 0.3, o.y - o.r * 0.3, o.r * 0.55, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  function mulberry(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- Rennen
  function startRace() {
    if (!S.players.length) {
      Lobby.flash('Erst mitmachen: Handy verbinden, am Gamepad A druecken oder W / Pfeil-hoch.');
      return;
    }
    loadTrack();
    const t = currentTrack;
    S.karts = S.players.map((pl, i) => {
      const g = t.grid[i];
      const k = {
        pl,
        x: g.x,
        y: g.y,
        angle: g.angle,
        vx: 0,
        vy: 0,
        lap: 0,
        nextCp: 0,
        idx: t.center.length - 4,
        frac: 0.99,
        place: i + 1,
        finished: false,
        finishTime: 0,
        lapStart: 0,
        lapTimes: [],
        best: Infinity,
        item: null,
        boost: 0,
        mini: 0,
        miniLevel: 0,
        spin: 0,
        spinDir: 1,
        drift: false,
        driftDir: 0,
        driftCharge: 0,
        wrong: 0,
        steerVis: 0,
        surf: 1,
        bumpCd: 0,
      };
      pl.kart = k;
      return k;
    });
    S.oils = [];
    S.particles = [];
    S.boxes = t.items.map((b) => ({ x: b.x, y: b.y, active: true, t: 0 }));
    S.time = 0;
    S.finishOrder = [];
    S.endTimer = 0;
    S.countdown = 3.999;
    S.lastCd = 4;
    S.phase = 'countdown';
    S.banner = null;
    Lobby.show(false);
    pushAllPhones(true);
  }

  function rollItem(k) {
    // Wer hinten liegt, bekommt oefter den Turbo
    const n = S.karts.length;
    const behind = n > 1 ? (k.place - 1) / (n - 1) : 0.5;
    const pBoost = 0.35 + behind * 0.5;
    return Math.random() < pBoost ? 'boost' : 'oil';
  }

  function useItem(k) {
    if (!k.item || k.spin > 0) return;
    if (k.item === 'boost') {
      k.boost = 1.4;
      SFX.boost();
    } else if (k.item === 'oil') {
      const fx = Math.cos(k.angle);
      const fy = Math.sin(k.angle);
      S.oils.push({ x: k.x - fx * 30, y: k.y - fy * 30, t: 20, owner: k, age: 0, r: 17, rot: Math.random() * 6 });
      if (S.oils.length > 12) S.oils.shift();
      SFX.oil();
    }
    k.item = null;
  }

  function nearestIndex(k) {
    const c = currentTrack.center;
    const n = c.length;
    let best = k.idx;
    let bd = Infinity;
    for (let o = -30; o <= 30; o++) {
      const i = (k.idx + o + n) % n;
      const d = (c[i][0] - k.x) ** 2 + (c[i][1] - k.y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (bd > 110 * 110) {
      // weit weg (Abkuerzung, Rasen): global suchen
      for (let i = 0; i < n; i++) {
        const d = (c[i][0] - k.x) ** 2 + (c[i][1] - k.y) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    return best;
  }

  function updateKart(k, dt) {
    const t = currentTrack;
    const running = S.phase === 'race';
    const inp = input.state(k.pl.dev);
    let gas = 0;
    let brake = 0;
    let steer = 0;
    let driftBtn = false;
    if (running && !k.finished) {
      gas = inp.a;
      brake = inp.b;
      steer = inp.x;
      driftBtn = inp.c > 0.5;
      if (input.pressed(k.pl.dev, 'd')) useItem(k);
    } else if (k.finished) {
      brake = 0.25; // Auslaufen
    }
    if (S.phase === 'countdown') {
      gas = 0;
      brake = 0;
    }

    const fx = Math.cos(k.angle);
    const fy = Math.sin(k.angle);
    let fwd = k.vx * fx + k.vy * fy;
    let lat = -k.vx * fy + k.vy * fx;
    const surf = surfAt(k.x, k.y);
    k.surf = surf;

    let maxF = 330 * (surf === 0 ? 0.42 : surf === 2 ? 0.72 : 1);
    if (k.boost > 0) maxF = Math.max(maxF, 330) * 1.5;
    else if (k.mini > 0) maxF *= k.miniLevel === 2 ? 1.35 : 1.22;

    if (k.spin > 0) {
      k.spin -= dt;
      k.angle += k.spinDir * 11 * dt;
      fwd *= Math.pow(0.25, dt);
      lat *= Math.pow(0.25, dt);
      gas = brake = steer = 0;
      driftBtn = false;
      k.drift = false;
    }

    // Gas / Bremse
    if (k.boost > 0) fwd += 900 * dt;
    else if (gas > 0 && fwd < maxF) fwd += (fwd < 0 ? 700 : 400) * gas * dt;
    if (k.mini > 0 && fwd < maxF) fwd += 500 * dt;
    if (brake > 0) {
      if (fwd > 5) fwd -= 650 * brake * dt;
      else if (fwd > -110) fwd -= 260 * brake * dt;
    }
    // Rollwiderstand
    fwd -= fwd * (surf === 0 ? 1.4 : 0.35) * dt;
    if (gas === 0 && brake === 0 && k.boost <= 0) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 90 * dt);
    if (fwd > maxF) fwd += (maxF - fwd) * Math.min(1, 2.5 * dt);

    // Lenken + Driften
    const speedF = Math.min(1, Math.abs(fwd) / 130);
    let turn = 2.4 * steer * speedF * Math.sign(fwd || 1);
    if (!k.drift && driftBtn && Math.abs(steer) > 0.25 && fwd > 140 && surf !== 0) {
      k.drift = true;
      k.driftDir = Math.sign(steer);
      k.driftCharge = 0;
    }
    if (k.drift) {
      if (!driftBtn || fwd < 90 || surf === 0) {
        if (driftBtn === false && k.driftCharge > 0.6) {
          k.miniLevel = k.driftCharge > 1.5 ? 2 : 1;
          k.mini = k.miniLevel === 2 ? 1.0 : 0.55;
          SFX.boost();
        }
        k.drift = false;
      } else {
        turn = speedF * (k.driftDir * 1.5 + steer * 0.8);
        k.driftCharge += dt * (0.7 + 0.5 * Math.abs(steer));
        if (Math.random() < 0.7) spark(k);
      }
    }
    k.steerVis += (steer - k.steerVis) * Math.min(1, dt * 10);

    // Haftung: Querbewegung abbauen
    const grip = k.drift ? 2.4 : k.spin > 0 ? 1 : surf === 0 ? 5 : 11;
    lat *= Math.exp(-grip * dt);

    k.vx = fx * fwd - fy * lat;
    k.vy = fy * fwd + fx * lat;
    k.angle += turn * dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;

    if (k.boost > 0) {
      k.boost -= dt;
      flame(k, '#ffb22e');
    }
    if (k.mini > 0) {
      k.mini -= dt;
      flame(k, k.miniLevel === 2 ? '#ff7a1a' : '#5cc8ff');
    }
    if (k.bumpCd > 0) k.bumpCd -= dt;
    if (surf === 0 && Math.abs(fwd) > 60 && Math.random() < 0.3) dust(k, '#6b8f3a');
    if (surf === 2 && Math.abs(fwd) > 60 && Math.random() < 0.3) dust(k, '#a0814f');

    // Weltrand
    const m = KART_R;
    if (k.x < m) { k.x = m; k.vx = Math.abs(k.vx) * 0.4; }
    if (k.x > W - m) { k.x = W - m; k.vx = -Math.abs(k.vx) * 0.4; }
    if (k.y < m) { k.y = m; k.vy = Math.abs(k.vy) * 0.4; }
    if (k.y > H - m) { k.y = H - m; k.vy = -Math.abs(k.vy) * 0.4; }

    // Baeume / Felsen
    for (const o of t.obstacles) {
      const dx = k.x - o.x;
      const dy = k.y - o.y;
      const d = Math.hypot(dx, dy);
      const min = o.r + KART_R - 3;
      if (d < min && d > 0) {
        const nx = dx / d;
        const ny = dy / d;
        k.x = o.x + nx * min;
        k.y = o.y + ny * min;
        const vn = k.vx * nx + k.vy * ny;
        if (vn < 0) {
          k.vx -= 1.5 * vn * nx;
          k.vy -= 1.5 * vn * ny;
          k.vx *= 0.6;
          k.vy *= 0.6;
          if (vn < -80 && k.bumpCd <= 0) {
            SFX.bump();
            buzz(k.pl, 60);
            k.bumpCd = 0.3;
          }
        }
      }
    }

    // Item-Kisten
    for (const b of S.boxes) {
      if (!b.active) continue;
      if (Math.hypot(k.x - b.x, k.y - b.y) < 22) {
        b.active = false;
        b.t = 4;
        if (!k.item) {
          k.item = rollItem(k);
          SFX.item();
        }
      }
    }
    // Oel
    for (const o of S.oils) {
      if (o.dead) continue;
      if (o.owner === k && o.age < 0.8) continue;
      if (Math.hypot(k.x - o.x, k.y - o.y) < o.r + 6 && k.spin <= 0) {
        k.spin = 1.1;
        k.spinDir = Math.random() < 0.5 ? -1 : 1;
        k.boost = 0;
        k.mini = 0;
        o.dead = true;
        SFX.spin();
        buzz(k.pl, 300);
      }
    }

    // Fortschritt / Runden
    if (S.phase === 'race' && !k.finished) {
      const n = t.center.length;
      const prevFrac = k.frac;
      k.idx = nearestIndex(k);
      k.frac = k.idx / n;
      if (k.nextCp < t.cps.length) {
        const cp = t.cps[k.nextCp];
        let d = k.frac - cp;
        if (d < -0.5) d += 1;
        if (d >= 0 && d < 0.08) k.nextCp++;
      } else if (prevFrac > 0.75 && k.frac < 0.25) {
        // Ziellinie ueberquert
        const lapTime = S.time - k.lapStart;
        k.lapTimes.push(lapTime);
        k.best = Math.min(k.best, lapTime);
        k.lapStart = S.time;
        k.lap++;
        k.nextCp = 0;
        if (k.lap >= S.laps) {
          k.finished = true;
          k.finishTime = S.time;
          S.finishOrder.push(k);
          SFX.finish();
          buzz(k.pl, 200);
          k.banner = { text: 'Ziel! Platz ' + S.finishOrder.length, color: '#ffd23f', t: 4 };
          if (S.finishOrder.length === 1) S.endTimer = 25;
        } else {
          SFX.lap();
          if (k.lap === S.laps - 1) k.banner = { text: 'Letzte Runde!', color: '#ffd23f', t: 1.8 };
          else k.banner = { text: 'Runde ' + (k.lap + 1), color: '#fff', t: 1.2 };
        }
      }
      // Falsche Richtung
      const [ddx, ddy] = t.dirs[k.idx];
      if (k.vx * ddx + k.vy * ddy < -60) k.wrong += dt;
      else k.wrong = Math.max(0, k.wrong - dt * 2);
    }
  }

  function collideKarts() {
    const ks = S.karts;
    for (let i = 0; i < ks.length; i++) {
      for (let j = i + 1; j < ks.length; j++) {
        const a = ks[i];
        const b = ks[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = KART_R * 2;
        if (d < min && d > 0.01) {
          const nx = dx / d;
          const ny = dy / d;
          const push = (min - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const imp = -rv * 0.9;
            a.vx -= nx * imp * 0.5;
            a.vy -= ny * imp * 0.5;
            b.vx += nx * imp * 0.5;
            b.vy += ny * imp * 0.5;
            if (imp > 60 && a.bumpCd <= 0) {
              SFX.bump();
              a.bumpCd = b.bumpCd = 0.25;
            }
          }
        }
      }
    }
  }

  function computePlaces() {
    const score = (k) => {
      if (k.finished) return 1000 - S.finishOrder.indexOf(k);
      const t = currentTrack;
      let f = k.frac;
      const nextCp = t.cps[k.nextCp];
      if (nextCp != null && f > nextCp + 0.12) f -= 1; // noch vor der Ziellinie
      return k.lap + f;
    };
    const sorted = S.karts.slice().sort((a, b) => score(b) - score(a));
    sorted.forEach((k, i) => (k.place = i + 1));
  }

  function showBanner(text, color, dur) {
    S.banner = { text, color: color || '#fff', t: dur || 2, all: true };
  }

  // ---------------------------------------------------------------- Partikel
  function spark(k) {
    const back = -16;
    const fx = Math.cos(k.angle);
    const fy = Math.sin(k.angle);
    const c = k.driftCharge > 1.5 ? '#ff8a1f' : k.driftCharge > 0.6 ? '#4fc3ff' : '#dddddd';
    for (const side of [-1, 1]) {
      S.particles.push({
        x: k.x + fx * back - fy * side * 8,
        y: k.y + fy * back + fx * side * 8,
        vx: (Math.random() - 0.5) * 60 - fx * 40,
        vy: (Math.random() - 0.5) * 60 - fy * 40,
        t: 0.25,
        max: 0.25,
        c,
        r: 2.2,
      });
    }
  }
  function flame(k, c) {
    const fx = Math.cos(k.angle);
    const fy = Math.sin(k.angle);
    S.particles.push({
      x: k.x - fx * 17,
      y: k.y - fy * 17,
      vx: -fx * 120 + (Math.random() - 0.5) * 40,
      vy: -fy * 120 + (Math.random() - 0.5) * 40,
      t: 0.22,
      max: 0.22,
      c,
      r: 4,
    });
  }
  function dust(k, c) {
    S.particles.push({ x: k.x, y: k.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, t: 0.5, max: 0.5, c, r: 5 });
  }

  // ---------------------------------------------------------------- Hauptschleife
  function step(dt) {
    input.update();
    handleGlobalInput();

    if (S.phase === 'countdown') {
      S.countdown -= dt;
      const c = Math.ceil(S.countdown);
      if (c !== S.lastCd) {
        S.lastCd = c;
        if (c > 0) SFX.beep();
        pushAllPhones();
      }
      if (S.countdown <= 0) {
        S.phase = 'race';
        SFX.go();
        showBanner('LOS!', '#fff', 0.8);
        pushAllPhones(true);
      }
    }
    if (S.phase === 'race') S.time += dt;

    if (S.phase === 'countdown' || S.phase === 'race' || S.phase === 'results') {
      for (const k of S.karts) {
        updateKart(k, dt);
        updateCamera(k, dt);
        if (k.banner) k.banner.t -= dt;
      }
      collideKarts();
      for (const b of S.boxes) {
        if (!b.active) {
          b.t -= dt;
          if (b.t <= 0) b.active = true;
        }
      }
      for (const o of S.oils) {
        o.age += dt;
        o.t -= dt;
      }
      S.oils = S.oils.filter((o) => !o.dead && o.t > 0);
    }
    if (S.phase === 'race') {
      computePlaces();
      if (S.finishOrder.length) {
        S.endTimer -= dt;
        const allDone = S.karts.every((k) => k.finished || (k.pl.gone && !k.pl.padId));
        if (allDone || S.endTimer <= 0) endRace();
      }
    }
    for (const p of S.particles) {
      p.t -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    S.particles = S.particles.filter((p) => p.t > 0);
    if (S.particles.length > 600) S.particles.splice(0, S.particles.length - 600);
    if (S.banner) {
      S.banner.t -= dt;
      if (S.banner.t <= 0) S.banner = null;
    }
    if (S.escArmed > 0) S.escArmed -= dt;
  }

  function endRace() {
    computePlaces();
    S.phase = 'results';
    Results.show();
    pushAllPhones(true);
  }

  // Eingaben ausserhalb des Fahrens: mitmachen, Strecke waehlen, starten
  function handleGlobalInput() {
    if (S.phase === 'lobby') {
      for (const d of input.list()) {
        if (d.kind === 'phone') continue;
        const pl = S.players.find((p) => p.dev === d.key);
        if (!pl) {
          if (d.presses.a) addPlayer(d.key, d.kind === 'keyboard' ? d.label.replace('Tastatur ', '') : d.label);
        } else {
          if (d.presses.b) removePlayer(pl);
          else if (d.presses.d || d.presses.start) startRace();
          else if (d.presses.right) command('track+');
          else if (d.presses.left) command('track-');
        }
      }
      // Handys: Item-Taste = Start
      for (const pl of S.players) {
        if (pl.padId && input.pressed(pl.dev, 'start')) startRace();
      }
    } else if (S.phase === 'results') {
      for (const pl of S.players) {
        if (input.pressed(pl.dev, 'start') || (input.pressed(pl.dev, 'd') && Results.age() > 2)) {
          toLobby();
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- Zeichnen
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    if (ground) ground.resize(canvas.width, canvas.height);
    const scale = Math.min(cw / W, ch / H);
    view = { scale, ox: (cw - W * scale) / 2, oy: (ch - H * scale) / 2, dpr, cw, ch };
    if (currentTrack) renderLayer();
  }

  // Aufteilung des Bildschirms: ein Bereich pro Spieler, Karte in der Mitte
  function layout(n, cw, ch) {
    const g = 4; // Trennlinie
    const views = [];
    let map;
    let overview = null;
    if (n <= 1) {
      views.push({ x: 0, y: 0, w: cw, h: ch });
      const s = Math.min(cw, ch) * 0.3;
      map = { x: cw - s * 1.6 - 16, y: ch - s - 16, w: s * 1.6, h: s };
    } else if (n === 2) {
      const w = (cw - g) / 2;
      views.push({ x: 0, y: 0, w, h: ch }, { x: w + g, y: 0, w, h: ch });
      const mw = Math.min(cw * 0.26, ch * 0.42);
      map = { x: cw / 2 - mw / 2, y: ch * 0.04, w: mw, h: mw * 0.5625 };
    } else {
      const w = (cw - g) / 2;
      const h = (ch - g) / 2;
      views.push({ x: 0, y: 0, w, h }, { x: w + g, y: 0, w, h }, { x: 0, y: h + g, w, h });
      if (n === 4) views.push({ x: w + g, y: h + g, w, h });
      else overview = { x: w + g, y: h + g, w, h };
      const mw = Math.min(cw * 0.22, ch * 0.36);
      map = { x: cw / 2 - mw / 2, y: ch / 2 - (mw * 0.5625) / 2, w: mw, h: mw * 0.5625 };
    }
    return { views, map, overview };
  }

  // Kamera folgt dem Kart von hinten, Blickrichtung wird weich nachgezogen
  const CAM_DIST = 100;
  const CAM_H = 34;
  function updateCamera(k, dt) {
    if (k.camYaw == null) k.camYaw = k.angle;
    let d = k.angle - k.camYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    k.camYaw += d * Math.min(1, dt * (k.spin > 0 ? 1.2 : 5));
  }

  function setupCam(k, vp) {
    const cam = k.cam || (k.cam = new KartCamera());
    const focal = Math.max(vp.w * 0.62, vp.h * 0.78);
    const fx = Math.cos(k.camYaw);
    const fy = Math.sin(k.camYaw);
    const alpha = Math.atan((0.24 * vp.h) / focal); // Kart sitzt im unteren Drittel
    const pitch = Math.atan((CAM_H - 8) / CAM_DIST) - alpha;
    cam.setup(k.x - fx * CAM_DIST, k.y - fy * CAM_DIST, CAM_H, k.camYaw, pitch, focal);
    return cam;
  }

  function draw() {
    const { dpr, cw, ch } = view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const racing = S.phase !== 'lobby' && S.karts.length && ground;
    glCanvas.style.visibility = racing ? 'visible' : 'hidden';
    if (!racing) {
      // Lobby (oder kein WebGL): Strecke von oben
      ctx.fillStyle = '#16181d';
      ctx.fillRect(0, 0, cw, ch);
      drawTopDown({ x: 0, y: 0, w: cw, h: ch });
      if (S.phase !== 'lobby') drawHudTopDown();
      return;
    }
    const L = layout(S.karts.length, cw, ch);
    ground.clear(0.09, 0.1, 0.12);
    S.karts.forEach((k, i) => {
      const vp = L.views[i];
      const cam = setupCam(k, vp);
      ground.draw(cam, { x: Math.round(vp.x * dpr), y: Math.round(vp.y * dpr), w: Math.round(vp.w * dpr), h: Math.round(vp.h * dpr) }, FOG_FAR, dpr);
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();
      ctx.translate(vp.x + vp.w / 2, vp.y + vp.h / 2);
      drawScene(cam, vp, k);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();
      drawViewHud(k, vp);
      ctx.restore();
    });
    // Trennlinien
    ctx.fillStyle = '#111317';
    if (L.views.length >= 2) ctx.fillRect(cw / 2 - 2, 0, 4, ch);
    if (L.views.length >= 3) ctx.fillRect(0, ch / 2 - 2, cw, 4);
    if (L.overview) {
      ctx.fillStyle = '#16181d';
      ctx.fillRect(L.overview.x, L.overview.y, L.overview.w, L.overview.h);
      drawTopDown(L.overview);
    }
    drawMap(L.map);
    drawGlobalHud();
  }

  const FOG_FAR = 1150;

  // ------------------------------------------------ 3D-Szene (Canvas 2D ueber dem WebGL-Boden)
  function fogAlpha(z) {
    const a = Math.min(1, Math.max(0, (z - FOG_FAR * 0.45) / (FOG_FAR * 0.55)));
    return 1 - a * 0.85;
  }

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return `rgb(${r},${g},${b})`;
  }

  // flaches Polygon auf dem Boden (Kreis/Ellipse um x,y)
  function groundEllipse(cam, x, y, rx, ry, rot, steps) {
    const pts = [];
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      const p = cam.project(x + lx * c - ly * s, y + lx * s + ly * c, 0.3);
      if (!p) return null;
      pts.push(p);
    }
    return pts;
  }
  function fillPoly(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
  }

  function drawScene(cam, vp, me) {
    const t = currentTrack;
    const halfW = vp.w / 2 + 80;
    const items = [];
    const now = performance.now() / 1000;
    const visible = (x, y, pad) => {
      const p = cam.project(x, y, 0);
      if (!p || p.z > FOG_FAR + 50) return null;
      if (Math.abs(p.x) > halfW + (pad || 0) * p.s) return null;
      return p;
    };

    // Bodendekor zuerst: Oel und Schatten
    for (const o of S.oils) {
      if (!visible(o.x, o.y, o.r)) continue;
      const pts = groundEllipse(cam, o.x, o.y, o.r, o.r * 0.75, o.rot, 12);
      if (!pts) continue;
      ctx.globalAlpha = Math.min(1, o.t / 2);
      ctx.fillStyle = '#121214';
      fillPoly(pts);
      const sheen = groundEllipse(cam, o.x - o.r * 0.25, o.y - o.r * 0.15, o.r * 0.4, o.r * 0.16, o.rot + 0.4, 8);
      if (sheen) {
        ctx.fillStyle = 'rgba(140,90,255,0.45)';
        fillPoly(sheen);
      }
    }
    ctx.globalAlpha = 1;
    for (const k of S.karts) {
      if (!visible(k.x, k.y, 20)) continue;
      const pts = groundEllipse(cam, k.x + 2, k.y + 2, 19, 13, k.angle, 10);
      if (!pts) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      fillPoly(pts);
    }

    // Objekte sammeln und von hinten nach vorne zeichnen
    const myZ = cam.depth(me.x, me.y, 0);
    for (const o of t.obstacles) {
      const p = visible(o.x, o.y, o.r * 2);
      if (p && p.z > 18) items.push({ z: p.z, f: () => drawTree(cam, o, p, p.z < myZ - 10) });
    }
    for (const b of S.boxes) {
      if (!b.active) continue;
      const p = cam.project(b.x, b.y, 11);
      if (p && p.z < FOG_FAR && Math.abs(p.x) < halfW) items.push({ z: p.z, f: () => drawBox3D(p, now) });
    }
    for (const k of S.karts) {
      const p = visible(k.x, k.y, 30);
      if (p) items.push({ z: p.z, f: () => drawKart3D(cam, k, k === me, me) });
    }
    for (const q of S.particles) {
      const p = cam.project(q.x, q.y, 4);
      if (p && p.z < FOG_FAR && p.z > myZ - 15 && Math.abs(p.x) < halfW) items.push({ z: p.z - 1, f: () => drawParticle(q, p) });
    }
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.f();
    ctx.globalAlpha = 1;
  }

  function drawParticle(q, p) {
    ctx.globalAlpha = Math.max(0, q.t / q.max) * fogAlpha(p.z);
    ctx.fillStyle = q.c;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.8, q.r * 1.2 * p.s), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawTree(cam, o, base, inFront) {
    const s = base.s;
    ctx.globalAlpha = fogAlpha(base.z) * (inFront ? 0.3 : 1);
    if (o.kind === 'tree') {
      const h = o.r * 3.4 * s;
      const w = o.r * 2.1 * s;
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(base.x - w * 0.09, base.y - h * 0.45, w * 0.18, h * 0.45);
      const blobs = [
        [0, 0.55, 0.5, '#1f5e2a'],
        [-0.2, 0.68, 0.36, '#2a7334'],
        [0.18, 0.72, 0.34, '#2a7334'],
        [-0.05, 0.85, 0.3, '#3a8a43'],
        [-0.12, 0.9, 0.14, '#5aaa5d'],
      ];
      for (const [dx, dy, r, c] of blobs) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(base.x + dx * w, base.y - dy * h, r * w, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const r = o.r * s;
      ctx.fillStyle = '#6f6a62';
      ctx.beginPath();
      ctx.ellipse(base.x, base.y - r * 0.55, r * 1.1, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9b958c';
      ctx.beginPath();
      ctx.ellipse(base.x - r * 0.3, base.y - r * 0.85, r * 0.55, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBox3D(p, now) {
    const size = 17 * p.s;
    const spin = Math.cos(now * 2.5);
    ctx.save();
    ctx.globalAlpha = fogAlpha(p.z);
    ctx.translate(p.x, p.y + Math.sin(now * 3) * 2 * p.s);
    ctx.scale(Math.max(0.25, Math.abs(spin)), 1);
    const hue = (now * 120) % 360;
    ctx.fillStyle = `hsl(${hue},85%,60%)`;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, 2.5 * p.s);
    ctx.beginPath();
    ctx.rect(-size / 2, -size / 2, size, size);
    ctx.fill();
    ctx.stroke();
    if (size > 8) {
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(size * 0.7)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, size * 0.04);
    }
    ctx.restore();
  }

  // Kart als kleines 3D-Modell aus Quadern
  const KART_BOXES = [
    // [x0,x1, y0,y1, z0,z1, farbe] farbe: 'main' | 'dark' | 'tire' | 'seat' | hex
    [-15, 15, -9, 9, 2, 6, 'dark'], // Boden
    [-12, 11, -7.5, 7.5, 6, 8.5, 'main'], // Verkleidung
    [12, 17, -10, 10, 2, 5, 'dark'], // Frontschuerze
    [-17, -14, -10, 10, 9, 12, 'dark'], // Heckfluegel
    [-16, -14, -5, -3, 6, 9, 'dark'],
    [-16, -14, 3, 5, 6, 9, 'dark'],
    [-14, -6, -13, -8.5, 0, 8, 'tire'], // Hinterraeder
    [-14, -6, 8.5, 13, 0, 8, 'tire'],
    [6, 12, -12, -8.5, 0, 6.5, 'tire'], // Vorderraeder
    [6, 12, 8.5, 12, 0, 6.5, 'tire'],
    [-9, -2, -5, 5, 8.5, 15, 'seat'], // Sitz / Fahrer
    [2, 4, -2.5, 2.5, 8, 12, 'tire'], // Lenksaeule
  ];
  const FACES = [
    // Eckindizes (x0/x1, y0/y1, z0/z1 als Bits) und Normale
    [[0, 2, 6, 4], [-1, 0, 0]],
    [[1, 5, 7, 3], [1, 0, 0]],
    [[0, 4, 5, 1], [0, -1, 0]],
    [[2, 3, 7, 6], [0, 1, 0]],
    [[0, 1, 3, 2], [0, 0, -1]],
    [[4, 6, 7, 5], [0, 0, 1]],
  ];

  function drawKart3D(cam, k, isMe, me) {
    const col = COLORS[k.pl.slot];
    const c = Math.cos(k.angle);
    const s = Math.sin(k.angle);
    const colors = { main: col.main, dark: col.dark, tire: '#1b1b1d', seat: '#2c2c32' };
    const faces = [];
    const steer = (k.steerVis || 0) * 0.4;
    for (const b of KART_BOXES) {
      const [x0, x1, y0, y1, z0, z1, cname] = b;
      const isFrontWheel = cname === 'tire' && x0 === 6;
      const cxw = (x0 + x1) / 2;
      const cyw = (y0 + y1) / 2;
      const corners = [];
      for (let i = 0; i < 8; i++) {
        let lx = i & 1 ? x1 : x0;
        let ly = i & 2 ? y1 : y0;
        const lz = i & 4 ? z1 : z0;
        if (isFrontWheel) {
          // Vorderrad mitlenken
          const dx = lx - cxw;
          const dy = ly - cyw;
          lx = cxw + dx * Math.cos(steer) - dy * Math.sin(steer);
          ly = cyw + dx * Math.sin(steer) + dy * Math.cos(steer);
        }
        const wx = k.x + lx * c - ly * s;
        const wy = k.y + lx * s + ly * c;
        corners.push([wx, wy, lz]);
      }
      const proj = corners.map((p) => cam.project(p[0], p[1], p[2]));
      if (proj.some((p) => !p)) continue;
      for (const [idx, n] of FACES) {
        const nx = n[0] * c - n[1] * s;
        const ny = n[0] * s + n[1] * c;
        const nz = n[2];
        const fc = idx.reduce((a, i) => [a[0] + corners[i][0] / 4, a[1] + corners[i][1] / 4, a[2] + corners[i][2] / 4], [0, 0, 0]);
        const vx = fc[0] - cam.x;
        const vy = fc[1] - cam.y;
        const vz = fc[2] - cam.z;
        if (nx * vx + ny * vy + nz * vz >= 0) continue; // Rueckseite
        // Licht von schraeg oben
        const light = 0.62 + 0.38 * Math.max(0, nz) + 0.18 * Math.max(0, nx * 0.6 - ny * 0.8);
        faces.push({ z: cam.depth(fc[0], fc[1], fc[2]), pts: idx.map((i) => proj[i]), color: shade(colors[cname] || cname, light) });
      }
    }
    faces.sort((a, b) => b.z - a.z);
    const base = cam.project(k.x, k.y, 0);
    ctx.globalAlpha = (k.pl.gone ? 0.5 : 1) * (base ? fogAlpha(base.z) : 1);
    // Karts zwischen Kamera und eigenem Kart durchsichtig, damit sie nicht die Sicht versperren
    if (!isMe && base && base.z < cam.depth(me.x, me.y, 0) - 12) ctx.globalAlpha *= 0.35;
    if (k.spin > 0 && Math.floor(k.spin * 12) % 2 === 0) ctx.globalAlpha *= 0.6;
    for (const f of faces) {
      ctx.fillStyle = f.color;
      fillPoly(f.pts);
    }
    // Helm
    const hx = k.x - 5.5 * c;
    const hy = k.y - 5.5 * s;
    const hp = cam.project(hx, hy, 18);
    if (hp) {
      const r = 5.2 * hp.s;
      ctx.fillStyle = '#fafafa';
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col.main;
      ctx.fillRect(hp.x - r, hp.y - r * 0.15, r * 2, r * 0.3);
      // Visier nur sichtbar, wenn das Kart zur Kamera schaut
      const facing = Math.cos(k.angle) * cam.F[0] + Math.sin(k.angle) * cam.F[1];
      if (facing < 0.2) {
        ctx.fillStyle = '#222';
        const off = -Math.sign(Math.cos(k.angle) * cam.R[0] + Math.sin(k.angle) * cam.R[1]) * 0;
        ctx.beginPath();
        ctx.ellipse(hp.x + off, hp.y - r * 0.05, r * 0.75 * Math.min(1, -facing + 0.5), r * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Namensschild ueber den anderen
    if (!isMe) {
      const tp = cam.project(k.x, k.y, 30);
      if (tp && tp.z < 700 && base && base.z > cam.depth(me.x, me.y, 0) + 20) {
        ctx.font = `bold ${Math.round(Math.max(11, Math.min(18, 14 * tp.s * 3)))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.fillStyle = col.main;
        ctx.strokeText(k.pl.name, tp.x, tp.y);
        ctx.fillText(k.pl.name, tp.x, tp.y);
      }
    }
  }

  // ------------------------------------------------ Anzeigen pro Spieler
  function drawViewHud(k, vp) {
    const col = COLORS[k.pl.slot];
    const sc = Math.max(0.65, Math.min(1.3, vp.h / 520));
    // Anzeigen an der Aussenseite, damit die Karte in der Mitte nichts verdeckt
    const right = vp.x > 0 && vp.x + vp.w >= view.cw - 1 && S.karts.length > 1;
    const ax = right ? vp.x + vp.w - 20 * sc : vp.x + 20 * sc;
    const y = vp.y;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.lineWidth = 6 * sc;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.font = `900 ${Math.round(64 * sc)}px system-ui, sans-serif`;
    ctx.fillStyle = col.main;
    const placeTxt = k.place + '.';
    ctx.strokeText(placeTxt, ax, y + 68 * sc);
    ctx.fillText(placeTxt, ax, y + 68 * sc);
    ctx.font = `700 ${Math.round(17 * sc)}px system-ui, sans-serif`;
    ctx.lineWidth = 4 * sc;
    ctx.fillStyle = '#fff';
    ctx.strokeText(k.pl.name, ax, y + 94 * sc);
    ctx.fillText(k.pl.name, ax, y + 94 * sc);
    const lapTxt = k.finished ? 'Ziel! ' + fmtTime(k.finishTime) : 'Runde ' + Math.min(k.lap + 1, S.laps) + '/' + S.laps;
    ctx.font = `600 ${Math.round(16 * sc)}px system-ui, sans-serif`;
    ctx.fillStyle = '#e6e6e6';
    ctx.strokeText(lapTxt, ax, y + 116 * sc);
    ctx.fillText(lapTxt, ax, y + 116 * sc);
    // Item-Feld unter der Runde
    const is = 58 * sc;
    const ix = right ? ax - is : ax;
    const iy = y + 128 * sc;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ix, iy, is, is, 10 * sc);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (k.item) drawItemIcon(k.item, ix + is / 2, iy + is / 2, is * 0.8);
    // Mitte: Countdown, Meldungen
    const mx = vp.x + vp.w / 2;
    const my = y + vp.h * 0.36;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (S.phase === 'countdown') {
      const c = Math.ceil(S.countdown);
      const f = S.countdown - Math.floor(S.countdown);
      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(1 + f * 0.4, 1 + f * 0.4);
      ctx.font = `900 ${Math.round(120 * sc)}px system-ui, sans-serif`;
      ctx.lineWidth = 10 * sc;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.fillStyle = c === 1 ? '#ffd23f' : '#fff';
      ctx.strokeText(String(c), 0, 0);
      ctx.fillText(String(c), 0, 0);
      ctx.restore();
    }
    let msg = null;
    let msgColor = '#fff';
    if (S.banner && S.banner.all) {
      msg = S.banner.text;
      msgColor = S.banner.color;
    }
    if (k.banner && k.banner.t > 0) {
      msg = k.banner.text;
      msgColor = k.banner.color;
    }
    if (k.wrong > 1 && S.phase === 'race' && !k.finished) {
      msg = 'Falsche Richtung!';
      msgColor = '#ff5252';
    }
    if (k.pl.gone) {
      msg = 'Verbindung weg';
      msgColor = '#fff';
    }
    if (msg) {
      ctx.font = `900 ${Math.round(46 * sc)}px system-ui, sans-serif`;
      ctx.lineWidth = 8 * sc;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.fillStyle = msgColor;
      ctx.strokeText(msg, mx, my);
      ctx.fillText(msg, mx, my);
    }
    // Drift-Ladeanzeige
    if (k.drift) {
      const lvl = k.driftCharge > 1.5 ? 2 : k.driftCharge > 0.6 ? 1 : 0;
      const bw = 120 * sc;
      const fill = Math.min(1, k.driftCharge / 1.5);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(mx - bw / 2, y + vp.h - 34 * sc, bw, 12 * sc);
      ctx.fillStyle = lvl === 2 ? '#ff8a1f' : lvl === 1 ? '#4fc3ff' : '#ddd';
      ctx.fillRect(mx - bw / 2, y + vp.h - 34 * sc, bw * fill, 12 * sc);
    }
  }

  function drawGlobalHud() {
    const { cw, ch } = view;
    if (S.phase === 'race' && S.finishOrder.length && S.endTimer > 0) {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(cw / 2 - 130, ch - 44, 260, 34);
      ctx.fillStyle = '#fff';
      ctx.fillText('Rennende in ' + Math.ceil(S.endTimer) + ' s', cw / 2, ch - 27);
    }
    if (S.escArmed > 0) {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(cw / 2 - 200, ch - 90, 400, 34);
      ctx.fillStyle = '#fff';
      ctx.fillText('Nochmal Esc = Rennen abbrechen', cw / 2, ch - 73);
    }
  }

  // ------------------------------------------------ Uebersichtskarte
  let miniMap = null;
  function makeMiniMap(t) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 270;
    const g = c.getContext('2d');
    g.scale(c.width / W, c.height / H);
    g.lineJoin = g.lineCap = 'round';
    if (t.shortcut) {
      g.strokeStyle = t.theme.dirt || '#8a6a3c';
      g.lineWidth = t.shortcut.width;
      strokePath(g, t.shortcut.points, false);
    }
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = t.width + 26;
    strokePath(g, t.center, true);
    g.strokeStyle = '#3a3b41';
    g.lineWidth = t.width;
    strokePath(g, t.center, true);
    // Startlinie
    const [sx, sy] = t.center[0];
    const [nx, ny] = t.normals[0];
    g.strokeStyle = '#fff';
    g.lineWidth = 14;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(sx - (nx * t.width) / 2, sy - (ny * t.width) / 2);
    g.lineTo(sx + (nx * t.width) / 2, sy + (ny * t.width) / 2);
    g.stroke();
    return c;
  }

  function drawMap(r) {
    if (!miniMap || !r) return;
    ctx.save();
    ctx.fillStyle = 'rgba(14,16,20,0.72)';
    roundRect(r.x - 8, r.y - 8, r.w + 16, r.h + 40, 14);
    ctx.fill();
    ctx.drawImage(miniMap, r.x, r.y, r.w, r.h);
    const sx = r.w / W;
    const sy = r.h / H;
    // Items
    for (const o of S.oils) {
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(r.x + o.x * sx, r.y + o.y * sy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Karts, Fuehrender zuletzt (oben)
    const ks = S.karts.slice().sort((a, b) => b.place - a.place);
    for (const k of ks) {
      const x = r.x + k.x * sx;
      const y = r.y + k.y * sy;
      ctx.fillStyle = COLORS[k.pl.slot].main;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(5, r.w * 0.018), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmtTime(S.time), r.x + r.w / 2, r.y + r.h + 16);
    ctx.restore();
  }

  // ------------------------------------------------ Draufsicht (Lobby, 3. Spieler-Feld, ohne WebGL)
  function drawTopDown(r) {
    if (!layer) return;
    const scale = Math.min(r.w / W, r.h / H);
    const ox = r.x + (r.w - W * scale) / 2;
    const oy = r.y + (r.h - H * scale) / 2;
    ctx.drawImage(layer, ox, oy, W * scale, H * scale);
    if (S.phase === 'lobby') return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    const now = performance.now() / 1000;
    for (const b of S.boxes) {
      if (!b.active) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(now * 1.5);
      ctx.fillStyle = `hsl(${(now * 120) % 360},85%,60%)`;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(-12, -12, 24, 24);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const o of S.oils) {
      ctx.fillStyle = '#121214';
      ctx.beginPath();
      ctx.ellipse(o.x, o.y, o.r, o.r * 0.75, o.rot, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of S.particles) {
      ctx.globalAlpha = Math.max(0, p.t / p.max);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const k of S.karts) drawKartTop(k);
    ctx.restore();
  }

  function drawKartTop(k) {
    const col = COLORS[k.pl.slot];
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.angle);
    ctx.scale(1.2, 1.2);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(4, -13, 10, 6);
    ctx.fillRect(4, 7, 10, 6);
    ctx.fillRect(-15, -14, 10, 6);
    ctx.fillRect(-15, 8, 10, 6);
    ctx.fillStyle = col.dark;
    roundRect(-15, -9, 31, 18, 6);
    ctx.fill();
    ctx.fillStyle = col.main;
    roundRect(-13, -7.5, 27, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-2, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ohne WebGL: einfache Leiste oben
  function drawHudTopDown() {
    const { cw } = view;
    S.karts.forEach((k, i) => {
      const bw = Math.min(260, cw / S.karts.length);
      const x = (cw - bw * S.karts.length) / 2 + i * bw;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x + 4, 8, bw - 8, 44);
      ctx.fillStyle = COLORS[k.pl.slot].main;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(k.place + '. ' + k.pl.name + '  R' + Math.min(k.lap + 1, S.laps) + '/' + S.laps, x + 14, 30);
    });
    if (S.phase === 'countdown') {
      ctx.font = '900 140px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.fillText(String(Math.ceil(S.countdown)), view.cw / 2, view.ch / 2);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawItemIcon(item, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    if (item === 'boost') {
      ctx.fillStyle = '#ffb22e';
      ctx.beginPath();
      ctx.moveTo(s * 0.08, -s * 0.38);
      ctx.lineTo(-s * 0.22, s * 0.06);
      ctx.lineTo(-s * 0.02, s * 0.06);
      ctx.lineTo(-s * 0.1, s * 0.38);
      ctx.lineTo(s * 0.24, -s * 0.08);
      ctx.lineTo(s * 0.03, -s * 0.08);
      ctx.closePath();
      ctx.fill();
    } else if (item === 'oil') {
      ctx.fillStyle = '#0d0d0f';
      ctx.strokeStyle = '#555';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.05, s * 0.36, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(160,110,255,0.7)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.1, -s * 0.02, s * 0.13, s * 0.05, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function fmtTime(t) {
    if (!isFinite(t)) return '-';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
  }

  // ---------------------------------------------------------------- Lobby (DOM)
  const Lobby = {
    el: document.getElementById('lobby'),
    room: '',
    info: null,
    setRoom(room) {
      this.room = room;
      this.updateJoin();
    },
    async loadInfo() {
      const mode = await PartyNet.detectMode();
      this.info = null;
      if (mode === 'ws') {
        try {
          this.info = await (await fetch('api/info', { cache: 'no-store' })).json();
        } catch (e) {}
      }
      this.updateJoin();
    },
    setStatus(s, detail) {
      this.netStatus = s;
      const el = document.getElementById('net-status');
      if (s === 'ready') el.textContent = '';
      else if (s === 'connecting') el.textContent = 'Verbinde...';
      else if (s === 'offline') el.textContent = detail || 'Keine Verbindung. Ist der Laptop online?';
      else el.textContent = detail || '';
      this.updateJoin();
    },
    joinUrl(secure) {
      const info = this.info;
      if (!secure) return host.padUrl(info);
      let hostName = location.hostname;
      if ((hostName === 'localhost' || hostName === '127.0.0.1') && info && info.addresses.length) hostName = info.addresses[0];
      return 'https://' + hostName + ':' + (info && info.httpsPort) + '/pad' + (this.room ? '?room=' + this.room : '');
    },
    updateJoin() {
      const ready = !!this.room && host.mode && (host.mode === 'ws' || this.netStatus === 'ready');
      const url = this.joinUrl(false);
      document.getElementById('join-url').textContent = ready ? url.replace(/^https?:\/\//, '') : '...';
      document.getElementById('room-code').textContent = this.room || '....';
      if (ready) {
        const qr = qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        document.getElementById('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      } else document.getElementById('qr').innerHTML = '';
      const local = this.info && this.info.addresses.length === 0;
      document.getElementById('no-wifi').hidden = !local;
      const others = document.getElementById('other-ips');
      if (this.info && this.info.addresses.length > 1) {
        others.textContent = 'Andere Adressen: ' + this.info.addresses.slice(1).map((a) => a + ':' + this.info.httpPort + '/pad').join(', ');
      } else others.textContent = '';
      const tilt = document.getElementById('tilt-url');
      if (this.info && this.info.httpsPort) {
        tilt.parentElement.hidden = false;
        tilt.textContent = this.joinUrl(true);
      } else tilt.parentElement.hidden = true;
    },
    show(on) {
      this.el.hidden = !on;
      Results.hide();
    },
    flash(msg) {
      const f = document.getElementById('flash');
      f.textContent = msg;
      f.classList.add('on');
      clearTimeout(this._ft);
      this._ft = setTimeout(() => f.classList.remove('on'), 3500);
    },
    render() {
      // Spielerplaetze
      const slots = document.getElementById('slots');
      slots.innerHTML = '';
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const pl = S.players.find((p) => p.slot === i);
        const div = document.createElement('div');
        div.className = 'slot' + (pl ? ' taken' : '');
        div.style.setProperty('--c', COLORS[i].main);
        if (pl) {
          const kind = pl.dev.startsWith('pad:') ? 'Handy' : pl.dev.startsWith('gp') ? 'Gamepad' : 'Tastatur';
          div.innerHTML = `<div class="kart-icon"></div><div><b></b><small>${kind}${pl.gone ? ' (getrennt)' : ''}</small></div>`;
          div.querySelector('b').textContent = pl.name;
        } else {
          div.innerHTML = `<div class="kart-icon empty"></div><div><b>Frei</b><small>Spieler ${i + 1}</small></div>`;
        }
        slots.appendChild(div);
      }
      // Strecken
      const list = document.getElementById('tracks');
      list.innerHTML = '';
      tracks.forEach((t, i) => {
        const b = document.createElement('button');
        b.className = 'track' + (i === S.trackIdx ? ' sel' : '');
        b.innerHTML = `<canvas width="160" height="90"></canvas><b></b><small></small><span class="diff">${'●'.repeat(t.difficulty)}${'○'.repeat(3 - t.difficulty)}</span>`;
        b.querySelector('b').textContent = t.name;
        b.querySelector('small').textContent = t.desc;
        drawMini(b.querySelector('canvas'), t);
        b.onclick = () => {
          S.trackIdx = i;
          localStorage.setItem('kart.track', i);
          loadTrack();
          this.render();
          pushAllPhones();
        };
        list.appendChild(b);
      });
      document.getElementById('laps').textContent = S.laps;
      document.getElementById('start').disabled = S.players.length === 0;
    },
  };

  function drawMini(c, t) {
    const g = c.getContext('2d');
    g.fillStyle = t.theme.grass;
    g.fillRect(0, 0, c.width, c.height);
    g.save();
    g.scale(c.width / W, c.height / H);
    g.lineJoin = g.lineCap = 'round';
    if (t.shortcut) {
      g.strokeStyle = t.theme.dirt;
      g.lineWidth = t.shortcut.width;
      strokePath(g, t.shortcut.points, false);
    }
    g.strokeStyle = '#fff';
    g.lineWidth = t.width + 30;
    strokePath(g, t.center, true);
    g.strokeStyle = t.theme.road;
    g.lineWidth = t.width;
    strokePath(g, t.center, true);
    g.restore();
  }

  document.getElementById('start').onclick = () => startRace();
  document.getElementById('laps-minus').onclick = () => command('laps-');
  document.getElementById('laps-plus').onclick = () => command('laps+');
  document.getElementById('fullscreen').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const muteBtn = document.getElementById('mute');
  const setMuteLabel = () => (muteBtn.textContent = SFX.muted ? 'Ton aus' : 'Ton an');
  setMuteLabel();
  muteBtn.onclick = () => {
    SFX.toggleMute();
    setMuteLabel();
  };

  // ---------------------------------------------------------------- Ergebnis (DOM)
  const Results = {
    el: document.getElementById('results'),
    shownAt: 0,
    age() {
      return (performance.now() - this.shownAt) / 1000;
    },
    show() {
      this.shownAt = performance.now();
      const rows = S.karts.slice().sort((a, b) => a.place - b.place);
      const tb = this.el.querySelector('tbody');
      tb.innerHTML = '';
      const medals = ['🥇', '🥈', '🥉', ''];
      for (const k of rows) {
        const tr = document.createElement('tr');
        tr.style.setProperty('--c', COLORS[k.pl.slot].main);
        tr.innerHTML = `<td class="pl">${medals[k.place - 1] || ''} ${k.place}.</td><td class="nm"></td><td>${k.finished ? fmtTime(k.finishTime) : 'nicht im Ziel'}</td><td>${fmtTime(k.best)}</td>`;
        tr.querySelector('.nm').textContent = k.pl.name;
        tb.appendChild(tr);
      }
      this.el.querySelector('h2').textContent = tracks[S.trackIdx].name + ': Ergebnis';
      this.el.hidden = false;
    },
    hide() {
      this.el.hidden = true;
    },
  };
  document.getElementById('again').onclick = () => startRace();
  document.getElementById('to-lobby').onclick = () => toLobby();

  // Tastatur am Host
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (S.phase === 'race' || S.phase === 'countdown') {
        if (S.escArmed > 0) toLobby();
        else S.escArmed = 2.5;
      } else if (S.phase === 'results') toLobby();
    }
    if (e.code === 'KeyF' && S.phase === 'lobby') document.getElementById('fullscreen').click();
  });

  // ---------------------------------------------------------------- Los geht's
  let acc = 0;
  let last = performance.now();
  let phoneTimer = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    acc += dt;
    while (acc >= DT) {
      step(DT);
      acc -= DT;
    }
    phoneTimer -= dt;
    if (phoneTimer <= 0) {
      phoneTimer = 0.15;
      pushAllPhones();
    }
    draw();
    requestAnimationFrame(frame);
  }

  addEventListener('resize', resize);
  resize();
  loadTrack();
  Lobby.loadInfo();
  Lobby.render();
  requestAnimationFrame(frame);

  // Fuer Tests in der Konsole
  window.__kart = { S, tracks, input, startRace, command, toLobby, step, addPlayer, get track() { return currentTrack; } };
})();
