// Strecken: Verlauf und Hoehen nach echten Daten (trackdata.js). Welt-Einheiten, y zeigt auf der Karte nach unten, z ist die Hoehe.
// Jede Strecke: Kontrollpunkte [x, y, z] in Fahrtrichtung, Punkt 0 liegt kurz vor Start/Ziel.
(function (global) {
  'use strict';

  const D = global.KART_TRACKDATA || {};
  // Verlauf und Hoehen aus echten Daten (trackdata.js), Massstab 6.5 Einheiten pro Meter
  const TRACKS = [
    {
      id: 'monza',
      name: 'Monza',
      desc: 'Highspeed: lange Geraden, harte Bremszonen, Lesmo, Parabolica',
      difficulty: 1,
      width: 190,
      runoff: 150,
      theme: {
        grass: '#5c9e45', grass2: '#548f3f', skyTop: '#3d84e0', skyLow: '#cfe6f7', hill: '#7aa874', hill2: '#5d8f5b',
        wallA: '#d23a3a', wallB: '#f2f2f2', stand: '#c43c3c',
      },
      trees: 520,
    },
    {
      id: 'spa',
      name: 'Spa',
      desc: 'Berg und Tal: Eau Rouge, Raidillon, Kemmel, Pouhon, Blanchimont',
      difficulty: 3,
      width: 180,
      runoff: 140,
      theme: {
        grass: '#4f8f43', grass2: '#47833c', skyTop: '#5a8fcf', skyLow: '#dbe7ee', hill: '#3e7650', hill2: '#2c5e3c',
        wallA: '#2d6ad6', wallB: '#f2f2f2', stand: '#3a63b8',
      },
      trees: 700,
    },
    {
      id: 'silverstone',
      name: 'Silverstone',
      desc: 'Schnell und fluessig: Copse, Maggotts, Becketts, Stowe',
      difficulty: 2,
      width: 190,
      runoff: 150,
      theme: {
        grass: '#5a9a4a', grass2: '#528d43', skyTop: '#6f97c9', skyLow: '#e1e8ee', hill: '#78a070', hill2: '#5c8657',
        wallA: '#e0a524', wallB: '#2b2b2b', stand: '#2f7d4c',
      },
      trees: 420,
    },
  ].map((t) => Object.assign(t, { points: D[t.id].points, dem: D[t.id].dem }));

  function demHeight(dem, x, y) {
    const fx = Math.max(0, Math.min(dem.gw - 1.001, (x - dem.x0) / dem.cell));
    const fy = Math.max(0, Math.min(dem.gh - 1.001, (y - dem.y0) / dem.cell));
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const ax = fx - ix;
    const ay = fy - iy;
    const h = dem.h;
    const g = dem.gw;
    const a = h[iy * g + ix];
    const b = h[iy * g + ix + 1];
    const c = h[(iy + 1) * g + ix];
    const d = h[(iy + 1) * g + ix + 1];
    return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
  }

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
    const pts = def.points.map((p) => p.slice());
    const raw = smoothClosed(pts, 12);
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
    const pad = 2600;
    const bounds = { x0: minX - pad, y0: minY - pad, x1: maxX + pad, y1: maxY + pad };

    // Gelaende-Hoehenfeld: an der Strecke deren Hoehe, weiter weg Huegel
    const noise = makeNoise(def.id.length * 31 + 7);
    const cell = 90;
    const gw = Math.ceil((bounds.x1 - bounds.x0) / cell) + 1;
    const gh = Math.ceil((bounds.y1 - bounds.y0) / cell) + 1;
    const heights = new Float32Array(gw * gh);
    const near = new Int32Array(gw * gh);
    // naechster Streckenpunkt je Zelle: nur im Umkreis der Strecke suchen
    const edge = def.width / 2 + def.runoff + 60;
    const R = edge + 560;
    const best2 = new Float32Array(gw * gh).fill(Infinity);
    near.fill(-1);
    const rc = Math.ceil(R / cell);
    for (let i = 0; i < n; i += 2) {
      const [px, py] = center[i];
      const cx = Math.round((px - bounds.x0) / cell);
      const cy = Math.round((py - bounds.y0) / cell);
      for (let gy = Math.max(0, cy - rc); gy <= Math.min(gh - 1, cy + rc); gy++) {
        for (let gx = Math.max(0, cx - rc); gx <= Math.min(gw - 1, cx + rc); gx++) {
          const dx = bounds.x0 + gx * cell - px;
          const dy = bounds.y0 + gy * cell - py;
          const d = dx * dx + dy * dy;
          const j = gy * gw + gx;
          if (d < best2[j]) {
            best2[j] = d;
            near[j] = i;
          }
        }
      }
    }
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const j = gy * gw + gx;
        const x = bounds.x0 + gx * cell;
        const y = bounds.y0 + gy * cell;
        const dem = demHeight(def.dem, x, y);
        if (near[j] < 0) {
          heights[j] = dem;
          continue;
        }
        // nahe der Strecke deren Hoehe, weiter weg das echte Gelaende
        const base = center[near[j]][2];
        const t = Math.max(0, Math.min(1, (Math.sqrt(best2[j]) - edge) / 500));
        const s = t * t * (3 - 2 * t);
        heights[j] = base - 3 + s * (dem - base + 3);
      }
    }
    const terrain = { x0: bounds.x0, y0: bounds.y0, cell, gw, gh, heights };

    // Item-Kisten: Reihen quer zur Fahrbahn
    const items = [];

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
      if (i < 0) {
        if (noise(x + 999, y - 999) < 0.45 && rnd() < 0.7) continue;
        trees.push({ x, y, s: 0.8 + rnd() * 0.6, kind: rnd() < 0.25 ? 1 : 0 });
        continue;
      }
      const d = Math.hypot(center[i][0] - x, center[i][1] - y);
      if (d < wallDist + 90) continue;
      // Wald-Gruppen: in "Waldgebieten" dichter
      if (noise(x + 999, y - 999) < 0.45 && rnd() < 0.7) continue;
      trees.push({ x, y, s: 0.8 + rnd() * 0.6, kind: rnd() < 0.25 ? 1 : 0 });
    }

    // Tribuenen: nur wo sie weder Strecke noch Kamera im Weg stehen
    const stands = [];
    const LEN = 700;
    const clear = (x, y) => {
      for (let j = 0; j < n; j += 3) {
        const d = Math.hypot(center[j][0] - x, center[j][1] - y);
        if (d < Math.max(wl[j], wr[j]) + 40) return false;
      }
      return true;
    };
    for (const f of [0.985, 0.03, 0.5, 0.25, 0.75]) {
      const i0 = Math.floor(f * n) % n;
      let done = false;
      for (let o = 0; o < 120 && !done; o += 6) {
        for (const sg of [1, -1]) {
          const i = (i0 + o * sg + n) % n;
          for (const side of [1, -1]) {
            const off = (side > 0 ? wr[i] : wl[i]) + 60;
            const [cx, cy, cz] = center[i];
            const [nx, ny] = normals[i];
            const [dx, dy] = dirs[i];
            const x = cx + nx * off * side;
            const y = cy + ny * off * side;
            if (stands.some((st) => Math.hypot(st.x - x, st.y - y) < LEN * 1.2)) continue;
            let ok = true;
            for (let lx = -LEN / 2; lx <= LEN / 2 && ok; lx += 50) {
              for (const ly of [0, 70, 130]) {
                if (!clear(x + dx * lx + nx * ly * side, y + dy * lx + ny * ly * side)) {
                  ok = false;
                  break;
                }
              }
            }
            if (!ok) continue;
            stands.push({ x, y, z: cz, angle: Math.atan2(dy, dx) + (side > 0 ? 0 : Math.PI), len: LEN, depth: 120, height: 90 });
            done = true;
            break;
          }
          if (done) break;
        }
      }
      if (stands.length >= 4) break;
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
