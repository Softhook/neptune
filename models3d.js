// Low-poly models for everything in the world except the player's ship and the bosses.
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
    dish.add(new THREE.SphereGeometry(13, 9, 4, 0, TAU, 0, 1.05), '#eef1ff', o => {
      o.rotation.x = -Math.PI / 2 - 0.35;
      o.position.set(0, 10, 9);
    });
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

  return {
    alien, hunter, zapper, destroyer, nest, fortress, bulbPlant, leafPlant, capPlant, reed, wormHead, wormBody,
    base, pod, turret, rig, wingman, astronaut, bullet, bomb, balloon, missile, drone, fireball, shard, puff
  };
})();
