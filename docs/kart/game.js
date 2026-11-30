// Grand Prix Racer: Host (grosser Bildschirm). Spiellogik, Physik und Darstellung.
(function () {
  'use strict';

  const COLORS = [
    { name: 'Rot', main: '#e8423a', dark: '#9e2420' },
    { name: 'Blau', main: '#3b7ff0', dark: '#1f4ea8' },
    { name: 'Gelb', main: '#f5c52a', dark: '#b08a10' },
    { name: 'Gruen', main: '#36c463', dark: '#1d8a40' },
  ];
  const MAX_PLAYERS = 4;
  const DT = 1 / 60;

  // ---------------------------------------------------------------- Setup
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const glCanvas = document.getElementById('gl');
  let engine = null;
  try {
    engine = new RaceEngine(glCanvas);
  } catch (e) {
    console.warn('Keine 3D-Ansicht moeglich:', e.message);
  }
  const input = new InputManager();
  const tracks = KART_TRACKS.map(buildTrack);

  const S = {
    phase: 'lobby', // lobby | countdown | race | results
    trackIdx: Number(localStorage.getItem('kart.track') || 0) % tracks.length,
    laps: Number(localStorage.getItem('kart.laps') || 3),
    mode: localStorage.getItem('kart.mode') === 'quali' ? 'quali' : 'race', // race | quali
    players: [], // { slot, dev, name, kart, padId, gone }
    karts: [],
    particles: [],
    time: 0, // Rennzeit
    countdown: 0,
    finishOrder: [],
    endTimer: 0,
    banner: null,
    escArmed: 0,
  };
  const phones = new Map(); // padId -> { name, connected, lastSent, goneTimer }

  let view = { dpr: 1, cw: 0, ch: 0 };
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
      mode: S.mode,
      stat: k ? phoneStat(k) : '',
      finished: k ? k.finished : false,
      cd: S.phase === 'countdown' ? Math.ceil(S.countdown) : 0,
    };
    const str = JSON.stringify(msg);
    if (!force && str === p.lastSent) return;
    p.lastSent = str;
    host.send(id, msg);
  }
  function phoneStat(k) {
    if (S.mode === 'quali') {
      if (k.finished) return 'Fertig! Bestzeit ' + fmtTime(k.best) + ' · Platz ' + k.place;
      return (k.outLap ? 'Aufwaermrunde' : 'Runde ' + Math.min(k.lap + 1, S.laps) + '/' + S.laps) + ' · Bestzeit ' + fmtTime(k.best);
    }
    if (k.finished) return 'Im Ziel! Platz ' + k.place;
    return 'Runde ' + Math.min(k.lap + 1, S.laps) + '/' + S.laps + ' · Platz ' + k.place;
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
    } else if (c === 'mode') {
      if (S.phase !== 'lobby') return;
      S.mode = S.mode === 'race' ? 'quali' : 'race';
      localStorage.setItem('kart.mode', S.mode);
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
    Engines.stop();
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

  // ---------------------------------------------------------------- Strecke laden
  function loadTrack() {
    currentTrack = tracks[S.trackIdx];
    if (engine && engineTrackId !== currentTrack.id) {
      engine.setTrack(currentTrack);
      engineTrackId = currentTrack.id;
    }
    computeSpeedLimit(currentTrack);
    if (currentTrack.qualiIdx == null) {
      // Startpunkt fuers Qualifying: kurz vor der letzten langsamen Kurve
      const t = currentTrack;
      const n = t.center.length;
      let i = n - 1;
      while (i > n * 0.8 && t.speedLimit[i] > TOP * 0.75) i--;
      while (i > n * 0.8 && t.speedLimit[i - 1] < t.speedLimit[i]) i--;
      t.qualiIdx = Math.max(Math.floor(n * 0.8), i - 25);
    }
    topDown = null;
    miniMap = makeMiniMap(currentTrack);
  }
  let engineTrackId = null;

  function strokePath(c, pts, closed) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    if (closed) c.closePath();
    c.stroke();
  }

  // ---------------------------------------------------------------- Rennen
  function startRace() {
    if (!S.players.length) {
      Lobby.flash('Erst mitmachen: Handy verbinden, am Gamepad A druecken oder W / Pfeil-hoch.');
      return;
    }
    loadTrack();
    const t = currentTrack;
    const n = t.center.length;
    const quali = S.mode === 'quali';
    S.karts = S.players.map((pl, i) => {
      let g = t.grid[i];
      if (quali) {
        // Qualifying: Start vor der letzten Kurve, mit Abstand hintereinander
        const idx = (t.qualiIdx - i * 22 + n) % n;
        const [cx, cy] = t.center[idx];
        const [nx, ny] = t.normals[idx];
        const [dx, dy] = t.dirs[idx];
        const side = i % 2 ? 1 : -1;
        g = { x: cx + nx * t.width * 0.15 * side, y: cy + ny * t.width * 0.15 * side, angle: Math.atan2(dy, dx), idx };
      }
      const k = {
        pl,
        x: g.x,
        y: g.y,
        z: t.center[g.idx][2],
        angle: g.angle,
        vx: 0,
        vy: 0,
        lap: 0,
        nextCp: quali ? t.cps.length : 0,
        outLap: quali,
        idx: g.idx,
        frac: g.idx / n,
        place: i + 1,
        finished: false,
        finishTime: 0,
        lapStart: 0,
        lapTimes: [],
        best: Infinity,
        lastLap: 0,
        lastLapT: 0,
        wrong: 0,
        steerVis: 0,
        surf: 1,
        bumpCd: 0,
        pitch: 0,
        speed: 0,
        slide: 0,
        gas: 0,
        brake: 0,
        gear: 1,
        rpm: 0.2,
        camYaw: g.angle,
        camZ: null,
      };
      pl.kart = k;
      return k;
    });
    S.particles = [];
    S.time = 0;
    S.finishOrder = [];
    S.endTimer = 0;
    S.countdown = 3.999;
    S.lastCd = 4;
    S.phase = 'countdown';
    S.banner = null;
    Lobby.show(false);
    Engines.start(S.karts);
    pushAllPhones(true);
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
    if (bd > 400 * 400) {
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

  // Lage zur Strecke: seitlicher Abstand, Hoehe, Steigung
  function trackInfo(k) {
    const t = currentTrack;
    const n = t.center.length;
    const i = k.idx;
    const c = t.center[i];
    const nr = t.normals[i];
    const d = t.dirs[i];
    const dx = k.x - c[0];
    const dy = k.y - c[1];
    const lat = dx * nr[0] + dy * nr[1];
    const along = dx * d[0] + dy * d[1];
    const j = along >= 0 ? (i + 1) % n : (i - 1 + n) % n;
    const f = Math.min(1, Math.abs(along) / 12);
    const z = c[2] + (t.center[j][2] - c[2]) * f;
    const grade = (t.center[(i + 2) % n][2] - t.center[(i - 2 + n) % n][2]) / 48;
    return { lat, z, grade, i, dir: d, nr };
  }

  // ------------------------------------------------ Fahrphysik (Formel-Wagen)
  const CAR_R = 18;
  const TOP = 1060; // Hoechstgeschwindigkeit, ca. 350 km/h
  const KMH = 0.33; // Einheiten/s -> km/h
  const ACCEL = 430; // Beschleunigung aus dem Stand
  const GEARS = [0, 240, 360, 470, 580, 690, 800, 920, 1100]; // Schaltgeschwindigkeiten Gang 1..8
  // Erlaubte Querbeschleunigung: mehr Abtrieb bei mehr Tempo
  const gripAt = (v, onRoad) => (onRoad ? 380 + 0.3 * v : 170);

  function updateKart(k, dt) {
    const t = currentTrack;
    const running = S.phase === 'race';
    const inp = input.state(k.pl.dev);
    let gas = 0;
    let brake = 0;
    let steer = 0;
    if (running && !k.finished && !k.pl.bot) {
      gas = inp.a;
      brake = inp.b;
      steer = inp.x;
    } else if ((running && k.pl.bot) || k.finished) {
      const a = autoDrive(k, k.finished ? 0.75 : 1);
      gas = a.gas;
      brake = a.brake;
      steer = a.steer;
    }
    if (S.phase === 'countdown') {
      brake = 0;
      steer = 0;
      // Gas im Stand: nur Drehzahl
      k.gas = inp.a;
      gas = 0;
    }

    k.idx = nearestIndex(k);
    let ti = trackInfo(k);
    const onRoad = Math.abs(ti.lat) <= t.width / 2 + 16;
    k.surf = onRoad ? 1 : 0;

    const fx = Math.cos(k.angle);
    const fy = Math.sin(k.angle);
    let fwd = k.vx * fx + k.vy * fy;
    let lat = -k.vx * fy + k.vy * fx;
    const vmax = onRoad ? TOP : 330;

    // Antrieb
    if (gas > 0) {
      if (fwd < 0) fwd += 900 * gas * dt;
      else if (fwd < vmax) {
        const r = fwd / TOP;
        fwd += gas * ACCEL * (1 - r * r) * dt;
      }
    }
    // Bremse: bei hohem Tempo staerker (Abtrieb)
    if (brake > 0) {
      if (fwd > 5) fwd -= (650 + 0.6 * fwd) * brake * dt;
      else if (fwd > -150) fwd -= 320 * brake * dt;
    }
    // Luftwiderstand, Motorbremse, Rasen
    fwd -= fwd * (onRoad ? 0.015 : 1.3) * dt;
    if (gas === 0 && brake === 0) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), (70 + 0.12 * Math.abs(fwd)) * dt);
    const headDot = fx * ti.dir[0] + fy * ti.dir[1];
    fwd -= 800 * ti.grade * headDot * dt;
    if (fwd > vmax) fwd += (vmax - fwd) * Math.min(1, 1.5 * dt);

    // Lenken mit Haftgrenze: zu schnell in die Kurve = Auto schiebt nach aussen
    const sp = Math.abs(fwd);
    const speedF = Math.min(1, sp / 110);
    const steerRate = 2.7 / (1 + sp / 480);
    let yaw = steer * steerRate * speedF * Math.sign(fwd || 1);
    const maxYaw = gripAt(sp, onRoad) / Math.max(sp, 1);
    let slide = 0;
    if (Math.abs(yaw) > maxYaw) {
      slide = Math.min(1.5, (Math.abs(yaw) - maxYaw) / maxYaw);
      yaw = Math.sign(yaw) * (maxYaw + (Math.abs(yaw) - maxYaw) * 0.2);
      fwd -= Math.sign(fwd) * slide * 260 * dt; // Reifen radieren
    }
    k.slide += (slide - k.slide) * Math.min(1, dt * 8);
    k.steerVis += (steer - k.steerVis) * Math.min(1, dt * 10);
    const grip = onRoad ? (slide > 0 ? 3.5 : 10) : 2.5;
    lat *= Math.exp(-grip * dt);
    if (slide > 0) lat += Math.sign(yaw) * slide * 90 * dt * (sp / 600); // nach aussen schieben

    k.vx = fx * fwd - fy * lat;
    k.vy = fy * fwd + fx * lat;
    k.angle += yaw * dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.speed = fwd;
    k.gas = gas;
    k.brake = brake;

    // Gang und Drehzahl (fuer Anzeige und Motorgeraeusch)
    let g = 1;
    while (g < 8 && sp > GEARS[g]) g++;
    const lo = g === 1 ? 0 : GEARS[g - 1] * 0.92;
    const hi = GEARS[g];
    k.gear = g;
    k.rpm = Math.max(0.18, Math.min(1, 0.45 + 0.55 * (sp - lo) / (hi - lo)));
    if (g === 1) k.rpm = Math.max(0.18, Math.min(1, sp / hi));
    if (S.phase === 'countdown') k.rpm = 0.18 + 0.6 * k.gas;

    // Leitplanken
    k.idx = nearestIndex(k);
    ti = trackInfo(k);
    const wr = t.wallR[ti.i] - CAR_R;
    const wl = t.wallL[ti.i] - CAR_R;
    let hitN = null;
    let over = 0;
    if (ti.lat > wr) {
      hitN = ti.nr;
      over = ti.lat - wr;
    } else if (ti.lat < -wl) {
      hitN = [-ti.nr[0], -ti.nr[1]];
      over = -wl - ti.lat;
    }
    if (hitN) {
      k.x -= hitN[0] * over;
      k.y -= hitN[1] * over;
      const vn = k.vx * hitN[0] + k.vy * hitN[1];
      if (vn > 0) {
        k.vx -= 1.4 * vn * hitN[0];
        k.vy -= 1.4 * vn * hitN[1];
        const loss = vn > 250 ? 0.6 : 0.88;
        k.vx *= loss;
        k.vy *= loss;
        if (vn > 100 && k.bumpCd <= 0) {
          SFX.bump();
          buzz(k.pl, vn > 250 ? 250 : 80);
          k.bumpCd = 0.35;
        }
      }
      const wallAng = Math.atan2(ti.dir[1], ti.dir[0]) + (Math.cos(k.angle - Math.atan2(ti.dir[1], ti.dir[0])) < 0 ? Math.PI : 0);
      let da = wallAng - k.angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      k.angle += da * Math.min(1, dt * 3);
    }
    k.z += (ti.z - k.z) * Math.min(1, dt * 15);
    k.pitch = Math.atan(ti.grade * headDot);

    if (k.bumpCd > 0) k.bumpCd -= dt;
    if (!onRoad && sp > 80 && Math.random() < 0.35) dust(k, 'dust-green');
    if (k.slide > 0.5 && Math.random() < 0.15) dust(k, 'dust-brown');
    if (k.lastLapT > 0) k.lastLapT -= dt;

    // Fortschritt / Runden
    if (S.phase === 'race' && !k.finished) {
      const n = t.center.length;
      const prevFrac = k.frac;
      k.frac = k.idx / n;
      if (k.nextCp < t.cps.length) {
        const cp = t.cps[k.nextCp];
        let d = k.frac - cp;
        if (d < -0.5) d += 1;
        if (d >= 0 && d < 0.06) k.nextCp++;
      } else if (prevFrac > 0.75 && k.frac < 0.25) crossLine(k);
      const [ddx, ddy] = t.dirs[k.idx];
      if (k.vx * ddx + k.vy * ddy < -80) k.wrong += dt;
      else k.wrong = Math.max(0, k.wrong - dt * 2);
    }
  }

  function crossLine(k) {
    k.nextCp = 0;
    if (k.outLap) {
      // Qualifying: ab hier zaehlt die fliegende Runde
      k.outLap = false;
      k.lapStart = S.time;
      SFX.lap();
      k.banner = { text: 'Fliegende Runde!', color: '#ffd23f', t: 1.6 };
      return;
    }
    const lapTime = S.time - k.lapStart;
    const pb = lapTime < k.best;
    k.lapTimes.push(lapTime);
    k.best = Math.min(k.best, lapTime);
    k.lastLap = lapTime;
    k.lastLapT = 4;
    k.lapStart = S.time;
    k.lap++;
    if (k.lap >= S.laps) {
      k.finished = true;
      k.finishTime = S.time;
      S.finishOrder.push(k);
      SFX.finish();
      buzz(k.pl, 200);
      if (S.mode === 'quali') k.banner = { text: 'Fertig! ' + fmtTime(k.best), color: '#ffd23f', t: 4 };
      else k.banner = { text: 'Ziel! Platz ' + S.finishOrder.length, color: '#ffd23f', t: 4 };
      if (S.finishOrder.length === 1) S.endTimer = S.mode === 'quali' ? 60 : 30;
    } else {
      SFX.lap();
      if (S.mode === 'quali') k.banner = { text: fmtTime(lapTime) + (pb && k.lap > 1 ? '  Bestzeit!' : ''), color: pb ? '#b06cff' : '#fff', t: 2.2 };
      else if (k.lap === S.laps - 1) k.banner = { text: 'Letzte Runde!', color: '#ffd23f', t: 1.8 };
      else k.banner = { text: 'Runde ' + (k.lap + 1), color: '#fff', t: 1.2 };
    }
  }

  // Selbstfahren (nach dem Ziel, Bots in Tests): lenkt zur Ideallinie, bremst vor Kurven
  function autoDrive(k, pace) {
    const t = currentTrack;
    const n = t.center.length;
    const look = 8 + Math.floor(Math.abs(k.speed) / 60);
    const tg = t.center[(k.idx + look) % n];
    let d = Math.atan2(tg[1] - k.y, tg[0] - k.x) - k.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const want = t.speedLimit[(k.idx + 3) % n] * pace;
    const v = k.speed;
    return {
      steer: Math.max(-1, Math.min(1, d * 1.8)),
      gas: v < want - 10 ? 1 : 0,
      brake: v > want + 25 ? 1 : 0,
    };
  }

  // Grenzgeschwindigkeit je Streckenpunkt (fuer autoDrive)
  function computeSpeedLimit(t) {
    if (t.speedLimit) return;
    const n = t.center.length;
    const lim = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = t.dirs[(i - 6 + n) % n];
      const b = t.dirs[(i + 6) % n];
      const ang = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
      const R = ang < 1e-4 ? 1e9 : 144 / ang;
      // v^2 = R * (380 + 0.3 v) * 0.8
      const bb = 0.24 * R;
      const cc = 304 * R;
      lim[i] = Math.min(TOP, (bb + Math.sqrt(bb * bb + 4 * cc)) / 2);
    }
    // rueckwaerts: rechtzeitig bremsen
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 2 * n - 1; j >= 0; j--) {
        const i = j % n;
        const nx = lim[(i + 1) % n];
        const v = Math.sqrt(nx * nx + 2 * 900 * 12);
        if (v < lim[i]) lim[i] = v;
      }
    }
    t.speedLimit = lim;
  }

  function collideKarts() {
    if (S.mode === 'quali') return; // im Qualifying faehrt jeder fuer sich
    const ks = S.karts;
    for (let i = 0; i < ks.length; i++) {
      for (let j = i + 1; j < ks.length; j++) {
        const a = ks[i];
        const b = ks[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 46;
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
    let sorted;
    if (S.mode === 'quali') {
      sorted = S.karts.slice().sort((a, b) => a.best - b.best || b.frac - a.frac);
    } else {
      const score = (k) => {
        if (k.finished) return 1000 - S.finishOrder.indexOf(k);
        const t = currentTrack;
        let f = k.frac;
        const nextCp = t.cps[k.nextCp];
        if (nextCp != null && f > nextCp + 0.12) f -= 1; // noch vor der Ziellinie
        return k.lap + f;
      };
      sorted = S.karts.slice().sort((a, b) => score(b) - score(a));
    }
    sorted.forEach((k, i) => (k.place = i + 1));
  }

  function showBanner(text, color, dur) {
    S.banner = { text, color: color || '#fff', t: dur || 2, all: true };
  }

  // ---------------------------------------------------------------- Motorgeraeusche
  const Engines = {
    voices: [],
    start(karts) {
      this.stop();
      this.voices = karts.map(() => SFX.engine());
    },
    stop() {
      for (const v of this.voices) if (v) v.stop();
      this.voices = [];
    },
    update() {
      if (!this.voices.length) return;
      const L = layout(S.karts.length, view.cw, view.ch);
      const vol = 0.55 / Math.sqrt(S.karts.length);
      S.karts.forEach((k, i) => {
        const v = this.voices[i];
        if (!v) return;
        const vp = L.views[i];
        const p = vp ? ((vp.x + vp.w / 2) / view.cw) * 2 - 1 : 0;
        v.set(k.rpm, Math.max(k.gas, 0.15), k.surf ? k.slide : 0, vol, p * 0.7);
      });
    },
  };

  // ---------------------------------------------------------------- Partikel
  function dust(k, c) {
    S.particles.push({ x: k.x, y: k.y, z: k.z, vx: (Math.random() - 0.5) * 40 + k.vx * 0.3, vy: (Math.random() - 0.5) * 40 + k.vy * 0.3, t: 0.5, max: 0.5, c, r: 8 });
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
    if (S.particles.length > 500) S.particles.splice(0, S.particles.length - 500);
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
    if (engine) engine.resize(canvas.width, canvas.height);
    view = { dpr, cw, ch };
    topDown = null;
  }

  // Aufteilung des Bildschirms: ein Bereich pro Spieler, Karte in der Mitte
  function layout(n, cw, ch) {
    const g = 4;
    const views = [];
    let map;
    let overview = null;
    if (n <= 1) {
      views.push({ x: 0, y: 0, w: cw, h: ch });
      const s = Math.min(cw, ch) * 0.3;
      map = { x: cw - s * 1.6 - 16, y: ch - s - 48, w: s * 1.6, h: s };
    } else if (n === 2) {
      const w = (cw - g) / 2;
      views.push({ x: 0, y: 0, w, h: ch }, { x: w + g, y: 0, w, h: ch });
      const mw = Math.min(cw * 0.26, ch * 0.42);
      map = { x: cw / 2 - mw / 2, y: ch * 0.04, w: mw, h: mw * 0.6 };
    } else {
      const w = (cw - g) / 2;
      const h = (ch - g) / 2;
      views.push({ x: 0, y: 0, w, h }, { x: w + g, y: 0, w, h }, { x: 0, y: h + g, w, h });
      if (n === 4) views.push({ x: w + g, y: h + g, w, h });
      else overview = { x: w + g, y: h + g, w, h };
      const mw = Math.min(cw * 0.22, ch * 0.36);
      map = { x: cw / 2 - mw / 2, y: ch / 2 - (mw * 0.6) / 2 - 12, w: mw, h: mw * 0.6 };
    }
    return { views, map, overview };
  }

  // Kamera folgt dem Wagen von hinten
  function updateCamera(k, dt) {
    let d = k.angle - k.camYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    k.camYaw += d * Math.min(1, dt * 4.5);
    const fx = Math.cos(k.camYaw);
    const fy = Math.sin(k.camYaw);
    const ex = k.x - fx * 125;
    const ey = k.y - fy * 125;
    const wantZ = Math.max(k.z + 44, terrainHeight(currentTrack, ex, ey) + 16);
    k.camZ = k.camZ == null ? wantZ : k.camZ + (wantZ - k.camZ) * Math.min(1, dt * 6);
  }

  function makeCam(k, vpDev) {
    const fx = Math.cos(k.camYaw);
    const fy = Math.sin(k.camYaw);
    const eye = [k.x - fx * 125, k.y - fy * 125, k.camZ == null ? k.z + 44 : k.camZ];
    const target = [k.x + fx * 90, k.y + fy * 90, k.z + 12];
    return engine.camera(eye, target, vpDev);
  }

  const CAR_ACCENT = ['#f4f4f4', '#f4f4f4', '#1b1b1b', '#f4f4f4'];

  function buildSprites() {
    const list = [];
    const now = performance.now() / 1000;
    for (const k of S.karts) list.push({ x: k.x, y: k.y, z: k.z + 1.8, w: 62, h: 34, cell: 'shadow', flat: 1 + (((k.angle % 6.2832) + 6.2832) % 6.2832) });
    for (const p of S.particles) {
      const s = p.r * 2 * (0.5 + p.t / p.max);
      list.push({ x: p.x, y: p.y, z: p.z, w: s, h: s, cell: p.c });
    }
    return list;
  }

  function draw() {
    const { dpr, cw, ch } = view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const racing = S.phase !== 'lobby' && S.karts.length && engine;
    glCanvas.style.visibility = racing ? 'visible' : 'hidden';
    if (!racing) {
      ctx.fillStyle = '#16181d';
      ctx.fillRect(0, 0, cw, ch);
      drawTopDown({ x: 0, y: 0, w: cw, h: ch });
      return;
    }
    const L = layout(S.karts.length, cw, ch);
    engine.clear();
    engine.setSprites(buildSprites());
    const cars = S.karts.map((k) => ({
      x: k.x,
      y: k.y,
      z: k.z,
      yaw: k.angle,
      pitch: k.pitch,
      mesh: engine.carMesh(k.pl.slot, COLORS[k.pl.slot].main, CAR_ACCENT[k.pl.slot]),
    }));
    S.karts.forEach((k, i) => {
      const vp = L.views[i];
      const vpDev = { x: Math.round(vp.x * dpr), y: Math.round(vp.y * dpr), w: Math.round(vp.w * dpr), h: Math.round(vp.h * dpr) };
      const cam = makeCam(k, vpDev);
      engine.draw(cam, cars);
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();
      drawLabels(cam, vp, k);
      drawViewHud(k, vp);
      ctx.restore();
    });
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

  // Namen ueber den anderen Wagen
  function drawLabels(cam, vp, me) {
    for (const k of S.karts) {
      if (k === me) continue;
      const p = engine.project(cam, k.x, k.y, k.z + 34, view.dpr);
      if (!p || p.d > 1600) continue;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.fillStyle = COLORS[k.pl.slot].main;
      ctx.strokeText(k.pl.name, vp.x + p.x, vp.y + p.y);
      ctx.fillText(k.pl.name, vp.x + p.x, vp.y + p.y);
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
    let lapTxt = k.finished ? 'Ziel! ' + fmtTime(k.finishTime) : 'Runde ' + Math.min(k.lap + 1, S.laps) + '/' + S.laps;
    if (S.mode === 'quali') lapTxt = (k.outLap ? 'Aufwaermrunde' : k.finished ? 'Fertig' : 'Runde ' + Math.min(k.lap + 1, S.laps) + '/' + S.laps) + '  ·  Best ' + fmtTime(k.best);
    ctx.font = `600 ${Math.round(16 * sc)}px system-ui, sans-serif`;
    ctx.fillStyle = '#e6e6e6';
    ctx.strokeText(lapTxt, ax, y + 116 * sc);
    ctx.fillText(lapTxt, ax, y + 116 * sc);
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
    drawGauge(k, vp, sc);
    // Rundenzeit (Qualifying) unten Mitte
    if (S.mode === 'quali' && S.phase !== 'countdown') {
      const cur = k.outLap ? null : k.finished ? k.best : S.time - k.lapStart;
      ctx.font = `800 ${Math.round(30 * sc)}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6 * sc;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      const txt = k.lastLapT > 0 ? fmtTime(k.lastLap) : cur == null ? 'Aufwaermrunde' : fmtTime(cur);
      ctx.fillStyle = k.lastLapT > 0 ? (k.lastLap <= k.best ? '#c48bff' : '#ffd23f') : '#fff';
      ctx.strokeText(txt, mx, y + vp.h - 40 * sc);
      ctx.fillText(txt, mx, y + vp.h - 40 * sc);
    }
  }

  // Tacho: km/h und Gang, unten an der Aussenseite
  function drawGauge(k, vp, sc) {
    const right = vp.x > 0 && vp.x + vp.w >= view.cw - 1 && S.karts.length > 1;
    const r = 52 * sc;
    const cx = right ? vp.x + vp.w - 24 * sc - r : vp.x + 24 * sc + r;
    const cy = vp.y + vp.h - 22 * sc - r;
    ctx.save();
    ctx.fillStyle = 'rgba(10,12,16,0.6)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    // Drehzahl-Bogen
    const a0 = Math.PI * 0.75;
    const a1 = a0 + Math.PI * 1.5 * k.rpm;
    ctx.lineWidth = 7 * sc;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8 * sc, a0, a0 + Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = k.rpm > 0.92 ? '#ff4040' : k.rpm > 0.8 ? '#ffd23f' : '#4fdc7a';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8 * sc, a0, a1);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${Math.round(26 * sc)}px system-ui, sans-serif`;
    ctx.fillText(String(Math.max(0, Math.round(k.speed * KMH))), cx, cy - 4 * sc);
    ctx.font = `600 ${Math.round(11 * sc)}px system-ui, sans-serif`;
    ctx.fillStyle = '#aab';
    ctx.fillText('km/h', cx, cy + 15 * sc);
    ctx.font = `800 ${Math.round(16 * sc)}px system-ui, sans-serif`;
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(k.speed < -5 ? 'R' : String(k.gear), cx, cy + r - 14 * sc);
    ctx.restore();
  }

  function drawGlobalHud() {
    const { cw, ch } = view;
    if (S.phase === 'race' && S.finishOrder.length && S.endTimer > 0) {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(cw / 2 - 150, ch - 44, 300, 34);
      ctx.fillStyle = '#fff';
      ctx.fillText((S.mode === 'quali' ? 'Qualifying endet in ' : 'Rennende in ') + Math.ceil(S.endTimer) + ' s', cw / 2, ch - 27);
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


  // ------------------------------------------------ Karten von oben
  let miniMap = null;
  let topDown = null;
  function fitBounds(t, w, h, pad) {
    const b = t.bounds;
    const bw = b.x1 - b.x0;
    const bh = b.y1 - b.y0;
    const s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
    return { s, ox: (w - bw * s) / 2 - b.x0 * s, oy: (h - bh * s) / 2 - b.y0 * s };
  }
  function paintTrackTop(g, t, f, withTrees) {
    g.save();
    g.translate(f.ox, f.oy);
    g.scale(f.s, f.s);
    g.lineJoin = g.lineCap = 'round';
    if (withTrees) {
      g.fillStyle = 'rgba(20,60,25,0.55)';
      for (const tr of t.trees) {
        g.beginPath();
        g.arc(tr.x, tr.y, 40 * tr.s, 0, Math.PI * 2);
        g.fill();
      }
    }
    const px = 1 / f.s; // ein Bildpunkt in Welt-Einheiten
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = Math.max(t.width + 40, 6 * px);
    strokePath(g, t.center, true);
    g.strokeStyle = '#3a3b41';
    g.lineWidth = Math.max(t.width, 3.5 * px);
    strokePath(g, t.center, true);
    const [sx, sy] = t.center[0];
    const [nx, ny] = t.normals[0];
    g.strokeStyle = '#fff';
    g.lineWidth = Math.max(30, 2 * px);
    g.lineCap = 'butt';
    g.beginPath();
    const sw = Math.max(t.width, 10 * px);
    g.moveTo(sx - (nx * sw) / 2, sy - (ny * sw) / 2);
    g.lineTo(sx + (nx * sw) / 2, sy + (ny * sw) / 2);
    g.stroke();
    g.restore();
  }
  function makeMiniMap(t) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 288;
    const g = c.getContext('2d');
    const f = fitBounds(t, c.width, c.height, 10);
    paintTrackTop(g, t, f, false);
    c.fit = f;
    return c;
  }

  function drawMap(r) {
    if (!miniMap || !r) return;
    ctx.save();
    ctx.fillStyle = 'rgba(14,16,20,0.72)';
    roundRect(r.x - 8, r.y - 8, r.w + 16, r.h + 40, 14);
    ctx.fill();
    ctx.drawImage(miniMap, r.x, r.y, r.w, r.h);
    const f = miniMap.fit;
    const sx = r.w / miniMap.width;
    const sy = r.h / miniMap.height;
    const P = (x, y) => [r.x + (f.ox + x * f.s) * sx, r.y + (f.oy + y * f.s) * sy];
    const ks = S.karts.slice().sort((a, b) => b.place - a.place);
    for (const k of ks) {
      const [x, y] = P(k.x, k.y);
      ctx.fillStyle = COLORS[k.pl.slot].main;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(5, r.w * 0.02), 0, Math.PI * 2);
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

  // Lobby-Hintergrund und 4. Feld bei 3 Spielern
  function drawTopDown(r) {
    const t = currentTrack;
    if (!t) return;
    const key = t.id + ':' + Math.round(r.w) + 'x' + Math.round(r.h);
    if (!topDown || topDown.key !== key) {
      const c = document.createElement('canvas');
      c.width = Math.round(r.w * view.dpr);
      c.height = Math.round(r.h * view.dpr);
      const g = c.getContext('2d');
      g.scale(view.dpr, view.dpr);
      g.fillStyle = t.theme.grass;
      g.fillRect(0, 0, r.w, r.h);
      g.fillStyle = t.theme.grass2;
      for (let x = 0; x < r.w; x += 40) g.fillRect(x, 0, 20, r.h);
      const f = fitBounds(t, r.w, r.h, 30);
      paintTrackTop(g, t, f, true);
      topDown = { key, c, f };
    }
    ctx.drawImage(topDown.c, r.x, r.y, r.w, r.h);
    if (S.phase === 'lobby') return;
    const f = topDown.f;
    for (const k of S.karts) {
      ctx.fillStyle = COLORS[k.pl.slot].main;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x + f.ox + k.x * f.s, r.y + f.oy + k.y * f.s, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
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
      document.getElementById('laps-label').textContent = S.mode === 'quali' ? 'Gezeitete Runden' : 'Runden';
      for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === S.mode);
      document.getElementById('start').textContent = S.mode === 'quali' ? 'Qualifying starten' : 'Rennen starten';
      document.getElementById('start').disabled = S.players.length === 0;
    },
  };

  function drawMini(c, t) {
    const g = c.getContext('2d');
    g.fillStyle = t.theme.grass;
    g.fillRect(0, 0, c.width, c.height);
    paintTrackTop(g, t, fitBounds(t, c.width, c.height, 6), false);
  }

  document.getElementById('start').onclick = () => startRace();
  for (const b of document.querySelectorAll('[data-mode]')) {
    b.onclick = () => {
      if (S.mode !== b.dataset.mode) command('mode');
    };
  }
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
      const quali = S.mode === 'quali';
      const th = this.el.querySelectorAll('thead th');
      th[2].textContent = quali ? 'Bestzeit' : 'Zeit';
      th[3].textContent = quali ? 'Abstand' : 'Beste Runde';
      const top = rows[0] ? rows[0].best : Infinity;
      for (const k of rows) {
        const tr = document.createElement('tr');
        tr.style.setProperty('--c', COLORS[k.pl.slot].main);
        const c3 = quali ? fmtTime(k.best) : k.finished ? fmtTime(k.finishTime) : 'nicht im Ziel';
        const c4 = quali ? (k === rows[0] || !isFinite(k.best) ? '' : '+' + (k.best - top).toFixed(3) + ' s') : fmtTime(k.best);
        tr.innerHTML = `<td class="pl">${medals[k.place - 1] || ''} ${k.place}.</td><td class="nm"></td><td>${c3}</td><td>${c4}</td>`;
        tr.querySelector('.nm').textContent = k.pl.name;
        tb.appendChild(tr);
      }
      this.el.querySelector('h2').textContent = tracks[S.trackIdx].name + (S.mode === 'quali' ? ': Qualifying' : ': Ergebnis');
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
    Engines.update();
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
  window.__kart = { S, tracks, input, startRace, Engines, command, toLobby, step, addPlayer, get track() { return currentTrack; } };
})();
