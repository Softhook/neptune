// The landscape for the free-flight prototype: a square of ground that wraps round in both
// directions, so there are no edges. Positions can be any number. `near` finds the copy of a
// position closest to somewhere else.
const Land = (() => {
  const COUNT = 160;          // Grid points along each side. Even, so the facets match where it wraps
  const CELL = 60;
  const SIZE = COUNT * CELL;
  const CHUNK = 16;           // Cells along each side of one mesh
  const CHUNKS = COUNT / CHUNK;
  const LOWEST = -160;
  const BEND = 3e-5;          // How sharply the ground curves away, which makes it feel like a small planet

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 269.5 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const ring = (v, size) => ((v % size) + size) % size;
  const near = (v, middle) => v - SIZE * Math.round((v - middle) / SIZE);
  const apart = (a, b) => near(a - b, 0);

  // --- Shape ---
  const heights = new Float32Array(COUNT * COUNT);
  const at = (i, j) => heights[ring(j, COUNT) * COUNT + ring(i, COUNT)];

  // Smooth noise with `hills` bumps along each side. It repeats, so opposite edges meet
  function noise(u, v, hills, seed) {
    const x = u * hills, y = v * hills, i = Math.floor(x), j = Math.floor(y);
    const a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
    const h = (p, q) => hash(ring(p, hills) + seed * 17.3, ring(q, hills) + seed * 5.1);
    return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b);
  }

  function shape(seed) {
    for (let j = 0; j < COUNT; j++) {
      for (let i = 0; i < COUNT; i++) {
        const u = i / COUNT, v = j / COUNT;
        const rolling = (noise(u, v, 7, seed) + noise(u, v, 15, seed + 1) * 0.5 + noise(u, v, 32, seed + 2) * 0.25) / 1.75;
        const range = smooth(0.48, 0.74, noise(u, v, 5, seed + 3));
        const ridge = 1 - Math.abs(noise(u, v, 13, seed + 4) * 2 - 1);
        let height = rolling * 420 - 165 + range * ridge * ridge * 620 + (hash(i + seed, j) - 0.5) * 26;
        if (noise(u, v, 9, seed + 5) > 0.7 && hash(i, j + seed) > 0.74) height += 130 + hash(j, i) * 210; // Fields of spikes
        heights[j * COUNT + i] = Math.max(0, height); // The lowest ground is flat, frozen lake
      }
    }
  }

  // Exactly the height of the facet drawn there
  function height(x, z) {
    const u = x / CELL, v = z / CELL, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    if (ring(i + j, 2) === 0) return s >= t ? a + (b - a) * s + (d - b) * t : a + (c - a) * t + (d - c) * s;
    return s + t <= 1 ? a + (b - a) * s + (c - a) * t : d + (c - d) * (1 - s) + (b - d) * (1 - t);
  }

  function normal(x, z, reach = 20) {
    return new THREE.Vector3(height(x - reach, z) - height(x + reach, z), reach * 2, height(x, z - reach) - height(x, z + reach)).normalize();
  }

  // A gentle place to put something, at least `gap` from everything in `avoid`
  function findSpot(avoid, gap, random) {
    let best, bestScore = Infinity;
    for (let n = 0; n < 400; n++) {
      const x = random() * SIZE, z = random() * SIZE;
      const room = Math.min(Infinity, ...avoid.map(o => Math.hypot(apart(o.x, x), apart(o.z, z))));
      const score = (1 - normal(x, z, 90).y) * 10 + Math.max(0, gap - room) / 200;
      if (score < bestScore) { bestScore = score; best = { x, z }; }
      if (score < 0.05) break;
    }
    return best;
  }

  // Calls change(height, distance) for every grid point within reach, and redraws what changed
  function reshape(x, z, reach, change) {
    const touched = new Set();
    for (let j = Math.ceil((z - reach) / CELL); j <= (z + reach) / CELL; j++) {
      for (let i = Math.ceil((x - reach) / CELL); i <= (x + reach) / CELL; i++) {
        const away = Math.hypot(i * CELL - x, j * CELL - z);
        if (away > reach) continue;
        const index = ring(j, COUNT) * COUNT + ring(i, COUNT);
        heights[index] = Math.max(LOWEST, change(heights[index], away));
        for (const [di, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { // All four cells that share this point
          touched.add(Math.floor(ring(j + dj, COUNT) / CHUNK) * CHUNKS + Math.floor(ring(i + di, COUNT) / CHUNK));
        }
      }
    }
    for (const index of touched) if (chunks[index]) fillChunk(chunks[index]);
    for (const item of scenery) {
      if (Math.hypot(apart(item.x, x), apart(item.z, z)) < reach + CELL) item.y = height(item.x, item.z);
    }
  }

  const crater = (x, z, reach, depth) => reshape(x, z, reach, (h, away) => h - depth * (1 - (away / reach) ** 2));
  const flatten = (x, z, reach) => {
    const level = height(x, z);
    reshape(x, z, reach, (h, away) => mix(level, h, smooth(0.55, 1, away / reach)));
  };

  // --- Drawing ---
  // Curves everything downwards with distance. Shadows and collisions use the flat positions
  const bendShader = `#include <project_vertex>
    vec3 up = viewMatrix[1].xyz;
    float rise = dot(mvPosition.xyz, up);
    mvPosition.xyz -= up * (dot(mvPosition.xyz, mvPosition.xyz) - rise * rise) * ${BEND};
    gl_Position = projectionMatrix * mvPosition;`;

  function bend(material, key = '', change = () => {}) {
    material.onBeforeCompile = shader => {
      change(shader);
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', bendShader);
    };
    material.customProgramCacheKey = () => 'bend' + key;
    return material;
  }

  const LOW = [26, 48, 140], MID = [52, 96, 205], ICE = [196, 230, 255], LAKE = [112, 176, 222], PIT = [20, 30, 84];
  const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

  function facetColor(a, b, c, upness, seed) {
    const y = (a + b + c) / 3;
    if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 0.01) return LAKE.map(v => v * (0.94 + seed * 0.08));
    if (y < -2) return blend(PIT, LOW, smooth(-120, 0, y));
    const ice = smooth(0.86, 0.99, upness) * 0.28 + smooth(330, 620, y) * 0.6;
    return blend(blend(LOW, MID, smooth(0, 320, y)), ICE, clamp(ice, 0, 0.85)).map(v => v * (0.9 + seed * 0.2));
  }

  const chunks = [];
  let group, scenery = [], sceneryMeshes = [];

  function fillChunk({ mesh, column, row }) {
    const { position: P, normal: N, color: C } = mesh.geometry.attributes;
    let n = 0;
    const facet = (p, q, r, seed) => { // Corners are [cell x, cell z, height], anticlockwise from above
      const ux = (q[0] - p[0]) * CELL, uy = q[2] - p[2], uz = (q[1] - p[1]) * CELL;
      const vx = (r[0] - p[0]) * CELL, vy = r[2] - p[2], vz = (r[1] - p[1]) * CELL;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz);
      const color = facetColor(p[2], q[2], r[2], ny / length, seed);
      for (const corner of [p, q, r]) {
        P.setXYZ(n, corner[0] * CELL, corner[2], corner[1] * CELL);
        N.setXYZ(n, nx / length, ny / length, nz / length);
        C.setXYZ(n++, color[0] / 255, color[1] / 255, color[2] / 255);
      }
    };
    for (let t = 0; t < CHUNK; t++) {
      for (let s = 0; s < CHUNK; s++) {
        const i = column * CHUNK + s, j = row * CHUNK + t;
        const a = [s, t, at(i, j)], b = [s + 1, t, at(i + 1, j)], c = [s, t + 1, at(i, j + 1)], d = [s + 1, t + 1, at(i + 1, j + 1)];
        if ((i + j) % 2 === 0) {
          facet(a, d, b, hash(i, j));
          facet(a, c, d, hash(i, j + 500));
        } else {
          facet(a, c, b, hash(i, j));
          facet(b, c, d, hash(i, j + 500));
        }
      }
    }
    for (const attribute of [P, N, C]) attribute.needsUpdate = true;
  }

  function build(scene, seed = 1) {
    shape(seed);
    group = new THREE.Group();
    scene.add(group);
    const material = bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
    const width = CHUNK * CELL;
    for (let row = 0; row < CHUNKS; row++) {
      for (let column = 0; column < CHUNKS; column++) {
        const geometry = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'color']) {
          geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(CHUNK * CHUNK * 18), 3));
        }
        // Roomy enough for any height, and for the curve of the land
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(width / 2, 100, width / 2), width * 0.72 + 600);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        const chunk = { mesh, column, row };
        fillChunk(chunk);
        chunks.push(chunk);
        group.add(mesh);
      }
    }
    buildScenery(scene, seed);
  }

  // Ice crystals and boulders. They only decorate, but help you judge speed and distance
  function buildScenery(scene, seed) {
    const crystals = new Models3D.Builder(), rocks = new Models3D.Builder();
    [[0, 0, 0, 1], [0.35, 0.1, -0.35, 0.7], [-0.3, 0.2, 0.3, 0.75], [0.1, -0.35, 0.5, 0.5]].forEach(([x, z, lean, size]) => {
      crystals.add(new THREE.ConeGeometry(0.2 * size, 2 * size, 5), size > 0.72 ? '#9fd0f2' : '#7fb8ea', o => {
        o.position.set(x, 0.8 * size, z);
        o.rotation.set(-z, 0, -lean);
      });
    });
    rocks.add(new THREE.IcosahedronGeometry(1, 0), '#3a5fc0', o => o.scale.set(1, 0.7, 1.2));
    for (const [builder, count, kind, glow] of [[crystals, 420, 0, 0.3], [rocks, 380, 1, 0.05]]) {
      const material = bend(new THREE.MeshStandardMaterial({
        vertexColors: true, flatShading: true, roughness: 0.5, emissive: '#3f86c8', emissiveIntensity: glow
      }));
      const mesh = new THREE.InstancedMesh(builder.build(), material, count), items = [];
      const pose = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const clump = Math.floor(i / 6) + kind * 1000;
        const x = ring(hash(clump, seed) * SIZE + (hash(i, 3 + kind) - 0.5) * 420, SIZE);
        const z = ring(hash(clump, seed + 9) * SIZE + (hash(i, 7 + kind) - 0.5) * 420, SIZE);
        const size = kind ? 6 + hash(i, 11) * 22 : 24 + hash(i, 13) * 44;
        pose.rotation.set((hash(i, 17) - 0.5) * 0.5, hash(i, 19) * 6.3, (hash(i, 23) - 0.5) * 0.5);
        pose.scale.setScalar(size);
        pose.updateMatrix();
        items.push({ x, z, y: height(x, z), matrix: pose.matrix.clone() });
      }
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      scenery.push(...items);
      sceneryMeshes.push({ mesh, items });
    }
  }

  // Moves every piece to the copy nearest the camera
  function follow(x, z) {
    const width = CHUNK * CELL;
    for (const { mesh, column, row } of chunks) {
      mesh.position.set(near((column + 0.5) * width, x) - width / 2, 0, near((row + 0.5) * width, z) - width / 2);
    }
    for (const { mesh, items } of sceneryMeshes) {
      items.forEach((item, i) => mesh.setMatrixAt(i, item.matrix.setPosition(near(item.x, x), item.y, near(item.z, z))));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function clearScenery(x, z, reach) {
    for (const list of sceneryMeshes) {
      list.items = list.items.filter(item => Math.hypot(apart(item.x, x), apart(item.z, z)) > reach);
      list.mesh.count = list.items.length;
    }
    scenery = sceneryMeshes.flatMap(list => list.items);
  }

  return { SIZE, BEND, build, follow, height, normal, near, apart, findSpot, crater, flatten, clearScenery, bend, clamp, mix, smooth, hash };
})();
