// Strecken (nachempfunden, nicht massstabsgetreu). Welt-Einheiten, y zeigt auf der Karte nach unten, z ist die Hoehe.
// Jede Strecke: Kontrollpunkte [x, y, z] in Fahrtrichtung, Punkt 0 liegt kurz vor Start/Ziel.
(function (global) {
  'use strict';

  const TRACKS = [
    {
      id: 'monza',
      name: 'Monza',
      desc: 'Schnell: lange Geraden, Schikanen, Parabolica',
      difficulty: 1,
      width: 230,
      runoff: 150,
      theme: {
        grass: '#5c9e45', grass2: '#548f3f', skyTop: '#3d84e0', skyLow: '#cfe6f7', hill: '#7aa874', hill2: '#5d8f5b',
        wallA: '#d23a3a', wallB: '#f2f2f2', stand: '#c43c3c',
      },
      hills: 120,
      points: [
        [6400, 4300, 20], [5200, 4300, 20], [4000, 4300, 18], [2900, 4300, 15],
        // Erste Schikane (weit gezogen)
        [2450, 4280, 14], [2250, 4150, 14], [2050, 4180, 14],
        // Curva Grande
        [1700, 4000, 20], [1350, 3600, 35], [1200, 3100, 55], [1230, 2600, 70],
        // Roggia
        [1330, 2300, 78], [1250, 2050, 85],
        // Lesmo 1 und 2
        [1300, 1700, 92], [1550, 1400, 98], [1950, 1300, 95], [2300, 1450, 85],
        // Gerade unter der Bruecke
        [3000, 1850, 60], [3800, 2300, 40],
        // Ascari
        [4350, 2650, 22], [4650, 2550, 22], [4950, 2750, 22],
        // Gegengerade
        [5800, 3150, 22], [6800, 3550, 20],
        // Parabolica
        [7450, 3750, 20], [7800, 4000, 20], [7700, 4280, 20], [7200, 4330, 20],
      ],
      itemRows: [0.12, 0.42, 0.72],
      trees: 380,
    },
    {
      id: 'spa',
      name: 'Spa',
      desc: 'Berg und Tal: Eau Rouge, lange Gerade, Haarnadel',
      difficulty: 2,
      width: 220,
      runoff: 140,
      theme: {
        grass: '#4f8f43', grass2: '#47833c', skyTop: '#5a8fcf', skyLow: '#dbe7ee', hill: '#3e7650', hill2: '#2c5e3c',
        wallA: '#2d6ad6', wallB: '#f2f2f2', stand: '#3a63b8',
      },
      hills: 320,
      points: [
        [1600, 2700, 170], [1580, 2250, 190],
        // La Source
        [1650, 1850, 200], [1880, 1650, 205], [2150, 1750, 200], [2250, 2050, 185],
        // Bergab nach Eau Rouge
        [2280, 2600, 110], [2270, 3050, 35],
        // Eau Rouge / Raidillon hinauf
        [2360, 3330, 5], [2560, 3360, 45], [2700, 3130, 125], [2780, 2850, 185],
        // Kemmel-Gerade
        [3200, 2600, 230], [4200, 2100, 290], [5300, 1550, 330], [6150, 1100, 350],
        // Les Combes
        [6550, 950, 352], [6800, 1050, 345], [7050, 950, 340],
        // Malmedy, bergab zur Haarnadel
        [7450, 1050, 310], [7800, 1350, 270], [7850, 1700, 240], [7600, 1950, 230], [7250, 1900, 225],
        // Pouhon (lange Doppel-Links)
        [6700, 2150, 190], [6250, 2600, 150], [6150, 3100, 120], [6350, 3550, 100],
        // Fagnes, Campus
        [6200, 3950, 80], [5800, 4150, 60], [5300, 4250, 40],
        // Stavelot
        [4600, 4450, 20], [4000, 4700, 10], [3500, 4650, 15],
        // Blanchimont
        [2900, 4600, 60], [2200, 4450, 110], [1750, 4100, 140],
        // Bus Stop
        [1550, 3650, 155], [1650, 3350, 160], [1550, 3050, 165],
      ],
      itemRows: [0.1, 0.4, 0.68],
      trees: 520,
    },
    {
      id: 'silverstone',
      name: 'Silverstone',
      desc: 'Fluessig: schnelle S-Kurven, weite Boegen',
      difficulty: 2,
      width: 230,
      runoff: 150,
      theme: {
        grass: '#5a9a4a', grass2: '#528d43', skyTop: '#6f97c9', skyLow: '#e1e8ee', hill: '#78a070', hill2: '#5c8657',
        wallA: '#e0a524', wallB: '#2b2b2b', stand: '#2f7d4c',
      },
      hills: 160,
      points: [
        [5600, 4300, 30], [4800, 4300, 30],
        // Abbey, Farm, Village
        [4200, 4200, 32], [3800, 4000, 34], [3400, 3950, 34], [3100, 3700, 36],
        // The Loop, Aintree
        [2750, 3800, 38], [2500, 3600, 40],
        // Wellington-Gerade
        [2450, 3000, 70], [2420, 2300, 95],
        // Brooklands, Luffield
        [2300, 1900, 105], [1950, 1750, 108], [1550, 1650, 110], [1400, 1300, 108], [1650, 1000, 100],
        // Woodcote, Start-Gerade alt
        [2300, 900, 92], [3300, 900, 82],
        // Copse
        [4100, 950, 72], [4600, 1150, 62],
        // Maggotts, Becketts, Chapel
        [4950, 1400, 55], [5300, 1450, 48], [5600, 1700, 40], [5850, 1750, 34],
        // Hangar-Gerade
        [6400, 2250, 22], [6900, 2850, 12],
        // Stowe
        [7200, 3250, 8], [7150, 3650, 10],
        // Vale, Club
        [6850, 3900, 26], [6500, 4050, 28], [6150, 4300, 30],
      ],
      itemRows: [0.15, 0.45, 0.75],
      trees: 420,
    },
  ];

  // ---------------------------------------------------------------- Geometrie
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    const out = [];
    for (let k = 0; k < 3; k++) {
      out.push(0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
    }
    return out;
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
  // Gleichmaessig neu abtasten (Abstand step, in der Ebene gemessen)
  function resample(pts, step) {
    const src = pts.concat([pts[0]]);
    const out = [src[0].slice()];
    let carry = 0;
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1];
      const b = src[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let d = step - carry;
      while (d <= len) {
        const t = d / len;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        d += step;
      }
      carry = len - (d - step);
    }
    const last = out[out.length - 1];
    if (Math.hypot(last[0] - out[0][0], last[1] - out[0][1]) < step * 0.5) out.pop();
    return out;
  }
  // Ebene Glaettung (Fahrlinie) und Hoehenglaettung
  function smoothRing(pts, k, radius, iterations) {
    const n = pts.length;
    let cur = pts.map((p) => p.slice());
    for (let it = 0; it < iterations; it++) {
      const next = cur.map((p) => p.slice());
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let o = -radius; o <= radius; o++) s += cur[(i + o + n) % n][k];
        next[i][k] = s / (2 * radius + 1);
      }
      cur = next;
    }
    return cur;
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

  // Glatte Wertrauschen-Huegel
  function makeNoise(seed) {
    const rnd = mulberry(seed);
    const perm = [];
    for (let i = 0; i < 256; i++) perm.push(rnd());
    const v = (ix, iy) => perm[(((ix * 73856093) ^ (iy * 19349663)) >>> 0) % 256];
    const smooth = (t) => t * t * (3 - 2 * t);
    function n2(x, y) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = smooth(x - ix);
      const fy = smooth(y - iy);
      const a = v(ix, iy);
      const b = v(ix + 1, iy);
      const c = v(ix, iy + 1);
      const d = v(ix + 1, iy + 1);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
    return (x, y) => n2(x / 1400, y / 1400) * 0.6 + n2(x / 600 + 50, y / 600) * 0.3 + n2(x / 250, y / 250 + 90) * 0.1;
  }

  function build(def) {
    const SCALE = 1.4;
    const pts = def.points.map(([x, y, z]) => [x * SCALE, y * SCALE, z * 1.2]);
    const raw = smoothClosed(pts, 20);
    let center = resample(raw, 12);
    center = smoothRing(center, 2, 12, 3); // Hoehe sanft
    const n = center.length;
    const dirs = center.map((p, i) => {
      const a = center[(i - 2 + n) % n];
      const b = center[(i + 2) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      return [dx / l, dy / l];
    });
    const normals = dirs.map(([dx, dy]) => [-dy, dx]); // zeigt nach rechts (y nach unten)
    // Kruemmung -> Kurvenradius je Punkt (fuer Innenwaende)
    const radius = center.map((p, i) => {
      const a = dirs[(i - 6 + n) % n];
      const b = dirs[(i + 6) % n];
      let ang = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
      const len = 12 * 12;
      if (Math.abs(ang) < 1e-4) return { r: 1e9, side: 0 };
      return { r: len / Math.abs(ang), side: Math.sign(ang) }; // side +1: Rechtskurve
    });
    // Abstand der Leitplanken je Seite (innen bei engen Kurven naeher)
    const wallDist = def.width / 2 + def.runoff;
    const wallL = [];
    const wallR = [];
    for (let i = 0; i < n; i++) {
      const { r, side } = radius[i];
      const inner = Math.max(def.width / 2 + 25, Math.min(wallDist, r * 0.8));
      wallR.push(side > 0 ? inner : wallDist);
      wallL.push(side < 0 ? inner : wallDist);
    }
    // gleitend glaetten, damit die Waende keine Zacken haben
    const smoothArr = (arr, rad) => arr.map((_, i) => {
      let m = Infinity;
      for (let o = -rad; o <= rad; o++) m = Math.min(m, arr[(i + o + n) % n]);
      return m;
    });
    const wl = smoothArr(wallL, 10);
    const wr = smoothArr(wallR, 10);

    let length = 0;
    const dist = [0];
    for (let i = 1; i <= n; i++) {
      const a = center[i - 1];
      const b = center[i % n];
      length += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (i < n) dist.push(length);
    }

    // Weltgrenzen
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of center) {
      minX = Math.min(minX, p[0]);
      minY = Math.min(minY, p[1]);
      maxX = Math.max(maxX, p[0]);
      maxY = Math.max(maxY, p[1]);
    }
    const pad = 1500;
    const bounds = { x0: minX - pad, y0: minY - pad, x1: maxX + pad, y1: maxY + pad };

    // Gelaende-Hoehenfeld: an der Strecke deren Hoehe, weiter weg Huegel
    const noise = makeNoise(def.id.length * 31 + 7);
    const cell = 80;
    const gw = Math.ceil((bounds.x1 - bounds.x0) / cell) + 1;
    const gh = Math.ceil((bounds.y1 - bounds.y0) / cell) + 1;
    const heights = new Float32Array(gw * gh);
    const near = new Int32Array(gw * gh);
    // grobe Suche ueber jeden 4. Punkt, dann fein
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const x = bounds.x0 + gx * cell;
        const y = bounds.y0 + gy * cell;
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < n; i += 4) {
          const d = (center[i][0] - x) ** 2 + (center[i][1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        for (let o = -4; o <= 4; o++) {
          const i = (best + o + n) % n;
          const d = (center[i][0] - x) ** 2 + (center[i][1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        const d = Math.sqrt(bd);
        const base = center[best][2];
        const edge = def.width / 2 + def.runoff + 60;
        let h;
        if (d < edge) h = base - 3;
        else {
          const t = Math.min(1, (d - edge) / 900);
          const s = t * t * (3 - 2 * t);
          h = base - 3 + s * (noise(x, y) - 0.35) * def.hills * 2.2 + s * 30;
        }
        heights[gy * gw + gx] = h;
        near[gy * gw + gx] = best;
      }
    }
    const terrain = { x0: bounds.x0, y0: bounds.y0, cell, gw, gh, heights };

    // Item-Kisten: Reihen quer zur Fahrbahn
    const items = [];
    for (const f of def.itemRows) {
      const i = Math.floor(f * n) % n;
      const [cx, cy] = center[i];
      const [nx, ny] = normals[i];
      const spread = def.width * 0.3;
      for (const o of [-1, 0, 1]) items.push({ x: cx + nx * spread * o, y: cy + ny * spread * o, idx: i });
    }

    // Startaufstellung: versetzt hinter der Linie
    const grid = [];
    for (let k = 0; k < 4; k++) {
      const back = 5 + k * 5;
      const i = (n - back) % n;
      const [cx, cy] = center[i];
      const [nx, ny] = normals[i];
      const side = k % 2 === 0 ? -1 : 1;
      const [dx, dy] = dirs[i];
      grid.push({ x: cx + nx * def.width * 0.2 * side, y: cy + ny * def.width * 0.2 * side, angle: Math.atan2(dy, dx), idx: i });
    }

    // Baeume ausserhalb der Leitplanken
    const rnd = mulberry(def.id.length * 977 + n);
    const trees = [];
    let tries = 0;
    while (trees.length < def.trees && tries < def.trees * 30) {
      tries++;
      const x = bounds.x0 + 300 + rnd() * (bounds.x1 - bounds.x0 - 600);
      const y = bounds.y0 + 300 + rnd() * (bounds.y1 - bounds.y0 - 600);
      const gx = Math.round((x - bounds.x0) / cell);
      const gy = Math.round((y - bounds.y0) / cell);
      const i = near[gy * gw + gx];
      const d = Math.hypot(center[i][0] - x, center[i][1] - y);
      if (d < wallDist + 90) continue;
      // Wald-Gruppen: in "Waldgebieten" dichter
      if (noise(x + 999, y - 999) < 0.45 && rnd() < 0.7) continue;
      trees.push({ x, y, s: 0.8 + rnd() * 0.6, kind: rnd() < 0.25 ? 1 : 0 });
    }

    // Tribuenen: an der Start-Geraden und in der Mitte der Runde
    const stands = [];
    for (const f of [0.97, 0.02, 0.5]) {
      const i = Math.floor(f * n) % n;
      for (const side of [1]) {
        const off = (side > 0 ? wr[i] : wl[i]) + 120;
        const [cx, cy, cz] = center[i];
        const [nx, ny] = normals[i];
        const [dx, dy] = dirs[i];
        stands.push({ x: cx + nx * off * side, y: cy + ny * off * side, z: cz, angle: Math.atan2(dy, dx), len: 700, depth: 120, height: 90 });
      }
    }

    return Object.assign({}, def, {
      center, dirs, normals, dist, length, wallL: wl, wallR: wr, items, grid, trees, stands, terrain, bounds,
      cps: [0.25, 0.5, 0.75],
      minRadius: Math.min(...radius.map((r) => r.r)),
    });
  }

  // Gelaendehoehe (bilinear)
  function terrainHeight(t, x, y) {
    const T = t.terrain;
    const fx = (x - T.x0) / T.cell;
    const fy = (y - T.y0) / T.cell;
    const ix = Math.max(0, Math.min(T.gw - 2, Math.floor(fx)));
    const iy = Math.max(0, Math.min(T.gh - 2, Math.floor(fy)));
    const ax = Math.max(0, Math.min(1, fx - ix));
    const ay = Math.max(0, Math.min(1, fy - iy));
    const h = T.heights;
    const a = h[iy * T.gw + ix];
    const b = h[iy * T.gw + ix + 1];
    const c = h[(iy + 1) * T.gw + ix];
    const d = h[(iy + 1) * T.gw + ix + 1];
    return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
  }

  global.KART_TRACKS = TRACKS;
  global.buildTrack = build;
  global.terrainHeight = terrainHeight;
})(window);
