// Verfolger-Ansicht: der Boden wird per WebGL perspektivisch gezeichnet
// (Strahl vom Kamerapunkt auf die Bodenebene, pro Pixel), Karts, Baeume und
// Items zeichnet game.js danach mit Canvas 2D obendrauf. Beide nutzen dieselbe
// Projektion aus Camera.project(), damit alles zusammenpasst.
(function (global) {
  'use strict';

  const VS = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS = `
precision highp float;
uniform vec3 uCam;
uniform vec3 uF;
uniform vec3 uR;
uniform vec3 uU;
uniform vec2 uCenter;   // Bildmitte des Viewports in Geraete-Pixeln (GL: unten links = 0)
uniform float uFocal;
uniform vec2 uWorld;
uniform sampler2D uTex;
uniform vec3 uGrass;
uniform vec3 uGrass2;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform vec3 uHill;
uniform vec3 uHill2;
uniform float uFogFar;

float hills(float a, float f1, float f2, float f3) {
  return 0.5 + 0.25 * sin(a * f1 + 1.3) + 0.15 * sin(a * f2 + 4.1) + 0.1 * sin(a * f3 + 0.7);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uFocal;
  vec3 d = uF + p.x * uR + p.y * uU;
  // Himmel mit Huegeln am Horizont
  float elev = d.z / length(d.xy);
  float ang = atan(d.y, d.x);
  if (elev > -0.002) {
    vec3 sky = mix(uSkyLow, uSkyTop, clamp(elev * 3.0, 0.0, 1.0));
    float h1 = 0.035 + 0.05 * hills(ang, 3.0, 7.0, 13.0);
    float h2 = 0.015 + 0.03 * hills(ang, 5.0, 11.0, 17.0);
    if (elev < h1) sky = uHill;
    if (elev < h2) sky = uHill2;
    gl_FragColor = vec4(sky, 1.0);
    return;
  }
  float t = -uCam.z / d.z;
  vec2 w = uCam.xy + t * d.xy;
  vec2 uv = w / uWorld;
  vec3 col;
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    col = texture2D(uTex, uv).rgb;
  } else {
    // ausserhalb der Karte: Rasen mit Maehstreifen
    col = mod(floor(w.x / 40.0), 2.0) < 1.0 ? uGrass2 : uGrass;
  }
  float dist = t * length(d.xy);
  float fog = smoothstep(uFogFar * 0.45, uFogFar, dist);
  col = mix(col, uSkyLow, fog * 0.85);
  gl_FragColor = vec4(col, 1.0);
}`;

  function hex(c) {
    const n = parseInt(c.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  class Ground {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: false, alpha: false, preserveDrawingBuffer: false };
      this.gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!this.gl) throw new Error('WebGL nicht verfuegbar');
      const gl = this.gl;
      this.isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      this.prog = prog;
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      for (const n of ['uCam', 'uF', 'uR', 'uU', 'uCenter', 'uFocal', 'uWorld', 'uTex', 'uGrass', 'uGrass2', 'uSkyTop', 'uSkyLow', 'uHill', 'uHill2', 'uFogFar']) {
        this.u[n] = gl.getUniformLocation(prog, n);
      }
      this.tex = gl.createTexture();
      this.aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    }

    // Bodenbild (Canvas) hochladen. Groesse sollte eine Zweierpotenz sein (Mipmaps).
    setTexture(img, worldW, worldH, theme) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (this.aniso) {
        const max = gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
      }
      this.world = [worldW, worldH];
      this.theme = {
        grass: hex(theme.grass),
        grass2: hex(theme.grass2),
        skyTop: hex(theme.skyTop || '#4f8fe0'),
        skyLow: hex(theme.skyLow || '#bfe0f7'),
        hill: hex(theme.hill || '#6a9c78'),
        hill2: hex(theme.hill2 || '#4f7f5c'),
      };
    }

    resize(w, h) {
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
    }

    clear(r, g, b) {
      const gl = this.gl;
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(r, g, b, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // vp in Geraete-Pixeln, Ursprung oben links
    draw(cam, vp, fogFar, dpr) {
      dpr = dpr || 1;
      const gl = this.gl;
      const H = this.canvas.height;
      const y = H - vp.y - vp.h;
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(vp.x, y, vp.w, vp.h);
      gl.scissor(vp.x, y, vp.w, vp.h);
      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      const u = this.u;
      const t = this.theme;
      gl.uniform1i(u.uTex, 0);
      gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
      gl.uniform3fv(u.uF, cam.F);
      gl.uniform3fv(u.uR, cam.R);
      gl.uniform3fv(u.uU, cam.Ud);
      gl.uniform2f(u.uCenter, vp.x + vp.w / 2, y + vp.h / 2);
      gl.uniform1f(u.uFocal, cam.focal * dpr);
      gl.uniform2f(u.uWorld, this.world[0], this.world[1]);
      gl.uniform3fv(u.uGrass, t.grass);
      gl.uniform3fv(u.uGrass2, t.grass2);
      gl.uniform3fv(u.uSkyTop, t.skyTop);
      gl.uniform3fv(u.uSkyLow, t.skyLow);
      gl.uniform3fv(u.uHill, t.hill);
      gl.uniform3fv(u.uHill2, t.hill2);
      gl.uniform1f(u.uFogFar, fogFar || 1100);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  // Kamera hinter einem Kart. Welt: x rechts, y nach unten (Kartenansicht), z nach oben.
  // Die Ground-Shader-Konvention: Bildschirm-y nach oben = +U.
  class Camera {
    constructor() {
      this.x = 0;
      this.y = 0;
      this.z = 30;
      this.yaw = 0;
      this.pitch = 0.2;
      this.focal = 500;
      this.shiftY = 0;
    }
    // Basisvektoren berechnen. focal in derselben Einheit wie die Pixel, in denen projiziert wird.
    setup(x, y, z, yaw, pitch, focal) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.yaw = yaw;
      this.pitch = pitch;
      this.focal = focal;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      this.F = [cy * cp, sy * cp, -sp];
      this.R = [-sy, cy, 0];
      this.U = [cy * sp, sy * sp, cp];
      // Fuer den Shader: GL-Bildschirm-y zeigt nach oben, das ist U
      this.Ud = this.U;
    }
    // Weltpunkt -> Bildschirm (relativ zur Viewport-Mitte, y nach unten). null wenn hinter der Kamera.
    project(px, py, pz) {
      const rx = px - this.x;
      const ry = py - this.y;
      const rz = pz - this.z;
      const cz = rx * this.F[0] + ry * this.F[1] + rz * this.F[2];
      if (cz < 4) return null;
      const cx = rx * this.R[0] + ry * this.R[1];
      const cyv = rx * this.U[0] + ry * this.U[1] + rz * this.U[2];
      const s = this.focal / cz;
      return { x: cx * s, y: -cyv * s, z: cz, s };
    }
    depth(px, py, pz) {
      return (px - this.x) * this.F[0] + (py - this.y) * this.F[1] + (pz - this.z) * this.F[2];
    }
  }

  global.KartGround = Ground;
  global.KartCamera = Camera;
})(window);
