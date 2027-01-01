// Low-poly 2.5D renderer.
//
// The game still runs in 2D. This file draws the same state as 3D geometry, with all play on
// the plane z = 0. The camera looks straight ahead through a shifted lens, so anything at z = 0
// lands on exactly the same pixel as its 2D position. Objects that have not been converted yet
// can therefore be drawn by p5 on top and still line up.
//
// At key moments camera3d.js moves the camera in and round to one side. Then the two no longer line up,
// and whatever p5 draws on top has to ask spotOf() where things are.
//
// World coordinates: x is the same as in the game, y is flipped (VIEW_HEIGHT - pos.y), and
// z points towards the player.
//
// Rules: read game state, never change it, and never call p5's random() or noise(), which would
// alter the simulation. Without WebGL, `active` is false and the original 2D look is used.
const Scene3D = (() => {
  const LENS = 1570;          // Camera distance from the plane of play
  const EYE_HEIGHT = 650;     // Camera height. The horizon sits at this height on screen
  const HORIZON_Y = VIEW_HEIGHT - EYE_HEIGHT;
  const NEAR = 400;
  const FAR = 5200;
  const CLOSE_NEAR = 100;     // The same when the camera has moved in
  const CLOSE_FAR = 9000;

  const COL_STEP = 10;        // Matches TERRAIN_CACHE_RESOLUTION, so the mesh is the collision surface
  const SMOOTH_COLS = 9;      // Columns either side used to tell hills from spikes
  const ROWS = [66, 36, 12, 0, -12, -36, -66]; // z of each row of the ridge you can hit
  const SLOPE_COLS = 6;       // The slopes either side use one large facet for this many columns
  const SLOPES = [[460, 330, 215, 120, 36], [-36, -110, -200, -300]];
  const PLAY_ROW = ROWS.indexOf(0);

  const FRONT_LAYER = 1;      // Creatures and shots are drawn again in front of the hills and bosses, and the ship in front of those
  const SHIP_LAYER = 2;
  const SHIP_SCALE = 15;

  // Sky colours from top to horizon, for night, dawn, day and dusk
  const SKY = [
    [[10, 17, 31], [26, 46, 64], [72, 104, 112]],
    [[38, 46, 60], [104, 86, 78], [168, 138, 106]],
    [[46, 68, 80], [99, 122, 124], [168, 169, 146]],
    [[32, 26, 42], [98, 54, 54], [168, 102, 69]]
  ];
  const ROCK_LOW = [20, 30, 62];
  const ROCK_MID = [55, 78, 124];
  const ICE = [150, 168, 176];

  let ready = false;
  let enabled = true;
  let renderer, scene, camera, fog, sun, hemi, engineLight, blastLight, boltLight;
  let land = [], landWidth = 0; // Every piece of ground, and the world width it was built for
  let slopeMeshes = [], nearMesh, nearHeights = [], nearSmooth = [];
  let terrainDirty = true, repaint = false;
  let shipModel, earthModel, moonModel;
  let swarms = [];
  const swayTime = { value: 0 }, selfLight = { value: 0.4 }, rimLight = { value: null };

  const { clamp, mix, mixColor, smooth, hash, dull } = Maths3D;

  // Smooth noise that repeats after `period` whole steps of x, so it can go round the world
  const valueNoise = (x, y, period) => {
    const i = Math.floor(x), j = Math.floor(y);
    const u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
    const h = (a, b) => hash((a % period) * 1.7 + b * 57.3);
    return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
  };
  const css = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
  const toColor = c => new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255);

  // --- Time of day ---
  function skyColors() {
    const p = (dayNightCycle % 1) * 4;
    const i = Math.floor(p);
    return Weather3D.sky(SKY[i].map((c, k) => mixColor(c, SKY[(i + 1) % 4][k], p - i)));
  }
  const nightAmount = () => clamp(0.5 + 0.62 * Math.cos(dayNightCycle * TWO_PI), 0, 1);

  // --- Terrain ---
  function rockColor(y, upness, crest) {
    const base = mixColor(ROCK_LOW, ROCK_MID, smooth(20, 330, y));
    const ice = smooth(0.8, 0.97, upness) * 0.38 + smooth(330, 520, y) * 0.2 + crest * 0.34;
    return mixColor(base, ICE, clamp(ice, 0, 0.9));
  }

  // Alien growth colours the ground around each cluster of plants
  const STAIN_RADIUS = 125;
  let stains = [], stainKey = '';

  function updateStains() {
    const centers = AlienPlant.clusterCenters;
    const key = centers.map(c => `${Math.round(longitude(c.x))}:${c.color.levels.join()}`).join('|');
    if (key === stainKey) return;
    stainKey = key;
    stains = centers.map(c => ({ x: longitude(c.x), color: c.color.levels.slice(0, 3) }));
    terrainDirty = repaint = true;
  }

  function stained(color, x, z) {
    for (const stain of stains) {
      const d = Math.hypot(wrapDx(x - stain.x), z);
      if (d < STAIN_RADIUS) color = mixColor(color, dull(stain.color, 0.6, 0.72), 0.75 * smooth(STAIN_RADIUS, 30, d));
    }
    return color;
  }

  // Writes one flat-shaded triangle into position/normal/color arrays
  function writeTriangle(P, N, C, at, a, b, c, crest, shade = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const rock = rockColor((a[1] + b[1] + c[1]) / 3, ny, crest);
    const col = stained(rock, (a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3).map(v => v * shade);
    [a, b, c].forEach((p, k) => {
      const o = at + k * 3;
      P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2];
      N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
      C[o] = col[0] / 255; C[o + 1] = col[1] / 255; C[o + 2] = col[2] / 255;
    });
  }

  // Soot and run-off on the rock. The number of cells in a lap is a multiple of the noise's own size, so there is no seam
  function rockMaterial() {
    const material = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#000000' });
    const cells = size => (Math.max(1, Math.round(worldWidth / size / NOISE_SIZE)) * NOISE_SIZE / worldWidth).toFixed(8);
    material.onBeforeCompile = shader => {
      shader.uniforms.noiseMap = noiseMap;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 spot;\nvarying float steep;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nspot = position;\nsteep = smoothstep(0.15, 0.7, 1.0 - abs(normal.y));');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 spot;\nvarying float steep;\n${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float runs = lump(vec3(spot.x * ${cells(13)}, spot.y * 0.011, spot.z * 0.05));
          float patches = lump(vec3(spot.x * ${cells(110)}, spot.y * 0.012, spot.z * 0.009));
          diffuseColor.rgb *= mix(1.0, mix(0.62, 1.14, smoothstep(0.2, 0.75, runs)), steep) * mix(0.8, 1.1, patches);`);
    };
    material.customProgramCacheKey = () => `rock ${worldWidth}`;
    return material;
  }

  function makeMesh(floats) {
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(floats), 3));
    }
    const mesh = new THREE.Mesh(geometry, rockMaterial());
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  // The ground is built once, for x from 0 to worldWidth. Copies a lap to either side let it carry on
  // round the loop. `reach` is how far from the middle of the screen it can be seen
  function addLand(mesh, reach) {
    const copies = [mesh, mesh.clone(), mesh.clone()];
    scene.add(...copies);
    land.push({ copies, reach });
    return mesh;
  }

  function poseLand() {
    const middle = cameraOffset + width / 2, lap = Math.floor(middle / worldWidth);
    for (const { copies, reach } of land) {
      copies.forEach((copy, i) => {
        copy.position.x = (lap + i - 1) * worldWidth;
        copy.visible = Math.abs(copy.position.x + worldWidth / 2 - middle) < worldWidth / 2 + reach + (Camera3D.active ? 3000 : 0); // From one side you see further
      });
    }
  }

  // Starts the land again when the world changes size, as older saves have a smaller one
  function buildLand() {
    for (const { copies } of land) {
      scene.remove(...copies);
      copies[0].geometry.dispose();
      copies[0].material.dispose();
    }
    land = [];
    slopeMeshes = [];
    nearMesh = undefined;
    landWidth = worldWidth;
    terrainDirty = true;
    buildFarTerrain();
    buildCrystals();
  }

  const columnX = i => i * COL_STEP;
  const ring = (list, i) => list[((i % list.length) + list.length) % list.length];

  // Surface height at every column. The first column is also the one after the last
  const sampleHeights = () => Array.from({ length: Math.round(worldWidth / COL_STEP) },
    (_, i) => VIEW_HEIGHT - getSurfaceYAtX(columnX(i)));

  // The general lie of the land without its spikes: a local median, then an average
  function smoothHeights(h) {
    const median = h.map((_, i) => {
      const w = [];
      for (let k = -SMOOTH_COLS; k <= SMOOTH_COLS; k++) w.push(ring(h, i + k));
      return w.sort((a, b) => a - b)[SMOOTH_COLS];
    });
    return median.map((_, i) => {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += ring(median, i + k);
      return sum / 9;
    });
  }

  // On the play row this is exactly the collision surface. Away from it spikes taper off and
  // the ground falls, which keeps the ridge you can hit as a clear outline. Pits run straight
  // through, so their floor is never hidden behind their edges.
  function nearPoint(i, row) {
    const z = ROWS[row];
    const x = columnX(i), height = ring(nearHeights, i), level = ring(nearSmooth, i);
    if (row === PLAY_ROW) return [x, height, 0];
    const away = Math.abs(z);
    const offset = height - level;
    // Spikes are thin from front to back, so seen from an angle they don't cover the gaps beside them
    const spike = offset > 0 ? offset * Math.exp(-((away / 9) ** 2)) : offset;
    // The outer edge dives under the slopes, which hides the join
    const fall = away * 0.6 + (away > 60 ? 160 : 0);
    const rough = (hash((i % nearHeights.length) * 3.1 + row * 17.7) - 0.5) * Math.min(12, away * 0.3);
    return [x, level + spike - fall + rough, z];
  }

  // Large facets running down from the ridge, towards the camera and into the valley behind
  function slopePoint(col, rows, row) {
    const z = rows[row], away = Math.abs(z);
    const i = col * SLOPE_COLS, same = i % nearSmooth.length; // The last column matches the first
    const y = nearSmooth[same];
    let floor = Infinity; // Lowest ground nearby
    for (let k = -SLOPE_COLS; k <= SLOPE_COLS; k++) {
      floor = Math.min(floor, ring(nearHeights, i + k), ring(nearSmooth, i + k));
    }
    if (away < 60) return [columnX(i), floor - away * 0.6 - 8, z];
    const jitter = hash(same / SLOPE_COLS * 5.3 + z * 0.37) - 0.5;
    const rough = (hash(same / SLOPE_COLS * 3.1 + z * 0.71) - 0.5) * Math.min(80, away * 0.4);
    const slope = y - away * (z > 0 ? 0.8 : 0.9) + rough;
    // In front, never rise high enough to cover a pit in the ridge
    const limit = z > 0 && z < 250 ? floor - 8 : Infinity;
    return [columnX(i) + jitter * 44, Math.min(slope, limit), z + jitter * away * 0.2];
  }

  function updateSlopes() {
    const cols = nearSmooth.length / SLOPE_COLS;
    SLOPES.forEach((rows, side) => {
      let mesh = slopeMeshes[side];
      if (!mesh) {
        mesh = slopeMeshes[side] = makeMesh(cols * (rows.length - 1) * 18);
        mesh.castShadow = true;
        addLand(mesh, 2000);
      }
      fillGrid(mesh, cols, rows.length - 1, (i, j) => slopePoint(i, rows, j), side === 0 ? 0.7 : 1); // Darker in front, so the ridge stands out
    });
  }

  // Fills a mesh with a grid of flat-shaded facets, alternating the diagonal
  function fillGrid(mesh, cols, rows, point, shade = 1) {
    const { position: P, normal: N, color: C } = mesh.geometry.attributes;
    let at = 0;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = point(i, j), b = point(i + 1, j), c = point(i, j + 1), d = point(i + 1, j + 1);
        const flip = (i + j) % 2;
        writeTriangle(P.array, N.array, C.array, at, a, b, flip ? c : d, 0, shade);
        writeTriangle(P.array, N.array, C.array, at + 9, flip ? b : a, d, c, 0, shade);
        at += 18;
      }
    }
    for (const attribute of [P, N, C]) attribute.needsUpdate = true;
  }

  function updateNearTerrain() {
    terrainDirty = false;
    const heights = sampleHeights();
    const smoothed = smoothHeights(heights);
    const cols = heights.length, rows = ROWS.length - 1;
    const strip = rows * 18; // Floats in one column: two triangles of three points per row
    const rebuild = !nearMesh || repaint;
    repaint = false;
    if (!nearMesh) {
      nearMesh = makeMesh(cols * strip);
      nearMesh.castShadow = true;
      addLand(nearMesh, 2000);
    }
    const changed = i => rebuild || heights[i] !== nearHeights[i] || smoothed[i] !== nearSmooth[i];
    const dirty = [];
    for (let i = 0; i < cols; i++) if (changed(i) || changed((i + 1) % cols)) dirty.push(i);
    nearHeights = heights;
    nearSmooth = smoothed;
    if (!dirty.length) return;
    updateSlopes();

    const { position, normal, color: tint } = nearMesh.geometry.attributes;
    for (const i of dirty) {
      for (let r = 0; r < rows; r++) {
        const a = nearPoint(i, r), b = nearPoint(i + 1, r), c = nearPoint(i, r + 1), d = nearPoint(i + 1, r + 1);
        const crest = r === PLAY_ROW || r === PLAY_ROW - 1 ? 1 : 0;
        const at = (i * strip) + r * 18;
        const flip = (i + r) % 2;
        writeTriangle(position.array, normal.array, tint.array, at, a, b, flip ? c : d, crest);
        writeTriangle(position.array, normal.array, tint.array, at + 9, flip ? b : a, d, c, crest);
      }
    }
    for (const attribute of [position, normal, tint]) {
      attribute.updateRange.offset = dirty[0] * strip;
      attribute.updateRange.count = (dirty[dirty.length - 1] - dirty[0] + 1) * strip;
      attribute.needsUpdate = true;
    }
  }

  // Distant hills. Scenery only, so they never change
  function farHeight(x, z) {
    const back = smooth(150, 900, -z), far = smooth(900, 2600, -z);
    const along = longitude(x) / worldWidth;
    const wide = Math.round(worldWidth * 0.0026), narrow = Math.round(worldWidth * 0.0058); // Hills per lap
    const rolling = valueNoise(along * wide, z * 0.003, wide) * 260;
    const peaks = Math.max(0, valueNoise(along * narrow, z * 0.006 + 30, narrow) - 0.52) * 680;
    return -40 + back * (rolling * (0.55 + far * 0.6) + peaks * (0.45 + far * 0.45));
  }

  function buildFarTerrain() {
    const cols = Math.round(worldWidth / 46), Z = [-90, -170, -260, -360, -470, -590, -720, -870, -1030, -1210, -1410, -1640, -1900, -2200, -2550, -2950];
    const point = (i, j) => {
      const same = i % cols; // The last column matches the first
      const x = i * worldWidth / cols + (hash(same * 3.1 + j * 17) - 0.5) * 30;
      const z = Z[j] + (hash(same * 5.3 + j * 11) - 0.5) * 60;
      return [x, farHeight(x, z), z];
    };
    const mesh = makeMesh(cols * (Z.length - 1) * 18);
    fillGrid(mesh, cols, Z.length - 1, point);
    addLand(mesh, 3500);
  }

  // Ice crystals on the distant hills. None near the play plane, where they could be mistaken for spikes
  function buildCrystals() {
    const count = Math.round(worldWidth / 200) * 5;
    const geometry = new THREE.ConeGeometry(0.3, 1, 5);
    geometry.translate(0, 0.42, 0);
    const material = new THREE.MeshStandardMaterial({
      color: '#647e8a', flatShading: true, roughness: 0.35, metalness: 0.1, emissive: '#33566a', emissiveIntensity: 0.2
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const cluster = Math.floor(i / 5);
      const x = hash(cluster + 301) * worldWidth + (hash(i + 11) - 0.5) * 80;
      const z = -420 - hash(cluster + 81) * 1100 + (hash(i + 13) - 0.5) * 70;
      const size = 26 + hash(i + 17) * 60;
      turn.setFromEuler(new THREE.Euler((hash(i + 19) - 0.5) * 0.8, 0, (hash(i + 23) - 0.5) * 0.8));
      matrix.compose(new THREE.Vector3(x, farHeight(x, z) - 6, z), turn, new THREE.Vector3(size * 0.9, size * 1.6, size * 0.9));
      mesh.setMatrixAt(i, matrix);
    }
    mesh.frustumCulled = false;
    addLand(mesh, 3500);
  }

  // --- Ship. Its nose points along +x, and its top along +y ---
  function buildShip() {
    const group = new THREE.Group();
    const hull = new THREE.Group();
    hull.position.x = 0.43; // Puts the tail on the ground when the ship is landed
    group.add(hull);
    const paint = (color, glow = 0.16) => new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: 0.55, metalness: 0.25, emissive: color, emissiveIntensity: glow
    });
    const add = (geometry, material, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      hull.add(mesh);
      return mesh;
    };
    const white = paint('#bec2c0'), orange = paint('#bb401e', 0.28);

    add(new THREE.ConeGeometry(0.52, 2.7, 6), white, 0.25, 0, 0).rotation.z = -Math.PI / 2;
    for (const side of [-1, 1]) {
      const outline = new THREE.Shape();
      outline.moveTo(0.6, 0);
      outline.lineTo(-1.1, 1.3);
      outline.lineTo(-0.85, 0);
      const wing = new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: false });
      add(wing, orange, 0, 0, side * 0.2).rotation.x = side * Math.PI / 2;
    }
    add(new THREE.ConeGeometry(0.32, 1, 3), orange, -0.65, 0.42, 0).scale.z = 0.25;
    add(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: '#9fc4c0' }), 0.55, 0.26, 0);

    const flame = new THREE.Group();
    flame.position.x = -1.1;
    hull.add(flame);
    for (const [radius, length, color, opacity] of [[0.3, 1.5, '#ffc14a', 0.6], [0.17, 0.95, '#fffbe0', 1]]) {
      const geometry = new THREE.ConeGeometry(radius, length, 6);
      geometry.rotateZ(Math.PI / 2);
      geometry.translate(-length / 2, 0, 0);
      flame.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        color, opacity, transparent: opacity < 1, depthWrite: opacity === 1
      })));
    }
    group.scale.setScalar(SHIP_SCALE);
    group.userData.flame = flame;
    group.traverse(part => part.layers.enable(SHIP_LAYER));
    return group;
  }

  function poseShip() {
    shipModel.visible = gameState !== 'gameOver'; // By then it is a wreck
    const facing = Math.cos(ship.angle);
    shipModel.position.set(ship.pos.x, VIEW_HEIGHT - ship.pos.y, 0);
    shipModel.rotation.set(Objects3D.rollFor(ship.angle), 0, -ship.angle, 'ZYX');

    const burning = Boolean(ship.isThrusting && !ship.isLanded && !ship.isZapped);
    const flicker = 0.8 + 0.35 * hash(gameFrame);
    shipModel.userData.flame.visible = burning;
    shipModel.userData.flame.scale.set(flicker, 1, 1);
    engineLight.intensity = burning ? 1.5 * flicker : 0;
    engineLight.position.set(
      ship.pos.x - facing * 34, VIEW_HEIGHT - ship.pos.y + Math.sin(ship.angle) * 34, 36
    );
  }

  // --- Earth, hanging in the sky behind the furthest hills ---
  const EARTH_Z = -2900, EARTH_RADIUS = 215;

  function buildEarth() {
    const group = new THREE.Group();
    for (const { geometry } of Models3D.earth()) {
      const material = partMaterial(false, { dirt: 0 });
      material.fog = false; // Haze would hide it completely at this distance
      group.add(new THREE.Mesh(geometry, material));
    }
    group.visible = false;
    scene.add(group);
    return group;
  }

  function poseEarth() {
    earthModel.visible = atEarth;
    if (!atEarth) return;
    const away = (LENS - EARTH_Z) / LENS; // Things this far off look this many times smaller
    earthModel.position.set(wrapX(worldWidth / 2), EYE_HEIGHT + 95 * away, EARTH_Z);
    earthModel.scale.setScalar(EARTH_RADIUS * away);
    earthModel.rotation.set(0.35, gameFrame * 0.0012, 0.2);
  }

  // --- Neptune's moon ---
  // Where it is on screen. It drifts out of one side and back in at the other
  function moonSpot() {
    const margin = 210, span = width + margin * 2;
    const x = width * 0.78 - cameraOffset * 0.045 + 60 + margin;
    return { x: ((x % span) + span) % span - margin, y: 175, r: 62 };
  }
  const moonColor = horizon => mixColor(horizon, [178, 172, 158], 0.5);

  function buildMoon() {
    const material = partMaterial(false);
    material.fog = false;
    const mesh = new THREE.Mesh(Models3D.moon()[0].geometry, material);
    scene.add(mesh);
    return mesh;
  }

  function poseMoon() {
    moonModel.visible = !atEarth;
    if (atEarth) return;
    const { x, y, r } = moonSpot();
    moonModel.position.set(cameraOffset + x, VIEW_HEIGHT - y, 0);
    moonModel.scale.setScalar(r);
    moonModel.rotation.set(0.1, 0.35 * Math.sin(gameFrame * 0.0008), 0.25);
    sendBack(moonModel, EARTH_Z);
    const [, middle, horizon] = skyColors();
    moonModel.material.color.copy(toColor(moonColor(horizon))).multiplyScalar(mix(0.72, 0.9, nightAmount()));
    moonModel.material.emissive.copy(toColor(middle)).multiplyScalar(0.42 * (1 - Weather3D.light().eclipse)); // The sky shines through its dark side
  }

  // Moves something far into the distance, without changing where it is on screen or how big it looks
  function sendBack(object, z) {
    const { x, y, away } = farAway(object.position.x, object.position.y, z);
    object.position.set(x, y, z);
    object.scale.multiplyScalar(away);
  }

  function farAway(x, y, z) {
    const away = (LENS - z) / LENS, middle = cameraOffset + width / 2;
    return { x: middle + (x - middle) * away, y: EYE_HEIGHT + (y - EYE_HEIGHT) * away, away };
  }

  // --- Everything else ---
  // Each swarm draws every object of one kind, with one instanced mesh per part of its model
  const FROZEN = '#6fd0ff';

  // Lumpy noise from 0 to 1, for dirt. It is made once and looked up, as working it out for every pixel is slow.
  // It repeats after NOISE_SIZE
  const NOISE_SIZE = 32;
  const NOISE = `
    precision mediump sampler3D;
    uniform sampler3D noiseMap;
    float lump(vec3 p) { return texture(noiseMap, p / ${NOISE_SIZE}.0).r; }`;
  const noiseMap = { value: null };

  function makeNoise() {
    const data = new Uint8Array(NOISE_SIZE ** 3).map((_, i) => 255 * hash(i * 0.731 + 3));
    const texture = new THREE.DataTexture3D(data, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
    texture.format = THREE.RedFormat;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
  }

  // Everything lit goes through this, which is what makes the world look worn: colours are drained, then
  // covered in blotches, drips and rust.
  //   size  the radius of the model in its own units, so that dirt is the same size on all of them
  //   dirt  0 for something clean
  //   wet   true for a slimy shine
  //   veins true for skin with veins under it, for something too big for blotches
  function partMaterial(glow, { size = 1, dirt = 1, wet = false, veins = false } = {}) {
    const material = glow
      ? new THREE.MeshBasicMaterial({ vertexColors: true })
      : new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, specular: wet ? '#33332e' : '#101010', shininess: wet ? 22 : 12 });
    if (glow) return material;
    const dirtScale = { value: 1 / size }, dirtAmount = { value: dirt };
    if (veins) material.defines = { VEINS: 1 };
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { swayTime, selfLight, rimLight, dirtScale, dirtAmount, noiseMap });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 sway;\nattribute float phase;\nuniform float swayTime, dirtScale;\nvarying vec3 spot;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          spot = position * dirtScale;
          transformed += sway.xyz * sin(swayTime * 3.0 + phase + sway.w - length(sway.xyz) * 6.0);`);
      // Everything gives off a little of its own colour, and its edges catch the sky, so it stays readable in the gloom
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float selfLight, dirtAmount;\nuniform vec3 rimLight;\nvarying vec3 spot;\n${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          vec3 worn = mix(vec3(grey), diffuseColor.rgb, 0.48) * vec3(0.8, 0.77, 0.7);
          float rust = lump(spot * 1.9 + 13.0);
          #ifdef VEINS
            float vein = abs(lump(spot * 1.5 + 0.9 * rust) - 0.5);
            worn *= mix(0.45, 1.0, smoothstep(0.0, 0.06, vein)) * mix(0.72, 1.14, rust);
          #else
            float blotch = lump(spot * 3.4 + 4.0), drip = lump(spot * vec3(7.0, 1.2, 7.0) + 9.0);
            worn *= mix(0.52, 1.14, smoothstep(0.3, 0.68, blotch)) * mix(0.74, 1.1, drip);
            worn = mix(worn, vec3(0.26, 0.17, 0.11), 0.45 * smoothstep(0.58, 0.8, rust));
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, worn, dirtAmount);`)
        .replace('#include <emissivemap_fragment>', `
          float edge = 1.0 - abs(normal.z);
          totalEmissiveRadiance += diffuseColor.rgb * selfLight + rimLight * dirtAmount * edge * edge * (0.55 + 0.45 * normal.y);`);
    };
    return material;
  }

  function makeSwarmMeshes(swarm, capacity) {
    for (const { mesh } of swarm.parts) {
      if (!mesh) continue;
      scene.remove(mesh);
      mesh.dispose();
    }
    swarm.capacity = capacity;
    swarm.phases = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    for (const part of swarm.parts) {
      part.geometry.setAttribute('phase', swarm.phases);
      const mesh = part.mesh = new THREE.InstancedMesh(part.geometry, part.material, capacity);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
      mesh.castShadow = !part.glow && swarm.shadow !== false;
      mesh.frustumCulled = false;
      mesh.count = 0;
      if (swarm.front) mesh.layers.enable(FRONT_LAYER);
      if (swarm.withShip) mesh.layers.enable(SHIP_LAYER);
      scene.add(mesh);
    }
  }

  function buildSwarms() {
    swarms = [...Objects3D.types, ...Weather3D.types, ...Effects3D.types, ...Bosses3D.types].map(type => {
      const parts = Models3D[type.model](type.option).map(part => {
        part.geometry.computeBoundingSphere();
        return { ...part, material: partMaterial(part.glow, { size: part.geometry.boundingSphere.radius / 1.4, wet: type.wet }) };
      });
      for (const { material } of parts) {
        if (type.fog === false) material.fog = false;
      }
      const swarm = { ...type, parts, visible: 0 };
      makeSwarmMeshes(swarm, 16);
      return swarm;
    });
  }

  function poseSwarms() {
    const whole = new THREE.Object3D(), piece = new THREE.Object3D();
    const matrix = new THREE.Matrix4(), paint = new THREE.Color(), frozen = new THREE.Color(FROZEN);
    const now = gameFrame / 60;
    swayTime.value = now;

    for (const swarm of swarms) {
      // A little beyond the screen edges, so shadows don't pop in
      const near = swarm.list().filter(item => item.pos.x > cameraOffset - 250 && item.pos.x < cameraOffset + width + 250);
      if (near.length > swarm.capacity) makeSwarmMeshes(swarm, near.length * 2);
      swarm.visible = near.length;

      near.forEach((item, i) => {
        const offset = hash(Objects3D.seedOf(item)) * 20, time = now + offset;
        whole.position.set(item.pos.x, VIEW_HEIGHT - item.pos.y, 0);
        whole.rotation.set(0, 0, 0, 'XYZ');
        whole.scale.setScalar((item.size || 2) / 2 * (swarm.scale || 1));
        if (swarm.place) swarm.place(whole, item, time);
        whole.updateMatrix();
        swarm.phases.setX(i, offset);

        for (const part of swarm.parts) {
          if (part.pose) {
            piece.position.set(0, 0, 0);
            piece.rotation.set(0, 0, 0);
            piece.scale.setScalar(1);
            part.pose(piece, item, time);
            piece.updateMatrix();
            part.mesh.setMatrixAt(i, matrix.multiplyMatrices(whole.matrix, piece.matrix));
          } else {
            part.mesh.setMatrixAt(i, whole.matrix);
          }
          if (swarm.paint) {
            paint.set(swarm.paint(item, part));
          } else if (part.color) {
            paint.set(part.color(item));
          } else if (part.tinted) {
            const [r, g, b] = swarm.tint(item);
            paint.setRGB(r / 255, g / 255, b / 255);
          } else {
            paint.setRGB(1, 1, 1);
          }
          if (item.isFrozen && !part.glow) paint.lerp(frozen, 0.85);
          part.mesh.setColorAt(i, paint);
        }
      });

      for (const { mesh } of swarm.parts) {
        mesh.count = near.length;
        mesh.visible = near.length > 0;
      }
      if (!near.length) continue;
      swarm.phases.needsUpdate = true;
      for (const { mesh } of swarm.parts) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // --- Per-frame updates ---
  const pan = { x: 0, y: 0 }, shake = { x: 0, y: 0 };

  function poseCamera(shakeX, shakeY) {
    const viewWidth = width, close = Camera3D.active, near = close ? CLOSE_NEAR : NEAR, far = close ? CLOSE_FAR : FAR;
    const k = near / LENS;
    camera.position.set(cameraOffset - shakeX + viewWidth / 2, EYE_HEIGHT + shakeY, LENS);
    camera.rotation.set(0, 0, 0);
    Object.assign(shake, { x: shakeX, y: shakeY });
    Object.assign(pan, { x: 0, y: 0 });
    fog.near = LENS + 20;
    if (close) {
      // Turns around the player and moves towards them, which leaves them at the same place on screen. Then the
      // picture slides to put them where the shot wants them
      const { zoom, yaw, pitch, roll, focus, panX, panY } = Camera3D.shot;
      const middle = new THREE.Vector3(camera.position.x, VIEW_HEIGHT - focus + shakeY, 0);
      camera.rotation.set(pitch, yaw, roll, 'YXZ');
      camera.position.sub(middle).applyQuaternion(camera.quaternion).divideScalar(zoom).add(middle);
      Object.assign(pan, { x: panX, y: panY });
      fog.near = LENS / zoom + 20;
    }
    fog.far = fog.near + 2580;
    camera.projectionMatrix.makePerspective(
      (-viewWidth / 2 - pan.x) * k, (viewWidth / 2 - pan.x) * k, (VIEW_HEIGHT - EYE_HEIGHT + pan.y) * k, (pan.y - EYE_HEIGHT) * k, near, far
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  // Where a point in the 3D world is on screen, and how much bigger things there look than in the wide shot.
  // What is behind the camera counts as far off to its side
  function project(x, y, z) {
    const point = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse), scale = LENS / Math.max(50, -point.z);
    return { x: width / 2 + point.x * scale + pan.x, y: HORIZON_Y - point.y * scale + pan.y, scale };
  }

  function updateLights() {
    const [top, middle, horizon] = skyColors();
    const night = nightAmount();
    fog.color.copy(toColor(horizon));
    hemi.color.copy(toColor(mixColor(middle, [196, 204, 200], 0.45)));
    hemi.groundColor.copy(toColor(mixColor(top, [26, 24, 26], 0.5)));
    hemi.intensity = mix(0.85, 0.8, night);
    selfLight.value = mix(0.2, 0.42, night);
    rimLight.value.copy(toColor(mixColor(horizon, [150, 168, 172], 0.4))).multiplyScalar(0.55);
    const weather = Weather3D.light(), daylight = weather.sun * (1 - weather.eclipse);
    const sunlight = mixColor(horizon, [236, 222, 190], 0.6);
    sun.color.copy(toColor(mixColor(sunlight, [132, 160, 184], night * 0.7)));
    sun.intensity = mix(1.3, 1, night) * daylight + weather.flash * 0.5;
    hemi.intensity = hemi.intensity * (1 - weather.eclipse) + weather.flash * 0.35;
    selfLight.value *= 1 - 0.92 * weather.eclipse;
    rimLight.value.multiplyScalar(1 - 0.6 * weather.eclipse);

    // Move the light in whole steps, so shadow edges don't shimmer as the camera scrolls
    const x = Math.round((cameraOffset + width / 2) / 50) * 50;
    sun.target.position.set(x, 250, 0);
    sun.position.set(x - 1000, 1350, 900);

    let blast = null;
    for (const explosion of explosions) {
      if (!blast || explosion.lifetime * explosion.maxSize > blast.lifetime * blast.maxSize) blast = explosion;
    }
    blastLight.intensity = blast ? 3 * clamp(blast.lifetime / 30, 0, 1) * clamp(blast.maxSize / 60, 0.3, 1.5) : 0;
    if (blast) blastLight.position.set(blast.pos.x, VIEW_HEIGHT - blast.pos.y, 60);

    const strike = Weather3D.strike();
    boltLight.intensity = strike ? 2.2 * strike.power : 0;
    if (strike) boltLight.position.set(strike.x, VIEW_HEIGHT - strike.y + 60, 90);
  }

  function matchCanvasSize() {
    const target = drawingContext.canvas, own = renderer.domElement;
    if (own.width !== target.width || own.height !== target.height) {
      renderer.setSize(target.width, target.height, false);
    }
  }

  // Renders one layer over what is already in the picture, reusing its shadows
  function renderOver(layer) {
    renderer.autoClear = renderer.shadowMap.autoUpdate = false;
    renderer.clearDepth();
    camera.layers.set(layer);
    renderer.render(scene, camera);
    renderer.autoClear = renderer.shadowMap.autoUpdate = true;
  }

  // Copies the rendered picture on to the p5 canvas, ignoring the current camera transform. This is slow on a
  // large screen, so everything is rendered first and copied once
  function copyToCanvas() {
    const ctx = drawingContext;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(renderer.domElement, 0, 0);
    ctx.restore();
  }

  function init() {
    if (ready || typeof THREE === 'undefined') return;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (error) {
      console.warn('3D graphics unavailable, using the 2D look:', error);
      return;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    fog = scene.fog = new THREE.Fog('#ffffff', LENS + 20, LENS + 2600); // Moves with the camera, see poseCamera
    rimLight.value = new THREE.Color();
    camera = new THREE.PerspectiveCamera(34, 1, NEAR, FAR);

    hemi = new THREE.HemisphereLight('#ffffff', '#222244', 0.6);
    sun = new THREE.DirectionalLight('#ffffff', 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1400, right: 1400, top: 1000, bottom: -900, near: 10, far: 4200 });
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 2;
    engineLight = new THREE.PointLight('#ff9a4a', 0, 380, 1.6);
    blastLight = new THREE.PointLight('#ffb060', 0, 700, 1.6);
    boltLight = new THREE.PointLight('#b8ccff', 0, 900, 1.4);
    scene.add(hemi, sun, sun.target, engineLight, blastLight, boltLight);
    for (const light of [hemi, sun, engineLight, blastLight, boltLight]) {
      light.layers.enable(FRONT_LAYER);
      light.layers.enable(SHIP_LAYER);
    }

    noiseMap.value = makeNoise();
    buildLand();
    shipModel = buildShip();
    scene.add(shipModel);
    Stage3D.build(partMaterial, buildShip());
    earthModel = buildEarth();
    moonModel = buildMoon();
    Bosses3D.build(scene, partMaterial);
    buildSwarms();
    ready = true;
  }

  // --- Sky, drawn with the 2D canvas behind the hills ---
  // The light around the moon. The moon itself is a model, see poseMoon
  function drawMoonlight(ctx, { x, y, r }, horizon, dark) {
    if (dark > 0) { // In an eclipse the moon turns black, ringed with light
      const corona = ctx.createRadialGradient(x, y, r * 0.95, x, y, r * 2.6);
      corona.addColorStop(0, css([255, 244, 214], dark));
      corona.addColorStop(0.12, css([255, 190, 120], 0.55 * dark));
      corona.addColorStop(1, css([120, 90, 160], 0));
      ctx.fillStyle = corona;
      ctx.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
    }
    const face = mixColor(moonColor(horizon), [3, 4, 12], dark);
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 3.2);
    halo.addColorStop(0, css(face, 0.2));
    halo.addColorStop(1, css(face, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
  }

  function drawSky() {
    const ctx = drawingContext, [top, middle, horizon] = skyColors();
    const viewWidth = width, night = nightAmount(), scroll = cameraOffset;
    Camera3D.update();
    poseCamera(0, 0);
    // How far the sky has moved on screen, as the camera turns
    const sky = Camera3D.active ? project(cameraOffset + viewWidth / 2, EYE_HEIGHT, EARTH_Z) : null;
    const slideX = sky ? sky.x - viewWidth / 2 : 0, slideY = sky ? sky.y - HORIZON_Y : 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(ctx.canvas.width / viewWidth, ctx.canvas.height / VIEW_HEIGHT);
    const gradient = ctx.createLinearGradient(0, slideY, 0, HORIZON_Y + 170 + slideY);
    gradient.addColorStop(0, css(top));
    gradient.addColorStop(0.55, css(middle));
    gradient.addColorStop(1, css(horizon));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, viewWidth, VIEW_HEIGHT);

    const dark = Weather3D.light().eclipse;
    const starlight = Math.max(night, dark * 0.8);
    if (starlight > 0.1) {
      const span = viewWidth + 40;
      for (const star of backgroundStars) {
        const x = (((star.x * 1.7 - scroll * 0.03 + slideX) % span) + span) % span - 20;
        let y = star.y * 0.62 + slideY;
        const fade = 1 - smooth(HORIZON_Y * 0.5, HORIZON_Y + 200, y - slideY);
        if (slideY > 0 && fade < 0.5) y -= VIEW_HEIGHT * 0.62; // The stars near the horizon hardly show, so they fill the gap above
        ctx.fillStyle = `rgba(255,255,255,${(starlight * fade * 0.7 * (0.55 + 0.35 * Math.sin(gameFrame * 0.03 + star.x))).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, star.size * 0.6, 0, TWO_PI);
        ctx.fill();
      }
    }

    if (!atEarth) { // Neptune's rings and its moon Triton
      ctx.save();
      ctx.translate(viewWidth * 0.55 - 30 * Math.sin(scroll / worldWidth * TWO_PI) + slideX, 1080 + slideY); // Sways once per lap
      [[3, 0.14], [9, 0.07], [4, 0.2], [16, 0.06]].forEach(([thickness, alpha], i) => {
        ctx.strokeStyle = css(mixColor(horizon, [200, 196, 180], 0.5), alpha);
        ctx.lineWidth = thickness;
        ctx.beginPath();
        ctx.ellipse(0, 0, 1500 + i * 34, 900 + i * 30, -0.16, Math.PI, TWO_PI);
        ctx.stroke();
      });
      ctx.restore();
      const moon = moonSpot();
      if (sky) {
        const far = farAway(cameraOffset + moon.x, VIEW_HEIGHT - moon.y, EARTH_Z), spot = project(far.x, far.y, EARTH_Z);
        Object.assign(moon, { x: spot.x, y: spot.y, r: moon.r * far.away * spot.scale });
      }
      drawMoonlight(ctx, moon, horizon, dark);
    }

    // Banks of smog, stretched sideways. Most are darker than the sky behind them
    for (let i = 0; i < 10; i++) {
      const span = viewWidth + 900;
      const x = (((i * 297 - scroll * 0.06 + gameFrame * 0.1 + slideX) % span) + span) % span - 450;
      const y = 90 + hash(i + 5) * (HORIZON_Y - 40) + slideY, r = 330 + hash(i + 2) * 170;
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      const pale = i % 4 === 0, c = pale ? mixColor(horizon, [210, 204, 184], 0.25) : mixColor(top, [14, 13, 14], 0.45);
      cloud.addColorStop(0, css(c, (pale ? 0.24 : 0.28) * (1 - 0.8 * dark)));
      cloud.addColorStop(1, css(c, 0));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.1 + hash(i) * 0.12);
      ctx.fillStyle = cloud;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.restore();
  }

  // --- The dirty lens: dark corners and film grain over the finished picture ---
  const GRAIN = 192;
  let grain;

  function makeGrain() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = GRAIN;
    const ctx = canvas.getContext('2d'), picture = ctx.createImageData(GRAIN, GRAIN);
    for (let i = 0; i < GRAIN * GRAIN; i++) {
      const light = hash(i * 1.37) > 0.5;
      picture.data.fill(light ? 190 : 0, i * 4, i * 4 + 3);
      picture.data[i * 4 + 3] = hash(i * 2.11 + 5) ** 2 * (light ? 8 : 13);
    }
    ctx.putImageData(picture, 0, 0);
    return canvas;
  }

  function drawLens() {
    const ctx = drawingContext, { width: wide, height: tall } = ctx.canvas;
    grain = grain || makeGrain();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const corners = ctx.createRadialGradient(wide / 2, tall * 0.48, tall * 0.42, wide / 2, tall * 0.48, Math.hypot(wide, tall) * 0.56);
    corners.addColorStop(0, 'rgba(5, 5, 6, 0)');
    corners.addColorStop(1, 'rgba(7, 8, 11, 0.45)');
    ctx.fillStyle = corners;
    ctx.fillRect(0, 0, wide, tall);
    const beat = Math.floor(gameFrame / 4), dx = Math.floor(hash(beat) * GRAIN), dy = Math.floor(hash(beat + 50) * GRAIN);
    ctx.translate(-dx, -dy);
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.fillRect(0, 0, wide + GRAIN, tall + GRAIN);
    ctx.restore();
  }

  // --- What the game calls ---
  return {
    init,
    drawSky,
    drawLens,
    sendBack,
    get active() { return ready && enabled && !renderer.getContext().isContextLost(); },
    toggle() { enabled = !enabled; },

    // Where a position in the game is on screen, apart from any shaking of the ground, while the camera has
    // moved in. Null when everything is where the 2D game has it
    spotOf(pos) {
      if (!Camera3D.active) return null;
      const spot = project(pos.x, VIEW_HEIGHT - pos.y, 0);
      return { x: spot.x - shake.x, y: spot.y - shake.y, scale: spot.scale };
    },

    terrainChanged() { terrainDirty = true; },

    // Everything in 3D, in one picture
    drawTerrain(shakeX = 0, shakeY = 0) {
      if (landWidth !== worldWidth) buildLand();
      updateStains();
      if (terrainDirty) updateNearTerrain();
      poseLand();
      matchCanvasSize();
      updateLights();
      poseShip();
      poseEarth();
      poseMoon();
      Bosses3D.pose();
      poseSwarms();
      poseCamera(shakeX, shakeY);
      camera.layers.set(0);
      renderer.render(scene, camera);
      if (swarms.some(swarm => swarm.front && swarm.visible)) renderOver(FRONT_LAYER);
      renderOver(SHIP_LAYER);
      Bosses3D.drawGlow(drawingContext);
      copyToCanvas();
    },

    // The title and victory scene, or just solid lettering over what is already drawn
    drawStage(stage) {
      matchCanvasSize();
      if (stage.planet) Stage3D.drawSky(drawingContext, stage.planet);
      const posed = Stage3D.pose(stage);
      selfLight.value = 0.22;
      rimLight.value.set('#3a4650');
      swayTime.value = gameFrame / 60;
      renderer.render(posed.scene, posed.camera);
      copyToCanvas();
    }
  };
})();
