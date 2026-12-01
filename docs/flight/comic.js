// Wolkenflieger: Comic-Umrisse. Zweiter Durchgang mit vergroesserten Rueckseiten in dunkler Farbe
// (nur feste Objekte, nichts Durchsichtiges). Objekte bekommen dafuer Ebene 1.
import * as THREE from './three.module.min.js';

const COLORS = { space: '#000000', pc: '#000000', city: '#04040c', ocean: '#06202e', cave: '#140604', ice: '#0a1426', storm: '#0c0e14', clock: '#1a0e04' };

export function createComic() {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uW: { value: 0.0045 }, uColor: { value: new THREE.Color('#1a1424') } }]),
    vertexShader: `
      uniform float uW;
      attribute vec3 oNormal;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 objectNormal = oNormal;
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        vec3 n = normalize(transformedNormal);
        #ifdef FLIP_SIDED
          n = -n;
        #endif
        mvPosition.xyz += n * clamp(-mvPosition.z, 4.0, 900.0) * uW;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <fog_fragment>
      }`,
    side: THREE.BackSide,
    fog: true,
  });
  let on = true;
  let frame = 0, dirty = true, lastKids = -1;
  const okTypes = new Set(['MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshToonMaterial']);
  // geglaettete Normalen (gleiche Position = gleiche Richtung), damit die Umrisse keine Luecken haben
  const done = new WeakSet();
  function smoothNormals(geo) {
    if (done.has(geo) || geo.attributes.oNormal) return;
    done.add(geo);
    const pos = geo.attributes.position, nrm = geo.attributes.normal;
    const map = new Map();
    const key = (i) => Math.round(pos.getX(i) * 20) + ',' + Math.round(pos.getY(i) * 20) + ',' + Math.round(pos.getZ(i) * 20);
    const keys = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = (keys[i] = key(i));
      let v = map.get(k);
      if (!v) map.set(k, (v = [0, 0, 0]));
      v[0] += nrm.getX(i);
      v[1] += nrm.getY(i);
      v[2] += nrm.getZ(i);
    }
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const v = map.get(keys[i]);
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      out[i * 3] = v[0] / l;
      out[i * 3 + 1] = v[1] / l;
      out[i * 3 + 2] = v[2] / l;
    }
    geo.setAttribute('oNormal', new THREE.BufferAttribute(out, 3));
  }
  function mark(root) {
    root.traverse((o) => {
      if (!o.isMesh || o.userData.noOutline) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.transparent || !okTypes.has(m.type) || !o.geometry.attributes.normal) return;
      if (o.layers.isEnabled(1)) return;
      if (o.geometry.attributes.position.count > 200000) return;
      smoothNormals(o.geometry);
      o.layers.enable(1);
    });
  }
  return {
    get on() {
      return on;
    },
    set on(v) {
      on = v;
    },
    setEnv(env) {
      dirty = true;
      mat.uniforms.uColor.value.set(COLORS[env] || '#1a1424');
      mat.uniforms.uW.value = env === 'pc' || env === 'kitchen' || env === 'clock' ? 0.0035 : 0.0045;
    },
    // nach dem normalen Bild aufrufen
    render(renderer, scene, cam) {
      if (!on) return;
      if (dirty || scene.children.length !== lastKids || frame++ % 60 === 0) {
        mark(scene);
        dirty = false;
        lastKids = scene.children.length;
      }
      const bg = scene.background, ac = renderer.autoClear;
      scene.background = null;
      renderer.autoClear = false;
      scene.overrideMaterial = mat;
      cam.layers.set(1);
      renderer.render(scene, cam);
      cam.layers.set(0);
      scene.overrideMaterial = null;
      scene.background = bg;
      renderer.autoClear = ac;
    },
  };
}
