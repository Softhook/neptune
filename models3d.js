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
// Tentacles sway in the vertex shader, driven by the `sway` attribute.
const Models3D = (() => {
  const TAU = Math.PI * 2;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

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

  function eyes(list) {
    const builder = new Builder();
    for (const [x, y, z, r] of list) {
      builder.add(new THREE.SphereGeometry(r, 8, 6), '#ffffff', at(x, y, z));
      builder.add(new THREE.SphereGeometry(r * 0.5, 6, 5), '#10142e', at(x, y, z + r * 0.62));
    }
    return builder.build();
  }

  // Jellyfish: a faceted dome with one eye and trailing tentacles
  function alien() {
    const body = new Builder();
    body.add(new THREE.SphereGeometry(1, 9, 5, 0, TAU, 0, 1.75), '#ffffff', at(0, -0.1, 0));
    body.add(new THREE.CylinderGeometry(0.97, 0.7, 0.2, 9), '#7f8f8a', at(0, -0.32, 0));
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7, x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
      const tentacle = new THREE.CylinderGeometry(0.12, 0.03, 1.35, 4, 4);
      body.add(tentacle, i % 2 ? '#a9b8b2' : '#c4d0cb', at(x, -1.05, z), (px, py) => {
        const reach = Math.max(0, -0.4 - py) * 0.3;
        return [reach, 0, reach * 0.5, i * 1.3];
      });
    }
    return [
      { geometry: body.build(), tinted: true },
      { geometry: eyes([[0, 0.12, 0.86, 0.32]]), glow: true, color: e => (e.attackMode ? '#ff6a4a' : '#ffffff') }
    ];
  }

  // Manta-shaped arrow, nose along +x and its back along +y
  function hunter() {
    const outline = new THREE.Shape();
    outline.moveTo(1.5, 0);
    outline.quadraticCurveTo(0.6, -0.35, -0.3, -1.6);
    outline.quadraticCurveTo(-0.2, -0.7, -0.7, -0.4);
    outline.lineTo(-1, 0);
    outline.lineTo(-0.7, 0.4);
    outline.quadraticCurveTo(-0.2, 0.7, -0.3, 1.6);
    outline.quadraticCurveTo(0.6, 0.35, 1.5, 0);
    const wings = new THREE.ExtrudeGeometry(outline, {
      depth: 0.1, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.09, bevelSegments: 1, curveSegments: 4
    });
    const body = new Builder();
    body.add(wings, '#c8ff00', o => { o.rotation.x = -Math.PI / 2; });
    body.add(new THREE.ConeGeometry(0.36, 2.1, 5), '#7fa800', o => {
      o.position.set(0.1, 0.14, 0);
      o.rotation.z = -Math.PI / 2;
    });
    for (const side of [-1, 1]) {
      body.add(new THREE.CylinderGeometry(0.02, 0.09, 1.2, 4, 4), '#9ccc00', o => {
        o.position.set(-1.35, 0, side * 0.17);
        o.rotation.z = Math.PI / 2;
      }, x => {
        const reach = Math.max(0, -0.8 - x) * 0.32;
        return [0, reach, reach * 0.6, side];
      });
    }
    return [
      { geometry: body.build() },
      { geometry: new Builder()
        .add(new THREE.SphereGeometry(0.15, 7, 5), '#ff5a3a', at(0.72, 0.3, -0.16))
        .add(new THREE.SphereGeometry(0.15, 7, 5), '#ff5a3a', at(0.72, 0.3, 0.16)).build(), glow: true }
    ];
  }

  // Spiked core inside a spinning ring. The ring and sparks shut down while it recharges
  function zapper() {
    const core = new Builder();
    core.add(new THREE.IcosahedronGeometry(0.72, 0), '#b04be0');
    const corners = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set();
    for (let i = 0; i < corners.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(corners, i);
      const key = v.toArray().map(n => n.toFixed(2)).join();
      if (seen.has(key)) continue;
      seen.add(key);
      core.add(new THREE.ConeGeometry(0.2, 0.75, 4), '#f0b4ff', o => {
        o.position.copy(v).multiplyScalar(0.92);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
      });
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
        sparks.add(bar, '#8ff4ff', o => { o.rotation.z = a; });
        from = to;
      }
    }

    const ready = e => !(e.zapCooldown > 0);
    return [
      { geometry: core.build(), pose: (o, e, t) => o.rotation.set(t * 0.5, t * 0.8, 0) },
      {
        geometry: new Builder().add(new THREE.TorusGeometry(1.6, 0.07, 4, 28), '#ffffff').build(), glow: true,
        pose: (o, e, t) => o.rotation.set(1.2 + 0.3 * Math.sin(t), t * 0.7, 0),
        color: e => (ready(e) ? '#ff9dff' : '#5a3a78')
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

  // Armoured saucer with a gun underneath and a row of lights
  function destroyer() {
    const body = new Builder();
    body.add(new THREE.CylinderGeometry(0.65, 1.75, 0.62, 8), '#4fdcae', at(0, 0.32, 0));
    body.add(new THREE.CylinderGeometry(1.75, 1.05, 0.45, 8), '#23805f', at(0, -0.21, 0));
    body.add(new THREE.CylinderGeometry(0.42, 0.55, 0.3, 8), '#b6ffe4', at(0, 0.76, 0));
    body.add(new THREE.CylinderGeometry(0.14, 0.22, 0.9, 6), '#1a4f46', at(0, -0.85, 0));
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.78;
      body.add(new THREE.CylinderGeometry(0.08, 0.05, 0.8, 5), '#1f6a55', o => {
        o.position.set(Math.cos(a) * 1.15, -0.65, Math.sin(a) * 1.15);
        o.rotation.set(Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5);
      });
    }
    const lights = new Builder();
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10;
      lights.add(new THREE.SphereGeometry(0.13, 6, 5), '#ffffff', at(Math.sin(a) * 1.5, 0.2, Math.cos(a) * 1.5));
    }
    const turn = (o, e, t) => { o.rotation.y = t * 0.6; };
    return [
      { geometry: body.build(), pose: turn },
      { geometry: lights.build(), glow: true, pose: turn, color: e => (e.isOverTarget ? '#ff6a4a' : '#fff3b0') }
    ];
  }

  // --- Alien scenery ---
  const LUMPS = [[-0.55, 0.2, 0, 0.72], [0.55, 0.15, 0.1, 0.66], [0, 0.72, -0.05, 0.6], [0, 0.1, 0.5, 0.58], [0.1, 0.2, -0.6, 0.66]];

  function lumps(body) {
    LUMPS.forEach(([x, y, z, r], i) => body.add(new THREE.IcosahedronGeometry(r, 1), i % 2 ? '#d5ddd8' : '#ffffff', at(x, y, z)));
    for (let i = 0; i < 8; i++) { // Roots
      const a = i * TAU / 8;
      body.add(new THREE.ConeGeometry(0.14, 1.1, 4), '#6f7f76', o => {
        o.position.set(Math.cos(a) * 1.05, -0.45, Math.sin(a) * 1.05);
        o.rotation.set(-Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95);
      });
    }
    return body;
  }

  // A clump of egg sacs, each with an eye looking out
  function nest() {
    const body = lumps(new Builder());
    const holes = [[-0.62, 0.3, 0.7], [0.62, 0.25, 0.74], [0, 0.82, 0.56], [-0.05, 0.05, 1.07]];
    for (const [x, y, z] of holes) body.add(new THREE.TorusGeometry(0.19, 0.07, 5, 9), '#56665c', at(x, y, z));
    return [
      { geometry: body.build(), tinted: true },
      { geometry: eyes(holes.map(([x, y, z]) => [x, y, z, 0.15])), glow: true }
    ];
  }

  // A nest grown into a crowned stronghold
  function fortress() {
    const body = lumps(new Builder());
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9, tall = i % 2 ? 1 : 1.5;
      body.add(new THREE.ConeGeometry(0.17, tall, 4), '#8d9a92', o => {
        o.position.set(Math.cos(a) * 0.72, 0.75 + tall * 0.3, Math.sin(a) * 0.72);
        o.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      });
    }
    body.add(new THREE.CylinderGeometry(1.18, 1.3, 0.3, 9), '#4c5852', at(0, -0.3, 0));
    return [
      { geometry: body.build(), tinted: true },
      { geometry: eyes([[-0.5, 0.35, 0.82, 0.17], [0.5, 0.35, 0.86, 0.17], [0, 0.6, 0.72, 0.26]]), glow: true, color: () => '#ff8a6a' }
    ];
  }

  // Three kinds of plant, all filling roughly a unit circle
  function bulbPlant() {
    const plant = new Builder();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, lean = 0.15 + hash(i + 3) * 0.55, tall = 0.95 + hash(i + 8) * 0.75;
      const x = Math.cos(a) * Math.sin(lean), y = Math.cos(lean), z = Math.sin(a) * Math.sin(lean);
      plant.add(new THREE.CylinderGeometry(0.035, 0.07, tall, 4), '#5d7f63', o => {
        o.position.set(x * tall / 2, y * tall / 2 - 0.8, z * tall / 2);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z));
      });
      plant.add(new THREE.IcosahedronGeometry(0.17 + hash(i) * 0.12, 0), i % 2 ? '#ffffff' : '#d9d9d9', at(x * tall, y * tall - 0.8, z * tall));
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
      plant.add(leaf, ['#ffffff', '#c9d2cc', '#9fb0a5'][i % 3], o => {
        o.position.y = -0.85;
        o.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
      });
    }
    return [{ geometry: plant.build(), tinted: true }];
  }

  function capPlant() {
    const plant = new Builder();
    for (const [x, z, tall, r] of [[0, 0, 1.45, 0.62], [-0.5, 0.2, 0.95, 0.42], [0.52, 0.1, 0.75, 0.38], [0.15, 0.45, 0.45, 0.28]]) {
      plant.add(new THREE.CylinderGeometry(r * 0.2, r * 0.32, tall, 5), '#a9b5ad', at(x, tall / 2 - 0.85, z));
      plant.add(new THREE.ConeGeometry(r, r * 0.75, 8), '#ffffff', at(x, tall - 0.85 + r * 0.25, z));
      plant.add(new THREE.CylinderGeometry(r * 0.95, r * 0.4, r * 0.2, 8), '#8d9a92', at(x, tall - 0.85 - r * 0.2, z));
    }
    return [{ geometry: plant.build(), tinted: true }];
  }

  // One joint of a reed, a unit long
  const reed = () => [{ geometry: new Builder().add(new THREE.CylinderGeometry(0.88, 1, 1.06, 5), '#ffffff').build(), tinted: true }];

  // Worm: faces +x
  function wormHead() {
    const head = new Builder();
    head.add(new THREE.IcosahedronGeometry(1, 1), '#ffffff', o => { o.scale.set(1.1, 0.85, 0.9); });
    for (const side of [-1, 1]) {
      head.add(new THREE.ConeGeometry(0.2, 0.95, 4), '#6b746f', o => {
        o.position.set(1.15, -0.15, side * 0.36);
        o.rotation.set(side * 0.3, 0, -Math.PI / 2);
      });
      head.add(new THREE.ConeGeometry(0.12, 0.8, 4), '#c4ccc8', o => {
        o.position.set(0.1, 0.95, side * 0.35);
        o.rotation.set(side * 0.35, 0, 0.3);
      });
    }
    const look = new Builder();
    for (const side of [-1, 1]) {
      look.add(new THREE.SphereGeometry(0.24, 8, 6), '#ffffff', at(0.55, 0.32, side * 0.66));
      look.add(new THREE.SphereGeometry(0.13, 6, 5), '#10142e', at(0.68, 0.34, side * 0.8));
    }
    return [{ geometry: head.build(), tinted: true }, { geometry: look.build(), glow: true }];
  }

  function wormBody() {
    const body = new Builder();
    body.add(new THREE.IcosahedronGeometry(1, 1), '#e2e8e5', o => { o.scale.set(0.95, 0.8, 0.85); });
    body.add(new THREE.ConeGeometry(0.22, 0.7, 4), '#8f9a94', at(0, 0.95, 0));
    for (const side of [-1, 1]) {
      body.add(new THREE.ConeGeometry(0.1, 0.9, 4), '#7c8781', o => {
        o.position.set(0, -0.35, side * 0.9);
        o.rotation.x = side * 2.1;
      });
    }
    return [{ geometry: body.build(), tinted: true }];
  }

  // --- Moon base and equipment ---
  // Landing pad in world units, with its top at y = 0. Buildings stand behind the plane of play,
  // so ships can land anywhere along it
  function base() {
    const pad = new Builder();
    const flatten = o => { o.scale.z = 0.62; };
    pad.add(new THREE.CylinderGeometry(50, 50, 4, 12), '#a9b5ec', o => { flatten(o); o.position.y = -2; });
    pad.add(new THREE.CylinderGeometry(49, 38, 13, 12), '#6f78d8', o => { flatten(o); o.position.y = -10.5; });
    pad.add(new THREE.CylinderGeometry(20, 20, 0.8, 12), '#ff9a55', o => { flatten(o); o.position.y = 0.2; });
    pad.add(new THREE.CylinderGeometry(15, 15, 0.9, 12), '#b9c4f2', o => { flatten(o); o.position.y = 0.4; });
    for (const x of [-32, -11, 11, 32]) pad.add(new THREE.CylinderGeometry(2, 3, 34, 5), '#4a529c', at(x, -32, 0));
    pad.add(new THREE.SphereGeometry(16, 9, 5, 0, TAU, 0, Math.PI / 2), '#9db8ff', at(-24, 0, -24));
    pad.add(new THREE.CylinderGeometry(7, 8, 14, 7), '#aab4ee', at(6, 7, -26));
    pad.add(new THREE.CylinderGeometry(2.4, 4.5, 30, 6), '#aab4ee', at(45, 15, -4));

    const dish = new Builder();
    for (const [size, color, side] of [[13, '#eef1ff', 1], [12.4, '#b4c0ee', -1]]) { // Back, then the hollow front
      dish.add(new THREE.SphereGeometry(size, 9, 4, 0, TAU, 0, 1.05), color, o => {
        o.rotation.x = -Math.PI / 2 - 0.35;
        o.position.set(0, 10, 9);
        o.scale.x = side; // Mirrored, which makes it face inwards
      });
    }
    dish.add(new THREE.ConeGeometry(1.4, 9, 4), '#ff9a55', o => { o.rotation.x = 1.2; o.position.set(0, 5, 0); });

    const lights = new Builder();
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      lights.add(new THREE.SphereGeometry(1.7, 6, 5), '#ffffff', at(Math.cos(a) * 49, -4.5, Math.sin(a) * 31));
    }
    lights.add(new THREE.SphereGeometry(3, 6, 5), '#ffffff', at(-24, 6, -9));
    return [
      { geometry: pad.build() },
      { geometry: dish.build(), pose: (o, e) => { o.position.set(45, 30, -4); o.rotation.y = e.radarAngle || 0; } },
      { geometry: lights.build(), glow: true, color: e => (e.health < e.maxHealth * 0.5 ? '#ff5a4a' : '#8fe9ff') }
    ];
  }

  function pod() {
    const shell = new Builder();
    shell.add(new THREE.IcosahedronGeometry(0.86, 1), '#ff3b30');
    shell.add(new THREE.CylinderGeometry(0.9, 0.9, 0.26, 10), '#ffe9e0');
    return [
      { geometry: shell.build(), pose: (o, e, t) => o.rotation.set(0.3, t, 0) },
      {
        geometry: new Builder().add(new THREE.TorusGeometry(1.2, 0.06, 4, 24), '#ff9a80').build(), glow: true,
        pose: (o, e, t) => o.rotation.set(1.25 + 0.2 * Math.sin(t), 0, 0)
      }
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
      { geometry: gun.build(), pose: (o, e) => { o.position.y = 0.15; o.rotation.z = -e.angle; } }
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
        geometry: new Builder().add(fuel, '#ff5a4a').build(), glow: true,
        pose: (o, e) => { o.position.set(-0.62, -0.7, 0); o.scale.y = Math.max(0.02, e.energyGenerated / 100); }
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
        color: e => (e.currentTarget ? '#ff5a4a' : e.state === 'bomb' ? '#4a8aff' : '#7fe6ff')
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
    const limb = (shape, color, y, z, swing) => ({
      geometry: new Builder().add(shape, color).build(), tinted: true,
      pose: (o, e) => { o.position.set(0, y, z); o.rotation.z = Math.sin(e.pos.x * 0.18) * swing; }
    });
    return [
      { geometry: body.build(), tinted: true },
      { geometry: new Builder().add(new THREE.SphereGeometry(0.42, 8, 6), '#ffb84a', at(0.3, 1.02, 0)).build(), glow: true },
      limb(leg, '#c4ccdc', -0.28, 0.23, 0.6), limb(leg, '#c4ccdc', -0.28, -0.23, -0.6),
      limb(arm, '#dfe5f2', 0.42, 0.55, -0.5), limb(arm, '#dfe5f2', 0.42, -0.55, 0.5)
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
    return [
      { geometry: body.build() },
      {
        geometry: new Builder().add(flame, '#ffc14a').build(), glow: true,
        pose: (o, e) => o.scale.setScalar(e.fuel > 0 && keyIsDown(UP_ARROW) ? 1 : 0.0001)
      }
    ];
  }

  // A four-legged walking gun platform. Its back is along +y and it faces +x
  function walker() {
    const body = new Builder(), leg = new Builder(), window = new Builder();
    body.add(new THREE.CylinderGeometry(0.42, 0.62, 0.42, 6), '#dfe6f8', o => { o.position.y = 0.42; o.scale.z = 0.8; });
    body.add(new THREE.CylinderGeometry(0.62, 0.38, 0.2, 6), '#8f9bc0', o => { o.position.y = 0.11; o.scale.z = 0.8; });
    body.add(new THREE.BoxGeometry(0.34, 0.14, 0.34), '#f0441f', at(-0.05, 0.7, 0));
    body.add(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), '#5d6a94', o => { o.position.set(0.62, 0.52, 0); o.rotation.z = -Math.PI / 2 + 0.1; });
    window.add(new THREE.IcosahedronGeometry(0.2, 1), '#7fe6ff', o => { o.position.set(0.4, 0.42, 0); o.scale.set(0.7, 0.8, 1.5); });
    leg.add(new THREE.BoxGeometry(0.15, 0.44, 0.13), '#9aa6cc', o => { o.position.set(0.1, -0.17, 0); o.rotation.z = 0.5; });
    leg.add(new THREE.BoxGeometry(0.11, 0.42, 0.1), '#6c789f', o => { o.position.set(0.12, -0.5, 0); o.rotation.z = -0.35; });
    leg.add(new THREE.BoxGeometry(0.34, 0.08, 0.24), '#4a5580', at(0.07, -0.7, 0));
    const steps = [[-0.32, 0.3, 0], [0.32, 0.3, Math.PI], [0.32, -0.3, Math.PI / 2], [-0.32, -0.3, Math.PI * 1.5]];
    const legs = leg.build();
    return [
      { geometry: body.build() },
      { geometry: window.build(), glow: true },
      ...steps.map(([x, z, offset]) => ({
        geometry: legs,
        pose: (o, e) => {
          const phase = e.legPhase - offset;
          o.position.set(x, 0.08 + 0.12 * Math.max(0, Math.sin(phase)), z);
          o.rotation.z = -0.4 * Math.cos(phase);
        }
      }))
    ];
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
      { geometry: eyes([[0, 0.02, 0.5, 0.17]]), glow: true, color: () => '#7fe6ff' }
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
  const puff = () => [{ geometry: new Builder().add(new THREE.IcosahedronGeometry(1, 0), '#ffffff').build(), tinted: true }];

  // --- Weather ---
  const bar = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(1, 1, 1), '#ffffff').build(), glow: true, tinted: true }];
  const flake = () => [{ geometry: new Builder().add(new THREE.OctahedronGeometry(1, 0), '#ffffff').build(), glow: true, tinted: true }];
  const sliver = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(2.2, 0.9, 0.3), '#ffffff').build(), glow: true, tinted: true }];
  const chip = () => [{ geometry: new Builder().add(new THREE.BoxGeometry(15, 11, 1.5), '#ffffff').build(), glow: true, tinted: true }];

  // Pushes the corners of a shape in and out. Corners that share a position move together
  function roughen(shape, least, extra) {
    const p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const bulge = least + extra * hash(Math.round(p.getX(i) * 50) + Math.round(p.getY(i) * 50) * 3 + Math.round(p.getZ(i) * 50) * 7);
      p.setXYZ(i, p.getX(i) * bulge, p.getY(i) * bulge, p.getZ(i) * bulge);
    }
    return shape;
  }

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
    for (let i = 0; i < 8; i++) ring.add(new THREE.TorusGeometry(1, 0.018, 3, 4, TAU / 8 * 0.45), '#8f6cff', o => { o.rotation.z = i * TAU / 8; });
    return [
      {
        geometry: new Builder().add(new THREE.TetrahedronGeometry(0.21, 0), '#7ff6ff').add(new THREE.TetrahedronGeometry(0.21, 0), '#e2fdff', o => { o.rotation.z = Math.PI / 2; }).build(),
        glow: true, pose: (o, e) => o.rotation.set(e.rotation, e.rotation * 0.7, 0)
      },
      { geometry: ring.build(), glow: true, pose: (o, e, t) => { o.rotation.z = t * 0.5; } }
    ];
  }

  function vortex() {
    const hoop = (radius, color) => new Builder().add(new THREE.TorusGeometry(radius, 0.06, 4, 18), color).build();
    return [
      { geometry: new Builder().add(new THREE.IcosahedronGeometry(0.5, 0), '#1c0838').build(), glow: true, pose: (o, e, t) => o.rotation.set(t, t * 2, 0) },
      { geometry: hoop(0.85, '#f08cff'), glow: true, pose: (o, e, t) => o.rotation.set(1.1, t * 2.1, 0) },
      { geometry: hoop(1.2, '#9a6cff'), glow: true, pose: (o, e, t) => o.rotation.set(t * 1.3, 0.8, 0) },
      { geometry: hoop(1.6, '#6ad8ff'), glow: true, pose: (o, e, t) => o.rotation.set(0.5, -t, t * 0.6) }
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
      canopy.add(gore(i, 1), i % 2 ? '#f0441f' : '#f4f7ff');
      canopy.add(gore(i, 0.97), i % 2 ? '#8d93b8' : '#8c2a20', o => { o.scale.x = -1; }); // Mirrored, which makes it face inwards
      const a = i * WIDE, rim = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), ship = new THREE.Vector3(0, -1, 0);
      const cord = new THREE.CylinderGeometry(0.018, 0.018, rim.distanceTo(ship), 3);
      cords.add(cord, '#dfe5f5', o => {
        o.position.copy(rim).add(ship).multiplyScalar(0.5);
        o.quaternion.setFromUnitVectors(up, rim.clone().sub(ship).normalize());
      });
    }
    canopy.add(new THREE.CylinderGeometry(0.1, 0.14, 0.06, GORES), '#ffc14a', at(0, 0.66, 0));
    const size = craft => craft.parachuteSize * 0.62, drop = craft => craft.size * 2.5;
    return [
      {
        geometry: canopy.build(),
        pose: (o, e) => {
          const full = Effects3D.fullness();
          o.position.y = drop(e);
          o.scale.set(size(e) * full, size(e) * (1.35 - 0.35 * full), size(e) * full);
        }
      },
      {
        geometry: cords.build(),
        pose: (o, e) => {
          o.position.y = drop(e);
          o.scale.set(size(e) * Effects3D.fullness(), drop(e), size(e) * Effects3D.fullness());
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
      heart.add(new THREE.IcosahedronGeometry(0.13, 0), i % 2 ? '#7a6cff' : '#7ff0ff', at(Math.cos(a + 0.2) * 0.74, y + 0.2, Math.sin(a + 0.2) * 0.74));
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
        drop.add(shape, '#2f8cff', o => { o.rotation.y = turn * TAU / 4; });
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
    Builder, at,
    bar, flake, sliver, chip, meteor, diamond, rift, vortex, shield, idol, crate, relic, arrow, pad, earth, moon,
    parachute, cage, cord, pointer,
    alien, hunter, zapper, destroyer, nest, fortress, bulbPlant, leafPlant, capPlant, reed, wormHead, wormBody,
    base, pod, turret, rig, wingman, astronaut, walker, bullet, bomb, balloon, missile, drone, fireball, shard, puff
  };
})();
