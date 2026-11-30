// Wolkenflieger: Spielfigur mit Gleitfluegeln (eigenes Design, aus einfachen Formen gebaut).
// Die Figur schaut nach -Z, oben ist +Y.
import * as THREE from './three.module.min.js';

function wingGeometry(side) {
  // Fluegelflaeche: Vorderkante von der Schulter zur Spitze, hinten drei Zacken wie Federn
  const s = side;
  const pts = [
    [0.25 * s, 0.05, -0.35], // Schulter vorne
    [1.6 * s, 0.25, -0.55],
    [3.3 * s, 0.45, -0.15], // Spitze
    [2.9 * s, 0.35, 0.45],
    [2.3 * s, 0.25, 0.25],
    [1.8 * s, 0.18, 0.75],
    [1.2 * s, 0.1, 0.5],
    [0.7 * s, 0.05, 0.85],
    [0.25 * s, 0.0, 0.45], // Schulter hinten
  ];
  const pos = [];
  const col = [];
  const uv = [];
  const center = [1.3 * s, 0.17, 0.1];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const tri = s > 0 ? [center, a, b] : [center, b, a];
    for (const p of tri) {
      pos.push(...p);
      // Bemal-Bild: beide Fluegel von oben, vorne = oben im Bild
      uv.push((p[0] + 3.4) / 6.8, 1 - (p[2] + 0.6) / 1.5);
      const edge = p === center ? 1 : p[2] > 0.3 ? 0.62 : 1;
      col.push(edge, edge, edge);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Umriss der Fluegel fuer das Bemal-Bild (x, z in Fluegel-Koordinaten, rechter Fluegel)
export const WING_OUTLINE = [[0.25, -0.35], [1.6, -0.55], [3.3, -0.15], [2.9, 0.45], [2.3, 0.25], [1.8, 0.75], [1.2, 0.5], [0.7, 0.85], [0.25, 0.45]];

// paint: optional Bild/Canvas mit der Bemalung beider Fluegel
export function makeGlider(color, paint) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // wird bei Flaggen leicht bewegt
  root.add(body);
  const main = new THREE.Color(color);
  const dark = main.clone().multiplyScalar(0.55);

  const suitMat = new THREE.MeshLambertMaterial({ color: dark, flatShading: true });
  const skinMat = new THREE.MeshLambertMaterial({ color: '#f1c8a0', flatShading: true });
  const capMat = new THREE.MeshLambertMaterial({ color: main, flatShading: true });
  const metalMat = new THREE.MeshLambertMaterial({ color: '#3a3f4a', flatShading: true });
  const glassMat = new THREE.MeshPhongMaterial({ color: '#9fe6ff', shininess: 120, specular: '#ffffff' });

  // Rumpf (liegend)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 8).rotateX(Math.PI / 2), suitMat);
  body.add(torso);
  // Kopf mit Fliegerkappe und Brille
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), skinMat);
  head.position.set(0, 0.12, -0.82);
  body.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
  cap.position.copy(head.position);
  cap.rotation.x = -0.9;
  body.add(cap);
  for (const sx of [-0.12, 0.12]) {
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 6, 10), metalMat);
    lens.position.set(sx, 0.2, -1.07);
    lens.rotation.x = -0.35;
    body.add(lens);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10), glassMat);
    glass.position.set(sx, 0.2, -1.075);
    glass.rotation.x = Math.PI + 0.35;
    glass.rotation.y = Math.PI;
    body.add(glass);
  }
  // Beine
  for (const sx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.6, 3, 6).rotateX(Math.PI / 2), suitMat);
    leg.position.set(sx, -0.02, 0.85);
    body.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), metalMat);
    boot.position.set(sx, -0.02, 1.25);
    body.add(boot);
  }
  // Rucksack mit Fluegelgestell
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.6), capMat);
  pack.position.set(0, 0.3, -0.1);
  body.add(pack);

  // Fluegel (einzeln drehbar fuer Flattern)
  const wingMat = new THREE.MeshLambertMaterial({ color: main, vertexColors: true, side: THREE.DoubleSide, flatShading: true });
  if (paint) {
    const tex = new THREE.Texture(paint);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    wingMat.map = tex;
    wingMat.color.set('#ffffff');
  }
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.15 * side, 0.32, -0.1);
    const w = new THREE.Mesh(wingGeometry(side), wingMat);
    pivot.add(w);
    // Holm an der Vorderkante
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 3.2, 5), metalMat);
    spar.rotation.z = Math.PI / 2;
    spar.rotation.y = side * 0.12;
    spar.position.set(1.7 * side, 0.27, -0.38);
    pivot.add(spar);
    body.add(pivot);
    wings.push(pivot);
  }
  // Schal, der im Wind flattert
  const scarfGeo = new THREE.PlaneGeometry(0.16, 1.4, 1, 8).translate(0, -0.7, 0).rotateX(-Math.PI / 2);
  const scarf = new THREE.Mesh(scarfGeo, new THREE.MeshLambertMaterial({ color: '#fff2c7', side: THREE.DoubleSide }));
  scarf.position.set(0, 0.25, -0.55);
  body.add(scarf);
  const scarfBase = scarfGeo.attributes.position.array.slice();

  root.scale.setScalar(1.35);
  root.userData = { wings, scarf, scarfBase, body, t: Math.random() * 10 };
  return root;
}

// Animation: flap 0..1 (Fluegelschlag), brake 0..1 (Fluegel aufgestellt), dt
export function animateGlider(g, flap, brake, speed, dt) {
  const u = g.userData;
  u.t += dt;
  u.flapPhase = (u.flapPhase || 0) + dt * (flap ? 13 : 0);
  const swing = flap ? Math.sin(u.flapPhase) * 0.55 : 0;
  const lift = brake * 0.5;
  u.wings[0].rotation.z = -swing - lift * 0.3;
  u.wings[1].rotation.z = swing + lift * 0.3;
  u.wings[0].rotation.x = u.wings[1].rotation.x = -lift * 0.6;
  // Schal
  const arr = u.scarf.geometry.attributes.position.array;
  const base = u.scarfBase;
  const amp = 0.05 + Math.min(1, speed / 80) * 0.15;
  for (let i = 0; i < arr.length; i += 3) {
    const along = base[i + 2]; // 0..1.4 nach hinten
    arr[i + 1] = base[i + 1] + Math.sin(u.t * 18 - along * 5) * amp * along;
    arr[i] = base[i] + Math.sin(u.t * 11 - along * 4) * amp * 0.5 * along;
  }
  u.scarf.geometry.attributes.position.needsUpdate = true;
}
