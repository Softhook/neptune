// The Alien Queen and King in 3D.
//
// In the game a boss is a ring of springy points (`corners`). The body here is stretched over that
// ring every frame, so it squashes on the ground just as the simulation says, and its edge stays
// where the hit area is. Eyes, horns and so on ride on the surface of the body.
//
// Positions on a body are given as (u, v): (0, 0) is the middle facing the player, u runs to the
// right, v runs up, and a distance of 1 is the outer edge.
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Bosses3D = (() => {
  const { clamp, mix, mixColor, hash, dull } = Maths3D;
  const { Builder, roughen } = Models3D;
  const TAU = Math.PI * 2;
  const rgb = c => c.levels.slice(0, 3);

  const FACETS = 11;              // How finely the body is divided into triangles
  const DEPTH = 0.62;             // Thickness compared with the radius

  let scene, makeMaterial;

  // A mesh that takes a colour each frame. It is instanced so that it can share the swarms' material
  function addPart(group, geometry, { glow = false, size = 1, veins = false } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, makeMaterial(glow, { size, veins, wet: true }), 1);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    mesh.castShadow = !glow;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  function paint(mesh, [r, g, b]) {
    mesh.setColorAt(0, new THREE.Color(r / 255, g / 255, b / 255));
    mesh.instanceColor.needsUpdate = true;
  }

  // --- The soft body ---
  class SoftBody {
    constructor(group) {
      const ball = new THREE.IcosahedronGeometry(1, FACETS); // Three separate corners for every triangle
      this.directions = ball.attributes.position.array;
      this.bumps = new Float32Array(this.directions.length / 3);
      this.folds = new Float32Array(this.bumps.length); // Lumps and wrinkles towards the player, which leave the edge alone
      this.angles = this.bumps.map((_, i) => Math.atan2(this.directions[i * 3 + 1], this.directions[i * 3]));
      const colors = new Float32Array(this.directions.length);
      for (let i = 0; i < this.bumps.length; i++) { // Corners that touch get the same bump
        const [x, y, z] = [0, 1, 2].map(k => Math.round(this.directions[i * 3 + k] * 50));
        this.bumps[i] = 0.98 + 0.05 * hash(x + y * 3 + z * 7);
        const [a, b] = [x / 50, y / 50], sag = Math.sin(a * 9 + Math.sin(b * 7) * 1.6) * Math.cos(b * 8 - a * 3);
        this.folds[i] = 0.96 + 0.06 * sag + 0.05 * hash(x * 5 + y + z * 3);
        if (i % 3 === 0) colors.fill((0.6 + 0.3 * hash(i)) * (0.86 + 0.28 * sag), i * 3, i * 3 + 9);
      }
      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.directions.length), 3));
      this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.directions.length), 3));
      this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      this.radii = new Float32Array(72);
      this.mesh = addPart(group, this.geometry, { size: 150, veins: true }); // In world units, unlike everything riding on it
    }

    // How far the edge is from the middle in a given direction (radians, anticlockwise)
    radiusAt(angle) {
      const n = this.radii.length, p = ((angle / TAU) % 1 + 1) % 1 * n, i = Math.floor(p);
      return mix(this.radii[i % n], this.radii[(i + 1) % n], p - i);
    }

    measure(boss) {
      const points = boss.corners.map(corner => {
        const x = corner.pos.x - boss.pos.x, y = boss.pos.y - corner.pos.y;
        return { angle: (Math.atan2(y, x) + TAU) % TAU, r: Math.hypot(x, y) };
      }).sort((a, b) => a.angle - b.angle);
      const n = this.radii.length, last = points.length - 1;
      let next = 0;
      for (let i = 0; i < n; i++) {
        const angle = i / n * TAU;
        while (next <= last && points[next].angle < angle) next++;
        const a = points[next === 0 ? last : next - 1], b = points[next > last ? 0 : next];
        const gap = (b.angle - a.angle + TAU) % TAU || 1;
        this.radii[i] = mix(a.r, b.r, clamp(((angle - a.angle + TAU) % TAU) / gap, 0, 1));
      }
    }

    // The surface at (u, v), relative to the middle of the body
    point(u, v, lift = 1) {
      const reach = Math.min(1, Math.hypot(u, v)), r = this.radiusAt(Math.atan2(v, u));
      return new THREE.Vector3(u * r, v * r, this.depth * Math.sqrt(1 - reach * reach)).multiplyScalar(lift);
    }

    update(boss, time) {
      this.measure(boss);
      this.depth = boss.size / 2 * DEPTH * (1 + 0.04 * Math.sin(time * 2)); // Breathes towards the player only
      const { directions, bumps, folds, angles } = this, positions = this.geometry.attributes.position;
      for (let i = 0; i < bumps.length; i++) {
        const x = directions[i * 3], y = directions[i * 3 + 1], r = this.radiusAt(angles[i]) * bumps[i];
        positions.setXYZ(i, x * r, y * r, directions[i * 3 + 2] * this.depth * folds[i]);
      }
      positions.needsUpdate = true;
    }
  }

  // Sits an object on the body, with its y axis pointing away from the surface
  function rideOut(object, body, u, v, sink = 1) {
    object.position.copy(body.point(u, v, sink));
    const out = new THREE.Vector3(u, v, Math.sqrt(Math.max(0, 1 - u * u - v * v)) * 0.8).normalize();
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
  }

  // --- Shared parts ---
  function eyeball(group, irisColor) {
    const eye = new THREE.Group();
    addPart(eye, new Builder().add(new THREE.IcosahedronGeometry(1, 2), '#b9a77c').build());
    eye.look = new THREE.Group();
    eye.iris = addPart(eye.look, new Builder().add(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 9), '#ffffff', o => {
      o.position.z = 0.96;
      o.rotation.x = Math.PI / 2;
    }).build(), { glow: true });
    eye.pupil = addPart(eye.look, new Builder().add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 4), '#080605', o => { // A slit
      o.position.z = 1.02;
      o.rotation.x = Math.PI / 2;
      o.scale.x = 0.26;
    }).build(), { glow: true });
    paint(eye.iris, irisColor);
    eye.add(eye.look);
    group.add(eye);
    return eye;
  }

  function watch(eye, gaze) {
    eye.look.rotation.set(-gaze.v * 0.75, gaze.u * 0.85, 0);
  }

  // A horn made of straight pieces, bending as it goes. It starts at the origin and grows along +y
  function horn(length, width, bend, color, tip) {
    const builder = new Builder(), pieces = 5;
    let x = 0, y = 0, angle = 0;
    for (let i = 0; i < pieces; i++) {
      const long = length / pieces, a = angle, px = x, py = y;
      const wide = k => width * (1 - k / pieces) + 0.004;
      builder.add(new THREE.CylinderGeometry(wide(i + 1), wide(i), long * 1.12, 6), i > pieces - 3 ? tip : color, o => {
        o.position.set(px - Math.sin(a) * long / 2, py + Math.cos(a) * long / 2, 0);
        o.rotation.z = a;
      });
      x -= Math.sin(a) * long;
      y += Math.cos(a) * long;
      angle += bend / pieces;
    }
    return builder.build();
  }

  // Like a horn, but thin and waving about
  function feeler(length, bend, seed, color) {
    const builder = new Builder(), pieces = 7, long = length / pieces;
    let x = 0, y = 0, angle = 0;
    for (let i = 0; i < pieces; i++) {
      const a = angle, px = x, py = y, wide = k => 0.05 * (1 - k / pieces) + 0.008;
      const wave = (vx, vy) => { const reach = 0.16 * Math.hypot(vx, vy); return [reach * 0.5, reach, reach * 0.6, seed * 1.7]; };
      builder.add(new THREE.CylinderGeometry(wide(i + 1), wide(i), long * 1.15, 5), color, o => {
        o.position.set(px - Math.sin(a) * long / 2, py + Math.cos(a) * long / 2, 0);
        o.rotation.z = a;
      }, wave);
      x -= Math.sin(a) * long;
      y += Math.cos(a) * long;
      angle += bend / pieces;
    }
    return builder.build();
  }

  const SICKLY = [158, 132, 48];

  // --- The Queen: a brood mother covered in eggs, with one great eye ---
  function buildQueen() {
    const group = new THREE.Group(), body = new SoftBody(group), riders = [];
    const ride = (geometry, u, v, options = {}) => {
      const mesh = addPart(group, geometry, { glow: options.glow });
      riders.push({ mesh, u, v, sink: 0.97, ...options });
      return mesh;
    };

    for (let i = 0; i < 9; i++) { // Crown of horns
      const angle = mix(0.16, 0.84, i / 8) * Math.PI, middle = 1 - Math.abs(i - 4) / 4;
      ride(horn(0.24 + middle * 0.2, 0.065, (4 - i) * 0.12, '#6b5a4e', '#a8997a'), Math.cos(angle) * 0.93, Math.sin(angle) * 0.93, { sink: 0.96 });
    }
    for (let i = 0; i < 26; i++) { // Eggs, thickest around the bottom
      const angle = Math.PI * (1.02 + 0.96 * hash(i * 3 + 1)), out = 0.5 + 0.42 * hash(i * 5 + 2), size = 0.06 + 0.075 * hash(i + 11);
      const egg = new Builder().add(roughen(new THREE.IcosahedronGeometry(1, 1), 0.82, 0.3), i % 3 ? '#9a8a4c' : '#6f6a3a', o => o.scale.set(0.85, 1.15, 0.85)).build();
      ride(egg, Math.cos(angle) * out, Math.sin(angle) * out, { size, beat: i });
    }
    for (let i = 0; i < 12; i++) { // Feelers from the lower sides
      const side = i % 2 ? 1 : -1, angle = -0.12 - Math.floor(i / 2) * 0.13;
      ride(feeler(0.55 + hash(i) * 0.3, -side * (1.3 + hash(i + 5)), i, i % 4 < 2 ? '#6e4650' : '#46303e'), side * Math.cos(angle) * 0.95, Math.sin(angle) * 0.95, { sink: 0.95 });
    }

    const mainEye = eyeball(group, SICKLY);
    const smallEyes = [[-0.5, 0.42], [0.5, 0.42], [-0.68, 0.12], [0.68, 0.12]].map(([u, v]) => ({ eye: eyeball(group, SICKLY), u, v }));
    const lids = [-1, 1].map(side => ({
      side, mesh: addPart(group, new Builder().add(new THREE.SphereGeometry(1.12, 9, 5, 0, TAU, 0, 1.15), '#ffffff', o => {
        if (side < 0) o.rotation.x = Math.PI;
      }).build())
    }));
    const jaws = [-1, 1].map(side => ({ side, mesh: addPart(group, horn(0.3, 0.07, -side * 1.3, '#8a7a5c', '#b8a884')) }));

    function update(queen, time, gaze, color) {
      body.update(queen, time);
      const R = queen.size / 2;
      paint(body.mesh, color);
      for (const { mesh, u, v, sink, size, beat } of riders) {
        rideOut(mesh, body, u, v, sink);
        mesh.scale.setScalar(R * (size ? size * (1 + 0.12 * Math.sin(time * 3 + beat)) : 1));
      }
      const u = gaze.u * 0.1, v = 0.1 + gaze.v * 0.08;
      mainEye.position.copy(body.point(u, v, 0.93));
      mainEye.scale.setScalar(R * 0.27);
      watch(mainEye, gaze);
      for (const small of smallEyes) {
        small.eye.position.copy(body.point(small.u + gaze.u * 0.04, small.v + gaze.v * 0.04, 0.97));
        small.eye.scale.setScalar(R * 0.085);
        watch(small.eye, gaze);
      }
      const angry = queen.currentBurstFrame > 0, blink = Math.sin(time * 0.9) > 0.985 ? 1 : 0;
      for (const { side, mesh } of lids) {
        mesh.position.copy(mainEye.position);
        mesh.scale.setScalar(R * 0.27);
        mesh.rotation.x = side * mix(angry ? -0.6 : -0.12, 0.55, blink);
        paint(mesh, color.map(c => c * 0.75));
      }
      for (const { side, mesh } of jaws) {
        mesh.position.copy(body.point(side * 0.17 + u, -0.36, 1));
        mesh.rotation.set(0.35, 0, Math.PI + side * (0.5 + (angry ? 0.5 : 0.12 * Math.sin(time * 4))));
        mesh.scale.setScalar(R);
      }
    }
    return { group, update };
  }

  // --- The King: a horned skull with too many eyes ---
  const KING_EYES = [[214, 160, 52], [214, 48, 28], [96, 176, 166]]; // By phase

  function buildKing() {
    const group = new THREE.Group(), body = new SoftBody(group), riders = [];
    const ride = (geometry, u, v, options = {}) => {
      const mesh = addPart(group, geometry, { glow: options.glow });
      riders.push({ mesh, u, v, sink: 0.97, ...options });
      return mesh;
    };

    for (let i = 0; i < 15; i++) { // His crown is his own skull, splitting into spires
      const angle = mix(0.16, 0.84, i / 14) * Math.PI + (hash(i) - 0.5) * 0.1, middle = 1 - Math.abs(i - 7) / 7;
      const tall = 0.12 + middle * 0.2 + hash(i * 3 + 2) * 0.24, out = i % 3 === 1 ? 0.74 : 0.93;
      ride(horn(tall, 0.05 + hash(i + 8) * 0.045, (7 - i) * 0.06 + (hash(i + 4) - 0.5) * 0.7, i % 3 ? '#4f463c' : '#332d29', i % 3 ? '#93866c' : '#6a5e4c'),
        Math.cos(angle) * out, Math.sin(angle) * out, { sink: 0.95 });
    }
    for (let i = 0; i < 9; i++) { // Sores, with fire under them
      const angle = mix(0.22, 0.8, i / 8) * Math.PI, out = 0.66 + 0.2 * hash(i + 31), size = 0.02 + 0.022 * hash(i + 5);
      const crack = new Builder().add(new THREE.OctahedronGeometry(1, 0), '#b5401a', o => { o.scale.set(size * 0.6, 0.012, size * 2.2); o.rotation.y = hash(i) * 3; });
      ride(crack.build(), Math.cos(angle) * out, Math.sin(angle) * out, { sink: 1.02, glow: true });
    }
    for (let i = 0; i < 22; i++) { // Armour plates down the sides
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), angle = 0.42 - row * 0.16;
      const out = row % 2 ? 0.72 : 0.93;
      ride(new Builder().add(new THREE.ConeGeometry(0.15, 0.13, 5), row % 2 ? '#38343a' : '#4c464a').build(),
        side * Math.cos(angle) * out, Math.sin(angle) * out);
    }
    for (const side of [-1, 1]) { // Great curved horns
      ride(horn(0.62, 0.12, side * 1.5, '#6e6350', '#a59778'), side * 0.93, 0.36, { sink: 0.93 });
    }

    const eyes = [[0.03, 0.29, 0.125], [-0.36, 0.17, 0.095], [0.34, 0.2, 0.08], [-0.2, 0.4, 0.05], [0.23, 0.42, 0.042], [-0.53, 0.05, 0.048], [0.5, 0.03, 0.06]].map(([u, v, size], i) => {
      const socket = new Builder();
      socket.add(roughen(new THREE.TorusGeometry(1.12, 0.5, 5, 9), 0.84, 0.3), i % 2 ? '#2b2622' : '#37302a', o => { o.position.z = 0.25; o.rotation.z = i; });
      socket.add(new THREE.IcosahedronGeometry(1.3, 1), '#0a0706', o => { o.scale.z = 0.3; });
      return { eye: eyeball(group, KING_EYES[0]), u, v, size, socket: addPart(group, socket.build()) };
    });

    const mouth = addPart(group, new Builder().add(roughen(new THREE.IcosahedronGeometry(1, 2), 0.84, 0.26), '#0e0606').build(), { glow: true });
    const rows = [1, -1].map(side => {
      const teeth = new Builder();
      for (let i = 0; i < 13; i++) { // The two rows are half a tooth apart, so that they cross
        const x = (i - 6 + side * 0.25) / 6.8, seed = i * 3 + side * 5 + 9, long = (0.2 + 0.3 * hash(seed)) * (1 - 0.45 * x * x);
        teeth.add(new THREE.ConeGeometry(0.035 + 0.03 * hash(seed + 1), long, 4), ['#9c8b64', '#75654a', '#584a38'][Math.floor(hash(seed + 2) * 3)], o => {
          o.position.set(x * 0.98, -side * (long / 2 - 0.04), 0.28 * Math.sqrt(1 - x * x) + side * 0.02);
          o.rotation.set(side > 0 ? Math.PI : 0, 0, (hash(seed + 3) - 0.5) * 0.35);
        });
      }
      return { side, mesh: addPart(group, teeth.build()) };
    });

    const orbit = Array.from({ length: 12 }, (_, i) => ({ // Shards of power circling him
      i, mesh: addPart(group, new Builder().add(new THREE.OctahedronGeometry(1, 0), '#ffffff', o => o.scale.set(0.6, 1.3, 0.6)).build(), { glow: true })
    }));

    function update(king, time, gaze, color) {
      body.update(king, time);
      const R = king.size / 2, firing = king.laserCurrentDuration > 0 && king.laserTarget;
      const roaring = king.currentBurstFrame > 0, glare = KING_EYES[king.phase - 1];
      paint(body.mesh, color);
      for (const { mesh, u, v, sink } of riders) {
        rideOut(mesh, body, u, v, sink);
        mesh.scale.setScalar(R);
      }
      eyes.forEach(({ eye, u, v, size, socket }, i) => {
        eye.position.copy(body.point(u + gaze.u * 0.06, v + gaze.v * 0.05, 0.97));
        eye.scale.setScalar(R * size);
        const charge = firing && i === 0;
        eye.iris.scale.setScalar(charge ? 1.35 + 0.15 * Math.sin(time * 40) : 1);
        paint(eye.iris, charge ? [255, 110, 70] : glare);
        watch(eye, gaze);
        rideOut(socket, body, u, v, 0.985);
        socket.rotateX(-Math.PI / 2); // Made to face along z
        socket.scale.setScalar(R * size);
      });
      const open = roaring ? 0.24 : 0.12 + 0.025 * Math.sin(time * 2.4);
      const middle = body.point(gaze.u * 0.05, -0.32, 0.95);
      mouth.position.copy(middle);
      mouth.scale.set(R * 0.56, R * open, R * 0.2);
      for (const { side, mesh } of rows) {
        mesh.position.copy(middle);
        mesh.position.y += side * R * open * 0.8;
        mesh.position.z += R * 0.06;
        mesh.scale.setScalar(R * 0.52);
      }
      for (const { i, mesh } of orbit) {
        const angle = i / orbit.length * TAU + time * (king.phase === 3 ? 1.6 : 0.5), far = R * (1.3 + 0.06 * Math.sin(time * 2 + i));
        mesh.position.set(Math.cos(angle) * far, Math.sin(angle) * far * 0.22 - R * 0.05 + Math.cos(angle) * R * 0.12, -Math.sin(angle) * far * 0.8);
        mesh.rotation.set(time * 2 + i, time + i, 0);
        mesh.scale.setScalar(R * 0.045);
        paint(mesh, glare.map(v => v * 0.7));
      }
    }
    return { group, update };
  }

  // --- Putting them in the world ---
  let queen, king;
  const looks = new Map(); // For looks only: smoothed gaze, and when each boss was last hurt

  function pose(model, boss, color, time) {
    const seen = Boolean(boss && boss.isAlive && boss.corners.length
      && boss.pos.x > cameraOffset - boss.size && boss.pos.x < cameraOffset + width + boss.size);
    model.group.visible = seen;
    if (!seen) {
      looks.delete(boss);
      return;
    }
    if (!looks.has(boss)) looks.set(boss, { u: 0, v: 0, health: boss.health, hurtAt: -100 });
    const look = looks.get(boss), target = thePlayer().pos;
    const dx = target.x - boss.pos.x, dy = boss.pos.y - target.y, far = Math.max(boss.size, Math.hypot(dx, dy));
    look.u += (dx / far - look.u) * 0.1;
    look.v += (dy / far - look.v) * 0.1;
    if (boss.health < look.health) look.hurtAt = gameFrame;
    look.health = boss.health;
    const hurt = clamp(1 - (gameFrame - look.hurtAt) / 10, 0, 1);
    model.group.position.set(boss.pos.x, VIEW_HEIGHT - boss.pos.y, 0);
    model.update(boss, time, look, mixColor(mixColor(color, [150, 126, 112], 0.25), [255, 255, 255], hurt * 0.8));
  }

  const alive = () => [alienQueen, alienKing].filter(boss => boss && boss.isAlive);
  const bar = (a, b, thick, color, z) => ({ pos: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, a, b, thick, rgb: color, z, seed: 1 });

  // The King's laser, from his middle eye to the target
  function laser() {
    if (!alienKing || !alienKing.isAlive || !(alienKing.laserCurrentDuration > 0)) return [];
    const target = alienKing.laserTarget;
    if (!target || !target.pos) return [];
    const eye = { x: alienKing.pos.x, y: alienKing.pos.y - alienKing.size * 0.15 }, pulse = 1 + 0.25 * Math.sin(gameFrame * 0.9);
    // Cut into pieces, so that at least the part on screen is always drawn
    const pieces = 8, spot = i => ({ x: mix(eye.x, target.pos.x, i / pieces), y: mix(eye.y, target.pos.y, i / pieces) });
    return Array.from({ length: pieces }, (_, i) => [
      bar(spot(i), spot(i + 1), 11 * pulse, [255, 40, 40], -8),
      bar(spot(i), spot(i + 1), 4 * pulse, [255, 236, 220], 3)
    ]).flat();
  }

  // The burst that pushes the player away: a ring that races out to its full reach
  function bursts() {
    const list = [];
    for (const boss of alive()) {
      if (!(boss.currentBurstFrame > 0)) continue;
      const age = 1 - boss.currentBurstFrame / boss.burstDefenseAnimationFrames, spread = 1 - (1 - age) ** 3;
      const reach = Math.max(boss.burstDefenseRadius, boss.size * 0.62), r = mix(boss.size * 0.45, reach, spread);
      const count = 56, spot = i => ({ x: boss.pos.x + Math.cos(i / count * TAU) * r, y: boss.pos.y + Math.sin(i / count * TAU) * r });
      for (let i = 0; i < count; i++) list.push(bar(spot(i), spot(i + 0.72), 1 + 9 * (1 - age), i % 2 ? [184, 66, 46] : [206, 142, 104], -20));
    }
    return list;
  }

  return {
    types: [laser, bursts].map(list => ({ // In the same form as the table in objects3d.js
      model: 'bar', list, place: Weather3D.placeBar, tint: item => item.rgb, front: true, shadow: false
    })),

    build(world, material) {
      scene = world;
      makeMaterial = material;
      queen = buildQueen();
      king = buildKing();
      for (const { group } of [queen, king]) {
        group.visible = false;
        scene.add(group);
      }
    },

    pose() {
      const time = gameFrame / 60;
      pose(queen, alienQueen, alienQueen ? rgb(alienQueen.getColor()) : [0, 0, 0], time);
      pose(king, alienKing, alienKing ? rgb(alienKing.currentColor) : [0, 0, 0], time);
    },

    // A soft glow in the sky around each boss, drawn before the hills
    drawGlow(ctx) {
      for (const boss of alive()) {
        const spot = screenSpot(boss.pos), [x, y, r] = [spot.x + cameraOffset, spot.y, boss.size / 2 * spot.scale], color = boss === alienKing ? dull(rgb(alienKing.currentColor), 0.5, 0.8) : [88, 104, 52];
        const glow = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.7);
        glow.addColorStop(0, `rgba(${color.join()},0.5)`);
        glow.addColorStop(1, `rgba(${color.join()},0)`);
        ctx.save();
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4);
        ctx.restore();
      }
    }
  };
})();
