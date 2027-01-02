// Low-poly 2.5D renderer.
//
// The game itself is played in two dimensions. This file draws it as 3D geometry, with all play on
// the plane z = 0. The camera looks straight ahead through a shifted lens, so anything at z = 0
// lands on exactly the pixel of its position. Health bars and text are drawn on top by p5, and line up.
//
// At key moments camera3d.js moves the camera in and round to one side. Then the two no longer line up,
// and whatever p5 draws on top has to ask spotOf() where things are.
//
// World coordinates: x is the same as in the game, y is flipped (VIEW_HEIGHT - pos.y), and
// z points towards the player.
//
// Rules: read game state, never change it, and never call p5's random() or noise(), which would
// alter the simulation. Without WebGL, `isReady` stays false and the game can't be played.
const Scene3D = (() => {
  const LENS = 1570;          // Camera distance from the plane of play
  const EYE_HEIGHT = 650;     // Camera height. The horizon sits at this height on screen
  const HORIZON_Y = VIEW_HEIGHT - EYE_HEIGHT;
  const NEAR = 400;
  const FAR = 5200;
  const CLOSE_NEAR = 100;     // The same when the camera has moved in
  const CLOSE_FAR = 9000;

  // The ground near the plane of play is made of three strips. The lip is narrow, and holds the line you can hit,
  // with a column of facets for every point of it. The slopes fall away from it on both sides. They are always
  // lower than the line as the camera sees it, so nothing in front can hide it, and nothing behind can be taken for it.
  //   each  about how many points of the ground one column of facets covers
  const LIP = { each: 1, rows: [20, 7, 0, -8, -30] };
  const FRONT_SLOPE = { each: 3, rows: [500, 480, 455, 400, 345, 295, 250, 210, 174, 142, 114, 89, 67, 48, 31, 17, 6] };
  const BACK_SLOPE = { each: 6, rows: [-14, -50, -95, -160, -250] };
  const SKIRT = { 500: 2400, 480: 500 }; // How much further down the front edge hangs, for when the camera follows the player down
  const REACH = 240;          // How far a change to the ground can show to either side

  const FRONT_LAYER = 1;      // Creatures and shots are drawn again in front of the hills and bosses, and the ship in front of those
  const SHIP_LAYER = 2;
  const WATER_LAYER = 3;      // Last, so that it tints whatever is in the sea

  // Sky colours from top to horizon, for night, dawn, day and dusk
  const SKY = [
    [[10, 17, 31], [26, 46, 64], [72, 104, 112]],
    [[38, 46, 60], [104, 86, 78], [168, 138, 106]],
    [[46, 68, 80], [99, 122, 124], [168, 169, 146]],
    [[32, 26, 42], [98, 54, 54], [168, 102, 69]]
  ];
  const ROCK_LOW = [34, 38, 48];
  const ROCK_HIGH = [74, 82, 96];
  const FROST = [196, 208, 212];
  const FAR_ROCK = [78, 84, 94];
  const HAZE = 0.42;          // Least amount of haze over the distant hills, which sets them apart from the ground you can hit

  let ready = false;
  let renderer, scene, camera, fog, sun, hemi, engineLight, blastLight, boltLight;
  let land = [], landWidth = 0; // Every piece of ground, and the world width it was built for
  let strips = [], ground = null; // The ground as it was last drawn, see measureGround
  let terrainDirty = true, cavesDirty = true, repaint = false;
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
  // Layers of stone in cliffs, a little uneven. tilt is how much they slope
  function layers(x, y, colors, thick, tilt = 0) {
    const level = (y + x * tilt) / thick + lumps(x, y, 160, 70) * 1.1;
    return colors[((Math.floor(level) % colors.length) + colors.length) % colors.length];
  }

  // For each kind of landmark, the colour of its rock, and of whatever lies on top of it
  const LANDMARK_COLORS = {
    rift: (x, y) => ({ rock: layers(x, y, [[64, 52, 48], [50, 45, 48], [80, 67, 60], [56, 47, 46]], 30), top: [156, 148, 140] }),
    mesas: (x, y) => ({ rock: layers(x, y, [[72, 58, 52], [88, 74, 65], [60, 51, 50]], 26), top: [178, 178, 174] }),
    scarp: (x, y) => ({ rock: layers(x, y, [[54, 59, 66], [72, 75, 78], [45, 49, 56], [62, 67, 73]], 32, 0.34), top: FROST }),
    impact: (x, y, z, upness, across) => {
      const out = smooth(0.35, 0.65, Math.abs(across)); // The floor is burnt
      return { rock: mixColor([28, 30, 35], [82, 83, 82], out), top: mixColor([82, 88, 92], FROST, out) };
    },
    volcano: (x, y, z, upness, across) => {
      const lava = smooth(0.05, 0.02, Math.abs(lumps(x, z * 0.5, 90, 90) - 0.5)) * smooth(0.4, 0.1, Math.abs(across)) * smooth(260, 60, z);
      return { rock: mixColor([32, 30, 33], [176, 66, 30], lava), top: mixColor([74, 71, 72], [214, 104, 46], smooth(0.1, 0.04, Math.abs(across))) };
    },
    sea: (x, y) => ({ rock: mixColor([40, 46, 48], [74, 74, 70], smooth(60, 230, y)), top: mixColor([84, 92, 88], [150, 146, 134], smooth(150, 215, y)) }), // Silt, then a beach
    dunes: () => ({ rock: [78, 71, 63], top: [150, 139, 122] }),
    geysers: (x, y) => ({ rock: layers(x, y, [[72, 69, 62], [62, 64, 64], [60, 67, 69]], 15), top: [172, 171, 160] })
  };

  // Bare dark rock, with frost where it is level. Frost also marks the line you can hit, however steep it is
  function groundColor(x, y, z, upness) {
    let rock = mixColor(ROCK_LOW, ROCK_HIGH, smooth(60, 480, y)), frost = FROST;
    const landmark = landmarkAt(x);
    if (landmark) {
      // Its rock comes in patches, over a wide stretch
      const edge = (1 - Math.abs(landmark.across)) / 0.5 + (lumps(x, y + z * 0.6, 95, 15) - 0.5) * 0.7 + (lumps(x, y + z * 0.6, 34, 52) - 0.5) * 0.35;
      const strength = smooth(0.15, 0.95, edge) * 0.85, look = LANDMARK_COLORS[landmark.kind](x, y, z, upness, landmark.across);
      rock = mixColor(rock, look.rock, strength);
      frost = mixColor(frost, look.top, strength);
    }
    const line = smooth(26, 2, Math.abs(z)) * 0.5, level = smooth(0.62, 0.96, upness) * mix(0.5, 0.1, smooth(10, 260, Math.abs(z))) * mix(1, 0.2, smooth(-50, -600, y)); // Little frost deep down
    // Darker in front, so the line stands out. Except far below, where there would be nothing but black
    const shade = SKIRT[z] ? 1.9 : z > 0 ? mix(1, 0.36, smooth(15, 330, z)) : 0.9;
    return stained(mixColor(rock, frost, Math.min(0.85, line + level)), x, z).map(v => v * shade);
  }

  function farColor(x, y, z, upness) {
    return mixColor(FAR_ROCK, FROST, smooth(0.72, 0.97, upness) * 0.3 + smooth(240, 620, y) * 0.25);
  }

  // Alien growth colours the ground around each cluster of plants
  const STAIN_RADIUS = 125;
  let stains = [], stainKey = '';

  function updateStains() {
    const centers = AlienPlant.clusterCenters;
    const wreck = gameState === 'gameOver' && !isWalking ? RuinedShip.ruinedShips[RuinedShip.ruinedShips.length - 1] : null;
    const burnt = wreck ? Math.round(longitude(wreck.pos.x)) : null; // Where the player has just gone down
    const key = JSON.stringify([centers.map(c => [Math.round(longitude(c.x)), c.color.levels]), landmarks, burnt]);
    if (key === stainKey) return;
    stainKey = key;
    stains = centers.map(c => ({ x: longitude(c.x), color: dull(c.color.levels.slice(0, 3), 0.6, 0.72) }));
    if (wreck) stains.push({ x: burnt, color: [20, 18, 18] });
    terrainDirty = repaint = true;
  }

  function stained(color, x, z) {
    for (const stain of stains) {
      const d = Math.hypot(wrapDx(x - stain.x), z);
      if (d < STAIN_RADIUS) color = mixColor(color, stain.color, 0.75 * smooth(STAIN_RADIUS, 30, d));
    }
    return color;
  }

  // Writes one triangle into position/normal/color arrays. Each corner has a color, and a normal for smooth shading.
  // facets is how much flat shading is mixed with that, from 0 to 1
  function writeTriangle(P, N, C, at, a, b, c, facets) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const flat = facets / (Math.hypot(nx, ny, nz) || 1);
    [a, b, c].forEach((p, k) => {
      const o = at + k * 3, { normal: n, color } = p, soft = 1 - facets;
      const x = nx * flat + n[0] * soft, y = ny * flat + n[1] * soft, z = nz * flat + n[2] * soft, length = Math.hypot(x, y, z) || 1;
      P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2];
      N[o] = x / length; N[o + 1] = y / length; N[o + 2] = z / length;
      C[o] = color[0] / 255; C[o + 1] = color[1] / 255; C[o + 2] = color[2] / 255;
    });
  }

  // Soot and run-off on the rock. The number of cells in a lap is a multiple of the noise's own size, so there is no seam
  function rockMaterial(haze) {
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
          diffuseColor.rgb *= mix(1.0, mix(0.62, 1.14, smoothstep(0.2, 0.75, runs)), steep) * mix(0.8, 1.1, patches);
          ${haze ? '' : `diffuseColor.rgb *= mix(0.72, 1.22, lump(vec3(spot.x * ${cells(3.5)}, spot.y * 0.28, spot.z * 0.28))); // Grit`}`);
      if (haze) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>',
          `#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ${HAZE});`);
      }
    };
    material.customProgramCacheKey = () => `rock ${worldWidth} ${haze}`;
    return material;
  }

  function makeMesh(floats, haze = false) {
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(floats), 3));
    }
    const mesh = new THREE.Mesh(geometry, rockMaterial(haze));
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
    strips = [];
    ground = null;
    landWidth = worldWidth;
    terrainDirty = true;
    buildFarTerrain();
    Caves3D.start(makeMesh, addLand);
  }

  const ring = (list, i) => list[((i % list.length) + list.length) % list.length];

  // Lumps about `size` wide, from 0 to 1, that go round the world without a seam
  function lumps(x, z, size, seed) {
    const cells = Math.round(worldWidth / size);
    return valueNoise(longitude(x) / worldWidth * cells, z / size + seed, cells);
  }

  // The average of the list within `reach` places of each place
  function blur(list, reach) {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += ring(list, k);
    return list.map((_, i) => {
      const average = sum / (reach * 2 + 1);
      sum += ring(list, i + reach + 1) - ring(list, i - reach);
      return average;
    });
  }

  // heights is the line you can hit, one for each point of moonSurface. The first point is also the one after
  // the last. The others are what the slopes are shaped after: the line with less and less detail, and its
  // lowest place nearby
  function measureGround() {
    const step = surfaceStep(), places = distance => Math.max(1, Math.round(distance / step));
    const heights = moonSurface.slice(0, -1).map(point => VIEW_HEIGHT - point.y);
    const near = places(30);
    const lowest = heights.map((height, i) => {
      for (let k = -near; k <= near; k++) height = Math.min(height, ring(heights, i + k));
      return height;
    });
    return { step, heights, soft: blur(heights, places(25)), broad: blur(blur(heights, places(90)), places(60)), lowest };
  }

  // As high as a point in front can be and still look lower on screen than the line behind it
  const hiddenBelow = (height, z) => EYE_HEIGHT - (EYE_HEIGHT - height) * (1 - z / LENS);

  function lipPoint(i, z) {
    const height = ring(ground.heights, i);
    return [i * ground.step, height - Math.abs(z) * (z < 0 ? 0.4 : 0.3) - (Math.abs(z) > 10 ? 25 : 0), z]; // Its edges dive under the slopes
  }

  // The lip is lit and coloured like the top of the slope in front of it. Left to its own shape it would be shaded
  // as the thin tube it is, and stand out as a dark line along the ridge
  function lipNormal(i) {
    const reach = Math.max(1, Math.round(15 / ground.step));
    const rise = (ring(ground.heights, i + reach) - ring(ground.heights, i - reach)) / (2 * reach * ground.step), length = Math.hypot(rise, 1, 0.4);
    return [-rise / length, 1 / length, 0.4 / length];
  }
  const lipColor = (x, y, z, upness) => groundColor(x, y, 6, upness);

  // The back of a hill near the side of the screen would show past its edge, as if it were the edge itself, unless it is
  // as low as the ground some way to either side
  function lowestWithin(i, distance) {
    const reach = Math.ceil(distance / ground.step);
    let low = Infinity;
    for (let k = -reach; k <= reach; k++) low = Math.min(low, ring(ground.heights, i + k));
    return low;
  }

  function slopePoint(i, z) {
    const x = i * ground.step, away = Math.abs(z), skirt = SKIRT[z] || 0, height = ring(ground.heights, i);
    const level = mix(mix(height, ring(ground.soft, i), smooth(0, 70, away)), ring(ground.broad, i), smooth(50, 330, away));
    const landmark = landmarkAt(x), strength = landmark ? landmarkStrength(landmark.across) : 0;
    const smoothness = landmark ? 1 - strength * (1 - (ROUGHNESS[landmark.kind] ?? 1)) : 1;
    if (z < 0) return [x, Math.min(level, lowestWithin(i, 20 + away * 0.75)) - 6 - away * 0.85 + (lumps(x, z, 70, 9) - 0.5) * away * 0.35, z];
    // Spurs and gullies run down the slope, with loose rock between them
    const spur = 1 - Math.abs(lumps(x + z * 0.35, z * 0.3, 150, 5) * 2 - 1);
    const rough = (spur - 0.5) * Math.min(105, away * 0.42) + (lumps(x, z, 46, 21) - 0.5) * Math.min(34, away * 0.3)
      + (lumps(x, z, 19, 40) - 0.5) * Math.min(14, away * 0.35);
    const fall = (0.35 + 0.27 * smooth(0, 120, z)) * (landmark ? 1 - strength * (LEVEL[landmark.kind] || 0) : 1);
    const limit = hiddenBelow(mix(height, ring(ground.lowest, i), smooth(20, 110, z)), z) - 2 - z * 0.15;
    const jitter = skirt ? 0 : (hash((((i % ground.heights.length) + ground.heights.length) % ground.heights.length) * 1.3 + z * 0.37) - 0.5) * 10 * smooth(5, 60, z);
    return [x + jitter, Math.min(level - away * fall + rough * smoothness, limit) - skirt, z + jitter * Math.min(1, away / 100)];
  }

  // Draws the changed parts of the ground again
  function updateGround() {
    terrainDirty = false;
    const before = ground, count = moonSurface.length - 1;
    ground = measureGround();
    if (!strips.length) {
      strips = [LIP, FRONT_SLOPE, BACK_SLOPE].map(({ each, rows }) => {
        const cols = Math.round(count / each), mesh = makeMesh(cols * (rows.length - 1) * 18);
        Caves3D.openUp(mesh.material); // So that it can be seen through where there is a cave
        mesh.castShadow = true;
        addLand(mesh, 2000);
        const strip = { mesh, cols, rows: rows.length - 1, each };
        const place = i => Math.round(i * count / cols); // The point of the ground where a column starts, as they may not divide evenly
        return rows === LIP.rows
          ? { ...strip, point: (i, j) => lipPoint(i, rows[j]), paint: lipColor, facets: 0, normal: lipNormal }
          : { ...strip, point: (i, j) => slopePoint(place(i), rows[j]), paint: groundColor, facets: 0.35 };
      });
      repaint = true;
    }
    const changed = ground.heights.flatMap((height, i) => (repaint || height !== before.heights[i] ? [i] : []));
    repaint = false;
    if (!changed.length) return;
    for (const { mesh, cols, rows, point, paint, each, facets, normal } of strips) {
      const wanted = new Uint8Array(cols), reach = Math.ceil(REACH / ground.step / each);
      let until = -Infinity; // Columns before this one are marked already
      for (const i of changed) {
        const middle = Math.floor(i / each);
        for (let c = Math.max(until, middle - reach); c <= middle + reach; c++) wanted[((c % cols) + cols) % cols] = 1;
        until = middle + reach + 1;
      }
      fillGrid(mesh, cols, rows, point, paint, facets, wanted, normal);
    }
  }

  // Fills a mesh with a grid of triangles, alternating the diagonal. wanted marks the columns to fill, if not all,
  // and given works out the normal of a whole column, if it isn't to come from the shape of the grid
  function fillGrid(mesh, cols, rows, point, paint, facets, wanted = null, given = null) {
    const { position: P, normal: N, color: C } = mesh.geometry.attributes, strip = rows * 18; // Floats in one column
    const bare = new Map(), finished = new Map(); // Columns of points, before and after working out their normals and colours
    const keep = (columns, k, make) => {
      if (!columns.has(k)) columns.set(k, make());
      columns.delete(k - 3);
      return columns.get(k);
    };
    const points = k => keep(bare, k, () => Array.from({ length: rows + 1 }, (_, j) => point(k, j)));
    const column = k => keep(finished, k, () => {
      const before = points(k - 1), here = points(k), after = points(k + 1), normal = given && given(k);
      return here.map((p, j) => {
        if (normal) return Object.assign([...p], { normal, color: paint(p[0], p[1], p[2], normal[1]) });
        const a = before[j], b = after[j], c = here[Math.max(0, j - 1)], d = here[Math.min(rows, j + 1)];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
        return Object.assign([...p], { normal: [nx / length, ny / length, nz / length], color: paint(p[0], p[1], p[2], ny / length) });
      });
    });
    let first = cols, last = -1;
    for (let i = 0; i < cols; i++) {
      if (wanted && !wanted[i]) continue;
      first = Math.min(first, i);
      last = i;
      const left = column(i), right = column(i + 1);
      for (let j = 0; j < rows; j++) {
        const a = left[j], b = right[j], c = left[j + 1], d = right[j + 1], flip = (i + j) % 2, at = i * strip + j * 18;
        writeTriangle(P.array, N.array, C.array, at, a, b, flip ? c : d, facets);
        writeTriangle(P.array, N.array, C.array, at + 9, flip ? b : a, d, c, facets);
      }
    }
    for (const attribute of [P, N, C]) {
      attribute.updateRange.offset = first * strip;
      attribute.updateRange.count = (last - first + 1) * strip;
      attribute.needsUpdate = true;
    }
  }

  // Distant hills. Scenery only, so they never change
  function farHeight(x, z) {
    const back = smooth(150, 900, -z), far = smooth(900, 2600, -z);
    const rolling = lumps(x, z, 380, 3) * 260, folds = 1 - Math.abs(lumps(x, z, 240, 60) * 2 - 1);
    const peaks = Math.max(0, lumps(x, z * 0.9, 330, 30) - 0.4) * 520 * (0.55 + 0.45 * folds);
    const rough = (lumps(x, z, 95, 12) - 0.5) * 75 + (lumps(x, z, 42, 80) - 0.5) * 30;
    return -40 + back * (rolling * (0.55 + far * 0.6) + peaks * (0.45 + far * 0.45) + rough);
  }

  function buildFarTerrain() {
    const cols = Math.round(worldWidth / 50) * 2, Z = [-130];
    while (Z[Z.length - 1] > -2950) Z.push(Math.round(Z[Z.length - 1] * 1.045 - 24)); // Further apart in the distance
    const point = (i, j) => {
      const same = ((i % cols) + cols) % cols; // The last column matches the first
      const x = i * worldWidth / cols + (hash(same * 3.1 + j * 17) - 0.5) * 16;
      const z = Z[j] + (hash(same * 5.3 + j * 11) - 0.5) * 24;
      return [x, farHeight(x, z), z];
    };
    const mesh = makeMesh(cols * (Z.length - 1) * 18, true);
    fillGrid(mesh, cols, Z.length - 1, point, farColor, 0.5);
    addLand(mesh, 3500);
    buildDeepRock(cols, i => point(i, 0));
  }

  // The rock below the front edge of the distant hills. It shows behind whatever has been dug deeper than that. It goes back
  // under the hills first, as it has to stay behind the walls of the caves
  function buildDeepRock(cols, edge) {
    const rows = [[-1500, -290], [-1250, -300], [-1020, -285], [-820, -300], [-640, -285], [-480, -300], [-340, -285], [-220, -295], [-130, -275], [-70, -210]];
    const point = (i, j) => {
      if (j === rows.length) return edge(i);
      const same = ((i % cols) + cols) % cols, x = i * worldWidth / cols, [y, z] = rows[j];
      return [x + (hash(same * 2.3 + j * 13) - 0.5) * 20, y + (hash(same * 4.1 + j * 7) - 0.5) * 50 * (j < rows.length - 1 ? 1 : 0.2), z - hash(same * 1.9 + j * 5) * 45];
    };
    const mesh = makeMesh(cols * rows.length * 18);
    fillGrid(mesh, cols, rows.length, point, (x, y) => mixColor([190, 226, 232], [82, 94, 116], smooth(-60, -520, y)), 0.5); // Light, as hardly any of the sun gets there
    addLand(mesh, 3500);
  }

  // --- Ship. Its model is in ships3d.js ---
  function poseShip() {
    shipModel.visible = gameState !== 'gameOver'; // By then it is a wreck
    const facing = Math.cos(ship.angle);
    shipModel.position.set(ship.pos.x, VIEW_HEIGHT - ship.pos.y, 0);
    shipModel.rotation.set(Objects3D.rollFor(ship.angle), 0, -ship.angle, 'ZYX');

    const burning = Boolean(ship.isThrusting && !ship.isLanded && !ship.isZapped);
    const flicker = 0.8 + 0.35 * hash(gameFrame);
    Ships3D.pose(shipModel, burning ? flicker : 0);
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
    swarms = [...Objects3D.types, ...Weather3D.types, ...Effects3D.types, ...Bosses3D.types, ...Ships3D.types].map(type => {
      const parts = (type.parts ? type.parts() : Models3D[type.model](type.option)).map(part => {
        part.geometry.computeBoundingSphere();
        const material = partMaterial(part.glow, { size: part.geometry.boundingSphere.radius / 1.4, wet: type.wet, dirt: part.opacity || type.clean ? 0 : 1 });
        if (part.opacity) Object.assign(material, { transparent: true, opacity: part.opacity, depthWrite: false });
        return { ...part, material };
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
      for (const part of swarm.parts) part.count = 0;

      near.forEach((item, i) => {
        const offset = hash(Objects3D.seedOf(item)) * 20, time = now + offset;
        whole.position.set(item.pos.x, VIEW_HEIGHT - item.pos.y, 0);
        whole.rotation.set(0, 0, 0, 'XYZ');
        whole.scale.setScalar((item.size || 2) / 2 * (swarm.scale || 1));
        if (swarm.place) swarm.place(whole, item, time);
        whole.updateMatrix();
        swarm.phases.setX(i, offset);

        for (const part of swarm.parts) {
          if (part.when && !part.when(item)) continue;
          const n = part.count++; // Less than i if some of the others do not have this part
          if (part.pose) {
            piece.position.set(0, 0, 0);
            piece.rotation.set(0, 0, 0);
            piece.scale.setScalar(1);
            part.pose(piece, item, time);
            piece.updateMatrix();
            part.mesh.setMatrixAt(n, matrix.multiplyMatrices(whole.matrix, piece.matrix));
          } else {
            part.mesh.setMatrixAt(n, whole.matrix);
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
          part.mesh.setColorAt(n, paint);
        }
      });

      for (const { mesh, count } of swarm.parts) {
        mesh.count = count;
        mesh.visible = count > 0;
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
      console.warn('3D graphics unavailable:', error);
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
    Ships3D.build(partMaterial, SHIP_LAYER);
    shipModel = Ships3D.make();
    scene.add(shipModel);
    Stage3D.build(partMaterial, Ships3D.make());
    earthModel = buildEarth();
    moonModel = buildMoon();
    Bosses3D.build(scene, partMaterial);
    Water3D.build(scene, noiseMap, WATER_LAYER);
    Blasts3D.build(scene, noiseMap, FRONT_LAYER);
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
    get isReady() { return ready; }, // False in a browser that can't do 3D graphics

    // Where a position in the game is on screen, apart from any shaking of the ground, while the camera has
    // moved in. Null when that is simply its position, less cameraOffset
    spotOf(pos) {
      if (!Camera3D.active) return null;
      const spot = project(pos.x, VIEW_HEIGHT - pos.y, 0);
      return { x: spot.x - shake.x, y: spot.y - shake.y, scale: spot.scale };
    },

    cavesChanged() { cavesDirty = true; },
    terrainChanged() { terrainDirty = cavesDirty = true; Water3D.groundChanged(); },

    // Everything in 3D, in one picture
    drawWorld(shakeX = 0, shakeY = 0) {
      if (landWidth !== worldWidth) buildLand();
      updateStains();
      if (terrainDirty) updateGround();
      if (cavesDirty || Caves3D.isBehind) { cavesDirty = false; Caves3D.rebuild(); }
      poseLand();
      matchCanvasSize();
      updateLights();
      Caves3D.pose(1 - nightAmount());
      poseShip();
      poseEarth();
      poseMoon();
      Bosses3D.pose();
      Water3D.pose(skyColors());
      Blasts3D.pose(fog.color, mix(1, 0.62, nightAmount()));
      poseSwarms();
      poseCamera(shakeX, shakeY);
      camera.layers.set(0);
      renderer.render(scene, camera);
      if (Blasts3D.visible || swarms.some(swarm => swarm.front && swarm.visible)) renderOver(FRONT_LAYER);
      renderOver(SHIP_LAYER);
      if (Water3D.visible) renderOver(WATER_LAYER);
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
