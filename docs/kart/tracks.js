// Strecken fuer den Kart Racer. Welt: 1600 x 900 Einheiten.
// Jede Strecke ist eine geschlossene Mittellinie (Kontrollpunkte in Fahrtrichtung,
// Punkt 0 = Start/Ziel). Daraus wird eine glatte Kurve berechnet.
(function (global) {
  'use strict';

  const W = 1600;
  const H = 900;

  function stadium(cx, cy, halfLen, r, n) {
    // Oval: unten von links nach rechts, gegen den Uhrzeigersinn auf dem Bildschirm
    const pts = [];
    const straight = halfLen * 2;
    const total = straight * 2 + 2 * Math.PI * r;
    for (let i = 0; i < n; i++) {
      let s = (i / n) * total;
      // Start in der Mitte der unteren Geraden
      s = (s + halfLen) % total;
      let x, y;
      if (s < straight) {
        x = cx - halfLen + s;
        y = cy + r;
      } else if (s < straight + Math.PI * r) {
        const a = Math.PI / 2 - (s - straight) / r;
        x = cx + halfLen + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
      } else if (s < 2 * straight + Math.PI * r) {
        x = cx + halfLen - (s - straight - Math.PI * r);
        y = cy - r;
      } else {
        const a = -Math.PI / 2 - (s - 2 * straight - Math.PI * r) / r;
        x = cx - halfLen + Math.cos(a) * r;
        y = cy + Math.sin(a) * r;
      }
      pts.push([x, y]);
    }
    return pts;
  }

  // Start/Ziel-Mitte unten, Rotation so, dass Punkt 0 auf der unteren Geraden liegt
  function rotateStart(pts) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.abs(pts[i][0] - 800) + (pts[i][1] < 450 ? 1e6 : 0);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return pts.slice(best).concat(pts.slice(0, best));
  }

  const TRACKS = [
    {
      id: 'oval',
      name: 'Sonnen-Oval',
      desc: 'Einfach: zwei Geraden, zwei Kurven',
      difficulty: 1,
      width: 150,
      theme: { grass: '#5fae4a', grass2: '#56a043', road: '#55565c', curbA: '#e23b3b', curbB: '#f4f4f4', skyTop: '#3d84e0', skyLow: '#bfe2fa', hill: '#7fb07a', hill2: '#5e9a5c' },
      points: rotateStart(stadium(800, 450, 340, 280, 160)),
      smooth: false,
      checkpoints: [0.25, 0.5, 0.75],
      itemRows: [0.32, 0.82],
      trees: 26,
    },
    {
      id: 'twisty',
      name: 'Kurvenwald',
      desc: 'Kurvig: Haarnadeln und S-Kurven',
      difficulty: 2,
      width: 112,
      theme: { grass: '#3f8f45', grass2: '#388240', road: '#4d4e55', curbA: '#e8a12c', curbB: '#f4f4f4', skyTop: '#5a8fcf', skyLow: '#d4e6ee', hill: '#3e7650', hill2: '#2c5e3c' },
      points: [
        [620, 790], [900, 780], [1010, 660], [1060, 540], [1200, 500], [1350, 600], [1470, 520],
        [1480, 330], [1380, 180], [1170, 150], [1030, 260], [860, 300], [760, 170], [540, 120],
        [330, 170], [300, 330], [470, 390], [640, 450], [580, 590], [380, 580], [180, 560],
        [130, 700], [300, 790],
      ],
      smooth: true,
      checkpoints: [0.22, 0.47, 0.72],
      itemRows: [0.15, 0.55, 0.86],
      trees: 70,
    },
    {
      id: 'tricky',
      name: 'Schlangengrube',
      desc: 'Knifflig: eng, mit geheimer Abkuerzung',
      difficulty: 3,
      width: 96,
      theme: { grass: '#b8a05a', grass2: '#ad9551', road: '#5a4f48', curbA: '#d9542b', curbB: '#efe6d0', dirt: '#8a6a3c', skyTop: '#e08a4a', skyLow: '#f7d9a8', hill: '#b07a4e', hill2: '#8d5e3a' },
      points: [
        [600, 815], [1000, 830], [1300, 790], [1480, 680], [1500, 480], [1370, 360], [1460, 200],
        [1270, 105], [1030, 130], [920, 260], [870, 460], [770, 610], [620, 630], [540, 490],
        [560, 300], [470, 160], [280, 125], [130, 250], [230, 400], [110, 540], [180, 730], [360, 800],
      ],
      smooth: true,
      // Kontrollpunkte liegen nicht in der Schleife, die die Abkuerzung umgeht
      checkpointAtPoint: [4, 7, 17],
      // Schmaler Schotterweg quer ueber die Schleife
      shortcut: { points: [[1040, 128], [880, 140], [700, 150], [560, 160], [470, 160]], width: 46 },
      itemRows: [0.1, 0.33, 0.8],
      trees: 40,
      rocks: true,
    },
  ];

  // ---------------------------------------------------------------- Geometrie
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  function smoothClosed(pts, perSeg) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let k = 0; k < perSeg; k++) out.push(catmull(p0, p1, p2, p3, k / perSeg));
    }
    return out;
  }
  function smoothOpen(pts, perSeg) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];
      for (let k = 0; k < perSeg; k++) out.push(catmull(p0, p1, p2, p3, k / perSeg));
    }
    out.push(pts[n - 1]);
    return out;
  }

  // Gleichmaessig neu abtasten (Abstand step)
  function resample(pts, step, closed) {
    const src = closed ? pts.concat([pts[0]]) : pts;
    const out = [src[0]];
    let carry = 0;
    for (let i = 1; i < src.length; i++) {
      const [x0, y0] = src[i - 1];
      const [x1, y1] = src[i];
      const len = Math.hypot(x1 - x0, y1 - y0);
      let d = step - carry;
      while (d <= len) {
        const t = d / len;
        out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        d += step;
      }
      carry = len - (d - step);
    }
    if (closed && out.length > 1) {
      const a = out[out.length - 1];
      if (Math.hypot(a[0] - out[0][0], a[1] - out[0][1]) < step * 0.5) out.pop();
    }
    return out;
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

  function distToPolyline(x, y, pts, closed) {
    let best = Infinity;
    const n = pts.length;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy || 1;
      let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
      if (d < best) best = d;
    }
    return best;
  }

  // Bereitet eine Strecke fuer das Spiel auf (einmal pro Strecke)
  function build(def) {
    const raw = def.smooth ? smoothClosed(def.points, 16) : def.points;
    const center = resample(raw, 8, true);
    const n = center.length;
    // Richtung + Normale je Punkt
    const dirs = center.map((p, i) => {
      const a = center[(i - 1 + n) % n];
      const b = center[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      return [dx / l, dy / l];
    });
    const normals = dirs.map(([dx, dy]) => [-dy, dx]);

    // Kontrollpunkte als Index auf der Mittellinie
    let cps;
    if (def.checkpointAtPoint) {
      cps = def.checkpointAtPoint.map((pi) => {
        const [px, py] = def.points[pi];
        let best = 0;
        let bd = Infinity;
        center.forEach(([x, y], i) => {
          const d = Math.hypot(x - px, y - py);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        return best / n;
      });
    } else cps = def.checkpoints.slice();

    let shortcut = null;
    if (def.shortcut) {
      shortcut = { width: def.shortcut.width, points: resample(smoothOpen(def.shortcut.points, 10), 8, false) };
    }

    // Item-Kisten: Reihen quer zur Fahrbahn
    const items = [];
    for (const f of def.itemRows) {
      const i = Math.floor(f * n) % n;
      const [cx, cy] = center[i];
      const [nx, ny] = normals[i];
      const spread = def.width * 0.28;
      for (const o of [-1, 0, 1]) items.push({ x: cx + nx * spread * o, y: cy + ny * spread * o });
    }

    // Startaufstellung: 2 x 2 hinter der Ziellinie
    const grid = [];
    for (let k = 0; k < 4; k++) {
      const back = 3 + Math.floor(k / 2) * 6 + (k % 2) * 3; // Punkte hinter dem Start
      const i = (n - back) % n;
      const [cx, cy] = center[i];
      const [nx, ny] = normals[i];
      const side = k % 2 === 0 ? -1 : 1;
      const off = def.width * 0.22 * side;
      const [dx, dy] = dirs[i];
      grid.push({ x: cx + nx * off, y: cy + ny * off, angle: Math.atan2(dy, dx) });
    }

    // Baeume (und Felsen) als Hindernisse neben der Strecke
    const rnd = mulberry(def.id.length * 977 + n);
    const obstacles = [];
    let tries = 0;
    while (obstacles.length < def.trees && tries < 5000) {
      tries++;
      const x = 40 + rnd() * (W - 80);
      const y = 40 + rnd() * (H - 80);
      const r = def.rocks ? 14 + rnd() * 10 : 16 + rnd() * 8;
      const d = distToPolyline(x, y, center, true);
      const margin = def.width / 2 + r + 40;
      if (d < margin) continue;
      if (shortcut && distToPolyline(x, y, shortcut.points, false) < shortcut.width / 2 + r + 30) continue;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 20)) continue;
      obstacles.push({ x, y, r, kind: def.rocks ? 'rock' : 'tree', s: rnd() });
    }

    // Laenge der Runde
    let length = 0;
    for (let i = 0; i < n; i++) {
      const a = center[i];
      const b = center[(i + 1) % n];
      length += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }

    return Object.assign({}, def, { center, dirs, normals, cps, shortcut, items, grid, obstacles, length, W, H });
  }

  global.KART_TRACKS = TRACKS;
  global.buildTrack = build;
  global.KART_WORLD = { W, H };
})(window);
