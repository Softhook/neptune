// Low-poly models for everything in the world, including weather, except the player's ship (scene3d.js)
// and the bosses (bosses3d.js).
//
// Every object of one kind shares the same geometry and is drawn in a single call, however many
// there are. objects3d.js says which game objects use which model. A model is a list of parts:
//   geometry  merged triangles with vertex colours, usually in units of the object's radius
//   glow      true for unlit parts, such as eyes
//   tinted    true if the part takes the object's own colour
//   pose      optional (object3D, item, time) => void, for parts that move on their own
//   color     optional (item) => '#rrggbb', to recolour a part according to the item's state
//   when      optional (item) => whether it has this part. What has been bought shows up this way
// Tentacles sway in the vertex shader, driven by the `sway` attribute.
const Models3D = (() => {
  const TAU = Math.PI * 2;
  const { hash } = Maths3D;
  const bought = name => upgrades.availableUpgrades[name].level; // Only for use in pose, color and when
  const upTo = most => Array.from({ length: most }, (_, i) => i + 1); // Levels, from 1

  // Collects shapes into one geometry
  class Builder {
    constructor() {
      this.positions = [];
      this.colors = [];
      this.sways = [];
    }

    // `place` positions the shape. `swayAt(x, y, z)` returns [dx, dy, dz, phase] for a point in the finished part
    add(shape, color, place, swayAt) {
      const holder = new THREE.Object3D();
      if (place) place(holder);
      holder.updateMatrix();
      const flat = shape.index ? shape.toNonIndexed() : shape.clone();
      flat.applyMatrix4(holder.matrix);
      const p = flat.attributes.position, c = new THREE.Color(color);
      for (let i = 0; i < p.count; i++) {
        this.positions.push(p.getX(i), p.getY(i), p.getZ(i));
        this.colors.push(c.r, c.g, c.b);
        this.sways.push(...(swayAt ? swayAt(p.getX(i), p.getY(i), p.getZ(i)) : [0, 0, 0, 0]));
      }
      return this;
    }

    build() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
      geometry.setAttribute('sway', new THREE.Float32BufferAttribute(this.sways, 4));
      geometry.computeVertexNormals();
      return geometry;
    }
  }

  const at = (x, y, z) => o => o.position.set(x, y, z);

  // Pushes the corners of a shape in and out. Corners that share a position move together
  function roughen(shape, least, extra) {
    const p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const bulge = least + extra * hash(Math.round(p.getX(i) * 50) + Math.round(p.getY(i) * 50) * 3 + Math.round(p.getZ(i) * 50) * 7);
      p.setXYZ(i, p.getX(i) * bulge, p.getY(i) * bulge, p.getZ(i) * bulge);
    }
    return shape;
  }

  // Small lights in sunken sockets, as [x, y, z, radius]
  function embers(list, color = '#ffffff') {
    const builder = new Builder();
    for (const [x, y, z, r] of list) builder.add(new THREE.IcosahedronGeometry(r, 1), color, at(x, y, z));
    return builder.build();
  }

  // A spine or tooth from one point towards another
  function spine(builder, [x, y, z], [dx, dy, dz], length, width, color, swayAt) {
    const out = new THREE.Vector3(dx, dy, dz).normalize();
    return builder.add(new THREE.ConeGeometry(width, length, 4), color, o => {
      o.position.set(x + out.x * length / 2, y + out.y * length / 2, z + out.z * length / 2);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    }, swayAt);
  }

  // A thin limb through a list of points, tapering to nothing
  function limb(builder, points, width, color, swayAt) {
    const up = new THREE.Vector3(0, 1, 0), last = points.length - 1;
    for (let i = 0; i < last; i++) {
      const a = new THREE.Vector3(...points[i]), b = new THREE.Vector3(...points[i + 1]), wide = k => width * (1 - 0.85 * k / last);
      builder.add(new THREE.CylinderGeometry(wide(i + 1), wide(i), a.distanceTo(b) * 1.08, 4), color, o => {
        o.position.copy(a).add(b).multiplyScalar(0.5);
        o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      }, swayAt);
    }
    return builder;
  }

  // A diseased float: a sagging, lopsided sac with a toothed slit, trailing torn tentacles
  function alien() {
    const body = new Builder(), bone = new Builder();
    body.add(roughen(new THREE.IcosahedronGeometry(1, 2), 0.76, 0.34), '#c9cfc2', o => { o.position.set(0, 0.06, 0); o.scale.set(1.02, 0.88, 0.92); });
    for (const [x, y, z, r] of [[-0.62, 0.36, 0.3, 0.42], [0.5, 0.56, -0.1, 0.36], [0.66, -0.2, 0.36, 0.34]]) { // Growths
      body.add(roughen(new THREE.IcosahedronGeometry(r, 1), 0.8, 0.35), '#8f9884', at(x, y, z));
    }
    for (let i = 0; i < 11; i++) { // Torn skirt
      const a = i * TAU / 11;
      spine(body, [Math.cos(a) * 0.72, -0.3, Math.sin(a) * 0.66], [Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35], 0.5 + hash(i) * 0.5, 0.2, '#5d6654');
    }
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9 + 0.3, long = 1.1 + hash(i + 20) * 1.3, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
      const points = Array.from({ length: 6 }, (_, k) => [
        x * (1 + k * 0.12) + (hash(i * 9 + k) - 0.5) * 0.22 * k * 0.5, -0.45 - long * k / 5, z * (1 + k * 0.1)
      ]);
      limb(body, points, 0.11 + hash(i + 3) * 0.05, i % 2 ? '#6f7864' : '#454c3e', (px, py) => {
        const reach = Math.max(0, -0.5 - py) * 0.24;
        return [reach, 0, reach * 0.5, i * 1.3];
      });
    }
    for (let i = 0; i < 5; i++) spine(body, [(i - 2) * 0.3, 0.74 - Math.abs(i - 2) * 0.1, -0.1], [(i - 2) * 0.35, 1, -0.5], 0.3 + hash(i + 60) * 0.35, 0.1, '#4a5042');

    bone.add(new THREE.IcosahedronGeometry(0.36, 1), '#0b0908', o => { o.position.set(0.04, -0.2, 0.66); o.scale.set(1.25, 0.6, 0.6); });
    for (let i = 0; i < 7; i++) {
      const x = -0.34 + i * 0.125;
      spine(bone, [x, i % 2 ? -0.38 : -0.03, 0.87 - x * x], [0, i % 2 ? 1 : -1, 0.1], 0.18 + hash(i) * 0.14, 0.055, '#b5a888');
    }
    return [
      { geometry: body.build(), tinted: true },
      { geometry: bone.build() },
      {
        geometry: embers([[-0.36, 0.27, 0.77, 0.14], [0.3, 0.36, 0.74, 0.1], [-0.08, 0.5, 0.72, 0.08], [0.5, 0.14, 0.7, 0.075]]), glow: true,
        color: e => (e.attackMode ? '#ff4a1c' : '#d2b04c')
      }
    ];
  }

  // A gaunt ray with torn wings and a bare spine, nose along +x and its back along +y
  function hunter() {
    const outline = new THREE.Shape();
    const edge = [[1.25, 0.12], [0.5, 0.42], [0.15, 0.95], [-0.45, 1.75], [-0.38, 1.25], [-0.75, 1.3], [-0.5, 0.85], [-0.98, 0.72], [-0.62, 0.42], [-1.15, 0.2]];
    outline.moveTo(1.5, 0);
    for (const [x, y] of edge) outline.lineTo(x, y);
    for (const [x, y] of [...edge].reverse()) outline.lineTo(x, -y);
    const wings = new THREE.ExtrudeGeometry(outline, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.06, bevelSegments: 1 });
    const body = new Builder(), bone = new Builder();
    body.add(wings, '#8d8a2c', o => { o.rotation.x = -Math.PI / 2; });
    body.add(roughen(new THREE.IcosahedronGeometry(0.5, 1), 0.8, 0.4), '#4f4c22', o => { o.position.set(0.15, 0.1, 0); o.scale.set(2.1, 0.62, 0.7); });
    for (const side of [-1, 1]) {
      for (const [x, z] of [[0.15, 0.9], [-0.4, 1.65], [-0.62, 0.95]]) { // Bones of the wing
        limb(body, [[0.45, 0.14, side * 0.15], [x * 0.5 + 0.2, 0.2, side * z * 0.55], [x, 0.1, side * z]], 0.08, '#2f2d18');
      }
      spine(bone, [1.2, 0.02, side * 0.2], [1, -0.15, -side * 0.28], 0.75, 0.09, '#a89a78'); // Mandibles
    }
    for (let i = 0; i < 7; i++) spine(bone, [0.75 - i * 0.28, 0.34 - i * 0.03, 0], [-0.7, 1, 0], 0.42 - i * 0.03, 0.08, '#8c7f62');
    const tail = Array.from({ length: 6 }, (_, k) => [-0.95 - k * 0.3, 0.05, 0]);
    const lash = x => { const reach = Math.max(0, -0.8 - x) * 0.3; return [0, reach, reach * 0.6, 1]; };
    limb(body, tail, 0.12, '#3a3819', lash);
    spine(body, [-2.35, 0.05, 0], [-1, 0.3, 0], 0.4, 0.12, '#3a3819', lash);
    return [
      { geometry: body.build() },
      { geometry: bone.build() },
      { geometry: embers([[0.95, 0.25, -0.18, 0.07], [0.95, 0.25, 0.18, 0.07], [0.72, 0.32, -0.21, 0.05], [0.72, 0.32, 0.21, 0.05]], '#ff4d22'), glow: true }
    ];
  }

  // A tumour bristling with spines, caged in a broken hoop. The hoop and sparks die down while it recharges
  function zapper() {
    const core = new Builder();
    core.add(roughen(new THREE.IcosahedronGeometry(0.78, 1), 0.72, 0.42), '#6a3f7c');
    const corners = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set();
    for (let i = 0; i < corners.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(corners, i);
      const key = v.toArray().map(n => n.toFixed(2)).join();
      if (seen.has(key)) continue;
      seen.add(key);
      spine(core, v.clone().multiplyScalar(0.5).toArray(), v.toArray(), 0.65 + hash(i) * 0.75, 0.13, i % 2 ? '#8d7c8e' : '#3c2a44');
    }

    const sparks = new Builder();
    for (let i = 0; i < 5; i++) {
      let from = [0.8, 0];
      for (let k = 1; k <= 4; k++) {
        const to = [0.8 + k * 0.24, (hash(i * 7 + k) - 0.5) * 0.7];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const a = i * TAU / 5, start = from;
        const bar = new THREE.BoxGeometry(length, 0.09 - k * 0.012, 0.05);
        bar.rotateZ(Math.atan2(to[1] - start[1], to[0] - start[0]));
        bar.translate((start[0] + to[0]) / 2, (start[1] + to[1]) / 2, 0);
        sparks.add(bar, '#9cc8d2', o => { o.rotation.z = a; });
        from = to;
      }
    }

    const hoop = new Builder(); // In uneven pieces
    for (const [from, length] of [[0, 1.3], [1.75, 0.8], [2.9, 1.5], [4.9, 0.55], [5.65, 0.35]]) {
      hoop.add(new THREE.TorusGeometry(1.5, 0.06, 4, Math.ceil(length * 5), length), '#ffffff', o => { o.rotation.z = from; });
    }

    const ready = e => !(e.zapCooldown > 0);
    return [
      { geometry: core.build(), pose: (o, e, t) => o.rotation.set(t * 0.5, t * 0.8, 0) },
      {
        geometry: hoop.build(), glow: true,
        pose: (o, e, t) => o.rotation.set(1.2 + 0.3 * Math.sin(t), t * 0.7, 0),
        color: e => (ready(e) ? '#b878c8' : '#30233a')
      },
      {
        geometry: sparks.build(), glow: true,
        pose: (o, e) => {
          const beat = Math.floor(gameFrame / 5) + e.id;
          o.rotation.z = hash(beat) * TAU;
          o.scale.setScalar(ready(e) ? 0.75 + hash(beat + 9) * 0.4 : 0.0001);
        }
      }
    ];
  }

  // A bloated armoured tick. Plates of shell overlap along its back, and it lets its bombs fall from a sac underneath
  function destroyer() {
    const body = new Builder(), lights = new Builder();
    body.add(roughen(new THREE.IcosahedronGeometry(1, 2), 0.82, 0.25), '#3a4640', o => { o.position.y = 0.02; o.scale.set(1.5, 0.5, 0.95); });
    for (let i = 0; i < 6; i++) { // Plates, from the head at +x to the tail
      const x = 1.15 - i * 0.46, big = Math.sqrt(Math.max(0.1, 1 - (x / 1.9) ** 2));
      const plate = roughen(new THREE.SphereGeometry(0.92 * big, 7, 3, 0, TAU, 0, 1.25), 0.9, 0.18);
      body.add(plate, i % 2 ? '#7d9184' : '#5c6e62', o => { o.position.set(x, -0.12, 0); o.scale.set(0.5, 1.05, 1.15); o.rotation.z = -0.3 + i * 0.1; });
      spine(body, [x - 0.1, 0.72 * big, 0], [-0.6, 1, 0], 0.35 + hash(i + 4) * 0.35, 0.1, '#2b332e');
      if (i && i < 5) lights.add(new THREE.BoxGeometry(0.05, 0.3, 0.1), '#ffffff', o => { o.position.set(x + 0.23, 0.16, 0.98 * big); o.rotation.z = 0.25; });
    }
    for (let i = 0; i < 8; i++) { // Hooked legs, hanging loose
      const side = i % 2 ? 1 : -1, x = 0.95 - Math.floor(i / 2) * 0.58, out = 0.5 + hash(i) * 0.3;
      limb(body, [[x, -0.15, side * 0.6], [x + 0.25, 0.05, side * (0.9 + out * 0.5)], [x + 0.1 + hash(i + 8) * 0.2, -0.75, side * (0.95 + out * 0.3)], [x - 0.15, -1.15 - hash(i + 2) * 0.3, side * 0.75]], 0.1, '#29312c');
    }
    body.add(roughen(new THREE.IcosahedronGeometry(0.5, 1), 0.8, 0.35), '#6e4a38', o => { o.position.set(-0.15, -0.55, 0); o.scale.set(1.15, 0.95, 1); }); // The sac
    body.add(new THREE.CylinderGeometry(0.2, 0.13, 0.35, 6), '#1c1512', at(-0.15, -1.05, 0));
    for (const side of [-1, 1]) spine(body, [1.45, -0.08, side * 0.2], [1, -0.5, -side * 0.15], 0.6, 0.11, '#8d8468');
    lights.add(new THREE.IcosahedronGeometry(0.09, 1), '#ffffff', at(1.38, 0.16, 0.32)).add(new THREE.IcosahedronGeometry(0.06, 1), '#ffffff', at(1.24, 0.28, 0.42));
    const turn = (o, e, t) => { o.rotation.set(0, 0.45 * Math.sin(t * 0.35), 0.05 * Math.sin(t * 0.9)); };
    return [
      { geometry: body.build(), pose: turn },
      { geometry: lights.build(), glow: true, pose: turn, color: e => (e.isOverTarget ? '#ff4220' : '#c08a3a') }
    ];
  }

  // --- Alien scenery ---
  const LUMPS = [[-0.55, 0.2, 0, 0.72], [0.55, 0.15, 0.1, 0.66], [0, 0.72, -0.05, 0.6], [0, 0.1, 0.5, 0.58], [0.1, 0.2, -0.6, 0.66]];

  function lumps(body) {
    LUMPS.forEach(([x, y, z, r], i) => body.add(roughen(new THREE.IcosahedronGeometry(r, 1), 0.8, 0.35), i % 2 ? '#a3ab9c' : '#cfd4c6', at(x, y, z)));
    for (let i = 0; i < 11; i++) { // Roots, crawling away over the ground
      const a = i * TAU / 11 + hash(i) * 0.4, far = 1.35 + hash(i + 5) * 0.6, x = Math.cos(a), z = Math.sin(a);
      limb(body, [[x * 0.6, 0.1, z * 0.6], [x * 1.05, -0.15, z * 1], [x * far * 0.85, -0.6, z * far * 0.75], [x * far, -1.05, z * far * 0.8]], 0.17, i % 2 ? '#5b6355' : '#3f463b');
    }
    return body;
  }

  // A clump of rotting sacs, split open, with something smouldering inside
  function nest() {
    const body = lumps(new Builder());
    const holes = [[-0.62, 0.3, 0.7], [0.62, 0.25, 0.74], [0, 0.82, 0.56], [-0.05, 0.05, 1.07]];
    const inside = new Builder(), glow = new Builder();
    holes.forEach(([x, y, z], i) => {
      const lean = o => { o.position.set(x, y, z); o.rotation.z = hash(i + 2) * 3; };
      body.add(roughen(new THREE.TorusGeometry(0.22, 0.09, 5, 8), 0.85, 0.3), '#4b5245', o => { lean(o); o.scale.set(1.25, 0.8, 1); });
      inside.add(new THREE.IcosahedronGeometry(0.2, 1), '#0c0a08', o => { lean(o); o.scale.set(1.2, 0.75, 0.5); });
      glow.add(new THREE.IcosahedronGeometry(0.1, 1), '#ffffff', o => { lean(o); o.position.z += 0.07; o.scale.set(1.3, 0.45, 0.6); });
    });
    for (let i = 0; i < 6; i++) spine(body, [(i - 2.5) * 0.34, 0.75 + hash(i) * 0.3, -0.15], [(i - 2.5) * 0.25, 1, 0], 0.35 + hash(i + 7) * 0.4, 0.09, '#3a4036');
    return [
      { geometry: body.build(), tinted: true },
      { geometry: inside.build() },
      { geometry: glow.build(), glow: true, color: () => '#c8892e' }
    ];
  }

  // A nest grown into a crowned stronghold
  function fortress() {
    const body = lumps(new Builder()), dark = new Builder(), glow = new Builder();
    for (let i = 0; i < 13; i++) { // Crooked towers of bone
      const a = i * TAU / 13, tall = 0.9 + hash(i + 3) * 1.15, x = Math.cos(a) * 0.68, z = Math.sin(a) * 0.68;
      const lean = (hash(i) - 0.5) * 0.5;
      limb(body, [[x, 0.5, z], [x * 1.15, 0.5 + tall * 0.5, z * 1.1], [x * 1.1 + lean, 0.5 + tall, z]], 0.17, i % 3 ? '#8a8578' : '#55544a');
    }
    body.add(roughen(new THREE.CylinderGeometry(1.18, 1.42, 0.45, 9), 0.9, 0.2), '#33352f', at(0, -0.35, 0));
    for (const [x, y, z, tall] of [[-0.5, 0.35, 0.82, 0.34], [0.5, 0.33, 0.86, 0.3], [0.02, 0.5, 0.8, 0.55], [0.27, 0.05, 1.06, 0.24], [-0.24, 0.02, 1.06, 0.26]]) { // Slits, with a furnace behind them
      dark.add(new THREE.IcosahedronGeometry(1, 1), '#0b0807', o => { o.position.set(x, y, z); o.scale.set(tall * 0.42, tall * 0.72, 0.16); });
      glow.add(new THREE.OctahedronGeometry(1, 0), '#ffffff', o => { o.position.set(x, y, z + 0.13); o.scale.set(tall * 0.13, tall * 0.5, 0.06); });
    }
    return [
      { geometry: body.build(), tinted: true },
      { geometry: dark.build() },
      { geometry: glow.build(), glow: true, color: () => '#d8481c' }
    ];
  }

  // Three kinds of plant, all filling roughly a unit circle
  function bulbPlant() {
    const plant = new Builder();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, lean = 0.15 + hash(i + 3) * 0.55, tall = 0.95 + hash(i + 8) * 0.75;
      const x = Math.cos(a) * Math.sin(lean), y = Math.cos(lean), z = Math.sin(a) * Math.sin(lean);
      plant.add(new THREE.CylinderGeometry(0.035, 0.07, tall, 4), '#4a5046', o => {
        o.position.set(x * tall / 2, y * tall / 2 - 0.8, z * tall / 2);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z));
      });
      plant.add(roughen(new THREE.IcosahedronGeometry(0.19 + hash(i) * 0.14, 1), 0.7, 0.5), i % 2 ? '#d6d2c6' : '#8f8a80', at(x * tall, y * tall - 0.8, z * tall));
      spine(plant, [x * tall, y * tall - 0.9, z * tall], [x * 0.3, -1, 0], 0.3 + hash(i + 4) * 0.45, 0.05, '#6b6a5c'); // Drips
    }
    return [{ geometry: plant.build(), tinted: true }];
  }

  function leafPlant() {
    const plant = new Builder();
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, lean = 0.2 + (i / 11) * 0.95, tall = 1.75 - i * 0.07;
      const leaf = new THREE.ConeGeometry(0.17, tall, 4);
      leaf.scale(1, 1, 0.4);
      leaf.translate(0, tall / 2, 0);
      plant.add(leaf, ['#cbc7b8', '#88877a', '#4e4f46'][i % 3], o => {
        o.position.y = -0.85;
        o.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
      });
    }
    return [{ geometry: plant.build(), tinted: true }];
  }

  function capPlant() {
    const plant = new Builder();
    for (const [x, z, tall, r] of [[0, 0, 1.45, 0.62], [-0.5, 0.2, 0.95, 0.42], [0.52, 0.1, 0.75, 0.38], [0.15, 0.45, 0.45, 0.28]]) {
      plant.add(new THREE.CylinderGeometry(r * 0.2, r * 0.32, tall, 5), '#777468', at(x, tall / 2 - 0.85, z));
      plant.add(roughen(new THREE.ConeGeometry(r, r * 0.75, 8, 2), 0.82, 0.3), '#cdc8b8', at(x, tall - 0.85 + r * 0.25, z));
      for (let i = 0; i < 6; i++) { // Rags hanging from the rim
        const a = i * TAU / 6 + r * 9;
        spine(plant, [x + Math.cos(a) * r * 0.85, tall - 0.88, z + Math.sin(a) * r * 0.85], [0, -1, 0], r * (0.5 + hash(i + r * 30)), 0.05, '#67665a');
      }
      plant.add(new THREE.CylinderGeometry(r * 0.95, r * 0.4, r * 0.2, 8), '#8d9a92', at(x, tall - 0.85 - r * 0.2, z));
    }
    return [{ geometry: plant.build(), tinted: true }];
  }

  // One joint of a reed, a unit long
  const reed = () => [{ geometry: new Builder().add(new THREE.CylinderGeometry(0.88, 1, 1.06, 5), '#ffffff').build(), tinted: true }];

  // What a plant stands in on top of a reed. Its top is at y = 0, as wide as the plant's stems, and it ends at y = -1
  function rootCup() {
    const cup = new Builder();
    cup.add(roughen(new THREE.CylinderGeometry(0.66, 0.06, 0.9, 8, 3), 0.85, 0.25), '#85806c', at(0, -0.45, 0));
    for (let i = 0; i < 7; i++) { // Roots that run down to the reed
      const a = i * TAU / 7 + hash(i) * 0.5, x = Math.cos(a), z = Math.sin(a);
      limb(cup, [[x * 0.7, 0.1, z * 0.7], [x * 0.5, -0.4, z * 0.5], [x * 0.06, -1 - hash(i + 5) * 0.3, z * 0.06]], 0.08, '#6b695a');
    }
    return [{ geometry: cup.build(), tinted: true }];
  }

  // Worm: a blind maw ringed with teeth. Faces +x
  function wormHead() {
    const head = new Builder(), maw = new Builder();
    head.add(roughen(new THREE.IcosahedronGeometry(1, 2), 0.82, 0.28), '#c4c4b6', o => { o.scale.set(1.15, 0.9, 0.92); });
    head.add(roughen(new THREE.TorusGeometry(0.62, 0.2, 5, 10), 0.9, 0.2), '#8b7f74', o => { o.position.x = 0.85; o.rotation.y = Math.PI / 2; });
    for (let i = 0; i < 7; i++) spine(head, [0.45 - (i % 4) * 0.35, 0.6, (i - 3) * 0.17], [-0.6, 1, (i - 3) * 0.15], 0.45 + hash(i) * 0.5, 0.1, '#4a4b42');
    maw.add(new THREE.IcosahedronGeometry(0.6, 1), '#0d0707', o => { o.position.x = 0.9; o.scale.x = 0.35; });
    for (const [count, radius, x, long] of [[11, 0.62, 1.05, 0.5], [7, 0.36, 1.05, 0.3]]) {
      for (let i = 0; i < count; i++) {
        const a = i * TAU / count, y = Math.cos(a), z = Math.sin(a);
        spine(maw, [x, y * radius, z * radius], [0.9, -y * 0.75, -z * 0.75], long * (0.8 + hash(i) * 0.5), 0.07, '#b3a482');
      }
    }
    return [{ geometry: head.build(), tinted: true }, { geometry: maw.build() }];
  }

  function wormBody() {
    const body = new Builder();
    body.add(roughen(new THREE.IcosahedronGeometry(1, 1), 0.84, 0.28), '#a9a99b', o => { o.scale.set(0.95, 0.82, 0.88); });
    body.add(roughen(new THREE.CylinderGeometry(0.98, 0.92, 0.5, 8), 0.9, 0.16), '#56574d', o => { o.rotation.z = Math.PI / 2; o.scale.set(0.9, 1, 0.9); }); // A band of shell
    for (const lean of [-0.4, 0, 0.4]) spine(body, [0, 0.72, lean * 0.9], [-0.5, 1, lean], 0.6 - Math.abs(lean) * 0.5, 0.13, '#3d3e36');
    for (const side of [-1, 1]) limb(body, [[0, -0.3, side * 0.7], [0.15, -0.1, side * 1.15], [-0.1, -0.95, side * 1.3]], 0.11, '#45463d');
    return [{ geometry: body.build(), tinted: true }];
  }

  // --- Moon base and equipment ---
  // Landing pad in world units, with its top at y = 0. Buildings stand behind the plane of play,
  // so ships can land anywhere along it
  function base() {
    const pad = new Builder();
    const flatten = o => { o.scale.z = 0.62; };
    const box = (w, h, d, color, x, y, z) => pad.add(new THREE.BoxGeometry(w, h, d), color, at(x, y, z));
    box(100, 4, 62, '#8f9297', 0, -2, 0); // Deck, on a frame of girders
    for (const z of [-27, 27]) box(96, 5, 4, '#5a5d62', 0, -7, z);
    for (const x of [-45, -23, 0, 23, 45]) box(3, 5, 56, '#4b4e53', x, -7.5, 0);
    pad.add(new THREE.CylinderGeometry(20, 20, 0.8, 8), '#b07a3c', o => { flatten(o); o.position.y = 0.2; });
    pad.add(new THREE.CylinderGeometry(16, 16, 0.9, 8), '#6f7275', o => { flatten(o); o.position.y = 0.4; });
    for (const x of [-38, -13, 13, 38]) {
      pad.add(new THREE.CylinderGeometry(1.8, 2.4, 40, 5), '#4d5056', at(x, -28, 0));
      pad.add(new THREE.CylinderGeometry(0.9, 0.9, 38, 4), '#3f4247', o => { o.position.set(x + (x < 0 ? 12 : -12), -26, 0); o.rotation.z = x < 0 ? 0.75 : -0.75; });
    }
    box(30, 15, 13, '#7c8084', -28, 7.5, -23); // Bunker, with plant on the roof
    box(33, 2, 15, '#54575b', -28, 15, -23);
    box(8, 5, 7, '#66696d', -35, 18.5, -23);
    pad.add(new THREE.CylinderGeometry(1.6, 2, 20, 6), '#5d5148', at(-19, 24, -25));
    for (const x of [1, 14]) pad.add(new THREE.CylinderGeometry(5.6, 5.6, 17, 8), '#84756a', at(x, 8.5, -25)); // Fuel tanks
    box(20, 2, 3, '#4b4e53', 7, 12, -18);
    pad.add(new THREE.CylinderGeometry(1.8, 3.6, 30, 4), '#74787c', at(45, 15, -4));

    const dish = new Builder();
    for (const [size, color, side] of [[13, '#a7a9a8', 1], [12.4, '#6d7073', -1]]) { // Back, then the hollow front
      dish.add(new THREE.SphereGeometry(size, 9, 4, 0, TAU, 0, 1.05), color, o => {
        o.rotation.x = -Math.PI / 2 - 0.35;
        o.position.set(0, 10, 9);
        o.scale.x = side; // Mirrored, which makes it face inwards
      });
    }
    dish.add(new THREE.ConeGeometry(1.4, 9, 4), '#8a5a34', o => { o.rotation.x = 1.2; o.position.set(0, 5, 0); });

    const lights = new Builder();
    for (const x of [-48, -16, 16, 48]) lights.add(new THREE.BoxGeometry(2.6, 1.6, 1.5), '#ffffff', at(x, -4, 31));
    for (const x of [-37, -31, -25]) lights.add(new THREE.BoxGeometry(3.8, 2.2, 1), '#ffffff', at(x, 9.5, -16.4));
    return [
      { geometry: pad.build() },
      { geometry: dish.build(), pose: (o, e) => { o.position.set(45, 30, -4); o.rotation.y = e.radarAngle || 0; o.scale.setScalar(1 + baseArmour(e) * 0.08); } },
      { geometry: lights.build(), glow: true, color: e => (e.health < e.maxHealth * 0.5 ? '#e0402a' : '#e2b66a') },
      ...baseUpgrades()
    ];
  }

  // Each base keeps the armour it was given, and new ones start without
  const baseArmour = e => Math.round(((e.maxHealth || 100) - 100) / 50);

  function baseUpgrades() {
    const parts = [], working = e => e instanceof MoonBase; // Ruins have lost it all
    const part = (when, make, more = {}) => {
      const shape = new Builder();
      make((w, h, d, color, x, y, z, turn = [0, 0, 0]) => shape.add(new THREE.BoxGeometry(w, h, d), color, o => { o.position.set(x, y, z); o.rotation.set(...turn); }), shape);
      parts.push({ geometry: shape.build(), when: e => working(e) && when(e), ...more });
    };

    // Armour: plates along the front edge, then the ends, the bunker, the tower and the legs
    const armour = [
      box => { for (const x of [-37, -12.5, 12.5, 37]) box(22, 9, 3, '#9a9c98', x, -5.5, 33, [-0.22, 0, 0]); },
      box => { for (const side of [-1, 1]) { box(4, 13, 50, '#8a8d8c', side * 52, -4, -3, [0, 0, side * 0.2]); box(5, 3, 46, '#b0622e', side * 51, 3, -3); } },
      box => { box(36, 11, 3, '#9a9c98', -28, 7, -13.5, [-0.2, 0, 0]); box(38, 4, 19, '#74787a', -28, 18, -23); for (const x of [-42, -14]) box(3, 15, 16, '#8a8d8c', x, 8, -22); },
      box => { box(9, 22, 9, '#8a8d8c', 45, 11, -4); box(11, 3, 11, '#b0622e', 45, 22, -4); box(24, 15, 3, '#9a9c98', 7, 8, -14, [-0.15, 0, 0]); },
      box => { box(102, 9, 4, '#7d8180', 0, -14, 29); for (const x of [-46, -23, 0, 23, 46]) box(5, 17, 6, '#9a9c98', x, -9, 31); box(104, 3, 4, '#b0622e', 0, -0.5, 34); }
    ];
    armour.forEach((make, i) => part(e => baseArmour(e) > i, make));

    for (const level of upTo(8)) { // A winch for each barrage balloon
      const x = -45 + (level - 1) * 12.8;
      part(() => MoonBase.maxBalloons >= level, (box, shape) => {
        shape.add(new THREE.CylinderGeometry(2.6, 2.6, 5, 8), '#c8b23a', o => { o.position.set(x, 3.4, 24); o.rotation.z = Math.PI / 2; });
        for (const side of [-1, 1]) box(1, 6, 5, '#4d5056', x + side * 3, 3, 24);
      });
    }
    for (const level of upTo(6)) { // A tall field generator for each extra shield, along the back
      const x = -46 + (level - 1) * 10;
      part(() => bought('shieldNumber') >= level, box => { box(3.4, 30, 3.4, '#5b6167', x, 15, -32); for (const y of [14, 20, 26]) box(6, 1.6, 6, '#8d9aa4', x, y, -32); });
      part(() => bought('shieldNumber') >= level, (box, shape) => shape.add(new THREE.OctahedronGeometry(2.8, 0), '#7fb4d0', at(x, 34, -32)), { glow: true });
    }
    for (const level of upTo(3)) { // A cradle for each wingman, empty while it is flying
      const x = -5 + level * 15;
      part(() => Wingman.MAX_WINGMEN >= level, box => { box(11, 2, 11, '#4a6d92', x, 1, 10); for (const side of [-1, 1]) box(1.4, 7, 2, '#5b6167', x + side * 5, 4, 10); });
      part(() => Wingman.MAX_WINGMEN >= level && Wingman.wingmen.length < level, (box, shape) => {
        shape.add(new THREE.CylinderGeometry(1, 2.6, 13, 6), '#a3adb3', at(x, 9, 10));
        for (const side of [-1, 1]) { box(3.4, 7, 1.4, '#4a78a0', x + side * 3.2, 6.5, 10, [0, 0, side * 0.3]); }
      });
    }
    for (const level of upTo(4)) { // A bay for each walker, folded up inside until it is sent out
      const x = -41 + (level - 1) * 9.5;
      part(() => WalkerRobot.MAX_WALKERS >= level, box => { box(8.4, 11, 2, '#3a3e42', x, 5.5, 3); box(9, 1.6, 9, '#b0622e', x, 11.5, 0); for (const side of [-1, 1]) box(1, 11, 8, '#74787a', x + side * 4.2, 5.5, 0); });
      part(() => WalkerRobot.MAX_WALKERS >= level && WalkerRobot.walkers.length < level, box => { box(5, 4, 3, '#9aa6b4', x, 7, 4.5); box(1.4, 6, 1.4, '#6c7884', x - 2, 3, 5); box(1.4, 6, 1.4, '#6c7884', x + 2, 3, 5); });
    }
    return parts;
  }

  function pod() {
    const shell = new Builder();
    shell.add(new THREE.IcosahedronGeometry(0.86, 1), '#ff3b30');
    shell.add(new THREE.CylinderGeometry(0.9, 0.9, 0.26, 10), '#ffe9e0');
    return [
      { geometry: shell.build(), pose: (o, e, t) => o.rotation.set(0.3, t, 0) },
      {
        geometry: new Builder().add(new THREE.TorusGeometry(1.2, 0.06, 4, 24), '#d0543a').build(), glow: true,
        pose: (o, e, t) => o.rotation.set(1.25 + 0.2 * Math.sin(t), 0, 0)
      }
    ];
  }

  // Each turret keeps the level it was built at, which shows in its range
  const turretLevel = e => Math.round((e.range - 200) / 100);
  const aim = (o, e) => { o.position.y = 0.15; o.rotation.z = -e.angle; };

  function turretUpgrades() {
    const skirt = new Builder(), second = new Builder(), sight = new Builder(), crown = new Builder();
    for (let i = 0; i < 6; i++) { // Armour round the foot
      const a = (i + 0.5) * TAU / 6;
      skirt.add(new THREE.BoxGeometry(0.85, 0.75, 0.14), '#a3a69e', o => { o.position.set(Math.sin(a) * 0.98, -0.6, Math.cos(a) * 0.98); o.rotation.set(-0.3, a, 0, 'YXZ'); });
    }
    const tube = (builder, r, length, color, x, y, z) => {
      const shape = new THREE.CylinderGeometry(r, r, length, 6);
      shape.rotateZ(-Math.PI / 2);
      builder.add(shape, color, at(x, y, z));
    };
    for (const side of [-1, 1]) {
      tube(second, 0.14, 1.9, '#d9783e', 1.05, 0.34, side * 0.24); // Two more barrels
      tube(second, 0.2, 0.3, '#5b6167', 1.95, 0.34, side * 0.24);
      crown.add(new THREE.BoxGeometry(0.95, 0.8, 0.14), '#a3a69e', at(0.15, 0.1, side * 0.72)); // Shields beside the guns, and a longer pair
      tube(crown, 0.19, 2.3, '#8d9095', 1.2, 0, side * 0.24);
    }
    sight.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), '#8d9095', at(-0.4, 1, 0));
    sight.add(new THREE.BoxGeometry(0.16, 0.5, 0.95), '#c8502a', at(-0.35, 1.45, 0));
    return [
      { geometry: skirt.build(), when: e => turretLevel(e) >= 1 },
      { geometry: second.build(), pose: aim, when: e => turretLevel(e) >= 2 },
      { geometry: sight.build(), pose: (o, e, t) => { o.rotation.y = Math.sin(t * 0.8) * 1.2; }, when: e => turretLevel(e) >= 3 },
      { geometry: crown.build(), pose: aim, when: e => turretLevel(e) >= 4 }
    ];
  }

  function turret() {
    const stand = new Builder();
    stand.add(new THREE.CylinderGeometry(0.55, 1.05, 0.9, 6), '#8f9bb8', at(0, -0.55, 0));
    stand.add(new THREE.SphereGeometry(0.62, 8, 5), '#dfe6f7', at(0, 0.1, 0));
    const gun = new Builder();
    for (const side of [-1, 1]) {
      const barrel = new THREE.CylinderGeometry(0.13, 0.17, 1.5, 6);
      barrel.rotateZ(-Math.PI / 2);
      gun.add(barrel, '#ff9a55', at(0.85, 0, side * 0.24));
    }
    return [
      { geometry: stand.build() },
      { geometry: gun.build(), pose: aim },
      ...turretUpgrades()
    ];
  }

  function rig() {
    const frame = new Builder();
    frame.add(new THREE.BoxGeometry(2, 0.35, 1.5), '#8f9bd8', at(0, -0.8, 0));
    frame.add(new THREE.CylinderGeometry(0.34, 0.34, 1, 8), '#5a64a8', at(-0.62, -0.2, 0));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      frame.add(new THREE.CylinderGeometry(0.05, 0.07, 2.1, 4), '#dfe4ff', o => {
        o.position.set(0.3 + x * 0.28, 0.35, z * 0.28);
        o.rotation.set(-z * 0.16, 0, x * 0.16);
      });
    }
    frame.add(new THREE.BoxGeometry(0.42, 0.16, 0.42), '#ff9a55', at(0.3, 1.38, 0));
    const drill = new Builder();
    drill.add(new THREE.CylinderGeometry(0.1, 0.1, 1.3, 6), '#cfd6f5', at(0.3, 0.2, 0));
    drill.add(new THREE.ConeGeometry(0.2, 0.4, 6), '#ffd27a', o => { o.position.set(0.3, -0.55, 0); o.rotation.x = Math.PI; });
    const fuel = new THREE.CylinderGeometry(0.37, 0.37, 1, 8);
    fuel.translate(0, 0.5, 0);
    return [
      { geometry: frame.build() },
      { geometry: drill.build(), pose: (o, e, t) => { o.position.y = e.isInCluster ? 0.25 * Math.sin(t * 5) : 0; } },
      {
        geometry: new Builder().add(fuel, '#b8452e').build(), glow: true,
        pose: (o, e) => { o.position.set(-0.62, -0.7, 0); o.scale.y = Math.max(0.02, e.energyGenerated / 100); }
      },
      ...rigUpgrades()
    ];
  }

  // A second tank, then a taller derrick, then a flare stack burning off gas
  function rigUpgrades() {
    const tank = new Builder(), derrick = new Builder(), stack = new Builder();
    tank.add(new THREE.CylinderGeometry(0.34, 0.34, 1.3, 8), '#9a6a3c', at(-1.2, -0.2, -0.3)).add(new THREE.CylinderGeometry(0.37, 0.37, 0.12, 8), '#5b6167', at(-1.2, 0.1, -0.3));
    tank.add(new THREE.BoxGeometry(0.9, 0.1, 0.1), '#5b6167', at(-0.75, 0.25, -0.2));
    for (const side of [-1, 1]) derrick.add(new THREE.CylinderGeometry(0.07, 0.1, 1.9, 4), '#c9ccd0', o => { o.position.set(0.3 + side * 0.24, 1.75, 0); o.rotation.z = side * 0.1; });
    for (const y of [1.35, 1.8, 2.25]) derrick.add(new THREE.BoxGeometry(0.66 - y * 0.1, 0.08, 0.2), '#c8502a', at(0.3, y, 0));
    derrick.add(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 8), '#5b6167', o => { o.position.set(0.3, 2.65, 0); o.rotation.x = Math.PI / 2; });
    stack.add(new THREE.CylinderGeometry(0.09, 0.13, 2.5, 6), '#6b6660', at(1.15, 0.4, 0)).add(new THREE.BoxGeometry(0.7, 0.3, 0.7), '#8a8d8c', at(1.15, -0.75, 0));
    const level = most => () => bought('drillRig') >= most;
    return [
      { geometry: tank.build(), when: level(1) }, { geometry: derrick.build(), when: level(2) }, { geometry: stack.build(), when: level(3) },
      {
        geometry: new Builder().add(new THREE.ConeGeometry(0.17, 0.75, 6), '#f08a3a', at(0, 0.36, 0)).build(), glow: true, when: level(3),
        pose: (o, e, t) => { o.position.set(1.15, 1.65, 0); o.rotation.z = 0.12 * Math.sin(t * 7); o.scale.y = 0.8 + 0.35 * hash(Math.floor(t * 12)); }
      }
    ];
  }

  // A smaller sibling of the player's ship. Nose along +x, top along +y
  function wingman() {
    const hull = new Builder();
    hull.add(new THREE.ConeGeometry(0.5, 2.7, 6), '#dfe5f2', o => { o.position.x = 0.4; o.rotation.z = -Math.PI / 2; });
    for (const side of [-1, 1]) {
      const outline = new THREE.Shape();
      outline.moveTo(0.6, 0);
      outline.lineTo(-1.1, 1.2);
      outline.lineTo(-0.85, 0);
      hull.add(new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: false }), '#2f5cf0', o => {
        o.position.set(0.15, 0, side * 0.2);
        o.rotation.x = side * Math.PI / 2;
      });
    }
    return [
      { geometry: hull.build() },
      {
        geometry: new Builder().add(new THREE.SphereGeometry(0.28, 8, 6), '#ffffff', at(0.6, 0.26, 0)).build(), glow: true,
        color: e => (e.currentTarget ? '#e0442c' : e.state === 'bomb' ? '#5a82b0' : '#9fc4c0')
      }
    ];
  }

  // Faces +x, feet at y = -1
  function astronaut() {
    const body = new Builder();
    body.add(new THREE.IcosahedronGeometry(0.62, 1), '#ffffff', at(0, 1, 0));
    body.add(new THREE.BoxGeometry(0.62, 0.85, 0.85), '#e6ebf5', at(0, 0.08, 0));
    body.add(new THREE.BoxGeometry(0.36, 0.72, 0.62), '#8f9bb8', at(-0.46, 0.18, 0));
    const leg = new THREE.BoxGeometry(0.3, 0.8, 0.3);
    leg.translate(0, -0.35, 0);
    const arm = new THREE.BoxGeometry(0.24, 0.72, 0.22);
    arm.translate(0, -0.3, 0);
    const swinging = (shape, color, y, z, swing, seated) => ({ // seated is how far forward it is held in a walker
      geometry: new Builder().add(shape, color).build(), tinted: true,
      pose: (o, e) => { o.position.set(0, y, z); o.rotation.z = e.ridingWalker ? seated : Math.sin(e.pos.x * 0.18) * swing; }
    });
    return [
      { geometry: body.build(), tinted: true },
      { geometry: new Builder().add(new THREE.SphereGeometry(0.42, 8, 6), '#b08a4a', at(0.3, 1.02, 0)).build(), glow: true },
      swinging(leg, '#c4ccdc', -0.28, 0.23, 0.6, 1.4), swinging(leg, '#c4ccdc', -0.28, -0.23, -0.6, 1.4),
      swinging(arm, '#dfe5f2', 0.42, 0.55, -0.5, 1), swinging(arm, '#dfe5f2', 0.42, -0.55, 0.5, 1),
      ...suitUpgrades(swinging)
    ];
  }

  // Powered braces on the legs and chest, then a jet pack
  function suitUpgrades(swinging) {
    const brace = new THREE.BoxGeometry(0.12, 0.95, 0.14), knee = new THREE.BoxGeometry(0.46, 0.2, 0.42), chest = new Builder(), jets = new Builder();
    brace.translate(0, -0.35, 0);
    knee.translate(0, -0.35, 0);
    const suited = level => e => e.uniqueId === 'astronaut-main' && bought('astronautSpeed') >= level; // Nobody else's
    chest.add(new THREE.BoxGeometry(0.7, 0.3, 0.95), '#c8502a', at(0, 0.18, 0)).add(new THREE.BoxGeometry(0.72, 0.16, 0.92), '#5b6167', at(0, -0.3, 0));
    for (const side of [-1, 1]) {
      jets.add(new THREE.CylinderGeometry(0.2, 0.24, 1.25, 7), '#c8502a', at(-0.72, 0.35, side * 0.28));
      jets.add(new THREE.ConeGeometry(0.2, 0.3, 7), '#d4d4cc', at(-0.72, 1.12, side * 0.28)).add(new THREE.CylinderGeometry(0.1, 0.22, 0.25, 7), '#3d4247', at(-0.72, -0.38, side * 0.28));
    }
    const leg = (shape, color, side) => ({ ...swinging(shape, color, -0.28, side * 0.34, side * 0.6, 1.4), tinted: false, when: suited(1) });
    return [
      { geometry: chest.build(), when: suited(1) }, { geometry: jets.build(), when: suited(2) },
      ...[-1, 1].flatMap(side => [leg(brace.clone(), '#5b6167', side), leg(knee.clone(), '#c8502a', side)])
    ];
  }

  // --- Shots, vehicles and effects ---
  const bullet = () => [{ geometry: new Builder().add(new THREE.OctahedronGeometry(1, 0), '#ffffff').build(), glow: true, tinted: true }];

  function bomb() {
    const shell = new Builder();
    shell.add(new THREE.IcosahedronGeometry(1, 1), '#ffffff');
    for (const side of [-1, 1]) shell.add(new THREE.BoxGeometry(0.8, 0.12, 0.7), '#8a8a8a', at(-1.1, 0, side * 0.45));
    shell.add(new THREE.BoxGeometry(0.8, 0.9, 0.12), '#8a8a8a', at(-1.1, 0, 0));
    return [{ geometry: shell.build(), tinted: true }];
  }

  function balloon() {
    const body = new Builder();
    body.add(new THREE.IcosahedronGeometry(1, 1), '#e8d437');
    body.add(new THREE.CylinderGeometry(1.01, 1.01, 0.2, 10), '#d9622b');
    body.add(new THREE.ConeGeometry(0.28, 0.5, 5), '#8a7a20', o => { o.position.y = -1.1; });
    return [{ geometry: body.build() }];
  }

  function missile() {
    const body = new Builder();
    const tube = new THREE.CylinderGeometry(0.32, 0.32, 2.3, 7);
    tube.rotateZ(-Math.PI / 2);
    body.add(tube, '#f2f5fc');
    body.add(new THREE.ConeGeometry(0.32, 0.8, 7), '#f0441f', o => { o.position.x = 1.55; o.rotation.z = -Math.PI / 2; });
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.6;
      body.add(new THREE.BoxGeometry(0.6, 0.5, 0.07), '#f0441f', o => {
        o.position.set(-0.95, Math.cos(a) * 0.45, Math.sin(a) * 0.45);
        o.rotation.x = a;
      });
    }
    const flame = new THREE.ConeGeometry(0.26, 1.2, 6);
    flame.rotateZ(Math.PI / 2);
    flame.translate(-1.75, 0, 0);
    const stripe = level => { // One for each level
      const band = new THREE.CylinderGeometry(0.36, 0.36, 0.13, 7);
      band.rotateZ(-Math.PI / 2);
      return { geometry: new Builder().add(band, '#f0441f', at(1.05 - level * 0.27, 0, 0)).build(), when: () => bought('cruiseMissile') >= level };
    };
    return [
      { geometry: body.build() },
      ...upTo(5).map(stripe),
      {
        geometry: new Builder().add(flame, '#ffc14a').build(), glow: true,
        pose: (o, e) => o.scale.setScalar(e.fuel > 0 && keyIsDown(UP_ARROW) ? 1 : 0.0001)
      }
    ];
  }

  // A four-legged walking gun platform with an open seat on top. Its back is along +y and it faces +x.
  // The walker itself works out where its legs are, since they stand on the ground
  function walker() {
    const body = new Builder(), window = new Builder(), thigh = new Builder(), shin = new Builder(), foot = new Builder();
    body.add(new THREE.CylinderGeometry(0.42, 0.62, 0.42, 6), '#dfe6f8', o => { o.position.y = 0.42; o.scale.z = 0.8; });
    body.add(new THREE.CylinderGeometry(0.62, 0.38, 0.2, 6), '#8f9bc0', o => { o.position.y = 0.11; o.scale.z = 0.8; });
    body.add(new THREE.CylinderGeometry(0.33, 0.33, 0.03, 8), '#23262b', at(0, 0.64, 0)); // The seat, and what is round it
    body.add(new THREE.BoxGeometry(0.1, 0.42, 0.44), '#f0441f', o => { o.position.set(-0.36, 0.8, 0); o.rotation.z = 0.15; });
    body.add(new THREE.BoxGeometry(0.1, 0.16, 0.4), '#8f9bc0', at(0.36, 0.7, 0));
    for (const side of [-1, 1]) body.add(new THREE.BoxGeometry(0.5, 0.1, 0.07), '#8f9bc0', at(0, 0.67, side * 0.3));
    body.add(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), '#5d6a94', o => { o.position.set(0.62, 0.52, 0); o.rotation.z = -Math.PI / 2 + 0.1; });
    window.add(new THREE.IcosahedronGeometry(0.2, 1), '#c9a45c', o => { o.position.set(0.4, 0.42, 0); o.scale.set(0.7, 0.8, 1.5); });
    thigh.add(new THREE.BoxGeometry(0.17, 1, 0.15), '#9aa6cc', at(0, -0.5, 0)); // One unit long, from the top down
    shin.add(new THREE.BoxGeometry(0.11, 1, 0.1), '#6c789f', at(0, -0.5, 0));
    foot.add(new THREE.BoxGeometry(0.34, 0.09, 0.24), '#4a5580', at(0, 0.045, 0));

    const down = new THREE.Vector3(0, -1, 0), turned = new THREE.Object3D();
    const inside = (e, { x, y, z }) => { // From the game's measurements to the model's own
      Objects3D.turnWalker(turned, e);
      return new THREE.Vector3(x, -y, z).divideScalar(e.size / 2).applyQuaternion(turned.quaternion.clone().conjugate());
    };
    const bone = (shape, leg, from, to) => ({
      geometry: shape,
      pose: (o, e) => {
        const pose = e.legPose(leg, Objects3D.walkerYaw(e)), a = inside(e, pose[from]), b = inside(e, pose[to]).sub(a), length = b.length() || 0.01;
        o.position.copy(a);
        o.quaternion.setFromUnitVectors(down, b.divideScalar(length));
        o.scale.y = length;
      }
    });
    const pad = (shape, leg) => ({
      geometry: shape,
      pose: (o, e) => {
        const { foot: place, slope } = e.legPose(leg, Objects3D.walkerYaw(e));
        o.position.copy(inside(e, place)); // This also works out how the walker is turned
        o.rotation.set(0, Objects3D.walkerYaw(e), -slope, 'ZYX');
        o.quaternion.premultiply(turned.quaternion.clone().conjugate());
      }
    });
    const shapes = [thigh, shin, foot].map(part => part.build());
    return [
      { geometry: body.build() },
      { geometry: window.build(), glow: true },
      ...walkerUpgrades(),
      ...WalkerRobot.LEGS.flatMap(leg => [bone(shapes[0].clone(), leg, 'hip', 'knee'), bone(shapes[1].clone(), leg, 'knee', 'foot'), pad(shapes[2].clone(), leg)])
    ];
  }

  // Armour, a second gun, rockets, and then a longer pair of guns
  function walkerUpgrades() {
    const plates = new Builder(), gun = new Builder(), rockets = new Builder(), heavy = new Builder();
    const barrel = (builder, r, length, x, y, z) => builder.add(new THREE.CylinderGeometry(r, r, length, 6), '#5d646c', o => { o.position.set(x, y, z); o.rotation.z = -Math.PI / 2; });
    for (const side of [-1, 1]) {
      plates.add(new THREE.BoxGeometry(0.85, 0.34, 0.07), '#a8aaa2', o => { o.position.set(0, 0.34, side * 0.56); o.rotation.x = side * -0.2; });
      plates.add(new THREE.BoxGeometry(0.24, 0.36, 0.08), '#c8502a', o => { o.position.set(0, 0.34, side * 0.59); o.rotation.x = side * -0.2; });
      barrel(gun, 0.07, 0.75, 0.66, 0.3, side * 0.34);
      barrel(heavy, 0.085, 1.15, 0.85, 0.56, side * 0.3);
      barrel(heavy, 0.13, 0.16, 1.4, 0.56, side * 0.3);
      rockets.add(new THREE.BoxGeometry(0.46, 0.3, 0.26), '#7d8180', at(-0.15, 0.8, side * 0.5));
      for (const y of [0.73, 0.87]) rockets.add(new THREE.BoxGeometry(0.06, 0.09, 0.2), '#c8452a', at(0.1, y, side * 0.5));
    }
    plates.add(new THREE.BoxGeometry(0.08, 0.34, 0.6), '#a8aaa2', at(0.62, 0.3, 0));
    return [plates, gun, rockets, heavy].map((builder, i) => ({ geometry: builder.build(), when: () => bought('walkerRobot') >= i + 1 }));
  }

  function drone() {
    const body = new Builder(), blades = new Builder();
    body.add(new THREE.IcosahedronGeometry(0.55, 1), '#ffffff', o => { o.scale.y = 0.6; });
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      body.add(new THREE.BoxGeometry(0.85, 0.09, 0.12), '#7d88a8', o => {
        o.position.set(x * 0.45, 0.08, z * 0.35);
        o.rotation.y = -Math.atan2(z * 0.7, x * 0.9);
      });
      blades.add(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 8), '#cdd6ee', at(x * 0.82, 0.22, z * 0.62));
    }
    return [
      { geometry: body.build(), tinted: true },
      { geometry: blades.build(), pose: (o, e, t) => { o.position.y = 0.03 * Math.sin(t * 40); } },
      { geometry: embers([[0, 0.02, 0.5, 0.13]]), glow: true, color: () => '#9fc4c0' }
    ];
  }

  // White-hot middle inside a rough coloured shell
  function fireball() {
    const shell = new Builder();
    const spikes = new THREE.IcosahedronGeometry(1, 1), p = spikes.attributes.position;
    for (let i = 0; i < p.count; i++) { // Neighbouring corners share a position, so they get the same bulge
      const bulge = 0.8 + 0.45 * hash(Math.round(p.getX(i) * 50) + Math.round(p.getY(i) * 50) * 3 + Math.round(p.getZ(i) * 50) * 7);
      p.setXYZ(i, p.getX(i) * bulge, p.getY(i) * bulge, p.getZ(i) * bulge);
    }
    const flat = spikes.index ? spikes.toNonIndexed() : spikes, q = flat.attributes.position;
    for (let i = 0; i < q.count; i += 3) { // Vary the facets, since unlit parts have no shading of their own
      const facet = new THREE.BufferGeometry();
      facet.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(q.array.slice(i * 3, i * 3 + 9)), 3));
      shell.add(facet, ['#ffffff', '#e6d2c0', '#c9a78e'][Math.floor(hash(i) * 3)]);
    }
    return [{ geometry: shell.build(), glow: true, tinted: true }];
  }

  const shard = () => [{ geometry: new Builder().add(new THREE.TetrahedronGeometry(1, 0), '#ffffff').build(), glow: true, tinted: true }];
  const smoke = () => [{ geometry: new Builder().add(new THREE.IcosahedronGeometry(1, 1), '#ffffff').build(), tinted: true, opacity: 0.3 }];
  const puff = () => [{ geometry: new Builder().add(new THREE.IcosahedronGeometry(1, 0), '#ffffff').build(), tinted: true }];

  // --- Weather ---
  const bar = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(1, 1, 1), '#ffffff').build(), glow: true, tinted: true }];
  const flake = () => [{ geometry: new Builder().add(new THREE.OctahedronGeometry(1, 0), '#ffffff').build(), glow: true, tinted: true }];
  const sliver = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(2.2, 0.9, 0.3), '#ffffff').build(), glow: true, tinted: true }];
  const chip = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(15, 11, 1.5), '#ffffff').build(), glow: true, tinted: true }];

  function meteor() {
    const cracks = new Builder();
    for (let i = 0; i < 7; i++) {
      cracks.add(new THREE.TetrahedronGeometry(0.42, 0), i % 2 ? '#ffb347' : '#ff6a2a', o => {
        o.position.setFromSphericalCoords(0.72, 0.4 + hash(i) * 2.3, i * 2.4);
        o.rotation.set(i, i * 2, 0);
      });
    }
    return [
      { geometry: new Builder().add(roughen(new THREE.IcosahedronGeometry(1, 1), 0.78, 0.34), '#7a4636').build() },
      { geometry: cracks.build(), glow: true }
    ];
  }

  function diamond() {
    const gem = new Builder();
    gem.add(new THREE.ConeGeometry(0.75, 1, 6), '#a9d4ff', o => { o.position.y = -0.5; o.rotation.x = Math.PI; });
    gem.add(new THREE.CylinderGeometry(0.42, 0.75, 0.42, 6), '#e4f3ff', at(0, 0.21, 0));
    return [{ geometry: gem.build() }];
  }

  // A teleporting shard. The broken ring has a radius of 1, and is drawn at the shard's reach
  function rift() {
    const ring = new Builder();
    for (let i = 0; i < 8; i++) ring.add(new THREE.TorusGeometry(1, 0.018, 3, 4, TAU / 8 * 0.45), '#6c5a96', o => { o.rotation.z = i * TAU / 8; });
    return [
      {
        geometry: new Builder().add(new THREE.TetrahedronGeometry(0.21, 0), '#8cb8b8').add(new THREE.TetrahedronGeometry(0.21, 0), '#e2fdff', o => { o.rotation.z = Math.PI / 2; }).build(),
        glow: true, pose: (o, e) => o.rotation.set(e.rotation, e.rotation * 0.7, 0)
      },
      { geometry: ring.build(), glow: true, pose: (o, e, t) => { o.rotation.z = t * 0.5; } }
    ];
  }

  function vortex() {
    const hoop = (radius, color) => new Builder().add(new THREE.TorusGeometry(radius, 0.06, 4, 18), color).build();
    return [
      { geometry: new Builder().add(new THREE.IcosahedronGeometry(0.5, 0), '#1c0838').build(), glow: true, pose: (o, e, t) => o.rotation.set(t, t * 2, 0) },
      { geometry: hoop(0.85, '#a070a8'), glow: true, pose: (o, e, t) => o.rotation.set(1.1, t * 2.1, 0) },
      { geometry: hoop(1.2, '#6a5490'), glow: true, pose: (o, e, t) => o.rotation.set(t * 1.3, 0.8, 0) },
      { geometry: hoop(1.6, '#6a98a4'), glow: true, pose: (o, e, t) => o.rotation.set(0.5, -t, t * 0.6) }
    ];
  }

  // --- Mission items ---
  // The edges of a faceted ball one unit in radius, leaving out any that go below `lowest`
  function wireBall(detail, thick, lowest = -2) {
    const wires = new Builder(), corners = new THREE.IcosahedronGeometry(1, detail).attributes.position, seen = new Set();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < corners.count; i += 3) {
      const face = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(corners, i + k));
      face.forEach((a, k) => {
        const b = face[(k + 1) % 3];
        const key = [a, b].map(v => v.toArray().map(n => (n + 0).toFixed(2).replace('-0.00', '0.00')).join()).sort().join('|');
        if (seen.has(key) || a.y < lowest || b.y < lowest) return;
        seen.add(key);
        wires.add(new THREE.CylinderGeometry(thick, thick, a.distanceTo(b), 4), '#ffffff', o => {
          o.position.copy(a).add(b).multiplyScalar(0.5);
          o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
        });
      });
    }
    return wires;
  }

  // Half a wire dome
  function shield() {
    const wires = wireBall(1, 0.011, -0.05);
    wires.add(new THREE.TorusGeometry(1, 0.018, 4, 40), '#ffffff', o => { o.rotation.x = Math.PI / 2; });
    return [{ geometry: wires.build(), glow: true, tinted: true }];
  }

  // Two crackling shells that turn against each other, around a ship that has been zapped
  const cage = () => [
    { geometry: wireBall(0, 0.024).build(), glow: true, color: () => '#5fb4ff', pose: (o, e, t) => o.rotation.set(t * 1.3, t * 1.9, 0) },
    { geometry: wireBall(0, 0.014).build(), glow: true, color: () => '#d8f4ff', pose: (o, e, t) => { o.rotation.set(-t * 2.1, 0.6, -t * 1.7); o.scale.setScalar(0.86); } }
  ];

  // --- Parachute: a striped canopy on cords that meet at the ship ---
  function parachute() {
    const GORES = 10, WIDE = TAU / GORES, DEEP = 1.3;
    const canopy = new Builder(), cords = new Builder(), up = new THREE.Vector3(0, 1, 0);
    const gore = (i, size) => {
      const shape = new THREE.SphereGeometry(size, 2, 4, i * WIDE, WIDE, 0, DEEP);
      shape.translate(0, -Math.cos(DEEP) * size, 0); // Its rim is at y = 0
      shape.scale(1 / Math.sin(DEEP), 0.9, 1 / Math.sin(DEEP));
      return shape;
    };
    for (let i = 0; i < GORES; i++) {
      canopy.add(gore(i, 1), i % 2 ? '#cf4a28' : '#e6e2d6');
      canopy.add(gore(i, 0.97), i % 2 ? '#a19d94' : '#7c2d20', o => { o.scale.x = -1; }); // Mirrored, which makes it face inwards
      const a = i * WIDE, rim = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), ship = new THREE.Vector3(0, -1, 0);
      const line = new THREE.CylinderGeometry(0.018, 0.018, rim.distanceTo(ship), 3);
      cords.add(line, '#dfe5f5', o => {
        o.position.copy(rim).add(ship).multiplyScalar(0.5);
        o.quaternion.setFromUnitVectors(up, rim.clone().sub(ship).normalize());
      });
    }
    canopy.add(new THREE.CylinderGeometry(0.1, 0.14, 0.06, GORES), '#ffc14a', at(0, 0.66, 0));
    const size = craft => craft.parachuteSize * 0.62 * (1 + 0.14 * bought('parachute')), drop = craft => craft.size * (2.5 + 0.3 * bought('parachute'));
    const spread = (o, e) => {
      const { full, out } = Effects3D.parachute();
      o.position.y = drop(e) * out;
      o.scale.set(size(e) * full, size(e) * (1.35 - 0.35 * full) * out, size(e) * full);
    };
    const flap = level => { // A lower ring of cloth for each level, hanging under the one before
      const skirt = new Builder(), top = 0.02 - (level - 1) * 0.15, wide = 1.02 - (level - 1) * 0.03;
      for (let i = 0; i < GORES; i++) {
        for (const inside of [false, true]) {
          const cloth = new THREE.CylinderGeometry(wide, wide - 0.03, 0.12, 2, 1, true, i * WIDE, WIDE), color = (i + level) % 2 ? '#e6e2d6' : '#cf4a28';
          skirt.add(cloth, inside ? '#8d8578' : color, o => { o.position.y = top - 0.07; if (inside) o.scale.set(-0.985, 1, 0.985); });
        }
      }
      return { geometry: skirt.build(), pose: spread, when: () => bought('parachute') >= level };
    };
    return [
      {
        geometry: canopy.build(), pose: spread
      },
      ...upTo(3).map(flap),
      {
        geometry: cords.build(),
        pose: (o, e) => {
          const { full, out } = Effects3D.parachute();
          o.position.y = drop(e) * out;
          o.scale.set(size(e) * full, drop(e) * out, size(e) * full);
        }
      }
    ];
  }

  // A unit length of rope, along x
  function cord() {
    const rope = new THREE.CylinderGeometry(0.5, 0.5, 1.02, 5);
    rope.rotateZ(Math.PI / 2);
    return [{ geometry: new Builder().add(rope, '#ffffff').build(), tinted: true }];
  }

  // Shows where the astronaut will throw: darts along +x, from -1 to 1
  function pointer() {
    const darts = new Builder();
    for (const [x, size] of [[-0.75, 0.2], [-0.15, 0.27]]) darts.add(new THREE.OctahedronGeometry(size, 0), '#ffc14a', o => { o.position.x = x; o.scale.y = o.scale.z = 0.7; });
    darts.add(new THREE.ConeGeometry(0.42, 0.9, 4), '#ff7a3a', o => { o.position.x = 0.6; o.rotation.z = -Math.PI / 2; });
    return [{ geometry: darts.build(), glow: true }];
  }

  // The alien artefact: a lumpy green growth around a glowing heart
  function idol() {
    const body = new Builder(), heart = new Builder();
    body.add(roughen(new THREE.IcosahedronGeometry(0.72, 1), 0.85, 0.3), '#2f9a4a');
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7, y = (hash(i) - 0.5) * 0.9;
      body.add(new THREE.IcosahedronGeometry(0.24 + hash(i + 9) * 0.16, 0), i % 2 ? '#57d06a' : '#1f7a4e', at(Math.cos(a) * 0.62, y, Math.sin(a) * 0.62));
      body.add(new THREE.ConeGeometry(0.1, 0.6, 5), '#a6f08a', o => {
        o.position.set(Math.cos(a + 0.4) * 0.8, y * 0.6, Math.sin(a + 0.4) * 0.8);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a + 0.4), y, Math.sin(a + 0.4)).normalize());
      });
      heart.add(new THREE.IcosahedronGeometry(0.13, 0), i % 2 ? '#6a5c98' : '#86aaa4', at(Math.cos(a + 0.2) * 0.74, y + 0.2, Math.sin(a + 0.2) * 0.74));
    }
    return [{ geometry: body.build() }, { geometry: heart.build(), glow: true }];
  }

  // Water supplies
  function crate() {
    const box = new Builder(), drop = new Builder();
    box.add(new THREE.BoxGeometry(1.7, 1.5, 1.7), '#ffcf33');
    for (const y of [-0.78, 0.78]) box.add(new THREE.BoxGeometry(1.86, 0.2, 1.86), '#c98a1c', at(0, y, 0));
    for (const x of [-0.86, 0.86]) for (const z of [-0.86, 0.86]) box.add(new THREE.BoxGeometry(0.2, 1.5, 0.2), '#c98a1c', at(x, 0, z));
    for (const turn of [0, 1, 2, 3]) {
      const mark = new THREE.ConeGeometry(0.3, 0.55, 6), belly = new THREE.SphereGeometry(0.32, 6, 4);
      mark.translate(0, 0.22, 0);
      for (const shape of [mark, belly]) {
        shape.scale(1, 1, 0.3);
        shape.translate(0, -0.1, 0.88);
        drop.add(shape, '#5f8ea8', o => { o.rotation.y = turn * TAU / 4; });
      }
    }
    return [{ geometry: box.build() }, { geometry: drop.build(), glow: true }];
  }

  // A crystal with the given number of sides, circled by a bright ring
  function relic(sides) {
    const gem = new Builder();
    gem.add(new THREE.ConeGeometry(0.8, 0.95, sides), '#ffffff', at(0, 0.47, 0));
    gem.add(new THREE.ConeGeometry(0.8, 0.95, sides), '#c8c8d8', o => { o.position.y = -0.47; o.rotation.x = Math.PI; });
    return [
      { geometry: gem.build(), tinted: true },
      { geometry: new Builder().add(new THREE.TorusGeometry(1.15, 0.06, 4, sides * 4), '#fff6c8').build(), glow: true, pose: (o, e, t) => o.rotation.set(1.25, 0, t) }
    ];
  }

  const arrow = () => [{ geometry: new Builder().add(new THREE.ConeGeometry(0.7, 1.2, 4), '#4dff7c', o => { o.rotation.x = Math.PI; }).build(), glow: true }];
  const pad = () => [{ geometry: new Builder().add(new THREE.TorusGeometry(1, 0.05, 4, 28), '#4dff7c', o => { o.rotation.x = Math.PI / 2; }).build(), glow: true }];

  // Earth, for the mission that brings Neptune close to it
  function earth() {
    const globe = new Builder();
    const ball = new THREE.IcosahedronGeometry(1, 5), flat = ball.index ? ball.toNonIndexed() : ball, p = flat.attributes.position;
    const land = (x, y, z) => Math.sin(x * 3.1 + 1.3) * Math.cos(y * 2.7 - z * 1.9) + 0.55 * Math.sin(z * 5.3 + x * 2.2) * Math.cos(y * 4.9 + 0.7) + 0.3 * Math.sin(x * 9 + y * 7) * Math.cos(z * 8);
    for (let i = 0; i < p.count; i += 3) {
      const [x, y, z] = ['getX', 'getY', 'getZ'].map(get => (p[get](i) + p[get](i + 1) + p[get](i + 2)) / 3);
      const height = land(x, y, z), polar = Math.abs(y) > 0.86 + 0.04 * Math.sin(x * 9);
      const color = polar ? '#f4f9ff' : height > 0.62 ? '#a58a56' : height > 0.28 ? '#4f9d4c' : height > 0.18 ? '#d8c98c' : height > -0.35 ? '#2f7fce' : '#1f5cae';
      const facet = new THREE.BufferGeometry();
      facet.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(p.array.slice(i * 3, i * 3 + 9)), 3));
      globe.add(facet, color);
    }
    const clouds = new Builder();
    for (let i = 0; i < 26; i++) {
      const dir = new THREE.Vector3().setFromSphericalCoords(1.02, 0.5 + hash(i) * 2.1, hash(i + 40) * TAU);
      clouds.add(new THREE.IcosahedronGeometry(0.06 + hash(i + 80) * 0.07, 0), '#ffffff', o => {
        o.position.copy(dir);
        o.lookAt(0, 0, 0);
        o.scale.set(1.9, 0.8, 0.2);
      });
    }
    return [{ geometry: globe.build() }, { geometry: clouds.build() }];
  }

  // Neptune's moon Triton, dented by craters
  function moon() {
    const craters = Array.from({ length: 13 }, (_, i) => ({
      middle: new THREE.Vector3().setFromSphericalCoords(1, 0.4 + (i + 0.5) / 13 * 2.3, ((i * 0.618 + 0.1) % 1 - 0.5) * 2.9), reach: 0.13 + hash(i + 50) ** 2 * 0.3
    }));
    const ball = new THREE.IcosahedronGeometry(1, 5), flat = ball.index ? ball.toNonIndexed() : ball, p = flat.attributes.position;
    const spot = new THREE.Vector3(), surface = new Builder();
    const depth = () => craters.reduce((most, { middle, reach }) => Math.max(most, 1 - spot.angleTo(middle) / reach), 0);
    const inside = [];
    for (let i = 0; i < p.count; i += 3) {
      spot.set(0, 0, 0);
      for (let k = 0; k < 3; k++) spot.add(new THREE.Vector3().fromBufferAttribute(p, i + k));
      spot.normalize();
      inside.push(depth());
    }
    for (let i = 0; i < p.count; i++) {
      spot.fromBufferAttribute(p, i);
      spot.multiplyScalar(1 - 0.09 * Math.min(1, depth() * 2));
      p.setXYZ(i, spot.x, spot.y, spot.z);
    }
    inside.forEach((deep, n) => {
      const facet = new THREE.BufferGeometry();
      facet.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(p.array.slice(n * 9, n * 9 + 9)), 3));
      surface.add(facet, deep > 0.3 ? '#8d8398' : deep > 0 ? '#b3a6b0' : hash(n) > 0.5 ? '#f5ece2' : '#ebe0da');
    });
    return [{ geometry: surface.build() }];
  }

  return {
    Builder, at, roughen,
    bar, flake, sliver, chip, meteor, diamond, rift, vortex, shield, idol, crate, relic, arrow, pad, earth, moon,
    parachute, cage, cord, pointer,
    alien, hunter, zapper, destroyer, nest, fortress, bulbPlant, leafPlant, capPlant, rootCup, reed, wormHead, wormBody,
    base, pod, turret, rig, wingman, astronaut, walker, bullet, bomb, balloon, missile, drone, fireball, shard, puff, smoke
  };
})();
