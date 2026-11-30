// Kleine 3D-Engine (WebGL) fuer den Racer: Gelaende mit Huegeln, Strasse, Leitplanken,
// Tribuenen, Baeume (Billboards), Rennwagen. Welt: x rechts, y auf der Karte nach unten, z oben.
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- Mathe
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
  };
  // Spaltenweise 4x4 (WebGL-Konvention)
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  }
  function perspective(fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2);
    const o = new Float32Array(16);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) / (near - far);
    o[11] = -1;
    o[14] = (2 * far * near) / (near - far);
    return o;
  }
  // Kamera-Basis: R = Z x F, U = F x R (passt zu y-nach-unten-Karte)
  function cameraBasis(eye, target) {
    const F = V.norm(V.sub(target, eye));
    let R = V.cross([0, 0, 1], F);
    if (Math.hypot(R[0], R[1], R[2]) < 1e-5) R = [0, 1, 0];
    R = V.norm(R);
    const U = V.cross(F, R);
    return { F, R, U };
  }
  function viewMatrix(eye, B) {
    const { F, R, U } = B;
    const o = new Float32Array(16);
    o[0] = R[0]; o[4] = R[1]; o[8] = R[2]; o[12] = -V.dot(R, eye);
    o[1] = U[0]; o[5] = U[1]; o[9] = U[2]; o[13] = -V.dot(U, eye);
    o[2] = -F[0]; o[6] = -F[1]; o[10] = -F[2]; o[14] = V.dot(F, eye);
    o[15] = 1;
    return o;
  }
  function modelMatrix(x, y, z, yaw, pitch) {
    // erst Neigung um die Querachse, dann Drehung um z, dann Verschiebung
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    // Rz * Ry(-pitch): x-Achse nach vorne geneigt
    const o = new Float32Array(16);
    o[0] = cy * cp; o[1] = sy * cp; o[2] = sp;
    o[4] = -sy; o[5] = cy; o[6] = 0;
    o[8] = -cy * sp; o[9] = -sy * sp; o[10] = cp;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  }

  function hex(c) {
    const n = parseInt(c.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // ---------------------------------------------------------------- Shader
  const FOG = `
uniform vec3 uEye;
uniform vec3 uFogCol;
uniform vec2 uFog;
vec3 fog(vec3 c, vec3 wp) {
  float d = length(wp - uEye);
  return mix(c, uFogCol, smoothstep(uFog.x, uFog.y, d) * 0.9);
}`;

  const SRC = {
    sky: {
      vs: `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.999, 1.0); }`,
      fs: `precision highp float;
uniform vec3 uF; uniform vec3 uR; uniform vec3 uU;
uniform vec2 uCenter; uniform float uFocal;
uniform vec3 uSkyTop; uniform vec3 uSkyLow; uniform vec3 uHill; uniform vec3 uHill2;
float hills(float a, float f1, float f2, float f3) { return 0.5 + 0.25*sin(a*f1+1.3) + 0.15*sin(a*f2+4.1) + 0.1*sin(a*f3+0.7); }
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uFocal;
  vec3 d = uF + p.x*uR + p.y*uU;
  float elev = d.z / length(d.xy);
  float ang = atan(d.y, d.x);
  vec3 sky = mix(uSkyLow, uSkyTop, clamp(elev*2.5, 0.0, 1.0));
  float h1 = 0.02 + 0.06*hills(ang, 3.0, 7.0, 13.0);
  float h2 = 0.005 + 0.035*hills(ang, 5.0, 11.0, 17.0);
  if (elev < h1) sky = mix(uHill, uSkyLow, 0.35);
  if (elev < h2) sky = mix(uHill2, uSkyLow, 0.25);
  gl_FragColor = vec4(sky, 1.0);
}`,
    },
    lit: {
      vs: `attribute vec3 aPos; attribute vec3 aNormal; attribute vec3 aColor;
uniform mat4 uVP; uniform mat4 uModel;
varying vec3 vCol; varying vec3 vN; varying vec3 vW;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vCol = aColor; vN = mat3(uModel) * aNormal;
  gl_Position = uVP * w;
}`,
      fs: `precision highp float;
varying vec3 vCol; varying vec3 vN; varying vec3 vW;
${FOG}
void main(){
  vec3 L = normalize(vec3(0.45, -0.3, 0.85));
  float l = 0.5 + 0.55*max(dot(normalize(vN), L), 0.0);
  gl_FragColor = vec4(fog(vCol*l, vW), 1.0);
}`,
    },
    terrain: {
      vs: `attribute vec3 aPos; attribute vec3 aNormal; attribute float aShade;
uniform mat4 uVP;
varying vec3 vN; varying vec3 vW; varying float vS;
void main(){ vW = aPos; vN = aNormal; vS = aShade; gl_Position = uVP * vec4(aPos, 1.0); }`,
      fs: `precision highp float;
varying vec3 vN; varying vec3 vW; varying float vS;
uniform vec3 uGrass; uniform vec3 uGrass2;
${FOG}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 L = normalize(vec3(0.45, -0.3, 0.85));
  float stripe = mod(floor((vW.x + vW.y) / 60.0), 2.0);
  vec3 c = mix(uGrass, uGrass2, stripe * vS);
  c *= 0.93 + 0.12 * hash(floor(vW.xy / 9.0));
  c = mix(c, c * vec3(0.85, 0.9, 0.75), 1.0 - vS);
  float l = 0.45 + 0.6*max(dot(normalize(vN), L), 0.0);
  gl_FragColor = vec4(fog(c*l, vW), 1.0);
}`,
    },
    road: {
      vs: `attribute vec3 aPos; attribute vec2 aUV;
uniform mat4 uVP;
varying vec2 vUV; varying vec3 vW;
void main(){ vW = aPos; vUV = aUV; gl_Position = uVP * vec4(aPos, 1.0); }`,
      fs: `precision highp float;
varying vec2 vUV; varying vec3 vW;
uniform float uEdge; uniform vec3 uCurbA; uniform vec3 uCurbB;
${FOG}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float au = abs(vUV.x);
  vec3 c = vec3(0.32, 0.33, 0.35) * (0.94 + 0.1*hash(floor(vW.xy / 3.0)));
  // Fahrspur etwas dunkler (abgefahren)
  c *= 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.5, abs(au - 0.35)));
  if (au > uEdge) {
    c = mod(floor(vUV.y / 14.0), 2.0) < 1.0 ? uCurbA : uCurbB;
  } else if (au > uEdge - 0.03 && au < uEdge - 0.012) {
    c = vec3(0.92);
  }
  // Start/Ziel
  if (vUV.y < 26.0 && au < uEdge) {
    float ch = mod(floor((vUV.x + 1.0) * 9.0) + floor(vUV.y / 13.0), 2.0);
    c = ch < 1.0 ? vec3(0.95) : vec3(0.08);
  }
  gl_FragColor = vec4(fog(c, vW), 1.0);
}`,
    },
    sprite: {
      vs: `attribute vec3 aCenter; attribute vec2 aCorner; attribute vec2 aSize; attribute vec4 aUV; attribute float aFlat;
uniform mat4 uVP; uniform vec3 uRight;
varying vec2 vUV; varying vec3 vW;
void main(){
  vec3 p;
  if (aFlat > 0.5) {
    // flach auf dem Boden, gedreht um aFlat-1 (Bogenmass)
    float a = aFlat - 1.0;
    vec2 o = vec2(aCorner.x * aSize.x, (aCorner.y - 0.5) * aSize.y);
    p = aCenter + vec3(o.x*cos(a) - o.y*sin(a), o.x*sin(a) + o.y*cos(a), 0.0);
  } else {
    p = aCenter + uRight * (aCorner.x * aSize.x) + vec3(0.0, 0.0, aCorner.y * aSize.y);
  }
  vW = p;
  vUV = mix(aUV.xy, aUV.zw, vec2(aCorner.x + 0.5, 1.0 - aCorner.y));
  gl_Position = uVP * vec4(p, 1.0);
}`,
      fs: `precision highp float;
varying vec2 vUV; varying vec3 vW;
uniform sampler2D uTex;
${FOG}
void main(){
  vec4 t = texture2D(uTex, vUV);
  if (t.a < 0.5) discard;
  gl_FragColor = vec4(fog(t.rgb, vW), 1.0);
}`,
    },
  };

  // ---------------------------------------------------------------- Bild-Atlas fuer Billboards
  const ATLAS = 1024;
  const CELLS = {}; // name -> [u0,v0,u1,v1]
  function makeAtlas() {
    const c = document.createElement('canvas');
    c.width = c.height = ATLAS;
    const g = c.getContext('2d');
    const cell = 256;
    let slot = 0;
    const add = (name, draw) => {
      const x = (slot % 4) * cell;
      const y = Math.floor(slot / 4) * cell;
      slot++;
      g.save();
      g.translate(x, y);
      g.beginPath();
      g.rect(2, 2, cell - 4, cell - 4);
      g.clip();
      draw(g, cell);
      g.restore();
      CELLS[name] = [(x + 3) / ATLAS, (y + 3) / ATLAS, (x + cell - 3) / ATLAS, (y + cell - 3) / ATLAS];
    };
    add('tree', (g, s) => {
      g.fillStyle = '#6b4a2b';
      g.fillRect(s * 0.45, s * 0.6, s * 0.1, s * 0.4);
      const blobs = [[0.5, 0.42, 0.3, '#1f5e2a'], [0.33, 0.5, 0.2, '#2a7334'], [0.67, 0.5, 0.2, '#2a7334'], [0.45, 0.28, 0.2, '#3a8a43'], [0.4, 0.22, 0.08, '#5aaa5d']];
      for (const [x, y, r, col] of blobs) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(x * s, y * s, r * s, 0, Math.PI * 2);
        g.fill();
      }
    });
    add('pine', (g, s) => {
      g.fillStyle = '#5a3d22';
      g.fillRect(s * 0.46, s * 0.75, s * 0.08, s * 0.25);
      const layers = [[0.8, 0.42, '#1b4d2a'], [0.6, 0.34, '#235d33'], [0.4, 0.26, '#2c6e3c'], [0.2, 0.17, '#367d45']];
      for (const [y, w, col] of layers) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(s * 0.5, (y - 0.3) * s);
        g.lineTo(s * (0.5 + w), y * s);
        g.lineTo(s * (0.5 - w), y * s);
        g.closePath();
        g.fill();
      }
    });
    add('box', (g, s) => {
      const grd = g.createLinearGradient(0, 0, s, s);
      grd.addColorStop(0, '#ff5ecb');
      grd.addColorStop(0.5, '#ffd23f');
      grd.addColorStop(1, '#3fd2ff');
      g.fillStyle = grd;
      g.fillRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8);
      g.lineWidth = s * 0.06;
      g.strokeStyle = '#fff';
      g.strokeRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8);
      g.fillStyle = '#fff';
      g.font = `bold ${s * 0.6}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = s * 0.03;
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.strokeText('?', s * 0.5, s * 0.53);
      g.fillText('?', s * 0.5, s * 0.53);
    });
    add('oil', (g, s) => {
      g.fillStyle = '#101012';
      g.beginPath();
      g.ellipse(s * 0.48, s * 0.5, s * 0.36, s * 0.3, 0, 0, Math.PI * 2);
      g.ellipse(s * 0.7, s * 0.62, s * 0.2, s * 0.16, 0, 0, Math.PI * 2);
      g.ellipse(s * 0.3, s * 0.35, s * 0.16, s * 0.12, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#7a52d6';
      g.beginPath();
      g.ellipse(s * 0.4, s * 0.42, s * 0.12, s * 0.04, 0.4, 0, Math.PI * 2);
      g.fill();
    });
    add('shadow', (g, s) => {
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.beginPath();
      g.ellipse(s * 0.5, s * 0.5, s * 0.46, s * 0.4, 0, 0, Math.PI * 2);
      g.fill();
    });
    const dot = (name, col) =>
      add(name, (g, s) => {
        g.fillStyle = col;
        g.beginPath();
        g.arc(s * 0.5, s * 0.5, s * 0.42, 0, Math.PI * 2);
        g.fill();
      });
    dot('spark-white', '#eeeeee');
    dot('spark-blue', '#4fc3ff');
    dot('spark-orange', '#ff8a1f');
    dot('flame', '#ffb22e');
    dot('dust-green', '#6b8f3a');
    dot('dust-brown', '#9a8058');
    add('flag', (g, s) => {
      g.fillStyle = '#ddd';
      g.fillRect(s * 0.1, 0, s * 0.06, s);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) {
          g.fillStyle = (i + j) % 2 ? '#111' : '#fff';
          g.fillRect(s * 0.16 + i * s * 0.18, s * 0.05 + j * s * 0.15, s * 0.18, s * 0.15);
        }
    });
    return c;
  }

  // ---------------------------------------------------------------- Mesh-Hilfen
  class MeshBuilder {
    constructor() {
      this.pos = [];
      this.nor = [];
      this.col = [];
    }
    tri(a, b, c, color) {
      let n = V.norm(V.cross(V.sub(b, a), V.sub(c, a)));
      for (const p of [a, b, c]) {
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(n[0], n[1], n[2]);
        this.col.push(color[0], color[1], color[2]);
      }
    }
    quad(a, b, c, d, color) {
      this.tri(a, b, c, color);
      this.tri(a, c, d, color);
    }
    // Quader mit unterschiedlich breiter/hoher Vorder- und Rueckseite (x0 hinten, x1 vorne)
    frustum(x0, x1, w0, w1, z0b, z1b, z0f, z1f, cy, color, colorTop) {
      const P = (x, y, z) => [x, y, z];
      const b = [P(x0, cy - w0, z0b), P(x0, cy + w0, z0b), P(x0, cy + w0, z1b), P(x0, cy - w0, z1b)];
      const f = [P(x1, cy - w1, z0f), P(x1, cy + w1, z0f), P(x1, cy + w1, z1f), P(x1, cy - w1, z1f)];
      const top = colorTop || color;
      this.quad(b[0], b[1], b[2], b[3], color); // hinten
      this.quad(f[0], f[3], f[2], f[1], color); // vorne
      this.quad(b[3], b[2], f[2], f[3], top); // oben
      this.quad(b[0], f[0], f[1], b[1], color); // unten
      this.quad(b[0], b[3], f[3], f[0], color); // links
      this.quad(b[1], f[1], f[2], b[2], color); // rechts
    }
    box(x0, x1, y0, y1, z0, z1, color, colorTop) {
      const w = (y1 - y0) / 2;
      this.frustum(x0, x1, w, w, z0, z1, z0, z1, (y0 + y1) / 2, color, colorTop);
    }
    // Rad: Zylinder entlang y
    wheel(cx, cy, cz, r, w, tire, rim) {
      const seg = 14;
      const y0 = cy - w / 2;
      const y1 = cy + w / 2;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2;
        const a1 = ((i + 1) / seg) * Math.PI * 2;
        const p = (a, y, rr) => [cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr];
        this.quad(p(a0, y0, r), p(a1, y0, r), p(a1, y1, r), p(a0, y1, r), tire);
        const side = cy > 0 ? y1 : y0;
        this.tri([cx, side, cz], p(a0, side, r * 0.62), p(a1, side, r * 0.62), rim);
        this.quad(p(a0, side, r * 0.62), p(a0, side, r), p(a1, side, r), p(a1, side, r * 0.62), tire);
        const other = cy > 0 ? y0 : y1;
        this.tri([cx, other, cz], p(a1, other, r), p(a0, other, r), tire);
      }
    }
  }

  // Formel-Rennwagen (eigenes Design), Laenge ~52, Breite ~28
  function buildCar(mainHex, accentHex) {
    const M = hex(mainHex);
    const A = hex(accentHex);
    const D = [0.1, 0.1, 0.11];
    const C = [0.18, 0.18, 0.2];
    const W = [0.95, 0.95, 0.95];
    const mb = new MeshBuilder();
    // Unterboden
    mb.box(-20, 16, -11, 11, 1.2, 2.2, D);
    // Monocoque
    mb.frustum(-12, 12, 6, 5, 2.2, 9, 2.2, 8.5, 0, M);
    // Nase
    mb.frustum(12, 27, 5, 2, 2.2, 8.5, 2.6, 5.2, 0, M);
    // Frontfluegel + Endplatten
    mb.box(23, 29, -13, 13, 0.8, 2.0, A);
    mb.box(25, 29, -13, -11.5, 0.8, 4.5, D);
    mb.box(25, 29, 11.5, 13, 0.8, 4.5, D);
    // Seitenkaesten
    mb.frustum(-10, 7, 9.5, 10.5, 2.2, 6.5, 2.2, 7.5, 0, M, M);
    // Motorabdeckung mit Airbox
    mb.frustum(-20, -2, 2.5, 5.5, 4, 8.5, 4, 13, 0, M);
    mb.box(-4, -1, -2.2, 2.2, 13, 14.5, D);
    // Cockpit, Helm, Halo
    mb.box(-2, 7, -3.5, 3.5, 8.5, 9.4, D);
    mb.box(-1, 3, -2.5, 2.5, 9.4, 13, W, W);
    mb.box(-0.8, 3.2, -2.6, 2.6, 11, 11.8, A);
    mb.box(-2, 9, -0.6, 0.6, 13.8, 14.6, C);
    mb.box(8, 9.2, -0.6, 0.6, 9, 14.6, C);
    mb.box(-2, -1, -3.8, -3.2, 9, 14.6, C);
    mb.box(-2, -1, 3.2, 3.8, 9, 14.6, C);
    // Heckfluegel
    mb.box(-27, -21, -10, 10, 13, 15.5, A);
    mb.box(-27, -20, -10.5, -9.5, 4, 16, D);
    mb.box(-27, -20, 9.5, 10.5, 4, 16, D);
    mb.box(-24, -22, -0.8, 0.8, 7, 13, D);
    // Diffusor
    mb.box(-24, -19, -9, 9, 1.2, 4, D);
    // Startnummernfeld
    mb.box(13, 20, -2.2, 2.2, 5.3, 5.6, W, W);
    // Raeder
    const tire = [0.08, 0.08, 0.09];
    const rim = [0.55, 0.55, 0.58];
    mb.wheel(18, -13.5, 6, 6, 7, tire, rim);
    mb.wheel(18, 13.5, 6, 6, 7, tire, rim);
    mb.wheel(-17, -13.8, 6.8, 6.8, 9, tire, rim);
    mb.wheel(-17, 13.8, 6.8, 6.8, 9, tire, rim);
    return mb;
  }

  // ---------------------------------------------------------------- Engine
  class Engine {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: true, alpha: false, depth: true };
      const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
      if (!gl) throw new Error('WebGL nicht verfuegbar');
      this.gl = gl;
      this.isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      if (!this.isGL2) {
        this.u32 = gl.getExtension('OES_element_index_uint');
      }
      this.progs = {};
      for (const [name, src] of Object.entries(SRC)) this.progs[name] = this._program(src.vs, src.fs);
      this.skyBuf = this._buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
      // Atlas
      this.atlasTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas());
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.cars = {};
      this.dyn = { sprite: gl.createBuffer(), count: 0 };
    }

    _program(vs, fs) {
      const gl = this.gl;
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const info = { p, a: {}, u: {} };
      const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) {
        const a = gl.getActiveAttrib(p, i);
        info.a[a.name] = gl.getAttribLocation(p, a.name);
      }
      const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) {
        const u = gl.getActiveUniform(p, i);
        info.u[u.name] = gl.getUniformLocation(p, u.name);
      }
      return info;
    }
    _buffer(data, target) {
      const gl = this.gl;
      const b = gl.createBuffer();
      gl.bindBuffer(target || gl.ARRAY_BUFFER, b);
      gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    }
    _mesh(mb) {
      return {
        pos: this._buffer(new Float32Array(mb.pos)),
        nor: this._buffer(new Float32Array(mb.nor)),
        col: this._buffer(new Float32Array(mb.col)),
        count: mb.pos.length / 3,
      };
    }
    _attr(prog, name, buf, size) {
      const gl = this.gl;
      const loc = prog.a[name];
      if (loc == null || loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    _disableAttrs() {
      const gl = this.gl;
      for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    }

    carMesh(key, main, accent) {
      if (!this.cars[key]) this.cars[key] = this._mesh(buildCar(main, accent));
      return this.cars[key];
    }

    // ------------------------------------------------ Strecke aufbauen
    setTrack(t) {
      const gl = this.gl;
      this.track = t;
      const th = t.theme;
      this.theme = {
        grass: hex(th.grass), grass2: hex(th.grass2), skyTop: hex(th.skyTop), skyLow: hex(th.skyLow),
        hill: hex(th.hill), hill2: hex(th.hill2), curbA: [0.85, 0.16, 0.16], curbB: [0.95, 0.95, 0.95],
      };
      const n = t.center.length;
      // Gelaende
      const T = t.terrain;
      const pos = new Float32Array(T.gw * T.gh * 3);
      const nor = new Float32Array(T.gw * T.gh * 3);
      const shade = new Float32Array(T.gw * T.gh);
      const H = (x, y) => T.heights[Math.max(0, Math.min(T.gh - 1, y)) * T.gw + Math.max(0, Math.min(T.gw - 1, x))];
      const edge = t.width / 2 + t.runoff + 60;
      for (let y = 0; y < T.gh; y++)
        for (let x = 0; x < T.gw; x++) {
          const i = y * T.gw + x;
          pos[i * 3] = T.x0 + x * T.cell;
          pos[i * 3 + 1] = T.y0 + y * T.cell;
          pos[i * 3 + 2] = H(x, y);
          const nx = (H(x - 1, y) - H(x + 1, y)) / (2 * T.cell);
          const ny = (H(x, y - 1) - H(x, y + 1)) / (2 * T.cell);
          const nl = Math.hypot(nx, ny, 1);
          nor[i * 3] = nx / nl;
          nor[i * 3 + 1] = ny / nl;
          nor[i * 3 + 2] = 1 / nl;
          shade[i] = 1;
        }
      // Maehstreifen nur in Streckennaehe
      for (let y = 0; y < T.gh; y++)
        for (let x = 0; x < T.gw; x++) {
          const wx = T.x0 + x * T.cell;
          const wy = T.y0 + y * T.cell;
          let d = Infinity;
          for (let k = 0; k < n; k += 6) d = Math.min(d, (t.center[k][0] - wx) ** 2 + (t.center[k][1] - wy) ** 2);
          d = Math.sqrt(d);
          shade[y * T.gw + x] = d < edge + 200 ? 1 : Math.max(0, 1 - (d - edge - 200) / 500);
        }
      const idx = [];
      for (let y = 0; y < T.gh - 1; y++)
        for (let x = 0; x < T.gw - 1; x++) {
          const a = y * T.gw + x;
          idx.push(a, a + 1, a + T.gw, a + 1, a + T.gw + 1, a + T.gw);
        }
      const big = T.gw * T.gh > 65535;
      this.terrain = {
        pos: this._buffer(pos),
        nor: this._buffer(nor),
        shade: this._buffer(shade),
        idx: this._buffer(big ? new Uint32Array(idx) : new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER),
        count: idx.length,
        type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      };
      // Strasse als Band
      const curb = 16;
      const half = t.width / 2 + curb;
      const rp = [];
      const ruv = [];
      for (let k = 0; k <= n; k++) {
        const i = k % n;
        const [cx, cy, cz] = t.center[i];
        const [nx, ny] = t.normals[i];
        const v = k === n ? t.length : t.dist[i];
        rp.push(cx - nx * half, cy - ny * half, cz + 1.5, cx + nx * half, cy + ny * half, cz + 1.5);
        ruv.push(-1, v, 1, v);
      }
      this.road = { pos: this._buffer(new Float32Array(rp)), uv: this._buffer(new Float32Array(ruv)), count: (n + 1) * 2, edge: t.width / 2 / half };
      // Leitplanken / Reifenstapel
      const mb = new MeshBuilder();
      const cA = hex(th.wallA);
      const cB = hex(th.wallB);
      const wallH = 14;
      for (const side of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const off = (k) => (side > 0 ? t.wallR[k] : t.wallL[k]);
          const p = (k, o, z) => [t.center[k][0] + t.normals[k][0] * o * side, t.center[k][1] + t.normals[k][1] * o * side, t.center[k][2] + z];
          const col = Math.floor(i / 3) % 2 ? cA : cB;
          const a0 = p(i, off(i), 0);
          const b0 = p(j, off(j), 0);
          const a1 = p(i, off(i), wallH);
          const b1 = p(j, off(j), wallH);
          const a2 = p(i, off(i) + 8, wallH);
          const b2 = p(j, off(j) + 8, wallH);
          const a3 = p(i, off(i) + 8, -6);
          const b3 = p(j, off(j) + 8, -6);
          const a4 = p(i, off(i), -6);
          const b4 = p(j, off(j), -6);
          mb.quad(a4, b4, b1, a1, col);
          mb.quad(a1, b1, b2, a2, col);
          mb.quad(a2, b2, b3, a3, [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7]);
          void a0;
          void b0;
        }
      }
      // Tribuenen
      for (const s of t.stands) {
        const sm = new MeshBuilder();
        const sc = hex(th.stand);
        const L = s.len / 2;
        for (let r = 0; r < 6; r++) sm.box(-L, L, r * 18, r * 18 + 22, 0, 18 + r * 13, r % 2 ? sc : [sc[0] * 0.85, sc[1] * 0.85, sc[2] * 0.85]);
        sm.box(-L, L, 110, 120, 0, s.height + 20, [0.75, 0.75, 0.78]);
        sm.box(-L, L, -10, 125, s.height + 20, s.height + 26, [0.85, 0.85, 0.88]);
        for (let x = -L; x <= L; x += L / 3) sm.box(x - 3, x + 3, -8, -2, 0, s.height + 20, [0.6, 0.6, 0.62]);
        // in die Welt drehen: lokale y zeigt von der Strecke weg
        const c = Math.cos(s.angle);
        const si = Math.sin(s.angle);
        for (let i = 0; i < sm.pos.length; i += 3) {
          const lx = sm.pos[i];
          const ly = sm.pos[i + 1];
          sm.pos[i] = s.x + lx * c - ly * si;
          sm.pos[i + 1] = s.y + lx * si + ly * c;
          sm.pos[i + 2] += s.z - 4;
          const nx = sm.nor[i];
          const ny = sm.nor[i + 1];
          sm.nor[i] = nx * c - ny * si;
          sm.nor[i + 1] = nx * si + ny * c;
        }
        mb.pos.push(...sm.pos);
        mb.nor.push(...sm.nor);
        mb.col.push(...sm.col);
      }
      // Start-Bruecke
      {
        const [cx, cy, cz] = t.center[0];
        const [nx, ny] = t.normals[0];
        const [dx, dy] = t.dirs[0];
        const w = Math.max(t.wallL[0], t.wallR[0]) + 10;
        const gm = new MeshBuilder();
        gm.box(-6, 6, -w, -w + 12, 0, 110, [0.25, 0.25, 0.28]);
        gm.box(-6, 6, w - 12, w, 0, 110, [0.25, 0.25, 0.28]);
        gm.box(-8, 8, -w, w, 92, 116, [0.15, 0.15, 0.17]);
        const ang = Math.atan2(dy, dx);
        const c = Math.cos(ang);
        const si = Math.sin(ang);
        for (let i = 0; i < gm.pos.length; i += 3) {
          const lx = gm.pos[i];
          const ly = gm.pos[i + 1];
          gm.pos[i] = cx + lx * c - ly * si;
          gm.pos[i + 1] = cy + lx * si + ly * c;
          gm.pos[i + 2] += cz;
          const ax = gm.nor[i];
          const ay = gm.nor[i + 1];
          gm.nor[i] = ax * c - ay * si;
          gm.nor[i + 1] = ax * si + ay * c;
        }
        void nx;
        void ny;
        mb.pos.push(...gm.pos);
        mb.nor.push(...gm.nor);
        mb.col.push(...gm.col);
      }
      this.statics = this._mesh(mb);
      // Baeume als feste Billboards
      const sp = [];
      for (const tr of t.trees) {
        const z = terrainHeight(t, tr.x, tr.y) - 4;
        const h = (tr.kind ? 150 : 120) * tr.s;
        const w = (tr.kind ? 80 : 110) * tr.s;
        this._pushSprite(sp, tr.x, tr.y, z, w, h, tr.kind ? 'pine' : 'tree', 0);
      }
      this.treeBuf = this._buffer(new Float32Array(sp));
      this.treeCount = sp.length / SPRITE_STRIDE;
    }

    _pushSprite(arr, x, y, z, w, h, cell, flat) {
      const uv = CELLS[cell];
      const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]];
      for (const [cx, cy] of corners) arr.push(x, y, z, cx, cy, w, h, uv[0], uv[1], uv[2], uv[3], flat || 0);
    }

    // Dynamische Billboards fuer dieses Bild setzen: [{x,y,z,w,h,cell,flat}]
    setSprites(list) {
      const arr = [];
      for (const s of list) this._pushSprite(arr, s.x, s.y, s.z, s.w, s.h, s.cell, s.flat);
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.sprite);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
      this.dyn.count = arr.length / SPRITE_STRIDE;
    }

    resize(w, h) {
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
    }
    clear() {
      const gl = this.gl;
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.07, 0.08, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }

    // Kamera fuer einen Bildschirmbereich vorbereiten (vp in Geraete-Pixeln, Ursprung oben links)
    camera(eye, target, vp) {
      const aspect = vp.w / vp.h;
      const hfov = (78 * Math.PI) / 180;
      let fovY = 2 * Math.atan(Math.tan(hfov / 2) / aspect);
      fovY = Math.max((42 * Math.PI) / 180, Math.min((72 * Math.PI) / 180, fovY));
      const B = cameraBasis(eye, target);
      const P = perspective(fovY, aspect, 4, 9000);
      const Vm = viewMatrix(eye, B);
      return { eye, B, VP: mul(P, Vm), focal: vp.h / 2 / Math.tan(fovY / 2), vp };
    }

    // Weltpunkt -> Bildschirm (CSS-Pixel relativ zum Viewport), null wenn hinter der Kamera
    project(cam, x, y, z, dpr) {
      const m = cam.VP;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 1) return null;
      return { x: ((cx / cw + 1) / 2) * (cam.vp.w / dpr), y: ((1 - cy / cw) / 2) * (cam.vp.h / dpr), d: cw };
    }

    draw(cam, cars) {
      const gl = this.gl;
      const vp = cam.vp;
      const y = this.canvas.height - vp.y - vp.h;
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(vp.x, y, vp.w, vp.h);
      gl.scissor(vp.x, y, vp.w, vp.h);
      const th = this.theme;
      const fogU = (p) => {
        gl.uniform3fv(p.u.uEye, cam.eye);
        gl.uniform3fv(p.u.uFogCol, th.skyLow);
        gl.uniform2f(p.u.uFog, 1800, 5200);
      };
      // Himmel
      gl.disable(gl.DEPTH_TEST);
      let p = this.progs.sky;
      gl.useProgram(p.p);
      this._attr(p, 'aPos', this.skyBuf, 2);
      gl.uniform3fv(p.u.uF, cam.B.F);
      gl.uniform3fv(p.u.uR, cam.B.R);
      gl.uniform3fv(p.u.uU, cam.B.U);
      gl.uniform2f(p.u.uCenter, vp.x + vp.w / 2, y + vp.h / 2);
      gl.uniform1f(p.u.uFocal, cam.focal);
      gl.uniform3fv(p.u.uSkyTop, th.skyTop);
      gl.uniform3fv(p.u.uSkyLow, th.skyLow);
      gl.uniform3fv(p.u.uHill, th.hill);
      gl.uniform3fv(p.u.uHill2, th.hill2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this._disableAttrs();
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      // Gelaende
      p = this.progs.terrain;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uVP, false, cam.VP);
      gl.uniform3fv(p.u.uGrass, th.grass);
      gl.uniform3fv(p.u.uGrass2, th.grass2);
      fogU(p);
      this._attr(p, 'aPos', this.terrain.pos, 3);
      this._attr(p, 'aNormal', this.terrain.nor, 3);
      this._attr(p, 'aShade', this.terrain.shade, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrain.idx);
      gl.drawElements(gl.TRIANGLES, this.terrain.count, this.terrain.type, 0);
      this._disableAttrs();
      // Strasse (leicht nach vorne gezogen, damit sie nie im Gelaende verschwindet)
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -4);
      p = this.progs.road;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uVP, false, cam.VP);
      gl.uniform1f(p.u.uEdge, this.road.edge);
      gl.uniform3fv(p.u.uCurbA, th.curbA);
      gl.uniform3fv(p.u.uCurbB, th.curbB);
      fogU(p);
      this._attr(p, 'aPos', this.road.pos, 3);
      this._attr(p, 'aUV', this.road.uv, 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.road.count);
      this._disableAttrs();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      // Feste Objekte + Autos
      p = this.progs.lit;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uVP, false, cam.VP);
      fogU(p);
      const ident = modelMatrix(0, 0, 0, 0, 0);
      gl.uniformMatrix4fv(p.u.uModel, false, ident);
      this._drawMesh(p, this.statics);
      for (const c of cars) {
        gl.uniformMatrix4fv(p.u.uModel, false, modelMatrix(c.x, c.y, c.z, c.yaw, c.pitch || 0));
        this._drawMesh(p, c.mesh);
      }
      // Billboards
      p = this.progs.sprite;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uVP, false, cam.VP);
      gl.uniform3fv(p.u.uRight, cam.B.R);
      fogU(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.uniform1i(p.u.uTex, 0);
      this._drawSprites(p, this.treeBuf, this.treeCount);
      if (this.dyn.count) {
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-4, -8);
        this._drawSprites(p, this.dyn.sprite, this.dyn.count);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
    }
    _drawMesh(p, m) {
      const gl = this.gl;
      this._attr(p, 'aPos', m.pos, 3);
      this._attr(p, 'aNormal', m.nor, 3);
      this._attr(p, 'aColor', m.col, 3);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    }
    _drawSprites(p, buf, count) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const st = SPRITE_STRIDE * 4;
      const set = (name, size, off) => {
        const loc = p.a[name];
        if (loc == null || loc < 0) return;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, st, off * 4);
      };
      set('aCenter', 3, 0);
      set('aCorner', 2, 3);
      set('aSize', 2, 5);
      set('aUV', 4, 7);
      set('aFlat', 1, 11);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      this._disableAttrs();
    }
  }
  const SPRITE_STRIDE = 12;

  global.RaceEngine = Engine;
})(window);
