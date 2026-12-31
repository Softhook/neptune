// Low-poly enemy models for scene3d.js.
//
// Every enemy of one kind shares the same geometry and is drawn in a single call, however many
// there are. A model is a list of parts; each part has:
//   geometry  merged triangles with vertex colours, in units of the enemy's radius
//   glow      true for unlit parts, such as eyes
//   tinted    true if the part takes the enemy's own colour
//   pose      optional (object3D, enemy, time) => void, for parts that move on their own
//   color     optional (enemy) => '#rrggbb', to recolour a part according to the enemy's state
// Tentacles sway in the vertex shader, driven by the `sway` attribute.
const EnemyModels = (() => {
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

  return { alien, hunter, zapper, destroyer };
})();
